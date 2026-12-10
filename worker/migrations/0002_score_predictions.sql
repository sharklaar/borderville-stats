-- Additive migration: one immutable score prediction per verified email and fixture.
CREATE TABLE IF NOT EXISTS score_predictions (
  match_id TEXT NOT NULL REFERENCES matches(id),
  voter_email TEXT NOT NULL COLLATE NOCASE,
  pink_score INTEGER NOT NULL CHECK (pink_score BETWEEN 0 AND 30),
  blue_score INTEGER NOT NULL CHECK (blue_score BETWEEN 0 AND 30),
  created_at TEXT NOT NULL,
  PRIMARY KEY (match_id, voter_email)
);
CREATE INDEX IF NOT EXISTS score_predictions_by_match ON score_predictions(match_id);
