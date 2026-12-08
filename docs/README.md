# docs/

Top level is current: in-progress plans, and the explanatory pieces you need to work on the product. Completed plans live in [`archive/`](archive/).

Agent rules and commands: [`AGENTS.md`](../AGENTS.md), [`.cursor/rules/`](../.cursor/rules/).

**Build hygiene:** after editing `js/**/*.mjs` run `npm run build:shell` (or `npm run build`); `npm run check:build` verifies committed `.js` leaves are fresh. Large concern CSS (`harpoon`, `dialogs`, `library`, `repl`, `inspector`) is split into sibling files — re-split via `node scripts/split-css-concerns.mjs` only when adding rules to a monolith (already-split parents are skipped).

## Explanatory

| Doc | Role |
|-----|------|
| [CODEMAP.md](CODEMAP.md) | Where code lives — two-layer runtime, domains, vocabulary |
| [UI.md](UI.md) | ⭐ **Read before building or changing a surface.** Menus hold actions and state lives in surfaces, one indicator per fact, silent by default, the vocabulary to reuse, the voice |
| [COMMANDS.md](COMMANDS.md) | ⭐ **Read before adding or changing a command.** The shape, the recipe, the invariants and the traps |
| [ORCA.md](ORCA.md) | Proof search — what it is, the 32.1%, how to run it |
| [HARPOON.md](HARPOON.md) | Proving surface — states, invariants, how to change it |
| [edit-history.md](edit-history.md) | Undo/redo contract, and the budgets that keep the stack persistable |
| [LIBRARY.md](LIBRARY.md) | The Library: records (the bundled ones from `library/catalog.json`, and published projects), the Fundamentals, the census and why a bundled record never says Failed, home's Library view and a record's page, the editor's panel and window, the public reads |
| [MARKETPLACE.md](MARKETPLACE.md) | Publishing and verification (plan phase 06). §1 the verdict: Checked, Types only, Failed, what each means, and why Beluga's own termination check is not enough for Checked |
| [PERSIST.md](PERSIST.md) | ⭐ **Read before storing anything.** Where everything BelJar remembers lives: one store, the settings and device tables, projects on opaque ids, concurrency, and sync against a reference server |

## Open plans

| Doc | Role | Status |
|-----|------|--------|
| [modal-editing.md](modal-editing.md) | Command layer, status strip, Vim/Emacs | Registry landed; catalogue in progress; bar exists; Vim/Emacs depth not |
| [case-completion.md](case-completion.md) | Supplying the missing cases of an induction from the ones written: the assignment table, what a `Checked` is worth, the measurement harness | Table, piece reader and harness built. Measured 3 Oct 2026: the shipped Orca engine, run on one missing case at a time, fills 61% of theorem cases (65% after an instant renaming lookup; 49% in proofs with ≥ 6). Whether to build it as a surface is undecided |
| [wasm-runtime.md](wasm-runtime.md) | The Beluga runtime compiled with wasm_of_ocaml beside the two JS builds: the builds, the benchmark and differential, the numbers, what follows | Measured 16 Oct 2026; shipped 17 Oct: Wasm CPS is the default runtime, the JS build (release profile) the fallback, Fast retired |
| [calf.md](calf.md) | Paper-proximate proof language over Beluga — the **dossier**: the claim, the encoding tax, the route to 31 Dec 2026 | The elaborator is built for closed terms with binders ([`calf/contract.md`](../calf/contract.md), `calf/calf.mjs`): `.calf` files (§6), `sum` and `vsound` end to end, Beluga's refusals at the .calf line in Calf's words. §2 is the exhibit (nine encoding taxes on eleven lines of Beluga); §14 is the schedule; §16 holds the settled results |

## Archive

[`archive/`](archive/) — closed plans. Do not start from these. The only research resume document is [`archive/orca-research/README.md`](archive/orca-research/README.md) (Orca past 32% is **shelved**; the shipped engine is [`ORCA.md`](ORCA.md)).
