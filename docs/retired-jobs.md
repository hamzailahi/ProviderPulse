# Retired one-off jobs

Jobs that did their work and were removed, with what they found and what still
rests on them. The code is in git history. Moved out of `CLAUDE.md` on 2026-12-21.

- **Market concentration dry run** **Removed 2026-11-25 (one-off, done; in git history).** (`hhi-dry-run.yml`, manual, read only, no database, `scripts/hhi-dry-run.mjs`, rules in `scripts/lib/hhi.mjs`, 2026-11-20, step 7): per area (ZIP3 lists) and CMS specialty, HHI of clinicians by Medicare group (`org_pac_id`, CMS Doctors and Clinicians) and by health system (the clinician's hospitals in CMS Facility Affiliation `27ea-46a8`, CCN to AHRQ's 2023 hospital linkage; no system falls back to the group, no group is a solo firm). DOJ/FTC 2023 bands. Report `supabase/reference/hhi-dry-run.md`. To be shown as a fact, never scored.
- **AHRQ health systems discovery** **Removed 2026-11-25 (one-off, done; in git history).** (`ahrq-discover.yml`, manual, read only, `scripts/ahrq-discover.mjs`, 2026-11-20, step 7 of the research plan: competition as concentration and shared ownership): finds the Compendium files on AHRQ's page (current, 2023, 2022 pages), downloads each CSV (zips unpacked) and writes columns, row counts and samples to `supabase/reference/ahrq/discovery.md`. The parser waits on what it records.
- **ArcGIS points apply** **Removed 2026-11-25 (one-off, done; in git history).** (`arcgis-apply.yml`, manual, `scripts/arcgis-check.py`,
  `scripts/arcgis-apply.sh`, 2026-11-07): the user geocoded the 81,033
  unplaced listings that have a house number (no military mail codes) with
  ArcGIS's **keyless** World Geocoding Service on their own machine and chose
  to load the results **without an Esri storage licence** (Esri's terms allow
  storing only `forStorage=true` requests made with a key; the user was told
  and decided). Claude kept only `PointAddress`, `Subaddress` and
  `StreetAddress` matches with score 90+ whose ArcGIS `Postal` equals the
  listing's ZIP and that are not 25+ miles from the rest of their ZIP: 71,085
  rows (60,105 clinicians, 10,966 organizations, 14 secondary). Points shared
  by many listings were checked: every one holds a single house number
  (hospitals and medical buildings). The rows travel as
  `arcgis-load.csv.gz` on a `tmp/` branch (delete after use with
  `tmp-branch-cleanup.yml`). `mode: check` (default, read only) reports
  whether sampled points lie inside the listing's 2020 ZCTA (Census
  geographies by coordinates), their distance to the Census geocoder's point
  for the same address, and every row's distance to its ZIP's `cdc_places`
  centre, to `supabase/reference/arcgis-check.md`. `dry_run` / `apply` write,
  in one transaction, only rows whose latitude and longitude are both null
  and whose address and ZIP are unchanged, within `FAR_MILES` (25) of the
  ZIP's centre (secondary rows get `geocode_precision = 'arcgis'`, matched on
  parent NPI, address with `address2`, and ZIP). The record
  `supabase/reference/arcgis-applied.csv` names rows and match types only,
  never coordinates; counts in `arcgis-apply.md`. Check (2026-11-07):
  inside the listing's ZCTA for 91.8% of sampled Subaddress, 87.8%
  PointAddress and 73.8% StreetAddress points (most building-level misses
  are institutions with their own ZIP, such as Mayo's 55905, that the Census
  maps into a neighbour); a median 99 m from the Census's fuzzy match for the
  same address; median 1.6 miles from the ZIP centre. By the user's choice
  only PointAddress and Subaddress were loaded (2026-11-08): 66,371 written
  (56,144 clinicians, 10,222 organizations, 5 secondary), 109 refused as more
  than 25 miles from the ZIP centre. The 14,662 of the user's 81,033 not
  loaded (5,254 ZIP, street, landmark or town matches, 5,247 StreetAddress,
  3,837 in another ZIP, 133 score under 90, 120 far, 71 no match) went back
  to the user as a CSV with reasons. About 33,000 listings still have no pin. **Strict cut (2026-11-08, the user's request: "only the ones which are actually the locations")**: `arcgis-apply.yml` modes `strict_dry_run` / `strict_apply` run `scripts/arcgis-revert.sh` over `arcgis-loaded.csv.gz` (the loaded rows with their points and score, on a `tmp/` branch): `scripts/arcgis-strict.py` keeps a point only when the score is 100 and it lies inside the full-resolution TIGER 2020 ZCTA of the listing's own ZIP (no tolerance; a ZIP with no ZCTA cannot be confirmed and fails); failing rows go back to null in one transaction only while they still hold the loaded point (within 1e-7 degrees, since `clinics` stores numeric(10,8)), secondary rows lose `geocode_precision = 'arcgis'`; the keys leave `arcgis-applied.csv` and go to `arcgis-reverted.csv` (table, key, reason), counts in `arcgis-revert.md`. SQL checked on a local Postgres 16. Applied 2026-11-08: 53,322 kept, 13,049 set back (score under 100 7,267, outside own ZIP area 4,456, ZIP with no ZCTA 1,326; 1,745 organizations, 11,299 clinicians, 5 secondary), all still holding the loaded point; they went back to the user in the review CSV. About 46,000 listings have no pin. **Hospital distance check (2026-11-10, the user's go-ahead)**: modes `anchor_dry_run` / `anchor_apply` run `scripts/arcgis-anchor.sh` over `arcgis-noarea.csv.gz` (the 1,326 taken back for a ZIP with no ZCTA, on a `tmp/` branch): it reads every pinned listing in those ZIPs (read only), and `scripts/arcgis-anchor.mjs` puts a point back only when a pin at the same street address in the same ZIP (suite dropped, words spelled alike through `streetOnly` / `streetParts` from `geocode-batch.mjs`) sits on a point no other address shares (so a ZIP centre cannot vouch) and the ArcGIS point is within `MAX_M` (150) m of it. The write goes through `arcgis-apply.sh` (`LOAD_FILE`, `REPORT`), so the same guards apply; re-placed keys rejoin `arcgis-applied.csv` and leave `arcgis-reverted.csv`; counts in `arcgis-anchor.md`. Dry run 2026-11-10: 155 of 1,326 within 150 m (median 0 m: the anchors were almost all the national load's own ArcGIS pins, so agreement, not an independent source), 1,116 with no other pin at the address, 55 farther; **the user chose to leave all 1,326 off the map** (they stay in the review CSV). Not applied.
- **Overture addresses dry run** **Removed 2026-11-25 (one-off, done; in git history).** (`overture-dry-run.yml`, manual, read only, `scripts/overture-dry-run.sh`, 2026-11-10, the user's ask for other free sources after the Census pass of 2026-11-10 placed 2,230 of 46,103 and left about 43,900): exports every listing with no pin, reads the Overture Maps addresses theme from its public S3 bucket with DuckDB (`scripts/overture-candidates.py`: newest release found with `aws s3 ls --no-sign-request`, US rows at our (ZIP, house number) pairs, the point taken from the row's bbox, `placement` = source dataset and licence), matches with `nad-match.mjs`'s `matchOne` (`scripts/overture-dry-run.mjs`) and writes `supabase/reference/overture-dry-run.md` by state and by source and licence. Overture folds in the NAD, so its NAD rows in `NOT_PUBLIC` / non-public counties carry the same limits; there is no apply mode, and a licence is checked per source before one is written. The dev container cannot reach S3, so it runs in Actions. Result (2026-11-10, release 2026-10-21.0): 740 of 43,873 would be placed (17,012 no house number, 17,632 nothing at that number in the ZIP, 8,338 another street, 151 ties), mostly Florida and California county sources, several marked `LicenseRef-Proprietary` (Orange FL 98, Los Angeles 59, Palm Beach 22, Oregon statewide 12); nothing loaded.
- **Nominatim sample test** **Removed 2026-11-25 (one-off, done; in git history).** The workflow only; `scripts/nominatim-sample.mjs` stays, since the daily pass imports its matcher. (`nominatim-sample.yml`, manual, read only, `scripts/nominatim-sample.mjs`, 2026-11-10, the user's ask): a sample of unpinned listings (`nominatim-sample.csv.gz` on a `tmp/` branch, with the ArcGIS point where one exists) sent to the public Nominatim server one request a second (its usage policy; a generic User-Agent naming the repo, never an email), at most 2,000. A building match needs an OpenStreetMap object (`osm_id`, so not a TIGER range estimate) whose own house number and ZIP equal the listing's. No database access, no coordinates kept; counts and the distance to the ArcGIS points go to `supabase/reference/nominatim-sample.md`. Result (2026-11-10): 132 of 500 building matches (49 hospitals, 28 place/house, 14 libraries), 239 no result, 53 another ZIP; median 121 m from the ArcGIS point, 41 within 50 m.
- **Taxonomy backfill** **Removed 2026-11-25 (one-off, done; in git history).** The weekly NPPES refresh writes codes for new and changed rows. (`taxonomy-backfill.yml`, manual only): see NUCC
  codes. Inputs `mode` (`dry_run` / `apply`), `disk_free_gb`, `nppes_url`.
  Commits `taxonomy-backfill-summary.md` and `taxonomy-exceptions.csv` (capped
  at 200,000 rows). The NPPES file is about 1 GB zipped, 9M rows; NPPES_MIN_ROWS
  exists only for tests.
- **Organization phone backfill** **Removed 2026-11-25 (one-off, done; in git history).** The weekly NPPES refresh keeps phones current; `scripts/lib/phones.mjs` (the fax backfill uses it) and `scripts/lib/nppes-api-phones.mjs` (the refresh's API crawler and pacer) stay, tested. (`org-phone-backfill.yml`, manual,
  `scripts/org-phone-backfill.sh`, parser `scripts/nppes-phones.mjs`, rules
  in `scripts/lib/phones.mjs`): `dry_run` / `apply` with `disk_free_gb`,
  the taxonomy backfill's pattern (size check, NPPES download, per-prefix
  batches with VACUUM, rerun resumes). Only active NPI-2 rows with a
  plausible 10-digit US number; a row NPPES has no phone for is left alone.
  Summary to `supabase/reference/org-phone-backfill-summary.md`.
  Both NPPES jobs find the monthly file through `scripts/lib/nppes-url.sh`
  (the page link, else the standard names for the last three months, each
  checked with a one-byte ranged GET whose status is logged; the page's text
  is printed when it has no link); an empty `grep` under `pipefail` once
  ended the phone job's dry run silently, and the next run got a 2,642-byte
  page with no links (2026-10-24). Its text read "This site will be down for
  maintenance until further notice", and every monthly file, September's
  included (the taxonomy backfill used it on 2026-10-09), returned 404.
  So `source: api` (the user's choice, 2026-10-24) reads the NPI Registry API
  ZIP by ZIP instead (`scripts/nppes-phones-api.mjs`, rules in
  `scripts/lib/nppes-api-phones.mjs`): every ZIP `clinics` lists, biggest
  first, `enumeration_type=NPI-2`, `address_purpose=PRIMARY` (LOCATION if the
  API refuses it), six in flight with retries; the LOCATION address's phone.
  **Paced** (`makePacer`): the first full pass ran about 25 requests a second
  and got HTTP 403 for everything after about 1,300 ZIPs (the 150-ZIP sample
  at the same speed had passed), so requests start 4 a second, a 403 or 429
  pauses every worker (60s, growing to 4 min) and halves the pace, 300
  answers in a row earn 25% back (at most 6 a second), and eight pauses with
  no answer between stop the run with what it has (`blocked`).
  One query reaches 1,200 records (limit 200, skip up to 1,000), so a ZIP
  that fills it is split by ZIP+4 range (`761170*`, then `7611701*`) and what
  the directory still lists there is looked up NPI by NPI (40,000 at most).
  An answer with `Errors` (HTTP 200) is a failure; a failed ZIP is listed,
  never read as empty; 20% of the first 200 ZIPs failing ends the run. Same
  `npi,phone` output, so matching and apply are unchanged. A full api dry run
  keeps its phones as a 7-day artifact and `from_run` lets apply reuse them;
  `zip_limit` is a dry-run sample of the largest ZIPs. The container cannot
  reach the API (its proxy refuses `npiregistry.cms.hhs.gov`), so it runs in
  Actions only.
- **Taxonomy code indexes** **Removed 2026-11-25 (one-off, done; in git history).** Use `concurrent-indexes.yml` (`scripts/build-indexes.sh`) for any concurrent index migration. (`taxonomy-indexes.yml`, manual,
  `scripts/taxonomy-indexes.sh`): applies 030 through psql, because the SQL
  editor wraps a pasted script in one transaction and `CREATE INDEX
  CONCURRENTLY` refuses that (error 25001, 2026-10-09). Drops invalid leftovers
  first; fails unless all three indexes are valid. Use the same pattern for any
  future concurrent index migration.
