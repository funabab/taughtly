-- One row per approval a person gave in Jira for one exact change (ADR 0015). It is the audit record
-- of who approved what and when, and it binds the approval to one run. Used rows are deleted with
-- their run after 30 days; unused ones a day after they expire.
CREATE TABLE change_approvals (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  approval_hash TEXT NOT NULL,
  approver_account_id TEXT NOT NULL,
  skill_id TEXT NOT NULL,
  version_id TEXT NOT NULL,
  contract_hash TEXT NOT NULL,
  -- The exact change that was shown: site, page, fields and values, button and request.
  plan_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  run_id TEXT,
  used_at INTEGER,
  PRIMARY KEY (tenant_id, id)
) STRICT;

CREATE UNIQUE INDEX change_approvals_by_run ON change_approvals (tenant_id, run_id)
  WHERE run_id IS NOT NULL;

-- The page just before a change was submitted. run_proofs keeps the page after it.
CREATE TABLE run_proofs_before (
  tenant_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  content_type TEXT NOT NULL,
  image BLOB NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, run_id)
) STRICT;
