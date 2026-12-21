# Urban and rural cut-offs applied: Pennsylvania

Run 2026-12-21 by scripts/access-tiers.mjs (tiered_apply mode of access-dry-run.yml). The committed state reports in supabase/reference/access-e2sfca/ were not touched.

## Region

- ZIPs in the region: 5,968; in Pennsylvania: 1,820, of them rural (main county Micro, Rural or CEAC in CMS's 2026 network adequacy file): 533; county type unknown (kept on the urban cut-off): 3
- Rows prepared for access_e2sfca (ZIP x specialty): 72,800

## Cut-offs stored

Access factor change against today's single cut-off on the same region (negative = better access). Only the six travel-backed specialties change.

| Specialty | Cut-off (min) | Basis | ZIPs stored | Mean change, urban ZIPs | Mean change, rural ZIPs |
|---|---|---|---|---|---|
| Primary care / family doctor | 30 urban / 60 rural | observed travel, not outcome-tested | 1820 | +3.5 (1287) | -25.2 (533) |
| Pediatrics (children) | 30 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Women's health / OB-GYN | 60 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Mental health & counseling | 45 urban / 90 rural | observed travel, not outcome-tested | 1820 | +1.0 (1287) | -32.9 (533) |
| Dental | 30 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Eye care | 30 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Chiropractic | 30 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Physical & occupational therapy | 30 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Orthopedics & sports injury | 60 urban / 90 rural | observed travel, not outcome-tested | 1820 | +4.3 (1287) | -26.5 (533) |
| Heart / cardiology | 60 urban / 90 rural | observed travel, not outcome-tested | 1820 | +3.0 (1287) | -19.3 (533) |
| Skin / dermatology | 60 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Allergy & immunology | 60 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Lung, breathing & sleep | 60 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Digestive / gastroenterology | 60 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Kidney / nephrology | 60 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Diabetes & hormones | 60 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Cancer care / oncology | 90 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Arthritis / rheumatology | 60 urban / 90 rural | observed travel, not outcome-tested | 1820 | +2.7 (1287) | -19.2 (533) |
| Brain & nerves / neurology | 60 urban / 90 rural | observed travel, not outcome-tested | 1820 | +2.5 (1287) | -15.7 (533) |
| Ear, nose & throat | 60 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Urology | 60 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Foot & ankle / podiatry | 60 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Pain management | 60 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Plastic & reconstructive surgery | 90 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Speech & language therapy | 30 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Nutrition & dietitian | 30 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Acupuncture, massage & naturopathy | 30 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Urgent care & emergency | 30 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Imaging & lab | 60 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Pharmacy | 30 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Home health & in-home care | 30 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Nursing & assisted living | 60 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Medical equipment & supplies | 60 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Hearing & audiology | 60 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Behavior therapy (ABA) | 30 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Care coordination & community health | 30 | single cut-off (unchanged) | 1820 | 0 | 0 |
| General surgery | 60 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Infectious disease | 90 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Genetics & genetic counseling | 90 | single cut-off (unchanged) | 1820 | 0 | 0 |
| Hospice & palliative care | 60 | single cut-off (unchanged) | 1820 | 0 | 0 |

## Applied 2026-12-21

- 72800 rows (ZIP x specialty) stored in access_e2sfca for PA.
