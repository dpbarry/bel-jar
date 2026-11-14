# The Library

The Library is where Beluga developments are found and read: the ones that come with BelJar, and the
projects people publish (docs/MARKETPLACE.md §3). It was the editor's file tree of examples; since
13 November 2026 it is one catalogue of **records**, a view of home and a panel and window in the
editor, and Explore (m4) is the same thing. Designed with Dean on 12 and 13 November 2026 (the mockup
is `scratch/mock/library.html`).

## 1. Records

A record is one thing to find and open: a folder of the library shown as a whole, or a published
project. Every surface reads the same shape (`js/library/records.mjs`):

`{ id, title, summary, tags, authors | handles, source?, lines, verdict?, files: [{ path, lines, items }], open? }`

- **`library/catalog.json`** is what people write: each record's `id` (its address, `/library/ID`),
  `leaveOut` (files of its folder it does not hold, §2),
  `folder` under `library/data`, `title`, `summary` (up to 280 characters, as a listing's), one to five
  `tags`, `authors` as the files name them (never guessed), an optional `source` (a venue a README or
  the folder names), and an optional `open`, the file a record opens on. And **`fundamentals`**: the
  curated shelf, in its order (Dean, 13 November: Beluga by example, Peano arithmetic, Natural
  deduction, Evaluation is deterministic, Progress and preservation, Counting variables, Cut
  elimination, Weak head normalization).
- **`library/records.json`** is generated (`npm run library:refresh`, part of `npm run build`;
  `library/refresh-records.mjs`): each record's files in order (folder by folder, Beluga before Elf, a
  suite after its files), their lines, and the theorems in each Beluga file, read with the reading
  page's own parser (`js/share/share-render.mjs` `outline`), so that search finds a record by a
  theorem inside it. `--check` fails when it is stale (`tests/test-library-records.mjs` runs it).
- The Fundamentals are in Everything too, so a search or a tag never misses one.
- `library/sync-cfgs-from-beluga-w.mjs` copies the suites from Beluga-W, and a folder's `.lf`
  signatures as `.elf` (a BelJar project knows `.bel`, `.elf` and `.cfg`; Beluga reads a signature
  whatever its name ends in). Before this, lp-horn's suites and signatures were missing and every one
  of its files was refused.

## 2. Verdicts

`npm run library:census` checks every record as the verifier checks a published version
(`scripts/verifier/check-one.mjs`, the same memory cap and time limit, the site's default runtime)
and writes `library/verdicts.json`; the refresh puts each level in `records.json`.

⛔ **A bundled record never says Failed** (Dean, 12 November). A record whose census failed shows no
verdict at all, and the census prints why so it can be fixed, never labelled.

Census of 13 November: Checked 6, Types only 30, none without a verdict. Seven records had failed
only on files Beluga-W's own test never loads (its rule: where a folder has suites, only the suites
are tested): Twelf originals beside their Beluga versions, and drafts outside any suite that lack
what they need. The catalogue leaves those out (**`leaveOut`**, a record's paths; Dean, 13 November),
the refresh and the census alike (`refresh-records.mjs` `recordPaths`): bigstep-deterministic,
small-step, cut-elim, church-rosser, compile, lp-horn and tapl. `tests/test-library-records.mjs`
holds every record to a verdict, and what is left out to files that are there.

## 3. The Library on home

`/library` is home's document showing the catalogue instead of the projects, and `/library/ID` one
record (`index.html?library` and `index.html?library=ID` on a static server; `js/frame/routes.mjs`
`libraryUrl`, `recordOf`). The header names the two views, Projects and Library; switching between
them is a new history entry in the same document (`Routes.show`), never a new page, and Back goes
back (`js/home/home-library.mjs`). Home's third tile, Browse the library, goes there. The Worker
answers `/library` and `/library/ID` with home (`server/worker.mjs` `LIBRARY_PATH`; `/library` is in
`run_worker_first` because the folder `/library/` would answer it); the files under `/library/` are
files. ⛔ `index.html` names its scripts and styles from the root, or they would load from under
`/library/`.

The catalogue (`js/library/catalogue-view.mjs`), one column of 46rem:

- **Search**, `/` from anywhere on the page: every word must be found in a record's title, summary,
  tags, people, source, file names or theorem names. Ranked title first. Case and accents are folded,
  and `lambda` finds λ. A record found only by what is inside it says where, on a line of its own
  (`normal.bel · normal2exp`). Matches are marked. Escape clears.
- **Fundamentals**: the shelf, two columns, numbered because the order is meant as a path.
- **Everything**: one row per record (title, who, one line of summary, the number of
  files), every record, no Show more (Dean, 13 November). **Tags** narrows it to one tag; the order is **Recently added**
  (published projects newest first, then the bundled ones in the catalogue's order) or **Title** (A to
  Z, a leading article ignored).

## 4. A record's page

`js/library/record-view.mjs`, 64rem: Library (back), the title, who and the source, the link button
and Open a copy; the verdict and tags; the summary. Each person is a button that searches the
catalogue for their work, and each tag one that opens it narrowed to that tag (m6,
docs/MARKETPLACE.md §6); then the record's files beside the open one's
code. The files are a tree, as the explorer draws a folder (`js/library/file-tree.mjs`): folders first,
each opened and closed by its chevron, then the files in the record's order. There is no outline of
theorems under the open file (Dean, 13 November: not helpful enough). A file chosen is in the
address (`#path`), so a reload or a copy of the link opens the same file.

**What Beluga checked** (Dean, 13 November: why so few are Checked?). Under the summary, one
sentence: "Beluga checked termination for 4 of 13 functions." (on a Checked record, termination and
coverage for all of them), then any cases coverage found missing. **What wasn't checked** opens the
list: each function with why (no totality declaration, trusted, holes open) and where, a click
opening its file at its line. Made by `js/verify/checks.mjs` from the verdict's reasons and the
count of functions (`declarations.mjs` `functionCount`, the reading the verdict makes): baked into
`records.json` for a bundled record (`checks`), counted on the page for a published one (its listing
read carries the reasons; the lazily loaded parser counts). A record with no verdict says nothing.
⛔ A list never shows a verdict mark: in a list it read as a grade (Dean, 13 November). The record's
page has the verdict and this account.

The code is set at 11.5px (`--lib-code-size`; Dean, 13 November: it was too large).

The code is spelled as the editor spells it (the default aliases, `js/editor-src/alias-map.mjs`: one
table, read by the editor's `aliases.mjs` too) and highlighted with the editor's tags. The parser that
does it is a script of its own, `js/library-code.js`, loaded the first time a record is shown
(`js/library/code-loader.mjs`): home's bundle stays without it. Until it has come, and if it never
does, the code is drawn plain and numbered.

**Open a copy** makes a project of the record's files, as Import folder does
(`workspace/import-project.mjs`), named for the record and open on its file, and goes to it.

**Right-clicks** (`js/library/library-menu.mjs`: a row says what it offers, the app's own menu shows
it, in the Library window's layer when it is open). On home a record in the catalogue offers Open,
Open in a new tab, Open a copy and Copy link; a file on its page offers Open a copy (that file alone),
Copy contents and Copy link (to the page open on that file); a folder, Open a copy (what is inside it).
A row with nothing to offer keeps the browser's menu.

## 5. The editor

- **The panel** (`js/library/library-panel.mjs`, drawn by `panel-view.mjs`): records, not folders.
  The header keeps the editor's own search (the magnifier that unfurls) and adds **Open as a
  window**. ⛔ A click on a record opens it in the window; nothing drops down in the panel (Dean,
  13 November: "click to open record view, no dropdowns"). ⛔ A row pointed at only lights up: no
  buttons over it ("too clashy"); **Add to this project**, Open a copy and Copy link are its
  right-click. Everything has no count here (the window and home's page keep theirs), and the tag
  button sits on the label's centre line. Adding a whole record puts a record of one file at the top level and a
  larger one in a folder named after the record, through the upload plan (name conflicts asked about
  as an upload's are).
- ⛔ **Adding never jumps** (Dean, 13 November): the file being worked on stays open, and a toast
  says what went where ("Added nd.elf to this project.", "Added Hilbert and natural deduction to
  this project, in fol/.", "Added iscan.bel to test.cfg."; `addedWords`). The one success toast
  in the editor's Library, because without it nothing on screen would change.
- **A file or a folder on its own** (Dean, 13 November: the old panel could add one, and this must
  too). Its **+**, or a right-click, offers: **Add to this project** (a file by its name, a folder by
  its name with what is inside, at the top level); **Add to** the open file's folder; **Add to a
  suite** (a file: into the suite's folder and first in its list, one entry per active suite of the
  project, `activeSuites`); **Insert at cursor / top / bottom** of the open file (closing the window);
  **Open a copy** (a project of that file or folder alone); **Copy contents** and **Copy link**. Text
  is spelled and laid out as the editor would (`prepare`). On a record's files in the window.
- **A record's right-click**, in the panel and the window's catalogue: Open, Add to this project,
  Open a copy, Copy link.
- **The window** (`js/library/library-window.mjs`): the same catalogue as home's page, starting on
  the panel's search when it has one, and a record drawn in place, offering Add to this project
  beside Open a copy, and the + on each of its files and folders. Escape in its search clears it
  first, then closes.
- **The palette's `/`** goes to a record, on both pages (the editor opens it in the window).

The old preview and `library/manifest.json` are gone; what they did for a single file is above.

## 6. Published projects

A listed project is a record (docs/MARKETPLACE.md §3: Types only and Checked are listed, a draft and a
Failed version never). Two reads, to anyone, never cached, so Unpublish takes it out at once:

- `GET /api/library`: every listed project, newest first, up to 500 (`LIBRARY_LIMIT`): what its owner
  wrote, the GitHub handles of the people on it (the owner first), the verdict and version it shows,
  its files by path.
- `GET /api/library/<id>`: one, with that version's texts and suites, and its verdict's reasons
  (what the page lists as not checked); 404 when it is not listed, 413 past a link's size limit.

One view makes both (`js/persist/sync/protocol.mjs` `libraryEntry`), on both servers
(`memory-server.mjs`, `server/sync-store.mjs`, the D1 one in a fixed number of reads whatever the
count), held by `publishRules` in the protocol suite. The page asks for them only once it knows a
server answers (`whenServer`: the account's first answer), so a static server stays quiet; until they
come, and where none do, the bundled records are the Library. A published record is named by its
listing's id (`/library/<22 characters>`), shows its people by handle, and its page reads the listing,
files and all. `privacy.html` says what anyone can read of a published project.

## 7. Gates

- `tests/test-library-records.mjs`: the catalogue, the files and `records.json` agree; no bundled
  record says Failed; search, words and order; loading once; adding; the addresses.
- `tests/test-routes.mjs` §2c (the addresses), `tests/test-home.mjs` (home shares the Library's
  views but not the editor's panel, window or the parser; 705 KB), the protocol suite on both servers.
- `npm run probe:library` (in `npm run probe`): home's two views, the catalogue, tags, a theorem
  found, no verdict mark in a list, a record's tree (no outline) and its address, the code's size,
  what Beluga checked and a row of it opening its line, right-clicks on home, a copy
  opened, the panel's add, a record opened in the window from the panel (nothing drops down), one
  file added alone and into a suite, a file inserted into the open one (its menu above the window),
  the palette.
- `node scratch/probes/probe-publish.mjs`: published, verified, then found and read in the Library
  signed out on another device, and gone once unpublished.
