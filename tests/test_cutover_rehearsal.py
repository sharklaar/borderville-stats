import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


class CutoverRehearsalTest(unittest.TestCase):
    def test_clean_import_preserves_links_and_hides_only_mistaken_players(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            original = tmp / 'snapshot.sqlite3'
            output = tmp / 'import.sql'
            db = sqlite3.connect(original)
            db.executescript((ROOT / 'scripts/migration/d1/schema.sql').read_text())
            for i, name in enumerate(('ross', 'sam w', 'Ross Dennison', 'Sam Wheat')):
                db.execute('INSERT INTO players VALUES(?,?,?,?)', (str(i), name, i, json.dumps({'Name': name, 'Excluded': ''})))
            db.execute('INSERT INTO matches VALUES(?,?,?,?,?)', ('m', '44', '2026-11-01', 1, '{}'))
            db.execute('INSERT INTO match_players VALUES(?,?,?,?)', ('m', '1', 'Blue Team Players', 0))
            db.commit()
            command = [sys.executable, str(ROOT / 'scripts/migration/prepare_cutover_rehearsal.py'), str(original), '--output', str(output)]
            subprocess.run(command, check=True, capture_output=True)
            restored = sqlite3.connect(':memory:')
            restored.execute('PRAGMA foreign_keys=ON')
            restored.executescript(output.read_text())
            self.assertEqual(restored.execute('SELECT match_id,player_id,role FROM match_players').fetchall(), [('m', '1', 'Blue Team Players')])
            players = {name: json.loads(raw)['Excluded'] for name, raw in restored.execute('SELECT name,source_json FROM players')}
            self.assertEqual(players, {'ross': 'checked', 'sam w': 'checked', 'Ross Dennison': '', 'Sam Wheat': ''})
            self.assertFalse(restored.execute('PRAGMA foreign_key_check').fetchall())
            self.assertEqual(json.loads(db.execute("SELECT source_json FROM players WHERE name='sam w'").fetchone()[0])['Excluded'], '')
            self.assertNotEqual(subprocess.run(command, capture_output=True).returncode, 0)
            db.close()
            restored.close()


if __name__ == '__main__':
    unittest.main()
