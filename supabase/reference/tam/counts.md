# Total addressable market counts (read only)

Run 2026-11-30 18:58 UTC in GitHub Actions. Database session `default_transaction_read_only` = `SET
on` (set inside every session); every database statement was a SELECT copied out to CSV, and all counting ran on the runner in DuckDB. Nothing was written to the database.

## Data read and its date

| Source | Newest date in it | Rows |
|---|---|---|
| provider_individuals | 2026-11-25 19:27:24.524+00 | 7,559,824 |
| clinics | 2026-11-25 19:29:22.07887 | 1,995,838 |
| clinic_secondary_locations | 2026-11-18 18:14:45.165+00 | 1,140,555 |
| npi_activity | 2026-11-12 15:39:58.374+00 | 2,326,990 |
| npi_activity max last_medicare_activity_year | 2024 |  |
| clinician_status release_date | 2026-10-30 | 1,640,076 |
| clinician_medicare_sites release_date | 2026-10-30 | 1,002,333 |
| taxonomy_map | 2026-10-09 16:06:25.588279+00 NUCC nucc_taxonomy_261.csv | 883 |
| NPPES weekly refresh: last week applied | 2026-11-15 |  |
| NPPES full monthly file applied | NPPES_Data_Dissemination_November_2026_V2.zip on 2026-11-04 |  |
| CMS Doctors and Clinicians file (streamed, not stored) | modified 2026-10-30 | 3,621,155 |

CMS file: https://data.cms.gov/provider-data/sites/default/files/resources/52c3f098d7e56028a298fd297cb0b38d_1793398546/DAC_NationalDownloadableFile.csv

## 1. Clinicians (active)

Method: distinct NPI-1 in `provider_individuals` by its own NUCC code. "Active" = present in the table: the weekly NPPES refresh deletes deactivated NPIs, so every row was active as of the last week applied (above). Medicare-active adds `npi_activity.last_medicare_activity_year >= 2023 OR pecos_enrolled`.

| Area | Physicians | Dentists | APPs | Physicians, Medicare-active | Dentists, Medicare-active | APPs, Medicare-active |
|---|---|---|---|---|---|---|
| United States | 1,256,416 | 275,086 | 860,313 | 978,573 | 71,961 | 640,117 |
| Tennessee | 22,498 | 4,522 | 24,605 | 17,631 | 1,064 | 18,883 |
| TX, FL, GA, MS, AR, AL, KY, NC | 281,129 | 61,628 | 239,015 | 223,304 | 14,942 | 174,695 |

Rows with no taxonomy code: 0; with a code not in taxonomy_map: 2 (neither counted).

## 2 and 3. Practice size by address (method A, NPPES), with hospital addresses

Method: each clinician at their NPPES practice address (for the 138,150 shown at a Medicare address, the stored NPPES copy); a location is distinct street line 1 (uppercase, trimmed, spaces collapsed) + 5-digit ZIP; locations are bucketed by how many clinicians of the set list that address. Hospital address = a location whose street line 1 and ZIP equal those of an NPI-2 (in `clinics` or `clinic_secondary_locations`) with a NUCC Hospitals code.

**Physicians, United States, all active**

| Clinicians at the address | Locations | Clinicians | Locations at a hospital address | Clinicians there | Locations, hospitals removed | Clinicians, hospitals removed |
|---|---|---|---|---|---|---|
| 1 | 245,079 | 245,079 | 1,600 | 1,600 | 243,479 | 243,479 |
| 2 | 47,519 | 95,038 | 910 | 1,820 | 46,609 | 93,218 |
| 3-5 | 42,117 | 154,736 | 1,518 | 5,827 | 40,599 | 148,909 |
| 6-10 | 16,662 | 124,483 | 1,245 | 9,577 | 15,417 | 114,906 |
| 11-24 | 9,092 | 139,970 | 1,433 | 23,414 | 7,659 | 116,556 |
| 25-49 | 2,919 | 99,193 | 991 | 35,000 | 1,928 | 64,193 |
| 50+ | 2,378 | 397,917 | 1,529 | 308,215 | 849 | 89,702 |
| Total | 365,766 | 1,256,416 | 9,226 | 385,453 | 356,540 | 870,963 |

Clinicians left out for having no usable address or ZIP: 0.

**Dentists, United States, all active**

| Clinicians at the address | Locations | Clinicians | Locations at a hospital address | Clinicians there | Locations, hospitals removed | Clinicians, hospitals removed |
|---|---|---|---|---|---|---|
| 1 | 122,103 | 122,103 | 377 | 377 | 121,726 | 121,726 |
| 2 | 28,403 | 56,806 | 161 | 322 | 28,242 | 56,484 |
| 3-5 | 16,342 | 57,403 | 195 | 734 | 16,147 | 56,669 |
| 6-10 | 2,737 | 19,658 | 118 | 904 | 2,619 | 18,754 |
| 11-24 | 676 | 9,856 | 122 | 1,910 | 554 | 7,946 |
| 25-49 | 96 | 3,283 | 39 | 1,349 | 57 | 1,934 |
| 50+ | 58 | 5,977 | 20 | 2,351 | 38 | 3,626 |
| Total | 170,415 | 275,086 | 1,032 | 7,947 | 169,383 | 267,139 |

Clinicians left out for having no usable address or ZIP: 0.

**Physicians + APPs, United States, all active**

| Clinicians at the address | Locations | Clinicians | Locations at a hospital address | Clinicians there | Locations, hospitals removed | Clinicians, hospitals removed |
|---|---|---|---|---|---|---|
| 1 | 380,906 | 380,906 | 1,417 | 1,417 | 379,489 | 379,489 |
| 2 | 69,484 | 138,968 | 873 | 1,746 | 68,611 | 137,222 |
| 3-5 | 68,628 | 253,932 | 1,535 | 5,950 | 67,093 | 247,982 |
| 6-10 | 29,999 | 224,794 | 1,388 | 10,735 | 28,611 | 214,059 |
| 11-24 | 16,589 | 254,667 | 1,636 | 26,876 | 14,953 | 227,791 |
| 25-49 | 4,987 | 167,258 | 1,163 | 40,438 | 3,824 | 126,820 |
| 50+ | 3,930 | 696,204 | 2,216 | 514,593 | 1,714 | 181,611 |
| Total | 574,523 | 2,116,729 | 10,228 | 601,755 | 564,295 | 1,514,974 |

Clinicians left out for having no usable address or ZIP: 0.

**Physicians, United States, Medicare-active**

| Clinicians at the address | Locations | Clinicians | Locations at a hospital address | Clinicians there | Locations, hospitals removed | Clinicians, hospitals removed |
|---|---|---|---|---|---|---|
| 1 | 179,606 | 179,606 | 1,565 | 1,565 | 178,041 | 178,041 |
| 2 | 38,592 | 77,184 | 992 | 1,984 | 37,600 | 75,200 |
| 3-5 | 34,760 | 127,714 | 1,524 | 5,860 | 33,236 | 121,854 |
| 6-10 | 13,320 | 99,299 | 1,131 | 8,654 | 12,189 | 90,645 |
| 11-24 | 6,986 | 107,293 | 1,312 | 21,605 | 5,674 | 85,688 |
| 25-49 | 2,263 | 76,768 | 859 | 29,998 | 1,404 | 46,770 |
| 50+ | 1,896 | 310,709 | 1,283 | 246,755 | 613 | 63,954 |
| Total | 277,423 | 978,573 | 8,666 | 316,421 | 268,757 | 662,152 |

Clinicians left out for having no usable address or ZIP: 0.

**Dentists, United States, Medicare-active**

| Clinicians at the address | Locations | Clinicians | Locations at a hospital address | Clinicians there | Locations, hospitals removed | Clinicians, hospitals removed |
|---|---|---|---|---|---|---|
| 1 | 44,270 | 44,270 | 247 | 247 | 44,023 | 44,023 |
| 2 | 6,409 | 12,818 | 112 | 224 | 6,297 | 12,594 |
| 3-5 | 2,627 | 9,152 | 123 | 468 | 2,504 | 8,684 |
| 6-10 | 395 | 2,814 | 48 | 357 | 347 | 2,457 |
| 11-24 | 114 | 1,618 | 34 | 553 | 80 | 1,065 |
| 25-49 | 25 | 811 | 7 | 228 | 18 | 583 |
| 50+ | 7 | 478 | 4 | 240 | 3 | 238 |
| Total | 53,847 | 71,961 | 575 | 2,317 | 53,272 | 69,644 |

Clinicians left out for having no usable address or ZIP: 0.

**Physicians + APPs, United States, Medicare-active**

| Clinicians at the address | Locations | Clinicians | Locations at a hospital address | Clinicians there | Locations, hospitals removed | Clinicians, hospitals removed |
|---|---|---|---|---|---|---|
| 1 | 268,890 | 268,890 | 1,439 | 1,439 | 267,451 | 267,451 |
| 2 | 55,813 | 111,626 | 875 | 1,750 | 54,938 | 109,876 |
| 3-5 | 55,871 | 206,894 | 1,602 | 6,164 | 54,269 | 200,730 |
| 6-10 | 24,085 | 180,095 | 1,328 | 10,182 | 22,757 | 169,913 |
| 11-24 | 12,953 | 198,342 | 1,535 | 25,159 | 11,418 | 173,183 |
| 25-49 | 3,816 | 128,603 | 1,061 | 37,118 | 2,755 | 91,485 |
| 50+ | 3,049 | 524,240 | 1,827 | 397,554 | 1,222 | 126,686 |
| Total | 424,477 | 1,618,690 | 9,667 | 479,366 | 414,810 | 1,139,324 |

Clinicians left out for having no usable address or ZIP: 0.

Distinct hospital addresses (street + ZIP): 17,407.

## 4. Practice size by Medicare group (method B)

Method: CMS Doctors and Clinicians file (one row per clinician per group per address). A group is an `org_pac_id`; its clinicians are distinct NPIs; its sites are distinct address lines 1 + 2 + ZIP. Sites come from the CMS file, not `clinician_medicare_sites`, which holds only the extra offices of clinicians with a same-state other-ZIP match (its row count is in the dates table). A clinician in two groups counts in both, so summed clinicians exceed distinct clinicians; in a regional cut only the group's rows in that area count.

**United States, all Medicare clinicians**

| Clinicians in the group | Groups | Clinicians (summed over groups) | Sites (summed over groups) | Distinct sites |
|---|---|---|---|---|
| 1 | 12 | 12 | 12 | 12 |
| 2 | 25,480 | 50,960 | 31,633 | 31,024 |
| 3-5 | 26,218 | 97,576 | 39,470 | 38,348 |
| 6-10 | 12,659 | 95,166 | 27,246 | 26,297 |
| 11-24 | 9,462 | 149,639 | 34,607 | 32,443 |
| 25-49 | 4,440 | 154,028 | 31,595 | 28,607 |
| 50+ | 5,405 | 1,251,906 | 153,591 | 124,378 |
| Total | 83,676 | 1,799,287 | 318,154 |  |

Distinct clinicians in the file here: 1,640,076; with no group on any row: 219,473.

**United States, physicians + APPs (by their NPPES code)**

| Clinicians in the group | Groups | Clinicians (summed over groups) | Sites (summed over groups) | Distinct sites |
|---|---|---|---|---|
| 1 | 3,634 | 3,634 | 4,354 | 4,323 |
| 2 | 13,956 | 27,912 | 18,426 | 17,965 |
| 3-5 | 15,611 | 58,563 | 25,476 | 24,549 |
| 6-10 | 8,470 | 64,225 | 20,226 | 19,419 |
| 11-24 | 7,000 | 111,340 | 27,404 | 25,371 |
| 25-49 | 3,635 | 126,872 | 27,455 | 24,566 |
| 50+ | 4,597 | 1,083,490 | 133,673 | 105,991 |
| Total | 56,903 | 1,476,036 | 257,014 |  |

Distinct clinicians in the file here: 1,218,250; with no group on any row: 92,296.

`clinician_status` (stored copy of the same file): 1,640,076 clinicians, 219,473 with no group. Physicians + APPs in the directory who are not in the CMS file at all (not Medicare-enrolled clinicians): 898,479.

## 5. Organizations by type (distinct NPI-2 in `clinics`)

Each organization is counted once, under the first type that fits, in this order. NPPES lets an organization register under any taxonomy, so physician practices registered under a physician specialty code are shown beside the two group-practice codes.

| Type | Organizations |
|---|---|
| Every other NPI-2 type (broken down below) | 1,172,044 |
| Organization under a physician specialty code | 353,126 |
| Other clinic or center (classification Clinic/Center) | 250,302 |
| Dental organization (Dentist codes or 261QD0000X) | 137,669 |
| Organization under a PA or advanced practice nursing code | 45,062 |
| Hospital (grouping Hospitals) | 25,555 |
| Urgent care (261QU0200X) | 12,080 |
| Total | 1,995,838 |

"Every other NPI-2 type", by NUCC grouping:

| NUCC grouping | Organizations |
|---|---|
| Agencies | 275,524 |
| Suppliers | 217,617 |
| Behavioral Health & Social Service Providers | 169,419 |
| Nursing & Custodial Care Facilities | 80,156 |
| Chiropractic Providers | 62,442 |
| Transportation Services | 56,562 |
| Other Service Providers | 55,995 |
| Respiratory, Developmental, Rehabilitative and Restorative Service Providers | 53,875 |
| Residential Treatment Facilities | 39,763 |
| Eye and Vision Services Providers | 39,701 |
| Speech, Language and Hearing Service Providers | 23,716 |
| Laboratories | 20,510 |
| Podiatric Medicine & Surgery Service Providers | 15,892 |
| Nursing Service Related Providers | 13,763 |
| Managed Care Organizations | 11,938 |
| Dietary & Nutritional Service Providers | 7,508 |
| Nursing Service Providers | 6,368 |
| Hospital Units | 6,339 |
| Technologists, Technicians & Other Technical Service Providers | 6,117 |
| Pharmacy Service Providers | 3,599 |
| Respite Care Facility | 3,368 |
| Dental Providers | 772 |
| Emergency Medical Service Providers | 560 |
| Student, Health Care | 540 |

Organizations under a physician specialty code, top 15 classifications:

| Classification | Organizations |
|---|---|
| Internal Medicine | 84,234 |
| Family Medicine | 58,506 |
| Psychiatry & Neurology | 25,180 |
| Obstetrics & Gynecology | 17,459 |
| Pediatrics | 16,825 |
| Surgery | 15,883 |
| Anesthesiology | 15,792 |
| Orthopaedic Surgery | 15,334 |
| Radiology | 13,802 |
| General Practice | 13,285 |
| Ophthalmology | 11,037 |
| Emergency Medicine | 10,485 |
| Physical Medicine & Rehabilitation | 9,445 |
| Dermatology | 7,985 |
| Pain Medicine | 5,056 |

## 6. Multi-site organizations

Medicare groups: sites are distinct CMS address lines 1 + 2 + ZIP per `org_pac_id`; name is the most common CMS facility name on its rows. Dental organizations: an NPI-2 with a dental code; sites are its own address plus its NPPES secondary practice locations (`clinic_secondary_locations.parent_npi`), distinct street line 1 + ZIP.

**Medicare groups by number of sites, United States**

| Sites | Groups | Sites (summed) | Clinicians (summed) |
|---|---|---|---|
| 1 | 48,427 | 48,427 | 252,469 |
| 2-4 | 24,815 | 61,815 | 282,701 |
| 5-9 | 5,269 | 33,728 | 180,495 |
| 10-24 | 3,144 | 46,268 | 278,307 |
| 25+ | 2,021 | 127,916 | 805,315 |
| Total | 83,676 | 318,154 | 1,799,287 |

Top 50 by sites (all 50 in `top50-medicare-groups-us.csv`):

| # | Group (CMS facility name, most common) | org_pac_id | Sites | Clinicians | States |
|---|---|---|---|---|---|
| 1 | MORI BEAN AND BROOKS INC | 8820077878 | 746 | 974 | 45 |
| 2 | NORTH SHORE-LIJ MEDICAL PC | 3375701568 | 679 | 6,483 | 25 |
| 3 | SINGLETON ASSOCIATES PA | 6305731118 | 625 | 838 | 47 |
| 4 | ATHLETICO LTD | 4789602681 | 623 | 2,206 | 17 |
| 5 | ACCESS TELECARE PLLC | 7810204831 | 437 | 411 | 44 |
| 6 | RADIOLOGY ALLIANCE PC | 1850280470 | 428 | 462 | 46 |
| 7 | GEISINGER CLINIC | 5395657001 | 416 | 3,505 | 40 |
| 8 | NOVANT HEALTH MEDICAL GROUP, LLC | 1153234893 | 413 | 2,447 | 3 |
| 9 | BAPTIST HEALTH MEDICAL GROUP INC | 5597867184 | 406 | 2,489 | 4 |
| 10 | VIRTUAL RADIOLOGIC PROFESSIONALS LLC | 4981608817 | 406 | 401 | 48 |
| 11 | INTERMOUNTAIN HEALTHCARE SERVICES, INC | 1850209420 | 397 | 4,018 | 4 |
| 12 | LEGACY HEALTHCARE SERVICES INC | 2163339722 | 394 | 2,907 | 24 |
| 13 | SONORAN RADIOLOGY LTD | 3375964505 | 380 | 478 | 47 |
| 14 | NORTHSIDE RADIOLOGY ASSOCIATES LLC | 4486555398 | 349 | 381 | 44 |
| 15 | SMI IMAGING LLC | 3476696220 | 343 | 391 | 39 |
| 16 | ST LUKE'S PHYSICIAN GROUP INC | 6709798333 | 337 | 2,214 | 1 |
| 17 | OHIOHEALTH CORPORATION | 6305758426 | 324 | 2,351 | 1 |
| 18 | SUTTER BAY MEDICAL FOUNDATION | 4284538778 | 323 | 3,883 | 17 |
| 19 | COMPREHENSIVE REHAB CONSULTANTS PLLC | 6800220682 | 316 | 257 | 28 |
| 20 | CAROLINAS PHYSICIANS NETWORK INC | 3375449655 | 314 | 2,335 | 16 |
| 21 | PRIVIA MEDICAL GROUP, LLC | 4385682061 | 312 | 1,562 | 3 |
| 22 | WELLSPAN MEDICAL GROUP | 1951213115 | 310 | 2,492 | 2 |
| 23 | WELLSTAR MEDICAL GROUP LLC | 6709065402 | 292 | 3,102 | 2 |
| 24 | NORTHWESTERN MEDICAL FACULTY FOUNDATION | 4587576814 | 288 | 4,619 | 1 |
| 25 | IOWA PHYSICIANS CLINIC MEDICAL FOUNDATION | 8729992318 | 286 | 1,255 | 20 |
| 26 | TEXAS HEALTH PHYSICIANS GROUP | 4385535954 | 276 | 1,366 | 1 |
| 27 | FOREFRONT DERMATOLOGY | 3779471701 | 275 | 666 | 28 |
| 28 | ALLEGHENY CLINIC | 5395649586 | 274 | 2,439 | 2 |
| 29 | UNIVERSITY OF MIAMI | 3274795109 | 274 | 2,413 | 2 |
| 30 | SENTARA MEDICAL GROUP | 8921903923 | 273 | 1,432 | 14 |
| 31 | COMMUNITY PHYSICIANS OF INDIANA INC | 1759416662 | 268 | 1,527 | 1 |
| 32 | ADVOCATE HEALTH AND HOSPITALS CORPORATION | 7810800935 | 267 | 3,169 | 2 |
| 33 | COMMUNITY MEDICAL ASSOCIATES INC | 7012811284 | 263 | 1,380 | 2 |
| 34 | FRANCISCAN PHYSICIAN NETWORK | 3072790682 | 263 | 1,182 | 1 |
| 35 | LEHIGH VALLEY PHYSICIAN GROUP | 3072425123 | 262 | 2,584 | 8 |
| 36 | IMAGING ASSOCIATES OF INDIANA PC | 1254503345 | 262 | 308 | 41 |
| 37 | BHS PHYSICIANS NETWORK, INC | 7315019593 | 261 | 716 | 1 |
| 38 | MIDWEST DYSPHAGIA CONSULTANTS LLC | 8820360795 | 257 | 17 | 3 |
| 39 | HEALTHTEXAS PROVIDER NETWORK | 1355254210 | 256 | 2,726 | 3 |
| 40 | ON SITE DERMATOLOGY LLC | 5991736837 | 256 | 21 | 5 |
| 41 | AMERICAN CURRENT CARE PA | 9739260019 | 255 | 549 | 23 |
| 42 | GOLDEN STATE IMAGING ASSOCIATES INC | 1254761315 | 251 | 244 | 38 |
| 43 | MILLENNIUM PHYSICIAN GROUP LLC | 9830244433 | 249 | 987 | 1 |
| 44 | RADIA INC P S | 9931012812 | 249 | 280 | 34 |
| 45 | UNIVERSITY OF PENN-MEDICAL GROUP | 6204730955 | 247 | 3,558 | 2 |
| 46 | PRISMA HEALTH UNIVERSITY MEDICAL GROUP | 8325950983 | 245 | 2,481 | 1 |
| 47 | ORLANDO HEALTH MEDICAL GROUP INC | 9537059084 | 245 | 2,338 | 1 |
| 48 | CHRISTUS TRINITY CLINIC TEXAS | 3072426741 | 243 | 1,601 | 3 |
| 49 | EMPIRE STATE RADIOLOGY P C | 4385075241 | 243 | 268 | 40 |
| 50 | TEXAS ONCOLOGY PA | 5395658934 | 242 | 1,022 | 2 |

**Dental organizations (NPI-2) by number of sites, United States**

| Sites | Organizations | Sites (summed) |
|---|---|---|
| 1 | 135,303 | 135,303 |
| 2-4 | 2,165 | 4,869 |
| 5-9 | 143 | 889 |
| 10-24 | 48 | 614 |
| 25+ | 10 | 333 |
| Total | 137,669 | 142,008 |

Top 50 by sites (all 50 in `top50-dental-orgs-us.csv`). Clinician counts are not available for these: NPPES does not tie dentists to an organization NPI.

| # | Organization (NPPES name) | NPI | Sites | States |
|---|---|---|---|---|
| 1 | COAST FLORIDA P.A. | 1730287673 | 45 | 1 |
| 2 | ASNIS DENTAL, PLLC | 1437623378 | 39 | 1 |
| 3 | SCOTT LAW ORTHO CORP, PC | 1689109977 | 39 | 1 |
| 4 | DR. DANA E. FENDER, D.M.D., P.C. | 1326537523 | 38 | 1 |
| 5 | MY LOCAL COLORADO DENTAL PRACTICE, LLC | 1487126223 | 33 | 1 |
| 6 | COAST DENTAL P.A. | 1992803860 | 32 | 1 |
| 7 | EDP OF ILLINOIS P.C | 1154712784 | 28 | 1 |
| 8 | PREMIER CARE DENTISTRY LLC | 1699402230 | 27 | 1 |
| 9 | COLORADO DENTAL SPECIALIST PRACTICE, LLC | 1750727285 | 27 | 1 |
| 10 | MY LOCAL COLORADO DENTAL PRACTICE, LLC | 1669824314 | 25 | 1 |
| 11 | CO SPECIALTY DENTAL SERVICES PLLC | 1912671520 | 22 | 1 |
| 12 | ALL KIDS DENTAL CENTER, LLC | 1003246927 | 20 | 1 |
| 13 | TD DENTAL LLC | 1932964400 | 19 | 1 |
| 14 | WH AR DENTAL PLLC | 1326825944 | 18 | 1 |
| 15 | STONECREEK DENTAL OF ALABAMA | 1356001630 | 18 | 1 |
| 16 | CDH ORTHODONTICS, LLC | 1669965521 | 17 | 1 |
| 17 | DANA E. FENDER, D.M.D., P.C. | 1346739372 | 15 | 1 |
| 18 | SD ORTHODONTICS, PA | 1366067282 | 15 | 1 |
| 19 | CHAD N GUBLER, DDS CASINO DIRECT, LTD | 1689684243 | 15 | 1 |
| 20 | CHET JENKINS PC | 1699331363 | 15 | 1 |
| 21 | SIGNATURE ARIZONA DENTAL PARTNERS LLC | 1104395094 | 14 | 1 |
| 22 | SMILE ORTHODONTICS STILLWATER LLC | 1356854442 | 14 | 1 |
| 23 | DENTAL PRACTICE GROUP OF TENNESSEE, PLLC | 1497058788 | 14 | 2 |
| 24 | BURROW, WELCHEL, CULP & MOORE, PLLC | 1578785994 | 14 | 2 |
| 25 | SMILE DOCTORS OF COLORADO, P.C. | 1629571609 | 14 | 1 |
| 26 | STONECREEK DENTAL OF ALABAMA | 1689217309 | 14 | 1 |
| 27 | STONECREEK DENTAL OF ALABAMA | 1255981775 | 13 | 1 |
| 28 | PROFESSIONAL DENTAL SERVICES OF OHIO JAMES TURK INC | 1689293441 | 13 | 1 |
| 29 | EAGLES ORAL SURGERY | 1811528870 | 13 | 1 |
| 30 | BEACON DENTAL HEALTH MA II PLLC | 1972255354 | 13 | 1 |
| 31 | PROFESSIONAL DENTAL SERVICES OF INDIANA PC | 1023638293 | 12 | 1 |
| 32 | CHILD SMILE DENTAL STUDIOS, PLLC | 1194095844 | 12 | 2 |
| 33 | SDPA MANAGEMENT PLLC | 1407481260 | 12 | 1 |
| 34 | CHET L JENKINS DDS INC | 1578202503 | 12 | 1 |
| 35 | ROCK DENTAL MISSOURI LLC | 1972014504 | 12 | 1 |
| 36 | CHILDREN AND TEEN DENTAL GROUP OF FLORIDA | 1982072633 | 12 | 1 |
| 37 | BDD OF ILLINOIS P.C. | 1063183044 | 11 | 1 |
| 38 | CHET L JENKINS DDS II INC | 1093447674 | 11 | 1 |
| 39 | PURE DENTAL ORTHODONTICS, PLLC | 1124595970 | 11 | 1 |
| 40 | SMILE DOCTORS OF MINNESOTA PC | 1255974325 | 11 | 1 |
| 41 | THE DENTAL GROUP LLC | 1285309724 | 11 | 1 |
| 42 | COLORADO DENTAL PARTNERS LLC | 1346834074 | 11 | 1 |
| 43 | EDP OF PENNSYLVANIA PC | 1366958407 | 11 | 2 |
| 44 | EDP OF MISSOURI PC | 1457867590 | 11 | 2 |
| 45 | IDAHO DENTAL ANESTHESIA PLLC | 1629470141 | 11 | 2 |
| 46 | NORTH VALLEY ENDODONTICS, P.A. | 1659308641 | 11 | 1 |
| 47 | PANHANDLE PEDIATRIC DENTISTRY, PLLC | 1972855773 | 11 | 1 |
| 48 | ATLANTA METRO DENTAL SERVICES, PLLC | 1992387401 | 11 | 1 |
| 49 | BURGOS DENTAL SERVICES LLC | 1316785314 | 10 | 1 |
| 50 | DR. DENTAL OF CONNECTICUT, PC | 1407182033 | 10 | 1 |

## 7. Regional repeats (questions 2, 4 and 6)

A clinician belongs to the area of their NPPES practice state; a group or organization is cut to its rows and sites in the area.

### Tennessee

#### Question 2 (with the hospital split)

**Physicians, Tennessee, all active**

| Clinicians at the address | Locations | Clinicians | Locations at a hospital address | Clinicians there | Locations, hospitals removed | Clinicians, hospitals removed |
|---|---|---|---|---|---|---|
| 1 | 4,612 | 4,612 | 36 | 36 | 4,576 | 4,576 |
| 2 | 909 | 1,818 | 20 | 40 | 889 | 1,778 |
| 3-5 | 787 | 2,921 | 33 | 124 | 754 | 2,797 |
| 6-10 | 343 | 2,537 | 34 | 257 | 309 | 2,280 |
| 11-24 | 161 | 2,471 | 23 | 369 | 138 | 2,102 |
| 25-49 | 61 | 2,121 | 16 | 549 | 45 | 1,572 |
| 50+ | 42 | 6,018 | 25 | 2,467 | 17 | 3,551 |
| Total | 6,915 | 22,498 | 187 | 3,842 | 6,728 | 18,656 |

Clinicians left out for having no usable address or ZIP: 0.

**Dentists, Tennessee, all active**

| Clinicians at the address | Locations | Clinicians | Locations at a hospital address | Clinicians there | Locations, hospitals removed | Clinicians, hospitals removed |
|---|---|---|---|---|---|---|
| 1 | 2,122 | 2,122 | 7 | 7 | 2,115 | 2,115 |
| 2 | 518 | 1,036 | 0 | 0 | 518 | 1,036 |
| 3-5 | 294 | 1,022 | 3 | 10 | 291 | 1,012 |
| 6-10 | 32 | 226 | 1 | 9 | 31 | 217 |
| 11-24 | 5 | 73 | 2 | 30 | 3 | 43 |
| 25-49 | 1 | 43 | 0 | 0 | 1 | 43 |
| 50+ | 0 | 0 | 0 | 0 | 0 | 0 |
| Total | 2,972 | 4,522 | 13 | 56 | 2,959 | 4,466 |

Clinicians left out for having no usable address or ZIP: 0.

**Physicians + APPs, Tennessee, all active**

| Clinicians at the address | Locations | Clinicians | Locations at a hospital address | Clinicians there | Locations, hospitals removed | Clinicians, hospitals removed |
|---|---|---|---|---|---|---|
| 1 | 8,126 | 8,126 | 33 | 33 | 8,093 | 8,093 |
| 2 | 1,723 | 3,446 | 14 | 28 | 1,709 | 3,418 |
| 3-5 | 1,754 | 6,579 | 38 | 137 | 1,716 | 6,442 |
| 6-10 | 747 | 5,590 | 39 | 322 | 708 | 5,268 |
| 11-24 | 376 | 5,883 | 37 | 631 | 339 | 5,252 |
| 25-49 | 98 | 3,335 | 14 | 458 | 84 | 2,877 |
| 50+ | 87 | 14,144 | 37 | 5,250 | 50 | 8,894 |
| Total | 12,911 | 47,103 | 212 | 6,859 | 12,699 | 40,244 |

Clinicians left out for having no usable address or ZIP: 0.

**Physicians, Tennessee, Medicare-active**

| Clinicians at the address | Locations | Clinicians | Locations at a hospital address | Clinicians there | Locations, hospitals removed | Clinicians, hospitals removed |
|---|---|---|---|---|---|---|
| 1 | 3,487 | 3,487 | 35 | 35 | 3,452 | 3,452 |
| 2 | 737 | 1,474 | 17 | 34 | 720 | 1,440 |
| 3-5 | 658 | 2,413 | 43 | 167 | 615 | 2,246 |
| 6-10 | 267 | 1,974 | 17 | 132 | 250 | 1,842 |
| 11-24 | 128 | 1,964 | 23 | 372 | 105 | 1,592 |
| 25-49 | 54 | 1,842 | 15 | 486 | 39 | 1,356 |
| 50+ | 28 | 4,477 | 20 | 1,873 | 8 | 2,604 |
| Total | 5,359 | 17,631 | 170 | 3,099 | 5,189 | 14,532 |

Clinicians left out for having no usable address or ZIP: 0.

**Dentists, Tennessee, Medicare-active**

| Clinicians at the address | Locations | Clinicians | Locations at a hospital address | Clinicians there | Locations, hospitals removed | Clinicians, hospitals removed |
|---|---|---|---|---|---|---|
| 1 | 736 | 736 | 4 | 4 | 732 | 732 |
| 2 | 99 | 198 | 1 | 2 | 98 | 196 |
| 3-5 | 28 | 95 | 1 | 5 | 27 | 90 |
| 6-10 | 2 | 12 | 0 | 0 | 2 | 12 |
| 11-24 | 2 | 23 | 0 | 0 | 2 | 23 |
| 25-49 | 0 | 0 | 0 | 0 | 0 | 0 |
| 50+ | 0 | 0 | 0 | 0 | 0 | 0 |
| Total | 867 | 1,064 | 6 | 11 | 861 | 1,053 |

Clinicians left out for having no usable address or ZIP: 0.

**Physicians + APPs, Tennessee, Medicare-active**

| Clinicians at the address | Locations | Clinicians | Locations at a hospital address | Clinicians there | Locations, hospitals removed | Clinicians, hospitals removed |
|---|---|---|---|---|---|---|
| 1 | 5,952 | 5,952 | 30 | 30 | 5,922 | 5,922 |
| 2 | 1,385 | 2,770 | 13 | 26 | 1,372 | 2,744 |
| 3-5 | 1,485 | 5,511 | 44 | 171 | 1,441 | 5,340 |
| 6-10 | 583 | 4,381 | 30 | 240 | 553 | 4,141 |
| 11-24 | 296 | 4,555 | 29 | 445 | 267 | 4,110 |
| 25-49 | 81 | 2,854 | 20 | 711 | 61 | 2,143 |
| 50+ | 64 | 10,491 | 27 | 3,636 | 37 | 6,855 |
| Total | 9,846 | 36,514 | 193 | 5,259 | 9,653 | 31,255 |

Clinicians left out for having no usable address or ZIP: 0.

#### Question 4

**Tennessee, all Medicare clinicians**

| Clinicians in the group | Groups | Clinicians (summed over groups) | Sites (summed over groups) | Distinct sites |
|---|---|---|---|---|
| 1 | 208 | 208 | 222 | 174 |
| 2 | 596 | 1,192 | 742 | 695 |
| 3-5 | 678 | 2,522 | 1,064 | 981 |
| 6-10 | 326 | 2,466 | 800 | 757 |
| 11-24 | 245 | 3,772 | 930 | 849 |
| 25-49 | 111 | 3,859 | 861 | 819 |
| 50+ | 159 | 26,618 | 3,324 | 2,828 |
| Total | 2,323 | 40,637 | 7,943 |  |

Distinct clinicians in the file here: 39,183; with no group on any row: 5,280.

**Tennessee, physicians + APPs (by their NPPES code)**

| Clinicians in the group | Groups | Clinicians (summed over groups) | Sites (summed over groups) | Distinct sites |
|---|---|---|---|---|
| 1 | 271 | 271 | 293 | 244 |
| 2 | 405 | 810 | 538 | 492 |
| 3-5 | 477 | 1,802 | 821 | 745 |
| 6-10 | 254 | 1,948 | 646 | 602 |
| 11-24 | 197 | 3,065 | 774 | 697 |
| 25-49 | 108 | 3,735 | 805 | 773 |
| 50+ | 135 | 23,031 | 2,881 | 2,408 |
| Total | 1,847 | 34,662 | 6,758 |  |

Distinct clinicians in the file here: 31,695; with no group on any row: 3,331.

#### Question 6

**Medicare groups by number of sites, Tennessee**

| Sites | Groups | Sites (summed) | Clinicians (summed) |
|---|---|---|---|
| 1 | 1,338 | 1,338 | 6,315 |
| 2-4 | 681 | 1,722 | 6,997 |
| 5-9 | 158 | 1,037 | 5,761 |
| 10-24 | 103 | 1,511 | 7,990 |
| 25+ | 43 | 2,335 | 13,574 |
| Total | 2,323 | 7,943 | 40,637 |

Top 20 by sites (all 50 in `top50-medicare-groups-tn.csv`):

| # | Group (CMS facility name, most common) | org_pac_id | Sites | Clinicians | States |
|---|---|---|---|---|---|
| 1 | ADVANCED DIAGNOSTIC IMAGING PC | 7315848140 | 158 | 516 | 1 |
| 2 | VANDERBILT UNIVERSITY MEDICAL CENTER | 5092023416 | 130 | 3,621 | 1 |
| 3 | RADIOLOGY ALLIANCE PC | 1850280470 | 126 | 147 | 1 |
| 4 | FAST PACE MEDICAL CLINIC PLLC | 5395881841 | 112 | 530 | 1 |
| 5 | AGILITAS USA, INC | 3375454648 | 95 | 321 | 1 |
| 6 | RESULTS-AST JV LLC | 4486066396 | 92 | 382 | 1 |
| 7 | COVENANT MEDICAL GROUP INC | 2860305463 | 89 | 371 | 1 |
| 8 | SUMMIT MEDICAL GROUP, PLLC | 2860396330 | 76 | 630 | 1 |
| 9 | UNIVERSITY HEALTH SYSTEM, INC. | 5294646378 | 73 | 532 | 1 |
| 10 | TENNESSEE ONCOLOGY PLLC | 4688586134 | 71 | 359 | 1 |
| 11 | SAINT THOMAS MEDICAL PARTNERS | 1557269354 | 70 | 598 | 1 |
| 12 | ERLANGER HEALTH | 1153780226 | 65 | 505 | 1 |
| 13 | BAPTIST MEMORIAL MEDICAL GROUP, INC. | 5193610228 | 63 | 372 | 1 |
| 14 | WELLMONT MEDICAL ASSOCIATES INC | 8123291739 | 61 | 361 | 1 |
| 15 | ADI RADIOLOGY PC | 7911236427 | 57 | 90 | 1 |
| 16 | IPC PAC HEALTHCARE SERVICES OF TENNESSEE PC | 0840587572 | 57 | 69 | 1 |
| 17 | CHATTANOOGA HAMILTON COUNTY HOSPITAL AUTHORITY | 0547179731 | 56 | 119 | 1 |
| 18 | MEMORIAL HEALTH PARTNERS FOUNDATION INC | 8022919570 | 51 | 462 | 1 |
| 19 | KNOXVILLE HMA PHYSICIAN MANAGEMENT, LLC | 6103097316 | 43 | 122 | 1 |
| 20 | CROSSROADS URGENT CARE PLLC | 8325117484 | 39 | 180 | 1 |

**Dental organizations (NPI-2) by number of sites, Tennessee**

| Sites | Organizations | Sites (summed) |
|---|---|---|
| 1 | 2,185 | 2,185 |
| 2-4 | 34 | 87 |
| 5-9 | 6 | 37 |
| 10-24 | 2 | 22 |
| 25+ | 0 | 0 |
| Total | 2,227 | 2,331 |

Top 20 by sites (all 50 in `top50-dental-orgs-tn.csv`). Clinician counts are not available for these: NPPES does not tie dentists to an organization NPI.

| # | Organization (NPPES name) | NPI | Sites | States |
|---|---|---|---|---|
| 1 | DENTAL PRACTICE GROUP OF TENNESSEE, PLLC | 1497058788 | 12 | 1 |
| 2 | SMILE DOCTORS OF TENNESSEE, PC | 1801321179 | 10 | 1 |
| 3 | SPARK DENTAL TN, PLLC | 1154087120 | 9 | 1 |
| 4 | TN SPECIALTY DENTAL SERVICES, PLLC | 1639720295 | 7 | 1 |
| 5 | ROCKY TOP DENTAL SERVICES LLC | 1265246557 | 6 | 1 |
| 6 | MAXIMIZE ORAL SURGERY MANAGEMENT | 1043921851 | 5 | 1 |
| 7 | TRI-CITIES DENTAL SERVICES LLC | 1699589994 | 5 | 1 |
| 8 | PROFESSIONAL DENTAL ALLIANCE OF TENNESSEE, PLLC | 1730725953 | 5 | 1 |
| 9 | ROCK DENTAL TENNESSEE PLLC | 1447848346 | 4 | 1 |
| 10 | HIGGINBOTHAM DENTAL GROUP, PLLC | 1457717381 | 4 | 1 |
| 11 | ROX DENTAL PARTNERS, PLLC | 1629622774 | 4 | 1 |
| 12 | ATHENS FAMILY DENTAL | 1699237511 | 4 | 1 |
| 13 | PROFESSIONAL DENTAL ALLIANCE OF CROSSVILLE, PLLC | 1720968639 | 4 | 1 |
| 14 | TN DENTAL ASSOCIATES, PLLC | 1972066363 | 4 | 1 |
| 15 | EAST TENNESSEE ENDODONTICS, PLLC | 1134143712 | 3 | 1 |
| 16 | ORTHODONTISTS OF MIDDLE TN GENERAL PARTNERSHIP | 1255846234 | 3 | 1 |
| 17 | MARTIN DENTISTRY PC | 1285870931 | 3 | 1 |
| 18 | LEGACY DENTAL GROUP, PLLC | 1487432811 | 3 | 1 |
| 19 | PDC CLINICAL PLLC | 1568278489 | 3 | 1 |
| 20 | MCKENZIE ORAL AND FACIAL SURGERY PLLC | 1922568666 | 3 | 1 |

### TX, FL, GA, MS, AR, AL, KY, NC

#### Question 2 (with the hospital split)

**Physicians, TX, FL, GA, MS, AR, AL, KY, NC, all active**

| Clinicians at the address | Locations | Clinicians | Locations at a hospital address | Clinicians there | Locations, hospitals removed | Clinicians, hospitals removed |
|---|---|---|---|---|---|---|
| 1 | 62,921 | 62,921 | 465 | 465 | 62,456 | 62,456 |
| 2 | 12,962 | 25,924 | 243 | 486 | 12,719 | 25,438 |
| 3-5 | 10,915 | 39,843 | 347 | 1,318 | 10,568 | 38,525 |
| 6-10 | 3,913 | 29,119 | 269 | 2,088 | 3,644 | 27,031 |
| 11-24 | 1,995 | 30,482 | 297 | 4,756 | 1,698 | 25,726 |
| 25-49 | 604 | 20,610 | 214 | 7,645 | 390 | 12,965 |
| 50+ | 460 | 72,230 | 287 | 53,572 | 173 | 18,658 |
| Total | 93,770 | 281,129 | 2,122 | 70,330 | 91,648 | 210,799 |

Clinicians left out for having no usable address or ZIP: 0.

**Dentists, TX, FL, GA, MS, AR, AL, KY, NC, all active**

| Clinicians at the address | Locations | Clinicians | Locations at a hospital address | Clinicians there | Locations, hospitals removed | Clinicians, hospitals removed |
|---|---|---|---|---|---|---|
| 1 | 28,663 | 28,663 | 64 | 64 | 28,599 | 28,599 |
| 2 | 6,656 | 13,312 | 21 | 42 | 6,635 | 13,270 |
| 3-5 | 3,585 | 12,495 | 38 | 146 | 3,547 | 12,349 |
| 6-10 | 497 | 3,568 | 20 | 157 | 477 | 3,411 |
| 11-24 | 110 | 1,649 | 24 | 383 | 86 | 1,266 |
| 25-49 | 17 | 589 | 5 | 164 | 12 | 425 |
| 50+ | 15 | 1,352 | 3 | 245 | 12 | 1,107 |
| Total | 39,543 | 61,628 | 175 | 1,201 | 39,368 | 60,427 |

Clinicians left out for having no usable address or ZIP: 0.

**Physicians + APPs, TX, FL, GA, MS, AR, AL, KY, NC, all active**

| Clinicians at the address | Locations | Clinicians | Locations at a hospital address | Clinicians there | Locations, hospitals removed | Clinicians, hospitals removed |
|---|---|---|---|---|---|---|
| 1 | 106,612 | 106,612 | 402 | 402 | 106,210 | 106,210 |
| 2 | 20,182 | 40,364 | 236 | 472 | 19,946 | 39,892 |
| 3-5 | 19,671 | 72,584 | 402 | 1,543 | 19,269 | 71,041 |
| 6-10 | 8,032 | 60,003 | 314 | 2,387 | 7,718 | 57,616 |
| 11-24 | 4,013 | 61,295 | 358 | 5,865 | 3,655 | 55,430 |
| 25-49 | 1,094 | 36,703 | 228 | 7,890 | 866 | 28,813 |
| 50+ | 844 | 142,583 | 463 | 100,896 | 381 | 41,687 |
| Total | 160,448 | 520,144 | 2,403 | 119,455 | 158,045 | 400,689 |

Clinicians left out for having no usable address or ZIP: 0.

**Physicians, TX, FL, GA, MS, AR, AL, KY, NC, Medicare-active**

| Clinicians at the address | Locations | Clinicians | Locations at a hospital address | Clinicians there | Locations, hospitals removed | Clinicians, hospitals removed |
|---|---|---|---|---|---|---|
| 1 | 47,928 | 47,928 | 434 | 434 | 47,494 | 47,494 |
| 2 | 10,673 | 21,346 | 247 | 494 | 10,426 | 20,852 |
| 3-5 | 9,118 | 33,256 | 349 | 1,326 | 8,769 | 31,930 |
| 6-10 | 3,204 | 23,827 | 245 | 1,877 | 2,959 | 21,950 |
| 11-24 | 1,537 | 23,481 | 277 | 4,505 | 1,260 | 18,976 |
| 25-49 | 481 | 16,355 | 190 | 6,827 | 291 | 9,528 |
| 50+ | 378 | 57,111 | 238 | 42,868 | 140 | 14,243 |
| Total | 73,319 | 223,304 | 1,980 | 58,331 | 71,339 | 164,973 |

Clinicians left out for having no usable address or ZIP: 0.

**Dentists, TX, FL, GA, MS, AR, AL, KY, NC, Medicare-active**

| Clinicians at the address | Locations | Clinicians | Locations at a hospital address | Clinicians there | Locations, hospitals removed | Clinicians, hospitals removed |
|---|---|---|---|---|---|---|
| 1 | 9,634 | 9,634 | 43 | 43 | 9,591 | 9,591 |
| 2 | 1,304 | 2,608 | 22 | 44 | 1,282 | 2,564 |
| 3-5 | 479 | 1,667 | 17 | 62 | 462 | 1,605 |
| 6-10 | 69 | 495 | 8 | 63 | 61 | 432 |
| 11-24 | 20 | 286 | 4 | 72 | 16 | 214 |
| 25-49 | 3 | 116 | 0 | 0 | 3 | 116 |
| 50+ | 2 | 136 | 1 | 54 | 1 | 82 |
| Total | 11,511 | 14,942 | 95 | 338 | 11,416 | 14,604 |

Clinicians left out for having no usable address or ZIP: 0.

**Physicians + APPs, TX, FL, GA, MS, AR, AL, KY, NC, Medicare-active**

| Clinicians at the address | Locations | Clinicians | Locations at a hospital address | Clinicians there | Locations, hospitals removed | Clinicians, hospitals removed |
|---|---|---|---|---|---|---|
| 1 | 75,830 | 75,830 | 419 | 419 | 75,411 | 75,411 |
| 2 | 16,215 | 32,430 | 228 | 456 | 15,987 | 31,974 |
| 3-5 | 16,027 | 59,110 | 418 | 1,602 | 15,609 | 57,508 |
| 6-10 | 6,431 | 47,941 | 293 | 2,245 | 6,138 | 45,696 |
| 11-24 | 3,120 | 47,552 | 323 | 5,361 | 2,797 | 42,191 |
| 25-49 | 846 | 28,454 | 213 | 7,447 | 633 | 21,007 |
| 50+ | 667 | 106,682 | 383 | 76,880 | 284 | 29,802 |
| Total | 119,136 | 397,999 | 2,277 | 94,410 | 116,859 | 303,589 |

Clinicians left out for having no usable address or ZIP: 0.

#### Question 4

**TX, FL, GA, MS, AR, AL, KY, NC, all Medicare clinicians**

| Clinicians in the group | Groups | Clinicians (summed over groups) | Sites (summed over groups) | Distinct sites |
|---|---|---|---|---|
| 1 | 346 | 346 | 381 | 364 |
| 2 | 7,176 | 14,352 | 9,000 | 8,805 |
| 3-5 | 7,454 | 27,797 | 11,708 | 11,244 |
| 6-10 | 3,608 | 27,160 | 8,585 | 7,960 |
| 11-24 | 2,658 | 42,190 | 11,934 | 10,584 |
| 25-49 | 1,210 | 42,029 | 9,971 | 9,001 |
| 50+ | 1,318 | 288,154 | 38,731 | 32,912 |
| Total | 23,770 | 442,028 | 90,310 |  |

Distinct clinicians in the file here: 408,119; with no group on any row: 56,241.

**TX, FL, GA, MS, AR, AL, KY, NC, physicians + APPs (by their NPPES code)**

| Clinicians in the group | Groups | Clinicians (summed over groups) | Sites (summed over groups) | Distinct sites |
|---|---|---|---|---|
| 1 | 1,112 | 1,112 | 1,304 | 1,282 |
| 2 | 4,590 | 9,180 | 6,019 | 5,865 |
| 3-5 | 5,106 | 19,132 | 8,603 | 8,192 |
| 6-10 | 2,670 | 20,232 | 6,929 | 6,354 |
| 11-24 | 2,206 | 35,139 | 10,610 | 9,273 |
| 25-49 | 1,066 | 37,007 | 9,040 | 8,126 |
| 50+ | 1,150 | 256,624 | 34,287 | 28,733 |
| Total | 17,900 | 378,426 | 76,792 |  |

Distinct clinicians in the file here: 321,085; with no group on any row: 27,193.

#### Question 6

**Medicare groups by number of sites, TX, FL, GA, MS, AR, AL, KY, NC**

| Sites | Groups | Sites (summed) | Clinicians (summed) |
|---|---|---|---|
| 1 | 13,491 | 13,491 | 66,970 |
| 2-4 | 7,068 | 17,635 | 70,834 |
| 5-9 | 1,578 | 10,189 | 46,945 |
| 10-24 | 1,092 | 16,249 | 82,427 |
| 25+ | 541 | 32,746 | 174,852 |
| Total | 23,770 | 90,310 | 442,028 |

Top 20 by sites (all 50 in `top50-medicare-groups-southeast8.csv`):

| # | Group (CMS facility name, most common) | org_pac_id | Sites | Clinicians | States |
|---|---|---|---|---|---|
| 1 | MORI BEAN AND BROOKS INC | 8820077878 | 505 | 807 | 7 |
| 2 | SINGLETON ASSOCIATES PA | 6305731118 | 420 | 743 | 7 |
| 3 | NOVANT HEALTH MEDICAL GROUP, LLC | 1153234893 | 407 | 2,436 | 1 |
| 4 | BAPTIST HEALTH MEDICAL GROUP INC | 5597867184 | 353 | 2,310 | 1 |
| 5 | WELLSTAR MEDICAL GROUP LLC | 6709065402 | 284 | 3,094 | 1 |
| 6 | CAROLINAS PHYSICIANS NETWORK INC | 3375449655 | 278 | 2,266 | 5 |
| 7 | TEXAS HEALTH PHYSICIANS GROUP | 4385535954 | 276 | 1,366 | 1 |
| 8 | UNIVERSITY OF MIAMI | 3274795109 | 273 | 2,413 | 1 |
| 9 | BHS PHYSICIANS NETWORK, INC | 7315019593 | 261 | 716 | 1 |
| 10 | HEALTHTEXAS PROVIDER NETWORK | 1355254210 | 254 | 2,726 | 1 |
| 11 | MILLENNIUM PHYSICIAN GROUP LLC | 9830244433 | 249 | 987 | 1 |
| 12 | ORLANDO HEALTH MEDICAL GROUP INC | 9537059084 | 245 | 2,338 | 1 |
| 13 | TEXAS ONCOLOGY PA | 5395658934 | 241 | 1,022 | 1 |
| 14 | VOHRA POST ACUTE CARE PHYSICIANS OF TEXAS, PLLC | 0042447682 | 226 | 44 | 1 |
| 15 | FLORIDA WOMAN CARE LLC | 5395807218 | 224 | 620 | 2 |
| 16 | COMMUNITY MEDICAL ASSOCIATES INC | 7012811284 | 210 | 1,258 | 1 |
| 17 | CHRISTUS TRINITY CLINIC TEXAS | 3072426741 | 209 | 1,471 | 2 |
| 18 | ON SITE DERMATOLOGY LLC | 5991736837 | 206 | 12 | 1 |
| 19 | U S ANESTHESIA PARTNERS OF TEXAS, PA | 7315850351 | 201 | 2,781 | 1 |
| 20 | NORTHSIDE RADIOLOGY ASSOCIATES LLC | 4486555398 | 193 | 254 | 7 |

**Dental organizations (NPI-2) by number of sites, TX, FL, GA, MS, AR, AL, KY, NC**

| Sites | Organizations | Sites (summed) |
|---|---|---|
| 1 | 33,719 | 33,719 |
| 2-4 | 498 | 1,115 |
| 5-9 | 44 | 287 |
| 10-24 | 14 | 175 |
| 25+ | 4 | 154 |
| Total | 34,279 | 35,450 |

Top 20 by sites (all 50 in `top50-dental-orgs-southeast8.csv`). Clinician counts are not available for these: NPPES does not tie dentists to an organization NPI.

| # | Organization (NPPES name) | NPI | Sites | States |
|---|---|---|---|---|
| 1 | COAST FLORIDA P.A. | 1730287673 | 45 | 1 |
| 2 | SCOTT LAW ORTHO CORP, PC | 1689109977 | 39 | 1 |
| 3 | DR. DANA E. FENDER, D.M.D., P.C. | 1326537523 | 38 | 1 |
| 4 | COAST DENTAL P.A. | 1992803860 | 32 | 1 |
| 5 | WH AR DENTAL PLLC | 1326825944 | 18 | 1 |
| 6 | STONECREEK DENTAL OF ALABAMA | 1356001630 | 18 | 1 |
| 7 | SD ORTHODONTICS, PA | 1366067282 | 15 | 1 |
| 8 | STONECREEK DENTAL OF ALABAMA | 1689217309 | 14 | 1 |
| 9 | STONECREEK DENTAL OF ALABAMA | 1255981775 | 13 | 1 |
| 10 | CHILDREN AND TEEN DENTAL GROUP OF FLORIDA | 1982072633 | 12 | 1 |
| 11 | PURE DENTAL ORTHODONTICS, PLLC | 1124595970 | 11 | 1 |
| 12 | THE DENTAL GROUP LLC | 1285309724 | 11 | 1 |
| 13 | BURROW, WELCHEL, CULP & MOORE, PLLC | 1578785994 | 11 | 1 |
| 14 | PANHANDLE PEDIATRIC DENTISTRY, PLLC | 1972855773 | 11 | 1 |
| 15 | ATLANTA METRO DENTAL SERVICES, PLLC | 1992387401 | 11 | 1 |
| 16 | BURGOS DENTAL SERVICES LLC | 1316785314 | 10 | 1 |
| 17 | ORTHO 7TO7 PLLC | 1427930791 | 10 | 1 |
| 18 | SOH OF TEXAS SAMSON LIU PLLC | 1891291712 | 10 | 1 |
| 19 | ROCK DENTAL FLORIDA PLLC | 1144946963 | 9 | 1 |
| 20 | MC DENTAL LLC | 1174181119 | 9 | 1 |

## Caveats

- Shared medical buildings: method A counts everyone listing one street address as one location, so a medical office building or hospital campus with many separate practices reads as one large practice. The hospital split removes only addresses that also hold a hospital NPI-2; medical office buildings next to a hospital, and campuses that bill under a parent hospital elsewhere, stay in.
- Suites: `clinics` and `provider_individuals` store only street line 1, so a suite counts only when NPPES wrote it on that line. Two practices in different suites of one building usually merge here.
- NPPES addresses are self-reported and often stale (some records untouched since 2007); clinicians who moved state were checked against Medicare for 138,150 people, and method A deliberately uses their NPPES address.
- Method B covers Medicare-enrolled clinicians only (CMS publishes no file for others), so dentists and clinicians who do not bill Medicare are mostly absent. A clinician can belong to several groups.
- Active: every directory row is active as of the last NPPES week applied; npi_activity reads only NPI-1 Medicare billing and PECOS enrollment.
- Dental organizations: many dental service organizations give each office its own NPI-2 rather than listing secondary locations, so their site counts here are floors and the same company can appear as many organizations.

## Every query run

### Database (read-only session, exported to CSV)

```sql
-- data_dates (started 2026-11-30 18:58:11 UTC)
select 'provider_individuals' as tbl, max(refreshed_at)::text as newest, count(*)::text as n from provider_individuals
 union all select 'clinics', max(created_at)::text, count(*)::text from clinics
 union all select 'clinic_secondary_locations', max(refreshed_at)::text, count(*)::text from clinic_secondary_locations
 union all select 'npi_activity', max(refreshed_at)::text, count(*)::text from npi_activity
 union all select 'npi_activity max last_medicare_activity_year', max(last_medicare_activity_year)::text, null from npi_activity
 union all select 'clinician_status release_date', max(release_date)::text, count(*)::text from clinician_status
 union all select 'clinician_medicare_sites release_date', max(release_date)::text, count(*)::text from clinician_medicare_sites
 union all select 'taxonomy_map', max(loaded_at)::text || ' NUCC ' || max(nucc_version), count(*)::text from taxonomy_map;

-- taxonomy_map (started 2026-11-30 18:58:37 UTC)
select nucc_code, grouping, classification, specialization, section from taxonomy_map;

-- individuals (started 2026-11-30 18:58:38 UTC)
select npi, taxonomy_code, address, zip, state, address_source, nppes_address, nppes_zip, nppes_state from provider_individuals;

-- clinics (started 2026-11-30 18:58:52 UTC)
select npi, name, taxonomy_code, address, zip, state from clinics;

-- secondary (started 2026-11-30 18:58:57 UTC)
select parent_npi, entity_type, taxonomy_code, address, address2, zip, state from clinic_secondary_locations;

-- npi_activity (started 2026-11-30 18:59:00 UTC)
select npi, last_medicare_activity_year, pecos_enrolled from npi_activity;

-- clinician_status (started 2026-11-30 18:59:03 UTC)
select npi, cardinality(org_pac_ids) as n_groups, sites, release_date from clinician_status;

-- clinician_medicare_sites (started 2026-11-30 18:59:05 UTC)
select npi, address, zip, state from clinician_medicare_sites;
```

### DuckDB on the runner, over those CSVs and the CMS file

```sql
-- address: uppercase, trimmed, spaces collapsed, suite kept
create macro norm(a) as upper(trim(regexp_replace(coalesce(a, ''), '\s+', ' ', 'g')));

-- ZIP: first five digits, a dropped leading zero restored
create macro zip5(z) as case
  when length(regexp_replace(coalesce(z, ''), '[^0-9]', '', 'g')) in (4, 8) then left('0' || regexp_replace(z, '[^0-9]', '', 'g'), 5)
  else left(regexp_replace(coalesce(z, ''), '[^0-9]', '', 'g'), 5) end;

create macro bucket(n) as case when n = 1 then '1' when n = 2 then '2' when n <= 5 then '3-5' when n <= 10 then '6-10'
  when n <= 24 then '11-24' when n <= 49 then '25-49' else '50+' end;

create macro sbucket(n) as case when n = 1 then '1' when n <= 4 then '2-4' when n <= 9 then '5-9' when n <= 24 then '10-24' else '25+' end;

create table tm as select * from read_csv('/home/runner/work/_temp/tam/taxonomy_map.csv', all_varchar=true, header=true);

create table ind_raw as select * from read_csv('/home/runner/work/_temp/tam/individuals.csv', all_varchar=true, header=true);

create table cli as select * from read_csv('/home/runner/work/_temp/tam/clinics.csv', all_varchar=true, header=true);

create table sec as select * from read_csv('/home/runner/work/_temp/tam/secondary.csv', all_varchar=true, header=true);

create table act as select * from read_csv('/home/runner/work/_temp/tam/npi_activity.csv', all_varchar=true, header=true);

create table cs as select * from read_csv('/home/runner/work/_temp/tam/clinician_status.csv', all_varchar=true, header=true);

create table cms_sites as select * from read_csv('/home/runner/work/_temp/tam/clinician_medicare_sites.csv', all_varchar=true, header=true);

create table dac_raw as select * from read_csv('/home/runner/work/_temp/tam/dac.csv', all_varchar=true, header=true, quote='"', escape='"', ignore_errors=false);

-- clinician kind by NUCC code: physician = grouping Allopathic & Osteopathic Physicians; dentist = grouping Dental Providers, classification Dentist (general and specialists); APP = grouping Physician Assistants & Advanced Practice Nursing Providers
create table kinds as select nucc_code as code,
  case when grouping = 'Allopathic & Osteopathic Physicians' then 'physician'
       when grouping = 'Dental Providers' and classification = 'Dentist' then 'dentist'
       when grouping = 'Physician Assistants & Advanced Practice Nursing Providers' then 'app' end as kind
  from tm;

-- clinicians at their NPPES practice address (the stored NPPES copy for those shown at a Medicare address)
create table ind as select r.npi, r.taxonomy_code as code, k.kind,
  norm(case when r.address_source = 'medicare' then coalesce(r.nppes_address, r.address) else r.address end) as addr,
  zip5(case when r.address_source = 'medicare' then coalesce(r.nppes_zip, r.zip) else r.zip end) as z,
  upper(trim(case when r.address_source = 'medicare' then coalesce(r.nppes_state, r.state) else r.state end)) as st
  from ind_raw r left join kinds k on k.code = r.taxonomy_code;

-- Medicare-active: last_medicare_activity_year >= 2023 or pecos_enrolled
create table medactive as select distinct npi from act
  where try_cast(last_medicare_activity_year as int) >= 2023 or lower(pecos_enrolled) in ('t', 'true');

-- hospital addresses: street line 1 + ZIP of every NPI-2 (clinics and secondary sites) with a NUCC Hospitals code
create table hosp as
  select distinct norm(c.address) as addr, zip5(c.zip) as z from cli c join tm on tm.nucc_code = c.taxonomy_code where tm.grouping = 'Hospitals'
  union
  select distinct norm(s.address), zip5(s.zip) from sec s join tm on tm.nucc_code = s.taxonomy_code where s.entity_type = '2' and tm.grouping = 'Hospitals';

-- CMS Doctors and Clinicians rows: site = address lines 1 and 2 + ZIP
create table dac as select NPI as npi, org_pac_id as org, "Facility Name" as fac,
  norm(adr_ln_1 || ' ' || coalesce(adr_ln_2, '')) as site, zip5("ZIP Code") as z, upper(trim("State")) as st
  from dac_raw;

-- dental organization codes: an NPI-2 under a Dentist code, or Clinic/Center, Dental (261QD0000X)
create table dental_codes as select nucc_code as code from tm
  where (grouping = 'Dental Providers' and classification = 'Dentist') or nucc_code = '261QD0000X';

select count(*) from dac;

-- Q1 United States
select
      count(distinct npi) filter (where kind = 'physician'),
      count(distinct npi) filter (where kind = 'dentist'),
      count(distinct npi) filter (where kind = 'app'),
      count(distinct npi) filter (where kind = 'physician' and npi in (select npi from medactive)),
      count(distinct npi) filter (where kind = 'dentist' and npi in (select npi from medactive)),
      count(distinct npi) filter (where kind = 'app' and npi in (select npi from medactive))
      from ind where true;

-- Q1 Tennessee
select
      count(distinct npi) filter (where kind = 'physician'),
      count(distinct npi) filter (where kind = 'dentist'),
      count(distinct npi) filter (where kind = 'app'),
      count(distinct npi) filter (where kind = 'physician' and npi in (select npi from medactive)),
      count(distinct npi) filter (where kind = 'dentist' and npi in (select npi from medactive)),
      count(distinct npi) filter (where kind = 'app' and npi in (select npi from medactive))
      from ind where st in ('TN');

-- Q1 TX, FL, GA, MS, AR, AL, KY, NC
select
      count(distinct npi) filter (where kind = 'physician'),
      count(distinct npi) filter (where kind = 'dentist'),
      count(distinct npi) filter (where kind = 'app'),
      count(distinct npi) filter (where kind = 'physician' and npi in (select npi from medactive)),
      count(distinct npi) filter (where kind = 'dentist' and npi in (select npi from medactive)),
      count(distinct npi) filter (where kind = 'app' and npi in (select npi from medactive))
      from ind where st in ('TX', 'FL', 'GA', 'MS', 'AR', 'AL', 'KY', 'NC');

-- Q1 uncoded rows
select count(*) filter (where code is null or code = ''), count(*) filter (where code is not null and code <> '' and kind is null and code not in (select nucc_code from tm)) from ind;

-- Q2 United States Physicians all active
create or replace temp table locs as
      select l.addr, l.z, l.n, (h.addr is not null) as hosp from (
        select addr, z, count(distinct npi) as n from ind
        where kind in ('physician') and addr <> '' and length(z) = 5 and true 
        group by addr, z) l
      left join hosp h on h.addr = l.addr and h.z = l.z;

-- Q2 United States Physicians all active buckets
select bucket(n), count(*), sum(n), count(*) filter (where hosp), coalesce(sum(n) filter (where hosp), 0),
        count(*) filter (where not hosp), coalesce(sum(n) filter (where not hosp), 0) from locs group by 1;

-- Q2 United States Physicians all active no usable address
select count(distinct npi) from ind where kind in ('physician') and (addr = '' or length(z) <> 5) and true;

-- Q2 United States Dentists all active
create or replace temp table locs as
      select l.addr, l.z, l.n, (h.addr is not null) as hosp from (
        select addr, z, count(distinct npi) as n from ind
        where kind in ('dentist') and addr <> '' and length(z) = 5 and true 
        group by addr, z) l
      left join hosp h on h.addr = l.addr and h.z = l.z;

-- Q2 United States Dentists all active buckets
select bucket(n), count(*), sum(n), count(*) filter (where hosp), coalesce(sum(n) filter (where hosp), 0),
        count(*) filter (where not hosp), coalesce(sum(n) filter (where not hosp), 0) from locs group by 1;

-- Q2 United States Dentists all active no usable address
select count(distinct npi) from ind where kind in ('dentist') and (addr = '' or length(z) <> 5) and true;

-- Q2 United States Physicians + APPs all active
create or replace temp table locs as
      select l.addr, l.z, l.n, (h.addr is not null) as hosp from (
        select addr, z, count(distinct npi) as n from ind
        where kind in ('physician','app') and addr <> '' and length(z) = 5 and true 
        group by addr, z) l
      left join hosp h on h.addr = l.addr and h.z = l.z;

-- Q2 United States Physicians + APPs all active buckets
select bucket(n), count(*), sum(n), count(*) filter (where hosp), coalesce(sum(n) filter (where hosp), 0),
        count(*) filter (where not hosp), coalesce(sum(n) filter (where not hosp), 0) from locs group by 1;

-- Q2 United States Physicians + APPs all active no usable address
select count(distinct npi) from ind where kind in ('physician','app') and (addr = '' or length(z) <> 5) and true;

-- Q2 United States Physicians Medicare-active
create or replace temp table locs as
      select l.addr, l.z, l.n, (h.addr is not null) as hosp from (
        select addr, z, count(distinct npi) as n from ind
        where kind in ('physician') and addr <> '' and length(z) = 5 and true and npi in (select npi from medactive)
        group by addr, z) l
      left join hosp h on h.addr = l.addr and h.z = l.z;

-- Q2 United States Physicians Medicare-active buckets
select bucket(n), count(*), sum(n), count(*) filter (where hosp), coalesce(sum(n) filter (where hosp), 0),
        count(*) filter (where not hosp), coalesce(sum(n) filter (where not hosp), 0) from locs group by 1;

-- Q2 United States Physicians Medicare-active no usable address
select count(distinct npi) from ind where kind in ('physician') and (addr = '' or length(z) <> 5) and true and npi in (select npi from medactive);

-- Q2 United States Dentists Medicare-active
create or replace temp table locs as
      select l.addr, l.z, l.n, (h.addr is not null) as hosp from (
        select addr, z, count(distinct npi) as n from ind
        where kind in ('dentist') and addr <> '' and length(z) = 5 and true and npi in (select npi from medactive)
        group by addr, z) l
      left join hosp h on h.addr = l.addr and h.z = l.z;

-- Q2 United States Dentists Medicare-active buckets
select bucket(n), count(*), sum(n), count(*) filter (where hosp), coalesce(sum(n) filter (where hosp), 0),
        count(*) filter (where not hosp), coalesce(sum(n) filter (where not hosp), 0) from locs group by 1;

-- Q2 United States Dentists Medicare-active no usable address
select count(distinct npi) from ind where kind in ('dentist') and (addr = '' or length(z) <> 5) and true and npi in (select npi from medactive);

-- Q2 United States Physicians + APPs Medicare-active
create or replace temp table locs as
      select l.addr, l.z, l.n, (h.addr is not null) as hosp from (
        select addr, z, count(distinct npi) as n from ind
        where kind in ('physician','app') and addr <> '' and length(z) = 5 and true and npi in (select npi from medactive)
        group by addr, z) l
      left join hosp h on h.addr = l.addr and h.z = l.z;

-- Q2 United States Physicians + APPs Medicare-active buckets
select bucket(n), count(*), sum(n), count(*) filter (where hosp), coalesce(sum(n) filter (where hosp), 0),
        count(*) filter (where not hosp), coalesce(sum(n) filter (where not hosp), 0) from locs group by 1;

-- Q2 United States Physicians + APPs Medicare-active no usable address
select count(distinct npi) from ind where kind in ('physician','app') and (addr = '' or length(z) <> 5) and true and npi in (select npi from medactive);

-- Q3 hospital addresses
select count(*) from hosp;

-- Q4 United States all Medicare clinicians
create or replace temp table g as select org, count(distinct npi) as clin, count(distinct site || '|' || z) as sites
          from dac where org <> '' and true and true group by org;

-- Q4 United States all Medicare clinicians buckets
select bucket(clin), count(*), sum(clin), sum(sites) from g group by 1;

-- Q4 United States all Medicare clinicians distinct sites per bucket
select bucket(g.clin), count(distinct d.site || '|' || d.z) from dac d join g on g.org = d.org
          where true and true group by 1;

-- Q4 United States all Medicare clinicians no group
select count(*) from (select npi, max(case when org <> '' then 1 else 0 end) as has from dac
          where true and true group by npi) where has = 0;

-- Q4 United States all Medicare clinicians clinicians
select count(distinct npi) from dac where true and true;

-- Q4 United States physicians + APPs (by their NPPES code)
create or replace temp table g as select org, count(distinct npi) as clin, count(distinct site || '|' || z) as sites
          from dac where org <> '' and true and npi in (select npi from ind where kind in ('physician','app')) group by org;

-- Q4 United States physicians + APPs (by their NPPES code) buckets
select bucket(clin), count(*), sum(clin), sum(sites) from g group by 1;

-- Q4 United States physicians + APPs (by their NPPES code) distinct sites per bucket
select bucket(g.clin), count(distinct d.site || '|' || d.z) from dac d join g on g.org = d.org
          where true and d.npi in (select npi from ind where kind in ('physician','app')) group by 1;

-- Q4 United States physicians + APPs (by their NPPES code) no group
select count(*) from (select npi, max(case when org <> '' then 1 else 0 end) as has from dac
          where true and npi in (select npi from ind where kind in ('physician','app')) group by npi) where has = 0;

-- Q4 United States physicians + APPs (by their NPPES code) clinicians
select count(distinct npi) from dac where true and npi in (select npi from ind where kind in ('physician','app'));

-- Q4 clinician_status
select count(*), count(*) filter (where try_cast(n_groups as int) = 0) from cs;

-- Q4 directory physicians+APPs not in CMS file
select count(distinct npi) from ind where kind in ('physician','app') and npi not in (select npi from dac);

-- Q5
select case
    when c.taxonomy_code = '193200000X' then 'Physician group practice, multi-specialty (193200000X)'
    when c.taxonomy_code = '193400000X' then 'Physician group practice, single specialty (193400000X)'
    when tm.grouping = 'Allopathic & Osteopathic Physicians' then 'Organization under a physician specialty code'
    when tm.grouping = 'Physician Assistants & Advanced Practice Nursing Providers' then 'Organization under a PA or advanced practice nursing code'
    when c.taxonomy_code in (select code from dental_codes) then 'Dental organization (Dentist codes or 261QD0000X)'
    when c.taxonomy_code = '261QU0200X' then 'Urgent care (261QU0200X)'
    when tm.grouping = 'Hospitals' then 'Hospital (grouping Hospitals)'
    when tm.classification = 'Clinic/Center' then 'Other clinic or center (classification Clinic/Center)'
    when c.taxonomy_code is null or c.taxonomy_code = '' then 'No taxonomy code'
    else 'Every other NPI-2 type (broken down below)' end as t, count(distinct c.npi)
  from cli c left join tm on tm.nucc_code = c.taxonomy_code group by 1 order by 2 desc;

-- Q5 every other, by NUCC grouping
select coalesce(tm.grouping, 'code not in taxonomy_map'), count(distinct c.npi) from cli c left join tm on tm.nucc_code = c.taxonomy_code
  where not (c.taxonomy_code in ('193200000X', '193400000X', '261QU0200X') or c.taxonomy_code in (select code from dental_codes)
    or coalesce(tm.grouping, '') in ('Allopathic & Osteopathic Physicians', 'Physician Assistants & Advanced Practice Nursing Providers', 'Hospitals')
    or coalesce(tm.classification, '') = 'Clinic/Center' or coalesce(c.taxonomy_code, '') = '')
  group by 1 order by 2 desc;

-- Q5 physician-code organizations by classification, top 15
select tm.classification, count(distinct c.npi) from cli c join tm on tm.nucc_code = c.taxonomy_code
  where tm.grouping = 'Allopathic & Osteopathic Physicians' group by 1 order by 2 desc limit 15;

-- Q6 United States Medicare groups
create or replace temp table g6 as select org, count(distinct site || '|' || z) as sites, count(distinct npi) as clin,
        count(distinct st) as states, mode(fac) as name from dac where org <> '' and true group by org;

-- Q6 United States Medicare groups buckets
select sbucket(sites), count(*), sum(sites), sum(clin) from g6 group by 1;

-- Q6 United States Medicare groups top 50
select org, name, sites, clin, states from g6 order by sites desc, clin desc, org limit 50;

-- Q6 United States dental organizations
create or replace temp table d6 as
      with orgs as (select npi, max(name) as name from cli where taxonomy_code in (select code from dental_codes) group by npi),
      sites as (
        select c.npi, norm(c.address) as addr, zip5(c.zip) as z, upper(trim(c.state)) as st from cli c join orgs o on o.npi = c.npi
        union
        select s.parent_npi, norm(s.address), zip5(s.zip), upper(trim(s.state)) from sec s join orgs o on o.npi = s.parent_npi where s.entity_type = '2')
      select o.npi, o.name, count(distinct s.addr || '|' || s.z) as sites, count(distinct s.st) as states
      from orgs o join sites s on s.npi = o.npi where s.addr <> '' and true group by o.npi, o.name;

-- Q6 United States dental organizations buckets
select sbucket(sites), count(*), sum(sites) from d6 group by 1;

-- Q6 United States dental organizations top 50
select npi, name, sites, states from d6 order by sites desc, npi limit 50;

-- Q2 Tennessee Physicians all active
create or replace temp table locs as
      select l.addr, l.z, l.n, (h.addr is not null) as hosp from (
        select addr, z, count(distinct npi) as n from ind
        where kind in ('physician') and addr <> '' and length(z) = 5 and st in ('TN') 
        group by addr, z) l
      left join hosp h on h.addr = l.addr and h.z = l.z;

-- Q2 Tennessee Physicians all active buckets
select bucket(n), count(*), sum(n), count(*) filter (where hosp), coalesce(sum(n) filter (where hosp), 0),
        count(*) filter (where not hosp), coalesce(sum(n) filter (where not hosp), 0) from locs group by 1;

-- Q2 Tennessee Physicians all active no usable address
select count(distinct npi) from ind where kind in ('physician') and (addr = '' or length(z) <> 5) and st in ('TN');

-- Q2 Tennessee Dentists all active
create or replace temp table locs as
      select l.addr, l.z, l.n, (h.addr is not null) as hosp from (
        select addr, z, count(distinct npi) as n from ind
        where kind in ('dentist') and addr <> '' and length(z) = 5 and st in ('TN') 
        group by addr, z) l
      left join hosp h on h.addr = l.addr and h.z = l.z;

-- Q2 Tennessee Dentists all active buckets
select bucket(n), count(*), sum(n), count(*) filter (where hosp), coalesce(sum(n) filter (where hosp), 0),
        count(*) filter (where not hosp), coalesce(sum(n) filter (where not hosp), 0) from locs group by 1;

-- Q2 Tennessee Dentists all active no usable address
select count(distinct npi) from ind where kind in ('dentist') and (addr = '' or length(z) <> 5) and st in ('TN');

-- Q2 Tennessee Physicians + APPs all active
create or replace temp table locs as
      select l.addr, l.z, l.n, (h.addr is not null) as hosp from (
        select addr, z, count(distinct npi) as n from ind
        where kind in ('physician','app') and addr <> '' and length(z) = 5 and st in ('TN') 
        group by addr, z) l
      left join hosp h on h.addr = l.addr and h.z = l.z;

-- Q2 Tennessee Physicians + APPs all active buckets
select bucket(n), count(*), sum(n), count(*) filter (where hosp), coalesce(sum(n) filter (where hosp), 0),
        count(*) filter (where not hosp), coalesce(sum(n) filter (where not hosp), 0) from locs group by 1;

-- Q2 Tennessee Physicians + APPs all active no usable address
select count(distinct npi) from ind where kind in ('physician','app') and (addr = '' or length(z) <> 5) and st in ('TN');

-- Q2 Tennessee Physicians Medicare-active
create or replace temp table locs as
      select l.addr, l.z, l.n, (h.addr is not null) as hosp from (
        select addr, z, count(distinct npi) as n from ind
        where kind in ('physician') and addr <> '' and length(z) = 5 and st in ('TN') and npi in (select npi from medactive)
        group by addr, z) l
      left join hosp h on h.addr = l.addr and h.z = l.z;

-- Q2 Tennessee Physicians Medicare-active buckets
select bucket(n), count(*), sum(n), count(*) filter (where hosp), coalesce(sum(n) filter (where hosp), 0),
        count(*) filter (where not hosp), coalesce(sum(n) filter (where not hosp), 0) from locs group by 1;

-- Q2 Tennessee Physicians Medicare-active no usable address
select count(distinct npi) from ind where kind in ('physician') and (addr = '' or length(z) <> 5) and st in ('TN') and npi in (select npi from medactive);

-- Q2 Tennessee Dentists Medicare-active
create or replace temp table locs as
      select l.addr, l.z, l.n, (h.addr is not null) as hosp from (
        select addr, z, count(distinct npi) as n from ind
        where kind in ('dentist') and addr <> '' and length(z) = 5 and st in ('TN') and npi in (select npi from medactive)
        group by addr, z) l
      left join hosp h on h.addr = l.addr and h.z = l.z;

-- Q2 Tennessee Dentists Medicare-active buckets
select bucket(n), count(*), sum(n), count(*) filter (where hosp), coalesce(sum(n) filter (where hosp), 0),
        count(*) filter (where not hosp), coalesce(sum(n) filter (where not hosp), 0) from locs group by 1;

-- Q2 Tennessee Dentists Medicare-active no usable address
select count(distinct npi) from ind where kind in ('dentist') and (addr = '' or length(z) <> 5) and st in ('TN') and npi in (select npi from medactive);

-- Q2 Tennessee Physicians + APPs Medicare-active
create or replace temp table locs as
      select l.addr, l.z, l.n, (h.addr is not null) as hosp from (
        select addr, z, count(distinct npi) as n from ind
        where kind in ('physician','app') and addr <> '' and length(z) = 5 and st in ('TN') and npi in (select npi from medactive)
        group by addr, z) l
      left join hosp h on h.addr = l.addr and h.z = l.z;

-- Q2 Tennessee Physicians + APPs Medicare-active buckets
select bucket(n), count(*), sum(n), count(*) filter (where hosp), coalesce(sum(n) filter (where hosp), 0),
        count(*) filter (where not hosp), coalesce(sum(n) filter (where not hosp), 0) from locs group by 1;

-- Q2 Tennessee Physicians + APPs Medicare-active no usable address
select count(distinct npi) from ind where kind in ('physician','app') and (addr = '' or length(z) <> 5) and st in ('TN') and npi in (select npi from medactive);

-- Q4 Tennessee all Medicare clinicians
create or replace temp table g as select org, count(distinct npi) as clin, count(distinct site || '|' || z) as sites
          from dac where org <> '' and st in ('TN') and true group by org;

-- Q4 Tennessee all Medicare clinicians buckets
select bucket(clin), count(*), sum(clin), sum(sites) from g group by 1;

-- Q4 Tennessee all Medicare clinicians distinct sites per bucket
select bucket(g.clin), count(distinct d.site || '|' || d.z) from dac d join g on g.org = d.org
          where d.st in ('TN') and true group by 1;

-- Q4 Tennessee all Medicare clinicians no group
select count(*) from (select npi, max(case when org <> '' then 1 else 0 end) as has from dac
          where st in ('TN') and true group by npi) where has = 0;

-- Q4 Tennessee all Medicare clinicians clinicians
select count(distinct npi) from dac where st in ('TN') and true;

-- Q4 Tennessee physicians + APPs (by their NPPES code)
create or replace temp table g as select org, count(distinct npi) as clin, count(distinct site || '|' || z) as sites
          from dac where org <> '' and st in ('TN') and npi in (select npi from ind where kind in ('physician','app')) group by org;

-- Q4 Tennessee physicians + APPs (by their NPPES code) buckets
select bucket(clin), count(*), sum(clin), sum(sites) from g group by 1;

-- Q4 Tennessee physicians + APPs (by their NPPES code) distinct sites per bucket
select bucket(g.clin), count(distinct d.site || '|' || d.z) from dac d join g on g.org = d.org
          where d.st in ('TN') and d.npi in (select npi from ind where kind in ('physician','app')) group by 1;

-- Q4 Tennessee physicians + APPs (by their NPPES code) no group
select count(*) from (select npi, max(case when org <> '' then 1 else 0 end) as has from dac
          where st in ('TN') and npi in (select npi from ind where kind in ('physician','app')) group by npi) where has = 0;

-- Q4 Tennessee physicians + APPs (by their NPPES code) clinicians
select count(distinct npi) from dac where st in ('TN') and npi in (select npi from ind where kind in ('physician','app'));

-- Q6 Tennessee Medicare groups
create or replace temp table g6 as select org, count(distinct site || '|' || z) as sites, count(distinct npi) as clin,
        count(distinct st) as states, mode(fac) as name from dac where org <> '' and st in ('TN') group by org;

-- Q6 Tennessee Medicare groups buckets
select sbucket(sites), count(*), sum(sites), sum(clin) from g6 group by 1;

-- Q6 Tennessee Medicare groups top 50
select org, name, sites, clin, states from g6 order by sites desc, clin desc, org limit 50;

-- Q6 Tennessee dental organizations
create or replace temp table d6 as
      with orgs as (select npi, max(name) as name from cli where taxonomy_code in (select code from dental_codes) group by npi),
      sites as (
        select c.npi, norm(c.address) as addr, zip5(c.zip) as z, upper(trim(c.state)) as st from cli c join orgs o on o.npi = c.npi
        union
        select s.parent_npi, norm(s.address), zip5(s.zip), upper(trim(s.state)) from sec s join orgs o on o.npi = s.parent_npi where s.entity_type = '2')
      select o.npi, o.name, count(distinct s.addr || '|' || s.z) as sites, count(distinct s.st) as states
      from orgs o join sites s on s.npi = o.npi where s.addr <> '' and s.st in ('TN') group by o.npi, o.name;

-- Q6 Tennessee dental organizations buckets
select sbucket(sites), count(*), sum(sites) from d6 group by 1;

-- Q6 Tennessee dental organizations top 50
select npi, name, sites, states from d6 order by sites desc, npi limit 50;

-- Q2 TX, FL, GA, MS, AR, AL, KY, NC Physicians all active
create or replace temp table locs as
      select l.addr, l.z, l.n, (h.addr is not null) as hosp from (
        select addr, z, count(distinct npi) as n from ind
        where kind in ('physician') and addr <> '' and length(z) = 5 and st in ('TX', 'FL', 'GA', 'MS', 'AR', 'AL', 'KY', 'NC') 
        group by addr, z) l
      left join hosp h on h.addr = l.addr and h.z = l.z;

-- Q2 TX, FL, GA, MS, AR, AL, KY, NC Physicians all active buckets
select bucket(n), count(*), sum(n), count(*) filter (where hosp), coalesce(sum(n) filter (where hosp), 0),
        count(*) filter (where not hosp), coalesce(sum(n) filter (where not hosp), 0) from locs group by 1;

-- Q2 TX, FL, GA, MS, AR, AL, KY, NC Physicians all active no usable address
select count(distinct npi) from ind where kind in ('physician') and (addr = '' or length(z) <> 5) and st in ('TX', 'FL', 'GA', 'MS', 'AR', 'AL', 'KY', 'NC');

-- Q2 TX, FL, GA, MS, AR, AL, KY, NC Dentists all active
create or replace temp table locs as
      select l.addr, l.z, l.n, (h.addr is not null) as hosp from (
        select addr, z, count(distinct npi) as n from ind
        where kind in ('dentist') and addr <> '' and length(z) = 5 and st in ('TX', 'FL', 'GA', 'MS', 'AR', 'AL', 'KY', 'NC') 
        group by addr, z) l
      left join hosp h on h.addr = l.addr and h.z = l.z;

-- Q2 TX, FL, GA, MS, AR, AL, KY, NC Dentists all active buckets
select bucket(n), count(*), sum(n), count(*) filter (where hosp), coalesce(sum(n) filter (where hosp), 0),
        count(*) filter (where not hosp), coalesce(sum(n) filter (where not hosp), 0) from locs group by 1;

-- Q2 TX, FL, GA, MS, AR, AL, KY, NC Dentists all active no usable address
select count(distinct npi) from ind where kind in ('dentist') and (addr = '' or length(z) <> 5) and st in ('TX', 'FL', 'GA', 'MS', 'AR', 'AL', 'KY', 'NC');

-- Q2 TX, FL, GA, MS, AR, AL, KY, NC Physicians + APPs all active
create or replace temp table locs as
      select l.addr, l.z, l.n, (h.addr is not null) as hosp from (
        select addr, z, count(distinct npi) as n from ind
        where kind in ('physician','app') and addr <> '' and length(z) = 5 and st in ('TX', 'FL', 'GA', 'MS', 'AR', 'AL', 'KY', 'NC') 
        group by addr, z) l
      left join hosp h on h.addr = l.addr and h.z = l.z;

-- Q2 TX, FL, GA, MS, AR, AL, KY, NC Physicians + APPs all active buckets
select bucket(n), count(*), sum(n), count(*) filter (where hosp), coalesce(sum(n) filter (where hosp), 0),
        count(*) filter (where not hosp), coalesce(sum(n) filter (where not hosp), 0) from locs group by 1;

-- Q2 TX, FL, GA, MS, AR, AL, KY, NC Physicians + APPs all active no usable address
select count(distinct npi) from ind where kind in ('physician','app') and (addr = '' or length(z) <> 5) and st in ('TX', 'FL', 'GA', 'MS', 'AR', 'AL', 'KY', 'NC');

-- Q2 TX, FL, GA, MS, AR, AL, KY, NC Physicians Medicare-active
create or replace temp table locs as
      select l.addr, l.z, l.n, (h.addr is not null) as hosp from (
        select addr, z, count(distinct npi) as n from ind
        where kind in ('physician') and addr <> '' and length(z) = 5 and st in ('TX', 'FL', 'GA', 'MS', 'AR', 'AL', 'KY', 'NC') and npi in (select npi from medactive)
        group by addr, z) l
      left join hosp h on h.addr = l.addr and h.z = l.z;

-- Q2 TX, FL, GA, MS, AR, AL, KY, NC Physicians Medicare-active buckets
select bucket(n), count(*), sum(n), count(*) filter (where hosp), coalesce(sum(n) filter (where hosp), 0),
        count(*) filter (where not hosp), coalesce(sum(n) filter (where not hosp), 0) from locs group by 1;

-- Q2 TX, FL, GA, MS, AR, AL, KY, NC Physicians Medicare-active no usable address
select count(distinct npi) from ind where kind in ('physician') and (addr = '' or length(z) <> 5) and st in ('TX', 'FL', 'GA', 'MS', 'AR', 'AL', 'KY', 'NC') and npi in (select npi from medactive);

-- Q2 TX, FL, GA, MS, AR, AL, KY, NC Dentists Medicare-active
create or replace temp table locs as
      select l.addr, l.z, l.n, (h.addr is not null) as hosp from (
        select addr, z, count(distinct npi) as n from ind
        where kind in ('dentist') and addr <> '' and length(z) = 5 and st in ('TX', 'FL', 'GA', 'MS', 'AR', 'AL', 'KY', 'NC') and npi in (select npi from medactive)
        group by addr, z) l
      left join hosp h on h.addr = l.addr and h.z = l.z;

-- Q2 TX, FL, GA, MS, AR, AL, KY, NC Dentists Medicare-active buckets
select bucket(n), count(*), sum(n), count(*) filter (where hosp), coalesce(sum(n) filter (where hosp), 0),
        count(*) filter (where not hosp), coalesce(sum(n) filter (where not hosp), 0) from locs group by 1;

-- Q2 TX, FL, GA, MS, AR, AL, KY, NC Dentists Medicare-active no usable address
select count(distinct npi) from ind where kind in ('dentist') and (addr = '' or length(z) <> 5) and st in ('TX', 'FL', 'GA', 'MS', 'AR', 'AL', 'KY', 'NC') and npi in (select npi from medactive);

-- Q2 TX, FL, GA, MS, AR, AL, KY, NC Physicians + APPs Medicare-active
create or replace temp table locs as
      select l.addr, l.z, l.n, (h.addr is not null) as hosp from (
        select addr, z, count(distinct npi) as n from ind
        where kind in ('physician','app') and addr <> '' and length(z) = 5 and st in ('TX', 'FL', 'GA', 'MS', 'AR', 'AL', 'KY', 'NC') and npi in (select npi from medactive)
        group by addr, z) l
      left join hosp h on h.addr = l.addr and h.z = l.z;

-- Q2 TX, FL, GA, MS, AR, AL, KY, NC Physicians + APPs Medicare-active buckets
select bucket(n), count(*), sum(n), count(*) filter (where hosp), coalesce(sum(n) filter (where hosp), 0),
        count(*) filter (where not hosp), coalesce(sum(n) filter (where not hosp), 0) from locs group by 1;

-- Q2 TX, FL, GA, MS, AR, AL, KY, NC Physicians + APPs Medicare-active no usable address
select count(distinct npi) from ind where kind in ('physician','app') and (addr = '' or length(z) <> 5) and st in ('TX', 'FL', 'GA', 'MS', 'AR', 'AL', 'KY', 'NC') and npi in (select npi from medactive);

-- Q4 TX, FL, GA, MS, AR, AL, KY, NC all Medicare clinicians
create or replace temp table g as select org, count(distinct npi) as clin, count(distinct site || '|' || z) as sites
          from dac where org <> '' and st in ('TX', 'FL', 'GA', 'MS', 'AR', 'AL', 'KY', 'NC') and true group by org;

-- Q4 TX, FL, GA, MS, AR, AL, KY, NC all Medicare clinicians buckets
select bucket(clin), count(*), sum(clin), sum(sites) from g group by 1;

-- Q4 TX, FL, GA, MS, AR, AL, KY, NC all Medicare clinicians distinct sites per bucket
select bucket(g.clin), count(distinct d.site || '|' || d.z) from dac d join g on g.org = d.org
          where d.st in ('TX', 'FL', 'GA', 'MS', 'AR', 'AL', 'KY', 'NC') and true group by 1;

-- Q4 TX, FL, GA, MS, AR, AL, KY, NC all Medicare clinicians no group
select count(*) from (select npi, max(case when org <> '' then 1 else 0 end) as has from dac
          where st in ('TX', 'FL', 'GA', 'MS', 'AR', 'AL', 'KY', 'NC') and true group by npi) where has = 0;

-- Q4 TX, FL, GA, MS, AR, AL, KY, NC all Medicare clinicians clinicians
select count(distinct npi) from dac where st in ('TX', 'FL', 'GA', 'MS', 'AR', 'AL', 'KY', 'NC') and true;

-- Q4 TX, FL, GA, MS, AR, AL, KY, NC physicians + APPs (by their NPPES code)
create or replace temp table g as select org, count(distinct npi) as clin, count(distinct site || '|' || z) as sites
          from dac where org <> '' and st in ('TX', 'FL', 'GA', 'MS', 'AR', 'AL', 'KY', 'NC') and npi in (select npi from ind where kind in ('physician','app')) group by org;

-- Q4 TX, FL, GA, MS, AR, AL, KY, NC physicians + APPs (by their NPPES code) buckets
select bucket(clin), count(*), sum(clin), sum(sites) from g group by 1;

-- Q4 TX, FL, GA, MS, AR, AL, KY, NC physicians + APPs (by their NPPES code) distinct sites per bucket
select bucket(g.clin), count(distinct d.site || '|' || d.z) from dac d join g on g.org = d.org
          where d.st in ('TX', 'FL', 'GA', 'MS', 'AR', 'AL', 'KY', 'NC') and d.npi in (select npi from ind where kind in ('physician','app')) group by 1;

-- Q4 TX, FL, GA, MS, AR, AL, KY, NC physicians + APPs (by their NPPES code) no group
select count(*) from (select npi, max(case when org <> '' then 1 else 0 end) as has from dac
          where st in ('TX', 'FL', 'GA', 'MS', 'AR', 'AL', 'KY', 'NC') and npi in (select npi from ind where kind in ('physician','app')) group by npi) where has = 0;

-- Q4 TX, FL, GA, MS, AR, AL, KY, NC physicians + APPs (by their NPPES code) clinicians
select count(distinct npi) from dac where st in ('TX', 'FL', 'GA', 'MS', 'AR', 'AL', 'KY', 'NC') and npi in (select npi from ind where kind in ('physician','app'));

-- Q6 TX, FL, GA, MS, AR, AL, KY, NC Medicare groups
create or replace temp table g6 as select org, count(distinct site || '|' || z) as sites, count(distinct npi) as clin,
        count(distinct st) as states, mode(fac) as name from dac where org <> '' and st in ('TX', 'FL', 'GA', 'MS', 'AR', 'AL', 'KY', 'NC') group by org;

-- Q6 TX, FL, GA, MS, AR, AL, KY, NC Medicare groups buckets
select sbucket(sites), count(*), sum(sites), sum(clin) from g6 group by 1;

-- Q6 TX, FL, GA, MS, AR, AL, KY, NC Medicare groups top 50
select org, name, sites, clin, states from g6 order by sites desc, clin desc, org limit 50;

-- Q6 TX, FL, GA, MS, AR, AL, KY, NC dental organizations
create or replace temp table d6 as
      with orgs as (select npi, max(name) as name from cli where taxonomy_code in (select code from dental_codes) group by npi),
      sites as (
        select c.npi, norm(c.address) as addr, zip5(c.zip) as z, upper(trim(c.state)) as st from cli c join orgs o on o.npi = c.npi
        union
        select s.parent_npi, norm(s.address), zip5(s.zip), upper(trim(s.state)) from sec s join orgs o on o.npi = s.parent_npi where s.entity_type = '2')
      select o.npi, o.name, count(distinct s.addr || '|' || s.z) as sites, count(distinct s.st) as states
      from orgs o join sites s on s.npi = o.npi where s.addr <> '' and s.st in ('TX', 'FL', 'GA', 'MS', 'AR', 'AL', 'KY', 'NC') group by o.npi, o.name;

-- Q6 TX, FL, GA, MS, AR, AL, KY, NC dental organizations buckets
select sbucket(sites), count(*), sum(sites) from d6 group by 1;

-- Q6 TX, FL, GA, MS, AR, AL, KY, NC dental organizations top 50
select npi, name, sites, states from d6 order by sites desc, npi limit 50;

```
