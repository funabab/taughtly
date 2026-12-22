-- Logins a Jira site admin stored for skills on sites behind a sign-in (ADR 0017). One per site and
-- origin. The username and password are one AES-GCM ciphertext; the key is the Worker secret
-- LOGIN_KEY and is never stored here. Deleting a row is the only copy to delete.
CREATE TABLE stored_logins (
  tenant_id TEXT NOT NULL,
  login_ref TEXT NOT NULL,
  origin TEXT NOT NULL,
  iv BLOB NOT NULL,
  ciphertext BLOB NOT NULL,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, login_ref),
  UNIQUE (tenant_id, origin)
) STRICT;
