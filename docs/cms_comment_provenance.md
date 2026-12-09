# Data provenance for the CMS comment (due 2026-12-11)

Prepared 2026-12-09. Every figure comes from the repository's main branch at commit `5a06912` or from GitHub Actions job logs. Three things could not be determined and are marked where they come up: the OSRM speed defaults, the Census vintage behind CDC's adult counts, and the year of measurement inside the County Health Rankings release.

## Fix before submitting

- **The method description is wrong.** The code never ran stepped zones. See question 11.
- **The provider data is still moving.** The Nov 23 to 29 weekly NPPES file is only partly loaded, and the next scheduled run will change counts again. See line 1.
- **Cite "52 state-level reports"** for the within-state comparison. See question 14.
- **The repository is now private.** A CMS analyst can only reproduce the numbers if the code and data are deposited somewhere public.

## Part 1: data provenance

### Paste-ready list

1. NPPES: `NPPES_Data_Dissemination_November_2026_V2.zip` (monthly full replacement) plus weekly updates 11/02 to 11/08, 11/09 to 11/15 and 11/16 to 11/22 (11/23 to 11/29 partly applied), as of 2026-11-22.
2. CMS Doctors and Clinicians: National Downloadable File (`mj5m-pzi6`), release of 2026-10-30.
3. Medicare Physician & Other Practitioners: by provider, data year 2024 (`MUP_PHY_R26_P05_V10_D24_Prov.csv`), loaded 2026-11-12; by provider and service, data year 2024 (not used in the access or validation analysis).
4. CDC PLACES: ZCTA-level dataset `qnzd-25i4`, measure data years 2023 (most) and 2022 (five measures), loaded 2026-09-20; CDC release label not recorded.
5. Census ACS: 2024 5-year (2020 to 2024) by ZCTA, loaded 2026-11-24. SAHIE: 2024 county estimates, under 65, loaded 2026-10-06.
6. Population-weighted ZIP centres: TIGER/Line 2020 `TABBLOCK20` with the 2020 ZCTA-to-block relationship file `tab20_zcta520_tabblock20_natl.txt`, built 2026-11-23.
7. OpenStreetMap: Geofabrik state extracts dated 2026-11-18T21:21:02Z, routed with OSRM v5.27.1 (MLD), stock `car.lua` and `foot.lua` profiles, graphs built 2026-11-23/24.
8. NUCC taxonomy: version 26.1 (`nucc_taxonomy_261.csv`).
9. County Health Rankings: 2025 release (`analytic_data2025_v3.csv`), measure v005 (Preventable Hospital Stays), loaded 2026-11-20; underlying measurement year not recorded.
10. CMS network adequacy: 2026 HSD Reference File (updated 2025-12-17), contract year 2026.

### Detail behind each line

1. **NPPES:** monthly file `NPPES_Data_Dissemination_November_2026_V2.zip`, applied 2026-11-03/04.
   - Weekly files applied since: 11/02 to 11/08 (applied 11-11), 11/09 to 11/15 (applied 11-18), and 11/16 to 11/22 (applied 11-25, re-applied 12-03).
   - The 11/23 to 11/29 file is **partly applied**. The 12-03 run stopped on a database timeout after 8,000 of 15,194 planned operations, and the state file still records 2026-11-22.
   - Effective as-of date: **complete through 2026-11-22**, with some later changes in as well.
   - As of 2026-12-08 no run had re-applied that week. The next Wednesday run (09:23 UTC) will re-apply it plus newer files, so freeze or record the numbers you cite before then.
   - Sources: `supabase/reference/nppes-refresh/state.json`, `history.csv`, run log 47099241890.
2. **CMS Doctors and Clinicians:** National Downloadable File (Provider Data Catalog `mj5m-pzi6`), release **2026-10-30**.
   - Used for site weights (loaded 2026-11-19), the address check (2026-12-04) and market concentration (2026-12-06).
3. **Medicare Physician & Other Practitioners:**
   - **By Provider**, data year 2024 (`MUP_PHY_R26_P05_V10_D24_Prov.csv`), loaded 2026-11-12 into `npi_activity`.
   - **By Provider and Service**, data year 2024, in `cms_procedures_full`. That table was loaded by hand with no load log. The 2024 year is established by a 20-clinician match against CMS's file.
   - Neither feeds the drive-time access or the back-test.
4. **CDC PLACES:** ZCTA-level dataset `data.cdc.gov` `qnzd-25i4`, loaded 2026-09-20.
   - Measure data years: 2023 for most measures; 2022 for colorectal screening, dental visit, mammography, short sleep and all teeth lost.
   - The load log does not record CDC's release label.
5. **Census ACS:** 2024 5-year (2020 to 2024) by ZCTA, last loaded 2026-11-24. Every load used the same release.
   - **SAHIE:** 2024 county estimates, under 65, loaded 2026-10-06 (2025 was not yet available).
6. **Population-weighted ZIP centres:** TIGER/Line 2020 `TABBLOCK20` (POP20 and internal points), joined with Census's 2020 ZCTA-to-block file `tab20_zcta520_tabblock20_natl.txt`. Built 2026-11-23, 33,774 ZCTAs.
7. **OpenStreetMap and OSRM:** Geofabrik state extracts, all 52 stamped **2026-11-18T21:21:02Z** (read from the file headers), mirrored 2026-11-19.
   - Routed with OSRM v5.27.1 (`ghcr.io/project-osrm/osrm-backend:v5.27.1`), MLD algorithm.
   - Stock `car.lua` for driving and stock `foot.lua` for walking; graphs built 2026-11-23/24.
   - All 51 apply runs read the mirror; none fell back to Geofabrik.
   - Speed defaults inside the stock profiles: **not determined** from the repository.
8. **NUCC taxonomy:** version 26.1 (`nucc_taxonomy_261.csv`).
9. **County Health Rankings:** `analytic_data2025_v3.csv` (2025 release), measure **v005**, column "Preventable Hospital Stays raw value". 3,069 counties with a rate, loaded 2026-11-20.
   - The underlying year of measurement: **not determined** from the repository; take it from CHR's documentation.
10. **CMS network adequacy:** 2026 HSD Reference File, updated 12-17-2025 (contract year 2026), Provider and Facility Time & Distance sheets.

**When each analysis read the data:**

- **Drive-time access:** stored by 51 apply runs on 2026-11-23/24. That was before the 11-25 refresh, so the provider tables then held NPPES through the week ending 11-15, plus the Medicare address moves of 11-20 and the site weights from the 10-30 CMS release.
- **Back-test:** read the November 2026 monthly file directly (9,891,116 rows) on 2026-11-24.

## Part 2: questions 11 to 15

### 11. Distance weighting

The weighting is continuous Gaussian decay (Dai 2010), not stepped zones. There is no zone code anywhere. From `scripts/lib/e2sfca.mjs` (lines 15 and 53 to 57):

G(d) = (exp(−0.5 (d/d0)²) − exp(−0.5)) / (1 − exp(−0.5)) for d ≤ d0, and 0 beyond.

- **d and d0:** d is OSRM travel time in minutes. G equals 1 at d = 0 and 0 at the catchment edge d0.
- **d0 by specialty** (`CATCHMENT_MINUTES`, same file, lines 24 to 51):
  - **30 minutes:** primary care, pediatrics, dental, pharmacy, urgent care, mental health, chiropractic, PT/OT, eye care, home health, ABA, speech, care coordination, nutrition and acupuncture.
  - **60 minutes:** nephrology explicitly, and the default for everything else.
  - **90 minutes:** oncology, genetics, infectious disease and plastic surgery.
- **Steps 1 and 2** both use G.
- **Mode split** (Mao & Nekorchuk 2013): adults are split into car and no-car groups by the ACS B25044 no-vehicle share. The no-car group uses OSRM walking times with the same d0.
- **Travel inside a ZIP:** half the time to the nearest ZIP, 2 to 10 minutes driving and 5 to 20 walking.

The weighting file was byte-identical in all 16 commits the runs checked out and on main today. Changes to `access-dry-run.mjs` between runs touched only the travel-burden county-name matching (Connecticut aliases, accents) and the transit pilot.

**Cite:** Luo & Qi 2009 for E2SFCA, Dai 2010 for the Gaussian decay, Mao & Nekorchuk 2013 for the mode split. Drop the stepped-zone description.

### 12. Specialties missing from the outcome validation

Seven:

- Pediatrics
- Women's health / OB-GYN
- Dermatology
- Plastic & reconstructive surgery
- Behavior therapy (ABA)
- Infectious disease
- Genetics & genetic counseling

None has a CDC PLACES measure in its need profile. The back-test passes no age measures, so their need is null, the combined score is null, and they never enter the county test (`scripts/backtest-entry.mjs` lines 136 to 137, 149 and 236). This is a mechanical exclusion, not a failed test. Their drive-time access is still computed and stored.

### 13. County N per model

| Model | 30 specialties | Dental, lung, GI |
|---|---|---|
| Score vs preventable stays, also vs HPSA (paired; this N is in the bootstrap and in the product's evidence lines) | 2,874 | 2,978 |
| Score vs ER visits | 2,903 | 3,007 |
| Score vs readmissions | 2,842 | 2,945 |
| Partial rho with controls (preventable stays) | 2,871 | 2,975 |
| Holdout halves (preventable stays) | 1,426 / 1,448 | 1,475 / 1,503 |

The 2,903 / 3,007 in the report's section 1 is counties with a scored ZIP and an outcome row.

**Why N varies:**

- **Outcome coverage:** preventable stays has 3,069 counties with a rate, readmissions 3,000, ER visits 3,143.
- **The extra 104 counties for dental, lung and GI:** these are exactly the three specialties whose profiles include a PLACES measure with newest year 2022. Those measures cover 32,437 to 32,520 ZCTAs, against 29,983 for the 2023 measures, so more ZIPs get a need score.
- **Controls:** a county needs income and share 65+, which drops 3.

Statistical methods: Spearman rank correlation, Bonett-Wright 95% intervals, a paired bootstrap of 500 resamples (seed 1), partial Spearman controlling for county adults, income and share 65+, and a holdout split by FNV-1a hash of county FIPS.

### 14. Within-state Spearman minimum

**−0.17, Delaware, cardiology (n = 66 ZIPs).** Nine cells across the 52 state reports are negative:

| State | Specialty | rho |
|---|---|---|
| Delaware | Cardiology | −0.17 |
| Delaware | Pain management | −0.14 |
| Delaware | General surgery | −0.07 |
| Delaware | Diabetes & hormones | −0.02 |
| Delaware | Nephrology | −0.02 |
| Rhode Island | Hearing & audiology | −0.11 |
| DC | Urology | −0.09 |
| DC | Chiropractic | −0.02 |
| DC | Pain management | −0.02 |

- **Every interval includes zero.** The 95% intervals (Bonett-Wright) are [−0.40, 0.08] for −0.17, [−0.37, 0.11] for −0.14, [−0.32, 0.11] for −0.11 and [−0.43, 0.27] for −0.09. None is evidence of an inverse relationship.
- **Only the three smallest focus areas are affected:** DC has 31 ZIPs, Delaware 66, Rhode Island 81.
- **Likely cause (an interpretation, not tested):** Delaware's routing region holds 1,391 ZIPs because the box extends about 60 miles across state lines. A 60-minute catchment therefore shares cardiologists with Philadelphia and Baltimore, while the 10-mile ratio only sees ZIPs within 10 to 25 miles.
- **What the reports compare:** the 0 to 100 access factors, not the raw per-1,000 rates.
- **Rerun warning:** `scripts/validation-summary.mjs` now also reads the five transit-pilot metro reports. Rerun today, it reports Chicago −0.31 (cardiology) and New York City −0.18 (primary care) as minimums. State "52 state-level reports" in the comment, or the analyst won't match the numbers.

### 15. Adults beyond the CMS time limit

From the 52 state reports, covering 33,111 ZIPs with a county match out of 33,295 focus ZIPs. The 184 left out are all 131 Puerto Rico ZIPs (no ZIP-to-county assignment) and 53 elsewhere.

| Specialty (CMS code) | ZIPs over the limit | Adults in those ZIPs |
|---|---|---|
| Primary care (S03) | 1,609 | 3,186,447 |
| Cardiology (008) | 3,160 | 4,871,455 |
| Psychiatry (029) | 1,029 | 1,070,614 |

ZIPs over the limit, out of ZIPs evaluated, by county type:

| County type | Primary care | Cardiology | Psychiatry |
|---|---|---|---|
| Large Metro | 107 / 3,990 | 85 / 3,990 | 69 / 3,990 |
| Metro | 1,091 / 12,043 | 1,174 / 12,043 | 220 / 12,043 |
| Micro | 223 / 6,684 | 487 / 6,684 | 165 / 6,684 |
| Rural | 95 / 7,290 | 480 / 7,290 | 175 / 7,290 |
| CEAC | 93 / 3,104 | 934 / 3,104 | 400 / 3,104 |

The reports do not break adults down by county type.

**Population:**

- Adults 18+ come from CDC PLACES `TotalPop18plus` (dataset `qnzd-25i4`). The Census vintage behind that count is **not recorded** in the repository; take it from CDC's documentation.
- For the 775 ZCTAs PLACES lacks, adults come from ACS 2024 5-year age bands: ages 20 and up, plus 0.4 of ages 15 to 19.

**County type:** the HSD 2026 designation of the ZIP's main county, meaning the one with the most homes in HUD's ZIP-county crosswalk. Limits are per county in minutes. The distance limits were not tested.

**Caveats a reviewer will raise:**

- **Broad specialty code sets:**
  - "Cardiology" counts any of 18 codes, including cardiac technicians, sonographers, vascular surgeons and cardiac rehab facilities.
  - "Primary care" includes NPs, PAs and clinical nurse specialists.
  - "Psychiatry" is 8 Psychiatry & Neurology codes, including addiction medicine.

  All three therefore understate the shortfall compared with physician-only counts.
- **The trip modelled:** car only, free-flow, from the population-weighted ZIP centre to the middle of the nearest practice locations. A ZIP with no reachable listing counts as over the limit.
- **The CMS limit is meant for a plan's network.** Here it is read against every listing, so "over" means no listing of that kind within the limit at all.
