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
2. `big-cities.js`, the 30 cities with over 25,000 listings of a kind, and any other city in `PARTS`: neighborhoods whose mail has its own name (Van Nuys, La Jolla, Allston, Kingwood...), added to their city. `SEPARATE` keeps real cities out (Miami Beach, Coral Gables). Written by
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
- No specialty: circles from the ZIPs' counts, and the key from the same counts (`drawBig`). `CircleMerge.merge` (`circle-merge.js`) joins those that would touch at this zoom, so each has room for its number; it runs again on every zoom. `bigFit` opens the map on the ZIPs that hold most of the listings. Close up, the ZIPs in view
  load whole and become pins (`zipsToShow`), at most 12,000 listings unless three ZIPs or fewer are in view.
- A specialty or exact type: `loadPicked` asks for those codes in every ZIP. Over 25,000 it stays circles of
  that specialty. A failed load leaves the circles and says so; it never draws a part.
- `searchRun` stops a slow, earlier search from replacing a later one. Check it after every wait.
- Adding neighbors past the limit turns a loaded area into this view (`growBig`).

**Known limits.** A neighborhood that is not in `PARTS` is searched by its own name. A state takes longer
(Texas about 20 seconds, 136,475 count rows). Measure one search at a time: two at once slow the live database.

## The one-line search (2026-12-28)

**Job names** (`JOBS` in `ask-box.js`): "pediatricians" is a list of exact physician codes, not the
specialty, with buttons for the nurse practitioners and the whole specialty. **Names shown** come from
`Places.proper`; a neighborhood only from `KNOWN_AS` or the mail rule. A whole state opens on counts
first (`FIRST_HOLD`), then loads its listings.

`ask-box.js` (pure) splits a line into who and where (`split`), reads the who (`care`) and says what is not a
sure place (`where`, `judge`, `closePlaces`). `dashboard-ask.js` fills the three boxes and runs the ordinary search.
It must never have a search of its own, call a function, or guess: a part not understood is named, with close
matches as buttons, and the other part is kept.
- Words come from `specialty-words.js`, which patient search uses too. A new everyday word goes there, once. Add
  the line to `scripts/fixtures/ask-box-examples.txt` (`test-ask-box.mjs --print` shows how each is read).
- Exact types ("kids dentists") are `ppSpecialty.types()`: codes that narrow the map while the answer stays the
  specialty's. A change in any picker clears them. The link holds them as `type=`, and `only=1` means the
  map shows the pick alone.
- An exact type needs its full name, or a doctor's or dentist's field by name (`officialTypes`). "Ortho" matched the
  orthopedic nurse, whose record says only "Orthopedic"; short and general words mean the whole specialty.
- `REAL_WORDS` (`specialty-words.js`) holds the English words near enough to ours to be "corrected". `spell` and
  `fuzzySpecialty` skip them. Adding a specialty word can need more: rebuild the list from the SCOWL lists up to size 50.
  "hart" is the one exception the user asked for (`TYPOS`).
- `PHRASES`, `EXTRA` and `CLAUSE` take out what we cannot search by (insurance, hours, languages, cost, race, gender),
  and the page names each. They must never swallow the rest of the line.
- A service typed without "in" ("wound care germantown tn"): `SERVICES` holds names of two words or more together, and `AFTER`
  lists the words that finish a service ("study", "removal", "repair"), so none of them ends up in the place. What a service
  means goes in `SERVICE_HINTS`, read before our specialties' own names. Wound care is primary care, with a note: the registry
  has very few listings under its own wound types.
- The longer place is tried first. `bigger` finds the city inside it and only offers it. `twins` handles a neighborhood
  name in several cities: one large city is used and named, several are asked about.
- "within 5 miles of X" stays in the Place box, in `#q=` and in `Places.within`. `openWithin` loads the ZIPs that reach
  the circle and draws it. "near" a ZIP or an address means 10 miles; near a named area means that area.

**Counts are people.** `whoShown` counts clinicians and organizations once each. Second offices are on the map, at
the addresses counted, and `sayOffices` puts their number under Details. Listings with no place on the map
are counted and said there too, so the note, the key and `listing_counts_zip` agree.
Person or organization comes from the table a listing is in (`personOf`, `groupingKey` in `dashboard-map.js`), never from
its code: most organizations carry a clinician's code. A group can stand in both halves of the key, in one color.

**A search bigger than the scored area.** `widerSearch(d)` in `dashboard-v3.js` compares the search's ZIPs with
`catchment.zips`. When some lie outside, the headline names the scored place (`headAround`, `Places.zipName`), and
"See the best ZIPs in ..." opens Where on the whole area (`wholeCard`), from `zip_market_scores` with its run date.
`zipName` uses the mailing name that more than half of the ZIP's organizations write, with the borough in New York ("Elmhurst, Queens",
"Sylmar"). Under three organizations, or with no such name, it is the borough or city ("Brooklyn (11208)"). The map service's
name for a ZIP's middle is never used there: it gave "Booklyn", "Apple store" and "Skid Row".
Never average ZIP scores into one for a city. A single ZIP, or a circle around one, keeps its plain headline.
