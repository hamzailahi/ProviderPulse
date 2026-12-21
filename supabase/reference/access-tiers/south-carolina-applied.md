# Urban and rural cut-offs applied: South Carolina

Run 2026-12-21 by scripts/access-tiers.mjs (tiered_apply mode of access-dry-run.yml). The committed state reports in supabase/reference/access-e2sfca/ were not touched.

## Region

- ZIPs in the region: 2,202; in South Carolina: 422, of them rural (main county Micro, Rural or CEAC in CMS's 2026 network adequacy file): 159; county type unknown (kept on the urban cut-off): 0
- Rows prepared for access_e2sfca (ZIP x specialty): 16,880

## Cut-offs stored

Access factor change against today's single cut-off on the same region (negative = better access). Only the six travel-backed specialties change.

| Specialty | Cut-off (min) | Basis | ZIPs stored | Mean change, urban ZIPs | Mean change, rural ZIPs |
|---|---|---|---|---|---|
| Primary care / family doctor | 30 urban / 60 rural | observed travel, not outcome-tested | 422 | +6.9 (263) | -30.8 (159) |
| Pediatrics (children) | 30 | single cut-off (unchanged) | 422 | 0 | 0 |
| Women's health / OB-GYN | 60 | single cut-off (unchanged) | 422 | 0 | 0 |
| Mental health & counseling | 45 urban / 90 rural | observed travel, not outcome-tested | 422 | +4.9 (263) | -38.8 (159) |
| Dental | 30 | single cut-off (unchanged) | 422 | 0 | 0 |
| Eye care | 30 | single cut-off (unchanged) | 422 | 0 | 0 |
| Chiropractic | 30 | single cut-off (unchanged) | 422 | 0 | 0 |
| Physical & occupational therapy | 30 | single cut-off (unchanged) | 422 | 0 | 0 |
| Orthopedics & sports injury | 60 urban / 90 rural | observed travel, not outcome-tested | 422 | +6.7 (263) | -34.4 (159) |
| Heart / cardiology | 60 urban / 90 rural | observed travel, not outcome-tested | 422 | +5.1 (263) | -27.0 (159) |
| Skin / dermatology | 60 | single cut-off (unchanged) | 422 | 0 | 0 |
| Allergy & immunology | 60 | single cut-off (unchanged) | 422 | 0 | 0 |
| Lung, breathing & sleep | 60 | single cut-off (unchanged) | 422 | 0 | 0 |
| Digestive / gastroenterology | 60 | single cut-off (unchanged) | 422 | 0 | 0 |
| Kidney / nephrology | 60 | single cut-off (unchanged) | 422 | 0 | 0 |
| Diabetes & hormones | 60 | single cut-off (unchanged) | 422 | 0 | 0 |
| Cancer care / oncology | 90 | single cut-off (unchanged) | 422 | 0 | 0 |
| Arthritis / rheumatology | 60 urban / 90 rural | observed travel, not outcome-tested | 422 | +4.7 (263) | -25.3 (159) |
| Brain & nerves / neurology | 60 urban / 90 rural | observed travel, not outcome-tested | 422 | +3.6 (263) | -19.4 (159) |
| Ear, nose & throat | 60 | single cut-off (unchanged) | 422 | 0 | 0 |
| Urology | 60 | single cut-off (unchanged) | 422 | 0 | 0 |
| Foot & ankle / podiatry | 60 | single cut-off (unchanged) | 422 | 0 | 0 |
| Pain management | 60 | single cut-off (unchanged) | 422 | 0 | 0 |
| Plastic & reconstructive surgery | 90 | single cut-off (unchanged) | 422 | 0 | 0 |
| Speech & language therapy | 30 | single cut-off (unchanged) | 422 | 0 | 0 |
| Nutrition & dietitian | 30 | single cut-off (unchanged) | 422 | 0 | 0 |
| Acupuncture, massage & naturopathy | 30 | single cut-off (unchanged) | 422 | 0 | 0 |
| Urgent care & emergency | 30 | single cut-off (unchanged) | 422 | 0 | 0 |
| Imaging & lab | 60 | single cut-off (unchanged) | 422 | 0 | 0 |
| Pharmacy | 30 | single cut-off (unchanged) | 422 | 0 | 0 |
| Home health & in-home care | 30 | single cut-off (unchanged) | 422 | 0 | 0 |
| Nursing & assisted living | 60 | single cut-off (unchanged) | 422 | 0 | 0 |
| Medical equipment & supplies | 60 | single cut-off (unchanged) | 422 | 0 | 0 |
| Hearing & audiology | 60 | single cut-off (unchanged) | 422 | 0 | 0 |
| Behavior therapy (ABA) | 30 | single cut-off (unchanged) | 422 | 0 | 0 |
| Care coordination & community health | 30 | single cut-off (unchanged) | 422 | 0 | 0 |
| General surgery | 60 | single cut-off (unchanged) | 422 | 0 | 0 |
| Infectious disease | 90 | single cut-off (unchanged) | 422 | 0 | 0 |
| Genetics & genetic counseling | 90 | single cut-off (unchanged) | 422 | 0 | 0 |
| Hospice & palliative care | 60 | single cut-off (unchanged) | 422 | 0 | 0 |

## Applied 2026-12-21

- 16880 rows (ZIP x specialty) stored in access_e2sfca for SC.
