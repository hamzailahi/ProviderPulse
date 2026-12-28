---
paths:
  - "v2/{app,portal,index}.html"
  - "v2/assets/{patient,portal,directory,area-zips}.js"
  - "v2/assets/dashboard*"
  - "v2/assets/map-results.js"
  - "v2/netlify/functions/{patient-match,providers-public,provider-locations}.js"
---

## Maps

Leaflet everywhere, tiles from **MapTiler** (since 2026-12-28 the light gray
`streets-v2-light` on patient search and the portal, which keeps town names and highway
numbers; `dataviz`, which drops them, on the dashboard only). The MapTiler key is public
by design and domain-restricted in the MapTiler console. History: CARTO, then
Esri Canvas, then MapTiler (2026-09-16). A Google 3D view was tried and
reverted the same day (2026-09-17). The homepage's map is a still picture
(`assets/img/home-map.webp`, USGS map, real listings, December 2026), not a live one.

Leaflet panes carry their own z-index. Any overlay that must sit above a map
needs the map container isolated (`z-index:0; isolation:isolate`), and sheets
must be opaque.

A map fitted while hidden has zero size. When a hidden map becomes visible,
call `invalidateSize()` and refit.

### Patient map (`patient.js`)

Search-first: what (a care-type door, a specialty or plain-language
condition), where (a ZIP, a street address or the browser's location; 2026-10-25), how far (**5, 10, 25 or 50 miles**, default 10) and
insurance. A specialty's listings are found by NUCC code (see NUCC codes
phase 3), a door's by `TaxonomyMap.codesForCare` (2026-10-25). Typed words
reach a door before any specialty (`DOOR_HINTS`, `specialty-words.js`: "pharmacy"
is the Pharmacies door, "pharmacist" stays the Pharmacy specialty); the
Doctors & clinics door (505 codes) opens the specialty list instead of
searching. A procedure (`ProcedureFinder.match`, checked before doors) runs
`runProcedureSearch`: ZCTAs whose `cdc_places` centre is inside the radius,
`cms_procedures_full` for those ZIPs (10 per request, four at a time) and the
procedure's codes, `summarize` per NPI, then each NPI placed at its
`provider_individuals` / `clinics` listing (else its ZIP's centre); "Most
procedures" order, no address folding, a note on what Medicare leaves out
and "See all <specialty>"; a failed request is partial, never short.
`fuzzySpecialty` (2026-10-25) is the last resort: a typed word of 7+
letters (not generic, same first letter) within two edits of a specialty
word or its person form ("dermotologist" to dermatology), with no tie.
`CONDITION_PATHS` / `relatedFor` (2026-10-25): a typed condition
("diabetes") also gets a row of related searches under the count
(specialties `s`, doors `d`, procedures `p`; each checked to exist by the
query test), kept while the patient taps through them (`keepRelated`).
`runProviderSearch` empties `s.all` before loading, because a procedure list
and a specialty list sort on different fields.
`LOWCOST_HINT` words ("free clinic", "no insurance") search
primary care with the Low-cost filter on. `DOOR_NAMES` must equal
`TaxonomyMap.careTypes` (tested). **Where** (2026-10-25, the user's choices): the Near box (`#nearIn`) takes a ZIP, an address (MapTiler geocoding from the browser with the public key, suggestions in `#nearList`) or the location button (`navigator.geolocation`, reverse geocoded for its ZIP). The point is `s.origin`, kept in memory for this visit only; distances are straight-line miles from it and the sheet says so. Only its ZIP ever reaches a function (demand logging, payers); an origin with no ZIP logs nothing. An address that geocodes to nothing says so and never falls back to a guess. Typed text that was not picked from the suggestions must fit the match (`fitsQuery`, 2026-10-25): a typed house number must be in it, a typed ZIP must agree, and at least half the distinctive words (not street types, directions or states) must appear; the live audit typed "zzzz nowhere street" and the geocoder's first match moved the search to Caddo, Oklahoma. Otherwise the patient is asked to pick from the list. Default order is **Best match**
(`tierOf`): organizations, physicians and the specialty's lead NUCC grouping
(most of its clinician codes) first, NPs and PAs next, the rest after, and
codes with an `eligibility` rule last; distance within each tier. Listings
at one street address (suite dropped, same ZIP; `addrKey`, never
coordinates, which ZIP-centroid geocodes share) fold into the first card
(`here`, "+N more at this address"); the header still counts listings
(`visibleResults().listings`). Results come
straight from the directory tables through the publishable key, so search
never waits on the AI and still works if functions are down. Claimed listings
are overlaid from `providers-public` after the results show (`fillResults`, 2026-12-26: the same rows are built again with the list,
so the end is what waiting gave; if the list is in use, `.held-more` offers it and nothing moves; a filter or sort that needs the list, and an empty answer, still wait); the accepting / insurance / telehealth / verified chips read only claimed listings, so they appear only when a search found some, each with its count, and a count from a failed or capped search reads "At least N" (2026-10-24). The results on screen get numbered pins matching their cards (teal = a place, indigo = a clinician, by the code's NUCC section via `kindOf`), the rest small dots, with a map key (2026-10-24); before, one circle marker per listed result
(results are paged, so density stays bounded). The AI navigator is an optional
helper that only fills in the search. **Drive time** (2026-12-15, UX plan 2.1):
after painting the cards, `loadDrive` asks `zip_drive_minutes` for the origin
ZIP (`s.zip`) to the shown listings' ZIPs (`zip5`, 100 per request); a card's
distance reads "3.2 mi · 12 min" and the sheet "about 12 min drive (ZIP to ZIP
estimate)" (`driveFor`). No row (farther, same ZIP, not run yet) shows miles
only; a failed read caches nothing and is not retried this visit. **Directions** (2026-12-15, UX plan 2.2): the
detail sheet links to the phone's own maps app (`directionsHref`: Apple Maps on
iPhone and iPad, else Google Maps), sending the listing's street address, or its
pin when it has none; the patient's own location never goes in the link, and
there is no in-app routing. **Skeleton handoff** (2026-12-16): the loading branch of `paintFind` sets `s._reveal`; the first results paint spends it and gives the first `REVEAL_CARDS` (6) cards `.reveal` with a staggered `--i`, whose `::after` cover in the skeleton's colour is swept off left to right (find.css `pp-handoff`). Drive-time and filter repaints never replay it. **Tab pill glide** (2026-12-17): the Find care / Find by name highlight is a `.mode-pill` behind the tabs; `setMode` keeps the old tab's box in `pillFrom` (the view is rebuilt on a switch) and `placePill` slides the pill from it, leading edge in 200ms and trailing edge in 340ms after 50ms; resize and web-font load repin it without a glide. **Insurance honesty** (2026-12-15, UX plan 2.3): with a
plan picked, an `.ins-note` under the filters says "Takes X" covers only
practices that told us their plans (with the count here) and to call to
confirm; a claimed listing without the plan reads "X not listed, call to
confirm".

### Best match order, and the trial score (2026-12-22)

**Treatment sites** (`TREATMENT_SITES` in `specialties.js`, `tierOf`, 2026-12-22, the
user's rule): places that only treat, test or sell (dialysis, sleep labs, infusion,
endoscopy...) follow doctors, practices, NPs and PAs (tier 1.5), except in
`PLACE_SPECIALTIES`, where the place is the care. Add a code only when doctors
plainly do not see patients there; `test-search-page.mjs` holds the exact list.
Typing one by name (`typed`, checked before procedures and care groups) sets
`s.first` to its name and puts it first (tier -1); every place that starts a search
must reset `s.first`, `s.door` and `s.procedure`. Order only: nothing is hidden.
Such a search is headed with the place, never its specialty (`siteHeading`, the
loading and empty lines too): "Infusion centers · 7 within 10 mi of 76117 · 151
related listings"; a part-loaded search never says "none". `DOCTORS_LEAD` (kidney,
lung) keeps nurses and respiratory therapists out of `leadGrouping`.

Related care (`relatedFor`) shows after the third result, and never for a
specialty, care group or procedure name (`isPlainName`). On computers
(`wideScreen`, 901px) help sits beside the tabs and sort beside the count; phones
keep both where they were.

**Assistants and technicians** (`SUPPORT_ROLES`, `supportRole`, 2026-12-23, the user's
list): tier 2 in their nine specialties and under a care-type tile (`s.door`), where
everything else is level; tier -1 when asked for by name, like a treatment site
(`namedGroupTyped` checks roles first: a "hearing aid specialist" is not a store).
Never add therapists, counselors, audiologists or dietitians. Rehabilitation
counselors, kinesiotherapists, exercise physiologists and other rehabilitation
practitioners were not on the list and stay level.

**Confirmed dates** (067): `EnhancedListing.confirmedOn` gives the date for the address
on the page: the listing's own at its own address, a location's own elsewhere, else
none. The listing page only, never cards or `tierOf`. The phone a practice gave leads
the registry's, or patients would see a number other than the one confirmed.

Live order: `visibleResults` sorts by `tierOf`, then miles; claiming counts for
nothing. A trial score sits in `scripts/ranking-trial/` (`docs/ranking-trial.md`)
and **nothing under `v2/` may load it** (tested). `live-order.mjs` lifts the live
code by function name, so moving `visibleResults` or the "Aggregate
demand" comment in `patient.js` breaks it loudly.

**One ranking, two pages** (2026-12-23): `care-search.js` holds `listingsNear`,
`buildResults`, `tierOf` and `orderListings` for the patient search and the portal's
"Find a referral" (`referral-finder.js`). Never copy them. The finder sets `planFirst`:
listings that list the chosen plan lead, and each part keeps the patient order. The
rest read "Insurance not confirmed, call to check", never that they do not take it.
Saved, claimed or confirmed never moves a listing, and nothing there is paid for.

**Claiming neither raises nor lowers a practice** (`test-claimed-place.mjs`). In
`buildResults` a claimed listing's own address takes the registry row's taxonomy
code, and is searched by that code, not by its specialty text. The code comes from
the rows in the search, else `loadClaimedRegistry` (by NPI, for claimed listings
with an address inside the distance), else `taxonomy_code` in `providers-public`
(NPPES at sign-up). No code: the own address stays out of specialty searches. When
`siteKey` says it is the registry's building, the registry's coordinates win, as
two geocoders put one address 0.15 miles apart.

Plan wording goes through `planWords` (`directory.js`): "Uninsured / self-pay" stays
the stored value and reads "Sees patients without insurance".

### Guided search (`guided-search.js`, 2026-12-22)

"Help me search" asks one question per screen, then `findEls.fill` puts the
answers in the search form and submits it. **Never give it a search of its own**:
`test-guided-search.mjs` compares every choice with the form. Specialties the form
answers with a whole group (`FORM_GROUPS`: "Pharmacy" finds Pharmacies) are offered
as that group only. A new specialty lands in Doctors & clinics unless `IN_GROUP`
names it.

- "No insurance" is the form's own "Uninsured / self-pay" option. It never turns on
  the low-cost filter or says a practice is free or cheap.
- Answers stay in page memory (`run.a`, then `state.search.guided` for the answers
  row). The hash holds the step number, `history.state` a position; a reload starts
  at step 1. Two screens can share a step, so `popstate` repaints, not only
  `hashchange`.
- Counters: `guided_start` and `guided_done` only. The 911 and 988 links carry
  `data-no-count`, or the `tel:` listener would count them as calls to a practice.
- `state.search.guided` is cleared by any search from the form, a tile or the helper.

### Search kept through a language change (`patient.js`, 2026-12-23)

`I18N.setLang` calls `PPKeepSearch()` before it reloads. That writes
`pp.lang.search` to `sessionStorage` (this tab, 60 seconds); `takeKept` reads it
once and removes it before anything else runs. Kept: our own specialty, door,
procedure or place names, a name search that found something, place, distance,
insurance, filters, sort and the open listing's id. Never kept: guided answers,
"Describe it" text, and words not yet searched or that found nothing in the name
box, since they can be symptoms. Guided and helper-chosen searches keep
specialty, place and distance only. A restored run sets `s.again`, which skips
the search count and `logSearch`; `sheetSeen` skips the second profile view. New
search state that a reload should keep goes in both `keepSearch` and `bringBack`.

### Dashboard (`index.html` + `dashboard-v3.js`)

**Zooming to results (2026-12-23).** Use `fitMap(bounds, {maxZoom})` or
`centerMap(ll, zoom)`, never Leaflet's `fitBounds` directly: `MapFit`
(`map-fit.js`) works out the part of the map that the two buttons and the notes leave
clear. The map refits when a note grows within 5 seconds, unless the reader has moved it.
A `ResizeObserver` calls `invalidateSize`, since Leaflet first measured half the real
height. Every note over the map goes in `#map-notes`: `setLoadWarning(text, line)` shows the short line and
puts the text under Details. `asFitted(f)` says whether the reader has
moved the map, by its top left corner: a map that only grew keeps that corner. A single-ZIP
search is fitted with about 8 miles around it (`withNeighbors`). On a wide screen the words and
the open key lie over the map, so `freeMapArea` counts both, and `popupRoom` pans a popup clear
of them (it sets Leaflet's popup padding for every popup: do not pass `autoPanPadding...`). Narrower, the
key hides while a popup is open.
A one-city search is zoomed with `areaPoints`, which skips pins `MapFit.near` calls far from the
city's middle (two Houston listings sit in the Northeast). They stay on the map, in the lists and in
the counts, and `farPinNote` says so. "At least" follows `partLoaded`, never the note's text.

**A big city must not freeze the page (2026-12-27).** Houston is 61,515 listings at 12,929 addresses.
Since 2026-12-28 it opens as a circle for each ZIP (`places-and-big-areas.md`).
- No pin is drawn before the grouping library is in: `clusterReady` waits, then `renderMap` runs
  again. If the library fails, over 1,000 addresses become light dots on one canvas.
- `clearPins` drops a layer that is still being filled. markercluster goes on adding its batch after
  `clearLayers`, which counted thousands of addresses twice in the circles.
- ZIP outlines are one small file per first three digits (`assets/outlines/`, made by
  `scripts/build-outlines.mjs`; `index.json` holds each file's box). `loadOutlines(zips, view)` reads
  only what the search or the view needs. Never go back to a file per state: Texas took 18 seconds.
- `listingRows` puts a ZIP's Census figures on its first listing only; the Procedures list goes in a
  few specialties at a time.
- Circles never overlap: `spreadCircles` moves markercluster's apart by `CircleMerge.apart`.
- Circles shorten five digits ("20k", `shortCount`) and keep the full number in the tooltip.

**One map (2026-12-23; full screen since 2026-12-27, the owner's request).** `#map-dock` holds the
only map. From 1,000px `homeMap()` in `dashboard-ui.js` puts it in `#app-body-v2`, where it fills
the screen under all four places and the words float on its left; narrower, it waits in Where.
`resizeMapKeepingView` keeps what it showed. Never create a second map or reload listings on a
place change (`test-where-map.mjs`). `showWords(on)` hides or shows the words (the arrow,
`#words-toggle`, sets `body.map-only`); opening a place or searching brings them back.

**The map key (2026-12-27): `dashboard-key.js`.** `#map-key` floats on the map, open from 1,000px
and closed below. `window.ppEveryone` (true at first) shows every provider; "one specialty" turns
it off, and so does a person picking a specialty or an exact type anywhere, or a link to
particular providers. Links to a specialty and a provider's own home open on everyone. `renderMap`
counts both buttons (`ppKeyTotals`) with the same filters as the pins; with nothing picked there
is no switch, only the count. The note on the map is that same count (`countWhenDrawn`), not the
rows read: students are left out. The group list and "Color
ZIPs by" are moved into it, not copied. A numbered circle's ring (`marker.ppColors`) shares out the
groups inside it.

**The map's size (2026-12-26, the owner's request).** `#map-split` is the divider between the
words and the map, which is on the right in every place: drag, arrow keys, double-click or Enter
to reset. `mapSize` in `dashboard-ui.js` keeps a share of the width in localStorage
`pp.dash.map.v2` (`side`, and `where` for Where) and sets `--map-side` / `--cards`; `--words` in
`dashboard-look.css` holds the limits (360px to 62%). Everything in the words follows its own width
through `@container words`, never the screen's: use that for new content. Hold the view with
`holdMapView()` across a drag. No divider where the map stacks (up to 900px).

**Secondary text (2026-12-26).** `tip(about, text)` in `dashboard-v3.js` is the "i" button for an
explanation most readers can skip. A caution that changes the answer stays on the page. The three
reasons open one at a time under the row (`whyRow`).

**Colors, list and compare: `dashboard-where.js`, rules in `map-results.js`.** The color
groups follow `MarketModel.openings` and the words are always `labelFor`, never the score;
"None listed nearby" is grey. Stored results (`zip_market_scores`, fetched for the view box)
carry their run date. A live `market-score` answer replaces a stored one in the list and on
the map (`rowOf`). A stored opening reads "Checking now" until its live check returns (six
at once, two at a time, only in Where; "Check more" for the rest), a failed check says so,
and "No ZIP is an opening" is said only when none is unchecked. A ZIP that became an
opening since the run is not caught. ZIPs start with no color
(2026-12-27), except in Where (Result) and beside an Area facts card about one figure (`PARTS`).
A color picked in the key holds until another ZIP is answered. All ZIP styling goes through
`zipLook`; do not call `setStyle` on a ZIP. A ZIP click opens a card with "See this ZIP's
answer" (`seeAnswer`), and does not rescore the page. A circle or added neighbors never
change which ZIP is answered (`areaHome`). County lines start off and load when turned on.
The circle loads only the states it reaches: all of Tennessee's neighbors froze the page.

**Four places (2026-12-23, `docs/dashboard-rework.md`).** `openPlace(name)` in
`dashboard-ui.js` shows Answer, Where, Area facts or Ask and reports; the others are
`inert`, never `display:none`, so the map keeps its size. `switchTab` still takes the old
tab names through `TAB_PLACE`. The link carries `&place=` (none means Answer);
`linkPlace` sends `#pin=`, `#goto=`, `rec=` and `pins=` to Where. Start on the link's
place, or the first `openPlace` rewrites it. The line above the places (`paintCtx`,
`#ctx`) is the only place and specialty control: `#specialty-select` and `#home-switch`
live in its form with the exact provider types. After a search it folds to one line with Change
(`fitCtxLine` puts it in the top bar when all of it fits, else in its own row, never cut); it stays open while
someone types, and hands its focus to Change. With nothing searched a phone starts on Where. Layout
is in `dashboard-places.css`, then `dashboard-look.css`, loaded last.

**The Answer screen.** `paintAnswer` picks the state (nothing chosen, loading, failed, no
data, answered) and `paintModel` draws `AnswerWords.build(d, h)` from `answer-words.js`,
which follows the label, never the number. It has to fit 390 x 664 without scrolling, so
keep short lines under about 55 characters. A failed read says so and shows no number;
`notScorable` tells "no figures here" apart. Folds keep their state in `openFolds`.
`paintInsights` redraws Where's cards, the procedures card, Supply and care and the
shortage score too. A five-digit search is scored at once, without waiting for the map's listings;
if they fail, the answer stays with a note (`early()`). Supply and care needs only the score, so it shows then too. The map's
welcome panel (`paintWelcome`) says it is loading, found nothing or failed (2026-12-26). `renderVerdict` never runs for an area with no population row, so the
`#dbStatus` watcher scores a single ZIP itself.

**Never move or replace a ZIP's own path on hover.** `bringToFront()` re-inserts it, and a press at
that moment goes to the group, so the browser sends no click. The highlight is a separate line
in the `hot` pane (`drawHot`), and a finger highlights only after its tap opens the card.

**The map note** (`sayCount`) gives people and addresses (`places-and-big-areas.md`). An
address is one listing pin (same coordinates). Claimed practices' extra offices and the navigator's
picks go through `addExtraPin`: on the map, never in `clusterLayer` or the note. `renderMap` rewrites the note only while it still shows a count.

**Claimed-practice pins.** `drawLocationPins` draws addresses a claimed practice gave us, for
every specialty: solid when we checked it, hollow when the registry has not confirmed it.
Both have a row under "What the symbols mean".

**One dashboard** (the My market / Explore switch and `pp.dash.mode` were
merged away 2026-10-20, the user's choice). A provider's dashboard opens on
their ZIP and specialty via `#zip=…&tax=…` (unless a deep link is already in
the hash), any ZIP, city or state can be searched from it, "Where you stand"
reads their specialty against whatever area is scored, and a **My
market** button beside the search (`#home-switch`, shown once the profile names a ZIP) goes
back home. An account with no provider profile (staff demos, or a failed
profile call) gets the search welcome and no personal parts; "Loading your
market" shows only while `homePending`. The answer is for the chosen
specialty first, then the provider's own. With neither it asks "What kind of care?"
(`paintChoose`, `askSpec`, on Where too): a picker and up to five `MarketModel.openings` as
buttons, never a score nobody asked for; Reports wait for a specialty (2026-12-28). A wrapper around
`processData` re-applies the specialty filter after every new search, so the
picker never names one specialty over a map showing all of them (neighbor
rings bypass `processData` and keep their selection). The assistant's
context says `mode: 'mine'` only while the scored ZIP is the provider's own.
Map options stay closed until asked for; the key does not.

**One specialty (2026-12-23).** `applySpecialty(label)` is the only setter: the
place line, the ranked list (`pickInPanel`), Reports and Ask
AI's `update_map` all call it, and it moves the map, `#spec=` and every `onSpecialty`
listener. Read it with `chosenSpec()` (a pick) or `sharedSpec()` (a pick, else the
practice's own, else null). Never set `focusSpec` alone: that left Filters,
the map and the link on the old one. Deep links use `window.ppSpecialty` (`preset` before
a search, `apply` after, `forTerms` for a `tax=` that is one of our specialties); a link
keeps its own address. An unscored pick gets `unscoredNote`.
`paintMapNotes` runs after each redraw: `fewerNote` says beside the score when the map shows
fewer types than it counts (`mapFewer`), and `noneInZip` offers the same search within 10
miles when one ZIP lists nobody of that kind, never after a failed load.

**Counts name their area.** The map counts listings with an address in the ZIPs loaded
(`mapPlaceWords`); the score's `clinicians` counts clinicians and organizations in the
catchment (the ZIP and its 10 nearest, `catchWords`), which is not the drive-time area of
the rate per 1,000. `countsLine` shows them together. Never write "within the catchment"
or "within the drive time" for that count.

**Procedures and Health hold an area** (`areaPanelZips`, `panelNarrowed`).
`updateDemographics` runs on every `renderMap`, so it must not write to
`#proceduresContent` or `#placesMetrics` once something is loaded. Loads drop a reply
whose `procKey()` has changed.

**Phone width.** The page had no viewport line until 2026-12-23. The phone rules are at the
end of `dashboard-places.css` and in `dashboard-look.css`: the places sit at the bottom up to 768px, and the map stacks
over its cards up to 900px. The
**Procedures and reimbursement** card tops Procedures (Medicaid first for `MEDICAID_FIRST`, pediatrics, with the reason; `procForSpecialty` moves the Procedures source without remembering it; `procCard` in `dashboard-v3.js`,
2026-10-20) reads the Procedures panel's
per-area loads through `procLoad` (no extra request once that has
loaded; skipped above 100 ZIPs unless already loaded) and shows what the
headline specialty (`pickHeadline`: the pick, else the practice's own, else none) billed traditional Medicare: clinicians are the map's
listings whose own NUCC code is in the specialty, matched to Medicare rows
by **NPI** (the Medicare loader keeps `flat` rows with NPI for this), then
services, codes, Medicare paid (average paid x services) and the top five
codes. Medicaid rows carry only the CMS specialty name, so a name counts only
when every visible code carrying it belongs to the specialty
(`medicaidNamesFor`; "Nurse Practitioner" spans several and never counts);
`taxonomy-map.js` carries each code's first CMS name (`cmsSpecialty`) for
this. A failed load shows "did not load" with Try again, never "nobody
billed". The
dashboard loads **every** adjacent ZIP on demand for market sizing; the patient
side deliberately does not. Keep those separate.

**Neighboring ZIPs** (`loadNeighboringZips` / `addNeighborRing` in
`index.html`): "neighbor" means **shares a border**, tested by
`touchingZips()` (a vertex of one ZCTA within ~80 m of an edge of the other,
both directions, grid-indexed). Never go back to bounding-box intersection: an
L-shaped or large ZIP's box covers ZIPs that don't touch it. Each click adds
one ring around the whole loaded area; one run at a time. Loading neighbors
must **not** reset `selectedTaxonomies`; after a city or multi-ZIP search with no ZIP selected, a ring grows from every searched ZIP (`ringBaseZips`, at most `RING_BASE_MAX` 150; 2026-11-04, before which the button did nothing there), and a new search clears the rings (`ringsAfterSearch` in `dashboard-v3.js`): an unfiltered map stays unfiltered,
a filtered one keeps its selection, and a first-seen taxonomy joins only if it
matches the active specialty (`activeSpecialtyTerms()`). Rebuild the checkbox
list after new taxonomies arrive.

**Stray ZIPs (2026-10-21, the user's choice).** A city search (single or
multi-city, never a ZIP or state search) finds stray ZIPs before
demographics load (`dropStrayZips` in `index.html`, rule in
`assets/area-zips.js`), because every map ZIP feeds Demographics, Health,
Procedures and the assistant's area: "Fort Worth, TX" pulled in 78705
(Austin), 26109 (West Virginia) and 76401 (Stephenville), and 78705 came
third in a Fort Worth code list. **Most were mistyped ZIPs on listings whose
pins are in Fort Worth** (26109 for 76109), which the first version, judging
by listing position only, missed live. So each ZIP's official centre
(`cdc_places` DENTAL, batched 100, 6s; a failed lookup falls back to listing
positions) decides: a stray ZIP goes into `strayAreaZips` and is kept out of
the demographics fetch, `zipDemographics`, `zipsWithClinics` and the
PLACES/procedures ZIP list, while its in-town pins stay on the map; only
listings whose own pins are far away (`pinsFar`) leave the map. Every
search resets the set. The map's notice names the ZIPs and both counts. A ZIP with no
official centre is **kept** (the user's choice, 2026-10-22): such ZIPs are
often real PO-box ZIPs (76199 in Fort Worth), so dropping them would lose
real listings; mistyped ones with no centre (26109, 75179, 76100 in the Fort
Worth search) stay too. Do not drop unknown ZIPs.

`dashboard-v3.js` overrides `window.renderVerdict`. For a city or county
search there is no single ZIP, so it anchors the score on the most populous
loaded ZIP that holds at least 1% of the loaded listings (a city-name search
picks up stray rows elsewhere: "Memphis" once anchored on 37066, Gallatin)
and says so.

### Area facts

- **Lead with a few figures, fold the rest (2026-12-26).** People shows the six counts, age and income; coverage, education, race and the insurance charts are in `#dm-more` and `#legacy-charts`. Supply and care leads with listings, shortage and kinds of place. Panels have no border of their own, only their cards. With no figures `#legacy-kpis` and `#legacy-charts` are hidden: never show "--".

- **People and insurance leads with counts** (the user's choice, 2026-10-20): every box shows a number (`fmtCount`: full digits, then 1.2M) with its share in a small `.kpi-sub` line, and the charts plot people or households with the share in the tooltip (`countTip`). Do not turn a box back into a bare percentage. Since 2026-11-03 the tab is the user's "Market" canvas design (`paintAcs` in `index.html`, `.dm-*` in `dashboard-v3.css`), plain DOM from `census_acs_zcta`: summary tiles (counts, share underneath), age pyramid, coverage signals (only when every ZIP has them), 16 income bands (one ZIP: the Census median; an area: the median household of the summed bands, estimated inside its band, never an average of ZIP medians), and a sortable By ZIP table whose rows click like the map's ZIP outline (`dmSelectZip`; the area list, `acsAreaView`, stays while one ZIP is selected). Rows are cached per ZIP (`acsRowCache`, never a failed request), and a failed lookup shows "did not load" with Try again. Median age per ZIP is estimated from the 5-year bands and says so. The old four boxes (`#legacy-kpis`) show only when there is no Census row; the demographics_raw insurance charts stay below. **Health tab (2026-11-03, same canvas):** `healthTab` in `dashboard-v3.js` (`window.ppHealth`, called from `fetchPLACESData` and `fetchCMSCountyData` in `index.html`) reads our own `cdc_places` for the same ZIPs (10 per request, offset pages, four in flight; the newest year per ZIP and measure; rates weighted by `pop_18plus`), the US median ZIP from `market_benchmarks` kind `measure` (only model measures have one; others say "no US figure"), the specialty's `MarketModel.PROFILES` measures first (`market-model.js` is now loaded on the dashboard) and then `CHRONIC`. The county card lists counties holding 1%+ of the map's adults by HUD `res_ratio`, reads `cms_county_utilization` (newest year) and `medicare_county_enrollment`, and sets `window.cmsDataCache`; the old Medicare card is hidden and the CDC API list stays under a details fold. No US figure for the county numbers: we hold none. **Procedures tab (2026-11-03):** only the header changed (`.pr-head`: `#proc-sub` ZIP count and `#proc-meta` source note from `PROC_META` via `procMeta()`, the `.proc-src` buttons kept for `setProcSource` and the audit, `.pr-chip` examples); the result HTML is the same strings, lifted to readable sizes by `#proceduresContent [style*="font-size:.."]` rules in `dashboard-v3.css`, in one teal (the old per-specialty palette, `getSpecColor`, was deleted 2026-11-25). **Reports tab (2026-11-03):** same `reports()` brief, new form: radio-card types (`input[name=rp-type]`), `#rp-focus` (2,000 with counter), `#rp-codes` parsed by `CodeList.parse` and appended to the focus text as "Procedure codes to include: ..." (so the brief's code-list instruction covers it), `.rp-area` strip; the three kinds are still the assistant's `create_deliverable` kinds. **Insights (2026-11-03):** `paintModel`'s verdict is `.ins-v` (archetype badge `.ins-arch`, `.ins-bigscore` with `.ins-sbar`, confidence `.ins-sig` bars, reasons numbered in `.ins-reasons2` with a screen-reader "raises / lowers"); `facBar` stacks the facility verdict counts; `drawProc` lists top codes as `.ins-ptable`. No figure was added: the design's travel, patient-share and vs-2023 numbers are not in our data and were left out (the user's choice, "use what we have"). **Ask AI (2026-11-04):** restyled only (`.as-*` overrides at the end of `dashboard-v3.css`, "Ask" button, no glyphs). **Shade ZIPs by (2026-11-04):** `zipShade` in `dashboard-v3.js` adds a picker to the top of the map key; `window.ppZipShade(zip)` is read by the ZIP layer's `style` in `index.html`, so `resetStyle` keeps the shading. Since 2026-11-24 it shades every ZIP outline in the map's view (up to 800, repainted on pan and zoom; unsearched ZIPs get a thin grey outline when shaded), not only the searched ZIPs: the live audit showed a Collierville search shading 3 of 631 outlines, which the user read as broken; density stays limited to the ZIPs whose listings are loaded (searched ZIPs and neighbor rings; rings were missed until 2026-11-24 and are repainted after they load), and a band never starts and ends on the lowest value. Median household income uses fixed dollar bands (under $50k, 50 to 75, 75 to 100, 100 to 150, 150 to 200, 200 to 250, $250k+; seven colours, ZIP counts per band) and a new mode, households earning $200k or more (the Census's top band, `income_bands[15]` over all 16; under 5% to 40%+), both the user's choice 2026-11-24, so colours mean the same in every city; the other modes keep five equal-count bands. Figures from `acsRowCache` (fetched for missing map ZIPs, failures uncached) or, for density, `currentlyVisiblePractices` per ZIP over `pop_total` (200+ residents). Five quantile bands; equal values say so instead of shading. Per-ZIP opportunity is deliberately absent (a market-score call per ZIP).

### Deep links into `index.html`

The handler runs on whichever of `DOMContentLoaded`/`load` fires first,
guarded to run once, and re-runs on `hashchange`. **Do not bind it to `load`
alone**; a slow CDN script delayed it for seconds and a bfcache restore skipped
it. Hash forms:

- `#goto=<address>`: geocode and drop a pin
- `#pin=<lat>,<lng>,<name>`: exact coordinates
- `#zip=<zip>&tax=<terms>&rec=<npis>&pins=<lat,lng,npi,name|…>`: navigator form
- `#zip=<zip>&tax=<terms>`: specialty browse (also a provider's home autoload)
- `#q=<search>&spec=<label>`: the dashboard's own remembered search
  (2026-10-20). `rememberArea()` in `dashboard-v3.js` writes it after every
  search (from the `processData` wrapper) and on a specialty change, with
  `pushState` for a new area and `replaceState` for the same one, so neither
  fires `hashchange`; Back does, and re-runs the search. After a search, a
  `#zip=` link for that same ZIP is left in place (it carries `rec=`, `pins=`
  and a provider's home `tax=`). The handler sets the picker, then calls
  `omniSearch`. A provider's profile sets the picker to their specialty only
  when it opens home, never over a reopened link. Neighbor rings are not
  remembered (they bypass `processData`), so a reload reopens the searched
  area without them

The area form waits for the async loads (polls `groupedData`, ~21s budget),
narrows `selectedTaxonomies`, and plots every matching clinic. `rec=` NPIs get
an amber ring and a ★. `pins=` carries recommended providers' coordinates
because **they come from NPPES and may have no `clinics` row**.
`drawRecommendedPins()` is called inside `renderMap()` because `renderMap`
clears markers on every filter change.

**Empty result:** if nothing matches, hide unrelated clinics via a NUL-prefixed `no-match`
sentinel (written `'\u0000no-match'` in source, never a raw NUL byte) in `selectedTaxonomies` (an *empty* set means "no filter") and say so
in `dbStatus`. Never render a blank map, and never silently show everything.

## Claimed listings

`clinics` is bulk NPPES data and can never say whether a practice takes new
patients or which payers it accepts. Registered providers supply that. Their
data is joined **by NPI at render time as an overlay; `clinics` is never
mutated.**

Marker rings, in priority order: amber 20px = recommended by the navigator;
blue **solid** 17px = claimed at its NPPES-verified address; blue **hollow**
15px = claimed at a **self-reported** address; none = plain NPPES listing.

### Practice locations (`provider_locations`, migrations 006/007)

One account, many sites, self-only RLS, one primary enforced by a partial
unique index. **`verified` is never writable by providers.** NPPES issues an
NPI per location, so only the address tied to the registered NPI is verified.
Migration 006's backfill got this wrong and 007 re-derives the flag from
`clinics`. Coordinates are stored at save; a failed geocode saves as
`geocoded:false` and **a location with no coordinates is never drawn**. Both
maps scope these pins to what's on screen; an unscoped loop scatters pins
nationwide.

"Claim this listing" links in dashboard popups go to
`/providers#npi=<npi>` (`register-provider.html`); that page rewrites its `/join` links to
`/join?role=provider&npi=<npi>`, and `auth.html` opens the provider form with
the NPI filled in (2026-10-24). Registration still verifies it against NPPES.

The navigator may say a provider takes the patient's insurance only when the
provider confirmed it. **Never let the model imply unknown means accepted.**

### Claiming never changes the navigator's suggestions

`patient-match.js` picks its three from the NPPES search by ZIP closeness, then
reads claimed listings for those three only, to say what they told us
(2026-12-22). Claimed listings used to be added from their ZIP and sorted
first; before that, added with no specialty check, so one family practice was
recommended for everything. **When an AI answer looks wrong, check what was put
in front of it before touching the prompt.** Covered by
`scripts/test-claimed-relevance.mjs`.

## Individual physicians and secondary locations on the map

Both maps read `clinics`, `provider_individuals` and
`clinic_secondary_locations`, tagging rows `_src: 'clinic' | 'individual' |
'secondary'`.

- **Secondary rows never wear the verified ring** (they're aliased to the
  parent NPI).
- **Affiliation is a live same-coordinate guess** in the dashboard popup ("May
  practice at …") and the patient detail sheet's "Also at this address"
  (every listing within about 30 m, any specialty, worded as possibly separate
  practices; 2026-10-24), because `affiliated_clinic_npi` is NULL in
  production. A hint, never a fact.

Density fixes on the dashboard (2026-08-12): popups scroll via CSS
(`.leaflet-popup-content { max-height: 360px; overflow-y: auto; }`), because
Leaflet's `maxHeight` is measured once before async enrichment lands;
clustering stays on at every zoom with spiderfy; a Provider Source filter hides
noisy layers.
