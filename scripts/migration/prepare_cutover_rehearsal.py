#!/usr/bin/env python3
"""Build and verify a private, fresh-database import from the reviewed snapshot.

The two mistaken duplicate players are hidden as requested, while all historical
links remain intact. This script never connects to Cloudflare or modifies input.
"""
import argparse
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
TABLES = ('players', 'matches', 'match_players', 'goals', 'payments', 'metadata')
MIGRATIONS = ('002_match_workflow.sql', '003_payment_audit.sql', '004_game_editing.sql', '005_deleted_games.sql')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('snapshot_db', type=Path)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    if not args.snapshot_db.is_file(): parser.error('snapshot database does not exist')
    if args.output.exists(): parser.error('output already exists')
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='borderville-cutover-') as temp:
        temp = Path(temp)
        source = sqlite3.connect(f'file:{args.snapshot_db.resolve().as_posix()}?mode=ro', uri=True)
        if source.execute('PRAGMA integrity_check').fetchone()[0] != 'ok' or source.execute('PRAGMA foreign_key_check').fetchall():
            raise ValueError('snapshot database failed integrity or foreign-key checks')
        working = sqlite3.connect(temp / 'source.sqlite3')
        source.backup(working)
        source.close()
        for name in ('ross dennison', 'sam wheat'):
            if working.execute('SELECT count(*) FROM players WHERE lower(name)=?', (name,)).fetchone()[0] != 1:
                raise ValueError(f'expected exactly one existing player {name}')
        for name in ('ross', 'sam w'):
            records = working.execute('SELECT id, source_json FROM players WHERE lower(name)=?', (name,)).fetchall()
            if len(records) != 1: raise ValueError(f'expected exactly one {name} player')
            player_id, raw = records[0]
            fields = json.loads(raw)
            if fields.get('Excluded') not in ('', None, 'checked'):
                raise ValueError(f'unexpected exclusion value for {name}')
            fields['Excluded'] = 'checked'
            working.execute('UPDATE players SET source_json=? WHERE id=?', (json.dumps(fields, ensure_ascii=False), player_id))
        working.commit()
        import_sql = temp / 'import.sql'
        subprocess.run([sys.executable, str(HERE / 'prepare_d1_import.py'), str(temp / 'source.sqlite3'), '--output', str(import_sql)], check=True)
        sql = import_sql.read_text(encoding='utf-8') + '\n' + '\n'.join((HERE / 'd1' / name).read_text(encoding='utf-8') for name in MIGRATIONS)
        check = sqlite3.connect(':memory:')
        check.execute('PRAGMA foreign_keys=ON')
        check.executescript(sql)
        if check.execute('PRAGMA integrity_check').fetchone()[0] != 'ok' or check.execute('PRAGMA foreign_key_check').fetchall():
            raise ValueError('complete import failed integrity or foreign-key checks')
        for table in TABLES:
            expected = sorted(working.execute('SELECT * FROM ' + table).fetchall(), key=repr)
            actual = sorted(check.execute('SELECT * FROM ' + table).fetchall(), key=repr)
            if actual != expected: raise ValueError(f'{table} changed during full import')
        for table in ('fixture_workflow', 'fixture_results', 'payment_audit', 'game_changes', 'deleted_games'):
            if check.execute('SELECT COUNT(*) FROM ' + table).fetchone()[0] != 0:
                raise ValueError(f'{table} should be empty in a fresh import')
        fd = os.open(args.output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, 'w', encoding='utf-8') as output:
            output.write(sql)
        print('Verified complete import, all migrations, relationships and empty workflow tables.')
        print('Mistaken duplicate players hidden; historical links retained.')
        print('Private fresh-database import:', args.output)


if __name__ == '__main__':
    try: main()
    except (OSError, sqlite3.Error, ValueError, subprocess.CalledProcessError) as exc:
        print('Error:', exc, file=sys.stderr)
        sys.exit(1)
