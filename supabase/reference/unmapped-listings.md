# Unmapped listings, 2026-12-31

Listings with no coordinates are never drawn on a map. This pass places them only by a Census match of the same house number and street in the same ZIP: exact, or written another way (a direction word, an ordinal, a state route, a space).

| Table | Without coordinates | With an address to try |
|---|---|---|
| clinics | 9105 | 9105 |
| provider_individuals | 73085 | 73085 |
| clinic_secondary_locations | 6252 | 6252 |

## Geocoding

| Table | Tried | Placed | Left unplaced | Geocoder failed |
|---|---|---|---|---|
| provider_individuals | 49,582 | 6 | 49,576 | 0 |
| clinics | 6,195 | 10 | 6,185 | 0 |
| clinic_secondary_locations | 4,223 | 0 | 4,223 | 0 |

Census exact 15, Census same address written another way 1 (one direction word, an ordinal, a state route's spelling or a space; same house number and ZIP), Google 0 (off unless a key is passed); anything else keeps no coordinates.

Why the rest were not placed: no match 42,381, a fuzzy (non-exact) match 16,040, matched in another ZIP 0, several equal matches 1,563.

Examples (public listing addresses):

| Why | Listed | Census matched |
|---|---|---|
| non_exact | 12 EXECUTIVE PARK DRIVE NE EMORY UNIVERSITY SCHOOL OF M, ATLANTA, GA 30329 | 12 EXECUTIVE PARK DR NE, ATLANTA, GA, 30329 |
| non_exact | 2705 LIMITED LANE SW, OLYMPIA, WA 98502 | 2705 LIMITED LN NW, OLYMPIA, WA, 98502 |
| non_exact | 19825B N COVE RD # 1018, CORNELIUS, NC 28031 | 19825B NORTHCOVE RD, CORNELIUS, NC, 28031 |
| non_exact | 9015 5TH AVE LOWR LEVEL, BROOKLYN, NY 11209 | 9015 5TH AVE, BROOKLYN, NY, 11209 |
| non_exact | 1250 E MARSHALL ST, RICHMOND, VA 23219 | 1250 E MARSHALL ST, RICHMOND, VA, 23298 |
| non_exact | 5200 S MACADAM AVE STE 580, PORTLAND, OR 97239 | 5200 SW MACADAM AVE, PORTLAND, OR, 97239 |
| non_exact | 455 Toll Gate RD ASP Bldg, Warwick, RI 02886 | 455 TOLL GATE RD, WARWICK, RI, 02886 |
| non_exact | 300 S 3RD W, SODA SPRINGS, ID 83276 | 300 S 3RD ST W, SODA SPRINGS, ID, 83276 |
| non_exact | 2100 HIGHWAY 365, NEDERLAND, TX 77627 | 2100 E FM 365, NEDERLAND, TX, 77627 |
| non_exact | 1830 E MONUMENT ST STE 6-100, BALTIMORE, MD 21287 | 1830 E MONUMENT ST, BALTIMORE, MD, 21205 |
| non_exact | 33 MEDICAL CTR DR, MORGANTOWN, WV 26505 | 33 MEDICAL CENTER DR, MORGANTOWN, WV, 26506 |
| non_exact | 600 N WOLFE ST, BALTIMORE, MD 21287 | 600 N WOLFE ST, BALTIMORE, MD, 21205 |

Written: clinics=10 provider_individuals=6 clinic_secondary_locations=0 
