# Unmapped listings, 2026-12-04

Listings with no coordinates are never drawn on a map. This pass places them only by a Census match of the same house number and street in the same ZIP: exact, or written another way (a direction word, an ordinal, a state route, a space).

| Table | Without coordinates | With an address to try |
|---|---|---|
| clinics | 7484 | 7484 |
| provider_individuals | 59493 | 59493 |
| clinic_secondary_locations | 2980 | 2980 |

## Geocoding

| Table | Tried | Placed | Left unplaced | Geocoder failed |
|---|---|---|---|---|
| clinics | 6,413 | 9 | 6,404 | 0 |
| provider_individuals | 51,038 | 14 | 51,024 | 0 |
| clinic_secondary_locations | 2,549 | 1 | 2,548 | 0 |

Census exact 20, Census same address written another way 4 (one direction word, an ordinal, a state route's spelling or a space; same house number and ZIP), Google 0 (off unless a key is passed); anything else keeps no coordinates.

Why the rest were not placed: no match 42,114, a fuzzy (non-exact) match 16,461, matched in another ZIP 0, several equal matches 1,401.

Examples (public listing addresses):

| Why | Listed | Census matched |
|---|---|---|
| non_exact | 3980 HWY 9 E, LITTLE RIVER, SC 29566 | 3980 E STATE HWY 9, LITTLE RIVER, SC, 29566 |
| non_exact | 18503 PINES BLVD PEMBROKE PINES, PEMBROKE PINES, FL 33029 | 18503 PINES BLVD, PEMBROKE PINES, FL, 33029 |
| non_exact | 2041 GOERGIA AVE NW, WASHINGTON, DC 20060 | 2041 GEORGIA AVE NW, WASHINGTON, DC, 20060 |
| non_exact | 13875 PARK AVE. VICTORVILLE, CA, VICTORVILLE, CA 92392 | 13875 PARK AVE, VICTORVILLE, CA, 92392 |
| non_exact | 1500 RED RIVER ST, AUSTIN, TX 78701 | 1500 RED RIVER ST, AUSTIN, TX, 78712 |
| non_exact | 1201 HWY 71 S, HOT SPRINGS, SD 57747 | 1201 STATE HWY 71, HOT SPRINGS, SD, 57747 |
| non_exact | 849 FAIRMONT AVE, TOWSON, MD 21286 | 849 FAIRMOUNT AVE, TOWSON, MD, 21286 |
| non_exact | 601 DUBOCE AVE, SAN FRANCISCO, CA 94117 | 601 DUBOCE AVE, SAN FRANCISCO, CA, 94114 |
| non_exact | 340 NW COMMERCE DR, LAKE CITY, FL 32055 | 340 COMMERCE BLVD, LAKE CITY, FL, 32025 |
| non_exact | 1040 S BULLARD ST, OPELOUSAS, LA 70570 | 1040 BALLARD LN, OPELOUSAS, LA, 70570 |
| non_exact | 3081 TEAGARDEN ST, SAN LEANDRO, CA 94577 | 3081 TEAGARDEN RD, SAN LEANDRO, CA, 94577 |
| non_exact | 76 CRESENT WAY, QUINCY, CA 95970 | 76 CRESCENT ST, QUINCY, CA, 95971 |

Written: clinics=9 provider_individuals=14 clinic_secondary_locations=1 
