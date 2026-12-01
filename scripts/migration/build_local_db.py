#!/usr/bin/env python3
"""Build a local SQLite staging database from a reviewed snapshot."""
import argparse
import json
import sqlite3
import sys
from pathlib import Path

SCHEMA = '''
PRAGMA foreign_keys = ON;
CREATE TABLE players (id TEXT PRIMARY KEY, name TEXT NOT NULL, source_row INTEGER NOT NULL, source_json TEXT NOT NULL);
CREATE TABLE matches (id TEXT PRIMARY KEY, name TEXT NOT NULL, date TEXT, source_row INTEGER NOT NULL, source_json TEXT NOT NULL);
CREATE TABLE match_players (match_id TEXT NOT NULL REFERENCES matches(id), player_id TEXT NOT NULL REFERENCES players(id), role TEXT NOT NULL, position INTEGER NOT NULL, PRIMARY KEY(match_id, role, position));
CREATE TABLE goals (id TEXT PRIMARY KEY, match_id TEXT REFERENCES matches(id), scorer_id TEXT REFERENCES players(id), assist_id TEXT REFERENCES players(id), source_row INTEGER NOT NULL, source_json TEXT NOT NULL);
CREATE TABLE payments (id TEXT PRIMARY KEY, player_id TEXT REFERENCES players(id), date TEXT, source_row INTEGER NOT NULL, source_json TEXT NOT NULL);
CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
'''

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('snapshot', type=Path)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    if args.output.exists(): parser.error('output already exists; choose a new filename')
    report = json.loads((args.snapshot / 'report.json').read_text(encoding='utf-8'))
    if report['errors']: parser.error('snapshot has unresolved errors; inspect report.json first')
    data = json.loads((args.snapshot / 'dataset.json').read_text(encoding='utf-8'))
    if data.get('format_version') != 1: parser.error('unsupported snapshot format')
    args.output.parent.mkdir(parents=True, exist_ok=True)
    # Exclusive creation avoids overwriting an existing database.
    with args.output.open('x') as f: pass
    args.output.chmod(0o600)
    try:
        db = sqlite3.connect(str(args.output))
        db.executescript(SCHEMA)
        source = lambda row: json.dumps(row['source'], ensure_ascii=False)
        # Birth dates, ages and Airtable photo metadata are not needed in the new database.
        player_source = lambda row: json.dumps({k: v for k, v in row['source'].items() if k not in ('Date of Birth', 'Age', 'Profile Photo')}, ensure_ascii=False)
        with db:
            db.executemany('INSERT INTO players VALUES (?, ?, ?, ?)', [(x['id'], x['source']['Name'], x['source_row'], player_source(x)) for x in data['players']])
            db.executemany('INSERT INTO matches VALUES (?, ?, ?, ?, ?)', [(x['id'], x['source']['Name'], x['date_iso'], x['source_row'], source(x)) for x in data['matches']])
            links = [(m['id'], link['player_id'], role, i) for m in data['matches'] for role, values in m['player_links'].items() for i, link in enumerate(values)]
            db.executemany('INSERT INTO match_players VALUES (?, ?, ?, ?)', links)
            db.executemany('INSERT INTO goals VALUES (?, ?, ?, ?, ?, ?)', [(x['id'], x['match_id'], x['scorer_id'], x['assist_id'], x['source_row'], source(x)) for x in data['goals']])
            db.executemany('INSERT INTO payments VALUES (?, ?, ?, ?, ?)', [(x['id'], x['player_id'], x['date_iso'], x['source_row'], source(x)) for x in data['payments']])
            db.executemany('INSERT INTO metadata VALUES (?, ?)', [('id_scheme', data['id_scheme']), ('source_manifest', json.dumps(report['sources']))])
        failures = db.execute('PRAGMA foreign_key_check').fetchall()
        if failures: raise ValueError('foreign key check failed')
        for table in ('players', 'matches', 'goals', 'payments'):
            count = db.execute(f'SELECT COUNT(*) FROM {table}').fetchone()[0]
            if count != len(data[table]): raise ValueError(f'{table}: record count mismatch')
            print(f'{table}: {count}')
        print('match-player links:', db.execute('SELECT COUNT(*) FROM match_players').fetchone()[0])
        print('Foreign keys and source record counts verified.')
        db.close()
    except Exception:
        if 'db' in locals(): db.close()
        args.output.unlink(missing_ok=True)
        raise
    print('Created local staging database:', args.output)

if __name__ == '__main__':
    try: main()
    except (OSError, ValueError, KeyError, sqlite3.Error) as exc:
        print('Error:', exc, file=sys.stderr); sys.exit(1)
