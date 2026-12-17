# Unmapped listings, 2026-12-17

Listings with no coordinates are never drawn on a map. This pass places them only by a Census match of the same house number and street in the same ZIP: exact, or written another way (a direction word, an ordinal, a state route, a space).

| Table | Without coordinates | With an address to try |
|---|---|---|
| clinics | 7913 | 7913 |
| provider_individuals | 68200 | 68200 |
| clinic_secondary_locations | 3654 | 3654 |

## Geocoding

| Table | Tried | Placed | Left unplaced | Geocoder failed |
|---|---|---|---|---|
| clinic_secondary_locations | 2,736 | 0 | 2,736 | 0 |
| provider_individuals | 51,301 | 2 | 51,299 | 0 |
| clinics | 5,963 | 0 | 5,963 | 0 |

Census exact 2, Census same address written another way 0 (one direction word, an ordinal, a state route's spelling or a space; same house number and ZIP), Google 0 (off unless a key is passed); anything else keeps no coordinates.

Why the rest were not placed: no match 42,651, a fuzzy (non-exact) match 15,844, matched in another ZIP 0, several equal matches 1,503.

Examples (public listing addresses):

| Why | Listed | Census matched |
|---|---|---|
| non_exact | 12221 NORTH MOPAC EXPWY, AUSTIN, TX 78704 | 12221 N MOPAC EXPY, AUSTIN, TX, 78758 |
| non_exact | 2205 W 5TH STREET, GREENVILLE, NC 27858 | 2205 W 5TH ST, GREENVILLE, NC, 27834 |
| non_exact | 1 CRYSTAL LAKE RD, GROTON, CT 06349 | 1 CRYSTAL LAKE RD, GROTON, CT, 06340 |
| non_exact | 601 ELMWOOD AVE, ROCHESTER, NY 14642 | 601 ELMWOOD AVE, ROCHESTER, NY, 14620 |
| non_exact | 1 EMBARCADERO CTR, SAN FRANCISCO, CA 94111 | 1 THE EMBARCADERO, SAN FRANCISCO, CA, 94107 |
| non_exact | 2141 PALOMAR AIRPT RD STE 350, CARLSBAD, CA 92011 | 2141 PALOMAR AIRPORT RD, CARLSBAD, CA, 92011 |
| non_exact | 200 GRIFFIN ROAD SUITE 8, PORTSMOUTH, NH 03803 | 200 GRIFFIN RD, PORTSMOUTH, NH, 03801 |
| non_exact | ONE WORLD TRADE CENTER, 121 SOUTHWEST SALMON STREET, PORTLAND, OR 97204 | 121 SW SALMON ST, PORTLAND, OR, 97204 |
| non_exact | 278 SOUTH MARINE CORP DRIVE, TAMUNING, GU 96931 | 278 MARINE CORPS DR, TAMUNING, GU, 96913 |
| non_exact | 41 MALL RD, BURLINGTON, MA 01805 | 41 MALLARD WAY, BURLINGTON, MA, 01803 |
| non_exact | 575 N RIVER ST, WILKES BARRE, PA 18764 | 575 N RIVER ST, WILKES BARRE, PA, 18702 |
| non_exact | 101 PAGE ST, NEW BEDFORD, MA 02740 | 101 PAGE RD, BEDFORD, MA, 01730 |

Written: clinics=0 provider_individuals=2 clinic_secondary_locations=0 
