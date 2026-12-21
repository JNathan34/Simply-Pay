CREATE TABLE IF NOT EXISTS account_sync (
  google_sub TEXT PRIMARY KEY,
  email TEXT NOT NULL DEFAULT '',
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_ms INTEGER NOT NULL,
  modified_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_sessions (
  token_hash TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS sync_sessions_google_sub_idx ON sync_sessions (google_sub);
CREATE INDEX IF NOT EXISTS sync_sessions_expires_at_idx ON sync_sessions (expires_at);

CREATE TABLE IF NOT EXISTS debt_agent (
  google_sub TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  challenge TEXT,
  code_hash TEXT UNIQUE,
  access_hash TEXT UNIQUE,
  refresh_hash TEXT UNIQUE,
  access_until INTEGER NOT NULL DEFAULT 0,
  expires INTEGER NOT NULL,
  last_tool TEXT,
  last_used INTEGER
);
