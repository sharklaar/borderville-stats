import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCHEMA = ROOT / 'scripts/migration/d1/schema.sql'
IMPORTER = ROOT / 'scripts/migration/prepare_d1_import.py'

class ImportTest(unittest.TestCase):
    def test_roundtrip_and_prevent_overwrite(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / 'source.sqlite3'
            output = Path(directory) / 'import.sql'
            db = sqlite3.connect(source)
            db.executescript(SCHEMA.read_text())
            db.execute('INSERT INTO players VALUES (?,?,?,?)', ('p1', "O'Connor", 2, '{"note":"line 1\\nline 2"}'))
            db.execute('INSERT INTO matches VALUES (?,?,?,?,?)', ('m1', '1', '2026-12-03', 2, '{}'))
            db.execute('INSERT INTO match_players VALUES (?,?,?,?)', ('m1', 'p1', 'Pink Team Players', 0))
            db.execute('INSERT INTO goals VALUES (?,?,?,?,?,?)', ('g1', 'm1', 'p1', None, 2, '{}'))
            db.commit(); db.close()
            command = [sys.executable, str(IMPORTER), str(source), '--output', str(output)]
            subprocess.run(command, check=True, capture_output=True, text=True)
            imported = sqlite3.connect(':memory:')
            imported.execute('PRAGMA foreign_keys = ON')
            imported.executescript(output.read_text())
            self.assertEqual(imported.execute('SELECT name FROM players').fetchone()[0], "O'Connor")
            self.assertEqual(imported.execute('SELECT assist_id FROM goals').fetchone()[0], None)
            self.assertEqual(imported.execute('PRAGMA foreign_key_check').fetchall(), [])
            before = output.read_bytes()
            self.assertNotEqual(subprocess.run(command, capture_output=True).returncode, 0)
            self.assertEqual(output.read_bytes(), before)

if __name__ == '__main__': unittest.main()
