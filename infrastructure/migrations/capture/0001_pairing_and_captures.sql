-- Times are Unix milliseconds. Codes and tokens are stored only as SHA-256 hashes.
CREATE TABLE pairings (
  id TEXT PRIMARY KEY,
  installation_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  site TEXT NOT NULL,
  code_hash TEXT NOT NULL UNIQUE,
  code_expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  paired_at INTEGER,
  device TEXT,
  extension_origin TEXT,
  token_hash TEXT UNIQUE,
  token_expires_at INTEGER,
  last_used_at INTEGER,
  revoked_at INTEGER
);

CREATE INDEX pairings_by_owner ON pairings (installation_id, account_id);

CREATE TABLE captures (
  id TEXT PRIMARY KEY,
  recording_id TEXT NOT NULL,
  installation_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  title TEXT NOT NULL,
  origins TEXT NOT NULL,
  event_count INTEGER NOT NULL,
  recording TEXT NOT NULL,
  recording_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  UNIQUE (installation_id, account_id, recording_id)
);

CREATE INDEX captures_by_expiry ON captures (expires_at);
