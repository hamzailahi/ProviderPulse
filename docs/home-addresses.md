# Home addresses: the rule, the evidence and the numbers

Method and results of the read-only dry run of 2026-12-28. Counts only. The rule itself
is in `docs/SECURITY.md`; the code is `scripts/address-rule.py` and migration 072.

## What counts as evidence of a workplace

Addresses are compared as ZIP plus street, without the unit. One is enough:

1. It is on Medicare's list of hospitals, nursing homes or dialysis centers.
2. An organization of a kind that cannot be a home is there, such as a pharmacy or hospital.
3. Three or more clinicians there with different surnames share one phone.
4. Three or more, with different surnames, see Medicare patients there for one group.
5. Three or more, with different surnames, are there and nobody gave a unit number.
6. Somebody there gave a suite number.
7. The practice confirmed it in the portal.

Only 1 and 7 hold where a fifth or more of the listings gave an apartment number. A listing with
an apartment number is a likely home whatever else is there, and so is a unit number
with no evidence. The rest is unknown, and unknown is hidden.

Tried and rejected, with the share that turned out to be houses: belonging to a Medicare
group (27 to 32%), an organization NPI alone (28 to 32%), two people with different
surnames (8 to 10%), two sharing a phone (6 to 8%).

## Counts

| Table | Rows | Workplace | Likely home | Unknown |
|---|---|---|---|---|
| Organizations (`clinics`) | 2,005,446 | 1,303,579 | 36,716 | 665,151 |
| People (`provider_individuals`) | 7,590,734 | 5,971,469 | 162,642 | 1,456,623 |
| Their older registry address (`nppes_` columns) | 138,120 | 120,324 | 1,884 | 15,912 |
| Second offices | 1,164,834 | 1,009,576 | 15,308 | 139,950 |
| Medicare offices | 1,002,632 | 954,241 | 776 | 47,615 |

Claimed listings and their locations could not be read with the public key, so they
are not in the table. The rows in doubt are 1,829,014 different addresses, 1,696,836 of
them in the two main tables.

## By specialty and state (percent)

| Specialty | Listings | Workplace | Likely home | Unknown |
|---|---|---|---|---|
| Nursing & assisted living | 100,457 | 49.5 | 1.8 | 48.7 |
| Medical equipment & supplies | 93,768 | 52.3 | 2.7 | 45.0 |
| Home health & in-home care | 420,716 | 49.8 | 6.5 | 43.7 |
| Chiropractic | 167,328 | 58.6 | 0.9 | 40.5 |
| Other health services | 145,008 | 60.4 | 3.5 | 36.1 |
| Acupuncture, massage & naturopathy | 136,993 | 59.6 | 4.4 | 35.9 |
| Nutrition & dietitian | 88,930 | 60.5 | 5.4 | 34.1 |
| Nursing (RN, LPN) | 370,212 | 62.8 | 3.4 | 33.8 |
| Speech & language therapy | 239,752 | 65.1 | 2.4 | 32.4 |
| Dental | 436,452 | 69.0 | 0.9 | 30.1 |
| Women's health / OB-GYN | 150,680 | 72.1 | 3.1 | 24.8 |
| Foot & ankle / podiatry | 41,738 | 74.4 | 0.8 | 24.8 |
| Orthopedics & sports injury | 109,814 | 73.9 | 1.9 | 24.2 |
| Eye care | 172,046 | 76.7 | 0.5 | 22.9 |
| Physical & occupational therapy | 733,766 | 75.2 | 1.9 | 22.9 |
| Hearing & audiology | 52,054 | 76.5 | 0.9 | 22.6 |
| Mental health & counseling | 1,950,644 | 76.0 | 2.3 | 21.7 |
| Hospice & palliative care | 23,429 | 77.8 | 0.8 | 21.3 |
| Pediatrics (children) | 304,446 | 80.6 | 1.1 | 18.3 |
| Imaging & lab | 146,137 | 81.0 | 0.9 | 18.0 |
| Care coordination & community health | 432,710 | 81.1 | 2.5 | 16.5 |
| Lung, breathing & sleep | 37,878 | 83.7 | 0.9 | 15.5 |
| Primary care / family doctor | 1,276,529 | 85.0 | 0.7 | 14.2 |
| Pain management | 24,367 | 85.9 | 0.5 | 13.6 |
| Allergy & immunology | 9,078 | 87.1 | 0.4 | 12.5 |
| General surgery | 103,781 | 86.8 | 0.9 | 12.3 |
| Behavior therapy (ABA) | 764,129 | 84.5 | 3.3 | 12.2 |
| Plastic & reconstructive surgery | 18,820 | 87.4 | 0.4 | 12.2 |
| Pharmacy | 451,025 | 87.4 | 0.8 | 11.8 |
| Skin / dermatology | 27,232 | 88.7 | 0.4 | 10.9 |
| Genetics & genetic counseling | 9,184 | 88.3 | 0.9 | 10.8 |
| Brain & nerves / neurology | 63,954 | 89.0 | 0.5 | 10.4 |
| Infectious disease | 15,000 | 90.4 | 0.3 | 9.4 |
| Ear, nose & throat | 19,675 | 90.7 | 0.3 | 9.1 |
| Diabetes & hormones | 17,868 | 90.6 | 0.3 | 9.0 |
| Urology | 21,916 | 91.0 | 0.2 | 8.8 |
| Heart / cardiology | 73,564 | 91.1 | 0.3 | 8.7 |
| Physician assistant | 229,804 | 90.9 | 0.8 | 8.3 |
| Cancer care / oncology | 47,011 | 91.7 | 0.3 | 8.1 |
| Arthritis / rheumatology | 11,038 | 91.7 | 0.2 | 8.1 |
| Hospital-based clinicians | 273,280 | 91.3 | 0.7 | 8.0 |
| Urgent care & emergency | 134,845 | 91.6 | 0.7 | 7.6 |
| Digestive / gastroenterology | 33,913 | 92.7 | 0.2 | 7.1 |
| Kidney / nephrology | 30,795 | 93.9 | 0.3 | 5.8 |
| no specialty | 546,630 | 65.3 | 2.8 | 31.9 |

| State | Listings | Workplace | Likely home | Unknown |
|---|---|---|---|---|
| AE | 3,331 | 50.3 | 2.6 | 47.1 |
| AK | 37,178 | 80.9 | 1.2 | 17.9 |
| AL | 96,304 | 75.4 | 0.9 | 23.7 |
| AP | 2,512 | 47.9 | 2.8 | 49.3 |
| AR | 88,108 | 81.4 | 0.5 | 18.1 |
| AZ | 180,269 | 77.9 | 1.7 | 20.4 |
| BA | 827 | 7.1 | 0.0 | 92.9 |
| CA | 1,214,757 | 82.8 | 2.0 | 15.2 |
| CO | 202,434 | 78.5 | 2.7 | 18.8 |
| CT | 106,385 | 77.8 | 1.6 | 20.6 |
| DC | 52,953 | 72.3 | 10.6 | 17.1 |
| DE | 28,481 | 77.1 | 1.2 | 21.7 |
| FL | 667,210 | 67.9 | 4.2 | 27.9 |
| GA | 235,314 | 73.5 | 1.4 | 25.1 |
| GU | 1,381 | 73.0 | 0.9 | 26.1 |
| HI | 42,488 | 78.0 | 3.7 | 18.3 |
| IA | 67,123 | 77.3 | 0.9 | 21.8 |
| ID | 47,688 | 75.8 | 0.9 | 23.3 |
| IL | 322,437 | 74.8 | 2.3 | 23.0 |
| IN | 158,576 | 78.6 | 0.9 | 20.6 |
| KS | 73,886 | 77.9 | 0.7 | 21.4 |
| KY | 114,642 | 79.2 | 0.8 | 20.0 |
| LA | 127,097 | 73.9 | 1.0 | 25.1 |
| MA | 261,602 | 79.1 | 2.2 | 18.7 |
| MD | 221,318 | 75.6 | 3.2 | 21.3 |
| ME | 44,015 | 75.2 | 1.4 | 23.4 |
| MI | 363,524 | 80.2 | 0.9 | 18.9 |
| MN | 170,480 | 81.3 | 1.5 | 17.3 |
| MO | 149,779 | 76.8 | 0.8 | 22.4 |
| MS | 58,639 | 73.3 | 0.7 | 26.0 |
| MT | 31,041 | 74.8 | 1.4 | 23.8 |
| NC | 283,130 | 74.7 | 1.3 | 24.0 |
| ND | 28,160 | 75.6 | 4.0 | 20.4 |
| NE | 96,169 | 72.2 | 3.0 | 24.8 |
| NH | 41,134 | 80.2 | 1.8 | 18.0 |
| NJ | 239,433 | 68.3 | 2.4 | 29.3 |
| NM | 71,420 | 76.4 | 1.4 | 22.2 |
| NV | 125,855 | 80.5 | 2.9 | 16.6 |
| NY | 663,005 | 68.6 | 4.0 | 27.4 |
| OH | 413,077 | 71.8 | 1.8 | 26.3 |
| OK | 119,107 | 75.2 | 1.2 | 23.7 |
| OR | 153,221 | 81.7 | 1.3 | 17.0 |
| PA | 336,833 | 76.6 | 1.0 | 22.4 |
| PR | 58,667 | 34.7 | 1.2 | 64.1 |
| RI | 32,498 | 79.4 | 1.4 | 19.2 |
| SC | 118,398 | 75.2 | 1.3 | 23.5 |
| SD | 23,881 | 79.7 | 0.6 | 19.6 |
| TN | 163,394 | 80.2 | 0.9 | 18.9 |
| TX | 620,978 | 74.7 | 2.1 | 23.2 |
| UT | 98,333 | 84.0 | 0.9 | 15.1 |
| VA | 204,995 | 75.5 | 1.8 | 22.7 |
| VI | 1,361 | 59.3 | 1.2 | 39.5 |
| VT | 19,805 | 74.9 | 1.3 | 23.8 |
| WA | 248,006 | 80.9 | 1.9 | 17.2 |
| WI | 146,610 | 77.3 | 1.4 | 21.3 |
| WV | 94,612 | 69.2 | 1.5 | 29.4 |
| WY | 19,074 | 71.3 | 1.1 | 27.6 |

## What a patient would see

9,989 searches were simulated (250 ZIPs, 44 specialties, 10 miles, nearest first, which
is close to the site's order but not the same). 23.5% of all results lose their street,
26.4% of the first 25 and 30.4% of the first 10. The site then moves hidden listings
down slightly, so a real first page loses fewer.

## How often it is wrong

- **By hand, 200 listings.** Of 100 shown, none looked like a home and 2 were mailbox or
  virtual offices. Of 100 hidden, 29 were clearly workplaces, 13 could not be told, and
  58 were homes or looked like one.
- **Against building maps, 15,383 addresses in 220 random areas.** About 5.0% of shown addresses
  sit on a single-family house, against 6.7% for Medicare's own hospitals, nursing homes and dialysis centers,
  so that is the map's own error. Of hidden ones, 26.8% do.

## A paid check for the unknowns

Not bought, and no address was sent. Figures were gathered from public pages and some
are second-hand: the vendors' own pages could not all be opened.

- Smarty's yearly plan for 2,000,000 lookups is listed at $4,980 and includes the Postal
  Service's residential flag. Its pages disagree on whether results may be kept after
  the plan ends, so get that in writing first.
- The Postal Service sells the flag at $600 to $720 a year, for addresses that
  another product has already standardized.

A residential flag alone does not prove a home: a small practice can be in a house.
