-- Apply only to the isolated workflow database; existing imported games stay unchanged.
ALTER TABLE fixture_workflow ADD COLUMN version TEXT NOT NULL DEFAULT '';
CREATE TABLE game_changes (
  id TEXT PRIMARY KEY NOT NULL,
  match_id TEXT NOT NULL REFERENCES fixture_workflow(match_id),
  expected_version TEXT NOT NULL,
  expected_status TEXT NOT NULL,
  changed_at TEXT NOT NULL,
  previous_json TEXT
);
CREATE TRIGGER game_changes_check BEFORE INSERT ON game_changes
WHEN NOT EXISTS (SELECT 1 FROM fixture_workflow WHERE match_id=NEW.match_id AND version=NEW.expected_version AND status=NEW.expected_status)
BEGIN SELECT RAISE(ABORT, 'Game was changed by another request'); END;
