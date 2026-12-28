---
paths:
  - "scripts/*{nppes,fax,address,geocode,unmapped,nad,nominatim,pin-zip,dac,enrich,campus}*"
  - "scripts/lib/{nppes*,geocode-batch,nad-match,azure-geocode,phones,fax-via-org,dac}*"
  - ".github/workflows/*{nppes,fax,address,unmapped,nad,nominatim,pin-zip,dac,enrich,campus,unplaced,listings-export}*"
---

## NPPES, address and geocoding jobs

- **NPI ZIP enrichment** (`enrich-npi-zips.mjs`, hourly): see below.
- **NPPES weekly refresh** (`nppes-refresh.yml`, Wednesdays 09:23 UTC,
  `scripts/nppes-refresh.sh` / `nppes-refresh.mjs`, rules in
  `scripts/lib/nppes-refresh.mjs`, geocoding in `scripts/lib/geocode-batch.mjs`;
  2026-10-25, the user's choices: the weekly file with an API fallback; add,
  update and remove; accurate geocoding; weekly and automatic). Applies every
  NPPES weekly increment (`NPPES_Data_Dissemination_MMDDYY_MMDDYY_Weekly[_V2].zip`,
  found by `nppes_weekly_names` in `scripts/lib/nppes-url.sh`) that ends
  after `state.json`'s `last_week_end`, oldest first; the first run takes
  every week on offer and says what it cannot cover, and a gap is flagged
  (catch up with `mode: full`, the monthly file). Per record: a new NPI goes
  to `clinics` (NPI-2) or `provider_individuals` (NPI-1, `source:
  nppes_weekly`); a listed one whose name, address, phone or taxonomy changed
  is upserted (a blank incoming phone or code never blanks a stored one; an
  NPI listed under the other entity type is skipped and counted); a
  deactivated one (deactivation date, no later reactivation) is deleted from
  all three tables, and the summary counts any that belong to claimed
  accounts. New pl_pfile sites of this week's NPIs are added to
  `clinic_secondary_locations` (matched case-insensitively on parent, address,
  ZIP; never removed for being absent). Formats follow the national load:
  capitals, "FIRST LAST", the first address line, 10-digit phones, the NUCC
  display name. **Geocoding is accurate or nothing** (no ZIP centres): Census
  batch Exact in the same ZIP (or the same address written another way, below),
  then Google ROOFTOP or RANGE_INTERPOLATED, not
  partial, same ZIP, **off for now** (the user's choice, 2026-10-25: the
  workflow passes no `GOOGLE_GEOCODING_KEY`; add it to the Refresh step's
  env to turn it on); else stored
  with null coordinates (not drawn). An unmoved row keeps its coordinates; a
  moved one with no accurate result loses them rather than keep the old pin.
  A geocoder outage is not "no match": a Census batch that fails is tried
  again after 30s, 1, 2 and 4 minutes (`censusWaitsMs`; three catch-up runs on
  2026-11-03 stopped on two quick 502s each), and only then counts as down;
  over 5% failed in a chunk stops the
  run, and fewer are held back into `state.retry_npis`, looked up through
  the API next run. Two passes: plan to a JSONL file and check `LIMITS`
  (weekly: at least 1,000 records, at most 25,000 deletions and 300,000
  additions or updates; full and api have their own; api never deletes),
  then apply in chunks of 2,000; every step diffs against the database, so
  a rerun writes nothing twice. A run that reaches `--budget-min` (300 in
  file mode, inside the job's 350) stops between chunks, does not mark its
  week done and says how much is left; the next run plans afresh and applies
  only the rest (a `mode: full` catch-up since March takes several runs).
  **The March-to-now catch-up waits for CMS's file** (the user's choice,
  2026-10-25; the download site has said "down for maintenance until further
  notice" since 2026-10-24 and every monthly file 404s). A daily cron
  (`41 7 * * *`) runs `MODE=catchup`: a quiet success while no monthly file
  is offered or once `state.full_done` is set; otherwise the full file, and a
  run that stops at its budget writes `continue=true` to `GITHUB_OUTPUT`, so
  the workflow dispatches the next run itself (`actions: write`). Only the
  run that stopped signals, so an outage mid-catch-up cannot loop. The full
  file's deactivations are deleted (confirmed by CMS); an API sweep never
  infers them, and if it ever does they are to be hidden and listed, not
  deleted (the user's choice). With no weekly file, `auto` sweeps the NPI
  Registry API (`crawlZip`/`makePacer` from `nppes-api-phones.mjs`, both
  types, ZIPs from `cdc_places`, a rotating `api_cursor`, 240-minute
  budget); it cannot see deactivations. `dry_run` plans and geocodes 300
  addresses, writes nothing, keeps the state. State, `latest.md` and
  `history.csv` are committed to `supabase/reference/nppes-refresh/` with
  `[skip netlify]` (an exception to the README rule, like the snapshot).
- **Place unmapped listings** (`place-unmapped.yml`, Thursdays 08:47 UTC,
  apply on schedule, a manual run defaults to `dry_run`;
  `scripts/place-unmapped.sh` / `place-unmapped.mjs`; 2026-10-25): rows with
  null coordinates in the three directory tables (the hourly ZIP job's, the
  refresh's unplaced) get a location only from a Census Exact match in the
  same ZIP (`geocode-batch.mjs`, Google off); psql reads them in an order
  that changes every ISO week (`md5(key || week)`, so unmatched addresses do
  not block the queue), at most `max_rows` (60,000), and the update touches
  only coordinates that are still null (secondary rows get
  `geocode_precision = 'address'`). Both jobs send the Census the street line
  without its suite, unit or floor (`streetOnly`, 2026-11-04: the first apply
  after the catch-up placed 31 of 60,000, and 29,908 misses were Non_Exact,
  mostly "STE A"-style suffixes); a unit word followed by a street type
  ("9 E SIDE DR", "12 SUITE ST") is kept. That rerun placed 9,996, and the
  report showed most of the remaining 19,874 Non_Exact misses were the same
  address written another way, so (2026-11-04, the user's choice: "the
  one-word difference rule") `censusNearExact` also accepts a Non_Exact match
  in the same ZIP with the same house number whose street differs only by one
  direction word on one side ("N TURNER AVE" / "TURNER AVE"), an ordinal
  ("210" / "210TH"), a state route's spelling ("FL-54" / "STATE RD 54",
  "ROUTE 37" / "STATE RTE 37"; a bare "HWY 7" is not a state route) or a space
  ("BASE LINE" / "BASELINE"), after spelling street types the same way. It
  refuses a different or missing street type ("NEW CREEK HWY" / "NEW CREEK
  DR", "WESTFIELD BLVD" / "WESTFIELD"), two different directions, and
  misspellings. Counted as `census_near`. Its first run (2026-11-04) placed 11,434 of 60,000: 1,664 exact and 9,770 by this rule. A dry run counts and geocodes 300. Over
  5% geocoder failures turns the run red; what was placed is still written.
  Summary in `supabase/reference/unmapped-listings.md` (`[skip netlify]`).
  The SQL was checked on a local Postgres 16 before shipping (no CI test:
  CI has no database).
- **Export listings by state** (`state-listings-export.yml`, manual, read only, 2026-11-17): for each state in `states` (default `TN AR MS AL`), `<ST>-all-listings.csv` (every `clinics` and `provider_individuals` row: type, NPI, name, taxonomy, address, phone, `fax`, `fax_via_org`, `fax_via_org_name`, `fax_via_org_npi`) and `<ST>-with-fax.csv` (only rows with either fax), zipped as a 7-day artifact and, with `push_branch` (tmp/ only), an orphan branch; delete it after use.
- **Clinician status** (`dac-load.yml`, manual, `scripts/dac-load.sh` / `dac-load.mjs`, helpers `scripts/lib/dac.mjs`; 2026-11-19, step 1 of the scoring upgrade, the user's choices): CMS's Doctors and Clinicians file (Provider Data Catalog `mj5m-pzi6`, about 3.6M rows, 1.64M NPIs; Medicare-enrolled clinicians only, so absence never means inactive) folded to one row per NPI into `clinician_status` (migration 051: `grad_year`, `telehealth`, `sites`, `org_pac_ids`, `cms_specialty`, `release_date`). Supply weight at the main address is 1 for one site and 0.6 (`MAIN_SHARE`) for several, sites the larger of the file's practice addresses and NPPES's (1 + `clinic_secondary_locations` rows), applied to everyone (revised the same day from an even `1 / sites` split, which cut Medicare-heavy specialties 25 to 35%, after the research brief's Badinski et al. finding that a physician's main region carries over 80% of their Medicare work); graduation year is used in the score and shown on the provider side only ("graduated 35+ years ago", a supply-at-risk figure, never a discount and never on the patient side). `dry_run` writes `supabase/reference/clinician-status-dry-run.md` (per scored specialty: listings, after the split, share in the file, share 35+ years out); `apply` runs 051 and 052 and replaces both tables in one transaction, refusing under 1.2M NPIs. Applied 2026-11-19: 1,640,076 clinicians. Migration 052 (applied the same day, 1,273,119 weights): `clinician_weight` (only NPIs whose weight is below 1) and the view `provider_individuals_weighted` (security invoker, `w` defaulting to 1); market-score reads individuals through the view (the default since 2026-11-24), and `MarketModel` sums `w` for the per-1,000 rate (`evidence.access.weighted_clinicians`). **Switch-over (step 10, 2026-11-23, the user's go-ahead):** the benchmark builder reads `clinician_weight` (keyset on npi; the view has no `state`, which state density needs) and stores `rate_per_1k_weighted` / `clinicians_weighted` beside `rate_per_1k` (row counts unchanged); `access-dry-run.sh` counts clinicians by `sum(w)` and takes the weighted national rate (`WEIGHTED=1`, the default; `WEIGHTED=0` reproduces the old run). market-score switched to the weighted pair on 2026-11-24, once every state and Puerto Rico had been rerun weighted (52 drive-time runs, 2026-11-23/24): individuals come from `provider_individuals_weighted` and the specialty benchmark's `rate_per_1k` is replaced by `rate_per_1k_weighted`, so local and national counts stay like for like; `?weighted=0` reproduces the plain counts. `weight-compare.yml` (read only, `scripts/live/weight-compare.mjs`) shows the 10-mile supply rate before and after for chosen ZIPs.
  **Medicare's rates and score preview (2026-12-23):** the file's `ind_assgn` fills `medicare_assignment` (066, which the user applies; `apply` checks for it first and never runs it). `dry_run` also runs `scripts/dac-score-changes.mjs` (`lib/dac-scores.mjs`): random scored ZIPs (`score_zips`, 2,000) go through market-score.js three times from one set of reads (as stored, new weekly counts, new national rates too), reads only, and the report says how many scores move. A ZIP that cannot be scored from `listing_counts_zip` is left out; over 10% failing fails the run. The load moves no score itself, and about 85% of scores use `access_e2sfca`, whose supply changes only when the drive-time job is applied again; the report says so. `apply` keeps the dry run's section when the release matches.
- **Doctor address lookup** (`doctor-lookup.yml`, manual, read only, `scripts/live/doctor-lookup.mjs`, 2026-11-20, the user's report that searched doctors show in states they left years ago): names in, every matching `provider_individuals` row out, beside the live NPPES record (`last_updated`), CMS Doctors and Clinicians (`mj5m-pzi6` datastore by NPI) and the newest Medicare by-provider file (data API by NPI). Job log only; named people are never committed. Our NPPES copy is current (full November 2026 file plus weekly files), so a stale address is NPPES's own: clinicians rarely update it.
- **Clinician address check** (`address-check.yml`, manual, read only, `scripts/address-check.mjs`, 2026-11-20, the user's go-ahead after checking three named clinicians: two had moved state, Yunus New Orleans to Mobile AL, Khan Charlotte to Jersey City NJ, and the third's NPPES record was last updated in 2007): every `provider_individuals` row's state and ZIP against CMS Doctors and Clinicians (downloaded like `dac-load.mjs`, browser-like User-Agent; CMS's datastore API answered 403 to a plain one), classed confirmed ZIP / same state other ZIP / other state only / other state that NPPES lists as a secondary site / not in the Medicare file (unknown, never inactive). Counts by state and specialty to `supabase/reference/address-check.md`; the per-NPI list is a 7-day artifact; `check_npis` prints named NPIs in the log only. First run (2026-11-20, CMS release 2026-10-30): 973,245 confirmed ZIP, 527,868 same state other ZIP, 119,952 other state only, 18,918 other state NPPES lists as a secondary site, 5,914,377 not in Medicare (78%); both named movers caught. **`mode: apply`, and monthly on the 4th** (the user's choice 2026-11-20: rules 1 to 3), `scripts/address-apply.sh`: migration 056, then `scripts/address-geocode.mjs` (Census exact or the same address written another way, else no pin) and one transaction: both other-state classes are shown at their Medicare address (the one CMS lists most often), the NPPES address and pin kept in `nppes_*`, `address_source = 'medicare'`, `address_checked` = the CMS release; clinicians shown at a Medicare address who no longer qualify get the NPPES address back; `clinician_medicare_sites` is replaced with the same-state-other-ZIP clinicians' other Medicare offices. Refuses under 1,000 or over 300,000 moves, or 5%+ geocoder failures. The check compares the stored NPPES address (`coalesce(nppes_*, ...)`), so a clinician who moves back is restored. The weekly refresh compares NPPES with `nppes_*` for these rows and updates only that copy (`changes` / `rowFor` in `scripts/lib/nppes-refresh.mjs`). The patient sheet shows a moved clinician at the Medicare address with no note about the old one (the user's choice, 2026-11-20) and lists "Also practises at" (both read by NPI, silent on failure). Not done: a "not confirmed recently" label for long-untouched NPPES records with no Medicare presence (needs NPPES's last-update date).
- **Pins outside their ZIP** (`pin-zip-check.yml`, manual, `scripts/pin-zip-check.sh` / `pin-zip-check.py`, 2026-11-24, the user's report that a 38017 search drew listings well away from it, and the user's rules): every pinned row in the three directory tables is tested against its own ZIP's 2020 Census area (full-resolution TIGER ZCTA); more than `MARGIN_MI` (0.5) miles outside counts as away (distance from the pin to the nearest edge); a ZIP with no Census area is not judged. Flagged rows (up to `max_rows`, 60,000, in an order that changes weekly) are geocoded again through `place-unmapped.mjs` (`--misses` lists the Census matches it did not accept). Reworked 2026-11-24 after the first dry run would have unpinned 299 of 300, mostly right addresses with a mistyped ZIP (Collingswood NJ "80108"): a row whose address the Census finds (exact, or the one-word rule) in another ZIP, with the current pin within `KEEP_MI` (0.25) miles of that match, is kept untouched (`keep.csv`); else a new point that passes the same test moves it; else, only when the pin is `UNPIN_MI` (10) or more miles outside its ZIP and outside Minnesota (10,386 flags, a suspected source problem to look at separately), it loses its pin; nearer unconfirmed pins are left alone (the user's choice after the second dry run: 1,071 of 1,381 sampled unpins were addresses the Census could not find, so not evidence the pin was wrong). A dry run samples 2,000; a geocoder outage unpins nothing. **Azure Maps** (2026-11-24, the user's choice after asking for pins where the clinic really is; Microsoft's terms let geocodes be stored while the Azure account is active, unlike Google's 30 days): inputs `use_azure` and `azure_max` (each lookup billed as a Search transaction, 5,000 free a month then $4.50 per 1,000) send what the Census did not place to `scripts/azure-geocode.mjs` (`scripts/lib/azure-geocode.mjs`, secret `AZURE_MAPS_KEY`); only an `Address` result with High confidence, a Good match code (never Ambiguous or UpHierarchy), a Rooftop or Parcel point and the same house number counts; a building it finds (in the listing's own ZIP, or in another ZIP) moves the pin there when it lies within `AZURE_NEAR_MI` (10) miles of the listing's own ZIP area (the user's rule after the first Azure dry run left 468 buildings in another ZIP and 567 just outside the Census outline unmoved; the keep rule runs first, so a pin already on the building is not rewritten). Over 5% failed requests leaves those rows alone. Tested by `scripts/test-azure-geocode.mjs` (12). `apply` writes in one transaction only to rows still at the flagged point (secondary rows get `geocode_precision` `address` or null) and refuses over 600,000 flagged. `dry_run` flags everything, re-geocodes a sample of 300 and writes nothing. Report `supabase/reference/pin-zip-check.md` (counts by distance, table and state; the `example_zip` input's flagged listings); per-row lists are a 7-day artifact.
- **Export unplaced listings** (`unplaced-export.yml`, manual, read only,
  2026-11-04): every row with a null latitude or longitude in the three
  directory tables as one CSV of public NPPES fields (table, NPI or parent
  NPI, name, taxonomy, address, city, state, ZIP, phone), a 7-day artifact
  and, with `push_branch` (tmp/ only), an orphan branch; delete it after use.
- **NAD dry run** (`nad-dry-run.yml`, manual, read only, `scripts/nad-dry-run.sh`;
  2026-11-04, the user's choice of a free, storable source for the ~148,000
  listings the Census cannot place; Google was ruled out because its terms
  allow keeping Geocoding coordinates for 30 days only): exports every
  listing with no pin and a 3,000-row sample of refresh-placed clinicians,
  downloads USDOT's National Address Database text zip
  (data.transportation.gov `fc2s-wawr`, input `nad_url` overrides), streams it
  once through DuckDB keeping only rows at our (ZIP, house number) pairs
  (`scripts/nad-candidates.py`: columns found by name, every column text so
  ZIPs keep leading zeros; a missing essential column stops the run and
  prints the header), then matches in Node (`scripts/lib/nad-match.mjs`:
  same ZIP, same house number, street equal or one of `censusNearExact`'s
  one-word differences; several points within 100 m are one place, farther
  apart a tie). States USDOT does not mark public domain (HI, MI, NH, OR) are
  counted and left out; partly public ones (CO, IL, KS, MD, MN, ND, SC, SD)
  are reported apart. The report (`supabase/reference/nad-dry-run.md`) gives
  would-be-placed counts by table, state and NAD `Placement`, and the
  distance between NAD points and the sample's Census pins. First dry run
  (2026-11-04, NAD release 24): 45,020 of 144,896 would be placed (36,910
  in wholly public states); Florida, Nevada and Mississippi have almost no
  NAD rows, California and Pennsylvania few; NAD points sat a median 73 m
  from the Census's interpolated pins. **`mode: apply`** (2026-11-05, the
  user's go-ahead for the wholly public states): reruns the whole dry run,
  then in one transaction writes only `applicable()` matches (placed, a
  state neither `NOT_PUBLIC` nor `PARTLY_PUBLIC`), only to rows whose
  latitude and longitude are both still null and whose address and ZIP equal
  the exported ones, and only when the point is within `FAR_MILES` (25) of
  the ZIP's `cdc_places` centre; at most `MAX_WRITE` (60,000). Secondary rows
  get `geocode_precision = 'nad'` (the other two tables have no provenance
  column), so `supabase/reference/nad-applied.csv` (table, key, point, date
  applied; each run adds to it, never replaces it) is the record of what NAD
  placed; counts in `nad-apply.md`. The SQL was checked on
  a local Postgres 16.
  First apply (2026-11-05): 36,471 written (30,604 clinicians, 5,867
  organizations), 42 refused as far from their ZIP. **County check
  (2026-11-06):** in the partly public states `applicable()` also needs the
  match's NAD county (`county` column, one county across its points, else
  none) on `supabase/reference/nad-public-counties.csv`, built by
  `scripts/build-nad-counties.mjs` (CI runs `--check`) from USDOT's NAD
  County Participation Status layer (`nad-status/county-status-2.jsonl`;
  codes: 10 in the NAD, 20 awaiting, 30 no statewide data, 40 not in public
  domain). A county is public only when every piece is 10; any 40 piece makes
  it not public (six South Dakota counties are split, Minnehaha and Lincoln
  among them). Result: CO 45 public of 64, IL 100 of 102, KS 81 of 105, MD
  22 of 23, MN 53 of 87, ND 53 of 53, SC 2 of 46, SD 1 of 66. Oregon is all
  10 in that layer though USDOT's state note flags it; it stays in
  `NOT_PUBLIC` until the user decides. The 8.5 GB download resumes after a
  reset (`curl -C -`, six tries, then `unzip -t`); the first county-check
  apply lost its connection 13 minutes in and wrote nothing. The rerun
  (2026-11-06) wrote 7,745 (1,338 organizations, 6,407 clinicians): IL 2,054,
  MN 1,870, MD 1,670 of 1,840, CO 1,098, KS 557, ND 408, SC 89, SD 1 of 61;
  44 refused as far from their ZIP. The status layer's `NAME` is
  "Baltimore" for both Baltimore County and Baltimore city, so the list is
  keyed on `NAMELSAD` ("Baltimore city" becomes `BALTIMORE CITY`; both are
  10), which changed no other entry (2026-11-06, the user's go-ahead). The
  report's county table now names the NAD counties it holds back per state. Its
  apply wrote the 170 Maryland rows (48 organizations, 122 clinicians); what
  the NAD can still place but may not is South Dakota's split counties
  (Minnehaha 28, Lincoln 25) and Union (7), plus the same 44 points each run
  refuses as more than 25 miles from their ZIP. A rerun on 2026-11-22 (71,883 unpinned, including the clinicians moved to their Medicare address) wrote 9,834 (8,626 clinicians, 316 organizations, 892 secondary; 46 refused as far). After it, 99,425 listings
  have no pin; the user is taking the rest to another geocoder.
- **NAD status discovery** (`nad-status-discover.yml`, manual, read only,
  `scripts/nad-status-discover.sh`, 2026-11-06): the county check for the
  partly public states starts here. Saves the text of USDOT's NAD pages (live,
  else the Internet Archive's latest copy: transportation.gov answers 403 to
  Actions), ArcGIS Online's items about the NAD (`arcgis-items.tsv`), and
  USDOT's own status layers: `NAD_County_Participation_Status` (owner
  `jason.ford_usdot`) and the layers of the "NAD Coverage & Data
  Currentness" web map (fields, counts, and rows when a layer holds at most
  20,000). A keyword filter over the search results was tried first and
  pulled in unrelated "public schools" layers, so the services are named to `supabase/reference/nad-status/`.
  `National_Address_Database_WFL1` is not a status map: three hexbin
  density layers and the address points (layer 3, millions of rows; the
  first run paged it until the job timed out), so only its fields are kept.
  The dev container cannot reach transportation.gov or arcgis.com, so it
  runs in Actions.
- **Nominatim pass** (`nominatim-run.yml`, manual; daily 03:17 UTC until 2026-12-15, when the schedule was removed because the pass had finished on 2026-11-17, `scripts/nominatim-run.mjs`, 2026-11-10, the user's go-ahead: "run the full set in daily batches and pin only where the two sources agree within 50 m; nothing written until the final count"): input `nominatim-input.csv.gz` on `tmp/nominatim-input` (17,119 unpinned clinics and clinicians whose ArcGIS match was PointAddress or Subaddress, with that point; **do not run `tmp-branch-cleanup.yml` until the pass is finished**, it deletes every `tmp/` branch; with the branch gone the job is a quiet success). Each run checks the next `batch` (3,000, at most 5,000) not yet in `supabase/reference/nominatim-run/results.csv` (table, NPI, result, OSM kind and type, metres from the ArcGIS point, and the OSM point only when within 50 m; ODbL, no ArcGIS coordinates), saves every 250, stops a batch after 10 refusals in a row or 200 failures, and rewrites `latest.md` with the counts, including agreement that leaves out `place/house` on a way (possibly a street-range estimate). Final count (2026-11-17): 17,119 checked, 5,751 with the same house number and ZIP, 1,811 within 50 m of the ArcGIS point. **Apply** (`nominatim-apply.yml`, manual `dry_run` / `apply`, `scripts/nominatim-apply.sh`, picker `scripts/nominatim-pick.py`; 2026-12-15, the user's rule): only matches within 50 m whose OSM object is a healthcare place (`amenity/hospital`, `clinic`, `doctors`, `dentist`, `pharmacy`, `building/hospital`, `office/healthcare`, `shop/chemist`, any `healthcare/*`) or a plain building (`building/yes`, `commercial`, `office`, `retail`): 1,166 of the 1,811; lawyers, restaurants, post offices, libraries, schools, universities, homes and bare `place/house` points are left out. One transaction writes only rows whose latitude and longitude are both still null and whose point is within `FAR_MILES` (25) of their ZIP's `zip_geo` centre; `dry_run` rolls back. Report `nominatim-run/apply.md`; `nominatim-run/applied.csv` records table, NPI and OSM kind (never coordinates). SQL checked on a local Postgres 16; `scripts/test-nominatim-pick.py` (30) in CI. **Applied 2026-12-15** (dry run, then apply, the user's go-ahead): 979 pinned (61 organizations, 918 clinicians); of the 1,166, 148 had been pinned since the pass, 36 were over 25 miles from their ZIP and 3 had left the directory.
- **Hospital campus candidates** (`hospital-campus-candidates.yml`, manual, read
  only, `scripts/hospital-campus-candidates.sh`): one query lists street
  addresses where an organization named hospital or medical center is listed
  under a code outside the hospitals door and no hospital-coded listing sits
  within about 200 m, with how many clinicians list the same address, to
  `supabase/reference/hospital-campus-candidates.csv` / `.md` for review. One
  query, no temp tables (a read-only transaction refuses them; found on a
  local Postgres first).
  Step `parents` (2026-11-03, `scripts/hospital-campus-parents.sh`) reads
  `supabase/reference/hospital-campus-shortlist.csv` (165 rows: a hospital-named
  organization, a hospital department code there, 50+ clinicians at the
  address) and writes `hospital-campus-parents.csv`: every hospital-coded
  organization within about 20 miles of each, nearest first, to find the NPI
  a campus bills under. Still read only; rows reach the campus list by hand. Step `lookup` (input
  `npis`) prints what `clinics`, `provider_individuals` and
  `clinic_secondary_locations` hold for those NPIs (npi columns are text).
  First review, 2026-11-03 (`hospital-campus-review.md`): three added (Via
  Christi St. Joseph, LBJ, Kaiser Ontario); a campus with a hospital-coded
  **secondary location** at its address is already findable and is not a gap.
- **Fax number backfill** (`fax-backfill.yml`, manual, `scripts/fax-backfill.sh`,
  parser `scripts/nppes-fax.mjs`, 2026-11-16): the phone backfill's pattern
  (size check, NPPES download, per-prefix batches with VACUUM, rerun
  resumes), but for **two** tables at once, since neither had a fax column:
  `clinics` (NPI-2) and `provider_individuals` (NPI-1). The only fax
  anywhere in the product before this was a live, non-persisted NPI
  Registry API lookup in the dashboard popup (`v2/index.html`). `dry_run` /
  `apply` with `disk_free_gb`; migration 047 adds `fax` to both tables.
  `nppes-fax.mjs` reads both entity types from the monthly file in one pass
  (`npi,entity,fax`), reusing `cleanPhone`/`phoneChanges` from
  `scripts/lib/phones.mjs` (the same 10-digit NANP validation and
  already-right diffing phone uses); `fax-backfill.sh` splits that output
  by entity type and runs `scripts/fax-assign.mjs` once per table before
  staging and batch-updating each. `clinic_secondary_locations` gets no fax
  column, matching how it has no phone column either (a secondary site
  uses its parent NPI's numbers). **Source is the monthly file only, no
  API fallback**: the phone backfill's API crawler
  (`scripts/lib/nppes-api-phones.mjs`) is paced for NPI-2 organizations
  only, and building a second-entity-type crawler for a one-time backfill
  wasn't worth it; if the monthly file site is down, wait for it rather
  than add that. Summary to `supabase/reference/fax-backfill-summary.md`.
  Input `tables` (`both`, `clinics`, `provider_individuals`) limits what
  apply writes and what the disk check budgets: the first dry run
  (2026-11-16, November 2026 file) found faxes for 1,051,651 organizations
  (52.8%) and 2,490,990 clinicians (33.0%), and both tables at once needed
  6.4 GB against 5.9 GB free, so they go one at a time.
  **No PECOS fax** (`pecos-fax-discover.yml`, 2026-11-16; job removed 2026-11-25, finding in `supabase/reference/pecos-fax-discovery.md`): none of CMS's public PECOS files (Public Provider Enrollment, Order and Referring, both reassignment lists) has a fax or phone column; only the Provider of Services file has `FAX_PHNE_NUM`, for facilities only, keyed by CCN.
  **Fax via organization** (`fax-via-org.yml`, dry run only, 2026-11-16, the user's rule): a clinician with no fax may show an organization's fax, labelled with its name, only when Medicare's Revalidation Reassignment List has them billing through a group whose PAC ID the Public Provider Enrollment file ties to that organization's NPI **and** their own NPPES address equals the organization's (ZIP, house number, street; suite ignored; `scripts/lib/fax-via-org.mjs`). Several qualifying organizations with different faxes: none. Never by shared address alone. **Applied 2026-11-16** (`mode: apply`, migration 048: `org_fax`, `org_fax_npi`, `org_fax_name` on `provider_individuals`, and on `clinics` always null so one select list serves both tables): 150,116 clinicians (720,479 reassigned to a faxed organization, 179,070 at its address, 28,954 ambiguous). A rerun replaces the set and clears rows that no longer match or now have their own fax. Shown as "Fax ... via <name>" in the portal (`faxText` / `contactLine`), the dashboard popup and `find_providers` (`fax_via_org`, `fax_via_org_name`, `with_fax.individuals_via_organization`); never presented as the clinician's own. **Applied 2026-11-16**: clinics first, then provider_individuals (1h36m); 1,051,651 of 1,992,043 organizations and 2,490,990 of 7,546,513 clinicians now carry a fax.

## NPI ZIP enrichment (hourly backfill)

The national weekly refresh is `nppes-refresh.yml` (see Scheduled imports),
which geocodes; this hourly job stays for searched ZIPs.

A search queues its ZIP (`zip-enrich-request.js`, `lib/zip-enrichment.js`,
30-day freshness) instead of pulling NPPES inline, because an exhaustive pull
doesn't fit a search's budget. `scripts/enrich-npi-zips.mjs` fetches NPI-1 and
NPI-2 per queued ZIP, drops deactivated NPIs, diffs, and inserts what's
missing: NPI-2 into `clinics`, NPI-1 into `provider_individuals`. **No
geocoding here**; rows without coordinates are never drawn until the
weekly `place-unmapped.yml` pass gives them an exact location.

## National NPPES bulk-load pipeline (outside this repo)

A one-time national extract from the March 2026 NPPES dissemination file, run
by hand, state by state, on the founder's machine. Not in git, not deployed.
Stages: extract by entity type (dropping deactivated rows); geocode (Census
batch, ZIP-centroid fallback, ArcGIS retry; `geocode_precision` records the
tier); link affiliations by coordinates rounded to ~1m, address-precision only,
ambiguous buildings left unmatched (DC pilot linked ~9.7%, but the output never
reached production); upload by upsert. Credentials come from environment
variables only.

**All 50 states + DC were loaded by 2026-08-15** (spot-checked per state with
`count=planned`). An automated sweep that reported half the states empty was
rate-limiting, not a real gap; verify with spaced-out requests before trusting
a coverage hole. **Puerto Rico is loaded** (checked live 2026-11-19: 1,000+
geocoded rows in each of `clinics` and `provider_individuals` with
`state=eq.PR`; an earlier note here said it was not); `census_acs_zcta`
holds 132 Puerto Rico ZCTAs, but `cdc_places` holds none, so ZIP centres and adults come from `zip_centres` (054) and need is scored without PLACES there.

## The home address rule in the jobs (2026-12-28)

- **`address-rule.yml`** (`scripts/address-rule.py`): `dry_run` (default) counts; `apply`
  loads the evidence, switches the rule on and corrects every row; `undo` puts every
  original back except where a person said "home". Weekly on Thursday as a refresh, which
  does nothing until `apply` has run once. Refuses under 400,000 workplace addresses, or
  with under 4 GB of disk.
- **`hidden-address-check.yml`** (`scripts/live/hidden-address-check.mjs`): reads the live
  site as a visitor, looks hidden listings up in the federal registry, and searches every
  table and lookup for them. Exit 1 is a leak, 2 is a read that failed.
- The NPPES refresh needs no rule of its own: the trigger applies it as each row is saved.
- **Order after a change to the rule:** `address-rule.yml` apply, `listing-counts.yml`
  apply, then the check.
- Job logs and committed reports are public. Print counts, or a town, never a street.
