# Two-tier catchments and the primary-care back-test: New Jersey

Run 2026-12-18 by scripts/access-tiers.mjs (tiers mode of access-dry-run.yml). Dry run: nothing in the database or on the site changed, and the committed state reports in supabase/reference/access-e2sfca/ were not touched.

Why: an evidence brief (2026-12-17) found that rural Medicare patients travel 1.5 to 2.5 times as far as urban ones at the median, and further in the tail, so one cut-off for everyone understates rural reach. This run measures what an urban and a rural cut-off would change, and tests primary care, the only specialty county preventable stays speak to, against a grid of cut-offs.

## Region and method

- ZIPs in the region: 3,571 (box -77.4, 37.5, -72, 42.8, wider than the live run's ~60-mile strip so the longer rural catchments are not cut off at the edge); in New Jersey: 595
- County type: CMS's 2026 network adequacy file, by each ZIP's main county (HUD, most homes). Rural = Micro, Rural or CEAC. New Jersey ZIPs rural: 0 of 595; county type unknown (kept on the urban cut-off): 2
- Both measures use the same car and walking groups (multi-mode E2SFCA, Gaussian decay) on the same region, so a difference is the cut-off alone. "Before" is today's single cut-off computed on this wider region, so it can differ slightly from the stored figure.
- Rank agreement leaves out ZIPs with implausible routing (2).

## A. What two cut-offs change, by specialty

Access factor: 100 = no supply, 50 = the national rate, 0 = twice it or more. A negative change is better access. "Cut short" counts ZIPs whose catchment reaches within 15 miles of the region edge, where supply beyond the box is missing.

| Specialty | Today (min) | Proposed urban / rural (min) | Basis | Rank agreement | ZIPs moved 15+ | Better / worse | Mean change, urban ZIPs | Mean change, rural ZIPs | Cut short by the region |
|---|---|---|---|---|---|---|---|---|---|
| Primary care / family doctor | 30 | 30 / 60 | observed travel | 1.00 | 0 of 595 | 0 / 10 | +0.0 (595) | n/a (0) | 0 |
| Pediatrics (children) | 30 | 30 / 60 | assumption | 1.00 | 0 of 595 | 0 / 8 | +0.0 (595) | n/a (0) | 0 |
| Women's health / OB-GYN | 60 | 30 / 60 | assumption | 0.73 | 241 of 595 | 220 / 344 | +3.9 (595) | n/a (0) | 0 |
| Mental health & counseling | 30 | 45 / 90 | observed travel | 0.85 | 125 of 595 | 307 / 261 | -2.1 (595) | n/a (0) | 0 |
| Dental | 30 | 30 / 60 | assumption | 1.00 | 0 of 595 | 0 / 14 | +0.0 (595) | n/a (0) | 0 |
| Eye care | 30 | 30 / 60 | assumption | 1.00 | 0 of 595 | 0 / 7 | +0.0 (595) | n/a (0) | 0 |
| Chiropractic | 30 | 30 / 60 | assumption | 1.00 | 0 of 595 | 0 / 11 | +0.0 (595) | n/a (0) | 0 |
| Physical & occupational therapy | 30 | 30 / 60 | assumption | 1.00 | 0 of 595 | 0 / 16 | +0.1 (595) | n/a (0) | 0 |
| Orthopedics & sports injury | 60 | 60 / 90 | observed travel | 1.00 | 0 of 595 | 0 / 49 | +0.1 (595) | n/a (0) | 0 |
| Heart / cardiology | 60 | 60 / 90 | observed travel | 1.00 | 0 of 595 | 0 / 27 | +0.0 (595) | n/a (0) | 0 |
| Skin / dermatology | 60 | 60 / 90 | assumption | 1.00 | 0 of 595 | 0 / 14 | +0.0 (595) | n/a (0) | 0 |
| Allergy & immunology | 60 | 60 / 90 | assumption | 1.00 | 0 of 595 | 0 / 24 | +0.0 (595) | n/a (0) | 0 |
| Lung, breathing & sleep | 60 | 60 / 90 | assumption | 1.00 | 0 of 595 | 0 / 31 | +0.1 (595) | n/a (0) | 0 |
| Digestive / gastroenterology | 60 | 60 / 90 | assumption | 1.00 | 0 of 595 | 0 / 23 | +0.0 (595) | n/a (0) | 0 |
| Kidney / nephrology | 60 | 60 / 90 | assumption | 1.00 | 0 of 595 | 0 / 25 | +0.0 (595) | n/a (0) | 0 |
| Diabetes & hormones | 60 | 60 / 90 | assumption | 1.00 | 0 of 595 | 0 / 18 | +0.0 (595) | n/a (0) | 0 |
| Cancer care / oncology | 90 | 90 / 180 | observed travel | 1.00 | 0 of 595 | 0 / 276 | +0.5 (595) | n/a (0) | 0 |
| Arthritis / rheumatology | 60 | 60 / 90 | observed travel | 1.00 | 0 of 595 | 0 / 21 | +0.0 (595) | n/a (0) | 0 |
| Brain & nerves / neurology | 60 | 60 / 90 | observed travel | 1.00 | 0 of 595 | 0 / 33 | +0.1 (595) | n/a (0) | 0 |
| Ear, nose & throat | 60 | 60 / 90 | assumption | 1.00 | 0 of 595 | 0 / 24 | +0.0 (595) | n/a (0) | 0 |
| Urology | 60 | 60 / 90 | assumption | 1.00 | 0 of 595 | 0 / 26 | +0.0 (595) | n/a (0) | 0 |
| Foot & ankle / podiatry | 60 | 60 / 90 | assumption | 1.00 | 0 of 595 | 0 / 32 | +0.1 (595) | n/a (0) | 0 |
| Pain management | 60 | 60 / 90 | assumption | 1.00 | 0 of 595 | 0 / 41 | +0.1 (595) | n/a (0) | 0 |
| Plastic & reconstructive surgery | 90 | 90 / 120 | assumption | 1.00 | 0 of 595 | 0 / 29 | +0.0 (595) | n/a (0) | 0 |
| Speech & language therapy | 30 | 30 / 60 | assumption | 1.00 | 0 of 595 | 0 / 13 | +0.0 (595) | n/a (0) | 0 |
| Nutrition & dietitian | 30 | 30 / 60 | assumption | 1.00 | 0 of 595 | 0 / 14 | +0.0 (595) | n/a (0) | 0 |
| Acupuncture, massage & naturopathy | 30 | 30 / 60 | assumption | 1.00 | 0 of 595 | 0 / 10 | +0.0 (595) | n/a (0) | 0 |
| Urgent care & emergency | 30 | 30 / 60 | assumption | 1.00 | 0 of 595 | 0 / 6 | +0.0 (595) | n/a (0) | 0 |
| Imaging & lab | 60 | 30 / 60 | assumption | 0.76 | 223 of 595 | 226 / 352 | +5.6 (595) | n/a (0) | 0 |
| Pharmacy | 30 | 30 / 60 | assumption | 1.00 | 0 of 595 | 0 / 14 | +0.0 (595) | n/a (0) | 0 |
| Home health & in-home care | 30 | unchanged (service area method pending) | clinician travels to patient | 1.00 | 0 of 595 | 0 / 0 | 0.0 (595) | n/a (0) | 0 |
| Nursing & assisted living | 60 | 60 / 90 | assumption | 1.00 | 0 of 595 | 0 / 25 | +0.0 (595) | n/a (0) | 0 |
| Medical equipment & supplies | 60 | 60 / 90 | assumption | 1.00 | 0 of 595 | 0 / 25 | +0.0 (595) | n/a (0) | 0 |
| Hearing & audiology | 60 | 30 / 60 | assumption | 0.64 | 194 of 595 | 219 / 360 | +3.8 (595) | n/a (0) | 0 |
| Behavior therapy (ABA) | 30 | 30 / 60 | assumption | 1.00 | 0 of 595 | 0 / 4 | +0.0 (595) | n/a (0) | 0 |
| Care coordination & community health | 30 | 30 / 60 | assumption | 1.00 | 0 of 595 | 0 / 6 | +0.0 (595) | n/a (0) | 0 |
| General surgery | 60 | 60 / 90 | assumption | 1.00 | 0 of 595 | 0 / 23 | +0.0 (595) | n/a (0) | 0 |
| Infectious disease | 90 | 90 / 120 | assumption | 1.00 | 0 of 595 | 0 / 32 | +0.1 (595) | n/a (0) | 0 |
| Genetics & genetic counseling | 90 | 90 / 120 | assumption | 1.00 | 0 of 595 | 0 / 16 | +0.0 (595) | n/a (0) | 0 |
| Hospice & palliative care | 60 | unchanged (service area method pending) | clinician travels to patient | 1.00 | 0 of 595 | 0 / 0 | 0.0 (595) | n/a (0) | 0 |

"Observed travel" rows rest on claims-based travel studies (primary care, mental health, cardiology and orthopedics by diagnosis proxy, neurology, rheumatology, oncology); every other pair is a stated assumption, kept in step with CMS's Medicare Advantage limits for the same specialty. Home health and hospice are not rescored: the clinician travels to the patient, so a catchment around the office is the wrong measure, and a service-area method needs CMS's agency ZIP data first.

## B. Primary care against county preventable hospital stays

Unit: New Jersey counties (adult-weighted mean of their ZIPs' primary care access, per 1,000 adults) against County Health Rankings' preventable hospital stays per 100,000 Medicare enrollees. More access should mean fewer stays, so a **negative** rho is the expected direction. Partial rho controls (on ranks) for county adults (log), adult-weighted median household income, share aged 65+ and drive minutes to the nearest Medicare hospital. Counties are split in two by a hash of the FIPS code: the cut-off is chosen on half A and read on half B.

| Cut-off (min) | Counties | Rho | 95% CI | p | Partial rho | Half A rho (n) | Half B rho (n) |
|---|---|---|---|---|---|---|---|
| 20 (one cut-off) | 21 | n/a | n/a | n/a | n/a | -0.58 (10) | -0.35 (11) |
| 30 (one cut-off) (today) | 21 | n/a | n/a | n/a | n/a | -0.36 (10) | -0.33 (11) |
| 45 (one cut-off) | 21 | n/a | n/a | n/a | n/a | -0.09 (10) | -0.05 (11) |
| 60 (one cut-off) | 21 | n/a | n/a | n/a | n/a | -0.10 (10) | -0.08 (11) |
| 90 (one cut-off) | 21 | n/a | n/a | n/a | n/a | -0.26 (10) | -0.25 (11) |
| 20 urban / 45 rural | 21 | n/a | n/a | n/a | n/a | -0.58 (10) | -0.35 (11) |
| 30 urban / 45 rural | 21 | n/a | n/a | n/a | n/a | -0.36 (10) | -0.33 (11) |
| 30 urban / 60 rural (proposed) | 21 | n/a | n/a | n/a | n/a | -0.36 (10) | -0.33 (11) |
| 30 urban / 90 rural | 21 | n/a | n/a | n/a | n/a | -0.30 (10) | -0.33 (11) |
| 45 urban / 90 rural | 21 | n/a | n/a | n/a | n/a | -0.07 (10) | -0.05 (11) |

Chosen on half A: **20 (one cut-off)** (half A rho -0.58); on the held-out half B it reads -0.35. Today's single 30 minutes reads -0.33 on half B, the proposed 30 / 60 reads -0.33.

With about 21 counties, a difference in rho under about 0.2 is within noise; read the table for direction, not ranking.

## Reading this

- Part A shows how far the scores would move; Part B shows whether the change tracks a hospital outcome better. Only primary care can be judged that way here.
- Every other specialty would show "not outcome-tested" rather than a weight set from a primary-care outcome.
- Nothing here changes the live score. Adopting the cut-offs is a separate decision, made after this table is reviewed.
