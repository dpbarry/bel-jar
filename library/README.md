# BelJar library

The bundled records of the Library (docs/LIBRARY.md): Beluga developments that come with BelJar,
served from `library/data/`, one record per folder.

| Path | Role |
|------|------|
| `data/` | The files: `.bel`, `.elf` and `.cfg` |
| `catalog.json` | What people write: each record's id, folder, title, summary, tags, authors, source; the Fundamentals, in order |
| `records.json` | Generated: every record with its files, their lines and their theorems, and its verdict |
| `verdicts.json` | Generated: the census, each record checked as the verifier checks a published project |
| `refresh-records.mjs` | `catalog.json` + `data/` + `verdicts.json` → `records.json` (`--check`: fail when stale) |
| `census.mjs` | Checks every record (or those named) → `verdicts.json` |
| `sync-cfgs-from-beluga-w.mjs` | Copies the suites from `Beluga-W/`, and its `.lf` signatures as `.elf` |

After changing the files, the catalogue, or the runtime:

```bash
npm run library:sync-cfgs   # the suites (and .lf signatures) from Beluga-W
npm run library:census      # the verdicts, when the files or the runtime changed (about 30 s)
npm run library:refresh     # records.json (also part of npm run build)
npm test
```

⛔ A bundled record never says Failed: one whose census failed shows no verdict, and the census
prints why (docs/LIBRARY.md §2).
