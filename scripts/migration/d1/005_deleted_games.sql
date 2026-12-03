-- Soft deletion preserves the game, result, goals and change history for recovery.
CREATE TABLE deleted_games (
  match_id TEXT PRIMARY KEY NOT NULL REFERENCES fixture_workflow(match_id),
  deleted_at TEXT NOT NULL
);
DROP TRIGGER game_changes_check;
CREATE TRIGGER game_changes_check BEFORE INSERT ON game_changes
WHEN NOT EXISTS (
  SELECT 1 FROM fixture_workflow w WHERE w.match_id=NEW.match_id
  AND w.version=NEW.expected_version AND w.status=NEW.expected_status
  AND NOT EXISTS (SELECT 1 FROM deleted_games d WHERE d.match_id=w.match_id)
)
BEGIN SELECT RAISE(ABORT, 'Game was changed or deleted by another request'); END;
