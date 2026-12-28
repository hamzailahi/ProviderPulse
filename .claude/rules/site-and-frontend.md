---
paths:
  - "v2/*.html"
  - "v2/assets/**"
  - "v2/netlify.toml"
---

## One site, one deploy

`v2/` **is** the product: `providerpulse-v2.netlify.app`. Pages:

| Page | Who | What |
|---|---|---|
| `home.html` | everyone | the homepage at `/` (2026-12-28, approved by the user in a demo): a search box, nine kinds of care, what a claimed listing shows. No section for doctors until the attorney approves one |
| `app.html` | patients | `/find`: search-first find-care app with map, booking, optional AI helper |
| `portal.html` | providers | Overview, Appointments, My listing, Listing preview, Locations, My NPIs, Find a referral, Competition, Market |
| `index.html` | providers + staff | market dashboard (`/dashboard`) |
| `auth.html` | both | the only sign-in / sign-up surface |
| `register-provider.html` | prospects | `/providers`, the page physicians are sent to; signed-in providers go on to `/portal` |
| `admin-review.html` | operator | review queue: OIG matches, added NPIs and new public names (oldest first, filters by kind and reason, bulk approval; UX plan 3.2) |
| `status.html` | admin + `STAFF_EMAILS` (not viewers) | `/status`: data freshness and product counters (UX plan 3.3) |
| `404.html` | everyone | explicit not-found page |

All functions live in `v2/netlify/functions/`.

The repo root used to deploy a second Netlify site (`medicalpracticemap`), a
v1 B2B access-request flow. **That site is retired.** The root holds only a
forwarding `index.html` and a minimal `netlify.toml` whose `ignore = "exit 0"`
skips every build (the user disabled the site in Netlify, 2026-10-25, and
asked that it never update again); once that Netlify site is
deleted in the dashboard, both can go. The old rule about keeping identical
copies of shared functions in two folders is **gone**. Do not reintroduce a
second copy. The `access_requests` table still holds v1's data.

### Routing (`v2/netlify.toml` `[[redirects]]`)

| URL | Serves |
|---|---|
| `/` | `home.html`. Needs `force = true`, or Netlify serves the static `index.html` and the rule never fires |
| `/find` | `app.html`, patient search. It was at `/` until 2026-12-28: `home.html` sends any address with a `#` part (old links, Supabase's email links, whose Site URL is `/`) and signed-in patients on to it, on opening and on `hashchange` |
| `/dashboard` | `index.html` |
| `/index.html` | `index.html`. **Must stay at this exact path**: it is the target of map deep links built relatively |
| `/portal` | `portal.html` |
| `/providers` | `register-provider.html` (2026-12-22); the file name still works, so its asset paths are absolute |
| `/register-patient.html` | 301 to `/find` (the URL was shared externally) |
| `/signin`, `/join` | `auth.html` as **rewrites (200), not redirects**, so the typed URL survives. `mode()` reads the path *and* the hash, because a rewrite arrives with no hash |
| `/status` | `status.html` (rewrite, 200). The page is plain HTML; `job-status.js` decides who sees anything |
| `/map.html` | 301 to `/dashboard`. The file is deleted but the URL is out in the wild |
| `/*` | `404.html` (status 404). **Must stay last**; a catch-all above any rule swallows it |

### Stylesheets and shared scripts (`v2/assets/`)

| File | Used by |
|---|---|
| `tokens.css` | every page: palette, both themes, reset, `.sr-only`, `.hidden`; since 2026-10-30 the design system from the user's canvas ("ProviderPulse Design System", a claude.ai Design artifact): `--pp-*` tokens (recolored 2026-12-27: `--pp-brand` blue for places and actions, `--pp-person` navy for clinicians, `--pp-bar` navy bar, `--pp-sun` yellow for Search; Geist from Google Fonts linked in every page's head, 8px radius, pill buttons, two shadows, a 4px spacing scale) and `pp-` components (button, chip, badge, input, card, tab). Every page is light only (`data-theme="light"`). Pages adopt it one at a time, layered last in their own sheet (a "Design system pass" block at the end of find.css, patient.css, portal.css, forms.css, dashboard-v3.css; dashboard-v3.css's palette was remapped in place); no emoji icons, and the dashboard's `dbStatus` results carry none either (`live-dashboard-audit` treats a line not ending in "..." as done). Sign-in has a pitch panel whose copy follows `body[data-role]`; the portal Overview has Next steps (`nextStepsCard`; the accuracy-check step is remembered in localStorage `pp.portal.selfcheck`, per NPI) |
| `home.css`, `home.js` | `home.html`. `home.js` searches nothing: it puts `{typed, what, near}` in this tab's sessionStorage (`pp.lang.search`, the language change's slot) and opens `/find`, whose `firstRender` reads it once, deletes it and presses Search (`typed` in `findView`). The words can be a symptom, so never put them in the address or a log. New text needs its Spanish in `i18n.js`; `test-home.mjs` checks every line |
| `patient.css`, `find.css`, `patient.js` | `app.html` |
| `i18n.js` | `app.html` (after `patient.js`) and `home.html` (2026-12-15, UX plan 2.5; Claude wrote the Spanish; shipped as beta and the beta label was dropped the same evening, the user's choice, so a native speaker's review is welcome but no longer a gate). An "Español" pill in the header sets localStorage `pp.lang`; in Spanish a note under the header says names, addresses and registry specialties stay in English; in Spanish a MutationObserver translates text nodes and `placeholder` / `aria-label` / `title` by exact match against `ES` (English to Spanish), then `PATTERNS` for text with numbers in it, and a " · " line part by part. No entry: stays English (names, addresses, registry specialty names, input values). Adding UI text to `patient.js` means adding its Spanish here; `test-i18n.mjs` requires every care type and all 44 specialties. Usted form; no em dashes |
| `portal.css`, `portal.js` | `portal.html`. Fax numbers (migration 047) show on the provider side only (the user's choice, 2026-11-16): each Competition row carries the NPPES phone and fax (`contactLine`), and My listing's "From the NPPES registry" box reads the listing's own phone and fax from `clinics` / `provider_individuals` by NPI (`loadRegistryContact`; a failed read says "Could not load", never "None on file", and is not cached). The patient app shows no fax. The dashboard popup (`enrichWithNPPES` in `index.html`) reads the stored phone and fax first (`storedContact`, null on failure so the live lookup still runs), then fills gaps from the live registry. Overview carries the Medicare footprint card (2026-10-25): the provider's top 8 codes in `cms_procedures_full` by NPI beside the same codes in every ZIP within 10 miles (others billing them, share, doctor fee and facility fee apart, `ProcedureFinder.footprint`); a failed nearby lookup shows only their own figures and is not cached |
| `dashboard.css`, `dashboard-v3.css`, `dashboard-v3.js` | `index.html` (v3 files layer the redesign over the original dashboard) |
| `dashboard-places.css` | `index.html` (2026-12-23): the four places, the place line, the Answer screen and the phone layout |
| `dashboard-look.css` | `index.html`, loaded last (2026-12-27, the owner's request): the dashboard's bar, buttons and map-first layout. Its colors come from `tokens.css` like every page's (2026-12-28) |
| `dashboard-key.js` | `index.html`, after `dashboard-where.js` (2026-12-27): the map key and the arrow that hides the words |
| `population.js` | `index.html` + `require` (2026-12-23): `Population`, which population count is in use, and the one loader (`demographicRows` in `dashboard-core.js`) every page reads Census rows through. An unknown count is `undefined`, a ZIP with nobody counted is `null`, never 0 |
| `zip-state.js` | `index.html` + `require` (2026-12-23): `ZipState`, the one rule for a ZIP's state (see the market model rules). Generated table: run `scripts/build-zip-states.mjs`, never edit it by hand |
| `specialty-words.js` | `app.html`, `index.html`, after `procedure-finder.js` (2026-12-28): typed words as a specialty, door or procedure (`resolveQuery`, its hint lists, misspellings). Browser + `require` |
| `ask-box.js`, `dashboard-ask.js`, `circle-merge.js` | `index.html` (2026-12-28): the one-line search and the big-city circles, see `places-and-big-areas.md`. The first and last are browser + `require` |
| `map-results.js` | `index.html` + `require` (2026-12-23): `MapResults`, the dashboard map's five result colors, the nearby list's order and wording, and run dates in words; changes no score |
| `dashboard-where.js` | `index.html`, after `dashboard-v3.js`: map colors, the key, the ZIP card, the nearby list, comparing two ZIPs, circle controls |
| `answer-words.js` | `index.html` + `require` (2026-12-23): the Answer screen's words from one scored specialty (`build`, `result`, `reasons`, `sure`, `notScorable`); changes no score |
| `dashboard-core.js`, `-map.js`, `-zips.js`, `-health.js`, `-acs.js`, `-ui.js`, `-procedures.js`, `-ai.js` | `index.html` (2026-12-15, UX plan 3.5): the dashboard's own script, which was one inline block of about 4,600 lines, **moved verbatim** in that order (state, map setup, search and the provider loaders; filters, claimed listings, map render, groupings; ZIP hover and neighbours; PLACES, CMS county, HPSA, charts; the ACS tab; NPPES popups, the four places, deep links; Procedures; AI query). They are plain scripts sharing one global scope, so everything this file says lives "in `index.html`" (`fetchProviderRows`, `processData`, `omniSearch`, `renderMap`, `paintAcs`, `loadMedicareProcedures`, `setLoadWarning`, ...) is now in one of these parts; `index.html` is markup plus a small head script. **Load order matters**: a top-level statement in one part can use only what that part or an earlier one defines (within one part, function declarations still hoist). Checked in headless Chromium against the inline version with empty and sample data: every one of the 278 top-level names had the same type, the same window keys, the same status text and tabs, no page errors. `test-phase3.mjs` checks the order and that the code left the page |
| `data-dates.js`, `/data-dates.json` | every page: the "Data dates" panel ("Data as of" until 2026-12-23; UX plan 0.7, 2026-12-14). **Admin only since 2026-12-17** (the user's choice): `mount()` does nothing for a session without `admin` (`adminSession()`, the server-reported flag; viewers and staff excluded) except a style that hides every `[data-dates-open]`, `[data-dates-link]` and `.pp-dates-narrow`, so the links page scripts build disappear too. A display choice, not protection: the JSON holds dates only and stays public, and `job-status.js` still reads it. `SOURCES` (12: NPPES, Medicare addresses, activity, enrollment, Advantage plans, LEIE, ACS, SAHIE, PLACES, HUD crosswalk, drive time, benchmarks; keys equal `KEYS` in `scripts/data-dates.mjs`, tested) beside `v2/data-dates.json` (`{updated, sources: {key: {updated, as_of?}}}`, dates and a release label only). The file is written **only by the jobs**: each import workflow ends with "Record the data date" (`scripts/data-dates-commit.sh <key> [as_of]`, the release read from its own log, or `state.json` / the CMS release file), which works in a fresh worktree of `origin/main`, retries a lost push, and commits **without** `[skip netlify]` so the site redeploys with the new date (bot commits, so the README rule does not apply); the same release again commits nothing. Every such workflow needs `permissions: contents: write`. Links go in `[data-dates-link]` slots (portal header, `.pp-dates-narrow` under the portal content on phones, the dashboard topbar), as `[data-dates-open]` buttons built by page scripts (`patient.js` start page; `app.html` is `<body data-dates="inline">`), else a footer at the end of `<body>` |
| `forms.css` | `register-provider.html`, `auth.html`, `admin-review.html`, `status.html`, `404.html` |
| `track.js` | every page (2026-12-15, UX plan 3.1, the user's go-ahead): anonymous product counters. `EVENTS` is the fixed list of names per page (`app`, `home`, `portal`, `dashboard`, `auth`, `register`, `admin`, `status`, `notfound`) and kind (`view` is always named `page`; `step`, `error`); `allowed()` is what `netlify/functions/track.js` checks. Browser: `Track.view(page)` once per load, `Track.step` / `Track.error`, merged in memory and sent with `sendBeacon` every 15s, on `pagehide` and when hidden; nothing is sent under Do Not Track or Global Privacy Control, and it reads no URL, referrer, user agent or stored id. Page scripts call a local `track(kind, name)` that never throws. In `patient.js` it takes a third argument, the claimed listing's NPI (`leadNpi`), for the four `LISTING_EVENTS`; a new phone link needs `data-lead-npi` or its calls count site-wide only. **Adding a counter means adding its name here**; `test-phase3.mjs` scans `patient.js`, `portal.js`, `dashboard-v3.js` and `auth.html` for names not on the list. Browser + `require` |
| `enhanced-listing.js`, `enhanced.css` | `app.html`, `portal.html`, `providers-public.js` (2026-12-22, a trial for one practice and the demo): the enhanced card and page (`cardParts`, `detailParts`) and their rules (`parseNpis`, `httpsUrl`, `today`, `hoursAt`, `checklist`). Also used for every listing: `weekLine` (the only place that words a week's hours; 12-hour) and `siteKey` (one building, suites and street spellings dropped: the "N more locations" count; not the search fold, which stays `addrKey`). `index.html` loads it for the map popups. The page's bar uses `barCallLink` ("Call" on phones, number in `aria-label`) so it keeps one row at 390px. On desktop a claimed standard card's buttons take their own row (`.actions.under`, `find.css`): beside the text, the Spanish call button covered the phone number; an unclaimed card's lone Details button stays beside it. `patient.js` reads the server's flag only in `enhancedOf`, when a card or sheet is drawn, and never copies it onto a result: **it must not reach order, filters, pins or the navigator** (tested). The portal's Listing preview (`VIEWS.preview`) draws the same parts with inert buttons beside the standard ones; keep `previewCard` in step with `resultCard`. No price, rating or photo. Book online clicks count per listing (`booking_link_open`, 065) and are always worded "Booking link clicks", never bookings |
| `care-search.js` | `app.html`, `portal.html`, after `directory.js`, `enhanced-listing.js` and `hospital-campuses.js` (2026-12-23): finding and ordering listings, shared by both pages |
| `referral-finder.js` | `portal.html` (2026-12-23): "Find a referral" and "My specialists" |
| `guided-search.js` | `app.html`, before `patient.js` (2026-12-22): the "Help me search" steps; see "Guided search" in `maps-and-dashboard.md`. Browser + `require` |
| `hold-confirm.js` | `app.html`, `portal.html`, `admin-review.html` (2026-12-16, the user's pick from a list of transitions): `HoldConfirm.wire(button, {hint, onConfirm, ms})` makes a destructive button a press-and-hold (1s fill driven by `requestAnimationFrame`, because tokens.css cuts transitions under reduced motion; early release drains it and says "Keep holding"; Space or Enter held works; a click with no press before it, as from a screen reader, falls back to `window.confirm(hint)`). Pages use a local `holdBtn(cls, label, hint, run)` in `portal.js` and `patient.js` (removing an NPI or location; deleting a document, cancelling a request) and the review queue's block and reject; publishing still uses a dialog. Styles `.hold` / `.hold-fill` in tokens.css. Browser + `require` |
| `progress-button.js` | `index.html`, `portal.html` (2026-12-17, the user's pick from the same list): `ProgressButton.start(button, {label, expectMs})` makes a button its own progress bar (label swapped, disabled, `aria-busy`; the fill eases to about 81% at `expectMs` and creeps toward 95%, never finishing early; `set(fraction)` raises it on real progress; `done(ok)` fills and holds then restores the button, or empties at once on failure). Used by the Ask AI send button (`run` in `dashboard-v3.js`: "Working", or "Writing report" when `ask` had `fresh`, marked by a non-enumerable `fresh_report` so it is never sent; each hop raises it) and the portal's accuracy check (`selfCheckCard`). Styles `.pbusy` / `.pb-fill` in tokens.css (fill in `currentColor`). Browser + `require` |
| `review-codes.js` | `admin-review.html`, `admin-review.js`, `portal.js` (2026-12-15, UX plan 3.2): one reading of `review_reason` (`codes`: `oig_name` for an OIG name match, `name_mismatch` for "The registry lists ...", else `other`, empty `unspecified`), `LABELS` for the queue, `PROVIDER_TEXT` for the portal's pending banner (`reviewBanner`), and `bulkOk` (no OIG match). Keep the patterns in step with the reasons `auth-register-provider.js` and `provider-npis.js` write. Browser + `require` |
| `directory.js` | shared browser helpers: `zipsNear(c, miles)` (ZCTAs whose `cdc_places` centre is in the radius, null on failure) and `inBatches` (grouped requests, a few in flight, `.failed` carried; both 2026-10-25), Supabase URL/key, `displayName` / `cityName` (legal suffixes off, acronyms kept, Ft to Fort; patient results and Competition), `loadLeaflet`, `taxNorm`/`taxMatches`, `specialtyCodes`/`codeFilter`, paged `tableQuery` (`providerRowsQuery`, which wrapped it for all three tables, was removed 2026-11-25 as unused; every caller now uses `providerBoxQuery`), `providerBoxQuery(box, extra, moreCols)` (the portal passes `',fax'`; patient search does not ask for fax), `milesBetween`, MapTiler key, ZIP centroid lookup; `TRUST` / `trustBadge(kind, cls, compact)` (2026-12-14, UX plan 0.8): the one wording for claimed ("Verified by ProviderPulse"), practice-added address and registry-only listings, with tooltips, used by `patient.js` and `portal.js`; the dashboard map key repeats the claimed wording, so keep both in step |
| `specialties.js` | the 44 patient-facing specialties (see taxonomy section); `.SCORED` (40: all but `NOT_SCORED`: Hospital-based clinicians, Other health services, Nursing (RN, LPN) and Physician assistant) is what `market-score.js`, the assistant, the benchmark builder and the demand trainer score |
| `taxonomy-map.js` | **the only taxonomy classifier** (the six keyword groups, `taxonomy-groups.js`, and their need model `health-demand.js` were deleted 2026-10-11): the dashboard map's groupings, `codesFor(label)` (the reviewed patient-specialty table, visible codes only) behind patient search, portal Competition and the dashboard specialty filter; **generated** by `scripts/build-taxonomy-map.mjs`: every NUCC code to its official Grouping / Classification / Specialization, `show_on_map`, patient specialties, and since 2026-10-25 care types (`careTypes`, `codesForCare(door)`, `safetyNetCodes()`, `safetyNet` / `eligibility` / `patientNote` texts; see "Care types"). No default: an unknown code logs and returns null, `groupingOf()` throws. Never edit by hand |
| `area-zips.js` | `strayZips(rows, {centroids})`: the ZIPs a city search leaves out (2026-10-21): under 1% of the listings **and** more than 25 miles from every ZIP holding 1% or more (nearest core ZIP, so multi-city and sprawling searches stay whole); a ZIP's position is its official centre when known, else its listings' middle; unknown is kept. `pinsFar` = strays whose listings themselves sit far away; browser + `require` |
| `outlines.js` | ZIP outlines packed, unpacked and chosen by area (2026-12-28); browser + `require`. The files in `assets/outlines/` come from `scripts/build-outlines.mjs`, run by hand when the Census changes its ZIPs |
| `map-fit.js` | `MapFit.free(w, h, boxes)` and `MapFit.padding(size, area)`: the part of the dashboard map no panel covers, and the padding that fits results into it (2026-12-23); browser + `require` |
| `code-list.js` | the Procedures panel's pasted code list (2026-10-21): `parse` (two or more 5-character codes and nothing else; up to 100) and `summarize` (by code, by clinician, by ZIP from Medicare and Medicaid rows), `toCsv`, and for Download all `TOPICS` / `topicFor` / `hospitalTopics` (hospital APC and DRG groups matched to a code list by topic) and `workbook` (the sheets); browser + `require` |
| `hospital-campuses.js` | **generated** by `scripts/build-hospital-campuses.mjs` from the reviewed `supabase/reference/hospital-campuses.csv` (2026-10-25, the user's choice): hospital campuses with no hospital NPI of their own (they bill under a parent's NPI elsewhere, so NPPES lists the site only as, say, its pharmacy; Baptist Memorial Hospital-Collierville bills under the Memphis NPI 1578527172). `inBox(box)` returns them shaped like directory rows with `npi: 'campus-<id>'` (never a real NPI, so they never merge into the parent's card), `_src: 'campus'` and `campus.billing_npi`. Patient search adds them to box results when a code set is searched, and `buildResults` keeps them only if their code is in it; the sheet looks the billing NPI up, says it bills under it, and offers no report link. Every row is checked by hand (`source`, `verified_on`); the builder refuses a code outside the hospitals door, a bad NPI check digit, a non-US point. Optional `eligibility` (one of the overrides' own eligibility texts, else refused) and `note` (replaces the sheet's "a campus of" line) since 2026-11-04, for Phoenix Indian Medical Center (IHS; its NPIs carry public-health and family-medicine codes; ER open to anyone, other care for eligible American Indian and Alaska Native patients): `codeInfo` in `patient.js` merges a campus eligibility, so it gets the "For:" badge and ranks after open sites. CI runs `--check`. Candidates come from `hospital-campus-candidates.yml` (read only), never straight into the list |
| `procedure-finder.js` | the patient app's procedure search (2026-10-25): `PROCEDURES` (about 28 plain-language procedures to HCPCS codes and the specialty that does them, every code checked against `procedure-codes.csv`), `match` (whole-word phrases, longest wins), `summarize` (per NPI: services, the largest single code's patients as a floor, codes); and `footprint` for the portal's Medicare footprint (the provider's top codes beside the area's, doctor fee and facility fee apart); browser + `require` |
| `procedure-search.js` | the dashboard Procedures panel's search: common words ("colonoscopy", "EGD") to CMS's own description wording, tested against real descriptions; browser + `require` |
| `market-model.js` | the per-specialty market opportunity model; browser + `require` |
| `name-search.js`, `name-lookup.js` | name search (2026-11-19, the user's ask: patients and providers look up a specific doctor or clinic by name or 10-digit NPI). `name-search.js` (browser + `require`): `parse` drops titles and credentials (Dr, MD, NP ...), splits words, sends only words of 3+ letters to the database (`filter`: one `name.ilike.*WORD*` per word, any order, since clinicians are stored "FIRST LAST"), and `rank` checks the short ones client-side (0 whole words, 1 word starts, 2 inside a word, -1 no match). Needs migration 050's trigram indexes (`pg_trgm`, GIN on `name`; applied 2026-11-19 by `concurrent-indexes.yml` in 2.6 minutes: clinics 115 MB, individuals 265 MB). Patient app: `s.mode` 'care' or 'name' (tabs over the search bar); `runNameSearch` asks both tables for matches anywhere and, with a place, matches in the place's state (`zipState` from `census_acs_zcta`), 1,000 each, then sorts by name fit and distance here: a name filter plus a lat/lng box timed out on clinics (live 2026-11-19, 3.3s, 57014) while name alone took 0.3 to 0.5s and name plus state 0.4s, so never send a box with a name; distance optional, unpinned listings listed but not drawn, pins still numbered like the cards; no fax. `name-lookup.js` (browser only, `NameLookup.mount`): the provider-side widget on the portal's Competition page (state preset to the provider's) and the dashboard's "Find a provider" floating panel (Show on map, Load ZIP market), with phone, fax and organization fax |

Shared modules are **dual-exported**: `window.X` in the browser and
`module.exports` under Node. Keep both when editing.

**Plain `<script>` tags share one global namespace; page scripts don't.**
`directory.js` has no module wrapper, so its functions (`displayName`,
`cityName`, ...) are plain globals once a page loads it. `portal.js` and
`patient.js` each wrap their own body in `(function () { ... })();`, so a
same-named function declared *inside* that IIFE shadows the outer global for
every call made from inside that page script, invisibly: nothing about the
shadowing crosses the IIFE boundary, so it can't be seen from outside and a
behavioral test of the page script can't catch it either (2026-11-11: a
runtime check that loaded portal.js and inspected `displayName` from outside
its IIFE kept passing against the buggy code, because the outer binding was
never touched). This happened for real: `portal.js` declared its own
`function displayName(p)` (a profile-object helper), which shadowed
`directory.js`'s real `displayName(name)` (a name-string cleaner) for every
call inside `portal.js`, including the Competition tab's row builder; a
plain string has no `.org_name`/`.first_name`/`.last_name`, so every
competitor's name fell back to "Your practice". Fixed by renaming
`portal.js`'s helper to `listingName`. Before naming a function in a
page-level script, check `directory.js` doesn't already own that name; the
only check that actually catches a reintroduction is a static one over the
source text (`test-display-names.mjs`), not a runtime one.

Tokens live in `tokens.css` only. The old `app.css` was duplicated inline
across two pages and drifted; it is deleted, do not reference it.

Document endpoints (`doc-upload-url`, `doc-extract`, `doc-confirm`,
`doc-delete`, `doc-list`) are gated behind `DOCUMENT_UPLOAD_ENABLED`, except
`doc-delete`/`doc-list`, which stay reachable so patients can always remove
documents already uploaded.

## The portal's leads card

`leadsCard` / `paintLeads` in `portal.js`. "Booked (counted by the practice)" is a
separate row from "Booking link clicks", shown once `booked.ready`.
`bookedControl` ("+1 booked", "Undo last") never gets a text box and keeps the
line "Counted by your practice. Don't enter patient details." It is hidden for
the admin and before migration 065. A viewer's demo shows `demoLeads()`, invented
in the browser, with the buttons off; the admin sees real counts.

## Frontend conventions

- Stylesheets: `tokens.css` plus the page's own sheets, as listed above.
- `app.html`, the portal and the dashboard are forced to the light theme.
- Every page has a `max-width: 640px` breakpoint with 16px inputs (stops iOS
  zoom on focus; the portal sets it for every control under `.pmain`, 2026-12-15), visible `:focus-visible` rings, and a
  `prefers-reduced-motion` block.
- **Accessibility pass, 2026-12-15 (UX plan 2.6):** axe-core (WCAG 2.0 to 2.2 A and AA) on all seven portal pages and the dashboard, desktop and a 390px phone, found unnamed address inputs on My listing, no `lang` on `index.html`, a scrolling table with no keyboard access and opening-hours rows 30px wider than a phone; all fixed, rerun clean. Every `<html>` carries `lang`; a horizontally scrolling region gets `tabindex="0"`, `role="region"` and a name. `test-a11y-static.mjs` holds the fixes.
- Registration forms use `<fieldset class="fs">`, which needs `min-width: 0` or
  the grids inside will not shrink.
- DOM is built with small `h()` / `el()` helpers that set text via
  `textContent` and skip `null` children.

## One session key everywhere

`pp.session.v1` = `{access_token, refresh_token, role, staff, expiresAt}`.
`sessionStorage` by default; `localStorage` only on an explicit "stay signed
in", because `patient_profiles` is PHI and shared devices are common.
`patient.js` still *reads* the legacy `pp.patient.v1` key; nothing writes it.
Sign-out clears every key.

Refresh tokens rotate on every exchange. `patient.js` keeps a single in-flight
`refreshing` promise so concurrent 401s don't each spend a token.
`auth-logout` revokes server-side.

`auth.html` is the only sign-in / sign-up surface. The role tabs choose which
**sign-up** form appears; on sign-in the destination comes from the role the
server returns. Neither registration endpoint returns a session (both need
email confirmation), so signup ends on "check your email".

**Guests search (2026-10-24, the user's choice).** `app.html` has no
sign-in wall: search, results, the detail sheet and phone numbers work
signed out (all public data and `auth:false` functions). The routes in
`SIGNED_IN_ROUTES` (`account`, `documents`, `book`, `appointments`, `ask`)
open `signInSheet()` instead; a guest's unmatched text gets "pick a
specialty" rather than the AI helper. An empty box, for anyone, is asked for beside
the box (`needWhat`) and opens no sheet. The header swaps Appointments and
the account button for a Sign in pill. A guest's search is **not** written
to `demand_log` (`patient-match`'s log mode needs a token; the ZIP backfill
request is public and still sent). `#/join` and `#/login` go to `/join` and
`/signin`.

Not built, because the backend cannot honor them: guest navigator chat
(`patient-match` requires a token) and Google/Apple SSO (`auth-login` is a
password grant).

## The provider page never claims patient demand

`register-provider.html` (`/providers`, rewritten 2026-12-22, the user's brief):
be found by patients, see your leads, know your local market, then three claim
steps. It says claiming is free and mentions no price, no promised patients and
no AI. Its sign-up links must keep `?role=provider`: a bare `/join` opens the
patient form.

- Figures in the ZIP check are live `market-score` / `providers-public`
  responses. The only fixed one is "more than 9 million" listings
  (9,621,579 live on 2026-12-22; 9,581,558 in
  `supabase/reference/listing-counts.md`, 2026-12-17);
  `test-provider-page.mjs` fails on any other number.
- `metrics.hpsa_score` is a state median. Never show it as an area's score.
- The openings' area is worded by `areaText` from `furthest_miles` and
  `zip_count`; `radius_miles` is only the 25-mile cap, never printed.
- "Strongest openings" lists only what `MarketModel.openings` returns: `prime`
  or `safety_net`, with the back-test verdict not against it; an untested
  specialty says so, and none qualifying is said plainly (2026-12-22).
- **Never claim patient demand.** `demand-stats` answers only the admin until real
  patients are counted. `demand_log` started empty on 2026-08-04, so a
  trend ("searches up 34%") is unsupportable. Show a demand figure only when the
  log supports the exact sentence, read through `demand-stats`. When
  `market-score` returns `available: false`, print the reason; do not
  synthesize a verdict.
- The pictures in `v2/assets/img/` are screenshots of the real screens with
  invented data, taken at 390px wide. Retake them when those screens change and
  keep the "Sample data" captions. Leave a count the live site does not make yet as
  "Not counted yet".

The patient app links to the page from its header (a bar above the header row on
phones, where there is no room) and its footer.
