#!/usr/bin/env python3
"""Compare staging match fields with the current aggregated website data."""
import argparse
import collections
import json
import sqlite3
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('database', type=Path)
parser.add_argument('--site-data', type=Path, default=Path('data/aggregated.json'))
args = parser.parse_args()
if not args.database.is_file(): parser.error('database does not exist')
db = sqlite3.connect(f'file:{args.database.resolve()}?mode=ro', uri=True)
db.row_factory = sqlite3.Row
site = json.loads(args.site_data.read_text(encoding='utf-8'))
names = {p['id']: p['name'] for p in site['players'].values()}
players = {r['id']: r['name'] for r in db.execute('SELECT id,name FROM players')}
matches = {r['name']: r for r in db.execute('SELECT id,name,date,source_json FROM matches')}
links = collections.defaultdict(list)
for row in db.execute('SELECT match_id, player_id, role FROM match_players'):
    links[(row['match_id'], row['role'])].append(players[row['player_id']])
errors = []
for match in site['matches']:
    name = str(match['name'])
    row = matches.get(name)
    if not row:
        errors.append((name, 'match missing from database')); continue
    source = json.loads(row['source_json'])
    if row['date'] != match['date']: errors.append((name, 'date differs'))
    for source_field, site_field in [('Pink Goals', 'pinkGoals'), ('Blue Goals', 'blueGoals'), ('Winning Team', 'winningTeam')]:
        value = source.get(source_field, '')
        value = (int(value) if value else 0) if source_field.endswith('Goals') else value or None
        if value != match.get(site_field): errors.append((name, source_field + ' differs'))
    for role, field in [('Pink Team Players', 'playersPink'), ('Blue Team Players', 'playersBlue'), ('Pink Defenders', 'pinkDefs'), ('Blue Defenders', 'blueDefs')]:
        old_names = sorted(names.get(pid, '<unresolved player ID>') for pid in match.get(field, []))
        if old_names != sorted(links.get((row['id'], role), [])): errors.append((name, role + ' differs'))
    matches.pop(name)
print(f'Compared {len(site["matches"])} website matches; {len(errors)} differences in date, result, scores, teams or defenders.')
for error in errors: print('Difference:', *error)
print('Database matches absent from website data:')
for name, row in matches.items(): print(f'  Match {name}, {row["date"]}')
print('This does not compare calculated player statistics or every field.')
raise SystemExit(1 if errors else 0)
