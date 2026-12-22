-- One picture of the page each run read its result from (ADR 0011). Deleted with its run.
CREATE TABLE run_proofs (
  tenant_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  content_type TEXT NOT NULL,
  image BLOB NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, run_id)
) STRICT;
