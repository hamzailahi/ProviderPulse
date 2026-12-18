# Two-tier catchments and the primary-care back-test: Montana

Run 2026-12-18 by scripts/access-tiers.mjs (tiers mode of access-dry-run.yml). Dry run: nothing in the database or on the site changed, and the committed state reports in supabase/reference/access-e2sfca/ were not touched.

Why: an evidence brief (2026-12-17) found that rural Medicare patients travel 1.5 to 2.5 times as far as urban ones at the median, and further in the tail, so one cut-off for everyone understates rural reach. This run measures what an urban and a rural cut-off would change, and tests primary care, the only specialty county preventable stays speak to, against a grid of cut-offs.

## Region and method

- ZIPs in the region: 1,030 (box -118.6, 42.6, -101.5, 49, wider than the live run's ~60-mile strip so the longer rural catchments are not cut off at the edge); in Montana: 368
- County type: CMS's 2026 network adequacy file, by each ZIP's main county (HUD, most homes). Rural = Micro, Rural or CEAC. Montana ZIPs rural: 368 of 368; county type unknown (kept on the urban cut-off): 0
- Both measures use the same car and walking groups (multi-mode E2SFCA, Gaussian decay) on the same region, so a difference is the cut-off alone. "Before" is today's single cut-off computed on this wider region, so it can differ slightly from the stored figure.
- Rank agreement leaves out ZIPs with implausible routing (4).

## A. What two cut-offs change, by specialty

Access factor: 100 = no supply, 50 = the national rate, 0 = twice it or more. A negative change is better access. "Cut short" counts ZIPs whose catchment reaches within 15 miles of the region edge, where supply beyond the box is missing.

| Specialty | Today (min) | Proposed urban / rural (min) | Basis | Rank agreement | ZIPs moved 15+ | Better / worse | Mean change, urban ZIPs | Mean change, rural ZIPs | Cut short by the region |
|---|---|---|---|---|---|---|---|---|---|
| Primary care / family doctor | 30 | 30 / 60 | observed travel | 0.72 | 151 of 368 | 217 / 94 | n/a (0) | -9.3 (368) | 42 |
| Pediatrics (children) | 30 | 30 / 60 | assumption | 0.76 | 63 of 368 | 166 / 40 | n/a (0) | -4.3 (368) | 42 |
| Women's health / OB-GYN | 60 | 30 / 60 | assumption | 1.00 | 0 of 368 | 0 / 0 | n/a (0) | 0.0 (368) | 42 |
| Mental health & counseling | 30 | 45 / 90 | observed travel | 0.58 | 191 of 368 | 257 / 80 | n/a (0) | -14.1 (368) | 65 |
| Dental | 30 | 30 / 60 | assumption | 0.76 | 132 of 368 | 216 / 74 | n/a (0) | -9.1 (368) | 42 |
| Eye care | 30 | 30 / 60 | assumption | 0.73 | 140 of 368 | 206 / 56 | n/a (0) | -12.1 (368) | 42 |
| Chiropractic | 30 | 30 / 60 | assumption | 0.71 | 148 of 368 | 215 / 51 | n/a (0) | -13.6 (368) | 42 |
| Physical & occupational therapy | 30 | 30 / 60 | assumption | 0.73 | 126 of 368 | 223 / 73 | n/a (0) | -9.9 (368) | 42 |
| Orthopedics & sports injury | 60 | 60 / 90 | observed travel | 0.84 | 135 of 368 | 210 / 52 | n/a (0) | -9.6 (368) | 65 |
| Heart / cardiology | 60 | 60 / 90 | observed travel | 0.87 | 89 of 368 | 186 / 51 | n/a (0) | -6.3 (368) | 65 |
| Skin / dermatology | 60 | 60 / 90 | assumption | 0.87 | 88 of 368 | 166 / 46 | n/a (0) | -5.4 (368) | 65 |
| Allergy & immunology | 60 | 60 / 90 | assumption | 0.80 | 60 of 368 | 123 / 20 | n/a (0) | -6.1 (368) | 65 |
| Lung, breathing & sleep | 60 | 60 / 90 | assumption | 0.86 | 109 of 368 | 189 / 51 | n/a (0) | -7.7 (368) | 65 |
| Digestive / gastroenterology | 60 | 60 / 90 | assumption | 0.86 | 67 of 368 | 159 / 34 | n/a (0) | -4.6 (368) | 65 |
| Kidney / nephrology | 60 | 60 / 90 | assumption | 0.84 | 65 of 368 | 194 / 53 | n/a (0) | -4.3 (368) | 65 |
| Diabetes & hormones | 60 | 60 / 90 | assumption | 0.85 | 87 of 368 | 187 / 34 | n/a (0) | -6.8 (368) | 65 |
| Cancer care / oncology | 90 | 90 / 180 | observed travel | 0.77 | 171 of 368 | 266 / 78 | n/a (0) | -9.6 (368) | 150 |
| Arthritis / rheumatology | 60 | 60 / 90 | observed travel | 0.87 | 87 of 368 | 151 / 36 | n/a (0) | -5.1 (368) | 65 |
| Brain & nerves / neurology | 60 | 60 / 90 | observed travel | 0.86 | 73 of 368 | 172 / 44 | n/a (0) | -5.5 (368) | 65 |
| Ear, nose & throat | 60 | 60 / 90 | assumption | 0.85 | 86 of 368 | 156 / 38 | n/a (0) | -6.6 (368) | 65 |
| Urology | 60 | 60 / 90 | assumption | 0.87 | 90 of 368 | 163 / 33 | n/a (0) | -7.3 (368) | 65 |
| Foot & ankle / podiatry | 60 | 60 / 90 | assumption | 0.85 | 69 of 368 | 209 / 65 | n/a (0) | -4.2 (368) | 65 |
| Pain management | 60 | 60 / 90 | assumption | 0.87 | 62 of 368 | 165 / 44 | n/a (0) | -5.0 (368) | 65 |
| Plastic & reconstructive surgery | 90 | 90 / 120 | assumption | 0.93 | 53 of 368 | 172 / 59 | n/a (0) | -4.4 (368) | 101 |
| Speech & language therapy | 30 | 30 / 60 | assumption | 0.76 | 104 of 368 | 183 / 64 | n/a (0) | -5.7 (368) | 42 |
| Nutrition & dietitian | 30 | 30 / 60 | assumption | 0.74 | 154 of 368 | 193 / 52 | n/a (0) | -12.4 (368) | 42 |
| Acupuncture, massage & naturopathy | 30 | 30 / 60 | assumption | 0.79 | 139 of 368 | 188 / 52 | n/a (0) | -12.5 (368) | 42 |
| Urgent care & emergency | 30 | 30 / 60 | assumption | 0.66 | 199 of 368 | 212 / 59 | n/a (0) | -17.9 (368) | 42 |
| Imaging & lab | 60 | 30 / 60 | assumption | 1.00 | 0 of 368 | 3 / 0 | n/a (0) | -0.0 (368) | 42 |
| Pharmacy | 30 | 30 / 60 | assumption | 0.72 | 168 of 368 | 218 / 87 | n/a (0) | -11.5 (368) | 42 |
| Home health & in-home care | 30 | unchanged (service area method pending) | clinician travels to patient | 1.00 | 0 of 368 | 0 / 0 | n/a (0) | 0.0 (368) | 23 |
| Nursing & assisted living | 60 | 60 / 90 | assumption | 0.76 | 151 of 368 | 213 / 119 | n/a (0) | -4.0 (368) | 65 |
| Medical equipment & supplies | 60 | 60 / 90 | assumption | 0.85 | 115 of 368 | 231 / 85 | n/a (0) | -6.2 (368) | 65 |
| Hearing & audiology | 60 | 30 / 60 | assumption | 1.00 | 0 of 368 | 0 / 0 | n/a (0) | 0.0 (368) | 42 |
| Behavior therapy (ABA) | 30 | 30 / 60 | assumption | 0.68 | 2 of 368 | 111 / 23 | n/a (0) | -1.1 (368) | 42 |
| Care coordination & community health | 30 | 30 / 60 | assumption | 0.72 | 27 of 368 | 191 / 48 | n/a (0) | -3.1 (368) | 42 |
| General surgery | 60 | 60 / 90 | assumption | 0.85 | 117 of 368 | 212 / 83 | n/a (0) | -6.2 (368) | 65 |
| Infectious disease | 90 | 90 / 120 | assumption | 0.91 | 30 of 368 | 169 / 58 | n/a (0) | -2.5 (368) | 101 |
| Genetics & genetic counseling | 90 | 90 / 120 | assumption | 0.88 | 46 of 368 | 152 / 25 | n/a (0) | -6.4 (368) | 101 |
| Hospice & palliative care | 60 | unchanged (service area method pending) | clinician travels to patient | 1.00 | 0 of 368 | 0 / 0 | n/a (0) | 0.0 (368) | 42 |

"Observed travel" rows rest on claims-based travel studies (primary care, mental health, cardiology and orthopedics by diagnosis proxy, neurology, rheumatology, oncology); every other pair is a stated assumption, kept in step with CMS's Medicare Advantage limits for the same specialty. Home health and hospice are not rescored: the clinician travels to the patient, so a catchment around the office is the wrong measure, and a service-area method needs CMS's agency ZIP data first.

## B. Primary care against county preventable hospital stays

Unit: Montana counties (adult-weighted mean of their ZIPs' primary care access, per 1,000 adults) against County Health Rankings' preventable hospital stays per 100,000 Medicare enrollees. More access should mean fewer stays, so a **negative** rho is the expected direction. Partial rho controls (on ranks) for county adults (log), adult-weighted median household income, share aged 65+ and drive minutes to the nearest Medicare hospital. Counties are split in two by a hash of the FIPS code: the cut-off is chosen on half A and read on half B.

| Cut-off (min) | Counties | Rho | 95% CI | p | Partial rho | Half A rho (n) | Half B rho (n) |
|---|---|---|---|---|---|---|---|
| 20 (one cut-off) | 49 | 0.37 | 0.09 to 0.60 | 0.008 | 0.31 | -0.02 (25) | 0.65 (24) |
| 30 (one cut-off) (today) | 49 | 0.36 | 0.08 to 0.59 | 0.010 | 0.29 | -0.02 (25) | 0.61 (24) |
| 45 (one cut-off) | 49 | 0.34 | 0.06 to 0.58 | 0.016 | 0.26 | 0.02 (25) | 0.58 (24) |
| 60 (one cut-off) | 49 | 0.32 | 0.04 to 0.56 | 0.024 | 0.27 | 0.14 (25) | 0.46 (24) |
| 90 (one cut-off) | 49 | 0.31 | 0.02 to 0.55 | 0.031 | 0.31 | 0.11 (25) | 0.38 (24) |
| 20 urban / 45 rural | 49 | 0.34 | 0.06 to 0.58 | 0.016 | 0.26 | 0.02 (25) | 0.58 (24) |
| 30 urban / 45 rural | 49 | 0.34 | 0.06 to 0.58 | 0.016 | 0.26 | 0.02 (25) | 0.58 (24) |
| 30 urban / 60 rural (proposed) | 49 | 0.32 | 0.04 to 0.56 | 0.024 | 0.27 | 0.14 (25) | 0.46 (24) |
| 30 urban / 90 rural | 49 | 0.32 | 0.04 to 0.56 | 0.023 | 0.34 | 0.11 (25) | 0.39 (24) |
| 45 urban / 90 rural | 49 | 0.32 | 0.04 to 0.56 | 0.023 | 0.34 | 0.11 (25) | 0.39 (24) |

Chosen on half A: **30 (one cut-off)** (half A rho -0.02); on the held-out half B it reads 0.61. Today's single 30 minutes reads 0.61 on half B, the proposed 30 / 60 reads 0.46.

With about 49 counties, a difference in rho under about 0.2 is within noise; read the table for direction, not ranking.

## Reading this

- Part A shows how far the scores would move; Part B shows whether the change tracks a hospital outcome better. Only primary care can be judged that way here.
- Every other specialty would show "not outcome-tested" rather than a weight set from a primary-care outcome.
- Nothing here changes the live score. Adopting the cut-offs is a separate decision, made after this table is reviewed.
