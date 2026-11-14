# Marketplace and verification

Plan phase 06 (the plan of record is the BelJar Online artifact). A published proof looks and
behaves like a bundled example, and a listing means nothing until a server has checked it. The
verdict is defined first (§1); the verifier (m2), publishing (m3), the Library (m4, docs/LIBRARY.md), verdicts as
notices (m5) and stars, tags and attribution (m6) are built on it.

## 1. The verdict (m1)

Ratified by Dean on 7 November 2026. Three levels, never one badge. One table names them,
`LEVELS` in [`js/verify/verdict.mjs`](../js/verify/verdict.mjs), and every surface reads it.

| Level | Means |
|-------|-------|
| **Checked** | Beluga checked types, coverage and termination for every theorem: each declares its totality, none is trusted, no hole is open, and Beluga accepts the project with coverage checked everywhere |
| **Types only** | Beluga accepts the project as written, and something it proves Beluga was not asked to check. The reasons say what, theorem by theorem |
| **Failed** | Beluga refuses the project as written |

⛔ **Beluga is the arbiter** (Dean, 12 November 2026). The verdict makes sure Beluga was asked
everything, and takes its answer. It does not judge a declared measure itself, even where Beluga's
termination check is known to be weak (below).

A verdict is `{ level, label, reasons: [{ file, line, theorem, words }], units, runtime, at, log }`.
`runtime` names the Beluga that ran (the build, its stamp, the Beluga-W commit), `at` when, and
`log` is both runs' output with every location named by its file.

### How it is reached

1. **Units.** Each suite (`.cfg`) is one; each Beluga file no suite names is another, with the
   files before it, exactly as the editor checks it. Every file is in at least one unit.
2. **As written.** Beluga checks each unit. A refusal is Failed.
3. **Coverage everywhere.** The same unit with `--coverage` first and `--warncoverage` taken out.
   A refusal here is Types only: coverage a file only warned about, or never asked for.
4. **What was asked**, read from the parse ([`js/verify/declarations.mjs`](../js/verify/declarations.mjs))
   as Beluga reads it, so a declaration in a comment is nothing: every theorem declares its
   totality (without one, Beluga does not check termination at all); `/ trust /` is Types only;
   a declaration under `--not` belongs to no theorem (Beluga expects it to fail and never adds
   it); no hole is open, in a theorem or outside one.

Of the three false proofs in the 273 baseline, the two Beluga never checked (`exTRel`, `exTRel'`:
no totality declaration) are Types only, as fixtures in `tests/test-verdict-beluga.mjs`. The third
(`halts_step` under the measure the search invented) is accepted by Beluga, so it would be
Checked; the search no longer completes it (`circularSelfCalls`, 2026-08-17).

Over the bundled library (12 November 2026, every folder a project): 49 projects, 6 Checked, 31
Types only, 12 Failed. Types only is almost all one reason, 321 theorems with no totality
declaration; Failed is files Beluga refuses as written (test suites, alternates).

### What Beluga's termination check is known to accept

Measured on 7 and 12 November 2026, recorded here and not acted on (Beluga is the arbiter):

- **A proof of False.** With `LF bot : type = ;` (no constructors), Beluga accepts
  `rec boom : [⊢ bot] = bad [⊢ z] [⊢ z] [⊢ refl] [⊢ refl]`, where `bad` is
  `{M:[⊢ nat]} {N:[⊢ nat]} {E:[⊢ eq M N]} [⊢ eq M N] → [⊢ bot]` under `/ total 3 /` with the body
  `mlam M, N, E ⇒ fn e ⇒ case e of | [⊢ refl] ⇒ bad [⊢ M] [⊢ M] [⊢ E] e`. The split on `e` refines
  `N := M`, `E` is rebuilt in the branch still marked inductive, and Beluga makes an induction
  hypothesis for `E` itself (`total.ml`, `gen_rec_calls`). Measuring `e` instead, or leaving out
  the `case`, Beluga refuses.
- **A theorem that proves itself**, the same way: `halts_step` under `/ total 1 /`, with
  `mlam S => fn s => case s of | [ |- halts/m X X1] : [ |- halts M] => halts_step [ |- S] s`.
- **A named measure on an implicit argument.** `/ total s (f s _ _) /` counts implicit arguments
  (a numeric measure skips them), so `s` can name one.
- **A function that never terminates under `/ total {a b} /`.** One induction hypothesis per
  listed argument, the others free, so any one of them shrinking passes.

### Decided (proposed 7 November, Dean agreed 12 November)

- An open hole is Types only, not Failed: Beluga accepts the file; the reason names the hole.
- Every theorem needs a totality declaration, a program as much as a proof. An evaluator that is
  meant to loop keeps its project at Types only, and the reason names it.
- A file no suite names is checked as the editor checks it, and if it fails, the project fails.

Beluga's gaps above are recorded, not reported upstream (Dean, 12 November); nothing in
`Beluga-W/src/core/` is changed for them.

## 2. The verifier (m2)

Built 12 November 2026, the Pi itself later. **The verifier asks for work; nothing calls it.** It
holds a secret the Worker knows (`VERIFIER_SECRET`), and nothing listens on it: no tunnel, no
open port. When it is down, submissions wait.

**A submission** is one version of a project sent to be checked: a row in `submissions`
(migration `0008_submissions.sql`), one per project and version, `waiting`, then `checking`
under a lease, then `done` with its verdict. Made on the wire by `submit(pid, { version })`
(version 0: the head, as it is now) and read by `submissions(pid)`, for anyone on the project
(publishing, m3, builds on it). Deleting the project or the account deletes its submissions.

**The verifier's two calls** (`server/verifier.mjs`, `Authorization: Bearer <secret>`, 404 when
the Worker has no secret):

- `POST /api/verifier/claim` → `{ job: null }` or `{ job: { id, version, files, lease, leaseMs } }`:
  the oldest waiting submission, or one whose lease ran out (a verifier that died mid-check),
  claimed in one compare-and-set. `files` are that version's, with their texts. After
  `MAX_ATTEMPTS` leases that ran out, the submission is done as Failed ("The verifier stopped
  three times while checking it"), so one project cannot hold the queue.
- `POST /api/verifier/verdict` `{ id, lease, verdict }` → `{ ok }`: only under the lease it was
  given; the verdict is checked for shape and size before it is kept.

**The verifier's program** (`scripts/verifier/verifier.mjs`, run on the Pi with `BELJAR_URL` and
`VERIFIER_SECRET`): it polls; for each job it starts `scripts/verifier/check-one.mjs` as a child
process with a memory cap (`--max-old-space-size`) and a time limit, which checks the files with
`js/verify/verdict.mjs` on the site's own default runtime build, and prints the verdict. Past the
time limit the child is killed and the verdict is Failed, "It ran past the time limit". Each
verdict names its runtime: the build, its stamp, the Beluga-W commit.

**On the Pi, later** (Dean): its own user with no network but the Worker's address, the program
as a service that restarts, and the secret set on both sides
(`npx wrangler secret put VERIFIER_SECRET`).

## 3. Publishing (m3): decided by Dean, 12 November, all as proposed

A listing is a project put where others can find it (the Library, m4), carrying the verdict of the
version it shows. The verifier (§2) is the gate: a listing means nothing until it has a verdict.

1. **Its own window, "Publish…"**, beside Share… (the Project menu, home's row menu, the palette).
   Sharing is "send this to someone"; publishing is "put this where anyone can find it", with a
   title, a summary and tags, and it deserves the room.
2. **What is published is a version, never the head as it moves.** Publishing sends the project as
   it is now to be checked. Publishing again later sends the newer version, and the listing goes on
   showing the last version that has a verdict until the new one has its own ("Checking…" beside it).
3. **A draft until its first verdict.** Before that, only you see it, as Draft. Types only and
   Checked are listed, each saying its level; a Failed version is not listed, and you see why.
   Verification is the gate, not curation.
4. **Title** (the project's name to begin with), **a summary** of a few sentences (up to 280
   characters), and **up to five tags**, typed freely.
5. **The owner publishes and unpublishes**, as the owner manages people. The listing names the owner
   and the collaborators by GitHub handle.
6. **Unpublish** takes it out of the Library at once. The submissions and their verdicts stay with the
   project, as its history, until the project is deleted.
7. **What a reader opens** is the reading page of the listed version (as a version link shows it,
   §5.12 of PERSIST), with its verdict and reasons at the top, and Open in BelJar to copy it.

**Built 12 November.** Server: migration `0009_listings.sql` (a listing per project: title,
summary, tags, a public id), `publish` / `unpublish` / `listing` on the wire (protocol.mjs
`normalizeListing`, `listingView`: what a listing shows is read from its submissions, so nothing
is kept twice), on both servers, held by `publishRules` in the protocol suite (verdicts posted
through the real queue on D1). The window, `js/ui/publish-window.mjs`, is 27rem, narrower than Share (no address to hold). The circle after
its title (Settings' own, `js/ui/info-popover.mjs`) says, in one paragraph, where a published project goes and
that later edits need publishing again. Not published, it opens on the form.
With a listing, one line says how it stands above the form, a label in the level's colour (Draft,
Not listed, Checked, Types only), a sentence, and Unpublish at its end; under it a newer version waiting or failed, and
the reasons when there are any. Then the listing's words, with no placeholders (Dean, 12 November:
"Tags (comma-separated)" says how tags are typed), and in the footer how many files go, then Publish (or Publish again)
for the owner; a collaborator sees how it stands. Publish… is in the Project menu, home's row menu and
the palette (`project.publish`). On the kit page in every state, both themes; the end-to-end
probe is `node scratch/probes/probe-publish.mjs` (publish, Draft, the verifier's own program run
once, Listed: Checked; a newer version, Types only and why; Unpublish). The reader's page and
the Library are m4.

## 4. The Library (m4): built 13 November

Explore and the Library are one thing (Dean, 12 November): **docs/LIBRARY.md**. A listed project is a
record beside the bundled ones, found on home's Library view and in the editor's panel and window, and
read at `/library/<listing id>`: its words, its people by handle, the verdict and version it shows, and
that version's files (`GET /api/library`, `GET /api/library/<id>`, §6 there). The probe above goes on
to find and read it in the Library signed out on another device, and to find it gone after Unpublish.

## 5. Verdicts reach you (m5): built 13 November

The first notice the server makes. When the verifier posts a verdict (`server/verifier.mjs`, including
one it gives up on after three leases and one whose version is gone), everyone on the project gets a
row in **`notices`** (migration `0010_notices.sql`), the owner and every member, whether signed in or
not (`sync-store.mjs` `noticeVerdict`; `memory-server.mjs` the same). A row holds facts, not words
(`protocol.mjs` `verdictFacts`: the version, the level, the listing's title if it is published, the
first reason); an account keeps its newest 100 (`NOTICE_LIMIT`, which `privacy.html` states and
`tests/test-privacy-page.mjs` holds). Deleting the project deletes the notices about it; deleting an
account, the notices for it and about its projects (`deletion.mjs`).

Two transport methods, on both servers and in `publishRules` and the worker test: `notices()` (the
account's, newest first) and `markNotices({ read, dismiss })` (another account's ids change nothing).

The page (`js/ui/remote-notices.mjs`, started by the frame on home and in the editor) asks when it loads,
when sync first starts, and whenever it comes back into view (focus, visibility; asks closer than five
seconds apart are one), never on sync's rounds. The words are the page's: "Predecessor is Checked",
"Version 1: Beluga checked types, coverage and termination. It's in the Library."; Types only gives the
first reason; Failed says "Beluga refused …". The card's tag says publishing. Read here (opening the
bell) or dismissed here goes back to the server, so it is read or gone on every device; a dismissal made
offline waits, and the notice stays gone meanwhile (`notification-store.mjs` `applyRemote`, `onRemote`).
Signed out, the account's notices leave the bell.

Gates: `tests/test-remote-notices.mjs` (the words; two devices on the reference server; offline), the
protocol suite and `test-sync-worker.mjs` (a member hears it too; the cap; a deleted project's notices
go); `node scratch/probes/probe-publish.mjs` (the verifier runs, the owner's bell has "Predecessor is
Checked" unread; another device signed in only afterwards finds it read; dismissed there, it is gone from
the first).

⛔ Migration 0010 is additive: `npx wrangler d1 migrations apply DB --remote` before the push.

## 6. Found by tag and by author (m6): built 13 November

The plan's test, "a listing can be found by tag and by author", in the Library as it is
(docs/LIBRARY.md): a published project's tags are among the catalogue's Tags and narrow Everything to
it; search finds it by any of its people, `@dean-b` or `dean-b`; and on a record's page each tag
opens the catalogue narrowed to it and each person searches for their work (on home and in the
editor's window). `probe-publish` finds the listing both ways signed out; `probe:library` follows a
tag and an author from a record. Stars are not built: they would be a table of their own, and
nothing yet needs ranking that the order (Recently added, Title) does not give.
