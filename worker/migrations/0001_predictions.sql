CREATE TABLE IF NOT EXISTS predictions (
  match_id TEXT NOT NULL,
  voter_id TEXT NOT NULL,
  choice TEXT NOT NULL CHECK (choice IN ('pink', 'draw', 'blue')),
  PRIMARY KEY (match_id, voter_id)
);
