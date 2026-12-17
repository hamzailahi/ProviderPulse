# Two-tier catchments and the primary-care back-test: Tennessee

Run 2026-12-17 by scripts/access-tiers.mjs (tiers mode of access-dry-run.yml). Dry run: nothing in the database or on the site changed, and the committed state reports in supabase/reference/access-e2sfca/ were not touched.

Why: an evidence brief (2026-12-17) found that rural Medicare patients travel 1.5 to 2.5 times as far as urban ones at the median, and further in the tail, so one cut-off for everyone understates rural reach. This run measures what an urban and a rural cut-off would change, and tests primary care, the only specialty county preventable stays speak to, against a grid of cut-offs.

## Region and method

- ZIPs in the region: 4,269 (box -92.46, 33.24, -79.5, 38.42, wider than the live run's ~60-mile strip so the longer rural catchments are not cut off at the edge); in Tennessee: 621
- County type: CMS's 2026 network adequacy file, by each ZIP's main county (HUD, most homes). Rural = Micro, Rural or CEAC. Tennessee ZIPs rural: 328 of 621; county type unknown (kept on the urban cut-off): 1
- Both measures use the same car and walking groups (multi-mode E2SFCA, Gaussian decay) on the same region, so a difference is the cut-off alone. "Before" is today's single cut-off computed on this wider region, so it can differ slightly from the stored figure.
- Rank agreement leaves out ZIPs with implausible routing (5).

## A. What two cut-offs change, by specialty

Access factor: 100 = no supply, 50 = the national rate, 0 = twice it or more. A negative change is better access. "Cut short" counts ZIPs whose catchment reaches within 15 miles of the region edge, where supply beyond the box is missing.

| Specialty | Today (min) | Proposed urban / rural (min) | Basis | Rank agreement | ZIPs moved 15+ | Better / worse | Mean change, urban ZIPs | Mean change, rural ZIPs | Cut short by the region |
|---|---|---|---|---|---|---|---|---|---|
| Primary care / family doctor | 30 | 30 / 60 | observed travel | 0.53 | 256 of 621 | 286 / 322 | +8.3 (293) | -23.7 (328) | 0 |
| Pediatrics (children) | 30 | 30 / 60 | assumption | 0.65 | 85 of 621 | 292 / 301 | +4.5 (293) | -11.6 (328) | 0 |
| Women's health / OB-GYN | 60 | 30 / 60 | assumption | 0.65 | 209 of 621 | 365 / 211 | +7.4 (293) | -11.1 (328) | 0 |
| Mental health & counseling | 30 | 45 / 90 | observed travel | 0.30 | 252 of 621 | 400 / 209 | +5.6 (293) | -21.5 (328) | 0 |
| Dental | 30 | 30 / 60 | assumption | 0.59 | 176 of 621 | 289 / 316 | +6.2 (293) | -16.9 (328) | 0 |
| Eye care | 30 | 30 / 60 | assumption | 0.56 | 234 of 621 | 294 / 305 | +6.8 (293) | -21.8 (328) | 0 |
| Chiropractic | 30 | 30 / 60 | assumption | 0.62 | 172 of 621 | 293 / 302 | +5.5 (293) | -17.7 (328) | 0 |
| Physical & occupational therapy | 30 | 30 / 60 | assumption | 0.54 | 236 of 621 | 283 / 321 | +7.8 (293) | -21.4 (328) | 0 |
| Orthopedics & sports injury | 60 | 60 / 90 | observed travel | 0.65 | 171 of 621 | 302 / 316 | +6.2 (293) | -16.6 (328) | 0 |
| Heart / cardiology | 60 | 60 / 90 | observed travel | 0.75 | 164 of 621 | 300 / 312 | +5.4 (293) | -14.7 (328) | 0 |
| Skin / dermatology | 60 | 60 / 90 | assumption | 0.76 | 102 of 621 | 293 / 314 | +4.2 (293) | -11.0 (328) | 0 |
| Allergy & immunology | 60 | 60 / 90 | assumption | 0.81 | 127 of 621 | 287 / 309 | +4.8 (293) | -12.7 (328) | 0 |
| Lung, breathing & sleep | 60 | 60 / 90 | assumption | 0.68 | 206 of 621 | 297 / 301 | +6.4 (293) | -20.7 (328) | 0 |
| Digestive / gastroenterology | 60 | 60 / 90 | assumption | 0.74 | 124 of 621 | 293 / 312 | +4.6 (293) | -12.3 (328) | 0 |
| Kidney / nephrology | 60 | 60 / 90 | assumption | 0.71 | 205 of 621 | 306 / 312 | +6.5 (293) | -17.8 (328) | 0 |
| Diabetes & hormones | 60 | 60 / 90 | assumption | 0.79 | 74 of 621 | 277 / 305 | +3.0 (293) | -7.5 (328) | 0 |
| Cancer care / oncology | 90 | 90 / 180 | observed travel | -0.09 | 502 of 621 | 328 / 293 | +17.7 (293) | -41.3 (328) | 73 |
| Arthritis / rheumatology | 60 | 60 / 90 | observed travel | 0.87 | 78 of 621 | 265 / 273 | +3.7 (293) | -8.9 (328) | 0 |
| Brain & nerves / neurology | 60 | 60 / 90 | observed travel | 0.80 | 108 of 621 | 293 / 261 | +3.6 (293) | -13.4 (328) | 0 |
| Ear, nose & throat | 60 | 60 / 90 | assumption | 0.72 | 116 of 621 | 300 / 307 | +4.0 (293) | -12.3 (328) | 0 |
| Urology | 60 | 60 / 90 | assumption | 0.67 | 186 of 621 | 298 / 311 | +5.8 (293) | -16.8 (328) | 0 |
| Foot & ankle / podiatry | 60 | 60 / 90 | assumption | 0.60 | 128 of 621 | 297 / 321 | +4.4 (293) | -12.4 (328) | 0 |
| Pain management | 60 | 60 / 90 | assumption | 0.64 | 165 of 621 | 300 / 315 | +5.4 (293) | -15.1 (328) | 0 |
| Plastic & reconstructive surgery | 90 | 90 / 120 | assumption | 0.79 | 88 of 621 | 318 / 293 | +4.2 (293) | -10.6 (328) | 0 |
| Speech & language therapy | 30 | 30 / 60 | assumption | 0.62 | 173 of 621 | 292 / 307 | +5.8 (293) | -17.2 (328) | 0 |
| Nutrition & dietitian | 30 | 30 / 60 | assumption | 0.62 | 166 of 621 | 282 / 303 | +5.6 (293) | -15.5 (328) | 0 |
| Acupuncture, massage & naturopathy | 30 | 30 / 60 | assumption | 0.64 | 40 of 621 | 277 / 292 | +1.9 (293) | -5.6 (328) | 0 |
| Urgent care & emergency | 30 | 30 / 60 | assumption | 0.53 | 277 of 621 | 278 / 324 | +7.1 (293) | -20.6 (328) | 0 |
| Imaging & lab | 60 | 30 / 60 | assumption | 0.70 | 196 of 621 | 369 / 211 | +6.5 (293) | -8.7 (328) | 0 |
| Pharmacy | 30 | 30 / 60 | assumption | 0.51 | 281 of 621 | 281 / 327 | +9.4 (293) | -24.9 (328) | 0 |
| Home health & in-home care | 30 | unchanged (service area method pending) | clinician travels to patient | 1.00 | 0 of 621 | 0 / 0 | 0.0 (293) | 0.0 (328) | 0 |
| Nursing & assisted living | 60 | 60 / 90 | assumption | 0.58 | 215 of 621 | 317 / 300 | +7.7 (293) | -19.3 (328) | 0 |
| Medical equipment & supplies | 60 | 60 / 90 | assumption | 0.53 | 216 of 621 | 312 / 305 | +7.5 (293) | -20.2 (328) | 0 |
| Hearing & audiology | 60 | 30 / 60 | assumption | 0.68 | 238 of 621 | 353 / 213 | +9.8 (293) | -13.0 (328) | 0 |
| Behavior therapy (ABA) | 30 | 30 / 60 | assumption | 0.59 | 99 of 621 | 280 / 292 | +2.8 (293) | -10.1 (328) | 0 |
| Care coordination & community health | 30 | 30 / 60 | assumption | 0.65 | 182 of 621 | 286 / 294 | +6.3 (293) | -17.1 (328) | 0 |
| General surgery | 60 | 60 / 90 | assumption | 0.67 | 149 of 621 | 303 / 305 | +5.6 (293) | -15.5 (328) | 0 |
| Infectious disease | 90 | 90 / 120 | assumption | 0.78 | 47 of 621 | 296 / 308 | +3.7 (293) | -8.0 (328) | 0 |
| Genetics & genetic counseling | 90 | 90 / 120 | assumption | 0.91 | 66 of 621 | 250 / 268 | +3.1 (293) | -7.7 (328) | 0 |
| Hospice & palliative care | 60 | unchanged (service area method pending) | clinician travels to patient | 1.00 | 0 of 621 | 0 / 0 | 0.0 (293) | 0.0 (328) | 0 |

"Observed travel" rows rest on claims-based travel studies (primary care, mental health, cardiology and orthopedics by diagnosis proxy, neurology, rheumatology, oncology); every other pair is a stated assumption, kept in step with CMS's Medicare Advantage limits for the same specialty. Home health and hospice are not rescored: the clinician travels to the patient, so a catchment around the office is the wrong measure, and a service-area method needs CMS's agency ZIP data first.

## B. Primary care against county preventable hospital stays

Unit: Tennessee counties (adult-weighted mean of their ZIPs' primary care access, per 1,000 adults) against County Health Rankings' preventable hospital stays per 100,000 Medicare enrollees. More access should mean fewer stays, so a **negative** rho is the expected direction. Partial rho controls (on ranks) for county adults (log), adult-weighted median household income, share aged 65+ and drive minutes to the nearest Medicare hospital. Counties are split in two by a hash of the FIPS code: the cut-off is chosen on half A and read on half B.

| Cut-off (min) | Counties | Rho | 95% CI | p | Partial rho | Half A rho (n) | Half B rho (n) |
|---|---|---|---|---|---|---|---|
| 20 (one cut-off) | 95 | -0.07 | -0.27 to 0.13 | 0.506 | -0.13 | -0.14 (50) | 0.02 (45) |
| 30 (one cut-off) (today) | 95 | -0.04 | -0.24 to 0.16 | 0.675 | -0.12 | -0.06 (50) | -0.01 (45) |
| 45 (one cut-off) | 95 | -0.07 | -0.27 to 0.13 | 0.501 | -0.15 | -0.07 (50) | -0.06 (45) |
| 60 (one cut-off) | 95 | -0.12 | -0.32 to 0.08 | 0.230 | -0.20 | -0.07 (50) | -0.12 (45) |
| 90 (one cut-off) | 95 | -0.12 | -0.31 to 0.09 | 0.265 | -0.14 | 0.00 (50) | -0.18 (45) |
| 20 urban / 45 rural | 95 | -0.13 | -0.33 to 0.07 | 0.199 | -0.16 | -0.34 (50) | 0.02 (45) |
| 30 urban / 45 rural | 95 | -0.07 | -0.27 to 0.13 | 0.498 | -0.14 | -0.28 (50) | 0.08 (45) |
| 30 urban / 60 rural (proposed) | 95 | -0.13 | -0.32 to 0.08 | 0.215 | -0.16 | -0.30 (50) | 0.04 (45) |
| 30 urban / 90 rural | 95 | -0.09 | -0.28 to 0.12 | 0.398 | -0.12 | -0.23 (50) | 0.02 (45) |
| 45 urban / 90 rural | 95 | -0.12 | -0.32 to 0.08 | 0.231 | -0.15 | -0.27 (50) | -0.00 (45) |

Chosen on half A: **20 urban / 45 rural** (half A rho -0.34); on the held-out half B it reads 0.02. Today's single 30 minutes reads -0.01 on half B, the proposed 30 / 60 reads 0.04.

With about 95 counties, a difference in rho under about 0.2 is within noise; read the table for direction, not ranking.

## Reading this

- Part A shows how far the scores would move; Part B shows whether the change tracks a hospital outcome better. Only primary care can be judged that way here.
- Every other specialty would show "not outcome-tested" rather than a weight set from a primary-care outcome.
- Nothing here changes the live score. Adopting the cut-offs is a separate decision, made after this table is reviewed.
