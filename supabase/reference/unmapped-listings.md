# Unmapped listings, 2026-12-11

Listings with no coordinates are never drawn on a map. This pass places them only by a Census match of the same house number and street in the same ZIP: exact, or written another way (a direction word, an ordinal, a state route, a space).

| Table | Without coordinates | With an address to try |
|---|---|---|
| clinics | 7976 | 7976 |
| provider_individuals | 69119 | 69119 |
| clinic_secondary_locations | 3654 | 3654 |

## Geocoding

| Table | Tried | Placed | Left unplaced | Geocoder failed |
|---|---|---|---|---|
| provider_individuals | 51,392 | 1 | 32,594 | 18,797 |
| clinic_secondary_locations | 2,677 | 0 | 1,669 | 1,008 |
| clinics | 5,931 | 2 | 3,734 | 2,195 |

Census exact 3, Census same address written another way 0 (one direction word, an ordinal, a state route's spelling or a space; same house number and ZIP), Google 0 (off unless a key is passed); anything else keeps no coordinates.

Why the rest were not placed: no match 26,824, a fuzzy (non-exact) match 10,210, matched in another ZIP 0, several equal matches 963.

Examples (public listing addresses):

| Why | Listed | Census matched |
|---|---|---|
| non_exact | 600 N Kobayashi Ste 110, Webster, TX 77598 | 600 N KOBAYASHI RD, WEBSTER, TX, 77598 |
| non_exact | 2 UNIVERSITY PLZ STE 204, HACKENSACK, NJ 07601 | 2 UNIVERSITY PLAZA DR, HACKENSACK, NJ, 07601 |
| tie | 619 19TH ST S, BIRMINGHAM, AL 35249 |  |
| non_exact | 26 COURT ST, BROOKLYN, NY 11242 | 26 COURT ST, BROOKLYN, NY, 11201 |
| non_exact | 1200 N STATE ST, LOS ANGELES, CA 90089 | 1200 N STATE ST, LOS ANGELES, CA, 90033 |
| non_exact | 2600 N GESSNER DR, HOUSTON, TX 77080 | 2600 GESSNER RD, HOUSTON, TX, 77080 |
| non_exact | 7307 S REVERE PWKY UNIT 200, CENTENNIAL, CO 80112 | 7307 S REVERE PKWY, CENTENNIAL, CO, 80112 |
| non_exact | 4755 OGLETOWN STANTON RD, NEWARK, DE 19718 | 4755 OGLETOWN STANTON RD, NEWARK, DE, 19713 |
| tie | 374 WC ROAD 462, WILDWOOD, FL 34785 |  |
| non_exact | 300 W TIMBERDELL RD, NORMAN, OK 73019 | 300 W TIMBERDELL RD, NORMAN, OK, 73072 |
| non_exact | 8404 SCHULLER, HOUSTON, TX 77093 | 8404 SCHULLER RD, HOUSTON, TX, 77093 |
| non_exact | UNIVERSITY HEALTH CENTER, 4201 ST. ANTOINE STREET, DETROIT, MI 48201 | 4201 SAINT ANTOINE ST, DETROIT, MI, 48201 |

Written: clinics=2 provider_individuals=1 clinic_secondary_locations=0 
