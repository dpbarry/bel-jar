-- Collaborators (plan 05 s5, docs/PERSIST.md §5.13). Additive only: the Worker
-- before it never reads these tables, so it may be applied first.
--
-- A member reads and writes a project as its owner does; the project's texts
-- stay in the owner's pool. An invitation to a GitHub handle that has never
-- signed in waits in `invites` (the handle in lower case, as GitHub compares
-- them) and becomes a member row the next time that account asks for its
-- heads. A project has at most one invite link, `join_links`, 128 random bits.
-- Deleting the project deletes all three (in the transaction of its deletion
-- version), and so does deleting the owner's account.
CREATE TABLE members (
  project TEXT NOT NULL,
  account TEXT NOT NULL,
  since INTEGER NOT NULL,
  PRIMARY KEY (project, account)
) WITHOUT ROWID;
CREATE INDEX members_by_account ON members (account);

CREATE TABLE invites (
  project TEXT NOT NULL,
  handle TEXT NOT NULL,
  since INTEGER NOT NULL,
  PRIMARY KEY (project, handle)
) WITHOUT ROWID;
CREATE INDEX invites_by_handle ON invites (handle);

CREATE TABLE join_links (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
) WITHOUT ROWID;
