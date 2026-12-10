#!/usr/bin/env python3
"""Build a fresh, explicit public asset bundle without migration or secret files."""
import argparse
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[2]
HTML = ('index.html', 'fixture.html', 'fpl-view.html', 'hall-of-fame.html', 'leaderboards.html', 'results.html', 'rules.html', 'super-secret-subs-page.html', 'tournoi.html', '404.html')
SCRIPTS = ('season-select.js', 'admin-menu.js', 'app.js', 'fixture-link.js', 'fixture.js', 'fpl-scoring.js', 'fpl-view.js', 'leaderboards.js', 'results.js', 'season-summary.js', 'score-prediction.js', 'subs.js', 'upcoming-fixture.js')
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--output', type=Path, required=True)
args = parser.parse_args()
if args.output.exists(): parser.error('output already exists')
args.output.mkdir(parents=True, mode=0o700)
for name in HTML:
    shutil.copy2(ROOT / name, args.output / name)
for directory in ('css', 'images', 'Fonts'):
    shutil.copytree(ROOT / directory, args.output / directory, ignore=shutil.ignore_patterns('.DS_Store'))
(args.output / 'scripts').mkdir()
for name in SCRIPTS:
    shutil.copy2(ROOT / 'scripts' / name, args.output / 'scripts' / name)
(args.output / 'data').mkdir()
shutil.copy2(ROOT / 'data/hall-of-fame.json', args.output / 'data/hall-of-fame.json')
print('Prepared public assets:', args.output)
print('Statistics are supplied dynamically by D1; no database or snapshot was copied.')
