# Architecture

A run is a pipeline of small modules. Each can be replaced on its own; the tests in
`test/architecture.test.mjs` keep the boundaries below from eroding.

```
bin/find.mjs ─ src/cli/find.mjs ─┬─ config.mjs      flags + env → paths
                                 ├─ profile.mjs     load and check the profile
                                 ├─ rules/index.mjs bind the profile to the rules
                                 ├─ http.mjs        throttled requests
                                 ├─ boards/         one reader per kind of board
                                 └─ pipeline/find.mjs
                                      ├─ lists.mjs         public lists (ETag cache; Markdown and JSON formats parsed to rows)
                                      ├─ links.mjs         board + key of a link, inventory
                                      ├─ pipeline/choose   which boards this run reads
                                      ├─ pipeline/harvest  read them, with progress
                                      ├─ pipeline/judge    stage 1 (listing), stage 2 (opened posting)
                                      ├─ tracker.mjs       what is already tracked
                                      └─ store.mjs         the data files
                           report.mjs ← the stdout report
```

## Modules

| Path | Job | May import |
| --- | --- | --- |
| `src/rules/` | Pure text rules: titles, terms, places, eligibility, names, order, vocabularies. `index.mjs` binds a profile. | only `src/rules/` |
| `src/boards/` | One reader per board kind: `list(board)` gives internship Jobs, `detail(job)` the full posting. `career-ops.mjs` loads optional readers from a Career Ops checkout. | `http.mjs`, `text.mjs` |
| `src/http.mjs` | Per-family request slots and spacing (`LIMITS`), retries (429 and 5xx, never 4xx), Workday through curl. Every request is a read, so retrying is safe. | node |
| `src/pipeline/` | The run. `judge.mjs` applies checks in a fixed order; the first that fails names the reason. | everything but `cli/` |
| `src/store.mjs` | The data files. Every write goes through its own temporary file, then a rename. | node |
| `src/report.mjs` | The stdout report. **Its format is a contract** other tools parse. | nothing |
| `src/cli/` | Flags, exit codes, where stdout and stderr go. The only code that writes to stdout. | anything |

## Data directory

| File | Holds | Written |
| --- | --- | --- |
| `boards.json` | every known board: kind, weight, failures, last read | after live board reads |
| `seen.json` | `{rules, postings, links}`: verdicts from earlier runs, so a posting is opened once | after live runs |
| `declined.json` | `{key: {why, on}}` postings a person ruled out | by `--decline` |
| `sweep.json` | `{lastRun, checked}` for the closed-posting sweep | by `sweep.mjs` |
| `run.json` | the last result | every run, or `--out` |
| `cache/` | `harvest.json` (last board read), `details.json` (opened postings, `--cached` runs only), `list-*.json`, `list-etags.json` | |

## What must stay true

- **Stdout is only the report.** Progress, warnings and errors go to stderr as `HH:MM:SS level event key=value` lines. Lint enforces this.
- **One failing source never ends a run.** A board, a list (or its saved copy), or a posting whose judging throws is counted and reported; the rest goes on. A corrupt data file (`seen.json`, `boards.json`, ...) or a missing tracker file does stop the run, with exit status 2 and a message naming the file, because going on would offer roles you already track.
- **Verdicts are remembered per rules version.** `seen.json` keeps `rules: "<engine>.<rulesVersion>.<year>.<graduation>.<aliases fingerprint>"`. Raise `ENGINE_RULES_VERSION` (engine) or the profile's `rulesVersion` when a verdict changes; earlier verdicts are then dropped and every posting is opened again. A profile can list `legacyRulesHashes` to adopt verdicts written by an older version it reproduces exactly.
- **Rules are pure.** No file, network or clock access under `src/rules/`, so any verdict can be reproduced from text.
- **Time is passed in.** The pipeline uses the `clock` it is given, so a run can be replayed at a fixed moment.

## Checking a change gives the same output

`scripts/compare.mjs` runs two commands on fresh copies of one data snapshot, offline
(`scripts/offline.mjs`) and at one frozen moment, and reports the first difference in
stdout or `run.json`:

```sh
node scripts/compare.mjs --snapshot SNAP --now 1796197906236 \
  --a 'node /path/to/other/bin/find.mjs --cached --since 2026-11-17 --data {root} --out {out}' \
  --b 'node bin/find.mjs --cached --since 2026-11-17 --data {root} --out {out}'
```

Each command has to be told where its copy is: `{root}` here, or an environment variable such as `SOME_ROOT={root} node ...` for an implementation that finds its data another way. The replay mostly reuses saved verdicts, so it says little about text handling: check that separately on stored descriptions.

## Adding a kind of board

1. Add `src/boards/<kind>.mjs` exporting a factory `(deps) => ({list, detail})` (see `greenhouse.mjs`).
2. Register it in `src/boards/index.mjs` and teach `boardOf()` in `src/links.mjs` to recognise its links.
3. Give its family a slot in `LIMITS` if it should be spaced differently from the default (4 at once, 100 ms apart).
4. Add a link test to `test/links.test.mjs`.
