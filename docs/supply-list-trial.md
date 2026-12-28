# A trial of narrower supply lists for the opportunity score

*28 December 2026. A dry run. No live score, table or average changed.*

## In short

- The score counts everyone filed under a specialty as supply. For three specialties that includes people who do not compete with the doctor reading it: school nurses under Pediatrics, athletic trainers under Orthopedics, dialysis centers under Kidney.
- **The user agreed to all three new lists on 28 December 2026.** Pediatrics counts physicians and advanced practice nurses, Orthopedics leaves out athletic trainers, and Kidney counts kidney doctors only. Search keeps today's lists.
- **Nothing is switched yet.** The order is: the home address work first; then a separate "No provider nearby" group for every specialty; then all three lists in one switch.
- The lists, national averages, drive times and scores must change at the same moment, with a way to undo it, and the user approves the final before and after first.

## The lists

- **Pediatrics (children)** (48 codes): `207LP3000X`, `207NP0225X`, `207PP0204X`, `207QA0000X`, `207RA0000X`, `207WX0110X`, `207XP3100X`, `207YP0228X`, `208000000X`, `2080A0000X`, `2080C0008X`, `2080I0007X`, `2080P0006X`, `2080H0002X`, `2080T0002X`, `2080N0001X`, `2080P0008X`, `2080B0002X`, `2080P0201X`, `2080P0202X`, `2080P0203X`, `2080P0204X`, `2080P0205X`, `2080P0206X`, `2080P0207X`, `2080P0208X`, `2080P0210X`, `2080P0214X`, `2080P0216X`, `2080T0004X`, `2080P1004X`, `2080S0012X`, `2080S0010X`, `2081P0010X`, `2084P0804X`, `2084P0005X`, `2084N0402X`, `2085P0229X`, `2086S0120X`, `2088P0231X`, `364SN0000X`, `364SX0204X`, `364SP0200X`, `364SP0807X`, `364SP0810X`, `364SS0200X`, `363LP0200X`, `363LS0200X`
- **Orthopedics & sports injury** (22 codes): `207PS0010X`, `207QS0010X`, `207RS0010X`, `204D00000X`, `204C00000X`, `207X00000X`, `207XS0114X`, `207XX0004X`, `207XS0106X`, `207XS0117X`, `207XX0801X`, `207XP3100X`, `207XX0005X`, `2080S0010X`, `2081S0010X`, `2082S0105X`, `2083S0010X`, `2084S0010X`, `2086S0105X`, `163WX0800X`, `2251S0007X`, `246ZX2200X`
- **Kidney / nephrology** (2 codes): `207RN0300X`, `2080P0210X`

The Kidney version that kept dialysis centers added `261QE0700X` to the two doctor codes. It was not chosen.

National averages, in listings per 1,000 adults (258,310,812 adults), weighted by practice site as the live averages are:

| Specialty | Today | New list |
|---|---|---|
| Pediatrics | 1.1177 | 0.6341 |
| Orthopedics | 0.3868 | 0.2151 |
| Kidney, doctors only | 0.1078 | 0.0617 |
| Kidney, doctors and dialysis centers | 0.1078 | 0.1056 |

## Method

1. **Supply.** Listings per ZIP and code came from `listing_counts_zip`, read with the public key on 27 and 28 December.
2. **Drive times.** Each state ran on GitHub with the live method: the same road files, cut-offs, rural rule and walking times for homes without a car (`liveEdges`, `e2sfcaVar` and `designations`, as `tieredLoad` uses them in `scripts/access-tiers.mjs`). Only the list of codes differed. All 50 states, DC and Puerto Rico, 33,295 ZIPs.
3. **Scores.** The site's own `market-score.js` ran in memory over saved copies of the public tables (`scripts/lib/population-dry-run.mjs`), for the 21,550 ZIPs with 1,000 or more adults. Three inputs were swapped per list: drive-time supply, the national average, and the listings counted nearby. `census_acs_zcta` has to carry `employer_n`, `direct_n` and `tricare_n` as the live query names them, or the pay factor comes out wrong.
4. **An opening** is the rule in `MarketModel.openings`: a "Prime expansion" or "Safety-net opportunity" label with at least one listing nearby.

### Did it reproduce today's scores?

With the stored drive times, at least 99.8% of scores matched exactly in each specialty. With drive times recalculated from today's lists:

| Specialty | Same score | Within 1 point | Openings stored | Openings rebuilt | ZIPs over 5% off in supply (of 33,295) |
|---|---|---|---|---|---|
| Pediatrics | 21,159 | 21,528 | 5,758 | 5,755 | 186 |
| Orthopedics | 21,096 | 21,522 | 2,280 | 2,277 | 101 |
| Kidney | 21,529 | 21,536 | 2,484 | 2,483 | 104 |

The average supply agreed to within 0.0003 per 1,000. The small gaps fit listings updated since the stored figures of 21 December. They were not traced one by one.

## Before and after

| New list | Openings | Gained (adults) | Lost (adults) | Adults in openings |
|---|---|---|---|---|
| Pediatrics | 5,755 to 5,724 | 682 (10,966,962) | 713 (5,806,618) | 56,060,114 to 61,220,458 |
| Orthopedics | 2,277 to 2,208 | 488 (2,919,331) | 557 (2,922,741) | 13,192,236 to 13,188,826 |
| Kidney, doctors only | 2,483 to 1,476 | 453 (4,136,211) | 1,460 (6,949,190) | 13,814,073 to 11,001,094 |
| Kidney, doctors and dialysis centers | 2,483 to 2,437 | 10 (114,674) | 56 (348,696) | 13,814,073 to 13,580,051 |

| Place | Pediatrics | Orthopedics | Kidney |
|---|---|---|---|
| Collierville (38017) | 88 to 87, an opening both times | 64 to 63 | 68 to 68 |
| Houston (77084) | 59 to 58, an opening both times | 38 to 37 | 33 to 33 |
| Manhattan (10025) | 43 to 41 | 45 to 42 | 29 to 29 |

Houston's 95 scored 770 ZIPs go from 19 Pediatrics openings to 15. Manhattan has none in the three specialties, before or after. **Kidney scores never move**, because supply has no weight in that score (`ACCESS_SHARE` is 0). Its labels and openings do.

## Places with no provider nearby

A narrower list leaves some places with nobody nearby. Those get the "Unserved" label, which the openings list leaves out, so they vanish from it.

| | Pediatrics | Orthopedics | Kidney, doctors only |
|---|---|---|---|
| Openings lost this way (adults) | 464 (1,308,224) | 347 (1,140,583) | 1,413 (6,585,985) |
| Unserved with high need, today's list (adults) | 219 (527,902) | 619 (1,628,201) | 1,015 (2,768,874) |
| Unserved with high need, new list (adults) | 708 (1,921,708) | 1,311 (3,853,398) | 2,927 (12,127,164) |
| Of those, also thin by drive time | 707 | 1,018 | 2,776 |
| Of those, any provider within the drive time | 152 | 1,264 | 2,084 |
| Median adults in the ZIP | 2,041 | 2,061 | 2,531 |

High need means a need factor of 60 or more. "Nearby" is the score's own area: ZIPs within about 10 miles, or the 11 nearest. **For an unserved place the score sets supply to zero**, even when the drive time does reach a provider. The numbers above come from the drive-time figures themselves.

## Accuracy tests

The tests in `scripts/backtest-entry.mjs`, on 2,876 counties. A higher number means the measure (need and supply combined, not the score on the site) follows preventable hospital stays more closely.

| | Today | New list | Difference, 95% range |
|---|---|---|---|
| Orthopedics, preventable stays | 0.209 | 0.219 | +0.011 (-0.007 to 0.028): within chance |
| Orthopedics, ER visits | 0.193 | 0.189 | -0.004 (-0.023 to 0.013): within chance |
| Kidney, doctors only, preventable stays | 0.142 | 0.198 | +0.056 (0.036 to 0.074): better |
| Kidney, doctors only, ER visits | 0.165 | 0.246 | +0.082 (0.063 to 0.102): better |
| Federal shortage score, preventable stays | 0.169 | 0.169 | for comparison |

- Kidney with dialysis centers scored 0.143 on preventable stays before Pennsylvania's results were in, the same as today's list.
- Kidney supply alone still points the wrong way (-0.176 today, -0.097 with doctors only), so this trial gives no reason to add supply to the Kidney score.
- Pediatrics has no hospital test. Ability to pay against where new clinicians opened moved from 0.15 to 0.16 for Pediatrics, 0.18 to 0.16 for Orthopedics and 0.05 to 0.02 for Kidney. The new list also changes which new clinicians are counted, so those pairs are not strictly like for like.
- The published figures for today's lists were 0.23 (Orthopedics) and 0.14 (Kidney) on 25 November; the data has been updated since.

## Limits

- Pennsylvania, Kentucky and Puerto Rico have 1,281 scored ZIPs with no health data for the Orthopedics and Kidney need factor. They can never be openings there, and Orthopedics scores in them swing far more with supply. The live site has the same gap.
- The biggest score changes are mostly small towns.
- Listings change every week, so the switch itself needs fresh drive times. This trial shows what to expect; it is not the data to load.

## If it is ever run again

- Per-ZIP results are in `supabase/reference/supply-list-trial/by-zip.csv.gz`: drive-time supply for all seven lists, and the score, label, need and nearby listings before and after.
- 17 states at a time took about two and a half hours. West Virginia took 93 minutes and New York 126.
- North Carolina, Pennsylvania and Texas lost their machines the first time, most likely to memory. They finished once both road networks were built before either server started, the raw road file was deleted, and the servers ran with `--mmap`.
- The trial's workflow and scripts were removed once these results were saved.

## The 20 biggest changes for each specialty

Orthopedics has two tables, because all of its 20 biggest are in Pennsylvania or Kentucky, where need is missing. Kidney is ranked by the change in drive-time supply, since its scores do not move. The last column counts listings within 25 miles.

### Pediatrics: physicians and advanced practice nurses only

| Place | Adults | Score | Label before | Label after | Listings nearby | Mostly removed (within 25 miles) |
|---|---|---|---|---|---|---|
| Sidney Center, NY 13839 | 1,222 | 31 → 65 | Saturated | Safety-net opportunity | 17 → 3 | 36 school nurses, 11 occupational therapists |
| Stanley, ND 58784 | 2,172 | 33 → 66 | Saturated | Safety-net opportunity | 12 → 2 | 8 developmental disability centers, 2 youth mental health clinics |
| Platte, SD 57369 | 1,959 | 46 → 79 | Saturated | Unserved | 5 → 0 | 4 school psychologists, 1 occupational therapist |
| Stony Creek, VA 23882 | 1,783 | 30 → 63 | Saturated | Latent demand | 31 → 8 | 16 school counselors, 8 school psychologists |
| Neligh, NE 68756 | 1,535 | 28 → 61 | Saturated | Unserved | 12 → 0 | 7 school psychologists, 5 school nurses |
| Marion, MT 59925 | 1,264 | 33 → 66 | Saturated | Balanced | 72 → 45 | 7 pediatric dentists, 5 occupational therapists |
| Ruidoso, NM 88345 | 6,974 | 27 → 57 | Saturated | Latent demand | 33 → 2 | 17 school psychologists, 7 school social workers |
| Penn Valley, CA 95946 | 8,395 | 20 → 50 | Saturated | Latent demand | 309 → 15 | 237 children's residential treatment listings, 57 school psychologists |
| Ruidoso Downs, NM 88346 | 2,341 | 33 → 62 | Saturated | Safety-net opportunity | 33 → 2 | 17 school psychologists, 6 school social workers |
| Highland, IL 62249 | 12,518 | 35 → 64 | Crowded premium | Latent demand | 107 → 9 | 127 developmental therapists, 38 school psychologists |
| Aztec, NM 87410 | 12,180 | 34 → 63 | Saturated | Latent demand | 153 → 21 | 50 school nurses, 28 school social workers |
| Logan, NM 88426 | 1,022 | 41 → 70 | Crowded premium | Latent demand | 10 → 1 | 2 school nurses |
| Rough And Ready, CA 95975 | 1,465 | 32 → 61 | Saturated | Latent demand | 309 → 15 | 237 children's residential treatment listings, 52 school psychologists |
| Millville, MA 01529 | 2,504 | 38 → 67 | Crowded premium | Latent demand | 2,271 → 67 | 3,251 developmental therapists, 135 occupational therapists |
| Marine, IL 62061 | 1,341 | 55 → 84 | Crowded premium | Prime expansion | 141 → 20 | 146 developmental therapists, 42 school psychologists |
| Raton, NM 87740 | 5,755 | 31 → 59 | Saturated | Latent demand | 16 → 2 | 5 school nurses, 4 school psychologists |
| Hankinson, ND 58041 | 1,210 | 37 → 65 | Saturated | Unserved | 4 → 0 | 5 school psychologists |
| Nevada City, CA 95959 | 15,916 | 22 → 50 | Saturated | Latent demand | 307 → 14 | 237 children's residential treatment listings, 25 school psychologists |
| Artesia, NM 88210 | 13,457 | 49 → 77 | Crowded premium | Prime expansion | 34 → 3 | 20 school nurses, 9 school social workers |
| Grass Valley, CA 95949 | 17,034 | 24 → 51 | Saturated | Latent demand | 315 → 15 | 238 children's residential treatment listings, 61 school psychologists |

### Orthopedics: without athletic trainers

| Place | Adults | Score | Label before | Label after | Listings nearby | Mostly removed (within 25 miles) |
|---|---|---|---|---|---|---|
| Albion, PA 16475 | 2,271 | 52 → 100 | Not enough data | Not enough data | 7 → 0 | 72 athletic trainers |
| Newfoundland, PA 18445 | 1,893 | 9 → 43 | Saturated | Unserved | 7 → 0 | 151 athletic trainers |
| Carmichaels, PA 15320 | 4,061 | 32 → 65 | Saturated | Unserved | 4 → 0 | 128 athletic trainers |
| Millmont, PA 17845 | 1,685 | 11 → 44 | Saturated | Unserved | 3 → 0 | 43 athletic trainers |
| Greensboro, PA 15338 | 1,217 | 33 → 66 | Saturated | Unserved | 2 → 0 | 120 athletic trainers |
| Osterburg, PA 16667 | 1,082 | 47 → 75 | Crowded premium | Unserved | 1 → 0 | 42 athletic trainers |
| Mcalisterville, PA 17049 | 2,470 | 22 → 49 | Saturated | Unserved | 4 → 0 | 34 athletic trainers |
| Mt Pleasant Mills, PA 17853 | 2,285 | 21 → 47 | Saturated | Unserved | 1 → 0 | 55 athletic trainers |
| Howard, PA 16841 | 4,484 | 26 → 52 | Saturated | Unserved | 8 → 0 | 162 athletic trainers |
| Brookville, PA 15825 | 7,759 | 37 → 62 | Saturated | Unserved | 4 → 0 | 29 athletic trainers |
| Campbellsburg, KY 40011 | 1,878 | 54 → 79 | Crowded premium | Unserved | 1 → 0 | 22 athletic trainers |
| Coalport, PA 16627 | 1,745 | 39 → 64 | Saturated | Unserved | 2 → 0 | 48 athletic trainers |
| Emlenton, PA 16373 | 2,631 | 26 → 51 | Saturated | Unserved | 1 → 0 | 43 athletic trainers |
| Edinboro, PA 16412 | 7,446 | 52 → 76 | Crowded premium | Unserved | 9 → 0 | 79 athletic trainers |
| New Milford, PA 18834 | 2,719 | 33 → 57 | Saturated | Unserved | 1 → 0 | 38 athletic trainers |
| Parker, PA 16049 | 2,504 | 36 → 60 | Saturated | Unserved | 2 → 0 | 44 athletic trainers |
| New Castle, KY 40050 | 1,255 | 52 → 75 | Crowded premium | Unserved | 1 → 0 | 45 athletic trainers |
| Beaver Springs, PA 17812 | 1,174 | 34 → 57 | Saturated | Unserved | 2 → 0 | 54 athletic trainers |
| Summerville, PA 15864 | 1,425 | 41 → 64 | Saturated | Unserved | 5 → 0 | 30 athletic trainers |
| Edinboro, PA 16444 | 1,179 | 74 → 97 | Crowded premium | Unserved | 12 → 0 | 79 athletic trainers |

### Orthopedics: the 20 biggest where need is known

| Place | Adults | Score | Label before | Label after | Listings nearby | Mostly removed (within 25 miles) |
|---|---|---|---|---|---|---|
| Washington Court House, OH 43160 | 16,979 | 42 → 62 | Saturated | Unserved | 6 → 0 | 50 athletic trainers |
| Spencer, IN 47460 | 9,150 | 36 → 56 | Saturated | Unserved | 5 → 0 | 109 athletic trainers |
| Bruceton Mills, WV 26525 | 7,364 | 52 → 72 | Crowded premium | Unserved | 3 → 0 | 73 athletic trainers |
| Clinton, IL 61727 | 7,330 | 40 → 60 | Saturated | Unserved | 2 → 0 | 53 athletic trainers |
| Thornville, OH 43076 | 7,272 | 48 → 68 | Crowded premium | Unserved | 3 → 0 | 69 athletic trainers |
| Anamosa, IA 52205 | 7,046 | 38 → 58 | Saturated | Unserved | 2 → 0 | 39 athletic trainers |
| Valley City, ND 58072 | 6,497 | 33 → 53 | Saturated | Unserved | 8 → 0 | 8 athletic trainers |
| Madison, SD 57042 | 6,383 | 34 → 54 | Saturated | Unserved | 7 → 0 | 7 athletic trainers |
| Stanardsville, VA 22973 | 5,200 | 37 → 57 | Saturated | Unserved | 7 → 0 | 185 athletic trainers |
| Pomeroy, OH 45769 | 4,698 | 45 → 65 | Saturated | Unserved | 3 → 0 | 105 athletic trainers |
| Madison, VA 22727 | 4,313 | 52 → 72 | Crowded premium | Unserved | 1 → 0 | 28 athletic trainers |
| Buchanan, VA 24066 | 3,844 | 44 → 64 | Saturated | Unserved | 2 → 0 | 51 athletic trainers |
| Knightstown, IN 46148 | 3,764 | 46 → 66 | Saturated | Unserved | 1 → 0 | 43 athletic trainers |
| Eutaw, AL 35462 | 3,648 | 37 → 57 | Saturated | Unserved | 1 → 0 | 3 athletic trainers |
| Marathon, NY 13803 | 3,169 | 24 → 44 | Saturated | Unserved | 1 → 0 | 105 athletic trainers |
| Spencer, NY 14883 | 3,073 | 37 → 57 | Saturated | Unserved | 2 → 0 | 97 athletic trainers |
| Richmond, ME 04357 | 2,850 | 46 → 66 | Crowded premium | Unserved | 5 → 0 | 54 athletic trainers |
| Jerome, MI 49249 | 2,623 | 56 → 76 | Crowded premium | Unserved | 3 → 0 | 98 athletic trainers |
| Maidens, VA 23102 | 2,590 | 51 → 71 | Crowded premium | Unserved | 5 → 0 | 113 athletic trainers |
| Cement City, MI 49233 | 2,280 | 53 → 73 | Crowded premium | Unserved | 4 → 0 | 105 athletic trainers |

### Kidney: kidney doctors only

| Place | Adults | Score | Label before | Label after | Listings nearby | Mostly removed (within 25 miles) |
|---|---|---|---|---|---|---|
| Bishop, CA 93514 | 11,395 | 39 → 39 | Saturated | Unserved | 3 → 0 | 2 registered nurses, 1 dialysis center |
| Fort Stockton, TX 79735 | 10,069 | 65 → 65 | Saturated | Unserved | 3 → 0 | 3 dialysis centers |
| Indianola, MS 38751 | 8,119 | 76 → 76 | Saturated | Unserved | 1 → 0 | 8 dialysis centers |
| Tuba City, AZ 86045 | 7,460 | 54 → 54 | Saturated | Unserved | 5 → 0 | 3 dialysis centers, 2 registered nurses |
| Union Springs, AL 36089 | 6,730 | 65 → 65 | Saturated | Unserved | 5 → 0 | 6 dialysis centers |
| Ely, NV 89301 | 5,433 | 47 → 47 | Crowded premium | Unserved | 2 → 0 | 2 dialysis centers |
| Roseau, MN 56751 | 4,304 | 42 → 42 | Crowded premium | Unserved | 2 → 0 | 2 dialysis centers |
| Louisville, GA 30434 | 4,250 | 69 → 69 | Saturated | Unserved | 5 → 0 | 12 dialysis centers, 1 registered nurse |
| Wolf Point, MT 59201 | 3,594 | 49 → 49 | Saturated | Unserved | 2 → 0 | 1 registered nurse, 1 dialysis center |
| New Town, ND 58763 | 3,471 | 33 → 33 | Saturated | Unserved | 2 → 0 | 2 dialysis centers |
| Kaunakakai, HI 96748 | 3,372 | 28 → 28 | Saturated | Unserved | 7 → 0 | 7 dialysis centers |
| Valentine, NE 69201 | 3,149 | 49 → 49 | Saturated | Unserved | 1 → 0 | 1 dialysis center |
| Blanding, UT 84511 | 3,123 | 30 → 30 | Saturated | Unserved | 2 → 0 | 2 dialysis centers |
| Wrens, GA 30833 | 2,944 | 62 → 62 | Saturated | Unserved | 5 → 0 | 28 dialysis centers, 2 registered nurses |
| Eagle Butte, SD 57625 | 2,640 | 57 → 57 | Saturated | Unserved | 1 → 0 | 1 dialysis center |
| Lanai City, HI 96763 | 2,550 | 44 → 44 | Crowded premium | Unserved | 7 → 0 | 7 dialysis centers |
| Dulce, NM 87528 | 2,477 | 52 → 52 | Crowded premium | Latent demand | 2 → 1 | 1 dialysis center |
| Mission, SD 57555 | 2,372 | 58 → 58 | Saturated | Unserved | 1 → 0 | 1 dialysis center |
| Rolling Fork, MS 39159 | 2,316 | 72 → 72 | Saturated | Unserved | 2 → 0 | 3 dialysis centers |
| Poplar, MT 59255 | 2,275 | 48 → 48 | Saturated | Unserved | 2 → 0 | 1 registered nurse, 1 dialysis center |
