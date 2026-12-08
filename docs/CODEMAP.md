# BelJar code map

Durable atlas of where things live. Orientation only — product specs and open plans are indexed in [`README.md`](README.md).
Commands and architecture: [`AGENTS.md`](../AGENTS.md), [`.cursor/rules/`](../.cursor/rules/).

## Two-layer runtime

BelJar is **two runtimes glued by globals**, not one modular app:

```
edit.html                  the editor, on one project (/edit?p=ID)
  ├─ css/style.css         (@import cascade → css/*.css, css/components/)
  ├─ js/                   shell domains + editor-src + editor-cm.bundle.js
  │    ├─ app/ commands/ status-strip/ persist/ harpoon/ beluga/ explorer/ library/ ui/ workspace/ repl/
  │    └─ editor-src/ → bundled to editor-cm.bundle.js
  ├─ beluga_web_wasm_cps.bc.wasm.js   Beluga (wasm_of_ocaml, the default), in workers
  │    (beluga_web_wasm.bc.wasm.js, Wasm; beluga_web.bc.js, js_of_ocaml, where Wasm cannot run)
  └─ js/shell.js           product shell after clients + editor

index.html                 home: the projects, and signing in (/)
  ├─ css/style.css + css/home.css
  └─ js/home.js            its own bundle (js/home.mjs): no editor, no Beluga

share.html                 a project someone shared, read only (/s/ID)
  ├─ css/tokens.css + base.css + source-hl.css + share.css   (no style.css)
  └─ js/share.js           its own bundle (js/share.mjs): the parser and the tags, nothing else
```

The two pages, and every address between them, are [PERSIST §5.11](PERSIST.md).

| Layer | Path | Role |
|-------|------|------|
| Shell | `js/{app,commands,status-strip,persist,harpoon,beluga,explorer,library,ui,workspace,repl}/`, `js/shell.mjs` | Product boot → `shell.js` |
| Editor core | `js/editor-src/` → `js/editor-cm.bundle.js` | AST, semantics, prover, CM extensions |
| Beluga | `beluga_web_wasm*.bc.wasm.js` + `.assets/` (Wasm), `beluga_web.bc.js` (JS fallback), `js/beluga/` | Surgical checker on **web workers**, one build for every slot (`beluga-client.js` `BUILDS`) |
| Corpus | `library/` | Bundled examples, `catalog.json` (the records), `records.json` and `verdicts.json` (generated) |
| Test fixtures | `tests/fixtures/` | Sample Beluga sources for unit tests |
| Server | `server/` | The Cloudflare Worker: the sync API on D1 and R2, and GitHub sign-in with sessions ([PERSIST §5.7](PERSIST.md)); `deletion.mjs` deletes an account and runs the daily job; `server/wrangler.jsonc` is local development only |
| Home | `js/home/home.mjs`, `js/home.mjs` (the bundle's entry), `css/home.css`, `index.html` (the x and the λ behind the column: `scripts/home-letters.mjs`) | One column ([UI §0](UI.md)): the name, the ways to start, every project as its name and when, Search. What a row says, the order, the keyboard, a project the address asked for, an empty list that waits to be sure. ⛔ It makes no project and loads nothing of the editor (`tests/test-home.mjs`). What it shares with the editor is shared as modules, never copied: `js/workspace/import-project.mjs` (a folder as a new project), `js/ui/menu-trigger.mjs` (a button that opens a menu) |
| Between the pages | `js/boot/page-transition-core.mjs`, `css/page-transition.css`; `js/boot/boot-project.mjs` (what early boot may know of a project); `js/home/preload-editor.mjs`; `js/commands/shared-commands.mjs`, `js/home/home-commands.mjs`; `js/ui/list-step.mjs` | The browser's animation of the navigation, and the little of it that is ours (which row, a plain cut when motion is held back, transform-only boxes); the start page; the editor's scripts fetched ahead from home; the commands both pages run, attached once ([PERSIST §5.11](PERSIST.md)) |
| Addresses | `js/frame/routes.mjs` | ⛔ The one owner of every address and every navigation: `homeUrl`, `editUrl(id)`, `shareUrl(id)`, `libraryUrl(id)`, `signInUrl`, `go`, `show` (home's views), `reportIssue`. Nothing else assigns `location` (`tests/test-routes.mjs`) |
| The Library | [`docs/LIBRARY.md`](LIBRARY.md) first; `library/catalog.json` (what people write) → `library/refresh-records.mjs` → `library/records.json`; `library/census.mjs` → `library/verdicts.json`; `js/library/` (`records.mjs` the one shape and search, `catalogue-view.mjs`, `record-view.mjs`, `panel-view.mjs`, `library-panel.mjs` the editor's panel and what adding does, `library-window.mjs`, `file-tree.mjs` a record's files, `library-menu.mjs` right-clicks and +, `code-loader.mjs` + `js/library-code.mjs` the parser loaded when first needed); `js/home/home-library.mjs` (home's Library view) | Bundled records and published projects in one catalogue: home's second view at `/library`, the editor's panel and window. ⛔ A bundled record never says Failed |
| Sharing | `js/share/` (the reading page: `share-page.mjs` draws, `share-render.mjs` highlights and outlines, `share-fetch.mjs` asks the server), `js/share.mjs`, `share.html`, `css/share.css`; `js/ui/share-window.mjs` (Share…: links, and the People on a project, PERSIST §5.13); `server/migrations/0007_members.sql` (members, invites, invite links); `server/migrations/0006_shares.sql` | Links anyone can read ([PERSIST §5.12](PERSIST.md)). The highlight tags are one table, `js/editor-src/highlight-tags.mjs`, read by the editor, the Library's record pages and the reading page; their classes are `css/source-hl.css`. ⛔ The reading page loads no editor and no Persist (`tests/test-share-page.mjs`) |
| Verification | `js/verify/` (`verdict.mjs`: the units, the two Beluga runs, the level; `declarations.mjs`: what each theorem's totality declaration asks, read from the parse); the verifier: `server/verifier.mjs` (the queue and its two routes), `scripts/verifier/` (the program the Pi runs, and the child that checks one job), `server/migrations/0008_submissions.sql`; publishing: `js/ui/publish-window.mjs` (Publish…), `server/migrations/0009_listings.sql`; verdicts in the bell: `server/sync-store.mjs` `noticeVerdict`, `server/migrations/0010_notices.sql`, `js/ui/remote-notices.mjs` (pull on load and focus, read and dismissed everywhere); what a record's page says was checked: `js/verify/checks.mjs` | The verdict on a version of a project: Checked, Types only or Failed ([MARKETPLACE §1](MARKETPLACE.md)). Runs where the runtime runs: in Node on the verifier (m2), or anywhere `checkFromString` answers. ⛔ Beluga is the arbiter: the verdict makes sure Beluga was asked everything and takes its answer |
| Account | `js/account/` | The page's side of accounts and sync: the avatar (`avatar.mjs`: a GitHub identicon is inset on its own background, a photo fills the circle), sign-in adopting every project, signing out, and sync shown where it belongs (`sync-ui.mjs`: the cloud beside the project name, drawn by `cloud-glyphs.mjs`, the strip, the explorer marks). Review differences is `js/ui/review-differences.mjs`, and Changes made offline `js/ui/review-offline.mjs`; the summary every tab shares is `js/persist/sync/sync-status.mjs` |

**Seam:** shell does **not** ES-import `js/editor-src/`. Glue is `window` system-noun globals (`Persist`, `BelEditor`, `Harpoon`, …) plus `beljar:*` events. Legacy `BelJar*` names are compat aliases ([`beljar-window-aliases.mjs`](../js/compat/beljar-window-aliases.mjs)). Soft `typeof` only at editor / Beluga / session edges; peers inside `shell.js` call each other directly.

**Shipping:** edit `.mjs` → `npm run build:shell` / `node scripts/build-editor.mjs`. Import order in [`shell.mjs`](../js/shell.mjs) is load-bearing. Do not hand-edit generated `.js`. Clients (`beluga-client.js`, `harpoon-client.js`) stay classic. Doc index: [`docs/README.md`](README.md). Archive: [`docs/archive/`](archive/).

**Naming (durable):** system nouns for editor-src modules and CM factories; Beluga product nouns (`beluga-parser*`, `beluga()`, …); CSS `bel-editor--*` / `bel-hl-*` stay. New modules land in domain folders — see `.cursor/rules/beljar-codemap.mdc`.

## Domains — start here

| Domain | Start here | Also look in |
|--------|------------|--------------|
| **Mount / public API** | [`editor.mjs`](../js/editor-src/editor.mjs) | Shell-facing barrel |
| **Parser / grammar** | [`beluga.grammar`](../beluga.grammar) | `beluga-parser*`, `beluga-tokens`, `language`, `tree-walk`; ⛔ what declares a name is `tree-helpers.mjs` `declaresName`, one rule for every reader (symbols, the names walk, hover, Harpoon's constructors, suite lint, the indenter, the sticky header, the lint): error recovery makes an LF declaration out of any stray word (`tests/test-declares-name.mjs`) |
| **Semantic / checking** | [`semantic-engine.mjs`](../js/editor-src/semantic/semantic-engine.mjs) | `semantic/*` |
| **Prover / holes** | [`prover-orchestrator.mjs`](../js/editor-src/prover/prover-orchestrator.mjs) | `prover/*` (hyp, moves, candidates, synth, certify, hole-*) |
| **Case completion** | [`docs/case-completion.md`](case-completion.md) first; [`case-fill.mjs`](../js/editor-src/prover/case-fill.mjs) (plan the missing cases, fill one) | `prover/case-*`: `case-arms` (the arm reader), `case-pieces`, `case-lookup` (renaming by the signature), `case-assignment` (the table), `case-fill-job` + `case-fill-worker` (built to `js/case-fill.worker.js`, a classic worker with its own Beluga), `case-fill-scheduler` (when), `case-fill-store` (what is known); on screen [`ide/case-ghosts.mjs`](../js/editor-src/ide/case-ghosts.mjs) |
| **Harpoon (dual)** | [Harpoon dual](#harpoon-dual) | Shell lab UI vs editor-src model — globals only |
| **IDE chrome** | [`ide/`](../js/editor-src/ide/) | Rename, fold, hover, lint, inspector, cfg/suite, [`completion/`](../js/editor-src/ide/completion/) (`classify` → `contributors` → `weigh`; holes use assembled code + `offsetLines`) |
| **Graph** | [`graph-view.mjs`](../js/editor-src/graph/graph-view.mjs) | `graph/*` |
| **Format** | [`document-format.mjs`](../js/editor-src/format/document-format.mjs) | `format/*` |
| **Perf tracing** | [`check-trace.mjs`](../js/editor-src/perf/check-trace.mjs) | `perf/*` |
| **Commands / keys** | [`command-registry.mjs`](../js/commands/command-registry.mjs) | `commands/*` — catalogue (metadata) + attached behaviour; `Keybindings`, the palette, the command line and Available Keys are all projections of it. Modal keymaps: `editor-src/ide/modal/*`, assembled by `keymap-style.mjs`. See [`COMMANDS.md`](COMMANDS.md) |
| **Status strip** | [`status-strip-view.mjs`](../js/status-strip/status-strip-view.mjs) | `status-strip/*` — status strip under the editor pane (shell-owned sibling of `.editor-body`, not a CM panel); fed by [`status-strip-feed.mjs`](../js/editor-src/ide/status-strip-feed.mjs) + `beljar:file-lint` |
| **Shell UI** | [`app.mjs`](../js/app/app.mjs) → generated `app.js` | `app-*.mjs` peels; explorer / library / settings |
| **Persist / workspace** | [`docs/PERSIST.md`](PERSIST.md) first; [`store.mjs`](../js/persist/store.mjs) (the only owner of storage), [`migrations.mjs`](../js/persist/migrations.mjs) (the step from each stored format to the next: a format change adds one, and older data is never deleted), [`settings-schema.mjs`](../js/persist/settings-schema.mjs) (every setting, once), [`device-schema.mjs`](../js/persist/device-schema.mjs) (every piece of device state, once), [`work.mjs`](../js/persist/work.mjs) (projects, files, sessions on opaque ids), [`persist.mjs`](../js/persist/persist.mjs) (composes them), [`workspace.mjs`](../js/workspace/workspace.mjs) | [`table.mjs`](../js/persist/table.mjs) (what settings and device state share), [`settings.mjs`](../js/persist/settings.mjs), [`settings-apply.mjs`](../js/persist/settings-apply.mjs), [`device-records.mjs`](../js/persist/device-records.mjs) (REPL, folds, notifications, undo, tab guard), [`work-files.mjs`](../js/persist/work-files.mjs) (file ops, `.cfg` membership, tabs), [`document.mjs`](../js/persist/document.mjs) (the open document), [`keys.mjs`](../js/persist/keys.mjs) (every key and id; early boot reads it), [`merge.mjs`](../js/persist/merge.mjs) (three-way merge: documents, undo, sync), [`install-edit-history.mjs`](../js/persist/install-edit-history.mjs), [`tab-guard.mjs`](../js/persist/tab-guard.mjs) (a second tab on one project), [`durability.mjs`](../js/persist/durability.mjs) (asking the browser to keep the storage; Safari's 7 days); sync (PERSIST §5): [`sync/engine.mjs`](../js/persist/sync/engine.mjs), [`sync/merge-project.mjs`](../js/persist/sync/merge-project.mjs) (three versions of a project, file by file), [`sync/protocol.mjs`](../js/persist/sync/protocol.mjs) (the wire), [`sync/memory-server.mjs`](../js/persist/sync/memory-server.mjs) (the reference server), [`sync/runner.mjs`](../js/persist/sync/runner.mjs) (one tab, when), [`sync/hold.mjs`](../js/persist/sync/hold.mjs) ("Back online: Ask me first"), [`sync/sync-status.mjs`](../js/persist/sync/sync-status.mjs) (one summary, every tab), [`sync/settings-sync.mjs`](../js/persist/sync/settings-sync.mjs) |
| **Beluga runtime** | [`beluga-client.js`](../js/beluga/beluga-client.js) | `beluga-run*`, `beluga-worker.js` (checker always on worker); the one table of builds (`BUILDS`: Wasm CPS by default, Wasm direct, and JS CPS (id `stable`) where Wasm cannot run; Settings > Beluga > Build version) and `beluga-runtime-load.js`, which loads a JS or a Wasm build into a worker; the instruments that measure them: [`scripts/runtime-bench/`](../scripts/runtime-bench/), [`tests/_beluga-runtime.mjs`](../tests/_beluga-runtime.mjs) (any build in Node), [`wasm-runtime.md`](wasm-runtime.md) |
| **Library / corpus** | [`docs/LIBRARY.md`](LIBRARY.md), [`library/`](../library/) | Generated [`library.js`](../js/library/library.js), `records.json` |
| **Style** | [`css/style.css`](../css/style.css) | Tokens → concern files → `components/`; `responsive` last. Every `var(--x)` must name a real token — [`test-css-tokens.mjs`](../tests/test-css-tokens.mjs) fails the build otherwise, because an undefined property drops the whole declaration in silence |
| **Calf** | [`calf/contract.md`](../calf/contract.md) first; [`elaborator.mjs`](../js/editor-src/calf/elaborator.mjs) (`.calf` → Beluga, and Beluga's verdict back at the `.calf` line; pure, the browser and Node share it); [`calf/calf.mjs`](../calf/calf.mjs) (its command line and Node checker) | In the editor ([`calf/editor-plan.md`](../calf/editor-plan.md)): `mountCalfEditor` in `editor.mjs` (a `.calf` file's own mount: the editing every file has, nothing that reads Beluga), [`calf-language.mjs`](../js/editor-src/calf/calf-language.mjs) (colours from the reader's tokens, indentation, folding), [`calf-check.mjs`](../js/editor-src/calf/calf-check.mjs) (the live check on the worker), [`beluga-reading.mjs`](../js/editor-src/calf/beluga-reading.mjs) (the Beluga reading, in the output pane in place of the REPL: its links, marks, menu, the checks shown or hidden, and Download), [`reading-model.mjs`](../js/editor-src/calf/reading-model.mjs) (what the reading needs that is not the screen, pure: the two forms, shown and checked (contract D15), links by construct, the glyph spelling with its column map, where Beluga refused in either form, the note, the download's name; `tests/test-calf-reading.mjs`), [`css/calf.css`](../css/calf.css); `npm run probe:calf`. The rest: [`calf/evidence/`](../calf/evidence/) (one `.bel` per claim about Beluga; `node calf/evidence/run.mjs`), `calf/examples/`, `tests/test-calf*.mjs` (`tests/_calf-shown-cases.mjs`: the programs for the shown form, shared by two of them); the language is [`calf.md`](calf.md). The root `calf/` folder is not in the site (`.assetsignore`) |
| **Tests / scripts** | [`tests/`](../tests/), [`scripts/`](../scripts/) | One `npm test`; prover probes `scripts/prover-*.mjs` |

**Root `js/editor-src/*`:** substrate + barrel only — `editor.mjs`; parser/tokens; `language` / `tree-walk` / `tree-helpers` / `name-resolve` / `infix` / `lint-units` / `aliases`; `edit-history` / `editor-prefs` / `editor-doc-prep`; `project-paths`. Everything else goes in a domain folder.

## Vocabulary

| Term | Means |
|------|--------|
| **settlement** | Prefix-closed Beluga passes on the active editor graph |
| **development-check** | Suite-member Beluga check for the load-order “development” containing a file |
| **hole-goal-system** | Owner for hole goals across settlement / development-check / store ([`hole-goal-system.mjs`](../js/editor-src/prover/hole-goal-system.mjs)) |
| **project-diagnostics** | Layered file health (syntax / suite / settlement / live / development) |
| **semantic-engine** | Façade over syntax / symbol / metavar / checker / graph stores + settlement |
| **Harpoon (dual)** | Shell lab UI vs editor-src model/glue — [below](#harpoon-dual) |
| **edit-history (dual)** | Core [`edit-history.mjs`](../js/editor-src/edit-history.mjs); install → `EditHistory` |
| **workspace (dual)** | Shell [`js/workspace/`](../js/workspace/) vs semantic [`workspace-index.mjs`](../js/editor-src/semantic/workspace-index.mjs) |
| **explorer / persist** | Shell-only trees (`js/explorer/`, `js/persist/`) |

## Harpoon dual

Same product noun, two trees. **No ES import across the seam** — shell soft-calls `BelEditor.*`; editor soft-calls `Harpoon*`.

| Side | Path | Hub |
|------|------|-----|
| Shell (lab UI / session) | [`js/harpoon/`](../js/harpoon/) | [`harpoon-lab.mjs`](../js/harpoon/harpoon-lab.mjs) (`Harpoon`); panel / goals / glyphs / icon; boot [`harpoon-ui.mjs`](../js/harpoon/harpoon-ui.mjs); classic [`harpoon-client.js`](../js/harpoon/harpoon-client.js) → `HarpoonEngine` |
| Editor (model / glue) | [`js/editor-src/harpoon/`](../js/editor-src/harpoon/) | `harpoon-program`, `harpoon-model`, `harpoon-anchor`, `scan-file-holes` |

## Window globals

Owners publish system nouns next to their module (`Persist`, `BelEditor`, `Toasts`, …). Cross-seam soft-calls: `BelEditor`, `Commands`, `CurrentEditor`, `EditHistory*`, `BelugaClient`, `Harpoon*`, `Persist`, `ProjectSource`. Debug flags: `Perf`, `JumpLog`, …. Full alias map: [`beljar-window-aliases.mjs`](../js/compat/beljar-window-aliases.mjs).

## Satellites and do-not-touch

| Path | Status |
|------|--------|
| `Beluga-W/` | Upstream. **Do not edit** `src/core/` or other semantic OCaml. Shim only: `Beluga-W/src/web/beluga_web.ml` |
| `beluga_web.bc.js` | Generated — `_rebuild/rebuild.ps1` only when the shim changes (and the Wasm builds `beluga_web_wasm*.bc.wasm.js` + `.assets/`); uploaded to R2 by `npm run upload:runtime` |
| `js/editor-src/beluga-parser.js` | Generated from `beluga.grammar` |
| `js/editor-cm.bundle.js` | Generated — `node scripts/build-editor.mjs` |
| `js/**/*.js` leaves + `js/shell.js` | Generated from `.mjs` — `npm run build:shell`; never hand-edit |
| `scratch/` | Local throwaways only: `machine-transfer/` (devops), Calf measurements, dumps — gitignored except README |
| `scripts/probes/` | Committed probes and measurements run by path (account, sync, sharing, header, case completion); `dev/mock/` holds the Library mock |
| `scripts/` | Committed npm-wired tools only — not scratch |
| `tests/fixtures/`, `results/` | Test samples / harness outputs |

## Principles (structure)

1. **Map before move** — update this file when domains change.
2. **Domains, not line counts** — extract when a concern has a name and boundary.
3. **Partition on contact** — when touching a large file for feature work, move a named system out.
4. **Preserve the runtime seam** until a deliberate seam redesign.
5. **Scratch stays out of the product tree.**

## God files (partition on contact)

| File | Job | Partition toward |
|------|-----|------------------|
| `prover/prover-orchestrator.mjs` | Live search loop | hyp / moves / candidates done; residual certify + measure forks |
| `app/app.mjs` | Shell mount + wiring | `app-*.mjs` peels |
| `persist/persist.mjs` | Storage facade | `persist-*.mjs` peels |
| `css/style.css` | Import-only cascade | Concern files under `css/` |
| `harpoon/harpoon-lab.mjs` | Session hub | manual / display / commit / reel / auto / tree-ui |
| `ui/settings-ui.mjs` | Settings dialog | widgets: `bj-toggle`, `bj-dropdown`; panels stay here |
| `ui/info-popover.mjs` | The circled "i" and its popover | one component: beside a Settings row, and after the Publish window's title |
| `editor.mjs` | Mount + barrel | Live check host → `semantic/editor-check-host.mjs` |

## Feature docs

Index: [`README.md`](README.md). Closed plans: [`archive/`](archive/).

| Topic | Doc | Role |
|-------|-----|------|
| **Orca (the prover)** | [`ORCA.md`](ORCA.md) | What it is, how it works, how to run it |
| **Harpoon (the surface)** | [`HARPOON.md`](HARPOON.md) | States, invariants, how to change it |
| **Commands / keys** | [`COMMANDS.md`](COMMANDS.md) | ⭐ **Read this before adding or changing a command.** The shape, the recipe, the invariants and the four traps |
| Modal editing | [`modal-editing.md`](modal-editing.md) | Closed **record** of how the layer was built. §0.4 indexes the ⛔ rules; `COMMANDS.md` is the working page |
| Edit history | [`edit-history.md`](edit-history.md) | Undo contract |
