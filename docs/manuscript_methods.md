# ProviderPulse methods: details for the manuscript

Compiled 2026-12-01 from the code, configuration and committed reports in this
repository. Every answer cites the file and line it comes from. Line numbers
refer to the tree on branch `claude/happy-gauss-iyac10` at the commit that adds
this file, which carries main's files as of commit `3bce4f8`. Where nothing in
the repository defines an item, the answer says **Not defined** and names the
decision the authors need to make.

Notation: `file:L12` is line 12; `file:L12-20` a range.

---

## 1. Routing and travel times

### 1.1 Engine, version and road data

| Item | Value | Source |
|---|---|---|
| Routing engine | OSRM, Docker image `ghcr.io/project-osrm/osrm-backend:v5.27.1` | `scripts/access-dry-run.sh:L67` |
| Algorithm | Multi-Level Dijkstra (`osrm-extract`, `osrm-partition`, `osrm-customize`, `osrm-routed --algorithm mld`) | `scripts/access-dry-run.sh:L68-71` |
| Car profile | `/opt/car.lua`, the profile shipped inside the image; the repository does not modify it | `scripts/access-dry-run.sh:L68` |
| Walking profile | `/opt/foot.lua`, the profile shipped inside the image | `scripts/access-dry-run.sh:L78` |
| Travel-time query | OSRM `table` service, `annotations=duration`, seconds divided by 60 to give minutes, in blocks of 100 origins by 400 destinations | `scripts/access-dry-run.mjs:L33-50` |
| Road data | OpenStreetMap state extracts from Geofabrik (`https://download.geofabrik.de/north-america/us/<state>-latest.osm.pbf`), read first from a mirror in this repository's GitHub release `osm-extracts`, with Geofabrik as the fallback | `scripts/access-dry-run.sh:L53-58`; `.github/workflows/osm-mirror.yml:L1-9, L33-39` |
| Region built per run | The neighbouring state extracts are clipped to a box of the state plus about 60 miles (`osmium extract -b`, strategy `smart`) and merged | `scripts/access-dry-run.sh:L47-63`; `.github/workflows/access-dry-run.yml:L28-33` |
| A failed request | Any failed table request stops the run; no partial matrix is reported | `scripts/access-dry-run.mjs:L50, L144` |

**Extract date: Not defined.** The workflow downloads `<state>-latest.osm.pbf`
(`scripts/access-dry-run.sh:L58`) or the mirror copy, and no script records the
OpenStreetMap timestamp of the file it used. The mirror's assets carry GitHub
upload times (release `osm-extracts`), but no committed report states which
upload each state run read. *Decision needed:* either cite the run dates
(state reports show "Run 2026-11-23", e.g.
`supabase/reference/access-e2sfca/tennessee-dry-run.md:L3`) as an upper bound
on the extract date, or rerun with a step that prints `osmium fileinfo -e`
(the extract's `osmosis_replication_timestamp`) into each report.

### 1.2 Free-flow or traffic-adjusted

The drive times are **free-flow**, meaning no traffic data is used. The
repository passes no traffic or speed files to OSRM: extraction runs the stock
`car.lua` with no `--segment-speed-file` (`scripts/access-dry-run.sh:L68-71`).
Any speed assumptions are therefore the defaults inside OSRM v5.27.1's
`car.lua`, which the repository neither copies nor documents. *Decision
needed:* cite the OSRM v5.27.1 car profile directly (its default speed table by
highway class), or state "OSRM default car profile, free-flow" without listing
speeds.

Two further rules shape the times:

- **Travel inside a ZIP:** half the drive to the nearest other ZIP, bounded to
  2 to 10 minutes (`scripts/access-dry-run.mjs:L116-121`).
- **Routing sanity check:** for each ZIP, the median drive minutes per
  straight-line mile to its 12 nearest ZIPs. A ZIP is flagged when that median
  is over 2.5 times the regional median, or when fewer than half of those
  neighbours are reachable. A flagged ZIP's start point is moved to the best of
  the snapped road points on a 5 by 5 grid of ±0.01° and ±0.02° (about 2.5 km).
  The move is kept only if it lowers the median by 20% or more, and the ZIP's
  whole row and column are then routed again. A ZIP still implausible after this
  is stored but left out of the rank comparisons
  (`scripts/access-dry-run.mjs:L52-115`).
- **No road link:** a ZIP that reaches no supply ZIP by road is unknown, never
  zero (`scripts/lib/e2sfca.mjs:L90-91`). For storage it falls back to its own
  listings over its own adults (`scripts/access-dry-run.mjs:L204-210`).

### 1.3 Walking times for households without a vehicle

- **Walking network:** OSRM with the stock `foot.lua` profile, on the same
  clipped OpenStreetMap region (`scripts/access-dry-run.sh:L74-82`). Times come
  from the walking `table` service (`scripts/access-dry-run.mjs:L133-144`).
- **Walking inside a ZIP:** half the walk to the nearest other ZIP, bounded to
  5 to 20 minutes (`scripts/access-dry-run.mjs:L145-150`).
- **Catchment edge:** the same number of minutes as by car
  (`scripts/access-dry-run.mjs:L126-131`).
- **No-vehicle share:** ACS table **B25044** (Tenure by Vehicles Available).
  The numerator is every cell whose label ends "No vehicle available", owner
  and renter together. The denominator is the table total `B25044_001E`
  (occupied housing units) (`scripts/lib/acs.mjs:L177-179, L192, L208`). The
  share is stored as `census_acs_zcta.signals.no_vehicle {n, of}` and read as
  n / of (`scripts/access-dry-run.sh:L40`).
- **ACS release:** the 2024 ACS 5-year ZCTA release, per the project notes
  (`CLAUDE.md:L1248`). The import picks the newest release at run time
  (`scripts/import-census-acs.mjs:L176`).
- **How the share is applied:** a household share is applied to adults, since
  no ZCTA table gives vehicles per adult (`scripts/access-dry-run.mjs:L359`,
  report text).
- **ZIPs with no Census vehicle figure:** scored as if every household has a
  car, and counted in each report (`scripts/access-dry-run.mjs:L164-165`).
- **Sensitivity check, not stored:** the no-car group at 2.5 times the drive
  time (`scripts/access-dry-run.mjs:L132, L194, L362`).
- **Transit, a pilot that is not stored:** r5py on GTFS feeds in five metros
  (`scripts/access-transit.py`; `scripts/access-dry-run.sh:L86-93`, which
  refuses apply mode).

---

## 2. E2SFCA parameters

### 2.1 Method

This is the Enhanced Two-Step Floating Catchment Area method (Luo & Qi 2009),
with a Gaussian distance decay (Dai 2010) and a multi-mode extension (Mao &
Nekorchuk 2013) (`scripts/lib/e2sfca.mjs:L1-22, L96-108`).

- **Step 1**, per supply ZIP j: R_j = S_j / Σ_k Σ_m P_k · share_m(k) · G(t_m(k,j))
- **Step 2**, per population ZIP i: A_i = Σ_m share_m(i) · Σ_j R_j · G(t_m(i,j))

Here m runs over travel modes: car for households with a vehicle, walking for
households without one (`scripts/lib/e2sfca.mjs:L109-140`;
`scripts/access-dry-run.mjs:L193`). Supply and demand both sit at ZIP points
(`scripts/lib/e2sfca.mjs:L18-22`). The stored value is A_i × 1000, i.e.
clinicians per 1,000 adults (`scripts/access-dry-run.mjs:L210`).

### 2.2 Catchment size (minutes) by specialty

The catchment edge d0 is set per specialty; any specialty not listed uses 60
minutes (`scripts/lib/e2sfca.mjs:L24-51`).

| d0 (minutes) | Specialties |
|---|---|
| 30 | Primary care / family doctor; Pediatrics; Dental; Pharmacy; Urgent care & emergency; Mental health & counseling; Chiropractic; Physical & occupational therapy; Eye care; Home health & in-home care; Behavior therapy (ABA); Speech & language therapy; Care coordination & community health; Nutrition & dietitian; Acupuncture, massage & naturopathy |
| 60 | Kidney / nephrology (explicit), and every other scored specialty (default) |
| 90 | Cancer care / oncology; Genetics & genetic counseling; Infectious disease; Plastic & reconstructive surgery |

The code calls these "reviewable assumptions, not data"
(`scripts/lib/e2sfca.mjs:L24-27`).

### 2.3 Zone breaks and distance-decay weights

The method uses **no travel-time zones**. The decay is a continuous Gaussian,
G(d) = (exp(-0.5 (d/d0)²) - exp(-0.5)) / (1 - exp(-0.5)) for d ≤ d0, and 0
beyond (`scripts/lib/e2sfca.mjs:L15-16, L53-57`). G is 1 at d = 0 and 0 at the
catchment edge. A zoned E2SFCA (for example Luo & Qi's 0-10, 10-20, 20-30
minute weights) is not used anywhere.

### 2.4 How driving and walking combine

Each ZIP's adults are split into a car group (1 - s) and a no-car group (s),
where s is the B25044 no-vehicle share (`scripts/access-dry-run.mjs:L193`).

- **Step 1:** both groups compete for the same supply, each over its own travel
  times (`scripts/lib/e2sfca.mjs:L111-121`).
- **Step 2:** a ZIP's access is the share-weighted sum of each group's access:
  total = (1 - s) · A_car + s · A_walk (`scripts/lib/e2sfca.mjs:L122-138`).
- **Storage:** the stored `per_1k` is that total
  (`scripts/access-dry-run.mjs:L197, L209-210`).

### 2.5 Population in step 1

The population is **adults (18+)** at each ZIP: `max(pop_18plus)` from the view
`zip_geo` (`scripts/access-dry-run.sh:L27, L30`). That view unions two sources
(`supabase/migrations/054_zip_centres.sql:L26-30`):

1. **CDC PLACES**, `cdc_places.pop_18plus`: PLACES' own `TotalPop18plus` field
   from the ZCTA dataset `qnzd-25i4` (`scripts/import-cdc-places.mjs:L35, L236`).
   PLACES' documentation names the Census vintage behind that count; the
   repository does not. *Decision needed:* cite the vintage from CDC's PLACES
   release notes.
2. **ZCTAs PLACES lacks** (1,271, Puerto Rico among them), loaded into
   `zip_centres`. Adults there are the ACS age bands from 20 up plus 0.4 times
   the 15 to 19 band (`scripts/zip-centres.sh:L32-34`;
   `supabase/reference/zip-centres.md:L3-8`).

### 2.6 The 10-mile fallback: why 128,013 of 862,080 rows have no drive-time value

The figures come from the back-test report: "drive time covered 734,067 of
862,080 ZIP x specialty rows with an access figure"
(`supabase/reference/backtest-entry.md:L7`; text built at
`scripts/backtest-entry.mjs:L312, L320`). 862,080 - 734,067 = 128,013.

**How a row ends up on the 10-mile figure.** The scorer picks the access source
in this order (`v2/assets/market-model.js:L429-447`):

1. **No listing of the specialty in the 10-mile catchment.** The access factor
   is set to 100 with basis `specialty` (or `none_found` when there is no
   national rate) (`L429-433`). This test runs **before** the stored drive-time
   value is consulted, so such a row never uses E2SFCA, even when one is stored.
2. **Stored drive time.** Used only when a national rate exists **and**
   `access_e2sfca` holds that ZIP and specialty **and** the catchment has adults
   (`L434-443`).
3. **Otherwise, the 10-mile ratio** (`L444-447`).

**When `access_e2sfca` has no row:**

- The ZIP was not a focus ZIP of any state run. Focus is set by ZIP3 ranges and
  needs a `zip_geo` point inside the run's box (`scripts/access-dry-run.mjs:L25-28`;
  `scripts/access-dry-run.sh:L24-27`).
- The value was null: a ZIP with no road link and no adults, so the
  own-listings fallback is also null (`scripts/access-dry-run.mjs:L208-210`).

**The breakdown is not reported.** No committed report counts how many of the
128,013 rows fall under each reason. *Decision needed (or a rerun):* add a
count by `accessBasis` and reason to `outcomeStats` in
`scripts/backtest-entry.mjs` and rerun `backtest-entry.yml` (read only, about
40 minutes) to get the split.

**Also note the catchment definition.** The back-test's 10-mile catchment is
every ZIP centre within 10 straight-line miles. If that gives fewer than 11
ZIPs (the ZIP itself included), it takes the nearest 11 within 25 miles, capped
at 60 (`scripts/backtest-entry.mjs:L124-125`). The live score uses at least 10
neighbours out to 25 miles, at most 60 ZIPs or 1,000,000 adults (`CLAUDE.md`,
"The catchment"; `v2/netlify/functions/market-score.js`, `CATCHMENT_*`
constants).

---

## 3. Population-weighted origins

### 3.1 Method

Each ZCTA's origin is the mean of its 2020 Census block internal points,
weighted by block population (`scripts/zip-pop-centres.py:L1-5, L75-104`):

1. Blocks are assigned to ZCTAs with the Census 2020 ZCTA-to-block relationship
   file `tab20_zcta520_tabblock20_natl.txt` (`GEOID_ZCTA5_20`,
   `GEOID_TABBLOCK_20`) (`scripts/zip-pop-centres.py:L64-73`).
2. Block points and populations come from TIGER/Line 2020 `TABBLOCK20`, one file
   per state plus DC and Puerto Rico, fields `GEOID20`, `POP20`, `INTPTLAT20`,
   `INTPTLON20` (`scripts/zip-pop-centres.py:L49, L77-96`).
3. lat = Σ(pop · INTPTLAT) / Σ pop, and likewise for lon. A ZCTA whose blocks
   all have population 0 takes the unweighted mean of its block points
   (`scripts/zip-pop-centres.py:L98-102`).
4. The run refuses to load under 30,000 ZCTAs or 300 million people
   (`scripts/zip-pop-centres.py:L104`).
5. Result: 33,774 ZCTAs. Start points moved a median 0.92 miles from the
   previous centres (90th percentile 3.62, 99th 12.24, largest 276.9)
   (`supabase/reference/zip-pop-centres.md:L3-8`).
6. The drive-time runs start from these points when the table exists, else from
   `zip_geo` (`scripts/access-dry-run.sh:L22-32`).

### 3.2 ZCTA vintage

| Use | Vintage | Source |
|---|---|---|
| Population-weighted origins | 2020 ZCTAs (`zcta520`) and 2020 blocks | `scripts/zip-pop-centres.py:L65, L79` |
| Adults and fallback centres from PLACES | PLACES ZCTA dataset `qnzd-25i4`; the ZCTA vintage is set by CDC, not the repo | `scripts/import-cdc-places.mjs:L35` |
| Centres for ZCTAs PLACES lacks | Census Gazetteer 2025 ZCTA file | `scripts/zip-centres.sh:L10-11`; `supabase/reference/zip-centres.md:L3` |
| Figure (a) shapes | Census 2020 cartographic boundary file `cb_2020_us_zcta520_500k` | `scripts/figures/fig_access_map.sh` |

*Decision needed:* confirm with CDC which ZCTA vintage PLACES `qnzd-25i4` uses,
and state it beside "2020 ZCTAs".

### 3.3 The 1,000-adult cutoff

It is applied **only in the back-test**: `MIN_ADULTS = 1000`
(`scripts/backtest-entry.mjs:L47`). A ZIP is scored only if its own adults
(`zip_geo.pop_18plus`) are 1,000 or more (`scripts/backtest-entry.mjs:L123`).

**It does not apply** to the drive-time runs, which store every focus ZIP
(`scripts/access-dry-run.mjs:L204-210`). It does not apply to the live score
either, which instead lowers confidence under 5,000 catchment adults
(`v2/assets/market-model.js:L496`).

**Note for the paper.** The back-test reads ZIP points from `zip_geo` (PLACES
centroid or Gazetteer point), **not** from the population-weighted origins
(`scripts/backtest-entry.sh:L13`). Its 10-mile catchments therefore use
different points from the drive-time runs. *Decision needed:* either state
this, or switch `backtest-entry.sh:L13` to the population-weighted centres (as
`scripts/access-national.sh:L14` already does) and rerun.

---

## 4. Provider supply

### 4.1 Taxonomy-to-specialty mapping

The full table is exported to
[`docs/supplement/taxonomy_specialty_map.csv`](supplement/taxonomy_specialty_map.csv)
by `scripts/figures/export_taxonomy_specialty.mjs`. It has one row per NUCC code
and patient specialty: 883 codes and 1,117 rows. 90 codes are in no specialty
and carry an empty specialty field.

**Columns:**
- `taxonomy_code`
- `specialty`
- `scored_in_market_model` (the 40 scored specialties; 4 are not scored)
- `section`
- `grouping`
- `classification`
- `specialization`
- `show_on_map`
- `nucc_version` (NUCC 26.1)

**Provenance:** the table is read from the generated `v2/assets/taxonomy-map.js`.
That file is built by `scripts/build-taxonomy-map.mjs` from
`supabase/reference/nucc_taxonomy.csv`, `cms_taxonomy_crosswalk.csv` and the
reviewed `supabase/reference/taxonomy-overrides.csv` (`CLAUDE.md`, "NUCC codes",
phase 3). The 4 specialties not scored are listed in `v2/assets/specialties.js`
(`NOT_SCORED`).

**How the scoring code uses it:** the scoring code uses `codesFor(label)`, which
returns **visible** codes only. That excludes the one hidden code, `390200000X`,
Student.

### 4.2 Multi-site rule: where the other 0.4 goes, and which site is "main"

**The rule.** A clinician with one practice site counts 1. A clinician with
more than one counts **0.6** (`MAIN_SHARE`) at the main site
(`scripts/lib/dac.mjs:L30-40`). The number of sites is the larger of:
- the CMS Doctors and Clinicians file's distinct practice addresses
  (`adrs_id`, else address line 1 + ZIP) (`scripts/lib/dac.mjs:L24-25`);
- NPPES's primary plus secondary practice locations
  (`scripts/dac-load.sh:L11`; `scripts/dac-load.mjs:L47-49`).

The count is capped at 5 (`MAX_SITES`), but because any count above 1 gives 0.6,
the cap has no effect on the weight.

**The other 0.4 is not counted anywhere.** The code says the rest "is spread
over the extra sites, which market supply does not count"
(`scripts/lib/dac.mjs:L33-35`). Supply in the drive-time runs is the `clinics`
count plus `sum(w)` over `provider_individuals_weighted`, and
`clinic_secondary_locations` is not read (`scripts/access-dry-run.sh:L13-21,
L39`). So total supply shrinks by 0.4 per multi-site clinician. The national
rate is computed the same way (the site-weighted `rate_per_1k_weighted`), so
local and national stay like for like (`scripts/access-dry-run.sh:L18`).
*Decision for the paper:* describe this as a down-weighting of multi-site
clinicians (a capacity discount), not a redistribution.

**The "main site" is the address on the clinician's `provider_individuals`
row.** The weight joins by NPI to that row
(`supabase/migrations/052_clinician_weight.sql:L17-22`). That row holds the
NPPES practice location, except for 138,150 clinicians moved to a Medicare
address (4.3). Neither CMS nor NPPES is asked which site is busiest. The
rationale cited is Badinski et al. 2023 (`scripts/lib/dac.mjs:L30-33`).

### 4.3 How NPPES and CMS Doctors and Clinicians addresses are combined

**The base** is NPPES. The national load is from the March 2026 file, kept
current by the weekly refresh: the November 2026 full file was applied
2026-11-04 and the weekly files through 2026-11-15
(`supabase/reference/nppes-refresh/state.json`).

**The check.** Each clinician's NPPES state and ZIP are compared with every
practice address the CMS file lists for that NPI (`scripts/address-check.mjs:L84-90`):
- `confirmed_zip`: a CMS address in the same ZIP.
- `same_state_other_zip`: a CMS address in the same state only.
- `other_state_but_nppes_lists_it`: every CMS address is in other states, but
  one of those states holds an NPPES secondary site.
- `other_state_only`: every CMS address is in other states, with no NPPES
  secondary site in any of them.
- `not_in_medicare_file`: treated as unknown, never inactive.

**The rule applied.** Both "other state" classes are shown at the Medicare
address CMS lists most often for that NPI (one row per group billed through),
else the first (`scripts/address-check.mjs:L80-82, L99-101`). The NPPES address
and pin are kept in `nppes_*` columns and `address_source` is set to
`'medicare'` (`scripts/address-apply.sh:L47-54`). A clinician who no longer
qualifies is restored to the NPPES address (`scripts/address-apply.sh:L59-63`).
Result: 138,150 moved (`CLAUDE.md`, "Clinician address check").

**Extra offices.** Same-state other-ZIP offices go to `clinician_medicare_sites`
for display only (`scripts/address-check.mjs:L104`). Supply does not count them.

**What supply reads.** Drive-time supply reads `provider_individuals.zip`, i.e.
the Medicare ZIP for moved clinicians (`scripts/access-dry-run.sh:L39`). The
back-test's clinician counts come from the NPPES monthly file itself
(`scripts/backtest-entry.sh:L24-29`), so they use NPPES addresses throughout.
*Decision needed:* state the two address bases separately, or align them.

---

## 5. Need index

### 5.1 Components, sources, years and weights

Need for a specialty is the weighted mean of its components' percentiles
(`v2/assets/market-model.js:L387-414`). The components and relative weights are
in `PROFILES` (`v2/assets/market-model.js:L219-275`). Each entry is either a
PLACES measure `[measureid, weight, invert?]` or a Census proxy `[name, weight]`.

| Specialty | PLACES measures (weight; "inv" = low uptake means need) | Census age proxies (weight) |
|---|---|---|
| Primary care / family doctor | BPHIGH 1, DIABETES 1, HIGHCHOL .8, OBESITY .6, CHECKUP .6 inv, CSMOKING .3 | over65 .3 |
| Pediatrics | none | under18 1 |
| Women's health / OB-GYN | none | age19to44 1 |
| Mental health & counseling | DEPRESSION 1, MHLTH .9, BINGE .4, LONELINESS .3, EMOTIONSPT .3 | none |
| Dental | TEETHLOST 1, DENTAL .9 inv | none |
| Eye care | VISION 1, DIABETES .4 | over65 .5 |
| Chiropractic | ARTHRITIS .6, OBESITY .3, LPA .3 | none |
| Physical & occupational therapy | ARTHRITIS .8, MOBILITY .6, OBESITY .3 | over65 .4 |
| Orthopedics & sports injury | ARTHRITIS 1, OBESITY .5, MOBILITY .4 | none |
| Heart / cardiology | CHD 1, BPHIGH .8, HIGHCHOL .6, STROKE .4 | over65 .4 |
| Skin / dermatology | none | over65 .5 |
| Allergy & immunology | CASTHMA 1 | none |
| Lung, breathing & sleep | COPD 1, CASTHMA .7, CSMOKING .5, SLEEP .5 | none |
| Digestive / gastroenterology | OBESITY .5, COLON_SCREEN .6 inv | over65 .4 |
| Kidney / nephrology | KIDNEY 1, DIABETES .8, BPHIGH .6 | none |
| Diabetes & hormones | DIABETES 1, OBESITY .7 | none |
| Cancer care / oncology | CANCER 1, CSMOKING .3 | over65 .5 |
| Arthritis / rheumatology | ARTHRITIS 1 | none |
| Brain & nerves / neurology | STROKE 1, COGNITION .6 | over65 .4 |
| Ear, nose & throat | HEARING 1, CASTHMA .3 | none |
| Urology | KIDNEY .3, DIABETES .3 | over65 .8 |
| Foot & ankle / podiatry | DIABETES 1, OBESITY .5, ARTHRITIS .4 | over65 .3 |
| Pain management | ARTHRITIS 1, PHLTH .4, MOBILITY .4 | none |
| Plastic & reconstructive surgery | none | none |
| Speech & language therapy | STROKE .6, COGNITION .3 | under18 .6 |
| Nutrition & dietitian | OBESITY 1, DIABETES .8, HIGHCHOL .4 | none |
| Acupuncture, massage & naturopathy | ARTHRITIS .5, MHLTH .3 | none |
| Urgent care & emergency | CHECKUP .5 inv | none |
| Imaging & lab | CANCER .5, CHD .3 | over65 .5 |
| Pharmacy | DIABETES .5, BPHIGH .5 | none |
| Home health & in-home care | MOBILITY 1, SELFCARE .8, INDEPLIVE .6 | over65 .7 |
| Nursing & assisted living | INDEPLIVE .8, COGNITION .6 | over65 1 |
| Medical equipment & supplies | MOBILITY .6, DIABETES .4 | over65 .5 |
| Hearing & audiology | HEARING 1 | over65 .5 |
| Behavior therapy (ABA) | none | under18 1 |
| Care coordination & community health | ACCESS2 .6, FOODINSECU .5, LACKTRPT .4, DIABETES .4 | none |
| General surgery | OBESITY .4, CANCER .3 | over65 .5 |
| Infectious disease | none | none |
| Genetics & genetic counseling | none | none |
| Hospice & palliative care | CANCER .6, COGNITION .6, COPD .4, CHD .4 | over65 1 |

**Sources:**

- **PLACES measures:** CDC PLACES ZCTA data, Socrata dataset `qnzd-25i4`,
  crude prevalence (`scripts/import-cdc-places.mjs:L35, L88`). The newest year
  per ZIP and measure is used (`scripts/backtest-entry.sh:L14`).
  - **Data year: partly defined.** The importer's note records years 2022 and
    2023 in the live dataset on 2026-08-04 (`scripts/import-cdc-places.mjs:L76-77`).
    Each measure's year is stored in `market_benchmarks.data.data_year`
    (`scripts/build-market-benchmarks.mjs:L179-180`), but no committed report
    lists it. *Decision needed:* run a read-only export of `market_benchmarks`
    kind `measure` (key, `data_year`) and cite the year per measure.
  - `KIDNEY` is not in the import (`CLAUDE.md`, `cdc_places`), so it never
    contributes.
- **Census age proxies (live score only):** shares from `demographics_raw`
  (`v2/netlify/functions/market-score.js:L74-85`):
  - over65 = (65 to 74 + 75 and older) / total population;
  - under18 = (under 6 + 6 to 18) / total population;
  - age19to44 = (19 to 25 + 26 to 34 + 35 to 44) / total population.

  *Decision needed:* the Census vintage of `demographics_raw` is not recorded
  in the repo (the table was made in the Supabase dashboard).

### 5.2 Scaling and combination

1. **PLACES measures** are turned into a national percentile, 5 to 95, by
   piecewise-linear interpolation through the stored national anchors p05,
   p25, p50, p75 and p95 (`v2/assets/market-model.js:L301-315`). The anchors
   are unweighted quantiles across all ZCTAs (`scripts/build-market-benchmarks.mjs:L170-182`).
   An inverted measure uses 100 minus that percentile (`v2/assets/market-model.js:L394`).
   The catchment value of a measure is the adult-weighted mean over the
   catchment's ZIPs (`v2/netlify/functions/market-score.js:L700-709`; back-test
   `scripts/backtest-entry.mjs:L128-130`).
2. **Age proxies** are percentiles within the ZIP's state
   (`MarketModel.rankIn`, share below plus half of ties;
   `v2/assets/market-model.js:L317-323`; `v2/netlify/functions/market-score.js:L711-715`).
3. **Need** = Σ(percentile × weight) / Σ weight over the components with data,
   clamped to 0 to 100 (`v2/assets/market-model.js:L388-413`). A missing
   component is dropped, never filled.
4. **Access factor** = 100 - (per1k / national rate) × 50, clamped to 0 to 100,
   and 100 when no clinician is present (`v2/assets/market-model.js:L429-447`;
   `scripts/lib/e2sfca.mjs:L159-164`).

**"Patients need care here" is defined two ways, and they differ:**

- **Live product:** the mean of need and access, each weighted by its validated
  share (`NEED_SHARE`, `ACCESS_SHARE`: 1, 0.5 or 0). When both shares are 0, it
  is a plain mean (`v2/assets/market-model.js:L500-506`; shares at
  `L64-88, L190-217`).
- **Back-test** (every reported rho): the **unweighted** mean, (need + access) / 2
  (`scripts/backtest-entry.mjs:L149`). Need there has **no age proxies**,
  because no `demo` is passed (`scripts/backtest-entry.mjs:L136-137`;
  `supabase/reference/backtest-entry.md:L7`, "age mix left out here").

The shares themselves were read from the back-test, so the paper must describe
the back-test version as the validated quantity. *Decision needed:* state that
the validation tests the unweighted mean without age proxies, and either keep
the live weighting as a separate product rule or validate it too.

The headline opportunity score adds payer yield (`pay`), with base weights
need 0.333, access 0.333 and pay 0.334, each multiplied by its share and
renormalised (`v2/assets/market-model.js:L62, L211-217, L485-489`). It is not
part of "patients need care here".

---

## 6. HPSA comparison

| Item | Value | Source |
|---|---|---|
| Disciplines used | Primary care, dental, mental health, matched on the `discipline` text by regex (`/primary/`, `/dental/`, `/mental/`) | `scripts/backtest-entry.mjs:L104-109` |
| HPSA types (geographic, population, facility) | **All types are included**: no filter on `hpsa_type` or `hpsa_subtype` | `scripts/backtest-entry.sh:L16` (selects state, county, discipline, score only) |
| Source file and date | **Not defined.** `hpsa_designations` was created in the Supabase dashboard; no import script or source URL exists in the repo. The table has a `created_at` column. | `supabase/schema/public.sql` (table definition); `CLAUDE.md`, "Supabase schema" |
| County score | **Maximum** `hpsa_score` over all of the county's designations in that discipline; not population-weighted | `scripts/backtest-entry.mjs:L108` |
| County matching | By state name and a normalised county name (suffixes such as County, Parish, Borough, City and Census Area removed; "St." becomes Saint) | `scripts/backtest-entry.mjs:L32-34, L105, L112` |
| A matched county with no designation in the discipline | Scored 0 | `scripts/backtest-entry.mjs:L142` |
| An unmatched county | No HPSA value (left out of HPSA comparisons) | `scripts/backtest-entry.mjs:L142` |
| ZIP to county | The county holding most of the ZIP's homes (HUD crosswalk, largest `res_ratio`) | `scripts/backtest-entry.sh:L17` |

**Specialties with no HPSA type reuse the primary care HPSA.** This applies to
cardiology and every specialty except mental health, ABA and dental.
`SHORTAGE_DISCIPLINE` maps mental health and ABA to `mental` and dental to
`dental`; everything else defaults to `primary` (`v2/assets/market-model.js:L277-284`;
`scripts/backtest-entry.mjs:L141`). Of the 33 specialties in the outcome test,
31 are compared against primary-care HPSA scores. That is why the HPSA rho is
0.17 for most rows in Figure (b): the same county values are being correlated
with the same outcome (`supabase/reference/backtest-entry-stats.json`).

*Decisions needed:* (1) cite the HRSA file and download date, or re-import it
from a script that records both; (2) decide whether to restrict to geographic
HPSAs, or to report all types as now; (3) say in the paper that 31 of 33
specialty comparisons use the primary-care HPSA.

---

## 7. Statistics

Everything requested is confirmed in the code.

| Item | Implementation | Source |
|---|---|---|
| Spearman's rho | Pearson correlation of average ranks (ties take the mean rank) | `scripts/lib/e2sfca.mjs:L172-182` |
| 95% CI | Fisher z = atanh(r), SE = sqrt((1 + r²/2) / (n - 3)) (Bonett & Wright 2000), interval tanh(z ± 1.96 SE); r is clamped to ±0.999999; needs n ≥ 5 | `scripts/lib/stats.mjs:L53-59` |
| p-value | Two-sided, t = r sqrt((n-2)/(1-r²)) on n - 2 df, through the regularized incomplete beta function | `scripts/lib/stats.mjs:L19-51` |
| Paired bootstrap | 500 resamples, seed 1, Mulberry32 generator. Units (counties) are drawn with replacement, and the same draw is used for score and HPSA. Statistic: rho(score, y) - rho(HPSA, y). Interval: the 2.5th and 97.5th percentiles of the sorted differences (index rounded). Also reports the share of resamples above 0. Needs n ≥ 30. | `scripts/lib/stats.mjs:L13-17, L61-74`; called at `scripts/backtest-entry.mjs:L250` (preventable stays and ER only) |
| Same units for both measures | Only counties with both an outcome and an HPSA value | `scripts/backtest-entry.mjs:L243` |
| Partial Spearman | Ranks every variable, regresses the ranks of x and of y on the controls' ranks with an intercept (least squares, Gauss-Jordan), and correlates the residuals | `scripts/lib/stats.mjs:L76-99` |
| Controls | log(county adults); adult-weighted median household income (ACS `median_hh_income`); adult-weighted share 65+ (from the 18 five-year age bands, bands 14 to 18, i.e. 65 to 69 onward, both sexes, over all bands); needs ≥ 30 counties with controls | `scripts/backtest-entry.mjs:L225-238, L247-252, L289-291` |
| Holdout hash | 32-bit FNV-1a over the FIPS string's character codes: offset basis 0x811c9dc5, prime 0x01000193, `Math.imul` and `>>> 0` | `scripts/lib/stats.mjs:L101-106` |
| Split rule | Hash even → half A, odd → half B | `scripts/lib/stats.mjs:L105` |
| Holdout use | Preventable stays only. The weight class (rho ≥ 0.15 full, 0.05 to 0.15 half, under 0.05 none) and the caution flag (score rho < 0.10) are read on A and checked on B. | `scripts/backtest-entry.mjs:L254-263`; `scripts/lib/stats.mjs:L107` |
| Entry test (ZIPs) | Paired bootstrap of 200 resamples, seeds 2 and 3 (not 500 / 1) | `scripts/backtest-entry.mjs:L269-285` |
| Minimum n | rho with fewer than 30 counties is not reported | `scripts/backtest-entry.mjs:L205-206, L244` |

---

## 8. Medicare Advantage time standards

| Item | Value | Source |
|---|---|---|
| HSD reference file | CMS **2026 HSD Reference File, updated 12-17-2025** (`2026-hsd-reference-file-updated-12-17-2025.xlsx`), found on CMS's Medicare Advantage applications page | `supabase/reference/network-adequacy/discovery.md:L14, L24` |
| Sheets parsed | "Provider Time & Distance" and "Facility Time & Distance" into `time-distance.csv` (ssacd, state, county, designation, code, specialty, max_minutes, max_miles; facility codes prefixed F) | `scripts/network-adequacy-discover.py:L60-80` |
| ZIP to county | The county holding most of the ZIP's homes (HUD `zip_county_crosswalk`, largest `res_ratio`); the county name comes from `medicare_county_enrollment` by FIPS | `scripts/access-dry-run.sh:L41` |
| County to HSD row | By state and a normalised county name (accents removed, "(formerly ...)" removed, suffixes removed, "St." becomes Saint), because the HSD file keys counties by SSA code with no FIPS | `scripts/access-dry-run.mjs:L245-255` |
| Connecticut | 2022 planning regions mapped to the old county holding most of each region's people (reviewed list) | `supabase/reference/network-adequacy/county-aliases.csv`; `scripts/access-dry-run.mjs:L252-255` |
| County type | The HSD file's own designation for that county: Large Metro, Metro, Micro, Rural or CEAC | `scripts/access-dry-run.mjs:L251, L389-391` |
| Specialty pairs | Reviewed map of scored specialty to CMS specialty code (26 specialties; mental health split three ways) | `supabase/reference/network-adequacy/specialty-map.csv`; `scripts/access-dry-run.mjs:L256-258` |
| Drive measured | From the ZIP's population-weighted origin to the nearest practice location: the middle of each ZIP's pinned listings in that specialty, with the 8 nearest by straight line routed; ZIP centre to ZIP centre only when no pinned listing exists | `scripts/access-dry-run.mjs:L260-307, L317-320` |
| Test | Over the limit when the nearest drive is above `max_minutes`, or when no listing is reachable; the CMS limit is read against every listing, not one plan's network | `scripts/access-dry-run.mjs:L321-326, L387` |
| Not scored | Reported only | `scripts/access-dry-run.mjs:L244` |

Distance limits (`max_miles`) are parsed but **not tested**; only minutes are
compared (`scripts/access-dry-run.mjs:L251, L324`). *Decision needed:* say so,
or add the distance test.

---

## 9. Reproducibility

### 9.1 Tables 1 to 3

**Not defined.** No file in the repository names a Table 1, 2 or 3. *Decision
needed:* say which result each table holds. These are the pipelines behind the
candidate results; every job is in `.github/workflows/` and needs the
`SUPABASE_DB_URL` secret unless marked otherwise.

| Result | Workflow | Scripts | Report |
|---|---|---|---|
| Drive-time E2SFCA access, per state | `access-dry-run.yml` (run once per state; `mode: apply` stores `access_e2sfca`) | `scripts/access-dry-run.sh`, `scripts/access-dry-run.mjs`, `scripts/lib/e2sfca.mjs` | `supabase/reference/access-e2sfca/<state>-dry-run.md` |
| OSM extracts | `osm-mirror.yml` (no database) | inline | release `osm-extracts` |
| Population-weighted origins | `zip-pop-centres.yml` | `scripts/zip-pop-centres.sh`, `scripts/zip-pop-centres.py` | `supabase/reference/zip-pop-centres.md` |
| National drive time vs 10-mile count | `access-national.yml` | `scripts/access-national.sh`, `scripts/access-national.mjs` | `supabase/reference/access-national.md` |
| Back-test: score vs HPSA, intervals, controls, holdout | `backtest-entry.yml` | `scripts/backtest-entry.sh`, `scripts/backtest-entry.mjs`, `scripts/backtest-nppes.mjs`, `scripts/lib/stats.mjs` | `supabase/reference/backtest-entry.md`, `backtest-entry-stats.json` |
| Preventable stays input | `chr-preventable-stays.yml` | `scripts/import-chr.sh`, `scripts/import-chr.mjs` | `supabase/reference/chr-preventable-stays.md` |
| Outcome data years | `outcome-years.yml` | `scripts/outcome-years.sh` | `supabase/reference/outcome-years.md` |
| Site weights | `dac-load.yml` | `scripts/dac-load.sh`, `scripts/dac-load.mjs`, `scripts/lib/dac.mjs` | `supabase/reference/clinician-status-dry-run.md` |
| Medicare address check | `address-check.yml` | `scripts/address-check.mjs`, `scripts/address-apply.sh`, `scripts/address-geocode.mjs` | `supabase/reference/address-check.md` |
| MA time standards | `network-adequacy-discover.yml` (no database), then `access-dry-run.yml` | `scripts/network-adequacy-discover.py`; burden section of `scripts/access-dry-run.mjs` | `supabase/reference/network-adequacy/`, burden section of each state report |
| National benchmarks (rates, PLACES anchors) | `market-benchmarks.yml` | `scripts/build-market-benchmarks.mjs` | logged only |
| Summary tables | none (local) | `scripts/validation-summary.mjs` (reads committed reports) | `docs/validation_results.md` |
| Figure (b) | none (local, no database) | `scripts/figures/fig_backtest_dotplot.py` (needs matplotlib) | `docs/figures/fig_b_*` |
| Figure (a) | `fig-access-map.yml` | `scripts/figures/fig_access_map.sh`, `scripts/figures/fig_access_map.py` | `docs/figures/fig_a_*` |
| Supplement table | none (local) | `scripts/figures/export_taxonomy_specialty.mjs` | `docs/supplement/taxonomy_specialty_map.csv` |

**Gaps that block an exact rerun (decisions needed):**

1. **Per-state run inputs** for `access-dry-run.yml` (focus ZIP3 ranges, box,
   Geofabrik list) are not committed. Only Tennessee's defaults are in the
   workflow (`.github/workflows/access-dry-run.yml:L19-40`). The others exist
   only in GitHub Actions run metadata. Commit a table of the 52 runs' inputs.
2. **Upstream data is fetched as "latest" at run time:** OSM extracts, the NPPES
   monthly file (`scripts/backtest-entry.sh:L25`), the CMS Doctors and
   Clinicians file and PLACES. A rerun months later gives different numbers.
   For Zenodo, deposit the inputs actually used or their checksums, or pin URLs
   and record checksums in the reports.
3. **The database is the main input.** The analysis reads tables in Supabase
   (`access_e2sfca`, `zip_geo`, `market_benchmarks`, `hpsa_designations`,
   `demographics_raw`, `cms_county_utilization`, ...). Several were created by
   hand with no import script: `hpsa_designations`, `demographics_raw`,
   `cms_county_utilization` and `cms_procedures_full` (`CLAUDE.md`, "Supabase
   schema"). A deposit needs read-only CSV exports of the tables each table or
   figure reads, with export dates.

### 9.2 What must be removed or checked before a public Zenodo deposit

**No secret keys are in git.** Database URLs, service-role keys, the Anthropic
key and admin passwords live only in Netlify and GitHub secrets (`CLAUDE.md`,
"Credentials" and top section). Items to handle:

| Item | Where | Why | Action |
|---|---|---|---|
| Supabase publishable key and project URL | `v2/assets/directory.js:L15`; `.github/workflows/apply-migration.yml:L58, L66, L76`; `public-query-check.yml:L37`; `procedure-tables-check.yml:L39`; 9 scripts in `scripts/live/` | Public by design (read-only role), but it lets anyone query the live database | Replace with a placeholder in the deposit |
| MapTiler key | `v2/assets/directory.js:L280` | Public, domain-restricted in MapTiler | Replace with a placeholder |
| ArcGIS-derived coordinates | Rows listed in `supabase/reference/arcgis-applied.csv` (no coordinates in git) | Loaded without an Esri storage licence, by the user's choice (`CLAUDE.md`, "ArcGIS points apply") | Do not deposit database exports holding those coordinates; drive-time origins are ZIP points, but `listing_counts_zip` pins (MA burden) include them |
| NPI-level reference files | e.g. `supabase/reference/nominatim-run/results.csv` (OpenStreetMap points, ODbL), `nad-applied.csv`, `arcgis-reverted.csv`, `tam/top50-*.csv` | Public NPPES and CMS identifiers, but outside the paper's scope, and carry licence terms (ODbL needs attribution and share-alike) | Leave out of the deposit, or include them with licence notes |
| Named people | None committed by policy (`CLAUDE.md`, "Doctor address lookup": named people are never committed) | Check | Run a final name and email search over the deposit |
| Product code unrelated to the methods | `v2/` pages, functions, AI assistant | Not needed to reproduce results; references a commercial API account | Deposit only `scripts/`, `.github/workflows/` used above, `supabase/migrations/`, `supabase/reference/` reports, `docs/` |
| Patient-data paths | `patient_profiles`, documents | No patient data is in git | Nothing to remove; do not export these tables |

---

## 10. Figures

| Figure | Files | Built from | Notes |
|---|---|---|---|
| (a) Drive-time access for primary care by ZCTA | `docs/figures/fig_a_primary_care_access_map.png`, `.svg`, and the data summary `fig_a_primary_care_access_map.md` | `access_e2sfca` (specialty "Primary care / family doctor", one read-only SELECT) over Census `cb_2020_us_zcta520_500k`; `scripts/figures/fig_access_map.py`, run by `.github/workflows/fig-access-map.yml` | Contiguous US in Albers equal area. Values are access over the site-weighted national rate, in fixed bins. ZCTA outlines are simplified to 250 m; in the SVG the ZCTA fills are a 300 dpi raster (legend and text stay vector), because the full-resolution vector file was 137 MB. Grey = no stored value. Alaska, Hawaii and Puerto Rico are counted in the summary but not drawn; *decision needed* on insets |
| (b) Score rho vs HPSA rho with 95% CIs, preventable stays, 33 specialties | `docs/figures/fig_b_score_vs_hpsa_rho.png`, `.svg` | `supabase/reference/backtest-entry-stats.json` (`outcomes[].pqi`: n, rs, ciS, rh, ciH), report run 2026-11-24 | Sorted by score rho minus HPSA rho. The intervals are the analytic Bonett-Wright ones; the bootstrap interval of the difference is in the JSON (`diff`) and `backtest-entry.md` section 4a |

---

## Decisions needed, in one list

1. OSM extract dates: cite run dates or rerun with `osmium fileinfo` (1.1).
2. Speed assumptions: cite the OSRM v5.27.1 default car profile (1.2).
3. The census vintage behind PLACES `TotalPop18plus`, and PLACES' ZCTA vintage (2.5, 3.2).
4. The breakdown of the 128,013 rows without drive time, and whether "no
   listing within 10 miles" should still override a stored drive-time value
   (2.6; `v2/assets/market-model.js:L429-434`).
5. The back-test catchment points: `zip_geo` vs population-weighted centres (3.3).
6. Describe the 0.6 rule as a down-weighting; the other 0.4 is not counted (4.2).
7. Address bases: NPPES (back-test) vs NPPES plus Medicare moves (drive time) (4.3).
8. The PLACES data year per measure, and the vintage of `demographics_raw` (5.1).
9. Which "patients need care here" to report: the back-test's unweighted mean
   without age proxies, or the live weighted one (5.2).
10. The HPSA source file and date, the type filter, and the reuse of primary
    care HPSA for 31 of 33 specialties (6).
11. The MA distance limits, which are not tested (8).
12. The mapping of Tables 1 to 3, per-state run inputs, and data snapshots (9.1).
13. Placeholders for public keys, and leaving ArcGIS-derived coordinates out (9.2).
14. Insets for Alaska, Hawaii and Puerto Rico in Figure (a) (10).
