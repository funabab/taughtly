-- Run ledger: the only authority for run state, leases, effects and resource locks (ADR 0010).
-- All times are Unix milliseconds from the database clock.

CREATE TABLE runs (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  principal_id TEXT NOT NULL,
  skill_id TEXT NOT NULL,
  skill_version TEXT NOT NULL,
  operation TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  contract_hash TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL,
  fence INTEGER NOT NULL DEFAULT 0,
  lease_owner TEXT,
  lease_expires_at INTEGER,
  attempt INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL,
  checkpoint INTEGER NOT NULL DEFAULT 0,
  wait_token_hash TEXT,
  wait_subject TEXT,
  wait_expires_at INTEGER,
  decision TEXT,
  cancel_requested INTEGER NOT NULL DEFAULT 0,
  deadline_at INTEGER NOT NULL,
  error_code TEXT,
  output_json TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, principal_id, skill_id, operation, idempotency_key)
) STRICT;

CREATE INDEX runs_by_status ON runs (status, updated_at);
CREATE INDEX runs_active_by_tenant ON runs (tenant_id, status);

CREATE TABLE run_effects (
  tenant_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  effect_key TEXT NOT NULL,
  effect_hash TEXT NOT NULL,
  resource_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('claimed', 'confirmed', 'absent', 'unknown')),
  claim_id TEXT NOT NULL,
  fence INTEGER NOT NULL,
  settle_after INTEGER NOT NULL,
  external_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, run_id, effect_key)
) STRICT;

-- An unresolved write blocks other runs from the same resource.
CREATE INDEX run_effects_unresolved ON run_effects (tenant_id, resource_key)
  WHERE status IN ('claimed', 'unknown');

CREATE TABLE resource_locks (
  tenant_id TEXT NOT NULL,
  resource_key TEXT NOT NULL,
  run_id TEXT NOT NULL,
  fence INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, resource_key)
) STRICT;

CREATE TABLE run_outbox (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  topic TEXT NOT NULL,
  sent_at INTEGER,
  created_at INTEGER NOT NULL
) STRICT;

CREATE INDEX run_outbox_pending ON run_outbox (created_at) WHERE sent_at IS NULL;

CREATE TABLE run_events (
  tenant_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  type TEXT NOT NULL,
  fence INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, run_id, seq)
) STRICT;

-- One row per cloud browser, reserved before it opens, so caps hold under concurrency.
CREATE TABLE browser_usage (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  provider_session_id TEXT,
  reserved_ms INTEGER NOT NULL,
  opened_at INTEGER NOT NULL,
  closed_at INTEGER,
  close_reason TEXT
) STRICT;

CREATE INDEX browser_usage_by_day ON browser_usage (opened_at);
