-- Notices the server makes (plan 06 m5, docs/MARKETPLACE.md §5). Additive
-- only: the Worker before it never reads this table, so it may be applied first.
--
-- One row per person a notice is for: a verdict reaches everyone on the project
-- it is about (the owner and the members) when the verifier posts it, whether
-- they are signed in or not. What the row holds is the facts (the project, the
-- version, the level, the listing's title, the first reason); the words the
-- bell shows are the page's. `read_at` follows the person across devices, and
-- dismissing deletes the row, so it goes from every device. An account keeps
-- its newest NOTICE_LIMIT. Deleting the project deletes the notices about it;
-- deleting an account deletes the notices for it.
CREATE TABLE notices (
  id TEXT PRIMARY KEY,
  account TEXT NOT NULL,
  project TEXT NOT NULL,
  facts TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  read_at INTEGER
) WITHOUT ROWID;
CREATE INDEX notices_by_account ON notices (account, created_at);
CREATE INDEX notices_by_project ON notices (project);
