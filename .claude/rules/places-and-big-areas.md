---
paths:
  - "v2/assets/{places,big-cities,listing-counts,dashboard-bigarea,dashboard-core,dashboard-map}.js"
  - "scripts/{build-big-cities,test-places}.mjs"
---

## Places, and areas too big to load whole (2026-12-28)

Listings carry a mailing city, and people do not search by it. "Manhattan, NY" matched 68
listings of 104,581. A search for "New York, NY" stopped at 25,000 clinicians, an arbitrary part
of each ZIP. The rule now: **the dashboard never shows part of an area as if it were the area.**

**Which ZIPs (`places.js`, `Places.find`)**, in this order:
1. Boroughs, New York City (all five) and "X County, ST": `zip_county_crosswalk`, by the ZIP's
   **main** county (`ZipState.mainCounty`). Manhattan is 128 ZIPs and not 129: 10463 has 10% of its
   homes there and belongs to the Bronx. A county name in several states asks for the state.
   Connecticut's counties are not searchable: `COUNTY_NAMES` has the eight old codes and the crosswalk the nine
   planning regions, with other edges, so the page says so. A new message that asks for another search
   also goes in `ASKS` (`dashboard-v3.js`), or it is shown as a failed load.
2. `big-cities.js`, the 30 cities with over 25,000 listings of a kind. Written by
   `node scripts/build-big-cities.mjs` from live tables (`--check` is offline). A ZIP is a city's when at
   least one organization in ten there gives that city. Rerun about twice a year. A big city that is not
   in it takes `openCapped`: the same rule from the rows that loaded. "Columbus" with no state means the big one.
3. A neighborhood from the MapTiler geocoder: only its first answer, only a `suburb`, `quarter` or
   `neighbourhood`, only when every typed word matches. It has a center and no edges, so `closeZips` takes the
   ZIP that holds the point and up to five within a mile (or the nearest three within three miles), and
   the map names them. When the name is also a mailing city ("Dorchester, MA"), the city field wins, unless it
   finds under a quarter of what the center's own ZIP holds (`fewOf`: "Hollywood, CA" finds 137).

Anything else searches the city field as before. `{ failed: true }` is a read that failed, never "no such
place". `Places.tidy` reads "Houston TX" and "Houston, Texas" as "Houston, TX".

**Counts (`listing-counts.js`)** come from `listing_counts_zip`, rebuilt each Thursday, with no second
offices. `load` returns null when any page fails twice. A ZIP with no row there is unknown, not empty: `fill` keeps it
in the area and its listings are asked for. A ZIP whose middle is far from the others with its
first three digits gets no circle and is still counted.

**The view (`dashboard-bigarea.js`).** `AREA_HOLD` is 25,000 listings, both kinds together. At or under, the
area loads whole in pieces sized from the counts. Over it, `bigArea` is set:
- `groupedData` holds only what is drawn as pins, so read `bigArea.zips`, `bigCount` or `shownCount()` for the
  area. `processData` gets one row per ZIP, with census figures and no address.
- No specialty: a circle for each ZIP, and the key from the same counts (`drawBig`). Close up, the ZIPs in view
  load whole and become pins (`zipsToShow`), at most 12,000 listings unless three ZIPs or fewer are in view.
- A specialty or exact type: `loadPicked` asks for those codes in every ZIP. Over 25,000 it stays circles of
  that specialty. A failed load leaves the circles and says so; it never draws a part.
- `searchRun` stops a slow, earlier search from replacing a later one. Check it after every wait.
- Adding neighbors past the limit turns a loaded area into this view (`growBig`).

**Known limits.** "Los Angeles" is the ZIPs whose mail says Los Angeles, so Van Nuys, Venice and San Pedro are
searched by their own names. The same goes for La Jolla (San Diego) and Miami Beach. A state takes longer
(Texas about 20 seconds, 136,475 count rows). Measure one search at a time: two at once slow the live database.
