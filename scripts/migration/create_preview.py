#!/usr/bin/env python3
"""Create an isolated static website preview using a generated data file."""
import argparse
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--data', type=Path, required=True)
parser.add_argument('--output', type=Path, required=True)
args = parser.parse_args()
if not args.data.is_file(): parser.error('aggregated data file does not exist')
if args.output.exists(): parser.error('output directory already exists')
args.output.mkdir(parents=True, mode=0o700)
for file in ROOT.glob('*.html'):
    shutil.copy2(file, args.output / file.name)
for name in ('css', 'images', 'Fonts', 'scripts', 'data'):
    shutil.copytree(ROOT / name, args.output / name, ignore=shutil.ignore_patterns('.DS_Store', 'migration', '__pycache__'))
shutil.copyfile(args.data, args.output / 'data' / 'aggregated.json')
print('Preview created at', args.output)
print('Start it with: python3 -m http.server 8765 --bind 127.0.0.1 --directory', args.output)
