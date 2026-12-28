# CLAUDE.md

ProviderPulse is a healthcare provider directory: patients find care, practices
claim listings and read their local market. It runs at
`providerpulse-v2.netlify.app` from `v2/` (static HTML, Netlify Functions, no
build step) with Supabase for auth and data and GitHub Actions for every import.
The functions have one npm dependency, `@anthropic-ai/sdk`; keep it the only one
unless there's a strong reason.

This file holds what applies to every session. Details live in `.claude/rules/`,
one topic per file, and load when you open a matching file.

## Working with the user

- The user runs the product and does not read code. Lead with what changed or
  what you found, in plain words, and give counts and dates rather than file names.
- Ask your questions before starting work that is large or open to more than one
  reading. Once the user has chosen, finish it, and report side effects instead
  of pausing for each one.
- Product choices, scoring changes and anything written to the live database
  need the user's go-ahead. Offer a dry run first where the job has one.
- Say what failed, what you assumed and what you did not check.
- No em dashes, in chat, docs, code comments or user-facing text. Vary sentence
  structure.

## Principles and skills

Read the matching page before designing or judging a change, not only when editing it:
`docs/PRODUCT.md` (who it serves, what wins when goals collide), `docs/DESIGN.md` (look,
words, behavior) and `docs/SECURITY.md` (threat model, and where not to be over-cautious).

Skills in `.claude/skills/`: `verify` (open the pages and check a change really works;
use it before calling work finished), `ship` (branch to live site) and `weekly-jobs`
(scheduled jobs that missed their slot).

## Pilot

- We are preparing a pilot with about 50 physicians. Each must see what leads the
  site sent them.
- `PATIENT_SIGNUP_ENABLED` stays off until an attorney approves patient enrollment.
- Store no real patient data until an attorney approves it. This includes the callback
  form and accounts listed in PATIENT_SIGNUP_EMAILS. Use invented test data.
- The user reviews and applies migrations. Write the file and stop there: never
  apply one, and never start a job to apply one.
- Work on a branch, never directly on `main`.

## Before you push or start a job

The user switches this repository between public and private. While it is private,
GitHub's billing limit stops every Actions run, tests included.

1. Check first, and stop if it isn't public:
   `[ "$(gh api repos/hamzailahi/providerpulse --jq .visibility)" = public ]`
   gates any push to `main` and any workflow dispatch. If it is private, tell the
   user what needs to run and wait. Tell them again when the last run has
   finished, so they can make it private. Pushing only a feature branch runs nothing.
2. Every change that lands on `main` updates `README.md` in the same push:
   a bullet under today's date in the Changelog (newest first; say what changed
   for a user or operator, not which files moved), any section the change makes
   stale, and the "Last updated" date.
3. Run `node scripts/build-project-log.mjs` to regenerate `docs/project-log.md`;
   CI runs it with `--check`. `docs/project-log-early.md` was saved once from a
   full clone; leave it alone.
4. Fix the rule file a change makes wrong in the same commit. New detail goes in
   the matching rule file; this file stays under 200 lines
   (`scripts/test-claude-docs.mjs` checks both).
5. Run the tests for what you touched (`node scripts/test-<area>.mjs`; the list is
   in the testing rules). CI runs them all.

Commits by the scheduled jobs are exempt from step 2.

## Run the tests and the site

Tests, from the repo root (Git Bash):

```bash
npm ci --prefix v2
for f in scripts/test-*.mjs; do node "$f" || echo "FAILED $f"; done
pip install duckdb==1.1.3
for f in scripts/test-*.py; do python "$f" || echo "FAILED $f"; done
for f in build-taxonomy-map build-hospital-campuses build-project-log build-nad-counties data-dates build-zip-states build-outlines; do node "scripts/$f.mjs" --check || echo "FAILED $f"; done
```

In PowerShell, the Node tests are
`Get-ChildItem scripts/test-*.mjs | ForEach-Object { node $_.FullName; if ($LASTEXITCODE) { "FAILED $($_.Name)" } }`.

Site, at `http://localhost:8888` (needs `npm install -g netlify-cli` once, and the
README's variables in `v2/.env`, which the user creates):

```bash
cd v2
npm ci
netlify dev
```

## Rules that hold everywhere

- **Nothing secret in git.** Treat the repo as public whatever its current
  setting: no keys, passwords or service-role tokens, and no named private
  people. Secrets live in Netlify environment variables and GitHub Actions
  secrets. The publishable Supabase key and the MapTiler key are public by design.
- **Leave the CMS deposit's inputs unchanged.** A published filing quotes a hash of
  `scripts/figures/figure_sheet.mjs`'s output (doi:10.5281/zenodo.25022549). Do
  not edit that script, `supabase/reference/access-e2sfca/*-dry-run.md` (or add
  files matching it), `access-national.md` or `backtest-entry-stats.json` unless
  the user is publishing a new version.
- **A failed query is not an empty answer.** Timeouts come back as HTTP 500 and
  every response stops at 1,000 rows. Say "could not load" or "at least N", never
  "none", and never cache a failure.
- **Unknown is never average, clean or zero.** Leave a missing input out and say
  so. In JavaScript `Number(null)` is `0`, so check presence before coercing.
- **Match specialties by NUCC code** through `TaxonomyMap`, not by name. Where
  names must be matched, copy the word-boundary rule in the taxonomy rules exactly.
- **Roles are decided on the server.** `user_metadata` is editable by the account
  holder, so it never grants anything.
- **Patient data (PHI) is never logged**, and patient sign-up and document upload
  stay closed by default until the vendor agreements are signed.
- **Page text goes in through `textContent`.** Escape any value placed in an HTML
  string, model output included.
- **Database changes start as a numbered file in `supabase/migrations/`.** Supabase
  keeps no history of SQL run by hand.
- **Claim only what the data supports.** Listings are not proof of patient demand,
  OIG screening is not a compliance guarantee, and an unlisted insurance plan is
  not a refused one.
- **Look at real output, not only green tests.** Several of the worst bugs here
  passed every test. Check live data before trusting a field name or an empty page.

## Where the details are

Rules load when you read or edit a matching file one at a time. They do not load
for searches or for edits made by shell commands, so open the file named here
first when you work that way. Code comments that point to a section of CLAUDE.md
mean these files.

| Topic | File in `.claude/rules/` |
|---|---|
| Pages, routes, stylesheets, shared browser scripts, session key, provider pitch wording | `site-and-frontend.md` |
| Patient map, dashboard and its tabs, deep links, claimed listings | `maps-and-dashboard.md` |
| Places as ZIPs, areas with too many listings to load, counts by ZIP | `places-and-big-areas.md` |
| Each Netlify function, timeouts, roles, which AI model sees what, credentials | `functions.md` |
| PHI, the published surface, demand logging, OIG screening | `privacy.md` |
| Query limits, paging, probing live data | `data-access.md` |
| NUCC codes, the 44 specialties, care types, insurance plan names | `taxonomy.md` |
| Tables, migrations and their status, column grants | `database.md` |
| Ask AI: tools, stepping, figure checks, query plan | `market-assistant.md` |
| The opportunity score: factors, weights, catchment | `market-model.md` |
| Directory accuracy scoring and audits | `accuracy-audit.md` |
| Scheduled imports, scores, procedures, payers, live checks | `jobs-imports.md` |
| NPPES refresh, faxes, addresses, geocoding | `jobs-nppes-and-addresses.md` |
| Drive-time access, back-tests, published evidence | `jobs-access-and-evidence.md` |
| Every test and what it covers | `testing.md` |

Jobs that were run once and removed are described in `docs/retired-jobs.md`.
