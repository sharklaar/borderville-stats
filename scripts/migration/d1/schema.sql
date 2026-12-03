-- Initial staging schema. Apply only to a new, empty D1 database.
-- IDs are stored as immutable keys; editing a name must never change its ID.
CREATE TABLE players (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, source_row INTEGER NOT NULL, source_json TEXT NOT NULL);
CREATE TABLE matches (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, date TEXT, source_row INTEGER NOT NULL, source_json TEXT NOT NULL);
CREATE TABLE match_players (match_id TEXT NOT NULL REFERENCES matches(id), player_id TEXT NOT NULL REFERENCES players(id), role TEXT NOT NULL, position INTEGER NOT NULL, PRIMARY KEY (match_id, role, position));
CREATE TABLE goals (id TEXT PRIMARY KEY NOT NULL, match_id TEXT REFERENCES matches(id), scorer_id TEXT REFERENCES players(id), assist_id TEXT REFERENCES players(id), source_row INTEGER NOT NULL, source_json TEXT NOT NULL);
CREATE TABLE payments (id TEXT PRIMARY KEY NOT NULL, player_id TEXT REFERENCES players(id), date TEXT, source_row INTEGER NOT NULL, source_json TEXT NOT NULL);
CREATE TABLE metadata (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
CREATE INDEX match_players_by_player ON match_players(player_id);
CREATE INDEX goals_by_match ON goals(match_id);
CREATE INDEX payments_by_player ON payments(player_id);
