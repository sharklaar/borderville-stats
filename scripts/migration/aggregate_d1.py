#!/usr/bin/env python3
"""Generate comparison data from a Cloudflare D1 snapshot using Wrangler."""
import argparse
import os
import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--database', required=True, help='Cloudflare D1 database name')
parser.add_argument('--wrangler', default='wrangler', help='Path to Wrangler executable or wrangler.js')
parser.add_argument('--output', type=Path, required=True, help='New output JSON file')
args = parser.parse_args()
if args.output.exists(): parser.error('output already exists; choose a new file')
wrangler = ['node', args.wrangler] if args.wrangler.endswith('.js') else [args.wrangler]
try:
    with tempfile.TemporaryDirectory(prefix='borderville-d1-') as directory:
        # Both the export and database live in this private temporary directory.
        temp = Path(directory)
        export = temp / 'export.sql'
        db_path = temp / 'export.sqlite3'
        command = wrangler + ['d1', 'export', args.database, '--remote', '--output', str(export), '--skip-confirmation']
        # Wrangler prints a signed download URL: do not print its successful output.
        result = subprocess.run(command, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        if result.returncode:
            print('D1 export failed. Check the database name, Wrangler login and network access.', file=sys.stderr)
            sys.exit(result.returncode)
        os.chmod(export, 0o600)
        connection = sqlite3.connect(db_path)
        os.chmod(db_path, 0o600)
        connection.executescript(export.read_text(encoding='utf-8'))
        if connection.execute('PRAGMA integrity_check').fetchone()[0] != 'ok': raise ValueError('export integrity check failed')
        if connection.execute('PRAGMA foreign_key_check').fetchall(): raise ValueError('export foreign key check failed')
        connection.close()
        result = subprocess.run([sys.executable, str(ROOT / 'scripts/migration/aggregate_local.py'), str(db_path), '--output', str(args.output.resolve())], cwd=ROOT)
        sys.exit(result.returncode)
except (OSError, sqlite3.Error, ValueError) as exc:
    print(f'D1 aggregation failed: {exc}', file=sys.stderr)
    sys.exit(1)
