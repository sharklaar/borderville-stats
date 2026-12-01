#!/usr/bin/env python3
"""Prepare a reviewable migration snapshot from four Airtable CSV exports."""
import argparse
import csv
import datetime as dt
import hashlib
import json
import re
import shutil
import sys
import uuid
from collections import Counter
from pathlib import Path

NAMESPACE = uuid.UUID('3ac55ba4-086a-4adf-a331-e2c90f916678')
PLAYER_FIELDS = ['Player of the Match', 'Honourable Mentions', 'Captain (Blue)', 'Captain (Pink)',
    'Blue Team Players', 'Pink Team Players', 'Blue Goalkeeper', 'Pink Goalkeeper',
    'Clean Sheet (Blue)', 'Clean Sheet (Pink)', 'Blue Defenders', 'Pink Defenders', 'OTFs (Over The Fences)']
EXPECTED = {
    'players': {'Name'}, 'matches': {'Name', 'Date Played', 'Pink Team Players', 'Blue Team Players', 'Winning Team', 'Pink Goals', 'Blue Goals'},
    'goals': {'Name', 'Match', 'Scorer', 'Assist'}, 'payments': {'Id', 'Date', 'Player', 'Amount Paid', 'Subs Added'},
}

def identifier(kind, value):
    return str(uuid.uuid5(NAMESPACE, kind + ':' + value.strip()))

def load(path, kind):
    with path.open(encoding='utf-8-sig', newline='') as f:
        reader = csv.DictReader(f)
        if not reader.fieldnames or len(set(reader.fieldnames)) != len(reader.fieldnames):
            raise ValueError(f'{kind}: missing or duplicate CSV headers')
        missing = EXPECTED[kind] - set(reader.fieldnames)
        if missing: raise ValueError(f'{kind}: missing required columns: {sorted(missing)}')
        rows = list(reader)
        if any(None in row for row in rows): raise ValueError(f'{kind}: malformed CSV row has extra columns')
        return rows

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for kind in EXPECTED: parser.add_argument('--' + kind, type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True, help='New directory; must not already exist')
    args = parser.parse_args()
    sources = {kind: getattr(args, kind).expanduser().resolve(strict=True) for kind in EXPECTED}
    if args.output.exists(): parser.error('output directory already exists; choose a new path to avoid overwriting')
    rows = {kind: load(path, kind) for kind, path in sources.items()}
    issues = []
    def issue(severity, kind, row, field, value, message):
        issues.append(dict(severity=severity, table=kind, csv_row=row, field=field, value=value, message=message))
    keys = {'players': 'Name', 'matches': 'Name', 'goals': 'Name', 'payments': 'Id'}
    indexes = {}
    for kind, key in keys.items():
        index = {}
        for number, row in enumerate(rows[kind], 2):
            value = (row.get(key) or '').strip()
            if not value:
                issue('error', kind, number, key, value, 'Missing identity; record cannot be linked reliably')
            elif value.casefold() in index:
                issue('error', kind, number, key, value, 'Duplicate identity (case insensitive); resolve before import')
                index[value.casefold()] = None
            else: index[value.casefold()] = identifier(kind, value)
        indexes[kind] = index
    def resolve(kind, value, table, number, field):
        value = value.strip()
        if not value: return None
        result = indexes[kind].get(value.casefold())
        if not result: issue('error', table, number, field, value, f'No unique {kind} match')
        return result
    def date(value, kind, number, field):
        if not value.strip(): return None
        try: return dt.datetime.strptime(value.strip(), '%d/%m/%Y').date().isoformat()
        except ValueError:
            issue('error', kind, number, field, value, 'Expected day/month/year date'); return None
    def split_links(value, kind, number, field):
        # Airtable exports linked primary names separated by commas. A comma in a
        # name makes this representation ambiguous, so flag it rather than guess.
        if any(',' in (r.get('Name') or '') for r in rows['players']):
            issue('error', kind, number, field, value, 'A player name contains a comma; CSV links cannot be safely split')
            return []
        return [dict(source_name=part.strip(), player_id=resolve('players', part, kind, number, field))
                for part in value.split(',') if part.strip()]
    dataset = {'format_version': 1, 'id_scheme': 'UUIDv5 derived from source table and unique primary value; not Airtable record IDs',
               'players': [], 'matches': [], 'goals': [], 'payments': []}
    for number, row in enumerate(rows['players'], 2):
        key = (row.get('Name') or '').strip()
        dataset['players'].append({'id': indexes['players'].get(key.casefold()), 'source_row': number, 'source': row})
    for number, row in enumerate(rows['matches'], 2):
        key = (row.get('Name') or '').strip()
        links = {field: split_links(row.get(field, ''), 'matches', number, field) for field in PLAYER_FIELDS if row.get(field, '').strip()}
        dataset['matches'].append({'id': indexes['matches'].get(key.casefold()), 'source_row': number,
            'date_iso': date(row.get('Date Played', ''), 'matches', number, 'Date Played'), 'player_links': links, 'source': row})
    for number, row in enumerate(rows['goals'], 2):
        key = (row.get('Name') or '').strip()
        dataset['goals'].append({'id': indexes['goals'].get(key.casefold()), 'source_row': number,
            'match_id': resolve('matches', row.get('Match', ''), 'goals', number, 'Match'),
            'scorer_id': resolve('players', row.get('Scorer', ''), 'goals', number, 'Scorer'),
            'assist_id': resolve('players', row.get('Assist', ''), 'goals', number, 'Assist'), 'source': row})
        if not row.get('Match', '').strip(): issue('warning', 'goals', number, 'Match', '', 'Goal has no linked match')
    for number, row in enumerate(rows['payments'], 2):
        key = (row.get('Id') or '').strip()
        dataset['payments'].append({'id': indexes['payments'].get(key.casefold()), 'source_row': number,
            'date_iso': date(row.get('Date', ''), 'payments', number, 'Date'),
            'player_id': resolve('players', row.get('Player', ''), 'payments', number, 'Player'), 'source': row})
        if not row.get('Player', '').strip(): issue('warning', 'payments', number, 'Player', '', 'Payment has no linked player')
    for match in dataset['matches']:
        links = match['player_links']
        pink = {x['player_id'] for x in links.get('Pink Team Players', []) if x['player_id']}
        blue = {x['player_id'] for x in links.get('Blue Team Players', []) if x['player_id']}
        if pink & blue:
            issue('warning', 'matches', match['source_row'], 'team lists', '', 'Player appears on both teams; review source')
        for field, side in [('Pink Goalkeeper', pink), ('Pink Defenders', pink), ('Captain (Pink)', pink),
                            ('Blue Goalkeeper', blue), ('Blue Defenders', blue), ('Captain (Blue)', blue)]:
            for link in links.get(field, []):
                if link['player_id'] and link['player_id'] not in side:
                    issue('warning', 'matches', match['source_row'], field, link['source_name'], 'Role player is not on the corresponding team')
    goal_counts = Counter(goal['match_id'] for goal in dataset['goals'] if goal['match_id'])
    for match in dataset['matches']:
        reported = match['source'].get('Number of Goals (Objects)', '').strip()
        if reported and reported.isdigit() and int(reported) != goal_counts[match['id']]:
            issue('warning', 'matches', match['source_row'], 'Number of Goals (Objects)', reported, 'Goal count differs from exported goal records')
    issue('warning', 'all', None, '', '', 'CSV does not contain Airtable record IDs, field definitions or formula definitions; generated IDs are not Airtable IDs and change if the source primary value changes.')
    issue('warning', 'players', None, 'Profile Photo', '', 'Attachment URLs expire; download and inventory the actual files separately.')
    issue('warning', 'goals', None, 'Match Date', '', 'Goal lookup dates are preserved verbatim; use the linked match date instead of parsing their different display format.')
    issue('warning', 'all', None, '', '', 'Verify exports contain every record and field, and document formulas, automations and views separately.')
    out = args.output.expanduser()
    out.mkdir(parents=True, mode=0o700)
    (out / 'originals').mkdir(mode=0o700)
    manifest = {}
    for kind, path in sources.items():
        target = out / 'originals' / (kind + '.csv')
        shutil.copyfile(path, target)
        target.chmod(0o600)
        manifest[kind] = {'filename': path.name, 'sha256': hashlib.sha256(target.read_bytes()).hexdigest(), 'records': len(rows[kind])}
    def write_json(name, value):
        target = out / name
        target.write_text(json.dumps(value, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
        target.chmod(0o600)
    write_json('dataset.json', dataset)
    counts = Counter(item['severity'] for item in issues)
    write_json('report.json', {'sources': manifest, 'issues': issues, 'errors': counts['error'], 'warnings': counts['warning'],
                               'ready_for_automatic_import': False})
    print(f'Saved {out}: ' + ', '.join(f'{k}={len(v)}' for k,v in rows.items()))
    print(f"Review report.json: {counts['error']} errors, {counts['warning']} warnings. This is a staging snapshot, not an import-ready database.")
    return 1 if counts['error'] else 0

if __name__ == '__main__':
    try: sys.exit(main())
    except (OSError, ValueError, csv.Error) as exc:
        print(f'Error: {exc}', file=sys.stderr); sys.exit(2)
