#!/usr/bin/env python3
"""Create and locally verify a D1 SQL import for a new empty test database."""
import argparse
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
TABLES = ('players', 'matches', 'match_players', 'goals', 'payments', 'metadata')
COLUMNS = {
    'players': ('id', 'name', 'source_row', 'source_json'),
    'matches': ('id', 'name', 'date', 'source_row', 'source_json'),
    'match_players': ('match_id', 'player_id', 'role', 'position'),
    'goals': ('id', 'match_id', 'scorer_id', 'assist_id', 'source_row', 'source_json'),
    'payments': ('id', 'player_id', 'date', 'source_row', 'source_json'),
    'metadata': ('key', 'value'),
}

def literal(value):
    if value is None: return 'NULL'
    if isinstance(value, int): return str(value)
    if not isinstance(value, str): raise ValueError('Unexpected data type')
    if '\x00' in value: raise ValueError('SQL text cannot contain a NUL character')
    return "'" + value.replace("'", "''") + "'"

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('database', type=Path)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    if not args.database.is_file(): parser.error('database does not exist')
    if args.output.exists(): parser.error('output already exists')
    src = sqlite3.connect(f'file:{args.database.resolve().as_posix()}?mode=ro', uri=True)
    if src.execute('PRAGMA integrity_check').fetchone()[0] != 'ok': raise ValueError('source integrity check failed')
    if src.execute('PRAGMA foreign_key_check').fetchall(): raise ValueError('source foreign key check failed')
    schema = (ROOT / 'd1' / 'schema.sql').read_text(encoding='utf-8')
    statements = [schema, '\n-- Import parents before dependent records.\n']
    original = {}
    for table in TABLES:
        cols = COLUMNS[table]
        rows = src.execute(f'SELECT {", ".join(cols)} FROM {table}').fetchall()
        original[table] = rows
        for row in rows:
            statements.append(f'INSERT INTO {table} ({", ".join(cols)}) VALUES ({", ".join(literal(v) for v in row)});\n')
    sql = ''.join(statements)
    # SQLite smoke test verifies every value and relation; D1 testing is still needed.
    check = sqlite3.connect(':memory:')
    check.execute('PRAGMA foreign_keys = ON')
    check.executescript(sql)
    if check.execute('PRAGMA integrity_check').fetchone()[0] != 'ok' or check.execute('PRAGMA foreign_key_check').fetchall():
        raise ValueError('generated import failed integrity checks')
    for table in TABLES:
        cols = COLUMNS[table]
        imported = check.execute(f'SELECT {", ".join(cols)} FROM {table}').fetchall()
        if sorted(imported, key=repr) != sorted(original[table], key=repr):
            raise ValueError(f'{table}: imported rows differ from source')
        print(f'{table}: {len(imported)} rows verified')
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open('x', encoding='utf-8') as out:
        args.output.chmod(0o600)
        out.write(sql)
    print('Created private SQL import:', args.output)
    print('Validated in local SQLite only; import into a NEW D1 test database still required.')

if __name__ == '__main__':
    try: main()
    except (OSError, sqlite3.Error, ValueError) as exc:
        print('Error:', exc, file=sys.stderr); sys.exit(1)
