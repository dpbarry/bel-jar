-- Publishing (plan 06 m3, docs/MARKETPLACE.md §3). Additive only: the Worker
-- before it never reads this table, so it may be applied first.
--
-- A listing is a project put where others can find it: its title, summary and
-- tags. What it shows is the newest version with a verdict that lists it
-- (Types only or Checked), read from `submissions`; until there is one, it is a
-- draft its people alone see. `id` is the listing's public address, 128 random
-- bits: nothing else about it names the project or the account. Unpublishing
-- deletes the row; so do deleting the project and deleting its owner's account.
CREATE TABLE listings (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  tags TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) WITHOUT ROWID;
