-- The verifier's queue (plan 06 m2, docs/MARKETPLACE.md §2). Additive only:
-- the Worker before it never reads this table, so it may be applied first.
--
-- A submission is one version of a project sent to be checked: `waiting`, then
-- `checking` under a lease (a verifier that dies mid-check lets it run out, and
-- the next claim takes the submission again), then `done` with its verdict
-- (JSON: level, reasons, runtime, time, log). One per project and version.
-- Deleting the project or the owner's account deletes its submissions.
CREATE TABLE submissions (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL,
  owner TEXT NOT NULL,
  version INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  state TEXT NOT NULL,
  lease TEXT,
  lease_until INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  verdict TEXT,
  checked_at INTEGER,
  UNIQUE (project, version)
) WITHOUT ROWID;
CREATE INDEX submissions_by_state ON submissions (state, created_at);
