---
paths:
  - "supabase/**"
  - "scripts/*.sh"
  - ".github/workflows/{apply-migration,concurrent-indexes,schema-snapshot}.yml"
---

## Supabase schema

Base tables were created in the dashboard; everything since is in
`supabase/migrations/`, applied **by hand in the SQL editor**. There is no
migration runner, so a file in that folder is not necessarily applied.
**Supabase keeps no history of editor SQL**: any SQL the user is asked to run
must first exist as a numbered migration file in git. The live structure is
recorded in `supabase/schema/public.sql`, dumped weekly by
`schema-snapshot.yml` (`scripts/dump-schema.sh`, needs the `SUPABASE_DB_URL`
secret, Session pooler string; it strips pg_dump's per-run `\restrict` token
so the file only changes with the schema, and refuses dumps that are short,
lack `clinics`, or contain a credential). A snapshot commit no migration
explains is hand-made drift: write the migration. `supabase/schema-snapshot.sql`
is the read-only SQL-editor equivalent (round-trip tested: a database rebuilt
from its output snapshots identically). Status per file is in
`supabase/migrations/README.md`; keep it current.

`041` (`listing_reports`) applied 2026-10-25 by `apply-migration.yml`; `042` (benchmark kind `care_type`) applied the same day the same way. `043` (column grants) applied 2026-10-25 by `apply-migration.yml`; `044` (`provider_npis`) applied the same day in the SQL editor, confirmed by the public key getting 42501 on both new tables. `045` (Deaconess Midtown's pin, a one-shot data fix that refuses a second run) applied 2026-11-03 by `apply-migration.yml`. `046` (`medicare_procedures_zip`, the per-ZIP Medicare procedures summary, public read) applied 2026-11-04 by `apply-migration.yml` with the user's go-ahead (7.2 GB free of 18), and loaded the same day by `procedure-summary.yml` `apply`: 4,128,906 rows and 2,756,663,769 services, both matching the build, 1,182 MB with its primary key, 62s in one transaction; the database is now 11 GB. Benchmarks rebuilt 2026-10-25 after the care-type re-filing (124 rows, then again for `care_type`).
Applied as of 2026-09-30: `001`, `003` through `015`, `017` through `022`. `023` applied (`census_acs_zcta`). `024` applied (insurance columns). `025` (allows `demand_model` in `market_benchmarks`) is written but **not applied and not needed** while the demand model is parked. `026` and `027` applied 2026-10-06. `029` (taxonomy codes) applied 2026-10-08, backfilled 2026-10-09; `030` (its indexes) applied 2026-10-09 by `taxonomy-indexes.yml` in 57s, all three valid (clinics 13 MB, individuals 48 MB, secondary 8 MB). **Phase 1 is complete.** `034` (390 state insurance plans) applied 2026-10-11; `035` (its cleanup) applied 2026-10-11. `039` (city and state indexes on `provider_individuals` and `clinic_secondary_locations`, concurrent, via `concurrent-indexes.yml`) applied 2026-10-20, all four valid (individuals 50 and 49 MB, secondary about 8 MB each); the next audit loaded Collierville, TN at 982 listings and RI at 36,823 with no failed request. `038` (location indexes `clinics_geo_idx`, `provider_individuals_geo_idx`, concurrent, via `concurrent-indexes.yml` / `scripts/build-indexes.sh`) applied 2026-10-13: clinics 74 MB, individuals 215 MB, both valid. The 38017 primary care box query went from timeouts at 3.2 to 3.4s to 0.9s (clinics, 143 rows) and 1.6s (individuals, 837 rows); a 50-mile box answers its first page in 1.0 to 1.5s. `037` (`medicare_hospitals`, one row per hospital at its ZIP's ZCTA centroid, for the panel's nearest-hospitals list) applied and loaded 2026-10-12 (3,084 hospitals, 2,977 with a centroid). `036` (procedure sources: `medicaid_procedures`, `medicare_hospital_procedures`, `procedure_codes`) applied and loaded 2026-10-11 (3,083,819 Medicaid rows, 208,246 hospital rows, 6,218 code descriptions; load 44s with 9 GB free). `031`/`032` (procedures summary) **abandoned, do not run**; `033` ends a stuck 031 build and drops the summary table.
`016` is applied (the first snapshot shows `clinics_npi_unique`). `028` (closes
public reads of v1's `access_requests` / `access_codes`) applied 2026-10-06,
confirmed by the next snapshot (policies and anon/authenticated grants gone). Held back: `002`
(patient documents) pending a Supabase BAA, so briefings are profile-only.
`070` (`(taxonomy_code, latitude, longitude)` indexes on the three listing
tables) applied 2026-12-26. `071` applied 2026-12-27: it replaced 038's `clinics_geo_idx` with `(latitude, longitude,
taxonomy_code)`, because visitors' searches of `clinics` ignored 070's index.
Do not run 038 again after it.

**Test every index as `anon`, never as the owner (2026-12-27).** `set local role
anon;` before the `explain (analyze, buffers)`, sent together, as in
`supabase/queries/070_search_speed.sql`. The owner skips row level security. For
`anon`, PostgreSQL uses a column's statistics only through leakproof operators:
those on `text` equality and `double precision` are, those on `numeric` are not
(`clinics.latitude` and `longitude`; the other two listing tables use double
precision). It then guesses 1 row for any box, and the index with the fewest
steps wins, however many rows it opens. Never loosen row level security for speed.

Migrations use `drop policy if exists` before `create policy` so a re-run is
safe.

**Column grants (043, 2026-10-25).** Until 043, anon and authenticated held
ALL on `provider_profiles`, `provider_locations` and `appointment_requests`,
and the UPDATE policies check only row ownership, so with the public key and
their own session a user could PATCH any column of their own row through the
REST API, past the functions' whitelists: a provider could clear their own
OIG review hold (`review_status`), change `npi` or `npi_verified`, or mark a
location `verified`; a patient could confirm their own request or insert one
already confirmed (and `appointment-request.js` read the role from
user-writable `user_metadata`). 043 revokes INSERT/UPDATE/DELETE from anon
and authenticated and grants back exactly the columns the functions write
under the caller's JWT (profile.js `PROVIDER_FIELDS`; provider-locations.js
`FIELDS` plus the geocoder's `latitude`, `longitude`, `geocoded`, never
`verified`; appointment insert `patient_id, provider_id, requested_time,
reason` (044 adds `npi`), update `status, requested_time, updated_at`), and
`trg_appointment_guard` enforces the status transitions by whether
`auth.uid()` is the row's patient or provider (the service role passes).
`provider-locations.js` no longer sends `verified` on insert (the column
defaults to false). **When a function starts writing a new column under the
caller's JWT, grant that column in a migration, or the write fails with
permission denied.** Tested on a local Postgres 16 with Supabase-like roles
before applying.

`011`/`012` closed a live leak: `provider_profiles` and `provider_insurance`
were readable with the anon key. `011`'s cleanup filtered
`pg_policies.cmd = 'r'`, but that column holds `'SELECT'`, so it matched
nothing while reporting success. **Verify a policy fix with the anon key
directly**, not with a query built the same way as the policy code.

Tables:

- `clinics`: bulk NPPES NPI-2 organizations; the map's primary source.
  `phone` since migration 040, applied and filled 2026-10-24 by
  `org-phone-backfill.yml` (`source: api`, the NPI Registry ZIP by ZIP,
  91 minutes, no refusals, while CMS's file site was down): 1,894,376 of
  1,901,951 organizations have one (99.6%); the rest had none in NPPES or an
  unusable number. Patient search and the detail sheet select it. `fax`
  since migration 047 (2026-11-16), filled by `fax-backfill.yml` from the
  NPPES monthly file.
- `provider_individuals`: NPI-1 individuals (migration 013), kept separate so
  org-only assumptions hold. `affiliated_clinic_npi` (015) is NULL everywhere
  in production. `fax` since migration 047 (2026-11-16), filled the same run
  as `clinics.fax`.
- `clinic_secondary_locations`: NPPES secondary practice addresses for both
  entity types (014), keyed `(parent_npi, address, zip)`. Never inherits the
  parent's verified ring.
- `demographics_raw`: Census columns by ZIP (`"Total Population"`,
  `"Insured Population"`, age bands like `"Total: 65 to 74 years"`, income
  bands, `"Total: HH Income Pop"`). Column names contain spaces and colons;
  URL-encode them.
- `hpsa_designations`: HRSA shortage areas. Full state names; county names
  with the suffix stripped.
- `provider_profiles`, `provider_insurance`, `provider_locations`: claimed
  listings. `review_status` / `review_reason` from 004.
- `patient_profiles`: **PHI**. Self-only.
- `patient_documents` / `patient_document_facts`: **PHI**, migration 002, not
  applied.
- `audit_log`: service role only.
- `provider_npis`, `provider_npi_insurance` (044, 2026-10-25): NPIs added to
  an account, each its own listing (the listing columns of
  `provider_profiles` plus `account_id`, `review_status` default `pending`,
  `review_reason`) and its plans. RLS on; the owner may select; no write
  grant or policy for anon or authenticated (writes only through
  `provider-npis.js` under the service role). `trg_npi_claimed_once` on both
  `provider_profiles` and `provider_npis` refuses an NPI the other table
  holds. `appointment_requests.npi` records which listing was booked
  (null = the account's own, as before 044); `trg_appointment_npi_guard`
  checks it is one of the provider's NPIs (`npi_belongs_to`, a definer
  function that answers yes or no).
- `callback_requests` (060, applied 2026-12-14 by `apply-migration.yml`): a guest's
  name, 10-digit phone and time of day for a cleared claimed listing, with
  the owning `account_id` and `status` (new, called, closed). RLS on, no
  policies, anon/authenticated revoked: `callback-request.js` only, like 041.
  Do not add a policy.
- `zip_market_scores` (061, applied 2026-12-14 by `zip-scores.yml` apply, UX plan 1.3;
  first run 2026-12-14/15 wrote about 20,000 of 21,552 ZIPs; after the
  ACS population fallback, 21,545 are scored and 7 refused, e.g. 11717 and
  11798, which have no `census_acs_zcta` row at all): one row per ZIP and scored
  specialty, copied from market-score's own answer (score, area type, both
  sub-scores, access factor, per 1,000 and national rate with basis,
  clinicians, nearest competitor, payer yield percentile, catchment), with
  the ZIP's population-weighted centre, adults, state and `run_date`. Public
  read, no public write. A ZIP whose score failed keeps its old rows; one the
  model cannot score loses them; a specialty no longer scored for a rescored
  ZIP is deleted.
- `product_events` (063, applied 2026-12-15 by `apply-migration.yml`; UX plan 3.1):
  `(day, page, kind, name)` primary key and a count `n`, checked by pattern
  (no free text fits). No user, session, IP, ZIP or text column. RLS on, no
  policies, anon/authenticated revoked; `product_events_add(date, jsonb)`
  (security invoker, execute for `service_role` only) adds a batch with
  `on conflict ... n + excluded.n`. Written only by `track.js`, read only by
  `job-status.js`. Do not add a policy.
- `listing_events` (064, applied 2026-12-22 by `apply-migration.yml`): leads per
  claimed listing, `(npi, day, event)` primary key and a count `n`; `event` is
  one of `Track.LISTING_EVENTS`. No user, session, IP or time of day. RLS on,
  no policies, anon/authenticated revoked; `listing_events_add(date, jsonb)`
  adds a batch like 063's. Written only by `track.js`, read only by
  `listing-leads.js`. Do not add a policy: whose listings a caller may see is
  decided in that function. `booking_link_open` is taken only once 065 is
  applied; one refused row drops its whole batch, so `track.js` sends it apart.
- `clinician_status.medicare_assignment` (066, applied by 2026-12-23,
  the December 4, 2026 file loaded): CMS `ind_assgn`, `Y`, `M` or null (blank or contradictory rows).
  Never "does not take Medicare", never read by search order or scores. Until it
  exists `clinicianRow` (patient.js) asks once, then reads without it.
- `listing_confirmations` (067, applied by 2026-12-23): the date
  a practice last confirmed a listing, one row per `listing_id`: a
  `provider_profiles.id`, `provider_npis.id` or `provider_locations.id`. RLS on, no
  policies, anon/authenticated revoked: written only by `listing-confirm.js`. Not a
  column on those tables, which their owner can write directly.
- `listing_name_changes` (068, applied by 2026-12-23): the latest
  public name asked for, one row per listing, `request_id` new each time. 068 also
  revokes authenticated's UPDATE on `provider_profiles.org_name` and guards it with
  `trg_provider_name_guard`, as 043 run again would grant it back. Only the service
  role writes a name; registration already did.
- `saved_specialists` (069, applied by 2026-12-23): `(account_id,
  npi)`, nothing else. Never add a note, date or search column.
- `listing_booked` (065, written 2026-12-22, **not yet applied**): patients a
  practice says booked, `(npi, day)` primary key and `n` from 0 to 50. Never add
  a column that could hold a patient, a time or who pressed it.
  `listing_booked_step(npi, day, 1|-1)` returns the new count, or null at 0 or
  50. RLS on, no policies, anon/authenticated revoked: written only by
  `booked-count.js`, read only by `listing-leads.js`.
- Home addresses (072, written 2026-12-28, **not yet applied**): `listing_private` holds the
  originals of every hidden row; `workplace_addresses`, `home_addresses`,
  `address_choices`, `address_marks`, `address_rule` and `listing_counts_exact` decide.
  RLS on, no policies, anon/authenticated revoked. Do not add a policy. Every new
  function there is revoked from `public` too, as functions start open. Rules: `privacy.md`.
- `listing_reports` (041, 2026-10-25): one row per patient "report a wrong
  listing" tap (`npi`, `issue` from a fixed list, `source`, `created_at`).
  RLS on, no policies, anon/authenticated revoked: service role only, like
  008's tables. Do not add a policy.
- `access_requests`, `access_codes`: v1 leftovers (names, emails, one-time
  codes). Unused by any code. Until 028 they had `USING (true)` select
  policies, readable with the publishable key; 028 drops them and revokes
  anon/authenticated privileges.
- `cms_county_utilization` (ER visits, stays, readmissions by county FIPS):
  made in the dashboard, public read, read directly by `index.html`.
  `cms_zip_procedures` is public read and unused by any code.
- `medicare_procedures_zip` (046, 2026-11-04): `cms_procedures_full` summed
  per ZIP x specialty x code (`row_count`, `billers`, patients, services, the
  sums of each row's average charge, allowed and paid, service-weighted sums,
  paid split by entity I and O), public read, filled only by
  `procedure-summary.yml`. The Procedures panel's Medicare loader
  (`loadMedicareProcedures` in `index.html`) reads it for areas over
  `PROC_SUMMARY_MIN_ZIPS` (100) and when the row load (`loadMedicareRows`)
  has a failed batch; the panel's per-code figures are identical (averages
  are the sum of row averages over `row_count`). It carries no NPI, so a
  summary load has `flat: null` (or the partial rows, `flatPartial`), and
  the Insights procedures card says the area is read as ZIP totals
  (`summaryOnly`) instead of "did not load". An empty or failed summary falls
  back to the rows.
- `cms_procedures_full`: CMS by-provider-and-service rows (9.8M rows, 28
  columns, **4.0 GB, half the database** on 2026-10-09), made in the dashboard
  by hand; no import script exists. Read directly by `index.html`'s Procedures
  panel, which adds rows up by specialty and code. **A ZIP-level summary was
  tried and abandoned (2026-10-09, migrations 031/032 marked do-not-run, 033
  cleans up):** one GROUP BY over 9.8M rows ran out of disk (temporary sort
  files and WAL, 2.9 GB free); batching by ZIP prefix then crawled, because
  each batch reads a scattered 1% of the table from a small gp3 disk, and the
  build's exclusive lock broke the panel while it ran. The user chose to keep
  the table. If this is revisited: build it outside the live table's path
  (e.g. stream the CMS source file in GitHub Actions and load the summary),
  and **budget scratch space and I/O for any large rewrite, not just the size
  of the result.**
- `medicaid_procedures`, `medicare_hospital_procedures`, `procedure_codes`
  (036): the Procedures panel's other sources, public read, filled only by
  `procedure-tables.yml` (`scripts/build-procedure-tables.py`, DuckDB in
  Actions; `apply` truncates and reloads all three through unlogged staging
  tables in one transaction). Medicaid is HHS's Medicaid Provider Spending by
  HCPCS (T-MSIS, released 2026-02; the HHS page embeds its file list, a 3.1 GB
  Parquet on Azure blob; the Hugging Face copy is gated, 401): newest year,
  the servicing NPI when valid, else the billing NPI when valid, placed at that NPI's ZIP and CMS specialty
  (taxonomy_map's first `cms_specialty_name`, else the NUCC classification)
  from `clinics` + `provider_individuals`, summed per ZIP x specialty x code.
  Discovery (`supabase/reference/procedure-sources/`, 2026-10-11): 238M rows
  2018 to 2024, 34.4M in 2024; CPT codes are present; cells under 12 patients
  are withheld; 2018 carries trillion-dollar junk and 2024 $51.5B on malformed
  codes, so malformed codes and NPIs, negative amounts and more than $250,000
  per claim line are dropped and counted, as are NPIs not in the directory.
  `TOTAL_PATIENTS` is per month, so `patient_months` is never called a head
  count. Code descriptions come from CMS's physician-by-geography file and,
  best effort, the HCPCS Level II file; state-only codes (Z9525, W1793) have
  none. Medicare hospitals are the Outpatient (APC) and Inpatient (DRG)
  Hospitals by Provider and Service files, newest year, one row per
  hospital and code; CMS blanks counts under 11 and those rows are skipped.
  **Hospitals are listed by distance, not exact ZIP** (2026-10-12): each
  hospital appears only at the address it bills Medicare under, often a
  system's parent campus (Baptist's Collierville hospital is not separate),
  so exact-ZIP matching found nothing for 38017 and only three hospitals in
  the whole 380 area. `medicare_hospitals` (037, built with the others from
  `cdc_places` DENTAL centroids) lets `nearbyHospitals()` average the loaded
  ZIPs' centroids, box-query hospitals, keep the 15 nearest within 25 miles
  (else 50), and fetch their rows by `ccn`; hospitals with no centroid match
  by exact ZIP only. `procedure-tables-check.yml` (manual, read only) prints
  what the panel gets for a ZIP through the public key beside direct counts
  and the tables' policies.
  The panel toggle (`procSource`, `pp.dash.procSource` in localStorage)
  switches source; every source renders with `escHtml` (the Part B renderer
  did not escape until 2026-10-20). **Searching (2026-10-20):** a doctor
  shown Fort Worth gastroenterology found nothing for "colonoscopy" while
  45380/45385 held thousands of patients, because CMS's descriptions use
  their own words ("large bowel using an endoscope"). `assets/procedure-search.js`
  (`ALIASES`, `match`) maps common words to CMS phrases, each checked
  against `supabase/reference/procedure-codes.csv` (dumped from
  `procedure_codes` by `procedure-codes-reference.yml`) in
  `scripts/test-procedure-search.mjs`; never add a phrase the test cannot
  find. **Code lists (2026-10-21, the user's choices: same box, the map's
  ZIPs, by code / clinician / ZIP, no hospital groups):** two or more codes
  and nothing else in the box (`CodeList.parse`, commas, spaces or a pasted
  column) switch the panel to `runCodeList` (350 ms debounce): `loadCodeList`
  asks only for those codes (`hcpcs_cd=in.(...)` 10 ZIPs per request, four
  at a time, `order=npi,hcpcs_cd,place_of_service,id`; Medicaid 50 ZIPs per
  request; `procedure_codes` for descriptions), so it never waits on the
  whole-area load; up to 400 ZIPs; a failed or capped request marks the
  result incomplete with Try again and is never cached (`codeListCache`).
  The list survives a source toggle and a new area; clearing it reloads the
  source (`codeListShown`). Doctor fee and Facility fee columns split
  Medicare's average paid by billing entity (`clinicianAvgPaid` /
  `orgAvgPaid`; the Excel file adds both estimated totals). Medicaid per claim line above 3x Medicare's average per
  service for the same code is flagged (`mcdCheck`, a note under the table
  and a Check column in the Excel file). Views and "Copy as CSV" come from
  `CodeList.summarize` / `toCsv`; every value goes through `escHtml`. Checked
  against the 2026-10-21 Haltom City pull: identical totals. Copy as CSV
  copies the view on screen only. **Download all (Excel)** (`downloadCodeList`,
  the user's choice, 2026-10-21) writes one file through SheetJS
  (`xlsx` 0.18.5 from cdnjs, loaded on first click): Notes (area, codes,
  each code's topic, caveats, INCOMPLETE when any request failed), Medicare
  by code / by clinician (all) / rows, Medicaid by code / rows, By ZIP, and
  Hospital outpatient and inpatient: the nearby hospitals' groups (through
  `procLoad`, cached) whose description matches a topic of the list's codes
  (**by topic**, the user's choice: CPT range first, else the code's
  description; GI reaches Upper, Lower and Complex GI and the GI DRGs, not
  airway endoscopy; anesthesia has no hospital group). Inpatient rows are
  stays, so their estimate is stays x average paid. A failed hospital load is
  written as failed, never as "none". With a code list in the box the
  hospital toggles say why the list shows Medicare clinicians and Medicaid.
  Every source loads through `procLoad(src)`, cached per ZIP list in
  `procCache` (a failed or partial load is never kept; `failed` stops
  retries from the "also in" line), and a search adds
  `paintCross(filter)`: matching codes per other source, loading them in
  the background when the area has at most 100 ZIPs, as buttons that call
  `setProcSource(src, filter)` and keep the search. Empty results say why
  (`PROC_WHY`: Medicare is 65+ and drops codes under 11 patients, so
  pregnancy care barely appears; Medicaid withholds under 12; hospital
  sources list APC/DRG groups, not CPT codes). Medicaid loads 50 ZIPs per
  request. `procedures-panel-check.yml` replays the Part B loader for a city
  and compares it with direct queries, the Medicaid table and CMS's own file
  per data year; for Fort Worth (58 ZIPs) the panel loaded every row the
  table holds, and the table matched CMS's **2024** file exactly for 20 of
  20 sampled gastroenterologists (231 rows each side; 2023 and 2022 did
  not), so `cms_procedures_full` is the complete 2024 release. Private insurance has no public volume data (Transparency in
  Coverage files are prices without volumes; state APCDs are restricted).
- `insurance_payers`: national + per-state plans, public read.
- `leie_exclusions`: `id` primary key (**not** NPI: most rows have none, and
  177 NPIs repeat). Service role only.
- `npi_activity`: last Medicare claims year, services, PECOS enrollment per NPI
  (008). **Upsert, not full refresh**: absence means unknown, not inactive.
- `directory_audits` / `audit_findings`: audit runs and per-NPI findings (008).
- `demand_log`: what was searched, never who (008).
- `zip_enrichment_queue`: ZIPs due for an NPPES backfill (013).
- `cdc_places`: PLACES measures by ZCTA (`zip`, `measureid`, `value`,
  `pop_18plus`, centroid `lat`/`lon`; 009/010). No `KIDNEY` measure in the
  import.
- `cms_provider_cache`: per-NPI CMS lookups, 90-day TTL (017).
- `appointment_requests`, `appointment_briefings`: booking and briefings (018).
  Two-party RLS; no delete policy (cancellation is a status). Briefings have no
  write policy at all; only a function under the service role writes them.
- `medicare_county_enrollment`: current-month Medicare counts per county (019),
  including `county` name. No history by design.
- `zip_county_crosswalk`: HUD ZIP-to-county with residential-address ratio
  (020). ZIP 38017 is 91% Shelby / 9% Fayette by address count vs a misleading
  43%/57% by the Census land-area file; that is why HUD was chosen. `res_ratio`
  is the share of the ZIP's homes in the county, so it weights county rates; it
  cannot turn a county count into a ZIP count.
- `census_acs_zcta`: ACS 5-year detail by ZCTA (023), built by
  `scripts/import-census-acs.mjs`: `income_bands` (16 household income bands,
  Under $10k to $200k+; the Census top-codes ZIP income at $200,000 or more, so
  no finer split exists), `median_hh_income`, poverty, `age_male`/`age_female`
  (18 five-year bands), `race`, `education`. `state` is written by
  the importer from `ZipState` since 2026-12-23 (it was copied from
  `demographics_raw`, which left 8,152 ZIPs with none and 127 in the wrong one
  until the import is next run), and nothing that scores reads it. Suppressed
  Census values are `null`, never 0. `median_hh_income` 250,001 is the
  Census cap ("$250,000 or more"): the Demographics tab, Insights and
  `get_area_profile` show it as $250,000+, count it as 250,000 in area
  averages and call those averages floors (a report printed "$250,001"). Public read, service-role write. It sits
  beside `demographics_raw`, which is untouched (its income stops at "$100,000
  and over", and its insurance-by-income cut cannot be made finer: ACS does not
  publish it). Migration 024 adds `ins_universe`, `ins_uninsured`, `ins_medicare`,
  `ins_medicaid` (ACS B27001, and the collapsed C27006 / C27007 since the 2024
  5-year ZCTA release has no B27006 / B27007: civilian noninstitutionalized
  population; first loaded 2026-10-05, 38017: 56,456 covered, 3,490 uninsured,
  9,331 Medicare, 2,489 Medicaid; Medicare and Medicaid overlap, never add them). The import finds
  those cells by Census label at run time (`pickInsuranceVars`), trying the
  detailed B table then the collapsed C table for each figure (the 2024 5-year
  ZCTA release returned 404 for `B27006`), and leaves a figure null, with a log
  line, when neither has it. Migration 026 adds `pop_prior`/`pop_prior_year`
  (B01003 from the release five years earlier, for growth; pre-2021 releases
  use 2010 ZCTAs, so the dashboard hides swings above 50%) and `signals` jsonb
  `{key: {n, of}}` for `disability`, `employer`, `direct`, `tricare`, `va`,
  `seniors_alone`, `no_vehicle`, `cov_age` (2026-11-24: the same coverage cells kept in three age bands, `u19`, `a19_64`, `a65`, each `{pop, uninsured, medicare, medicaid, employer, direct, tricare}`, band read from the cell's label, universe from the uninsured table's age subtotals; `pickAgeBands` / `ageFields`; for a per-specialty payer yield) (households with no vehicle, ACS B25044 owners plus renters over all households, added 2026-11-19 for the no-car access split) (`SIGNAL_RULES` in `scripts/lib/acs.mjs`, found by label with
  the same B-then-C fallback; seniors' universe is people 65+ in households).
  Coverage types overlap: never add them. The dashboard shows a signal only when
  every ZIP in view has it. First load 2026-10-06: every B27004/5/8/9 table
  404'd at ZCTA and the C tables were used (6 cells each); disability from
  B18101 (12 cells); growth baseline ACS 2019 for 33,120 ZCTAs. 38017: population
  55,073 to 56,826 (+3.2%), disability 9.4%, employer 72.3%, direct-purchase
  16.1% (includes Medigap, so it runs high), TRICARE 2.8%, VA 1.8%, seniors
  living alone 22.5% of 65+.
- `sahie_county`: Census SAHIE county uninsured estimates (027), **under 65
  only** (the default slice; 65+ is nearly all Medicare), with margin of error
  and year. `market-score` returns `sahie` for the county holding most of the
  ZIP's homes (largest `res_ratio`) and `available:false` when there is no row
  or rate; Insights labels it "under 65" with its source. Public read. First
  load 2026-10-06: SAHIE 2024 (2025 not yet published), 3,144 counties, one
  without a rate; Shelby County TN 12.6% +/-0.8 of 732,633 under 65. Note it
  differs from the ZIP's ACS uninsured share (38017: 6.2%, all ages): different
  area and different ages, both correct.
- `taxonomy_map` (029): one row per NUCC code, loaded from
  `supabase/reference/taxonomy_map.csv` by the backfill job (never by a
  migration, so a NUCC release needs none): official `grouping`,
  `classification`, `specialization`, `display_name`, `section`, CMS
  `cms_specialty_code` / `cms_specialty_name` (several joined with `; `),
  `patient_specialties text[]`, `show_on_map`, `nucc_version`. Public read.
- `zip_centres` (054, 2026-11-19): the Census Gazetteer point for every ZCTA `cdc_places` lacks (Puerto Rico above all), adults from `census_acs_zcta` age bands (20+ plus two fifths of 15 to 19), loaded by `zip-centres.yml` (`scripts/zip-centres.sh`); the view `zip_geo` (security invoker) unions it with `cdc_places` DENTAL centres and is what market-score's catchment and `access-dry-run.sh` read (market-score falls back to `cdc_places` while the view is absent). A ZIP with no PLACES measures is scored with need from the age mix alone or left out, re-weighted, with a caveat on every specialty; unknown need never reads as `latent`.
- `listing_counts_zip` (053, 2026-11-19): `clinics` and `provider_individuals` counted per ZIP (padded), NUCC code and table (`n`, site-weighted `w`, distinct `sites`, the pinned listings' middle `lat`/`lng`; key `k` = zip|code|src), public read, rebuilt by `listing-counts.yml` (weekly Thursday apply, `scripts/build-listing-counts.py`, COPY out, DuckDB, one-transaction load with a count check). market-score reads it for the catchment (`counts_basis: 'zip_totals'`), so dense cities (10001 hit the 60,000-row cap and refused) are counted whole; the nearest competitor is measured to each ZIP's middle of that code's listings; `?npi=` subtracts the viewer's own listing from its ZIP total; an empty, failed or capped read falls back to the listing rows (`'listings'`). `MarketModel` treats a row's `n`, `w` and `sites` as that many listings. Since 2026-12-27 it is also the ZIP's own count from 3,000 listings up (functions rules). Compared with the live counts that day, three days after the build: the same rows and the same handling of missing codes, 49 of the 50 largest ZIPs exact, 60611 one listing short.
- `provider_individuals` Medicare address columns and `clinician_medicare_sites` (056, 2026-11-20): `address_source` ('medicare' or null), `address_checked`, `nppes_address`/`city`/`state`/`zip`/`latitude`/`longitude` (the NPPES address a Medicare one replaced); `clinician_medicare_sites` (npi, address, city, state, zip, facility, release_date; public read) holds other Medicare offices. Written only by `address-check.yml` apply. Applied 2026-11-20: 138,150 moved (115,647 placed, the rest unpinned), 1,002,333 other-office rows.
- `market_concentration` (057, 2026-11-20, step 7): HHI of Medicare-enrolled clinicians by billing group (`org_pac_id`; no group = solo) per ZIP3 and scored specialty (the clinician's own NUCC code), with `clinicians`, `groups`, `top_group`, `top_share`; cells under 10 clinicians left out. Public read, written only by `hhi-build.yml`. market-score attaches it as `evidence.concentration` (`scored: false`) and Insights prints "Market concentration, not scored". The group view was chosen over the hospital-system view (the user's rule, "the more accurate one"): systems were matched through hospital privileges, which overstate control. Applied 2026-11-20: 16,938 cells (3,988 unconcentrated, 3,952 moderate, 8,998 high).
- `county_preventable_stays` (055, 2026-11-20): County Health Rankings' preventable hospital stays per county (per 100,000 Medicare fee-for-service enrollees), public read, loaded only by `chr-preventable-stays.yml`; read by the back-test.
- `zip_pop_centres` (059, 2026-11-23, step 10, the user's go-ahead): each ZCTA's population-weighted centre (`lat`, `lon`, `pop`, `blocks`): the mean of its 2020 Census blocks' internal points (TIGER/Line TABBLOCK20, `POP20`) weighted by population, blocks assigned by the Census ZCTA-to-block relationship file; a ZCTA with no population takes the plain mean of its block points. Public read, written only by `zip-pop-centres.yml` (`scripts/zip-pop-centres.sh` / `.py`; dry run reports how far each start point moves from `zip_geo` to `supabase/reference/zip-pop-centres.md`, apply runs 059 and loads in one transaction with a count check; refuses under 30,000 ZCTAs or 300M people). `access-dry-run.sh` starts every drive from it when the table exists (else `zip_geo`). Since 2026-11-23 (the user's go-ahead after Anchorage 99503's PLACES centre turned out to sit about 280 miles west, in rural Alaska, and Fairbanks 99701's north of the Arctic Circle) market-score's catchment measures distance between these points too: the home ZIP's point, a box query on this table for neighbours, adults still from `zip_geo` (`catchment.basis` names population-weighted centres); a missing or failed table keeps the old centres. Applied 2026-11-23: 33,774 ZCTAs; start points move a median 0.92 mi (90th 3.62, 99th 12.2); the largest moves are huge Alaska, Idaho and Nevada ZIPs whose people sit far from the shape's middle.
- `zip_drive_minutes` (062, 2026-12-15, UX plan 2.1, the user's choice of nearby pairs only): car minutes (1 to 60, rounded) between population-weighted ZIP centres, from each focus ZIP of an access run to every region ZIP within 60 minutes (never a ZIP to itself, never one whose routing still looks implausible), with the origin `state`; public read, no public write; written only by `access-dry-run.yml` apply after `access_e2sfca`, or by `mode: pairs`, which routes the state and stores only these rows (the state's rows replaced in one transaction, count checked, at least `MIN_ROWS`). **`pairs` writes its report to the runner and commits nothing, and leaves `access_e2sfca` alone**: the CMS comment's figure sheet hashes the 52 committed state reports, so the first fill used `pairs`, not `apply`: all 50 states, DC and Puerto Rico on 2026-12-15 (the access workflow now frees about 25 GB of runner disk first; Texas ran out without it). Read by the patient app.
- `access_e2sfca` (049, 2026-11-18): drive-time E2SFCA listings per 1,000 adults per ZIP and scored specialty (`per_1k`, `catchment_minutes`, `state`), public read, written only by `access-dry-run.yml` apply, read by market-score.
- `market_benchmarks`: benchmarks for the market model (021), keyed
  `(kind, key)`: `measure`, `specialty`, `state_density` (needs 022; first written 2026-09-30, 114 rows; since 2026-12-23 also `residents-v1:TN` keys and their marker `residents-v1`, so read it by key and never assume a key is a state code; no migration needed) and `care_type` (needs 042, 2026-10-25). The live constraint also allows `demand_model`, so 025 was in fact applied. Public read,
  service-role write.

**Migration 008's four tables (`npi_activity`, `directory_audits`,
`audit_findings`, `demand_log`) have RLS enabled and NO policies.** That is the
access model: anon and authenticated are denied, the service role bypasses.
Do not "fix the missing policies"; a policy on `demand_log` would publish
search behavior. `npi_activity` is published only through `npi-activity.js`'s
column list.
