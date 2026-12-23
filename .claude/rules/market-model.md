---
paths:
  - "v2/assets/market-model.js"
  - "v2/netlify/functions/market-score.js"
  - "v2/assets/dashboard-v3.js"
  - "scripts/*{market,catchment,scenario,backtest,zip-scores,e2sfca,access-}*"
  - "scripts/lib/{e2sfca,stats,zip-scores}.mjs"
---

## Market opportunity model (`assets/market-model.js`)

Runs inside `market-score.js` over a catchment of the ZIP plus every ZCTA
within 10 miles by centroid (see below). For each of the 40 scored specialties
(`SPECIALTIES.SCORED`), with listings assigned by NUCC code:

| Factor | Weight | Input |
|---|---|---|
| need | .333 | PLACES measures per specialty (`PROFILES`) as national percentiles, plus age-mix percentiles within the state. (A learned replacement exists but is **parked**: no usable models, see below.) |
| access | .333 x the specialty's `ACCESS_SHARE` (1, 0.5 or 0), weights renormalised | `100 - per1k / nationalRate * 50`; **zero clinicians = 100**. Where `access_e2sfca` (049) holds the scored ZIP and specialty (the 17 Census South areas since 2026-11-18, the user's choice: TN, AR, MS, AL first, then LA, OK, TX, KY, GA, FL, SC, NC, VA, WV, MD, DE, DC), `per1k` is the drive-time E2SFCA figure (`evidence.access.basis: 'e2sfca'`, `catchment_minutes`, `crude_per_1k` beside it); a what-if adds its listings at the crude rate on top. No row, or a failed read, keeps the 10-mile ratio (`basis: 'specialty'`) |
| pay | .334 | **payer yield** (since 2026-11-20, the user's go-ahead: it beat the insured rate against clinician entry in all 40 specialties) (70%) and income (30%) percentiles within the state. `MarketModel.payerYield`: Census coverage counts weighted commercial 1.43, Medicare 1.0, Medicaid 0.72, uninsured 0, averaged over coverage counts (types overlap) times the insured share; market-score ranks it among the state's ZIPs (`census_acs_zcta` ins_* and `signals` employer/direct/tricare, 30+ ZIPs) and passes `yieldPct` and `payerMix`; `evidence.pay.basis` is `payer_yield` or `insured` (the old insured rate, when coverage counts are missing). Income is ACS median household income (50%), share of households at $100k+ (25%) and low poverty (25%) when `census_acs_zcta` has this ZIP and at least 30 in its state; else the `demographics_raw` share at $75k+. `evidence.pay.income_basis` says which (`acs` or `census75`) |
| shortage | retired | **Not scored since 2026-11-19** (the user's choice: HPSA is a population-to-provider ratio, the method drive-time access replaces, so scoring with it was circular). Its 0.10 was shared out in proportion. The HPSA score for the matching discipline (behavioral → mental, dental → dental, else primary) is reported as `evidence.hpsa_reference` and shown as "for comparison, not scored"; the back-test compares against it |
| competition | not scored | **Shown as a fact since 2026-11-19** (the user's choice after the back-test: distance from the nearest competitor ran -0.18 to -0.74 against where clinicians set up in 2021 to 2025). Still computed (≤1 mi → 30, ≥10 mi → 90, none → 95) and returned in `factors.competition` / `evidence.competition`; never weighted, never a reason. Insights shows it as "Competitors, not scored" |

**Learned access weight (2026-11-20, the user's go-ahead):** `ACCESS_SHARE` in `market-model.js` scales the access weight per specialty by how well access alone tracked county preventable hospital stays in the back-test (rho 0.15+ full, 0.05 to 0.15 half, under 0.05 none; no outcome test keeps full); `weightsFor(label)` renormalises, each specialty returns its own `weights`, reasons and `scores.patient_need` use them, and Insights prints "shown, not counted" for a zero weight. Access still drives the archetype. `UNVALIDATED` specialties (combined score under 0.10 against preventable stays: allergy, oncology, ENT, urgent care, imaging; rheumatology and hospice left the list 2026-11-24) get a caveat and -0.15 confidence. **Learned need and pay weights (2026-11-23, step 9, the user's go-ahead):** `NEED_SHARE` (need alone against preventable stays) and `PAY_SHARE` (payer yield against clinician entry) follow the same thresholds; `weightsFor` multiplies all three and renormalises (if all were zero it falls back to the plain weights; none is), returns `need_share` / `pay_share`, and `scores.patient_need` weights need by `need_share` (a plain mean when neither need nor access is validated). Need none: oncology, urgent care, imaging, hearing; half: allergy, ENT. Pay none: rheumatology, home health; half: 23 others. Rerun 2026-11-24 after the all-state drive-time rerun: every rho moved by 0.01 at most and no specialty crossed a threshold, so all four tables stand. Since 2026-11-24 the back-test's outcome test reads today's access from `access_e2sfca` (against `rate_per_1k_weighted`) where a row exists, else its own 10-mile count (734,067 of 862,080 rows); the 2020 entry test keeps the 10-mile count. That run moved eye care and hearing from full to half access weight and care coordination from none to half, and took rheumatology and hospice off `UNVALIDATED`; need and pay shares were unchanged.

**Back-test evidence in Insights (2026-11-25, the user's go-ahead):** `EVIDENCE` in `market-model.js` holds, per specialty, the counties, the score's and HPSA's rank correlation with preventable stays and the paired-bootstrap verdict (ahead, tied, behind), copied from `backtest-entry.md` section 4a; `evidenceText(label)` words it, and `answer-words.js` puts it under "How sure are we?" for every specialty, and an `UNVALIDATED` specialty's caveat is the same text (no row: "No hospital-outcome back-test exists for this specialty yet"). Update the table when the back-test is rerun; `test-market-model.mjs` checks the 16 / 7 / 10 split and that every `UNVALIDATED` specialty is behind.

**Two scores (2026-11-19, the user's choice):** each specialty also carries `scores.patient_need` (mean of need and access; the back-test found it tracks county ER use better than HPSA in most specialties) and `scores.viability` (ability to pay, the only part that ran positive against clinician entry). Insights prints both under the headline; market-score's scenario and the assistant's insights pass them through.

**Which state a ZIP is in (2026-12-23):** `ZipState` (`assets/zip-state.js`) is the only thing that decides, for the scorer, the ZIP scoring job, the benchmarks, the dry run, the Census import, the back-test and the assistant's queries. In order: the state of the county holding the largest share of the ZIP's homes (HUD file; a tie goes to the lower county code); for a ZIP not in that file, the state every ZIP with the same first three digits is in; then the state our own tables give, if they name only one; else unknown, and the ZIP is not scored. The table ships with the site, so no request reads the crosswalk to find a state and no failed read can become a guess. `scripts/build-zip-states.mjs` rebuilds it (`--compare` runs in the quarterly crosswalk import and warns when HUD's file has moved a ZIP; `--check` runs in CI). Never filter a state's ZIPs by a stored `state` column: read `ZipState.ranges(state)` and keep the rows `stateOf` puts there, one per ZIP (`stateRows`, `onePerZip`). Fort Campbell (42223) is TN by this rule though its listings are in KY. `patient.js`'s name search still reads `census_acs_zcta.state`.

**The catchment (2026-10-22, the user's choice)** is every ZCTA whose centre is within `CATCHMENT_CORE_MILES` (10); fewer than `CATCHMENT_MIN_NEIGHBORS` (10) that close takes the 10 nearest out to `CATCHMENT_MAX_MILES` (25); a dense core stops at `CATCHMENT_MAX_ZIPS` (60) or once the nearest ZIPs hold `CATCHMENT_MAX_ADULTS` (1,000,000), always keeping the 10 nearest. Until then it was the 10 nearest only, which in a city reach a few miles: Haltom City's reached 4.8 miles and left out 76104's 62 GI listings, so a report read 9 clinicians as thin supply (now 36 ZIPs within 9.9 miles, 122 clinicians, GI 60 balanced to 45 saturated). Listings load in groups of 4 ZIPs, 8 in flight, keyset on `npi` with `strict` paging (`getStrict`: one retry; a group that still fails, usually 57014 on dense Manhattan ZIPs, reloads one ZIP at a time); a load that still fails sets `catchment.listings_failed` and `listings_error` (status and code only) and the model refuses (`available:false`), because an undercount inflates every score. Cap 60,000 rows per table, reported as `truncated`. Live (`scripts/live/market-score-check.mjs`, a step of `procedures-panel-check.yml`): 76117 2.2s, 76104 2.5s, 38017 1.8s, 59601 0.8s, 10001 13.0s (36 ZIPs within 2.9 miles, individuals capped). Describe it with `furthest_miles` (Insights' `catchWords`, the assistant's `catchmentText`), never "within 25 miles". Covered by `scripts/test-catchment.mjs`.

**Labels people read (2026-12-23, the user's choice):** `labelFor(archetype, specialty)` in
`market-model.js`. Always show it instead of `archetype_name`, which stays as stored in
`zip_market_scores` and as the population dry run compares it. An opening with no `EVIDENCE`
row reads "Possible opening, not tested"; one whose back-test is -1 reads "Not a clear opening".
The whole-area `score` and `label` are still returned but shown nowhere on the dashboard, in
Ask AI or in reports.

**Openings shown to physicians (2026-12-22, the user's choice):** `openings()`
in `market-model.js` picks what `/providers` may call a strongest opening and
what the dashboard's "Biggest opening" line names (`openingFinding`), what the
Answer screen opens on with nothing chosen (`pickHeadline`, null when none
qualify) and the `openings` list Ask AI and reports get (`openingsFor`). It
keeps `prime` and `safety_net` (the only labels that need high need and thin
supply) and drops every specialty whose `EVIDENCE` verdict is -1 (seven,
including all of `UNVALIDATED`). No `EVIDENCE` row means untested: kept, with
`tested: false`. Display only; it changes no score or label.

Rules that must hold:

- **Unknown is never average.** A missing factor is dropped and weights
  renormalized; it is never filled with 50.
- **Fallbacks are disclosed and cost confidence.** Confidence is the
  data-backed weight share minus penalties (need from the age mix alone
  −0.15, truncated counts −0.1, under 5,000 adults −0.15, an `UNVALIDATED`
  specialty −0.15); high ≥ 0.8, medium ≥ 0.55. A specialty with no national
  rate has no access factor (never a group stand-in: the group fallbacks were
  removed 2026-11-25).
- **Archetypes** (`classify`): insufficient if low confidence and < 3 factors;
  unserved if 0 clinicians; access ≥ 60 and need ≥ 60 → safety-net if pay < 50,
  else prime; access ≥ 60 and need < 55 → latent; access < 40 → crowded
  premium if pay ≥ 60, else saturated; otherwise balanced.
- **Reasons** are the top 3 factors by distance from 50 × weight, in words.
- **Need names its comparison (2026-12-23).** PLACES measures rank among US ZIPs, age shares among the state's (`needVs`, `needScope`), so a reason says US, state or both. The factor is a weighted average of rankings: never write it as "higher than N% of the US" when there is more than one part.
- **An inverted need measure** (`COLON_SCREEN`, `CHECKUP`, `DENTAL`: low uptake is need) is labelled by what is missing, so its `parts[].value` is `100 - uptake` with `uptake` beside it. Until 2026-10-22 the raw uptake went out under the "missed" label (a report: "58.8% missed colon screening" when 58.8% were screened).

**Places patients go (2026-10-25).** `MarketModel.facilities` counts the
catchment's organizations per facility type (`FACILITY_TYPES`: every door but
Doctors & clinics, plus Low-cost clinics; `facilityCodes(TaxonomyMap)` gives
each type's organization codes only, so a pharmacist is never a pharmacy),
per 10,000 adults, against `market_benchmarks` kind `care_type` (migration
042; the builder writes one row per type). Verdict by the ratio to the US
rate: none (0 sites), thin (< 0.5), below (< 0.8), typical (to 1.5), above.
No US rate means no verdict, a truncated load is a floor with no verdict.
It is a supply reading with no need or payer factor. market-score returns it
as `model.facilities`; Insights shows "Places patients go"; the assistant's
`get_market_insights` returns `places_patients_go`. First live run (2026-10-25,
`market-score-check.mjs`): 76117 low-cost clinics thin (0.32 vs 1.57 per 10k),
labs above; 59601 urgent care none; 10001 truncated, so every verdict null;
timings unchanged (2 to 3s, 10001 13.9s).

HPSA county matching: `countyKey()` strips suffixes (County, Parish, Borough,
City, Census Area, Municipality) and normalizes "St." on both sides. It reports
`basis: 'county'` or `'state'`; it has not been verified against every suffix
variant in live data.

Benchmarks come from `market_benchmarks`, built by
`scripts/build-market-benchmarks.mjs` (quarterly workflow, or run by hand).
Measure anchors are unweighted national ZCTA percentiles; specialty rates are
listings per 1,000 US adults, counted by paging both provider tables on `npi`
in 20 NPI-prefix slices, tallying per `taxonomy_code` and summing each
specialty's codes (by name until 2026-10-11). First full run
2026-09-29: 29 measures and 33 specialties written. That run's log reported
1.8M rows read out of roughly 9M, because parallel workers raced on the
running total; the per-taxonomy tallies were unaffected, and the total is now
computed correctly with a 5M sanity floor.

**Learned need: tried, parked 2026-10-06, removed 2026-11-25** (the user's
go-ahead; `assets/demand-model.js`, `scripts/train-demand-model.mjs`, its
workflow and test are in git history). It was a per-specialty ridge
regression of Medicare fee-for-service patients per 1,000 enrollees on Census
and PLACES inputs, pooled over 25-mile county areas with supply and urbanity
as controls and whole states held out. The second dry run found **0 of 33
usable**: supply and urbanity alone explained 0.38 to 0.78 of the variance and
population inputs added -0.014 to +0.033, because Medicare FFS use follows
supply (the Dartmouth Atlas finding) and claims are counted where the doctor
practises. Lessons that stand if this is ever revisited: claims cannot label
need; a new attempt needs a different label (use by patient residence), never
looser gates (a lower `MIN_GAIN` or no direction check reintroduces
geography-as-need). Migration 025 and any `demand_model` rows in
`market_benchmarks` are unused; market-score no longer reads them or the
catchment's Census rows it fetched for the model.

Tests: `scripts/test-market-model.mjs`.
