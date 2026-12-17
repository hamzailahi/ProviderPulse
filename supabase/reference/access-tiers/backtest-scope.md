# Back-test scope: which live weights rest on preventable hospital stays

Written 2026-12-17 by scripts/backtest-scope.mjs from the tables in v2/assets/market-model.js. Nothing live changed.

Today each specialty's **access** and **need** weights are set by how well that part alone tracked county preventable hospital stays in the national back-test (rho 0.15+ full, 0.05 to 0.15 half, under 0.05 none), and a specialty whose combined score ran under 0.10 is marked unvalidated (a caveat and lower confidence). **Pay** weights come from a different test (new clinicians setting up) and are not affected here.

The evidence brief of 2026-12-17 points out that preventable hospital stays are mostly a primary care outcome. Using them to switch off access for cardiology or neurology treats "this outcome does not measure it" as "it does not matter". Under a primary-care-only rule, every other specialty would be **not outcome-tested**: full weights, as the model already does for any specialty with no test, and no unvalidated caveat. Primary care keeps its tested weights until the two-cut-off back-test says otherwise.

- Specialties scored: 40
- Access weight today: 13 full, 7 half, 20 none
- Need weight today: 34 full, 2 half, 4 none
- Marked unvalidated today: 5
- Would change under the primary-care-only rule: 26
- Primary care today: access none, need full. Its access weight is the open question the Tennessee back-test speaks to.

| Specialty | Access today | Access, primary-care-only rule | Need today | Need, rule | Unvalidated today | Unvalidated, rule | Back-test row today (counties, score rho, HPSA rho, verdict) |
|---|---|---|---|---|---|---|---|
| Primary care / family doctor | none | none | full | full |  |  | 2874, 0.28, 0.17, 1 |
| Pediatrics (children) | full | full | full | full |  |  | none |
| Women's health / OB-GYN | full | full | full | full |  |  | none |
| Mental health & counseling | full | full | full | full |  |  | 2874, 0.31, 0.06, 1 |
| Dental | full | full | full | full |  |  | 2978, 0.43, 0.13, 1 |
| Eye care | half | full | full | full |  |  | 2874, 0.31, 0.17, 1 |
| Chiropractic | full | full | full | full |  |  | 2874, 0.34, 0.17, 1 |
| Physical & occupational therapy | full | full | full | full |  |  | 2874, 0.27, 0.17, 1 |
| Orthopedics & sports injury | half | full | full | full |  |  | 2874, 0.23, 0.17, 1 |
| Heart / cardiology | none | full | full | full |  |  | 2874, 0.16, 0.17, 0 |
| Skin / dermatology | full | full | full | full |  |  | none |
| Allergy & immunology | none | full | half | full | yes |  | 2874, 0.07, 0.17, -1 |
| Lung, breathing & sleep | none | full | full | full |  |  | 2978, 0.21, 0.17, 0 |
| Digestive / gastroenterology | none | full | full | full |  |  | 2978, 0.2, 0.17, 0 |
| Kidney / nephrology | none | full | full | full |  |  | 2874, 0.14, 0.17, 0 |
| Diabetes & hormones | half | full | full | full |  |  | 2874, 0.3, 0.17, 1 |
| Cancer care / oncology | none | full | none | full | yes |  | 2874, -0.04, 0.17, -1 |
| Arthritis / rheumatology | none | full | full | full |  |  | 2874, 0.11, 0.17, -1 |
| Brain & nerves / neurology | none | full | full | full |  |  | 2874, 0.22, 0.17, 1 |
| Ear, nose & throat | none | full | half | full | yes |  | 2874, 0.05, 0.17, -1 |
| Urology | none | full | full | full |  |  | 2874, 0.22, 0.17, 1 |
| Foot & ankle / podiatry | half | full | full | full |  |  | 2874, 0.26, 0.17, 1 |
| Pain management | none | full | full | full |  |  | 2874, 0.12, 0.17, 0 |
| Plastic & reconstructive surgery | full | full | full | full |  |  | none |
| Speech & language therapy | none | full | full | full |  |  | 2874, 0.19, 0.17, 0 |
| Nutrition & dietitian | full | full | full | full |  |  | 2874, 0.33, 0.17, 1 |
| Acupuncture, massage & naturopathy | full | full | full | full |  |  | 2874, 0.37, 0.17, 1 |
| Urgent care & emergency | none | full | none | full | yes |  | 2874, -0.18, 0.17, -1 |
| Imaging & lab | none | full | none | full | yes |  | 2874, -0.05, 0.17, -1 |
| Pharmacy | none | full | full | full |  |  | 2874, 0.29, 0.17, 1 |
| Home health & in-home care | none | full | full | full |  |  | 2874, 0.17, 0.17, 0 |
| Nursing & assisted living | none | full | full | full |  |  | 2874, 0.24, 0.17, 1 |
| Medical equipment & supplies | none | full | full | full |  |  | 2874, 0.17, 0.17, 0 |
| Hearing & audiology | half | full | none | full |  |  | 2874, 0.12, 0.17, 0 |
| Behavior therapy (ABA) | full | full | full | full |  |  | none |
| Care coordination & community health | half | full | full | full |  |  | 2874, 0.23, 0.17, 1 |
| General surgery | half | full | full | full |  |  | 2874, 0.14, 0.17, 0 |
| Infectious disease | full | full | full | full |  |  | none |
| Genetics & genetic counseling | full | full | full | full |  |  | none |
| Hospice & palliative care | none | full | full | full |  |  | 2874, 0.1, 0.17, -1 |

## Reading this

- Restoring a weight is not proof it helps; it removes a penalty that rested on an outcome that does not measure the specialty. Insights would say "not outcome-tested" for these specialties instead of quoting a preventable-stays correlation.
- The stronger fix is a matching outcome per specialty (for example late-stage cancer diagnosis for oncology, or observed patient flows from Medicare claims), which needs data we do not hold yet.
- Adopting the rule is a separate decision; nothing here changes the live score.
