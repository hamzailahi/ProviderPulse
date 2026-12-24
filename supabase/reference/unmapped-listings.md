# Unmapped listings, 2026-12-24

Listings with no coordinates are never drawn on a map. This pass places them only by a Census match of the same house number and street in the same ZIP: exact, or written another way (a direction word, an ordinal, a state route, a space).

| Table | Without coordinates | With an address to try |
|---|---|---|
| clinics | 8831 | 8831 |
| provider_individuals | 71970 | 71970 |
| clinic_secondary_locations | 5713 | 5713 |

## Geocoding

| Table | Tried | Placed | Left unplaced | Geocoder failed |
|---|---|---|---|---|
| provider_individuals | 49,947 | 3 | 49,944 | 0 |
| clinic_secondary_locations | 3,973 | 0 | 3,973 | 0 |
| clinics | 6,080 | 1 | 6,079 | 0 |

Census exact 4, Census same address written another way 0 (one direction word, an ordinal, a state route's spelling or a space; same house number and ZIP), Google 0 (off unless a key is passed); anything else keeps no coordinates.

Why the rest were not placed: no match 42,457, a fuzzy (non-exact) match 15,950, matched in another ZIP 0, several equal matches 1,589.

Examples (public listing addresses):

| Why | Listed | Census matched |
|---|---|---|
| non_exact | 5423 VALLEY SORGE RD, CHARLOTTE, NC 28210 | 5423 VALLEY FORGE RD, CHARLOTTE, NC, 28210 |
| non_exact | 3398 E 143RD ST LOWR, CLEVELAND, OH 44120 | 3398 E 143RD ST, CLEVELAND, OH, 44120 |
| non_exact | 2500 RIKE DR, PINE BLUFF, AR 71603 | 2500 RIKE AVE, PINE BLUFF, AR, 71603 |
| non_exact | 370 S State Highway 121 N Ste 100, Coppell, TX 75019 | 370 N HWY 121, COPPELL, TX, 75019 |
| non_exact | 530 NE GLEN OAK AVE, PEORIA, IL 61637 | 530 NE GLEN OAK AVE, PEORIA, IL, 61603 |
| non_exact | 700 SOUTH MASON STREET, FORT COLLINS, CO 80523 | 700 S MASON ST, FORT COLLINS, CO, 80524 |
| non_exact | 11234 ANDERSON ST, LOMA LINDA, CA 92350 | 11234 ANDERSON ST, LOMA LINDA, CA, 92354 |
| non_exact | 101 Page St, New Bedford, MA 02740 | 101 PAGE RD, BEDFORD, MA, 01730 |
| non_exact | 2121 E COAST HWY STE 140, CORONA DEL MAR, CA 92625 | 2121 COAST BLVD, DEL MAR, CA, 92014 |
| non_exact | 1140 ABBOT RD UNIT 1042, EAST LANSING, MI 48826 | 1140 ABBOT RD, EAST LANSING, MI, 48823 |
| non_exact | 795 E SECOND STREET, POMONA, CA 91776 | 795 E 2ND ST, POMONA, CA, 91766 |
| non_exact | 61 CAMPUS DR, MARTINSBURG, WV 25404 | 61 CAMPUS RD, MARTINSBURG, WV, 25404 |

Written: clinics=1 provider_individuals=3 clinic_secondary_locations=0 
