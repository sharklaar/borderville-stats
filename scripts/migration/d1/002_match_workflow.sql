-- Test-only workflow for newly created fixtures; imported historical matches remain untouched.
CREATE TABLE fixture_workflow (
  match_id TEXT PRIMARY KEY NOT NULL REFERENCES matches(id),
  request_id TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('fixture', 'completed')),
  created_at TEXT NOT NULL
);
CREATE TABLE fixture_results (
  match_id TEXT PRIMARY KEY NOT NULL REFERENCES fixture_workflow(match_id),
  request_id TEXT NOT NULL UNIQUE,
  confirmed_at TEXT NOT NULL
);
CREATE INDEX fixture_workflow_status ON fixture_workflow(status);
