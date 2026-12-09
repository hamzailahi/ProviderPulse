# CMS comment figure sheet, frozen 2026-12-09 (revised the same day)

Every number cited in the public comment due 2026-12-11, with its value, the script that produces it and the data as-of date.

**Revision, 2026-12-09 evening:** sections C2 (moves by specialty), F2 (national rho, 0.60 to 0.86) and F3 (transit pilot) were added, because the comment cites them; sections A to G are unchanged. The pinned commit and checksum changed with them. The earlier pin, `c954f8f`, still reproduces A to G.

## How to reproduce this sheet

- **Pinned commit:** `affacae12aeebfc57525703fa5b1e6dadec44b19` in `hamzailahi/ProviderPulse` (branch `claude/happy-gauss-iyac10`). It holds every report file read below and the script that reads them.
- **Command:** `git checkout affacae && node scripts/figures/figure_sheet.mjs` (Node 22; no database, no network, no packages). Every figure in sections A to G (with C2, F2 and F3) is printed by that one command.
- **Check:** the output's SHA-256 is `7b13e5465546f063ad19ac82bb328949b7a18ff2b2d2e7b30b5971bc3d42093f`.
- **What the script reads:** only committed report files. Each one was written by a read-only GitHub Actions job against the live database on the date shown, so live database changes after those dates do not move these figures.

| Report file | Written by | Run date | Data as of |
|---|---|---|---|
| `supabase/reference/address-check.md` | `scripts/address-check.mjs` (`address-check.yml`) | 2026-12-04 | NPPES as loaded on 2026-12-04 (complete through 2026-11-22, plus part of 11/23 to 11/29); CMS Doctors and Clinicians release 2026-10-30 |
| `supabase/reference/moved-billing.md` | `scripts/moved-billing.mjs` (`moved-billing.yml`) | 2026-11-25 | the 138,150 clinicians moved on 2026-11-20; Medicare Physician & Other Practitioners by Provider, data year 2024 |
| `supabase/reference/access-e2sfca/<state>-dry-run.md` (52 files; the five `*-transit-pilot-*` files are excluded) | `scripts/access-dry-run.mjs` (`access-dry-run.yml`) | 2026-11-23 to 2026-11-25 | NPPES complete through 2026-11-15, Medicare address moves of 2026-11-20, site weights from CMS release 2026-10-30, OSM extracts of 2026-11-18, 2026 HSD Reference File |
| `supabase/reference/access-national.md` | `scripts/access-national.mjs` (`access-national.yml`) | 2026-11-25 | `access_e2sfca` as stored 2026-11-24 and the 10-mile count over the same 33,295 ZIPs |
| `supabase/reference/access-e2sfca/<metro>-transit-pilot-dry-run.md` (5 files) | `scripts/access-dry-run.mjs` with `scripts/access-transit.py` | 2026-11-25 | Mobility Database GTFS feeds as listed in each report; departures on 2026-12-02 10:00 to 11:00 |
| `supabase/reference/backtest-entry-stats.json` (and `backtest-entry.md` section 4) | `scripts/backtest-entry.mjs` (`backtest-entry.yml`) | 2026-11-25 | County Health Rankings 2025 release (measure v005), PLACES 2025 release, `access_e2sfca` as stored 2026-11-24 |

## A. Clinicians in NPPES and in CMS Doctors and Clinicians

Source: Run 2026-12-04 by scripts/address-check.mjs. Read only; nothing in the directory changed. CMS release 2026-10-30.

| Figure | Count | Share of the clinicians in both |
|---|---|---|
| NPI-1 clinicians in our NPPES table | 7,566,389 | |
| In both NPPES and Doctors and Clinicians | 1,639,983 | 100% (21.7% of all NPPES clinicians) |
| Medicare address in the same ZIP as NPPES | 973,125 | 59.3% |
| Same state, every Medicare address in another ZIP | 528,011 | 32.2% |
| Different state (both classes below) | 138,847 | 8.5% |
| of which: no Medicare address in the NPPES state, and NPPES lists no secondary site there | 119,743 | 7.3% |
| of which: Medicare address in another state that NPPES lists as a secondary site | 19,104 | 1.2% |

## B. Medicare practice addresses outside the NPPES ZIP, in-state clinicians

- Clinicians: 528,011 (the "same state, another ZIP" class above).
- Medicare practice addresses for them outside their NPPES ZIP, as written to clinician_medicare_sites on 2026-12-04: 1,002,632.
- Clinicians shown at a Medicare address after that apply: 138,128 (115,640 with a pin).

## C. NPPES vs Medicare state, by specialty (all specialties in the report)

Shares are of the specialty's clinicians who are in the Medicare file. "Other state only" excludes the 1.2% whose other-state Medicare address NPPES also lists.

| Specialty | In Medicare | Confirmed ZIP | Other ZIP, same state | Other state only |
|---|---|---|---|---|
| Primary care / family doctor | 421,395 | 60.5% | 33.1% | 5.4% |
| Mental health & counseling | 219,411 | 51.3% | 41.2% | 6.7% |
| Hospital-based clinicians | 157,694 | 54.1% | 33.8% | 10.1% |
| Physician assistant | 137,603 | 60.1% | 32.7% | 6.1% |
| Physical & occupational therapy | 122,184 | 53.5% | 37.2% | 8.5% |
| Eye care | 55,358 | 69.0% | 25.4% | 5.1% |
| Imaging & lab | 51,170 | 56.3% | 29.3% | 11.6% |
| Women's health / OB-GYN | 45,530 | 62.1% | 29.9% | 6.4% |
| Urgent care & emergency | 44,793 | 39.2% | 39.6% | 18.8% |
| Chiropractic | 39,916 | 78.3% | 17.7% | 3.9% |
| Heart / cardiology | 34,110 | 72.4% | 20.3% | 5.7% |
| Orthopedics & sports injury | 29,326 | 71.5% | 21.5% | 5.7% |
| General surgery | 25,439 | 67.1% | 21.8% | 9.1% |
| Brain & nerves / neurology | 25,063 | 68.6% | 22.0% | 7.3% |
| Cancer care / oncology | 22,497 | 71.1% | 21.1% | 6.1% |
| Digestive / gastroenterology | 17,974 | 71.3% | 22.0% | 5.2% |
| Pediatrics (children) | 17,323 | 60.4% | 28.0% | 10.0% |
| Foot & ankle / podiatry | 16,049 | 69.5% | 24.9% | 5.2% |
| Skin / dermatology | 14,121 | 71.9% | 22.3% | 5.0% |
| Lung, breathing & sleep | 13,372 | 72.5% | 20.8% | 5.2% |
| (no specialty) | 10,856 | 20.9% | 44.9% | 32.8% |
| Kidney / nephrology | 10,448 | 74.8% | 20.1% | 4.3% |
| Urology | 10,196 | 67.8% | 24.2% | 6.4% |
| Ear, nose & throat | 9,837 | 71.8% | 20.4% | 6.7% |
| Hearing & audiology | 9,301 | 64.7% | 28.7% | 6.1% |
| Speech & language therapy | 8,593 | 36.4% | 46.8% | 16.3% |
| Care coordination & community health | 8,280 | 44.2% | 47.6% | 7.8% |
| Pain management | 7,614 | 68.1% | 26.3% | 4.5% |
| Infectious disease | 7,500 | 71.2% | 22.1% | 5.3% |
| Diabetes & hormones | 7,470 | 71.3% | 23.7% | 4.1% |
| Nutrition & dietitian | 6,964 | 49.7% | 35.8% | 13.8% |
| Other health services | 6,714 | 68.4% | 27.8% | 3.5% |
| Arthritis / rheumatology | 5,678 | 73.6% | 21.2% | 4.2% |
| Nursing (RN, LPN) | 4,657 | 49.5% | 42.3% | 7.5% |
| Plastic & reconstructive surgery | 4,560 | 71.1% | 20.9% | 6.6% |
| Allergy & immunology | 3,529 | 73.5% | 23.4% | 2.4% |
| Dental | 3,457 | 59.3% | 29.9% | 10.1% |
| Hospice & palliative care | 2,732 | 65.3% | 26.6% | 6.5% |
| Genetics & genetic counseling | 628 | 71.5% | 20.7% | 5.4% |

## C2. Different-state moves by specialty, share of all the specialty's clinicians

Moves are clinicians in either different-state class with one usable Medicare address (the apply of 2026-12-04). The denominator is every NPPES clinician in the specialty, enrolled in Medicare or not, so a specialty with few Medicare-enrolled clinicians (mental health) reads low partly because most of it cannot be checked.

| Specialty | Moves | Clinicians in the specialty | Share |
|---|---|---|---|
| Primary care / family doctor | 26,647 | 745,073 | 3.6% |
| Hospital-based clinicians | 18,977 | 223,879 | 8.5% |
| Mental health & counseling | 16,171 | 1,446,983 | 1.1% |
| Physical & occupational therapy | 11,023 | 599,711 | 1.8% |
| Physician assistant | 9,900 | 225,347 | 4.4% |
| Urgent care & emergency | 9,500 | 82,030 | 11.6% |
| Imaging & lab | 7,314 | 88,979 | 8.2% |
| (no specialty) | 3,717 | 301,747 | 1.2% |
| Women's health / OB-GYN | 3,619 | 117,114 | 3.1% |
| Eye care | 3,129 | 103,734 | 3.0% |
| General surgery | 2,823 | 49,177 | 5.7% |
| Heart / cardiology | 2,489 | 46,593 | 5.3% |
| Brain & nerves / neurology | 2,358 | 41,507 | 5.7% |
| Orthopedics & sports injury | 2,054 | 89,696 | 2.3% |
| Pediatrics (children) | 2,008 | 137,044 | 1.5% |
| Cancer care / oncology | 1,752 | 30,972 | 5.7% |
| Chiropractic | 1,590 | 104,660 | 1.5% |
| Speech & language therapy | 1,422 | 219,091 | 0.6% |
| Digestive / gastroenterology | 1,212 | 24,117 | 5.0% |
| Nutrition & dietitian | 999 | 79,829 | 1.3% |
| Foot & ankle / podiatry | 897 | 23,528 | 3.8% |
| Lung, breathing & sleep | 892 | 26,562 | 3.4% |
| Skin / dermatology | 822 | 19,198 | 4.3% |
| Urology | 813 | 15,282 | 5.3% |
| Ear, nose & throat | 773 | 15,083 | 5.1% |
| Care coordination & community health | 676 | 373,064 | 0.2% |
| Hearing & audiology | 614 | 35,909 | 1.7% |
| Kidney / nephrology | 528 | 13,774 | 3.8% |
| Infectious disease | 500 | 10,962 | 4.6% |
| Pain management | 425 | 10,621 | 4.0% |
| Nursing (RN, LPN) | 378 | 357,849 | 0.1% |
| Dental | 376 | 296,775 | 0.1% |
| Diabetes & hormones | 373 | 10,520 | 3.5% |
| Plastic & reconstructive surgery | 361 | 9,400 | 3.8% |
| Arthritis / rheumatology | 300 | 8,157 | 3.7% |
| Other health services | 251 | 103,557 | 0.2% |
| Hospice & palliative care | 219 | 4,335 | 5.1% |
| Allergy & immunology | 108 | 5,688 | 1.9% |
| Genetics & genetic counseling | 48 | 8,577 | 0.6% |
| Behavior therapy (ABA) | 44 | 735,103 | 0.0% |
| Home health & in-home care | 8 | 245,000 | 0.0% |
| Acupuncture, massage & naturopathy | 7 | 117,930 | 0.0% |
| Nursing & assisted living | 5 | 5,409 | 0.1% |
| Pharmacy | 4 | 346,001 | 0.0% |
| Medical equipment & supplies | 2 | 10,822 | 0.0% |

## D. Different-state clinicians with no 2024 provider-level billing record

- Clinicians moved to a Medicare address on 2026-11-20 (address_source = 'medicare'): 138,150
- Not found in Medicare Physician & Other Practitioners by Provider, data year 2024: 52,816 (38.2%)
- Source: Run 2026-11-25 by scripts/moved-billing.mjs (scripts/moved-billing.sh). Read only.

## E. Adults beyond the CMS Medicare Advantage time limit

Summed over 52 state-level reports (runs 2026-11-23 to 2026-11-25); ZIPs evaluated are those whose main county matched the 2026 HSD file.

| Specialty (CMS code) | ZIPs over the limit | ZIPs evaluated | Adults in ZIPs over the limit |
|---|---|---|---|
| Primary care / family doctor (S03) | 1,609 | 33,111 | 3,186,447 |
| Heart / cardiology (008) | 3,160 | 33,111 | 4,871,455 |
| Mental health & counseling: Psychiatry (029) | 1,029 | 33,111 | 1,070,614 |

ZIPs over the limit out of ZIPs evaluated, by HSD county type:

| County type | S03 | 008 | 029 |
|---|---|---|---|
| Large Metro | 107 / 3,990 | 85 / 3,990 | 69 / 3,990 |
| Metro | 1,091 / 12,043 | 1,174 / 12,043 | 220 / 12,043 |
| Micro | 223 / 6,684 | 487 / 6,684 | 165 / 6,684 |
| Rural | 95 / 7,290 | 480 / 7,290 | 175 / 7,290 |
| CEAC | 93 / 3,104 | 934 / 3,104 | 400 / 3,104 |

## F. Spearman rho, drive-time access vs the 10-mile count, across the 52 state-level reports

Focus ZIPs across the reports: 33,295. Each state's rho is over its focus ZIPs (a ZIP whose routing still looked implausible after re-anchoring is left out of that state's rho; the n below is the focus count, an upper bound by at most that many ZIPs).

| Specialty | States | Lowest | Highest | Median | ZIP-weighted mean |
|---|---|---|---|---|---|
| Primary care / family doctor | 52 | 0.32 (Hawaii) | 0.77 (Massachusetts) | 0.57 | 0.61 |
| Pediatrics (children) | 51 | 0.55 (New Mexico) | 0.86 (Massachusetts) | 0.74 | 0.76 |
| Women's health / OB-GYN | 52 | 0.06 (District of Columbia) | 0.84 (Nevada) | 0.71 | 0.68 |
| Mental health & counseling | 52 | 0.12 (District of Columbia) | 0.85 (Nevada) | 0.69 | 0.71 |
| Dental | 52 | 0.24 (District of Columbia) | 0.87 (Delaware) | 0.63 | 0.67 |
| Eye care | 52 | 0.27 (District of Columbia) | 0.76 (Massachusetts) | 0.64 | 0.66 |
| Chiropractic | 52 | -0.02 (District of Columbia) | 0.81 (Florida) | 0.65 | 0.65 |
| Physical & occupational therapy | 52 | 0.21 (District of Columbia) | 0.80 (Puerto Rico) | 0.66 | 0.67 |
| Orthopedics & sports injury | 52 | 0.11 (District of Columbia) | 0.91 (Alaska) | 0.70 | 0.65 |
| Heart / cardiology | 52 | -0.17 (Delaware) | 0.94 (Alaska) | 0.70 | 0.69 |
| Skin / dermatology | 52 | 0.10 (District of Columbia) | 0.92 (Alaska) | 0.73 | 0.73 |
| Allergy & immunology | 52 | 0.33 (District of Columbia) | 0.95 (Alaska) | 0.73 | 0.72 |
| Lung, breathing & sleep | 52 | 0.10 (Delaware) | 0.92 (Nevada) | 0.71 | 0.71 |
| Digestive / gastroenterology | 52 | 0.19 (Delaware) | 0.91 (Arizona) | 0.71 | 0.71 |
| Kidney / nephrology | 52 | -0.02 (Delaware) | 0.93 (Alaska) | 0.66 | 0.66 |
| Diabetes & hormones | 52 | -0.02 (Delaware) | 0.89 (Arizona) | 0.71 | 0.71 |
| Cancer care / oncology | 52 | 0.08 (Delaware) | 0.90 (Alaska) | 0.53 | 0.53 |
| Arthritis / rheumatology | 52 | 0.03 (Delaware) | 0.91 (Alaska) | 0.72 | 0.71 |
| Brain & nerves / neurology | 52 | 0.04 (Delaware) | 0.93 (Alaska) | 0.74 | 0.73 |
| Ear, nose & throat | 52 | 0.13 (District of Columbia) | 0.93 (Alaska) | 0.69 | 0.67 |
| Urology | 52 | -0.09 (District of Columbia) | 0.95 (Alaska) | 0.67 | 0.65 |
| Foot & ankle / podiatry | 52 | 0.18 (District of Columbia) | 0.93 (Alaska) | 0.69 | 0.68 |
| Pain management | 52 | -0.14 (Delaware) | 0.89 (Arizona) | 0.70 | 0.70 |
| Plastic & reconstructive surgery | 52 | 0.03 (District of Columbia) | 0.88 (Alaska) | 0.63 | 0.62 |
| Speech & language therapy | 52 | 0.28 (District of Columbia) | 0.85 (Alaska) | 0.69 | 0.71 |
| Nutrition & dietitian | 52 | 0.38 (District of Columbia) | 0.85 (Delaware) | 0.71 | 0.73 |
| Acupuncture, massage & naturopathy | 52 | 0.23 (Hawaii) | 0.85 (Illinois) | 0.75 | 0.76 |
| Urgent care & emergency | 52 | 0.24 (District of Columbia) | 0.85 (Delaware) | 0.59 | 0.61 |
| Imaging & lab | 52 | 0.14 (Delaware) | 0.85 (Nevada) | 0.69 | 0.68 |
| Pharmacy | 52 | 0.21 (District of Columbia) | 0.74 (Pennsylvania) | 0.56 | 0.59 |
| Home health & in-home care | 51 | 0.23 (West Virginia) | 0.89 (Nevada) | 0.68 | 0.69 |
| Nursing & assisted living | 52 | 0.06 (New Jersey) | 0.83 (Nevada) | 0.55 | 0.54 |
| Medical equipment & supplies | 52 | 0.25 (Delaware) | 0.87 (Nevada) | 0.68 | 0.67 |
| Hearing & audiology | 52 | -0.11 (Rhode Island) | 0.93 (Alaska) | 0.70 | 0.65 |
| Behavior therapy (ABA) | 52 | 0.56 (Wyoming) | 0.90 (Maryland) | 0.81 | 0.81 |
| Care coordination & community health | 51 | 0.35 (Hawaii) | 0.83 (Massachusetts) | 0.69 | 0.70 |
| General surgery | 52 | -0.07 (Delaware) | 0.92 (Alaska) | 0.65 | 0.63 |
| Infectious disease | 51 | 0.19 (Delaware) | 0.91 (Nevada) | 0.60 | 0.61 |
| Genetics & genetic counseling | 52 | 0.11 (District of Columbia) | 0.87 (Nevada) | 0.61 | 0.60 |
| Hospice & palliative care | 52 | 0.17 (Delaware) | 0.93 (Alaska) | 0.68 | 0.67 |

Negative state-by-specialty cells: 9. 95% interval: Fisher z with the Bonett and Wright (2000) standard error (scripts/lib/stats.mjs ciSpearman).

| State | Specialty | rho | ZIPs (n) | 95% CI |
|---|---|---|---|---|
| Delaware | Heart / cardiology | -0.17 | 66 | [-0.40, 0.08] |
| Delaware | Pain management | -0.14 | 66 | [-0.37, 0.11] |
| Rhode Island | Hearing & audiology | -0.11 | 81 | [-0.32, 0.11] |
| District of Columbia | Urology | -0.09 | 31 | [-0.43, 0.27] |
| Delaware | General surgery | -0.07 | 66 | [-0.31, 0.18] |
| District of Columbia | Chiropractic | -0.02 | 31 | [-0.37, 0.34] |
| Delaware | Kidney / nephrology | -0.02 | 66 | [-0.26, 0.22] |
| Delaware | Diabetes & hormones | -0.02 | 66 | [-0.26, 0.22] |
| District of Columbia | Pain management | -0.02 | 31 | [-0.37, 0.34] |

## F2. Spearman rho, drive-time access vs the 10-mile count, all ZIPs at once

Source: supabase/reference/access-national.md (Run 2026-11-25 by scripts/access-national.mjs (exports: scripts/access-national.sh). Read only.).

- Specialties: 40; ZIPs per specialty: 33,295
- Range: 0.60 (Cancer care / oncology; Urgent care & emergency; Pharmacy) to 0.86 (Behavior therapy (ABA), 95% CI [0.86, 0.86])

## F3. Public transit pilot (five metros)

Not stored and not part of any other figure. "Lowest agreement" is the lowest rank agreement between walking and walking-or-transit for the no-car group across the metro's specialties.

| Metro | Run | Adults in households with no vehicle | Specialties ranked | Lowest agreement, walking vs transit | Specialties under 0.90 |
|---|---|---|---|---|---|
| Boston | 2026-11-25 | 311,929 of 1,214,964 (25.7%) | 37 | 0.34 (Arthritis / rheumatology) | 6 |
| Chicago | 2026-11-25 | 574,008 of 2,392,678 (24.0%) | 40 | 0.92 (Genetics & genetic counseling) | 0 |
| New York City | 2026-11-25 | 3,765,675 of 7,155,234 (52.6%) | 40 | 0.90 (Skin / dermatology) | 0 |
| Philadelphia | 2026-11-25 | 421,194 of 2,190,668 (19.2%) | 40 | 0.70 (Genetics & genetic counseling) | 3 |
| Washington DC | 2026-11-25 | 219,261 of 986,248 (22.2%) | 40 | 0.92 (Infectious disease) | 0 |

## G. Outcome back-test: score vs HPSA on preventable hospital stays

Specialties tested: 33.

| Model | Result | County N |
|---|---|---|
| Unadjusted, paired bootstrap (500 resamples, seed 1): score ahead (whole 95% interval of the difference above 0) | 16 of 33 | 2,874 or 2,978 |
| Unadjusted: tied (interval includes 0) | 9 of 33 | 2,874 or 2,978 |
| Unadjusted: behind (whole interval below 0) | 8 of 33 | 2,874 or 2,978 |
| Unadjusted, point estimate only: score rho higher than HPSA rho | 21 of 33 | 2,874 or 2,978 |
| Adjusted (partial Spearman for county adults, income, share 65+), point estimate: score partial rho higher than HPSA partial rho | 31 of 33 | 2,871 or 2,975 |

No paired interval was computed for the adjusted comparison, so the adjusted line is a count of point estimates, not of significant differences.

Ahead: Primary care / family doctor; Mental health & counseling; Dental; Eye care; Chiropractic; Physical & occupational therapy; Orthopedics & sports injury; Diabetes & hormones; Brain & nerves / neurology; Urology; Foot & ankle / podiatry; Nutrition & dietitian; Acupuncture, massage & naturopathy; Pharmacy; Nursing & assisted living; Care coordination & community health.

Behind: Allergy & immunology; Cancer care / oncology; Arthritis / rheumatology; Ear, nose & throat; Urgent care & emergency; Imaging & lab; Hearing & audiology; Hospice & palliative care.

Adjusted, not higher: Allergy & immunology (0.00 vs 0.01); Urgent care & emergency (-0.14 vs 0.01).

### Notes on section G

- **Ahead, tied, behind** use the whole 95% interval of the paired bootstrap difference (score rho minus HPSA rho) on the same counties.
- **Hearing & audiology is a borderline "behind":** its interval is [−0.1046, −0.0005]. The product's evidence table (`v2/assets/market-model.js`, `EVIDENCE`) labels it "tied", because it was copied from the report's rounded "[−0.10, −0.00]". By the stored numbers it is behind. Pain management is the mirror case: [−0.0963, +0.0005], so it is tied. If the comment says "16 of 33 ahead", that figure is the same under either reading.
- **Seven specialties have no outcome test** (pediatrics, women's health / OB-GYN, dermatology, plastic surgery, ABA, infectious disease, genetics). None has a CDC PLACES measure, so need and the combined score are null in the back-test. That is why 33 of the 40 scored specialties are tested.

## What moved since the earlier figures

The address figures in `docs/validation_results.md` (and in CLAUDE.md) come from the 2026-11-20 run. The 2026-12-04 run above replaced them. Everything else is unchanged from this morning's provenance answer: the travel-burden figures, every Spearman figure and interval, and every county N.

| Figure | 2026-11-20 run | 2026-12-04 run (cite this) | Change |
|---|---|---|---|
| In both NPPES and Doctors and Clinicians | 1,639,983 | 1,639,983 | 0 |
| Same ZIP | 973,245 | 973,125 | −120 |
| Same state, other ZIP | 527,868 | 528,011 | +143 |
| Other state only | 119,952 | 119,743 | −209 |
| Other state, NPPES lists it | 18,918 | 19,104 | +186 |
| Different state, both classes | 138,870 | 138,847 | −23 |
| Not in the Medicare file | 5,914,380 | 5,926,406 | +12,026 (new NPIs from the weekly NPPES files) |
| Medicare offices outside the NPPES ZIP (stored) | 1,002,333 | 1,002,632 | +299 |
| Clinicians shown at a Medicare address | 138,150 | 138,128 | −22 |
| Shares of those in Medicare (59.3%, 32.2%, 7.3%, 1.2%) | | unchanged at one decimal | 0 |
| By-specialty shares | | | at most 0.1 point in any cell |

**One inconsistency to handle in the text.** The billing check (section D) was run on the 2026-11-20 set of 138,150 moved clinicians, not the 2026-12-04 set of 138,128. Either cite D as "of the 138,150 clinicians moved on 2026-11-20", or rerun `moved-billing.yml` (read only, about 10 minutes) so both use the 12-04 set. Also, 2024 billing predates the 2026 moves, so D is not a fair test of whether a move is right. `docs/validation_results.md` already says so.

## Task 0: the NPPES refresh (checked 2026-12-09 16:32 UTC)

- **Did not fire:** the Wednesday 09:23 UTC run had not fired by 16:32 UTC. Scheduled runs here start late; last Wednesday's started at 11:47. It may still fire today.
- **When it fires:** it will apply 11/23 to 11/29 and 11/30 to 12/06 together, because the script applies every week after `last_week_end` and has no option to stop after one week.
- **State on main:** `last_week_end` = 2026-11-22; last file `NPPES_Data_Dissemination_111626_112226_Weekly_V2.zip`.
- **The 2026-12-03 run (47099241890):** planned 15,194 operations for 11/23 to 11/29 (7,702 adds, 6,804 updates, 688 removals). It applied 8,000, then failed on a statement timeout (57014) in `provider_individuals`. Inside the failed chunk, deletes run before writes, so some of that chunk may also have landed.
- **Which NPIs from that week landed:** cannot be determined from the logs. It needs a database query, and this session cannot reach the database.
- **No other writes to the provider tables since:** the hourly ZIP backfill ran 15 times and reported "No pending ZIPs" each time. The 2026-12-04 address-check apply changed only the addresses of clinicians moved to a Medicare address (138,128 shown, 380 restored).
- **Effective as-of date of the live provider tables:** complete through 2026-11-22, plus an undetermined part of 11/23 to 11/29.
- **What this means for the comment:** none of the cited figures is read live; each comes from a committed report. The next refresh changes the live tables, not this sheet.

## How to pin the snapshot before Friday

1. **Cite the commit, not the database.** In the comment's data note, give the repository, the commit `affacae` (full hash above) and the command. That is what makes the numbers immovable: the files at that commit cannot change.
2. **Add a tag** (recommended), for example `cms-comment-2026-12-11` on `affacae`. A tag is easier to cite than a hash.
3. **Nothing scheduled rewrites the cited reports before Friday:**
   - The address check runs monthly on the 4th; the next run is 2027-01-04.
   - The drive-time and back-test jobs run by hand only.
   - The NPPES refresh and Thursday's listing-count and unmapped-listing jobs change the live database and other report files, not these.
   - Disabling the NPPES refresh is therefore not needed to freeze the sheet. Do it only if the live site must match the sheet.
4. **Deposit the files** (Task 4), so an outside analyst does not depend on GitHub access.

## Task 2: the three undetermined items

**OSRM profiles.** I read `profiles/car.lua` and `profiles/foot.lua` at tag v5.27.1 (commit `4f3ee609ec1af40eb1f445c6706cfa5beb04c990`, 2022-10-14). The image `ghcr.io/project-osrm/osrm-backend:v5.27.1` is built from that tag, and its `docker/Dockerfile` copies `profiles/*` to `/opt`, which is the path the job uses (`-p /opt/car.lua`, `-p /opt/foot.lua`). I read the tag's source, not the pulled image; the image digest was not recorded.

`car.lua` speeds for roads with no `maxspeed` tag, in km/h (mph):

| Road type | Speed | Link road |
|---|---|---|
| motorway | 90 (55.9) | 45 (28.0) |
| trunk | 85 (52.8) | 40 (24.9) |
| primary | 65 (40.4) | 30 (18.6) |
| secondary | 55 (34.2) | 25 (15.5) |
| tertiary | 40 (24.9) | 20 (12.4) |
| unclassified, residential | 25 (15.5) | |
| service | 15 (9.3) | |
| living_street | 10 (6.2) | |
| any other routable way (`default_speed`) | 10 (6.2) | |

Other car settings:

- **Tagged speed limits:** where a road carries a `maxspeed` tag, the routing speed is 80% of it (`speed_reduction = 0.8`, `WayHandlers.maxspeed`), replacing the table value.
- **Penalties:** turns up to 7.5 s (sigmoid by angle, `turn_bias` 1.075), 2 s per traffic signal, 20 s per U-turn; side roads at 0.8 of speed.
- **Surface:** surface, track type and smoothness tags lower speeds further.
- **No traffic data:** times are free-flow.

`foot.lua`: `walking_speed = 5` km/h (3.1 mph) on every walkable way (primary to footway, steps, path, pedestrian, platform), and ferries at 5 km/h. It slows to 75% on gravel, fine gravel and pebblestone, and to 50% on mud and sand. There is no slope or crossing delay.

**CDC PLACES `TotalPop18plus`.** The 2025 ZCTA release's data dictionary describes `TotalPopulation` and `TotalPop18plus` as **2020 Census** counts. CDC's metadata lists the inputs as BRFSS 2023 or 2022, Census Bureau 2020 population, and ACS 2019 to 2023 or 2018 to 2022. The ACS feeds the model-based estimates, not the population fields. The 2025 county file differs: it uses 2023 population estimates.

- **Caveat:** this session cannot reach cdc.gov, so this comes from web search results summarizing CDC's dataset pages for `qnzd-25i4` and its GIS-format twin `kee5-23sr`. I did not read the page text myself.
- **Before citing,** open https://data.cdc.gov/api/views/qnzd-25i4 and confirm the `TotalPop18plus` column description says Census 2020.

**County Health Rankings v005.** The 2025 release's Preventable Hospital Stays uses **2022 data** from CMS's Mapping Medicare Disparities Tool. It counts stays for ambulatory-care sensitive conditions per 100,000 Medicare enrollees, age-adjusted, and excludes anyone enrolled in Medicare Advantage at any point in the year.

- **Caveat:** this session cannot reach countyhealthrankings.org, so this also comes from search results, not a page I read.
- **Before citing,** confirm on the CHR measure page (https://www.countyhealthrankings.org/health-data/community-conditions/health-infrastructure/clinical-care/preventable-hospital-stays) or in "2025 Select and additional measures, data sources and years" (PDF on the same site).

Note the year gap this creates: the outcome is 2022, while the PLACES measures are mostly 2023 and the supply is 2026.

## Task 3: the four ZIP counts

- **33,791:** ZCTAs in the 2025 Census Gazetteer (`supabase/reference/zip-centres.md`). This is the universe the others come from.
- **33,774:** ZCTAs that `scripts/zip-pop-centres.py` built a population-weighted centre for (the 2020 ZCTA-to-block file, at least one block); `supabase/reference/zip-pop-centres.md`. It is 17 fewer than the Gazetteer; the job did not log which 17.
- **About 33,700:** not in any file in the repository. It is most likely 33,774 rounded. If the comment uses it for coverage, replace it with 33,295 (scored) or 33,111 (CMS limit checked), because no step covers 33,774 ZIPs.
- **33,295:** ZCTAs in `zip_geo`: the 32,520 with a CDC PLACES centre plus 775 loaded from the Gazetteer with Census adults. It is 496 fewer than the Gazetteer: 479 of the PLACES-less ZCTAs have zero adults in the ACS and 17 have no ACS age data. Every one of the 33,295 has a population-weighted centre, and each is the focus ZIP of exactly one of the 52 state reports, so this is the drive-time coverage and the Spearman universe.
- **33,111:** the 33,295 minus 184 with no ZIP-to-county assignment (no HUD crosswalk row joined to a Medicare county; HSD name matching itself left 0 counties unmatched): all 131 Puerto Rico ZIPs (no ZIP-to-county assignment) and 53 elsewhere. This is the universe of the reachability table only.

The 33,295 and 496 figures reconcile exactly: 32,520 + 775 = 33,295, and 33,791 − 33,295 = 496 = 479 + 17. Whether the 17 without ACS age data are the same 17 missing from the block build was not checked.

## Task 4: public deposit (staged, not published)

**State of the repository.** GitHub reports `hamzailahi/ProviderPulse` as **public** today (`visibility: public`), so the switch to private this morning did not happen. Everything in it, this sheet included, is readable now. If you want it private, change it under Settings, General, Danger Zone, Change visibility.

**Staged locally:** `/tmp/claude-0/-home-user-ProviderPulse/69a1b98c-25d2-5d0d-800b-60b88f92817f/scratchpad/deposit/providerpulse-access-2026-12/` (117 files, 9.9 MB). Nothing has been uploaded.

What it contains:

- **E2SFCA implementation:**
  - `scripts/lib/e2sfca.mjs`
  - `scripts/access-dry-run.sh` and `.mjs`
  - `scripts/access-transit.py`
  - `scripts/test-e2sfca.mjs`
  - `.github/workflows/access-dry-run.yml`
- **Figure scripts:**
  - `scripts/figures/figure_sheet.mjs`
  - `scripts/validation-summary.mjs`
  - `scripts/lib/stats.mjs`
  - the back-test (`scripts/backtest-entry.sh`, `.mjs`, `scripts/backtest-nppes.mjs`, `scripts/test-backtest.mjs`)
  - the address check and billing check (`scripts/address-check.mjs`, `scripts/moved-billing.sh`, `.mjs`)
  - ZIP centres (`scripts/zip-pop-centres.sh`, `.py`, `scripts/zip-centres.sh`)
  - the HSD reader (`scripts/network-adequacy-discover.py`)
  - `scripts/access-national.sh`, `.mjs`; `scripts/outcome-years.sh`; `scripts/import-chr.sh`, `.mjs`
  - their helpers (`scripts/lib/bulk.mjs`, `cms-catalog.mjs`, `dac.mjs`, `taxonomy-map.mjs`)
  - their workflows
- **Model and specialty definitions:** `v2/assets/market-model.js` (access factor mapping), `v2/assets/taxonomy-map.js` and `v2/assets/specialties.js` (which NUCC codes make up each specialty), `supabase/reference/taxonomy-overrides.csv`, `supabase/reference/taxonomy_map.csv`.
- **Reports:**
  - the 52 state-level drive-time reports
  - `backtest-entry.md` and `-stats.json`
  - `address-check.md`, `moved-billing.md`, `access-national.md`, `outcome-years.md`
  - `zip-pop-centres.md`, `zip-centres.md`, `chr-preventable-stays.md`
  - `supabase/reference/network-adequacy/` (the extracted HSD limits, the reviewed specialty map, county aliases)
  - the NPPES refresh state and history
- **Table definitions:** migrations 049, 051 to 054 and 059.
- **Write-ups:** `docs/validation_results.md` and `docs/manuscript_methods.md`.

What it omits:

- **The rest of the application** (patient app, portal, functions, account code). It is not needed to reproduce the figures.
- **Anything with PHI.** None of the included files holds patient data. The PHI tables (`patient_profiles`, appointment and document tables) are never exported.
- **Keys and secrets.** A scan of the staged files found none. They reference secret names only (`SUPABASE_DB_URL` and the like). The only identifier is the GitHub account name in each workflow's `if:` line, which a deposit under your name carries anyway.
- **Per-clinician lists.** The address check's per-NPI list (artifact `address-mismatches`, 2026-12-04, expires about 2026-12-11) and the job logs that name NPIs. NPIs are public, but a list of individual clinicians flagged as "moved" is not needed for the comment and is better left out.
- **Source data files.** NPPES, CMS Doctors and Clinicians, Medicare PUFs, ACS and TIGER are public domain and could be redistributed, but they are large and stable at their sources; the README cites them with dates and URLs instead.
  - **County Health Rankings data:** not redistributed. Its terms of use were not checked.
  - **OpenStreetMap:** no road data is included. The drive times inside the reports are derived from OSM (ODbL), so the README carries "© OpenStreetMap contributors" attribution.
- **Geocoding outputs with storage limits.** ArcGIS-derived pin records, Nominatim results and NAD files from the pin work are not part of these figures and stay out.

**What a CMS analyst could and could not reproduce from this deposit:**

- **Reproducible exactly:** every number on this sheet, from the reports, with one command.
- **Not reproducible exactly from the deposit as staged:** re-running E2SFCA itself.
  - Its inputs (ZIP centres and adults, listings per ZIP and code, site weights, national rates, no-vehicle shares) were read from the live database on 2026-11-23/24.
  - The per-ZIP input and output CSVs were 7-day artifacts that have expired.
  - The live tables have moved since (listing counts rebuilt 2026-12-04, addresses re-applied 2026-12-04).
- **Two fixes, both read-only:**
  - (a) export the stored outputs: `access_e2sfca` (445,360+ ZIP x specialty rows, untouched since 2026-11-24) and `zip_pop_centres`, so analysts can check every state's Spearman and travel figures;
  - (b) export today's inputs with a note that they postdate the runs.
  - (a) is the important one. Both need a small read-only Actions job, which must be on `main` to be dispatched.

**Where to publish:**

- **Zenodo** gives a DOI but needs your account: either you upload the zip, or you give this session a Zenodo token through the secure credential form (never in chat).
- **A new public GitHub repository** is not something this session can create. You would create an empty one and I would push the deposit to it.
- **Fastest route:** connect the GitHub repo to Zenodo and make a release, which mints a DOI automatically.

## Task 5: text for the comment

**The weighting function, in one sentence:** each clinician counts fully for people who can reach them with no travel, counts less along a smooth bell-shaped (Gaussian) curve as travel time grows, and counts not at all beyond the specialty's catchment limit of 30, 60 or 90 minutes.

**Formula** (Dai 2010), with t the travel time in minutes and T the catchment limit:

G(t) = [exp(−½(t/T)²) − exp(−½)] / [1 − exp(−½)] for t ≤ T, and G(t) = 0 for t > T.

Worked values: G = 1.00 at no travel, 0.92 at a quarter of the limit, 0.70 at half, 0.38 at three quarters, 0.15 at 90% and 0 at the limit. For a 30-minute catchment that is 0.70 at 15 minutes.

**Citations** (Vancouver style; the comment's existing references are not in the repository, so match their punctuation by hand):

1. Luo W, Qi Y. An enhanced two-step floating catchment area (E2SFCA) method for measuring spatial accessibility to primary care physicians. Health Place. 2009;15(4):1100-1107. doi:10.1016/j.healthplace.2009.06.002
2. Dai D. Black residential segregation, disparities in spatial access to health care facilities, and late-stage breast cancer diagnosis in metropolitan Detroit. Health Place. 2010;16(5):1038-1052. doi:10.1016/j.healthplace.2010.06.012
3. Mao L, Nekorchuk D. Measuring spatial accessibility to healthcare for populations with multiple transportation modes. Health Place. 2013;24:115-122. doi:10.1016/j.healthplace.2013.08.008

Search results confirmed the journal, volume, issue and pages for all three, and the DOIs for Dai and Mao & Nekorchuk. The Luo & Qi DOI was not confirmed by a source I could read; check it at doi.org before filing.

**No-car group, one line:** the no-car group uses the same catchment limit, in walking minutes (`scripts/lib/e2sfca.mjs`: one limit T per specialty for both groups).

**30 minutes of walking at the stock `foot.lua` speed:** 5 km/h for 30 minutes is 2.5 km, or **1.55 miles** of walking route. That is distance along streets and paths, so the straight-line reach is shorter. Rough surfaces (gravel 75%, mud or sand 50%) shorten it further.

Sources used for Task 2 and Task 5 through web search:

- [PLACES: Local Data for Better Health, ZCTA Data, 2025 release (qnzd-25i4)](https://data.cdc.gov/500-Cities-Places/PLACES-Local-Data-for-Better-Health-ZCTA-Data-2025/qnzd-25i4/about_data)
- [PLACES: ZCTA Data (GIS Friendly Format), 2025 release (kee5-23sr)](https://data.cdc.gov/500-Cities-Places/PLACES-ZCTA-Data-GIS-Friendly-Format-2025-release/kee5-23sr)
- [data.gov catalog entry for the ZCTA 2025 release](https://catalog.data.gov/dataset/places-local-data-for-better-health-zcta-data-2025-release)
- [CHR&R: Preventable Hospital Stays](https://www.countyhealthrankings.org/health-data/community-conditions/health-infrastructure/clinical-care/preventable-hospital-stays)
- [CHR&R: 2025 Select and additional measures, data sources and years (PDF)](https://www.countyhealthrankings.org/sites/default/files/media/document/2025%20Select%20and%20additional%20measures,%20data%20sources%20and%20years.pdf)
- [CHR&R: Technical Documentation 2025 (PDF)](https://www.countyhealthrankings.org/sites/default/files/media/document/CHRR%20Technical%20Documentation%202025_2.pdf)
- [PMC article describing Luo and Qi's zone weights](https://pmc.ncbi.nlm.nih.gov/articles/PMC3547595)
