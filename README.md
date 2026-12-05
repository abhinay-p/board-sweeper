# board-sweeper

Reads company job boards and public internship lists, keeps the postings a given
student can actually apply to, and prints them as two lists: **READY** (apply now)
and **CHECK** (a person should look first). What counts is set by a *profile*: your
internship year, graduation month, and which kinds of roles you want.

It reads public job-board APIs (Greenhouse, Ashby, Lever, Workday, SmartRecruiters,
Oracle, Eightfold, Amazon) and the Simplify, vanshb03, RoleInbox, notify-careers and
spacejobsnow internship lists,
opens each new posting to read its requirements, and drops anything you are already
tracking. It never applies anywhere and never writes to your tracker.

## Quick start

Needs Node 24.

```sh
npm ci
cp examples/profile.mjs profile.mjs     # then edit it
cp examples/seeds.json seeds.json
node bin/find.mjs
```

A run reads well over a thousand boards. Measured: about 5 minutes when the sites answer
promptly, and about 46 minutes on a night Workday throttled hard. Progress goes to stderr
every 15 seconds, saying what is still waiting; the report goes to stdout:

```
Since 2026-11-01: 19 internship postings seen, 5 new ones you can apply to (3 ready, 2 to check, 0 over this run's caps)
  greenhouse: 1 boards read, 0 failed, 0 with no internships, 13 internships
Left out: out of scope 3, title 2, not open to you 2, ...

READY
Winter 2027 | 2026-11-28 | Example Robotics | Robotics Software Intern - Winter 2027 | Pittsburgh, PA | Robotics | graduation window fits | US person or citizen; GPA 3.2; deadline 2027-01-15 | https://jobs.lever.co/... | key lever:aaaa-1111
```

Each role line is `term | posted | company | role | location | areas | why you can apply | [check: ...] | [notes] | link | key`.
The key identifies the posting; `node bin/find.mjs --decline KEY "reason"` stops it being offered again.

## Commands

| Command | What it does |
| --- | --- |
| `bin/find.mjs` | Postings from the last 14 days. `--since YYYY-MM-DD` or `--days N` to change that, `--until` to end earlier, `--only greenhouse,lever` to read some kinds of board, `--all-boards` to read every board instead of this run's rotation. Writes `<data>/run.json`. |
| `bin/find.mjs --decline KEY "reason"` | Never offer that posting again. |
| `bin/sweep.mjs FILE` | Which tracked postings have closed: give it a saved tracker query whose one row holds the rows as JSON in `j`. Runs at most weekly unless `--force`; `--max N` rows per run. |

Exit status is 0 when done, 1 on an unexpected error (stack on stderr) and 2 on a setup
problem (the message says what to fix). `--help` prints the usage; `SWEEPER_ALL_SAMPLES=1`
keeps every left-out posting in `run.json`'s samples instead of 400 per reason.

`--cached` replays the last run's harvest and lists, `--as-of DAY` ignores tracker rows added on or after a day, `--export FILE` reads a saved tracker export, and `--out FILE` writes the result elsewhere: together they make a run repeatable for testing.

## Configuration

| Flag | Environment | Default | What |
| --- | --- | --- | --- |
| `--data DIR` | `SWEEPER_DATA` | `data/` | boards, earlier verdicts, caches, `run.json` |
| `--profile FILE` | `SWEEPER_PROFILE` | `profile.mjs` | who is searching and what they want |
| `--tracker FILE` | `SWEEPER_TRACKER` | none | applications you already track: `{"rows": {"<id>": {"company", "role", "status", "added", "posting", "term", "notes", "area"}}}` |
| `--career-ops DIR` | `CAREER_OPS_DIR` | none | a [Career Ops](https://github.com/career-ops-hq/career-ops) checkout, to also read iCIMS, UltiPro, Rippling, Workable, Pinpoint, JazzHR, BambooHR, Jibe and Breezy boards |

Dates in the report are Pacific-time days, as the boards' own timestamps are read
(`iso()` in `src/text.mjs`).

**Using an existing data directory and tracker.** Nothing is found automatically: point
`--data`/`SWEEPER_DATA` at the directory that holds `boards.json` and `seen.json`, and
`--tracker`/`SWEEPER_TRACKER` at the tracker file. A tracker named but missing is an error,
so a typo can't turn off de-duplication.

`examples/profile.mjs` documents every profile field. `boardLanes` (optional) names the
lanes whose postings on a table list (notify-careers, spacejobsnow), which carry no
category, make that company's board one to read every run (weight 2) rather than in rotation. Your profile, seeds and data
directory are in `.gitignore`: they say what you are applying to. A profile is code the
sweeper runs, as is a Career Ops checkout: point it only at files you trust.

## Being a good neighbour

Requests are spaced per family of site (`LIMITS` in `src/http.mjs`), and a site that
answers "429 Too Many Requests" is slowed further for the rest of the run. Workday and
Eightfold throttle hard: don't start a run right after another one.

## Development

```sh
npm run check    # lint, type check (JSDoc, checked by tsc) and tests
```

Tests run offline on invented companies in `test/fixtures/`. `docs/architecture.md`
says where everything is and what must stay true. If you change a verdict on purpose,
raise `ENGINE_RULES_VERSION` and update the expected report with `UPDATE_GOLDEN=1 npm test`.

## License

MIT. See [LICENSE](LICENSE).
