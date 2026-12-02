# scratch/

**Local throwaways only.** Gitignored except this README, so nothing here survives a new clone
or another machine. Nothing under `scratch/` is imported by the IDE, the tests or the build, and
no doc may name a file here as the way to check something.

⛔ A script that a doc, a test comment or `AGENTS.md` cites is not scratch: it goes in
[`scripts/probes/`](../scripts/probes/), which is committed.

| Subfolder | Purpose |
|-----------|---------|
| [`machine-transfer/`](machine-transfer/) | Export/import bel-jar + Cursor/Claude context between machines (`export.ps1`, `import.ps1`) |
| `calf-locality/`, `calf-transport/` | Calf measurements of 22 September 2026; the results are in [`docs/calf.md`](../docs/calf.md) |

Loose files at the root (samples, a PDF and its source) are fine too. Delete a one-off when the
question it answered is closed.

## Where things do **not** go

| Path | Role |
|------|------|
| [`scripts/`](../scripts/) | **Committed** npm-wired tools (`npm run build`, `npm test`, `npm run probe*`). Not scratch. |
| [`scripts/probes/`](../scripts/probes/) | **Committed** probes and measurements run by path (`node scripts/probes/probe-home.mjs`): the account, sync, sharing, the header, case completion. Their screenshots land in `scripts/.shots/` (gitignored). |
| [`dev/`](../dev/) | The kit page, and `dev/mock/` for an approved design mock a doc points at. |
| [`tests/`](../tests/) | **Committed** suite (`test-*.mjs`, `fixtures/`, `heldout-corpus/`). Ephemeral test scratch → `tests/_scratch-*.mjs` (gitignored) or here. |
| [`results/corpus/`](../results/corpus/) | Corpus harness run outputs (gitignored). |

The shelved Orca programme's instruments once lived in `scratch/probes/` and were not kept; their
index is [`docs/archive/orca-research/instruments.md`](../docs/archive/orca-research/instruments.md).

See [`docs/CODEMAP.md`](../docs/CODEMAP.md).
