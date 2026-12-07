#!/usr/bin/env python3
"""Run the existing aggregator against a local staging SQLite database."""
import argparse
import json
import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('database', type=Path)
parser.add_argument('--output', type=Path, required=True)
parser.add_argument('--season', type=int, default=2027)
args = parser.parse_args()
if not args.database.is_file(): parser.error('database does not exist')
if args.output.exists(): parser.error('output already exists; choose a new path')
db = sqlite3.connect(f'file:{args.database.resolve()}?mode=ro', uri=True)
db.row_factory = sqlite3.Row

def fields(raw):
    return {key: value for key, value in json.loads(raw).items() if value != ''}

data = {key: [] for key in ('players', 'matches', 'goals', 'payments')}
has_deleted_games = db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='deleted_games'").fetchone() is not None
deleted_games = {row['match_id'] for row in db.execute('SELECT match_id FROM deleted_games')} if has_deleted_games else set()
for row in db.execute('SELECT * FROM players'):
    f = fields(row['source_json'])
    f['Excluded'] = f.get('Excluded') == 'checked'
    # CSV attachments are display strings, not Airtable attachment objects.
    f.pop('Profile Photo', None)
    data['players'].append({'id': row['id'], 'fields': f})
roles = {}
for row in db.execute('SELECT * FROM match_players ORDER BY position'):
    if row['match_id'] in deleted_games: continue
    roles.setdefault(row['match_id'], {}).setdefault(row['role'], []).append(row['player_id'])
for row in db.execute('SELECT * FROM matches'):
    if row['id'] in deleted_games: continue
    f = fields(row['source_json'])
    for role in ('Player of the Match', 'Honourable Mentions', 'Captain (Blue)', 'Captain (Pink)', 'Blue Team Players', 'Pink Team Players', 'Blue Goalkeeper', 'Pink Goalkeeper', 'Clean Sheet (Blue)', 'Clean Sheet (Pink)', 'Blue Defenders', 'Pink Defenders', 'OTFs (Over The Fences)'):
        f[role] = roles.get(row['id'], {}).get(role, [])
    f['Date Played'] = row['date']
    f['Counts for stats'] = f.get('Counts for stats') == 'checked'
    for score in ('Pink Goals', 'Blue Goals'):
        if score in f: f[score] = int(f[score])
    data['matches'].append({'id': row['id'], 'fields': f})
for row in db.execute('SELECT * FROM goals'):
    if row['match_id'] in deleted_games: continue
    f = fields(row['source_json'])
    for key, col in (('Match', 'match_id'), ('Scorer', 'scorer_id'), ('Assist', 'assist_id')):
        f[key] = [row[col]] if row[col] else []
    data['goals'].append({'id': row['id'], 'fields': f})
for row in db.execute('SELECT * FROM payments'):
    f = fields(row['source_json'])
    if f.get('Voided') == 'checked': continue
    f['Player'] = [row['player_id']] if row['player_id'] else []
    f['Date'] = row['date']
    data['payments'].append({'id': row['id'], 'fields': f})
args.output.parent.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory(prefix='borderville-aggregate-') as temp:
    records = Path(temp) / 'records.json'
    records.write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
    command = ['node', str(ROOT / 'scripts/aggregate.js'), '--local-records', str(records), '--output', str(args.output.resolve()), '--season', str(args.season)]
    result = subprocess.run(command, cwd=ROOT, check=False)
    sys.exit(result.returncode)
