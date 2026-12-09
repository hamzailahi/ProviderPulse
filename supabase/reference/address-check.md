# Clinician address check (dry run)

Run 2026-12-04 by scripts/address-check.mjs. Read only; nothing in the directory changed.

Our clinician listings (NPPES NPI-1) compared with CMS Doctors and Clinicians (Medicare enrollment), release 2026-10-30. Only Medicare-enrolled clinicians can be checked; absence from the CMS file never means inactive.

| Result | Clinicians | Share of all | Share of those in Medicare |
|---|---|---|---|
| confirmed zip | 973,125 | 12.9% | 59.3% |
| same state other zip | 528,011 | 7.0% | 32.2% |
| other state only | 119,743 | 1.6% | 7.3% |
| other state but nppes lists it | 19,104 | 0.3% | 1.2% |
| not in medicare file | 5,926,406 | 78.3% |  |

"other state only": every Medicare enrollment address is in a state our listing does not show, and NPPES lists no secondary site there. These are the likeliest moves.

## By listed state (other state only, share of those in Medicare)

| State | In Medicare | Other state only | Share |
|---|---|---|---|
| NY | 114,438 | 9,547 | 8.3% |
| PA | 75,489 | 6,965 | 9.2% |
| FL | 107,059 | 6,708 | 6.3% |
| CA | 146,315 | 6,566 | 4.5% |
| TX | 109,286 | 6,381 | 5.8% |
| IL | 65,033 | 5,192 | 8.0% |
| OH | 63,874 | 4,320 | 6.8% |
| MI | 57,117 | 3,855 | 6.7% |
| MA | 50,942 | 3,849 | 7.6% |
| VA | 40,678 | 3,733 | 9.2% |
| NJ | 48,136 | 3,678 | 7.6% |
| NC | 54,959 | 3,646 | 6.6% |
| MD | 33,202 | 3,375 | 10.2% |
| GA | 43,976 | 3,352 | 7.6% |
| MO | 31,121 | 2,831 | 9.1% |
| WA | 37,695 | 2,804 | 7.4% |
| TN | 35,276 | 2,794 | 7.9% |
| CO | 32,214 | 2,546 | 7.9% |
| AZ | 32,651 | 2,523 | 7.7% |
| MN | 39,314 | 2,253 | 5.7% |
| CT | 24,393 | 2,130 | 8.7% |
| SC | 24,553 | 2,070 | 8.4% |
| IN | 32,019 | 1,968 | 6.1% |
| WI | 33,860 | 1,913 | 5.6% |
| KY | 23,619 | 1,754 | 7.4% |
| OR | 22,437 | 1,687 | 7.5% |
| DC | 5,473 | 1,645 | 30.1% |
| LA | 21,233 | 1,476 | 7.0% |
| AL | 20,869 | 1,393 | 6.7% |
| NV | 12,083 | 1,185 | 9.8% |
| KS | 15,014 | 1,169 | 7.8% |
| IA | 16,209 | 1,169 | 7.2% |
| OK | 16,900 | 1,054 | 6.2% |
| UT | 14,264 | 1,038 | 7.3% |
| NM | 9,366 | 972 | 10.4% |
| MS | 12,083 | 930 | 7.7% |
| NH | 9,056 | 923 | 10.2% |
| RI | 7,601 | 917 | 12.1% |
| WV | 9,356 | 785 | 8.4% |
| AR | 13,340 | 772 | 5.8% |
| NE | 11,232 | 718 | 6.4% |
| DE | 5,966 | 698 | 11.7% |
| ME | 9,710 | 679 | 7.0% |
| ID | 9,125 | 584 | 6.4% |
| HI | 5,830 | 494 | 8.5% |
| ND | 5,297 | 486 | 9.2% |
| MT | 6,500 | 386 | 5.9% |
| SD | 5,591 | 371 | 6.6% |
| WY | 2,882 | 307 | 10.7% |
| VT | 4,105 | 295 | 7.2% |
| AK | 3,975 | 290 | 7.3% |
| PR | 6,485 | 256 | 3.9% |
| AE | 127 | 107 | 84.3% |
| AP | 93 | 80 | 86.0% |
| GU | 216 | 28 | 13.0% |
| VI | 189 | 20 | 10.6% |
| AA | 26 | 20 | 76.9% |
| PU | 18 | 8 | 44.4% |
| MP | 45 | 6 | 13.3% |
| JA | 4 | 4 | 100.0% |
| IS | 4 | 4 | 100.0% |
| WE | 3 | 3 | 100.0% |
| BA | 2 | 2 | 100.0% |
| YA | 2 | 2 | 100.0% |
| NA | 2 | 2 | 100.0% |
| RH | 3 | 2 | 66.7% |
| FR | 2 | 2 | 100.0% |
| AV | 1 | 1 | 100.0% |
| N/ | 1 | 1 | 100.0% |
| PN | 1 | 1 | 100.0% |
| AB | 3 | 1 | 33.3% |
| KU | 1 | 1 | 100.0% |
| US | 4 | 1 | 25.0% |
| PY | 1 | 1 | 100.0% |
| BE | 2 | 1 | 50.0% |
| HA | 1 | 1 | 100.0% |
| GR | 1 | 1 | 100.0% |
| KA | 1 | 1 | 100.0% |
| NO | 2 | 1 | 50.0% |
| RE | 1 | 1 | 100.0% |
| ST | 2 | 1 | 50.0% |
| TO | 1 | 1 | 100.0% |
| CL | 1 | 1 | 100.0% |
| PI | 1 | 1 | 100.0% |
| LU | 1 | 1 | 100.0% |
| RA | 1 | 1 | 100.0% |
| VE | 1 | 1 | 100.0% |
| UP | 1 | 1 | 100.0% |
| SO | 0 | 0 | n/a |
| TU | 1 | 0 | 0.0% |
| SA | 2 | 0 | 0.0% |
| AM | 4 | 0 | 0.0% |
| TA | 0 | 0 | n/a |
| AS | 5 | 0 | 0.0% |
| GE | 0 | 0 | n/a |
| LO | 0 | 0 | n/a |
| SI | 0 | 0 | n/a |
| DI | 0 | 0 | n/a |
| CH | 0 | 0 | n/a |
| CE | 0 | 0 | n/a |
| CU | 0 | 0 | n/a |
| CI | 0 | 0 | n/a |
| NS | 0 | 0 | n/a |
| NI | 0 | 0 | n/a |
| BU | 0 | 0 | n/a |
| KE | 0 | 0 | n/a |
| SE | 0 | 0 | n/a |
| NU | 0 | 0 | n/a |
| ES | 0 | 0 | n/a |
| KW | 0 | 0 | n/a |
| GY | 0 | 0 | n/a |
| BI | 0 | 0 | n/a |
| TH | 0 | 0 | n/a |
| AN | 0 | 0 | n/a |
| TE | 2 | 0 | 0.0% |
| KI | 0 | 0 | n/a |
| DU | 0 | 0 | n/a |
| PH | 0 | 0 | n/a |
| WC | 0 | 0 | n/a |
| LS | 0 | 0 | n/a |
| AT | 0 | 0 | n/a |
| UN | 0 | 0 | n/a |
| PE | 0 | 0 | n/a |
| RO | 0 | 0 | n/a |
| IO | 1 | 0 | 0.0% |
| RM | 0 | 0 | n/a |
| FM | 1 | 0 | 0.0% |
| FO | 1 | 0 | 0.0% |
| FE | 0 | 0 | n/a |
| FU | 0 | 0 | n/a |
| HY | 0 | 0 | n/a |
| ZZ | 0 | 0 | n/a |
| OA | 0 | 0 | n/a |
| TI | 0 | 0 | n/a |
| MX | 0 | 0 | n/a |
| EO | 0 | 0 | n/a |
| IW | 0 | 0 | n/a |
| SU | 0 | 0 | n/a |
| EA | 0 | 0 | n/a |
| FP | 0 | 0 | n/a |
| YO | 0 | 0 | n/a |
| OS | 0 | 0 | n/a |
| KO | 0 | 0 | n/a |
| HE | 0 | 0 | n/a |
| SP | 0 | 0 | n/a |
| EG | 0 | 0 | n/a |
| IT | 0 | 0 | n/a |
| CR | 0 | 0 | n/a |
| UK | 0 | 0 | n/a |
| UA | 0 | 0 | n/a |
| U. | 0 | 0 | n/a |
| JE | 0 | 0 | n/a |
| -- | 0 | 0 | n/a |
| CN | 0 | 0 | n/a |
| JP | 0 | 0 | n/a |
| AF | 0 | 0 | n/a |
| LB | 0 | 0 | n/a |
| BC | 0 | 0 | n/a |
| BO | 0 | 0 | n/a |
| NR | 0 | 0 | n/a |
| ER | 0 | 0 | n/a |
| EU | 0 | 0 | n/a |
| P. | 0 | 0 | n/a |
| A. | 0 | 0 | n/a |
| DO | 0 | 0 | n/a |
| LI | 0 | 0 | n/a |
| SW | 0 | 0 | n/a |
| RL | 0 | 0 | n/a |
| QU | 0 | 0 | n/a |
| GT | 0 | 0 | n/a |
| AH | 0 | 0 | n/a |
| 70 | 0 | 0 | n/a |
| ZA | 0 | 0 | n/a |
| SH | 0 | 0 | n/a |
| ON | 0 | 0 | n/a |
| RS | 0 | 0 | n/a |
| D. | 0 | 0 | n/a |
| S | 0 | 0 | n/a |
| BW | 0 | 0 | n/a |
| KR | 0 | 0 | n/a |
| XI | 0 | 0 | n/a |
| RJ | 0 | 0 | n/a |
| B. | 0 | 0 | n/a |
| DH | 0 | 0 | n/a |
| EH | 0 | 0 | n/a |
| VO | 0 | 0 | n/a |
| GI | 0 | 0 | n/a |
| (M | 0 | 0 | n/a |
| KH | 0 | 0 | n/a |
| VR | 0 | 0 | n/a |
| GO | 0 | 0 | n/a |
| JO | 0 | 0 | n/a |
| IR | 0 | 0 | n/a |
| IB | 0 | 0 | n/a |
| PL | 0 | 0 | n/a |
| BR | 0 | 0 | n/a |
| AO | 0 | 0 | n/a |
| PO | 0 | 0 | n/a |
| SG | 0 | 0 | n/a |
| RP | 0 | 0 | n/a |
| OM | 0 | 0 | n/a |
| NP | 0 | 0 | n/a |
| HO | 0 | 0 | n/a |
| AU | 0 | 0 | n/a |
| UR | 0 | 0 | n/a |
| OT | 0 | 0 | n/a |
| 11 | 0 | 0 | n/a |
| JU | 0 | 0 | n/a |
| TR | 0 | 0 | n/a |
| OU | 0 | 0 | n/a |
| SL | 0 | 0 | n/a |
| IM | 0 | 0 | n/a |
| 10 | 0 | 0 | n/a |
| ZU | 0 | 0 | n/a |
| 6T | 0 | 0 | n/a |
| QA | 0 | 0 | n/a |
| HU | 0 | 0 | n/a |
| JJ | 0 | 0 | n/a |
| RN | 0 | 0 | n/a |
| KL | 0 | 0 | n/a |
| 1  | 0 | 0 | n/a |
| MH | 0 | 0 | n/a |
| DA | 0 | 0 | n/a |
| 20 | 0 | 0 | n/a |
| EL | 0 | 0 | n/a |
| 32 | 0 | 0 | n/a |
| IC | 0 | 0 | n/a |
| OL | 0 | 0 | n/a |
| OC | 0 | 0 | n/a |
| BS | 0 | 0 | n/a |
| 29 | 0 | 0 | n/a |
| DR | 0 | 0 | n/a |
| ZO | 0 | 0 | n/a |

## By specialty

| Specialty | In Medicare | Confirmed ZIP | Other ZIP same state | Other state only |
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

## Moves: both other-state classes with one usable Medicare address (2026-11-25)

A move is written when the listing is in the "other state only" or "other state, NPPES lists it" class and one Medicare address can be chosen (the one CMS lists most often). Moves: 138,128; in those classes but no usable address: 719. Share of all clinicians: 1.8%; of those in Medicare: 8.4%.

### Top 10 listed states

| State | Moves | Share of all moves |
|---|---|---|
| NY | 10,701 | 7.7% |
| PA | 7,958 | 5.8% |
| FL | 7,820 | 5.7% |
| CA | 7,556 | 5.5% |
| TX | 7,291 | 5.3% |
| IL | 5,898 | 4.3% |
| OH | 4,971 | 3.6% |
| MI | 4,408 | 3.2% |
| MA | 4,397 | 3.2% |
| VA | 4,319 | 3.1% |

### By specialty (top 10, then all)

| Specialty | Moves | Clinicians in the specialty | Share of the specialty |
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

## What the apply step would do

- Show the Medicare address for 138,128 clinicians whose Medicare enrollment is only in other states (the NPPES address is kept beside it).
- List 1,002,665 other Medicare offices for clinicians in the right state but another ZIP ("also practises at").
- Put the NPPES address back for 380 clinicians shown at a Medicare address who no longer qualify.

## Applied 2026-12-04 (CMS release 2026-10-30)

```
moved|138128|115640
restored|380
other offices|1002632
shown at a Medicare address now|138128
```
