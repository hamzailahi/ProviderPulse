---
paths:
  - ".github/workflows/*.yml"
  - "scripts/import-*"
  - "scripts/lib/{bulk,cms-catalog,acs,payers}.mjs"
  - "scripts/*payer*"
  - "scripts/*procedure*"
  - "scripts/zip-scores*"
  - "scripts/population-dry-run.mjs"
  - "scripts/lib/population-dry-run.mjs"
  - "scripts/live/**"
---

## Scheduled imports and checks

All in `.github/workflows/`, each with `workflow_dispatch`:

- **LEIE** (`import-leie.mjs`, monthly 8th): **full refresh**, not upsert, so
  reinstated providers disappear. Imports all ~83k records. Aborts under
  50,000 parsed rows.
- **Medicare activity** (`import-medicare-activity.mjs`, monthly 12th): feeds
  `npi_activity` from the Physician & Other Practitioners PUF and PECOS Order &
  Referring. **Dataset URLs are resolved from the CMS DCAT catalog at run time**
  because CMS mints a new UUID per year. The title pattern **excludes** "by
  Provider and Service" / "by Geography and Service" (one row per HCPCS code).
  O&R is republished weekly with the same year, so snapshots sort by full date.
  The 2024 PUF sits under a `/2026-05/` path, so the year is read from the
  title **before** the URL. Volume floors: 500k PUF NPIs, 1M O&R.
- **Medicare enrollment** (`import-medicare-enrollment.mjs`, monthly 18th):
  the source is CMS's **full 2013-to-present history**; the script keeps the
  newest month and **upserts by `fips`**. Suppressed cells are the string
  `"*"`: map to `null`, never 0. Floor: 2,500 counties. It matches the bare
  catalog title through `baseTitle` (`scripts/lib/cms-catalog.mjs`); its own
  anchored match missed the new " : YYYY-MM-DD" stamp and the scheduled run
  of 2026-10-18 failed.
- **Medicare Advantage payers** (`import-medicare-advantage-payers.mjs`,
  monthly 22nd): MA enrollment by state joined to the Contract Directory's
  marketing names; Local/Regional CCP only.
- **ZIP-county crosswalk** (`import-zip-county-crosswalk.mjs`, quarterly 25th):
  HUD API, 51 state-level calls; `year`/`quarter` are siblings of `results[]`,
  not per-row fields. Needs `HUD_API_TOKEN`.
- **Census ACS detail** (`import-census-acs.mjs`, yearly Jan 15): the newest
  ACS 5-year by ZCTA into `census_acs_zcta`. The script resolves the year at
  run time, checks every variable's Census label against `EXPECTED_LABELS`
  (`scripts/lib/acs.mjs`) and refuses to write if one moved, requires 30,000
  ZCTAs and bands that add up on 99% of rows. `CENSUS_API_KEY` is **required** (free; the data API answers "Missing Key" without it, while the metadata calls work without one).
- **Census SAHIE** (`import-sahie.mjs`, yearly Sept 10): newest year found by
  trying back from last year, county slice `AGECAT=0&RACECAT=0&SEXCAT=0&IPRCAT=0`,
  column check before parsing, floor 3,000 counties. Needs `CENSUS_API_KEY`.
  The job also runs `scripts/build-zip-states.mjs --compare`: a warning there
  means HUD moved a ZIP to another state, so rebuild `v2/assets/zip-state.js`
  and commit it.
- **Market benchmarks** (`build-market-benchmarks.mjs`, quarterly 27th):
  measure percentiles, per-specialty national rates, and per-state density
  (`state_density`). Run it by hand after changing what it computes. It writes two
  sets of state averages in one request: the older count (`TN`) and all residents
  (`residents-v1:TN`), with the marker row that lets the site use the second
  (`assets/population.js`). It writes nothing if a state has no resident average or
  the residents come to under 320 million. `residents_only` writes just the second
  set and its marker, so national rates, and specialty scores, cannot move. Run it again after a Census import.
- **CDC PLACES** (`import-cdc-places.mjs`, yearly Sept 20).
- **Preventable hospital stays** (`chr-preventable-stays.yml`, manual, `scripts/import-chr.sh` / `import-chr.mjs`; 2026-11-20): `cms_county_utilization`'s 21 `*_admits_*` columns are empty, and CMS's Medicare Geographic Variation file (the layout they were made from) publishes those county rates as "NA" for every county and year 2014 to 2024 (checked 2026-11-20), so a CMS import was built, dry-run and removed. This job instead reads County Health Rankings' analytic CSV (the newest `analytic_data<year>[_vN].csv` that answers; two header rows, columns found by code `fipscode`, `year`, `v005_rawvalue`, else by name), keeps county rows (FIPS not ending 000) with a rate, and loads `county_preventable_stays` (055: fips, rate per 100,000 Medicare enrollees, release year; public read). `dry_run` (default) stages and rolls back; `apply` runs 055 and replaces the table in one transaction, refusing under 2,500 counties. Report `supabase/reference/chr-preventable-stays.md`. The back-test reads it as its strongest outcome.
- **ZIP market scores** (`zip-scores.yml`, monthly on the 16th as apply, manual `dry_run` / `apply`, `scripts/zip-scores.sh` / `zip-scores.mjs`, loader `scripts/zip-scores-load.sh`, rows from `scripts/lib/zip-scores.mjs`; 2026-12-14, UX plan 1.3, the user's choice of a precomputed table): every ZIP with at least 1,000 adults (`zip_geo`, centre from `zip_pop_centres`), never-scored first then oldest, skipping ZIPs scored in the last 20 days, is scored by calling `market-score.js` in-process through the publishable key (six at a time), so each row is what the live card showed that day. Chunks of 400 ZIPs are written as it goes (one transaction each), so a run that reaches its 320-minute budget keeps its work and dispatches the next run (`actions: write`). Over 10% failed ZIPs fails the run. Every call has its own 60s deadline (`withDeadline`, a ref'd timer; `--zip-timeout-ms`): in the first full run (2026-12-14/15) a few calls never settled, each took a worker out, and when the last did Node exited 13 (unsettled top-level await) about 20,000 ZIPs in, losing the summary and the unsaved chunk; now a hang is a failed ZIP retried next run. `--handler` swaps in a test module. A ZIP market-score refuses for no population (`demographics_raw` population null or 0) is unscorable, not failed: the rerun of 2026-12-15 found 987 of the 1,552 left (e.g. 40517, 42103; 07869 has a second row filed under NC with no population, and `limit=1` can pick it), so the live card could not score them either (fixed the same day: market-score now falls back to the ACS population; a later run scores them). **After a scoring change** (2026-12-23) set the manual run's `rescore_before` (YYYY-MM-DD, today or earlier): it replaces the 20-day rule, so every ZIP last scored before that date is due, and the continuation step passes the same date on. Scored ZIPs get the run's own date, never before it, so nothing is due twice; a run that scores nothing by its budget fails instead of starting another. Each run prints how many ZIPs are due and an estimate at 79 a minute, the pace of the first full run. Apply runs migration 061 first. Loader SQL checked on a local Postgres 16.
- **Market concentration build** (`hhi-build.yml`, monthly on the 6th as apply, manual `dry_run` / `apply`, `scripts/hhi-build.sh` / `hhi-build.mjs`, 2026-11-20): exports `provider_individuals` npi and code (read only), streams CMS Doctors and Clinicians, and replaces `market_concentration` (migration 057) in one transaction with a count check; refuses under 5,000 cells. Report `supabase/reference/market-concentration.md`.
- **Schema snapshot** (`schema-snapshot.yml`, weekly Mondays): see Supabase
  schema. It commits to `main` itself (`[skip netlify]`); those bot commits
  and `nppes-refresh.yml`'s are the exceptions to the README-per-push rule.
- **Taxonomy inventory** (`taxonomy-inventory.yml`, manual only,
  `scripts/taxonomy-inventory.sh`): one read-only GROUP BY over `clinics`,
  `provider_individuals` and `clinic_secondary_locations` (session forced
  `default_transaction_read_only`), written with the newest NUCC CSV (link
  scraped from nucc.org, highest version) to `supabase/reference/`. Commits to
  `main` like the snapshot. It also fetches the CMS taxonomy crosswalk (a
  warning, not a failure, if CMS is down) and rebuilds `taxonomy-map.js`, so a
  new NUCC release flows through. Until the backfill runs, the directory tables
  store taxonomy **names only**.
- **NPPES terms check** (`nppes-terms-check.yml`, manual, read only): see
  NUCC codes phase 3a.
- **Payer sources** (`payer-sources.yml`, manual, read only,
  `scripts/payer-sources-discover.mjs`): finds the newest CMS Medical Loss
  Ratio public use zip (every insurer per state and market, with covered
  lives) and data.medicaid.gov's Medicaid managed care enrollment by plan,
  and commits their URLs, columns and sample rows to
  `supabase/reference/payer-sources/discovery.md`. Step one of the insurance
  expansion (2026-10-11, the user's scope: private/employer/ACA and Medicaid
  managed care; brand names through a reviewed mapping; at least 1,000
  members in the state; a spreadsheet review before anything loads). The
  parser is written against what discovery records. cms.gov and
  data.medicaid.gov are unreachable from the cloud dev container, so this
  runs in Actions. Discovery (2026-10-11) found the 2024 MLR zip
  (`MR_Submission_Template_Header.csv`: `business_state` incl. a
  "Grand Total" row per company, `company_name`, `dba_marketing_name`,
  `group_affiliation`; `Part1_2_Summary_Data_Premium_Claims.csv`:
  `row_lookup_code` with `cmm_{individual,small_group,large_group}_{yearly,total}`)
  and the Medicaid table (`State` full name, `Program Name`, `Plan Name`,
  `Total Enrollment`, `Year` 2016 to 2024, `Parent Organization`). The same
  job then runs `scripts/build-payer-proposal.mjs` (logic in
  `scripts/lib/payers.mjs`, tests in `scripts/test-payers.mjs`): covered
  lives found by the row lookup's label, summed over the three markets per
  state filing; Medicaid newest year, comprehensive MCO programs only;
  names are the DBA (a filed "N/A" counts as none) or plan name minus
  corporate suffixes unless the exact-match brand map
  `supabase/reference/payer-brand-map.csv` says otherwise (no pattern
  matching; types company, company_state for one company branded per state
  such as HCSC, dba, group, plan, parent; brand `-` leaves a non-medical
  carrier out); the draft (84 entries) is pending the user's review;
  numbers may carry thousands separators; "X dba Y" takes Y and a
  "(formerly ...)" note is dropped; a Medi-Cal "Plan/County" suffix is
  dropped only when it is that row's own Geographic Region; one row per state and brand across
  markets (the table is unique on name and state), primary category
  commercial, then marketplace, then medicaid; one row per state, category and brand,
  at least 1,000 members. Output `payer-proposal.csv` and
  `payer-proposal-summary.md`, for the user's review. Nothing loads yet.
  Third run, 2026-10-11: 73.3M covered lives (fully insured only; self-funded
  employer plans file no MLR), 70.6M Medicaid managed care enrollees; 760
  state plans proposed (365 commercial, 92 individual-market only, 349 with
  Medicaid), 268 already listed, 806 under the cutoff, 53 excluded. Sent to
  the user as a spreadsheet with 99 rows flagged (possibly not medical:
  life insurers, dental and pharmacy managers; legal-looking names;
  look-alike names in the same state and market, e.g. Kaiser three ways in
  Medi-Cal). **Approved 2026-10-11** with non-medical carriers removed
  (Reliance Standard, Nippon Life, State Farm, TennCare's DentaQuest and
  OptumRx) and duplicates merged through `plan` and `company` rows in the
  brand map (state suffixes dropped: Molina Healthcare, Aetna Better Health,
  UnitedHealthcare Community Plan for every UnitedHealthcare Medicaid plan,
  regional and ACO variants folded). A commercial brand and its Medicaid
  brand (UnitedHealthcare vs UnitedHealthcare Community Plan) stay separate
  on purpose. Final run: 661 state plans, 271 already listed.
  `scripts/build-payer-migration.mjs` turns the proposal into migration
  `034_insurance_payers_state_plans.sql` (390 rows, sort order 70, skips
  what 003 lists, `on conflict do nothing`; applied 2026-10-11); regenerate
  rather than edit. A later refresh: rerun the job, then generate the next
  numbered migration (the conflict rule makes it add only new plans).
  Applied: 325 rows went in; 65 names already existed in that state (the
  Medicare Advantage import uses sort order 70 too, and upserts its
  category to `medicare` monthly), listed by the read-only
  `supabase/queries/034_overlaps.sql`. Pickers ignore category, so nothing
  is missing; grouping pickers by type would need several categories per
  name. Reading the loaded list found mistakes the review missed: the brand
  map's "Banner|Aetna" (meant "both names") loaded as one literal name,
  four non-plan names (Multiple Sites, GMS Reinsurance, AMHIC, Holman
  counseling), two cryptic ones (DCS/CHP, HOME) and five same-state
  duplicates (CDPHP, The Health Plan of WV, Scott & White, Fallon, Health
  Partners). Migration 035 fixes the live rows (only 034's own rows; saved
  provider and patient choices follow a rename) and the brand map makes
  the same calls (035 is one `do $$` block: the SQL editor ran a
  begin/commit script's statements separately and lost its temp table,
  42P01; tested on a local Postgres 16 before the rerun); `parseBrandMap` and `build-payer-migration.mjs` now
  refuse a "|" in a name. Lesson: read the generated list itself, not just
  the flagged rows.
- **Procedure sources** (`procedure-sources.yml`, manual, read only) and
  **Procedure tables** (`procedure-tables.yml`, manual, `dry_run` / `apply`
  with `disk_free_gb`): see the 036 tables under Supabase schema. Run the
  tables job yearly after HHS and CMS publish a new year.
- **Procedure summary** (`procedure-summary.yml`, manual,
  `scripts/build-procedure-summary.py`, 2026-11-04): the second try at a
  per-ZIP summary of `cms_procedures_full`, built **outside** the database:
  a plain `COPY` out (read-only session, no ORDER BY, so no server sort
  files), DuckDB sums per ZIP x specialty x code on the runner (patients,
  services, plain and service-weighted average sums, paid split by entity I
  and O), and the report `supabase/reference/procedure-sources/summary-dry-run.md`
  gives the row count, estimated size and dense ZIPs before and after
  (first dry run: 9,781,673 rows to 4,128,906 across 20,747 ZIPs, services
  and patients exact; 02114 25,809 rows to 3,180). `apply` (the user's
  go-ahead, 2026-11-04, 7.2 GB free of 18) loads `medicare_procedures_zip`
  (migration 046): one psql `-1` transaction that truncates and `\copy`s the
  summary, then checks row count and services against DuckDB and writes
  `summary-load.md`. It refuses unless `disk_free_gb` is three times the
  estimate and the table exists. Keys are coalesced to '' (the primary key
  is `(zip, specialty, hcpcs_cd)`), rows with no ZIP are left out. The
  truncate locks the table for the load (minutes), so the panel's large-area
  view waits in that window. Tested end to end on a local Postgres 16.
- **Medicaid code probe** (`medicaid-code-probe.yml`, manual, read only, `scripts/probe-medicaid-codes.py`): a list of codes looked up in HHS's raw file (every year, by the NPI's state in our directory, what one state bills in the same range, the smallest published patient count); commits `supabase/reference/procedure-sources/code-probe.md`. First finding (2026-10-20): Texas Medicaid bills no global delivery code (59400, 59510, 59610); it bills 59409, 59514, 59430 and 59025 (Fort Worth: 627, 70, 1,273 and 2,046 claim lines), and HHS's under-12-patients-per-provider-month suppression hides most deliveries, so delivery counts are floors. 59400 appears in 32 states, 15,083 claim lines nationally in 2024. Quote a workflow input default that is a list of numbers: GitHub read an unquoted `59400,59409,...` as one number and the first run probed a single nonsense code.
- **Procedure codes around a ZIP** (`code-area-report.yml`, manual, read only, `scripts/live/code-area-report.mjs`): inputs a centre ZIP, a radius and a code list; writes CSVs (Medicare rows per clinician, code and place of service with distance; Medicaid rows per ZIP and specialty; hospital outpatient rows whose APC description looks GI or endoscopic, since hospitals report payment groups, not CPT codes; the ZIPs searched) as a 7-day run artifact; with `push_branch` (must start with `tmp/`) it also pushes them to that orphan branch for a cloud session, which cannot reach GitHub's artifact storage. Delete the branch after use with `tmp-branch-cleanup.yml` (manual; deletes every `tmp/` branch and fails if any is left; the session's proxy refuses branch deletes); never merge it. Any failed request stops the run, so a partial pull never passes as complete.
- **Procedures panel check** (`procedures-panel-check.yml`, manual, read only, `scripts/live/procedures-check.mjs`): the panel's Medicare loader replayed for one city, page by page, beside direct queries for one specialty and a list of codes, the same codes in the Medicaid table, and CMS's own file through its data API.
- **Market score check** (`market-score-check.yml`, manual, read only, 2026-11-23): runs `scripts/live/market-score-check.mjs` (this commit's `market-score.js` against the live database through the publishable key) for the `zips` and `specialty` inputs; prints timing, the catchment's ZIPs and distance basis, and the specialty's score. Needs no deploy.
- **Live dashboard audit** (`live-dashboard-audit.yml`, manual, read only): see "A failed query is not an empty answer". It also opens a provider's home with a mocked `profile` response (38017, Family Medicine), searches away, reloads, goes home and presses Back. Since 2026-10-21 it also pastes a GI practice's 46 codes into the Procedures tab for Fort Worth and records each view and its requests. Input `only: zip-shade` (2026-11-24) searches Collierville, TN, picks each "Shade ZIPs by" mode and records the key's note, its scale and how many ZIP outlines carry a shade colour. Input `only: report-context` (2026-10-22) runs just one scenario: a city search plus two neighbor rings, then Reports' Write it, recording the area ZIPs the request carries. Rerun after any change to the dashboard's loaders or its home flow.
- **Live patient app audit** (`live-patient-audit.yml`, manual, read only,
  `scripts/live/patient-audit.mjs`, 2026-10-24): the deployed `/find` signed out
  and with a placeholder patient (mocked `profile`), desktop and an iPhone 13
  viewport (one pass on slow 4G with a 4x CPU), about a dozen real searches
  (tiles, typed specialties, plain words, organizations, dense and rural
  ZIPs, a bad ZIP), detail sheets, the AI helper sheet, keyboard tab order,
  axe-core (WCAG 2.2 AA and best practice) and phone layout checks (overflow,
  tap targets under 44 px, text under 12 px, inputs under 16 px). Demand
  logging, the ZIP queue and the AI reply are answered locally, so it writes
  nothing. `push_branch` (tmp/ only) like the code report; delete after use.
  `PW_CHROMIUM` runs it on the dev container's Chromium (`--headless=new`)
  against a local copy, which checks the script but not the data.
- **Apply migration** (`apply-migration.yml`, manual, `scripts/apply-migration.sh`,
  2026-10-25): runs one ordinary migration chosen from the workflow's list
  through psql and prints what it made (for 041: the table, RLS, zero
  policies, zero anon/authenticated grants), then checks the public key
  cannot read it. Refuses concurrent-index files. The file must be in git
  first.
- **Database size report** (`db-size-report.yml`, manual, `scripts/db-size-report.sh`):
  read-only sizes of every table and index, dead rows, index use, WAL, to
  `supabase/reference/db-size-report.md`. Run it before any disk decision.
- **TAM counts** (`tam-counts.yml`, manual, read only, `scripts/tam-counts.sh` / `.py`, 2026-11-30): market-sizing counts (clinicians by type, practice size by address and by Medicare group, organization types, multi-site organizations) nationally, for Tennessee and eight Southeast states; `default_transaction_read_only` set inside every psql session (the pooler ignores PGOPTIONS); CMS Doctors and Clinicians fetched with Node (CMS refused curl). Report `supabase/reference/tam/counts.md` and top-50 CSVs.
- **Population dry run** (`population-dry-run.yml`, manual, read only,
  `scripts/population-dry-run.mjs`, 2026-12-23; run 2 passed all three stop conditions): steps 1 and 2 of
  section 5 in `docs/dashboard-rework.md`. Reads the scoring tables once through
  the public key (GET only), answers `market-score.js` from memory, and scores
  every ZIP twice with the same code: without the versioned averages and with them,
  which is all that decides the count (`assets/population.js`). Each ZIP counts in the one state
  `pickDemRow` already gives it. State averages reuse the stored listing counts.
  Twelve ZIPs are also scored live and must match. Any failed read ends the run
  with no figures. Exit 0 all passed, 1 a stop condition failed, 2 something was
  not checked; without `CENSUS_API_KEY` state totals are not checked. Tables are
  read by key ranges because `zip_geo` pages time out nationally.
- **Tests** (`tests.yml`): every pull request and push to main.

Shared helpers live in `scripts/lib/bulk.mjs` (`batchWrite` retries a busy database and splits the chunk since 2026-12-17, after the weekly refresh died on one 57014 timeout); `import-leie.mjs` is
deliberately not rewired onto them.
