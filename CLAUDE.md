# CLAUDE.md

Healthcare provider directory ("ProviderPulse"), deployed on Netlify with
Supabase as the auth and database backend. Static HTML frontends, Netlify
Functions backend, no build step. The functions have one npm dependency,
`@anthropic-ai/sdk`, declared in `v2/package.json` with a committed lockfile;
Netlify installs it on deploy and CI runs `npm ci --prefix v2`. Keep it the
only one unless there's a strong reason.

**This repository was public until 2026-12-02** (now private, the user's
choice). Keep treating it as public: its history was public, forks or a later
change of visibility could expose it again. Nothing secret goes in this file or
anywhere else in git: no keys, no passwords, no service-role tokens. Secrets live in
Netlify environment variables and GitHub Actions secrets only.

## Keep the README current

Every change that lands on `main` must update `README.md` in the same push:

1. Add a bullet under the current date in the **Changelog** section (newest
   date first; create the date heading if it doesn't exist). Say what changed
   for a user or operator, not which files moved.
2. Update any section the change makes stale: product description, the
   market model, environment variables, scheduled jobs, tests, known
   limitations, the latest migration named under "Running it locally".
3. Bump the "Last updated" date near the top.
4. Run `node scripts/build-project-log.mjs` to regenerate `docs/project-log.md`
   (the dated review log the user asked for, 2026-11-20); CI runs `--check`.
   Work before the changelog (2026-05-13 to 2026-08-16) comes from git, saved
   once to `docs/project-log-early.md` by `--from-git 2026-08-19` (needs a full
   clone); do not regenerate it from a shallow clone.

Keep this file current too. When a change makes a section below wrong, fix
the section in the same commit.

## Writing style for docs and user-facing text

No em dashes. Vary sentence structure.

## One site, one deploy

`v2/` **is** the product: `providerpulse-v2.netlify.app`. Pages:

| Page | Who | What |
|---|---|---|
| `app.html` | patients | search-first find-care app with map, booking, optional AI helper |
| `portal.html` | providers | Overview, Appointments, My listing, Locations, My NPIs, Competition, Market |
| `index.html` | providers + staff | market dashboard (`/dashboard`) |
| `auth.html` | both | the only sign-in / sign-up surface |
| `register-provider.html` | prospects | pitch page only; signed-in providers are sent to `/portal` |
| `admin-review.html` | operator | OIG review queue (oldest first, filters by kind and reason, bulk approval; UX plan 3.2) |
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
| `/` | `app.html`. Needs `force = true`, or Netlify serves the static `index.html` and the rule never fires |
| `/dashboard` | `index.html` |
| `/index.html` | `index.html`. **Must stay at this exact path**: it is the target of map deep links built relatively |
| `/portal` | `portal.html` |
| `/register-patient.html` | 301 to `app.html` (the URL was shared externally) |
| `/signin`, `/join` | `auth.html` as **rewrites (200), not redirects**, so the typed URL survives. `mode()` reads the path *and* the hash, because a rewrite arrives with no hash |
| `/status` | `status.html` (rewrite, 200). The page is plain HTML; `job-status.js` decides who sees anything |
| `/map.html` | 301 to `/dashboard`. The file is deleted but the URL is out in the wild |
| `/*` | `404.html` (status 404). **Must stay last**; a catch-all above any rule swallows it |

### Stylesheets and shared scripts (`v2/assets/`)

| File | Used by |
|---|---|
| `tokens.css` | every page: palette, both themes, reset, `.sr-only`, `.hidden`; since 2026-10-30 the design system from the user's canvas ("ProviderPulse Design System", a claude.ai Design artifact): `--pp-*` tokens (teal places and actions, indigo clinicians, Inter body with Source Serif 4 headings from Google Fonts linked in every page's head, 8px radius, two shadows, a 4px spacing scale) and `pp-` components (button, chip, badge, input, card, tab). Every page is light only (`data-theme="light"`). Pages adopt it one at a time, layered last in their own sheet (a "Design system pass" block at the end of find.css, patient.css, portal.css, forms.css, dashboard-v3.css; dashboard-v3.css's palette was remapped in place); no emoji icons, and the dashboard's `dbStatus` results carry none either (`live-dashboard-audit` treats a line not ending in "..." as done). Sign-in has a pitch panel whose copy follows `body[data-role]`; the portal Overview has Next steps (`nextStepsCard`; the accuracy-check step is remembered in localStorage `pp.portal.selfcheck`, per NPI) |
| `patient.css`, `find.css`, `patient.js` | `app.html` |
| `i18n.js` | `app.html` only, loaded after `patient.js` (2026-12-15, UX plan 2.5; Claude wrote the Spanish; shipped as beta and the beta label was dropped the same evening, the user's choice, so a native speaker's review is welcome but no longer a gate). An "Español" pill in the header sets localStorage `pp.lang`; in Spanish a note under the header says names, addresses and registry specialties stay in English; in Spanish a MutationObserver translates text nodes and `placeholder` / `aria-label` / `title` by exact match against `ES` (English to Spanish), then `PATTERNS` for text with numbers in it, and a " · " line part by part. No entry: stays English (names, addresses, registry specialty names, input values). Adding UI text to `patient.js` means adding its Spanish here; `test-i18n.mjs` requires every care type and all 44 specialties. Usted form; no em dashes |
| `portal.css`, `portal.js` | `portal.html`. Fax numbers (migration 047) show on the provider side only (the user's choice, 2026-11-16): each Competition row carries the NPPES phone and fax (`contactLine`), and My listing's "From the NPPES registry" box reads the listing's own phone and fax from `clinics` / `provider_individuals` by NPI (`loadRegistryContact`; a failed read says "Could not load", never "None on file", and is not cached). The patient app shows no fax. The dashboard popup (`enrichWithNPPES` in `index.html`) reads the stored phone and fax first (`storedContact`, null on failure so the live lookup still runs), then fills gaps from the live registry. Overview carries the Medicare footprint card (2026-10-25): the provider's top 8 codes in `cms_procedures_full` by NPI beside the same codes in every ZIP within 10 miles (others billing them, share, doctor fee and facility fee apart, `ProcedureFinder.footprint`); a failed nearby lookup shows only their own figures and is not cached |
| `dashboard.css`, `dashboard-v3.css`, `dashboard-v3.js` | `index.html` (v3 files layer the redesign over the original dashboard) |
| `dashboard-core.js`, `-map.js`, `-zips.js`, `-health.js`, `-acs.js`, `-ui.js`, `-procedures.js`, `-ai.js` | `index.html` (2026-12-15, UX plan 3.5): the dashboard's own script, which was one inline block of about 4,600 lines, **moved verbatim** in that order (state, map setup, search and the provider loaders; filters, claimed listings, map render, groupings; ZIP hover and neighbours; PLACES, CMS county, HPSA, charts; the ACS tab; sidebar, NPPES popups, mobile sheet, deep links, tabs; Procedures; AI query). They are plain scripts sharing one global scope, so everything this file says lives "in `index.html`" (`fetchProviderRows`, `processData`, `omniSearch`, `renderMap`, `paintAcs`, `loadMedicareProcedures`, `setLoadWarning`, ...) is now in one of these parts; `index.html` is markup plus a small head script. **Load order matters**: a top-level statement in one part can use only what that part or an earlier one defines (within one part, function declarations still hoist). Checked in headless Chromium against the inline version with empty and sample data: every one of the 278 top-level names had the same type, the same window keys, the same status text and tabs, no page errors. `test-phase3.mjs` checks the order and that the code left the page |
| `data-dates.js`, `/data-dates.json` | every page: the "Data as of" panel (UX plan 0.7, 2026-12-14). **Admin only since 2026-12-17** (the user's choice): `mount()` does nothing for a session without `admin` (`adminSession()`, the server-reported flag; viewers and staff excluded) except a style that hides every `[data-dates-open]`, `[data-dates-link]` and `.pp-dates-narrow`, so the links page scripts build disappear too. A display choice, not protection: the JSON holds dates only and stays public, and `job-status.js` still reads it. `SOURCES` (12: NPPES, Medicare addresses, activity, enrollment, Advantage plans, LEIE, ACS, SAHIE, PLACES, HUD crosswalk, drive time, benchmarks; keys equal `KEYS` in `scripts/data-dates.mjs`, tested) beside `v2/data-dates.json` (`{updated, sources: {key: {updated, as_of?}}}`, dates and a release label only). The file is written **only by the jobs**: each import workflow ends with "Record the data date" (`scripts/data-dates-commit.sh <key> [as_of]`, the release read from its own log, or `state.json` / the CMS release file), which works in a fresh worktree of `origin/main`, retries a lost push, and commits **without** `[skip netlify]` so the site redeploys with the new date (bot commits, so the README rule does not apply); the same release again commits nothing. Every such workflow needs `permissions: contents: write`. Links go in `[data-dates-link]` slots (portal header, `.pp-dates-narrow` under the portal content on phones, the dashboard topbar), as `[data-dates-open]` buttons built by page scripts (`patient.js` start page; `app.html` is `<body data-dates="inline">`), else a footer at the end of `<body>` |
| `forms.css` | `register-provider.html`, `auth.html`, `admin-review.html`, `status.html`, `404.html` |
| `track.js` | every page (2026-12-15, UX plan 3.1, the user's go-ahead): anonymous product counters. `EVENTS` is the fixed list of names per page (`app`, `portal`, `dashboard`, `auth`, `register`, `admin`, `status`, `notfound`) and kind (`view` is always named `page`; `step`, `error`); `allowed()` is what `netlify/functions/track.js` checks. Browser: `Track.view(page)` once per load, `Track.step` / `Track.error`, merged in memory and sent with `sendBeacon` every 15s, on `pagehide` and when hidden; nothing is sent under Do Not Track or Global Privacy Control, and it reads no URL, referrer, user agent or stored id. Page scripts call a local `track(kind, name)` that never throws. **Adding a counter means adding its name here**; `test-phase3.mjs` scans `patient.js`, `portal.js`, `dashboard-v3.js` and `auth.html` for names not on the list. Browser + `require` |
| `hold-confirm.js` | `app.html`, `portal.html`, `admin-review.html` (2026-12-16, the user's pick from a list of transitions): `HoldConfirm.wire(button, {hint, onConfirm, ms})` makes a destructive button a press-and-hold (1s fill driven by `requestAnimationFrame`, because tokens.css cuts transitions under reduced motion; early release drains it and says "Keep holding"; Space or Enter held works; a click with no press before it, as from a screen reader, falls back to `window.confirm(hint)`). Pages use a local `holdBtn(cls, label, hint, run)` in `portal.js` and `patient.js` (removing an NPI or location; deleting a document, cancelling a request) and the review queue's block and reject; publishing still uses a dialog. Styles `.hold` / `.hold-fill` in tokens.css. Browser + `require` |
| `progress-button.js` | `index.html`, `portal.html` (2026-12-17, the user's pick from the same list): `ProgressButton.start(button, {label, expectMs})` makes a button its own progress bar (label swapped, disabled, `aria-busy`; the fill eases to about 81% at `expectMs` and creeps toward 95%, never finishing early; `set(fraction)` raises it on real progress; `done(ok)` fills and holds then restores the button, or empties at once on failure). Used by the Ask AI send button (`run` in `dashboard-v3.js`: "Working", or "Writing report" when `ask` had `fresh`, marked by a non-enumerable `fresh_report` so it is never sent; each hop raises it) and the portal's accuracy check (`selfCheckCard`). Styles `.pbusy` / `.pb-fill` in tokens.css (fill in `currentColor`). Browser + `require` |
| `review-codes.js` | `admin-review.html`, `admin-review.js`, `portal.js` (2026-12-15, UX plan 3.2): one reading of `review_reason` (`codes`: `oig_name` for an OIG name match, `name_mismatch` for "The registry lists ...", else `other`, empty `unspecified`), `LABELS` for the queue, `PROVIDER_TEXT` for the portal's pending banner (`reviewBanner`), and `bulkOk` (no OIG match). Keep the patterns in step with the reasons `auth-register-provider.js` and `provider-npis.js` write. Browser + `require` |
| `directory.js` | shared browser helpers: `zipsNear(c, miles)` (ZCTAs whose `cdc_places` centre is in the radius, null on failure) and `inBatches` (grouped requests, a few in flight, `.failed` carried; both 2026-10-25), Supabase URL/key, `displayName` / `cityName` (legal suffixes off, acronyms kept, Ft to Fort; patient results and Competition), `loadLeaflet`, `taxNorm`/`taxMatches`, `specialtyCodes`/`codeFilter`, paged `tableQuery` (`providerRowsQuery`, which wrapped it for all three tables, was removed 2026-11-25 as unused; every caller now uses `providerBoxQuery`), `providerBoxQuery(box, extra, moreCols)` (the portal passes `',fax'`; patient search does not ask for fax), `milesBetween`, MapTiler key, ZIP centroid lookup; `TRUST` / `trustBadge(kind, cls, compact)` (2026-12-14, UX plan 0.8): the one wording for claimed ("Verified by ProviderPulse"), practice-added address and registry-only listings, with tooltips, used by `patient.js` and `portal.js`; the dashboard map key repeats the claimed wording, so keep both in step |
| `specialties.js` | the 44 patient-facing specialties (see taxonomy section); `.SCORED` (40: all but `NOT_SCORED`: Hospital-based clinicians, Other health services, Nursing (RN, LPN) and Physician assistant) is what `market-score.js`, the assistant, the benchmark builder and the demand trainer score |
| `taxonomy-map.js` | **the only taxonomy classifier** (the six keyword groups, `taxonomy-groups.js`, and their need model `health-demand.js` were deleted 2026-10-11): the dashboard map's groupings, `codesFor(label)` (the reviewed patient-specialty table, visible codes only) behind patient search, portal Competition and the dashboard specialty filter; **generated** by `scripts/build-taxonomy-map.mjs`: every NUCC code to its official Grouping / Classification / Specialization, `show_on_map`, patient specialties, and since 2026-10-25 care types (`careTypes`, `codesForCare(door)`, `safetyNetCodes()`, `safetyNet` / `eligibility` / `patientNote` texts; see "Care types"). No default: an unknown code logs and returns null, `groupingOf()` throws. Never edit by hand |
| `area-zips.js` | `strayZips(rows, {centroids})`: the ZIPs a city search leaves out (2026-10-21): under 1% of the listings **and** more than 25 miles from every ZIP holding 1% or more (nearest core ZIP, so multi-city and sprawling searches stay whole); a ZIP's position is its official centre when known, else its listings' middle; unknown is kept. `pinsFar` = strays whose listings themselves sit far away; browser + `require` |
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

## Timeouts

Netlify Functions have a **26-second hard timeout**, and the *default* is 10s.
`netlify.toml` raises everything that chains external calls: 26s for
`market-assistant`, `report-generate`, `patient-match`, `auth-register-provider`,
`doc-extract`, `provider-locations`, `audit-run`, `audit-narrate`, `provider-npis`, `cms-provider` (20s until 2026-12-15: CMS POST 14s + GET 8s + cache 2s); 20s for
`appointment-briefing`, `market-score` and `listing-self-check`. Each entry carries a
comment naming the chain that justifies it. Keep those comments current: an
unexplained ceiling is indistinguishable from a copy-paste.

`patient-match` is the cautionary case. It inherited the 10s default while
chaining NPPES 6s + geocoding 5s + Anthropic 15s, so it returned 502s for work
that was about to succeed.

Because 26s is a hard kill, functions should **target about 15s of work**.
External calls carry explicit `AbortSignal.timeout(...)` budgets (NPPES 6-8s,
geocoding 5s per attempt, Supabase 5-8s, Anthropic 12-15s), so the function
returns a clean error instead of being killed mid-flight.

**Client timeouts must exceed server timeouts.** The patient detail sheet once
gave up on `cms-provider` after 10s while the server was still working for up
to 18s, so users saw "Credential lookup is unavailable" for lookups that were
succeeding. It waited 22s from then; since 2026-12-15 the server has 26s and the page waits 28s.

Anything bigger than the budget does not belong in a function. The LEIE
import, the Medicare imports and the market benchmarks all run in GitHub
Actions for that reason.

## A failed query is not an empty answer

The public role has a **3-second statement timeout**. A query that times out
returns HTTP 500 with code `57014`, and until 2026-10-13 `tableQuery` turned
every non-2xx into `[]`, so a timeout read as "no providers": the portal's
Competition tab showed no primary care within any distance of 38017. The
cause was the map-box query (`latitude`/`longitude` ranges plus
`taxonomy_code=in.(...)`) on `clinics` and `provider_individuals`, which had
no location index (only `clinic_secondary_locations` did, and it answered in
0.6s while the other two timed out at 3.2 to 3.4s). Migration 038 adds the
indexes. `tableQuery` now marks a failed page (`.failed`), `providerBoxQuery`
carries it, and patient search and Competition say "could not load" or
"incomplete" instead of "none". Never cache a failed lookup.
`public-query-check.yml` runs one query as the browser does and prints status,
time and rows: use it before trusting an empty page.

The dashboard has its own loader (`fetchProviderRows` in `index.html`, not
`directory.js`), and **the live audit of 2026-10-20**
(`live-dashboard-audit.yml`, `scripts/live/dashboard-audit.mjs`: Playwright
against the deployed site with a placeholder provider session, every request's
status and time, console errors, screenshots) found the same bug class there:
city and state searches timed out on `provider_individuals` and
`clinic_secondary_locations` (no city/state index; migration 039, applied the same day, adds
`(state, city)` and `(city)` on both) while the status line said "Loaded".
`fetchProviderRows` now returns `.failed` and `.capped` (25,000 rows per
table, `PROVIDER_SOURCE_CAP`); a state search whose offset paging times out
(Texas individuals at offset 14,000 on 2026-11-04, each deeper page re-reading
every row before it) goes on ZIP by ZIP for that table (`loadStateByZip`: the
state's ZIPs from `census_acs_zcta` plus leading-zero-stripped forms,
`stateZips`, cached unless failed; groups of about ten taken every Nth ZIP
across the state so a capped load is a statewide spread; each group pages from
offset 0 with `zip=in.(...)&state=eq.`; rows already loaded are skipped; a
group that fails twice, or a failed ZIP lookup, marks the table failed;
reaching the cap marks it capped; a PO-box-only ZIP with no ZCTA is reachable
only by the state paging), and `setLoadWarning` / `loadWarningFor` put a
notice on the map that the filters' status rewrites cannot erase; every
search clears it. The Medicare procedures loader asked for all of a state's
ZIPs at once (84 for RI), timed out, and read the error object as a page with
`length` undefined, so `batch.length < 1000` was false and it looped forever.
It now sends ten ZIPs per request (four at a time), checks `res.ok` and
`Array.isArray`, caps pages, orders with tie-breakers
(`specialty,tot_benes.desc,npi,hcpcs_cd,place_of_service`, 0.4s at offset
3,000; `order=id` took 2.4s) and reports failed batches. `fetchPLACESData` (the Health tab, CDC's Socrata API) had the same shape: one
`locationid='…' OR …` clause for every ZIP (1,381 for TX) made a URL the
browser refused; it now sends `locationid in(…)` 100 ZIPs at a time, four in
flight, and reports failed groups. Do not page the
provider tables with `order=npi`: the planner can walk the npi index and
filter, which is slow for a rare city.

## PostgREST returns at most 1,000 rows

Every response is capped at 1,000 rows no matter what `limit` says. Any query
that could exceed that must page:

- **Keyset** (`key=gt.<last>&order=key`) only on a **unique** key. Keyset on a
  non-unique key silently drops rows that share the boundary value.
- **Offset** (`offset=`) where no unique key exists (e.g. tables keyed by
  `provider_id`).
- Report truncation. `providerBoxQuery` sets `.truncated`, `market-score`
  carries `truncated`, and the market model lowers confidence and adds a
  caveat. A count that hit a cap is a floor, never a total.

`count=exact` on `clinics` or `provider_individuals` times out at this size
(error `57014`). Use `count=planned` for estimates, or page on `npi` and count
client-side (see `scripts/build-market-benchmarks.mjs`).
`primary_taxonomy` has **no index**, so an `ilike` over a whole table times out
too.

## Access model: patients, providers, staff

- **Roles are decided server-side.** Supabase `user_metadata` is writable by
  the account holder, so it is never a trust boundary. `lib/auth.js`:
  `getUser()` validates the JWT; `isProvider()` checks that a
  `provider_profiles` row exists for the user (service role);
  `isStaff()` checks the email against `STAFF_EMAILS`, and staff count as
  providers. `isAdmin()` (2026-10-25, the user's choice: the operator's own
  account with its own email and password) checks `ADMIN_EMAILS`, a separate
  Netlify list; an admin is also staff. `auth-login` / `auth-refresh` return
  `admin`, the session stores it, and `assets/admin-switch.js` (on `app.html`,
  `portal.html`, `index.html`, `admin-review.html`) shows a "View as" menu
  for admin sessions only (since 2026-12-17 it grows out of its button: `transform-origin` from layout offsets, which ignore the menu's own scale; reduced motion opens it instantly). The menu only moves between pages; each page's
  server checks still decide access, so editing the stored session gains a
  menu and nothing else. The patient app treats an admin session as a guest
  (`loadSession`), since the admin has no patient profile. `admin-review`
  accepts the admin's session (checked with Supabase) or the shared
  `ADMIN_PASSWORD`. In the portal an admin with no listing gets a read-only
  demo (`DEMO_PROFILE` in `portal.js`: "Demo Family Practice", 38017,
  Family Medicine, no NPI, nothing stored) under a banner; `api()` refuses
  every non-GET call and the self-check before a request leaves the browser,
  and the server would refuse them anyway. Since 2026-12-15 (UX plan 3.4) the
  demo banner has a ZIP and specialty picker (`demoPicker`): the ZIP's city and
  state come from its first `clinics` row through the publishable key (no
  listing or a failed read is said, never guessed), the choice is kept in
  localStorage `pp.portal.demo` and the page reloads; `demoProfile()` copies
  `DEMO_PROFILE` (never an NPI) with that ZIP and specialty, and
  `mySpecialty()` returns the picked specialty in demo mode. Reset clears it. Create the account in Supabase (Authentication, Add
  user); it is never a sign-up path.
  **Viewer accounts** (2026-11-10, the user's choices: marketing and a
  partner, one login per person, everything but the review queue, Ask AI
  allowed): `isViewer()` checks `VIEWER_EMAILS`; a viewer is staff (so
  `isProvider` lets it into the dashboard and `market-assistant`) but never
  admin. `auth-login` / `auth-refresh` return `viewer` (false for an admin),
  the session stores it, and `patient.js` (guest), `portal.js` (the
  `DEMO_PROFILE` demo, banner says "a viewer") and `admin-switch.js` ("Viewer:
  view as", no Review queue) treat it like the admin. It writes nothing: the
  listing endpoints need its own `provider_profiles` row (`provider-npis`
  answers 404) or a `role` it does not have. Create each in Supabase like the
  admin; removing an email ends access at the next token refresh.
- **The dashboard is provider-only.** `market-assistant` requires
  `isProvider`. `index.html`'s `requireSession()` also sends patients back to
  `/` unless the session is staff; that redirect is the UX half, the function
  checks are the enforcement half.
- `auth-login` / `auth-refresh` return `role` and `staff`, and `auth.html`
  routes by what the **server** returns: patients to `/`, providers to
  `/portal`, staff to `/dashboard`.
- The dashboard still ships the publishable Supabase key and reads public
  tables (`clinics`, `demographics_raw`, ...) directly. Those tables are public
  data. Do not describe the redirect as protecting them.

## v2 function modules (`v2/netlify/functions/`)

All use raw `fetch` against Supabase REST/auth endpoints (no SDK).

- **auth-register-provider.js**: provider self-registration. Luhn-checks the NPI
  (80840 prefix constant 24), looks it up in NPPES, rejects **deactivated** NPIs
  (`basic.status === 'D'`; these stay in the registry forever, so existence is
  not validity), requires the submitted name to match the registry (NPI-1:
  provider name; NPI-2: authorized official), runs OIG screening (below), and
  rejects already-claimed NPIs (409). Creates the auth user, a
  `provider_profiles` row seeded from NPPES via the service role, and
  `provider_insurance` rows (max 50).
  The NPI checks (Luhn, NPPES record, OIG NPI and name screening, "already
  claimed" across `provider_profiles` and `provider_npis`) live in
  **lib/npi-verify.js**, shared with `provider-npis.js`; a failed claimed
  check returns 503, never lets an NPI be claimed twice.
- **provider-npis.js** (2026-10-25, migration 044): one account, many NPIs
  (the user's choices: auto when the registry's name matches, else review;
  each NPI its own listing; organizations and clinicians). GET lists the
  account's NPI and its added ones (with insurance); POST `{npi}` runs the
  registration checks and inserts a `provider_npis` row seeded from NPPES,
  `clear` when the registry's person (NPI-1 clinician, NPI-2 authorized
  official) matches the account's verified first and last name, else
  `pending` with a reason (also on an OIG name and state match; an OIG NPI
  match or a deactivated NPI is refused); PUT edits an added listing's
  `LISTING_FIELDS` (profile.js's fields) and replaces its insurance; DELETE
  removes it. Every write is service role after an ownership check here;
  the table has no write policy. At most 50 added NPIs. Pending ones appear
  in `admin-review` with the account that asked (kind `added`); approving
  publishes them, and rejecting **deletes** the row (2026-10-25, the user's
  choice) rather than leaving it `blocked`, because a blocked row would keep
  the NPI claimed and the real practice could never register it; the reason
  and account go to `audit_log` (`provider_npi_rejected_removed`), and adding
  it again reruns every check. Blocking an account's own NPI is unchanged. `providers-public` publishes cleared added NPIs
  (`ADDED_COLUMNS`, never `id` or `account_id`); `appointment-request`
  books them through their account and stores the booked `npi`; the portal
  has a My NPIs page and a listing switcher in My listing.
- **auth-register-patient.js**: stores PHI (DOB, conditions, concern) in
  `patient_profiles`. **Closed by default**: it runs only when `PATIENT_SIGNUP_ENABLED` is exactly
  `true`, otherwise 503, except for emails listed in `PATIENT_SIGNUP_EMAILS`
  (2026-10-28: internal sign-off for the operator to test with their own
  information; not a BAA, so keep the list to testers) (this was an opt-out until 2026-09-30, which left it
  open when unset; keep it opt-in, like `DOCUMENT_UPLOAD_ENABLED`). Do not
  enable in production until a Supabase BAA is in place (and Netlify's and
  Anthropic's: `docs/hipaa-readiness.md`, 2026-11-04, maps every PHI path and
  what each vendor requires). Passwords are at
  least 12 characters on both flows.
- **auth-login.js**: password grant proxied through the server. Generic 401 so
  email existence isn't leaked. Returns tokens, `role` and `staff`.
- **auth-refresh.js**: Supabase **rotates the refresh token on every exchange**
  and invalidates the old one, so the client must store what comes back.
- **auth-logout.js**: revokes server-side. Clearing browser storage alone left
  the JWT valid until expiry.
- **admin-review.js**: OIG review queue. Gated by `ADMIN_PASSWORD` with a
  length-independent `safeEqual`. A shared secret, not an account; keep it off
  public nav. Since 2026-12-15 (UX plan 3.2) GET returns rows oldest first
  (`created_at`, sent as `waiting_since`) with `reason_codes`
  (`review-codes.js`) and `reason_labels`; POST `{npis: [...], action:
  'clear'}` approves up to 50 (`BULK_MAX`): bulk is approval only, each NPI is
  re-read as still pending first (a failed re-read changes nothing, 503), and a
  row with an OIG name match is refused (`bulkOk`) whatever the page sent, so
  those are always decided one at a time with their LEIE evidence open. Each
  approval goes through the same `decide()` as a single one (same audit row).
- **track.js** (2026-12-15, UX plan 3.1, migration 063): public. `POST
  {events: [{page, kind, name, n}]}` (text/plain from `sendBeacon`, base64
  bodies read) adds counts to `product_events` through the
  `product_events_add` RPC under the service role, one row per UTC day, page,
  kind and name. Every name must pass `Track.allowed` or the whole send is 400
  (so a page bug shows in the network panel); at most 30 names, each count
  capped at 50; one caller at most 600 counted events an hour per warm
  instance (the address is used in memory only, never written or logged); a
  failed write is 503. **Nothing about the caller is stored**: same rule as
  `demand_log`.
- **job-status.js** (2026-12-15, UX plan 3.3, the user's choices: admin and
  `STAFF_EMAILS`, not viewers; job dates from committed files, no GitHub
  token): staff only (`isAdmin`, or `isStaff` and not `isViewer`). `jobs`:
  each `data-dates.json` source (bundled at deploy, so it is the copy the
  jobs last committed) with `JOBS`' most days between changes and a state
  (`ok`, `late`, `unknown`; a by-hand source such as drive time is never
  late; yearly releases get 400 days even where the job runs monthly), plus
  `zip_market_scores`' newest `run_date` (a failed read is `failed`, never
  ok). `events`: 30 days of `product_events` as totals, page views per day and
  the UX plan's weekly measures where counts can answer them (`summarise`); a
  failed read is `failed`, never zero. Keep `JOBS` in step with
  `data-dates.js` `SOURCES` (tested).
- **profile.js**: GET/PUT own profile under the **caller's JWT**, so RLS is the
  enforcement layer. PUT whitelists fields (`PROVIDER_FIELDS` /
  `PATIENT_FIELDS`) and verifies the PATCH touched a row. It **does not** create
  a missing provider row (that would let any account become a provider).
- **providers-public.js**: public, unauthenticated lookup of claimed listings by
  NPI (`?npis=`) or all (`?all=1`, capped). **`PUBLIC_COLUMNS` is the security
  boundary**: it runs under the service role, so every field it returns is
  published. Never add `id`, email or anything patient-related. `provider_id`
  is stripped from `locations[]`. Only `review_status=eq.clear` listings are
  returned; it falls back without the filter only on a 400 (column missing),
  never on other errors. `address_line` is published deliberately (it is
  already public in NPPES). Fails soft with `{providers:{}, degraded:true}`.
- **provider-locations.js**: CRUD on a provider's own practice sites under the
  caller's JWT. Only an account that owns a `provider_profiles` row may use it
  (`hasProviderProfile` in `lib/auth.js`, 2026-11-25; it read
  `user_metadata.role` until then; staff and viewers do not count). Geocodes on save via `lib/geocode.js`. **`verified` is not
  writable.** Making a location primary demotes the previous primary first.
  Returns `{locations: [], unavailable: true}` if the table is missing.
- **appointment-request.js**: the request-to-book flow (migration 018).
  Patients create by **NPI**; the function resolves the claimed provider.
  Reads/writes run under the caller's JWT. Status transitions are whitelisted
  **in code** per role (patient: cancel; provider: confirm, decline,
  complete), because RLS decides *who* may touch a row, not *which* value they
  may set. A provider may set `requested_time` when confirming. GET names the
  other party but **never returns `provider_id`**. IDs are UUID-validated.
- **appointment-briefing.js**: physician-facing pre-visit briefing, only for
  **confirmed or completed** appointments. Organizes facts the patient supplied
  or approved; never diagnoses, interprets values or suggests treatment.
  Authorization is a re-select of the appointment under the caller's JWT.
  After that it runs under the service role, and **`BRIEFING_FIELDS` is the
  security boundary**. Document facts only when `DOCUMENT_UPLOAD_ENABLED`, the
  table exists, and `status = 'accepted'`. Structured Outputs, 12s abort,
  deterministic fallback, disclaimer enforced twice (prompt and write-back).
- **audit-run.js**: Directory Accuracy audit over explicit `npis[]` (max 25).
  `x-audit-key` against `AUDIT_ADMIN_KEY`; an **unset** key returns 503. NPPES
  at concurrency 6, batched `in.()` reads, geocoding skipped when the address
  already matches NPPES. The audit row is written `pending` first and only
  marked `complete` when every NPI has a finding; leftovers come back in
  `remaining`.
- **audit-narrate.js**: rationale per finding, separate from `audit-run` for
  budget reasons. One call per audit. The model sees the `signals` array and
  nothing else. Deterministic fallback on parse failure; the response says
  which path ran.
- **report-generate.js**: only `{type:'directory_audit', audit_id}` now, which
  renders a stored audit as one self-contained HTML document (no external
  assets; it gets printed and forwarded), behind `x-audit-key`. Anything else
  returns 410: the dashboard's market reports moved to the assistant
  (2026-09-29), and the Reports tab is a builder that sends it a brief.
- **market-score.js**: public. The ZIP opportunity verdict plus, since
  2026-09-29, the per-specialty **`model`** (see "Market opportunity model").
  ZIP-level score is `57% under-supply + 43% payer mix` (the 30% shortage term was retired 2026-11-19 and is returned as `components.hpsa_reference`), with
  `WEIGHTS` in the file. Supply counts `clinics` (NPI-2) **and**
  `provider_individuals` (NPI-1), merged; before 2026-08-19 it counted clinics
  alone and undercounted 2-10x (ZIP 38017: 544 individuals vs 217 clinics).
  `clinic_secondary_locations` is excluded from counts (extra sites of an NPI
  already counted). The whole-area density is compared with **its
  state's** listings per 1,000 residents (`market_benchmarks`, kind
  `state_density`, built by the benchmark job), never a national constant: the
  old hard-coded 5.8 came from organizations only while the local count
  included individuals, so almost every market read as well supplied.
  Numerator and denominator must stay like for like (every `clinics` +
  `provider_individuals` row over Census population). No benchmark means the
  supply term is dropped and the score re-weights over payer and shortage;
  `metrics.benchmark_per_1k` is `null`, with `benchmark_scope: 'state'`. `hpsa_designations` stores **full** state names while
  `clinics` stores codes; the mapping is in the file. The `medicare` field is
  ZIP-level via `zip_county_crosswalk` (`level: 'zip'`), falling back to the
  state aggregate (`level: 'state'`). Accepts `?specialty=` (model headline) and
  `?npi=` (the viewer's own listing is not a competitor), and `?add=1..5`
  ("what if I open here": re-scores the same catchment with N extra listings of
  that specialty at the ZIP centre and returns `model.scenario` with before,
  after and assumptions; supply only, need, payers and shortage are held fixed). Returns
  `available:false` with a reason rather than a synthesized score.
  **Population (2026-12-15):** `pickDemRow` reads up to 5 `demographics_raw`
  rows for the ZIP and uses one with a population (several: the one in the
  ACS row's state, else the largest; 07869 had an empty NC row beside NJ).
  With none, `census_acs_zcta` stands in (`pop_total`, insured share from
  `ins_universe` / `ins_uninsured`, `metrics.population_basis: 'acs'`); its
  age mix comes from the ACS five-year bands (`acsAgeShares`) ranked against
  the same state's ACS ZIPs, never from the stand-in row, and a missing
  insured count stays unknown (it read as 0 insured before). Most of the 987
  such ZIPs are in Kentucky, whose ZIPs also hold only about 10 PLACES
  measures, so without the ACS age mix their need was empty. No population in
  either table still refuses. The ACS row is read strictly (one retry): a
  failed read with no populated older row answers "Scoring is unavailable
  right now" with `detail: 'acs_read_<status>'`, never "no population" (the
  first scoring run after the fallback refused 904 ZIPs that the live check
  then scored). An ACS row with no state (its state is copied from
  `demographics_raw`, so a ZCTA missing there has none, e.g. 80310) takes
  the state of the ZIP's main county in `zip_county_crosswalk` (`stateFromFips`,
  `FIPS_STATE`); a failed read is unavailable.
- **demand-stats.js**: public aggregate read of `demand_log` with suppression
  (see demand logging).
- **market-assistant.js**: provider-only (staff included). The dashboard's
  Ask AI. See "The market assistant" below. (It replaced `ai-query.js` on
  2026-09-29; that endpoint accepted a client-written system prompt and only
  saw clinics loaded in the browser.)
- **patient-match.js**: AI care navigator, signed-in patients only. Maps
  conditions and chat keywords to NPPES taxonomy terms
  (`CONDITION_TAXONOMY` / `KEYWORD_TAXONOMY`; chat intent overrides profile
  conditions) or takes an explicit `specialty`. Searches NPPES by ZIP, ranks by
  closeness, promotes claimed listings that accept the patient's payer **and
  practise the searched specialty**, keeps the top 3, geocodes, then Claude
  (15s abort) presents them. `mode:'log'` records a directory search in
  `demand_log` without running the AI. Returns
  `{ reply, providers, zip, taxonomies, map_taxonomies }`.
- **cms-provider.js**, **nppes-lookup.js**: read-only lookups for the detail
  sheet (`patient.js` calls both) and dashboard popups. `cms-provider` is
  backed by `cms_provider_cache` (90-day TTL). **Only a 2xx response with a
  `results` array is an answer**; CMS 4xx/5xx responses are never cached as
  "not found". The CMS API returns **lowercase snake_case** keys
  (`provider_first_name`), not the Data Dictionary's display names; this broke
  every field silently until 2026-08-13. Verify field names against a live
  query. Medicare publishes these details for **individual clinicians only**:
  the patient sheet decides person vs organization from the NPPES
  `enumeration_type` (NPI-1 vs NPI-2), **not** from which table the row came
  from. When `cms-provider` answers `unavailable` or the page's 28s wait runs
  out (2026-12-15, the user's ask), the sheet reads `clinician_status` (CMS's
  monthly Doctors and Clinicians file, public read) through the publishable key
  and shows Medicare specialty, "Enrolled in Medicare", telehealth and the
  file's release date, saying it is the monthly file, with "Try the live lookup
  again"; no graduation year (provider side only). No row or a failed read
  keeps the plain "didn't answer in time" message, never "not in Medicare".
- **npi-activity.js** (2026-10-25): public. `?npis=` (at most 50) returns,
  per NPI, the last year it billed traditional Medicare, that year's
  services and PECOS enrollment, read from `npi_activity` under the service
  role; **`ACTIVITY_COLUMNS` is the security boundary**. An NPI with no row
  is left out (unknown, never "inactive"); a failed read is
  `{activity:{}, degraded:true}`. The patient detail sheet asks for
  clinicians only (organizations never render services) and says "Billed
  Medicare in 2024" for the last three years, else "Last billed Medicare in
  2019 ... call to check".
- **listing-self-check.js** (2026-10-25): provider-only. Runs `audit-run`'s
  own `loadContext` / `auditOne` (exported for this) on the caller's NPI and
  listed address, read from `provider_profiles` by their user id under the
  service role, never from the request, and writes nothing. Returns the
  verdict, confidence, signals in words (no weights) and `fixes` (what the
  provider can do about each negative signal, `FIXES`). 20s in netlify.toml,
  15s of work. The portal Overview's "Listing accuracy check" runs it on
  request.
- **callback-request.js** (2026-12-14, UX plan 0.1, migration 060): guests
  cannot book (patient sign-up is closed until the BAAs), so on a claimed
  listing the patient app offers "Ask them to call you" to anyone not signed
  in (`bookLabel` / `bookHash` / `callbackSheet` in `patient.js`; signed-in
  patients keep the full request). Public `POST {npi, name, phone,
  best_time}` stores only those (no reason, no health details, no free text,
  so no PHI) in `callback_requests` for the account that owns the **cleared**
  listing, resolved here from `provider_profiles` then `provider_npis`, never
  from the request; `website` is a honeypot; the same listing from one caller
  once per 10 minutes, 5 an hour per warm instance; a failed insert is 503.
  `GET` and `PATCH {id, status: called|closed}` need a provider account
  (`accountRole`), see and touch only that account's rows, and a read deletes
  that account's requests older than 90 days (`RETAIN_DAYS`). The portal's
  Appointments page shows them first (`callbacksCard` in `portal.js`; new ones
  count in the sidebar badge and the Overview's New requests; a failed load
  says so). No email or SMS notice yet (no mail vendor). The same pass
  (2026-12-14, UX plan 0.3 to 0.6 and 0.9) added to `portal.js`:
  `reviewBanner` (why a listing is pending or blocked, in words; the own
  listing is held only for an OIG name and state match), `patientViewCard`
  (the patient card's badges and main action from the profile, plus the top 3
  missing `strength()` items), and a self-check that keeps its last result
  per NPI (`pp.portal.selfcheck.result`) and runs itself once per visit when
  none exists or it is over 30 days old (`CHECK_MAX_AGE_DAYS`; never in the
  demo); `listing-self-check.js` marks NPPES-only fixes (`NPPES_FIXES`:
  address disagreement, deactivated NPI) with `link: NPPES_LINK`. In
  `dashboard-v3.js`, the load-progress banner at the top of the file (it
  mirrors `#dbStatus` over the map while the text ends in "...", with seconds
  elapsed and a hint after 10s; placed first so an earlier script error cannot
  stop it), and `GLOSSARY` / `glossaryBox()` under the Insights verdict
  (area types reuse `MarketModel.ARCHETYPES[*].strategy`, also the `title` of
  each `.ins-achip`); keep the entries in step with the model. In
  `patient.js`, a "Free or low-cost care" door tile (`pickLowCost`: primary
  care with the Low-cost filter on); every other tile pick turns that filter
  off.
  **Portal Phase 1** (2026-12-14, UX plan 1.1, 1.2, 1.6 to 1.9): the
  Market nav item is now `#/market` in the portal (`VIEWS.market`: one card
  from `market-score?zip&specialty&npi`, 24s client wait over its 20s
  ceiling, cached unless it failed; a listed specialty the model does not
  score shows the headline specialty and says so; `market-model.js` is loaded
  for `evidenceText`; `/dashboard` is the second step). `specDemand` /
  `specDemandLine` read the provider's specialty out of the ZIP's
  `demand-stats` answer: a count, "hidden" for a suppressed group, or none.
  **ZIP only**: summing nearby ZIPs would let two overlapping areas be
  subtracted to expose a group under 5, so do not add an area mode to
  `demand-stats` without re-deriving the rule. `nextStepsCard` has five steps
  (email, always done since sign-in needs it; listing; insurance; accuracy
  check; seen Market, localStorage `pp.portal.seenMarket`) and returns null
  once all are done. `keyFields` / `keyMeter` (accepting, insurance,
  telehealth). `listingStrength(p, ins, locs)` scores any listing (`locs`
  null for an added NPI: no pin item); My NPIs opens with an all-listings
  table (last check is own NPI only: `listing-self-check` reads the
  account's own listing). Competition: `vsCard` (counts at 5, 10, 25 miles
  from `loadCompetition(25)`, "at least" when failed or capped; Medicare
  share from `loadFootprint` / `footprintShare`, shared with the Overview
  footprint card) and `downloadCompetition` (CSV of public fields; `csvCell`
  guards formula cells).
  **Dashboard Phase 1** (2026-12-14, UX plan 1.3 to 1.5, `dashboard-v3.js`):
  Insights adds `whereCard` (reads `zip_market_scores` for the headline
  specialty in a box around the scored ZIP's centre, 10/25/50 miles, top 15
  by score; "Score it" calls `market-score?add=1`; a failed read waits for
  Try again, `whereState` is keyed so a repaint never refetches) and
  `compareCard` (a second ZIP through `market-score`, 24s wait, side by side).
  Reports: `docCard` has Save / Remove; saved reports live in localStorage
  `pp.dash.savedReports` (at most 30, title, kind, body, area, date; a full
  store says so), listed under "Saved reports" in the Reports tab.
- **listing-report.js** (2026-10-25): public. `POST {npi, issue}` with
  `issue` from `ISSUES` (closed, moved, wrong_phone, wrong_specialty,
  not_accepting, other) inserts one `listing_reports` row (migration 041)
  under the service role: the NPI, the issue, the source, the time, and
  **nothing else** (no free text, no user, no IP). The caller's address is
  used only in memory to throttle (same NPI once per 10 minutes, 20 an hour
  per warm instance); never written or logged. A failed insert is 503, never
  ok. The patient detail sheet's "Report a wrong listing" posts here.
- **payers.js**: public list of insurance plans for a state (`?state=` or
  `?zip=`).
- **provider-count.js**: count helper using `count=planned`.
- **zip-enrich-request.js**: public; queues a ZIP for the background NPPES
  backfill. Does not call NPPES itself.
- **lib/auth.js**: `getUser`, `isProvider`, `isStaff`, `hasProviderProfile`,
  `accountRole` (see access model). `accountRole` (2026-11-25) is the
  account's role from the database: 'provider' if it owns a
  `provider_profiles` row, else 'patient' if it owns a `patient_profiles`
  row, else '', and null when a lookup failed (callers answer 503).
  `appointment-request`, `appointment-briefing` (its audit row),
  `patient-match` and every `doc-*` endpoint use it; until then they read
  `user_metadata.role`, which the account holder can edit, so anyone could
  label themselves a patient and spend the navigator's AI calls.
  `auth-login` / `auth-refresh` still return the metadata role as a routing
  hint only, and `profile.js` uses it only to pick which of its own rows to
  read under RLS; `test-account-role.mjs` fails if any other function reads
  it.
- **lib/geocode.js**: the one geocoding chain. Google Geocoding
  (`GOOGLE_GEOCODING_KEY`) first, Nominatim as the free fallback. Photon was
  dropped so worst-case latency stayed within budget. Its logs name only the
  tier that answered, never the address (patient searches can hold a home
  address; the address was printed until 2026-10-25). Keep it that way.
- **lib/accuracy-signals.js**, **lib/query-plan.js**, **lib/audit-report.js**,
  **lib/zip-enrichment.js**, **lib/answer-check.js**: pure logic, see their sections.

## The taxonomy vocabularies (the single biggest source of bugs here)

**`clinics.primary_taxonomy` contains two vocabularies** depending on the
import batch, and NPPES uses a third. They describe the same specialty
differently and are **not interchangeable**:

| Source | Example |
|---|---|
| NPPES registry search | `Internal Medicine`, `Family Medicine` |
| `clinics` long form | `Internal Medicine Physician`, `General Practice Dentistry`, `Primary Care Clinic/Center` |
| `clinics` category form | `Internal Medicine`, `Dentistry`, `Vision & Eye Care`, `Psychiatry & Mental Health`, `Facility / Clinic` |

Two production bugs came from this:

1. Searching `Family Medicine` matched **zero** long-form rows, so the map fell
   back to showing all 289 clinics in the ZIP.
2. Expanding to long-form-only terms then matched **zero** category-form rows;
   in ZIP 38017 every clinic was hidden, the map read "0 Providers" while pins
   were visible, and all KPIs went blank.

**The rule that fixes both:** always include the **bare** term alongside its
expansions. Matching is prefix-at-a-word-boundary, so the short form matches
both `Family Medicine` and `Family Medicine Physician`. `mapTaxonomies()` in
`patient-match.js` does this unconditionally; do not optimize the bare term
out.

The tables that bridge the vocabularies:

- `MAP_TAXONOMY` in `patient-match.js`, exposed as `map_taxonomies`. **A map
  link must use `map_taxonomies`, not `taxonomies`.**
- `SPECIALTIES` in `assets/specialties.js`: 44 entries of
  `[label, mapTerms, nppesTerm]` (33 until 2026-10-09; see NUCC codes phase
  3). Patient-facing search finds a label's listings by **code**
  (`TaxonomyMap.codesFor`); `mapTerms` still serve claimed listings'
  self-reported specialty, `#tax=` deep links, the navigator and My
  market's guess at a provider's own specialty (`specFor`, from
  `taxonomy_desc`). The market side matches by code too since 2026-10-11.
  `mapTerms` match `clinics.primary_taxonomy`;
  `nppesTerm` goes to the NPPES API. Every `nppesTerm` was verified live
  (NPPES says `Dietitian`, not `Registered Dietitian`). Frozen, hand-verified
  data. Note that "Orthopedics & sports injury" includes the bare term
  `Surgery`, which also matches general surgeons (about 193k listings
  nationally); tightening it changes patient search too.
- The six keyword groups (`taxonomy-groups.js`: primary, specialty,
  surgical, dental, behavioral, facility) are **gone** (2026-10-11), with
  `health-demand.js` and market-score's per-group `groups` breakdown and its
  hard-coded clinics-only national rates. Clinician vs facility is now the
  code's NUCC **Section** (Individual vs Non-Individual); specialty is the
  reviewed code table. Do not reintroduce keyword groups.

**Matching rule.** Normalize both sides (lowercase, `&`→`and`, punctuation to
spaces, trim), then require `(' ' + stored).includes(' ' + term)`. The leading
space is load-bearing: without it `Urology Physician` matches
"Ne*urology Physician*". Never simplify it to a plain `includes`.

**Box queries split instead of failing** (`providerBoxQuery` in `directory.js`, 2026-10-24): the patient search, portal Competition and the detail sheet's same-address list ask each provider table for a lat/lng box; a table whose box times out is asked again as four quarter boxes, then sixteen, then 64, at most six split requests in flight (unthrottled, ~100 at once queued past the timeout), and no new split after 7s (`SPLIT_BUDGET_MS`; fully split, Manhattan primary care took 28s for the nearest 25 of 31,823+), keeping `.failed` on whatever still fails. The live audit had dense areas (10001 urgent care and primary care, 76117 dentists) time out on one table at the anon role's 3s limit.

Copies of that rule: `assets/directory.js` (shared by `patient.js` and
`portal.js`), `index.html` and `dashboard-v3.js`, `demand-stats.js`,
`market-score.js`, `scripts/build-market-benchmarks.mjs`, and
`patient-match.js`'s `practisesAny` (which also checks reverse containment).
Copy it verbatim; do not re-derive it.

Normalizing `clinics.primary_taxonomy` in the database would remove this bug
class. **Partially done 2026-08-10** in the external bulk-load pipeline: of 923
distinct values, 855 were already exact NUCC names, 10 were mechanically
mapped (a " Physician" suffix, 8,584 rows), verified by row-count shift. **58
category-form values (54,987 rows) were left alone on purpose**; nothing in
NUCC fits a bucket like `Facility / Clinic`, and guessing was rejected. The
three-way rule still has to exist.

**Live inventory, 2026-10-06** (`supabase/reference/taxonomy-inventory.csv`,
NUCC 26.1): 909 distinct names over 10,175,703 rows (1.90M `clinics`, 7.15M
`provider_individuals`, 1.13M secondary). 893 match an official NUCC name
(871 exactly by display name); only **16 names on 133 rows** match nothing
(`Facility / Clinic`, `Therapy & Rehabilitation`, a raw code `246ZS0400X`, a
typo `Biostatiscian`, ...), so the category form is now nearly gone. 347
clinician names (2.42M rows) fall under no patient specialty, led by
`Behavior Technician` (562,631 rows), which the old keyword groups also filed
under Specialty Medicine rather than Behavioral Health. Three `mapTerms`
match nothing stored: `Podiatry`, `Speech & Hearing`, `Alternative Medicine`.
Being acted on: see NUCC codes below.

### NUCC codes (replacing keyword groups; phase 1 shipped 2026-10-08)

The spec: classify every listing by its own NUCC code and the official
hierarchy (Grouping, then Classification, then Specialization), with **no
keyword matching and no default bucket**. Three phases, each gated:

1. **Data (done 2026-10-09).** Migration 029 adds `taxonomy_map` and
   `taxonomy_code` / `taxonomy_code_source` on `clinics`,
   `provider_individuals`, `clinic_secondary_locations`. The
   `taxonomy-backfill.yml` job (`scripts/taxonomy-backfill.sh`; both removed
   2026-11-25 once done, in git history) took each
   NPI's code from the NPPES monthly file: the slot flagged primary, else the
   first listed (`nppes_first`, counted), else, for an NPI NPPES lacks or a
   code missing from the NUCC release, an **exact** display-name match
   (`display_name`). A name NUCC gives two codes (Pharmacist, Psychologist,
   Podiatrist, Clinical Neuropsychologist, Military Hospital: 873 rows in the
   first dry run) resolves only through the reviewed list
   `supabase/reference/taxonomy-name-overrides.csv` to its general code
   (`display_name_reviewed`; the user's choice, 2026-10-09); the parser refuses
   rows whose name is not ambiguous or whose code does not carry the name. Everything else goes to `supabase/reference/taxonomy-exceptions.csv`
   with a reason. Secondary rows take their parent NPI's code. Decisions live
   in one tested place (`scripts/lib/taxonomy-map.mjs`, `taxonomy-assign.mjs`);
   dry run and apply share them. Apply refuses unless the `disk_free_gb` input
   covers ~1.1x the three tables' size plus 1.5 GB staging and 2 GB of WAL
   (an UPDATE writes a new row version; the first dry run, 2026-10-08, measured
   the tables at 3.1 GB, so about 6.9 GB, against 2.9 GB free on a 12 GB disk). Updates run per 4-digit NPI prefix, each its own
   transaction, VACUUM every 250, skipping rows already right, so a rerun
   resumes. Then migration 030 (indexes, concurrently). The hourly enrichment
   writes `taxonomy_code` (`nppes_api`) once the column exists.
   **Applied 2026-10-09** (NPPES September 2026 file, 3h01m on an 18 GB disk):
   10,175,696 of 10,175,703 rows coded; 9,443,429 NPPES NPIs carried a
   taxonomy and every one was flagged primary (`nppes_first` 0); 18,622 rows
   by exact display name, 873 by the reviewed name list; **7 exceptions**
   (reversed legacy labels such as `Counselor, Professional`, and the retired
   code `246ZS0400X`) in `supabase/reference/taxonomy-exceptions.csv`. The
   stored name agreed with the NPPES code on 98.5 to 99.6% of rows; the rest
   changed taxonomy between the March load and September, and the code is the
   newer fact.
2. **Map (done 2026-10-09).** The dashboard selects `taxonomy_code` with
   every row and classifies it through `TaxonomyMap.get`: map groups are the
   NUCC `Grouping` strings verbatim (29 names; `Other Service Providers`
   exists in both sections, so groups are keyed `I|name` / `O|name`, 30
   pairs). Individual groupings take a vivid palette and organizational ones
   a muted palette (square dots in the key), assigned by position in
   `TaxonomyMap.groupings`, so a new NUCC release needs no code change. The
   map key (`dashboard-v3.js`, fed by `window.onGroupingCounts` after each
   `renderMap`) lists groupings present with a checkbox and a count of what
   passes every other filter, largest first, the top 5 per section with "Show N more" for the rest (an unchecked grouping always shows; the symbol legend folds under "What the symbols mean"; 2026-11-24, the user's ask for a shorter key); unchecking calls `setGroupingVisible`. Popups
   and single-pin tooltips show Grouping › Classification › Specialization
   plus the code. `show_on_map=false` codes are left off silently. A missing
   or unknown code is **hidden and reported**: `console.error` once per code
   (or per NPI when the code is missing) and "N listings hidden: unknown
   taxonomy code" in the key. Never reassigned. Rows with no `_src`
   (navigator injections) are never hidden by grouping. The **Exact
   taxonomies** dropdown and the specialty filter still match stored
   **names** until phase 3; their dots borrow the grouping colour.
   (The six groups were retired from market-score and Insights on
   2026-10-11.)
3. **Patient specialties (after review).** The 33 specialties re-keyed on
   codes; every visible Individual code (698 in v26.1) must belong to at least
   one, explicitly, in `supabase/reference/taxonomy-overrides.csv`
   (`patient_specialties`, `;`-separated). Hospital-only NPs (Acute Care,
   Critical Care, Neonatal) go to a new **Hospital-based clinicians**
   specialty (the user's choice). The full table goes to the user as a
   spreadsheet for approval before search switches; benchmarks are rebuilt
   after. **Approved by the user 2026-10-09 as proposed** and written into
   `taxonomy-overrides.csv` (790 codes with specialties, plus Student
   hidden); `test-taxonomy-map.mjs` enforces the coverage rule and that every
   label is on `patient-specialties-list.json`. Search does not read it yet.
   The proposal was drafted 2026-10-09:
   `scripts/propose-patient-specialties.mjs` (rules keyed on NUCC
   Classification, then Specialization; exits non-zero if a visible
   Individual code gets no specialty) writes
   `supabase/reference/patient-specialties-proposal.csv` and
   `patient-specialties-list.json`. It proposes 45 specialties: the 33
   labels kept (benchmarks and My market are keyed by label), "Speech &
   hearing" renamed "Speech & language therapy", and 11 new (Hearing &
   audiology, Behavior therapy (ABA), Nursing (RN, LPN), Physician assistant,
   Care coordination & community health, Hospital-based clinicians, General
   surgery, Infectious disease, Genetics & genetic counseling, Hospice &
   palliative care, Other health services): 44 in all. 45 codes were
   flagged for a decision. The rules are a drafting aid: the overrides CSV is now the
   source of truth, edited per code; do not regenerate it from the script.
   **3a, patient-facing, shipped 2026-10-09** (the user's choice of order):
   patient search (`runProviderSearch` / `buildResults`), portal Competition
   and the dashboard specialty select query `taxonomy_code=in.(...)` and
   keep a row only if its code is in the set; a label that is not a
   specialty (a navigator suggestion, a description with no match) falls
   back to name terms. The dashboard keeps `specialtyCodeSet` beside the
   name-keyed `selectedTaxonomies`; `#tax=` deep links stay name-based.
   `resolveQuery` matches label words as **whole words** (a substring test
   sent "hearing" to ENT), lets a partial word match the start of a label
   word only when it is 4+ letters and not generic (`GENERIC_QUERY`:
   physician, hospital, doctor, ...), and matches the registry term only
   from its start ("Surgery" as a whole word took "knee surgery"). Hints
   for the new categories sit in `CONDITION_HINTS` (hearing, speech and ABA
   first, before ENT and mental health); hints read the raw lowercased text.
   Covered by `scripts/test-patient-query.mjs` (it lifts the code out of
   `patient.js`). All 44 `nppesTerm`s, the 11 new ones included, were
   **verified live 2026-10-11** by `nppes-terms-check.yml`
   (`scripts/verify-nppes-terms.mjs`, results in
   `supabase/reference/nppes-terms-check.md`): every term returns providers
   in five metros and 86 to 100% carry a matching taxonomy. NPPES matches
   the whole "Classification, Specialization" text, and combined boards
   leak: `Psychiatry` returned neurologists ("Psychiatry & Neurology,
   Neurology", 243 of 1,000) and `Neurology` psychiatrists.
   `practisesSearched` in `patient-match.js` drops a result whose every
   matching taxonomy matched only through such a board name (fixed
   2026-10-11, before the wider-area retry counts results). The check
   script reports raw NPPES output, not the filtered list. Rerun the job
   after editing any `nppesTerm`.
   **3b, market side, shipped 2026-10-11.** `MarketModel.score` takes
   `codesFor(label)` and buckets each catchment listing by `taxonomy_code`
   (one lookup per listing; a code in several specialties counts in each;
   no code counts in none); without it, it falls back to `taxMatches` on
   names (old callers and tests). `market-score` selects `taxonomy_code`,
   scores `SPECIALTIES.SCORED` (40 since 2026-10-11, 42 before), and a what-if listing carries a code
   that belongs to that specialty alone where one exists. The assistant's
   `find_providers` filters by code; insights, compare and scenario offer
   the scored labels, find_providers and update_map all 44. The
   benchmark builder tallies `taxonomy_code` per NPI slice and sums each
   specialty's codes (`scripts/test-market-benchmarks.mjs` runs it end to
   end against a fake database); state density still counts every row,
   coded or not. The parked demand trainer reads `taxonomy_code` too. The
   frozen 33-label list and its alias are gone. The new labels' `PROFILES`
   were **reviewed with the user 2026-10-11**: hearing (hearing disability,
   65+) and ABA (under 18; PLACES has no child or autism measure) kept;
   speech (stroke, cognition, under 18) and hospice (cancer, cognition, COPD,
   CHD, 65+) gained cognition; care coordination moved to social need
   (`ACCESS2`, `FOODINSECU`, `LACKTRPT`, diabetes); infectious disease and
   genetics stay with no measure; Nursing and Physician assistant left the
   scored list (nurses are employed; PA codes already count in primary
   care). Their old benchmark rows linger unused. Benchmarks rerun the same
   day (dry run, then write, 124 rows) so the three new measures have
   national anchors: `ACCESS2` p50 8.6 over 29,983 ZCTAs, `FOODINSECU` 13.5
   and `LACKTRPT` 7.5 over only 24,234 (CDC publishes social-need measures
   for fewer areas; where missing, that part drops and the rest
   renormalizes).
   "Speech & hearing" became "Speech & language therapy"
   and hearing kept the old hearing-loss profile. **Benchmarks rebuilt by
   code 2026-10-11** (dry run then write, 123 rows, ~16 min each): 9,049,543
   listings read, 7 without a code (the backfill's exceptions); e.g. primary
   care 1,234,150 (4.78/1k adults), ABA 665,583, orthopedics 107,315 (0.42,
   general surgeons now counted under General surgery, 101,262). The old
   "Speech & hearing" row lingers unused (the job upserts and never
   deletes).

**Retirement of the six groups, 2026-10-11** (the user's choice: replace
them with specialties). market-score no longer computes `groups` (per-group
need from `health-demand.js`, supply against constants counted from `clinics`
alone, which undercounted like the old 5.8) and no longer passes `groupOf` /
`groupNeedPct` / `groupAccess`; the model's group fallbacks themselves were
removed on 2026-11-25. `metrics.clinicians` counts listings whose code is in the Individual
section and `metrics.facilities` the Non-Individual ones (uncoded rows are
neither). The HPSA discipline is chosen per specialty (`SHORTAGE_DISCIPLINE`
in `market-model.js`: mental health and ABA to mental, dental to dental, the
rest primary). Insights' "Where you stand" uses the provider's specialty in
the model; "Biggest opening" ranks specialties that have listings here
(unserved ones get their own line); the "Opportunity by specialty group" card
and index.html's `buildVgroups` are gone. The pitch page shows the top 6
served specialties and a count of unserved ones. A PLACES-less ZIP (Puerto
Rico) returns `model: {available:false, reason}`. Covered by section 4 of
`scripts/test-scenario.mjs`. **The NUCC code work is complete**: no keyword
classifier remains.
**Care types ("doors", approved 2026-10-25 as proposed in
`Care-types-proposal.xlsx`).** The overrides CSV also carries `care_types`
(`;`-separated, from `CARE_TYPES` in `scripts/lib/taxonomy-map.mjs`, 13
doors: Doctors & clinics, Urgent care, Emergency rooms & hospitals,
Pharmacies, Labs & imaging, Mental health & addiction, Dental, Therapy &
rehab, Home & senior care, Medical equipment & supplies, Rides & transport,
Community & support services, Surgery & procedure centers), `safety_net`
(the low-cost flag with its patient-facing wording: FQHCs, community and
migrant health centers, rural health clinics, which need not offer sliding
fees and say so, health departments, charities), `eligibility` (veterans,
military, tribal, students) and `patient_note`. Every organization code has
a row (a door or none: insurers, school districts, prison clinics, research
sites, closed pharmacies stay out); clinicians follow their patient
specialty (pharmacists, nurses, home aides, hospital-based and emergency
clinicians are in no door; patients find the pharmacies and hospitals). An
unknown care type in the CSV fails the build. The same review moved 21
specialties: surgery centers and ambulances out of "Urgent care &
emergency", institutional, long-term care, insurer and nuclear pharmacies
out of Pharmacy, and 13 unfiled facility types in. The care-type columns
reach `taxonomy-map.js` only, not `taxonomy_map.csv` (the table's columns
are unchanged).

`show_on_map`, patient specialties and care types are data in the overrides CSV, never
code; the only hidden code is `390200000X` (Student, Health Care).
`taxonomy-map.js` and `supabase/reference/taxonomy_map.csv` are generated
from `nucc_taxonomy.csv` + `cms_taxonomy_crosswalk.csv` + the overrides; CI
runs `build-taxonomy-map.mjs --check`, so a hand edit or stale file fails.

## Insurance payers are state-specific

`insurance_payers` (migration 003) holds national carriers (`state is null`)
plus each state's plans, because Medicaid is rebranded per state (TennCare,
ARKids First, ...) and Blue Cross is a federation of state licensees. Medicare
Advantage brands per state are imported monthly from CMS (see scheduled
jobs), using the **marketing name** from the MA Contract Directory, not the
legal entity name patients don't recognize.

`payers.js` resolves ZIP to state from `clinics` and returns national + local
plans. **Every surface reads from this one endpoint.** `patient-match` compares
a patient's payer to a provider's list by exact string, so two vocabularies
would make every insurance match silently fail. It degrades to a national list
if the table is missing.

## Maps

Leaflet everywhere, tiles from **MapTiler** (`streets-v2` on the patient app
and portal, a light dataviz style on the dashboard). The MapTiler key is public
by design and domain-restricted in the MapTiler console. History: CARTO, then
Esri Canvas, then MapTiler (2026-09-16). A Google 3D view was tried and
reverted the same day (2026-09-17).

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
reach a door before any specialty (`DOOR_HINTS` in `patient.js`: "pharmacy"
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
are overlaid from `providers-public`; the accepting / insurance / telehealth / verified chips read only claimed listings, so they appear only when a search found some, each with its count, and a count from a failed or capped search reads "At least N" (2026-10-24). The results on screen get numbered pins matching their cards (teal = a place, indigo = a clinician, by the code's NUCC section via `kindOf`), the rest small dots, with a map key (2026-10-24); before, one circle marker per listed result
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

### Dashboard (`index.html` + `dashboard-v3.js`)

**One dashboard** (the My market / Explore switch and `pp.dash.mode` were
merged away 2026-10-20, the user's choice). A provider's dashboard opens on
their ZIP and specialty via `#zip=…&tax=…` (unless a deep link is already in
the hash), any ZIP, city or state can be searched from it, "Where you stand"
reads their specialty against whatever area is scored, and a top-bar **My
market** button (`#home-switch`, shown once the profile names a ZIP) goes
back home. An account with no provider profile (staff demos, or a failed
profile call) gets the search welcome and no personal parts; "Loading your
market" shows only while `homePending`. The Insights headline is the map's
specialty filter first, then the provider's own. A wrapper around
`processData` re-applies the specialty filter after every new search, so the
picker never names one specialty over a map showing all of them (neighbor
rings bypass `processData` and keep their selection). The assistant's
context says `mode: 'mine'` only while the scored ZIP is the provider's own.
Filters collapse off the map; a specialty select
drives `applyNavigatorTaxonomyFilter`. **Insights** is the first tab. Its
**Procedures and reimbursement** card (`procCard` in `dashboard-v3.js`,
2026-10-20; the portal's Market tab opens here) reads the Procedures tab's
per-area loads through `procLoad` (no extra request once that tab has
loaded; skipped above 100 ZIPs unless already loaded) and shows what the
headline specialty billed traditional Medicare: clinicians are the map's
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
teal **solid** 17px = claimed at its NPPES-verified address; teal **hollow**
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
`register-provider.html#npi=<npi>`; that page rewrites its `/join` links to
`/join?role=provider&npi=<npi>`, and `auth.html` opens the provider form with
the NPI filled in (2026-10-24). Registration still verifies it against NPPES.

The navigator may say a provider takes the patient's insurance only when the
provider confirmed it. **Never let the model imply unknown means accepted.**

### A claimed listing must practise what was searched

Claimed listings used to be injected into the navigator's candidates with no
specialty check, so the one registered Family Medicine practice was
recommended for everything. The model reasoned correctly over a list we had
corrupted. **When an AI answer looks wrong, check what was put in front of it
before touching the prompt.** `practisesAny` now gates the injection, and an
unknown specialty is never a match. Covered by
`scripts/test-claimed-relevance.mjs`.

## OIG exclusion screening

NPPES proves an NPI exists; it says nothing about exclusion from federal
programs. That's the OIG LEIE list, and **only ~10.5% of LEIE records carry a
usable NPI** (8,586 of 83,665). This is screening for a human, **not a
compliance guarantee**; never describe it as one.

- **NPI match → hard block** (403).
- **Name + state match → flag, not block.** `last + first + state` collides for
  1,120 real combinations. A hit sets `review_status = 'pending'`, which hides
  the listing from the map and the navigator. Organizations match on
  `business_name + state`.

LEIE stores names uppercase and writes the literal string `"NULL"` for unknown
names; never treat that as a surname.

**Fail closed.** A missing `leie_exclusions` table or review columns means
*unknown*, never *cleared*. A **flagged** provider when the review columns are
absent fails registration rather than inserting an unflagged row.

`admin-review.html` + `admin-review.js` are the queue. `ADMIN_PASSWORD` is a
**different secret from `AUDIT_ADMIN_KEY`**; neither should inherit the other's
blast radius. Every decision writes to `audit_log`.

## Supabase schema

Base tables were created in the dashboard; everything since is in
`supabase/migrations/`, applied **by hand in the SQL editor**. There is no
migration runner, so a file in that folder is not necessarily applied.
**Supabase keeps no history of editor SQL**: any SQL the user is asked to run
must first exist as a numbered migration file in git. The live structure is
recorded in `supabase/schema/public.sql`, dumped weekly by
`schema-snapshot.yml` (`scripts/dump-schema.sh`, needs the `SUPABASE_DB_URL`
secret, Session pooler string; it strips pg_dump's per-run `\restrict` token
so the file only changes with the schema, and refuses dumps that are short,
lack `clinics`, or contain a credential). A snapshot commit no migration
explains is hand-made drift: write the migration. `supabase/schema-snapshot.sql`
is the read-only SQL-editor equivalent (round-trip tested: a database rebuilt
from its output snapshots identically). Status per file is in
`supabase/migrations/README.md`; keep it current.

`041` (`listing_reports`) applied 2026-10-25 by `apply-migration.yml`; `042` (benchmark kind `care_type`) applied the same day the same way. `043` (column grants) applied 2026-10-25 by `apply-migration.yml`; `044` (`provider_npis`) applied the same day in the SQL editor, confirmed by the public key getting 42501 on both new tables. `045` (Deaconess Midtown's pin, a one-shot data fix that refuses a second run) applied 2026-11-03 by `apply-migration.yml`. `046` (`medicare_procedures_zip`, the per-ZIP Medicare procedures summary, public read) applied 2026-11-04 by `apply-migration.yml` with the user's go-ahead (7.2 GB free of 18), and loaded the same day by `procedure-summary.yml` `apply`: 4,128,906 rows and 2,756,663,769 services, both matching the build, 1,182 MB with its primary key, 62s in one transaction; the database is now 11 GB. Benchmarks rebuilt 2026-10-25 after the care-type re-filing (124 rows, then again for `care_type`).
Applied as of 2026-09-30: `001`, `003` through `015`, `017` through `022`. `023` applied (`census_acs_zcta`). `024` applied (insurance columns). `025` (allows `demand_model` in `market_benchmarks`) is written but **not applied and not needed** while the demand model is parked. `026` and `027` applied 2026-10-06. `029` (taxonomy codes) applied 2026-10-08, backfilled 2026-10-09; `030` (its indexes) applied 2026-10-09 by `taxonomy-indexes.yml` in 57s, all three valid (clinics 13 MB, individuals 48 MB, secondary 8 MB). **Phase 1 is complete.** `034` (390 state insurance plans) applied 2026-10-11; `035` (its cleanup) applied 2026-10-11. `039` (city and state indexes on `provider_individuals` and `clinic_secondary_locations`, concurrent, via `concurrent-indexes.yml`) applied 2026-10-20, all four valid (individuals 50 and 49 MB, secondary about 8 MB each); the next audit loaded Collierville, TN at 982 listings and RI at 36,823 with no failed request. `038` (location indexes `clinics_geo_idx`, `provider_individuals_geo_idx`, concurrent, via `concurrent-indexes.yml` / `scripts/build-indexes.sh`) applied 2026-10-13: clinics 74 MB, individuals 215 MB, both valid. The 38017 primary care box query went from timeouts at 3.2 to 3.4s to 0.9s (clinics, 143 rows) and 1.6s (individuals, 837 rows); a 50-mile box answers its first page in 1.0 to 1.5s. `037` (`medicare_hospitals`, one row per hospital at its ZIP's ZCTA centroid, for the panel's nearest-hospitals list) applied and loaded 2026-10-12 (3,084 hospitals, 2,977 with a centroid). `036` (procedure sources: `medicaid_procedures`, `medicare_hospital_procedures`, `procedure_codes`) applied and loaded 2026-10-11 (3,083,819 Medicaid rows, 208,246 hospital rows, 6,218 code descriptions; load 44s with 9 GB free). `031`/`032` (procedures summary) **abandoned, do not run**; `033` ends a stuck 031 build and drops the summary table.
`016` is applied (the first snapshot shows `clinics_npi_unique`). `028` (closes
public reads of v1's `access_requests` / `access_codes`) applied 2026-10-06,
confirmed by the next snapshot (policies and anon/authenticated grants gone). Held back: `002`
(patient documents) pending a Supabase BAA, so briefings are profile-only.
Migrations use `drop policy if exists` before `create policy` so a re-run is
safe.

**Column grants (043, 2026-10-25).** Until 043, anon and authenticated held
ALL on `provider_profiles`, `provider_locations` and `appointment_requests`,
and the UPDATE policies check only row ownership, so with the public key and
their own session a user could PATCH any column of their own row through the
REST API, past the functions' whitelists: a provider could clear their own
OIG review hold (`review_status`), change `npi` or `npi_verified`, or mark a
location `verified`; a patient could confirm their own request or insert one
already confirmed (and `appointment-request.js` read the role from
user-writable `user_metadata`). 043 revokes INSERT/UPDATE/DELETE from anon
and authenticated and grants back exactly the columns the functions write
under the caller's JWT (profile.js `PROVIDER_FIELDS`; provider-locations.js
`FIELDS` plus the geocoder's `latitude`, `longitude`, `geocoded`, never
`verified`; appointment insert `patient_id, provider_id, requested_time,
reason` (044 adds `npi`), update `status, requested_time, updated_at`), and
`trg_appointment_guard` enforces the status transitions by whether
`auth.uid()` is the row's patient or provider (the service role passes).
`provider-locations.js` no longer sends `verified` on insert (the column
defaults to false). **When a function starts writing a new column under the
caller's JWT, grant that column in a migration, or the write fails with
permission denied.** Tested on a local Postgres 16 with Supabase-like roles
before applying.

`011`/`012` closed a live leak: `provider_profiles` and `provider_insurance`
were readable with the anon key. `011`'s cleanup filtered
`pg_policies.cmd = 'r'`, but that column holds `'SELECT'`, so it matched
nothing while reporting success. **Verify a policy fix with the anon key
directly**, not with a query built the same way as the policy code.

Tables:

- `clinics`: bulk NPPES NPI-2 organizations; the map's primary source.
  `phone` since migration 040, applied and filled 2026-10-24 by
  `org-phone-backfill.yml` (`source: api`, the NPI Registry ZIP by ZIP,
  91 minutes, no refusals, while CMS's file site was down): 1,894,376 of
  1,901,951 organizations have one (99.6%); the rest had none in NPPES or an
  unusable number. Patient search and the detail sheet select it. `fax`
  since migration 047 (2026-11-16), filled by `fax-backfill.yml` from the
  NPPES monthly file.
- `provider_individuals`: NPI-1 individuals (migration 013), kept separate so
  org-only assumptions hold. `affiliated_clinic_npi` (015) is NULL everywhere
  in production. `fax` since migration 047 (2026-11-16), filled the same run
  as `clinics.fax`.
- `clinic_secondary_locations`: NPPES secondary practice addresses for both
  entity types (014), keyed `(parent_npi, address, zip)`. Never inherits the
  parent's verified ring.
- `demographics_raw`: Census columns by ZIP (`"Total Population"`,
  `"Insured Population"`, age bands like `"Total: 65 to 74 years"`, income
  bands, `"Total: HH Income Pop"`). Column names contain spaces and colons;
  URL-encode them.
- `hpsa_designations`: HRSA shortage areas. Full state names; county names
  with the suffix stripped.
- `provider_profiles`, `provider_insurance`, `provider_locations`: claimed
  listings. `review_status` / `review_reason` from 004.
- `patient_profiles`: **PHI**. Self-only.
- `patient_documents` / `patient_document_facts`: **PHI**, migration 002, not
  applied.
- `audit_log`: service role only.
- `provider_npis`, `provider_npi_insurance` (044, 2026-10-25): NPIs added to
  an account, each its own listing (the listing columns of
  `provider_profiles` plus `account_id`, `review_status` default `pending`,
  `review_reason`) and its plans. RLS on; the owner may select; no write
  grant or policy for anon or authenticated (writes only through
  `provider-npis.js` under the service role). `trg_npi_claimed_once` on both
  `provider_profiles` and `provider_npis` refuses an NPI the other table
  holds. `appointment_requests.npi` records which listing was booked
  (null = the account's own, as before 044); `trg_appointment_npi_guard`
  checks it is one of the provider's NPIs (`npi_belongs_to`, a definer
  function that answers yes or no).
- `callback_requests` (060, applied 2026-12-14 by `apply-migration.yml`): a guest's
  name, 10-digit phone and time of day for a cleared claimed listing, with
  the owning `account_id` and `status` (new, called, closed). RLS on, no
  policies, anon/authenticated revoked: `callback-request.js` only, like 041.
  Do not add a policy.
- `zip_market_scores` (061, applied 2026-12-14 by `zip-scores.yml` apply, UX plan 1.3;
  first run 2026-12-14/15 wrote about 20,000 of 21,552 ZIPs; after the
  ACS population fallback, 21,545 are scored and 7 refused, e.g. 11717 and
  11798, which have no `census_acs_zcta` row at all): one row per ZIP and scored
  specialty, copied from market-score's own answer (score, area type, both
  sub-scores, access factor, per 1,000 and national rate with basis,
  clinicians, nearest competitor, payer yield percentile, catchment), with
  the ZIP's population-weighted centre, adults, state and `run_date`. Public
  read, no public write. A ZIP whose score failed keeps its old rows; one the
  model cannot score loses them; a specialty no longer scored for a rescored
  ZIP is deleted.
- `product_events` (063, applied 2026-12-15 by `apply-migration.yml`; UX plan 3.1):
  `(day, page, kind, name)` primary key and a count `n`, checked by pattern
  (no free text fits). No user, session, IP, ZIP or text column. RLS on, no
  policies, anon/authenticated revoked; `product_events_add(date, jsonb)`
  (security invoker, execute for `service_role` only) adds a batch with
  `on conflict ... n + excluded.n`. Written only by `track.js`, read only by
  `job-status.js`. Do not add a policy.
- `listing_reports` (041, 2026-10-25): one row per patient "report a wrong
  listing" tap (`npi`, `issue` from a fixed list, `source`, `created_at`).
  RLS on, no policies, anon/authenticated revoked: service role only, like
  008's tables. Do not add a policy.
- `access_requests`, `access_codes`: v1 leftovers (names, emails, one-time
  codes). Unused by any code. Until 028 they had `USING (true)` select
  policies, readable with the publishable key; 028 drops them and revokes
  anon/authenticated privileges.
- `cms_county_utilization` (ER visits, stays, readmissions by county FIPS):
  made in the dashboard, public read, read directly by `index.html`.
  `cms_zip_procedures` is public read and unused by any code.
- `medicare_procedures_zip` (046, 2026-11-04): `cms_procedures_full` summed
  per ZIP x specialty x code (`row_count`, `billers`, patients, services, the
  sums of each row's average charge, allowed and paid, service-weighted sums,
  paid split by entity I and O), public read, filled only by
  `procedure-summary.yml`. The Procedures panel's Medicare loader
  (`loadMedicareProcedures` in `index.html`) reads it for areas over
  `PROC_SUMMARY_MIN_ZIPS` (100) and when the row load (`loadMedicareRows`)
  has a failed batch; the panel's per-code figures are identical (averages
  are the sum of row averages over `row_count`). It carries no NPI, so a
  summary load has `flat: null` (or the partial rows, `flatPartial`), and
  the Insights procedures card says the area is read as ZIP totals
  (`summaryOnly`) instead of "did not load". An empty or failed summary falls
  back to the rows.
- `cms_procedures_full`: CMS by-provider-and-service rows (9.8M rows, 28
  columns, **4.0 GB, half the database** on 2026-10-09), made in the dashboard
  by hand; no import script exists. Read directly by `index.html`'s Procedures
  panel, which adds rows up by specialty and code. **A ZIP-level summary was
  tried and abandoned (2026-10-09, migrations 031/032 marked do-not-run, 033
  cleans up):** one GROUP BY over 9.8M rows ran out of disk (temporary sort
  files and WAL, 2.9 GB free); batching by ZIP prefix then crawled, because
  each batch reads a scattered 1% of the table from a small gp3 disk, and the
  build's exclusive lock broke the panel while it ran. The user chose to keep
  the table. If this is revisited: build it outside the live table's path
  (e.g. stream the CMS source file in GitHub Actions and load the summary),
  and **budget scratch space and I/O for any large rewrite, not just the size
  of the result.**
- `medicaid_procedures`, `medicare_hospital_procedures`, `procedure_codes`
  (036): the Procedures panel's other sources, public read, filled only by
  `procedure-tables.yml` (`scripts/build-procedure-tables.py`, DuckDB in
  Actions; `apply` truncates and reloads all three through unlogged staging
  tables in one transaction). Medicaid is HHS's Medicaid Provider Spending by
  HCPCS (T-MSIS, released 2026-02; the HHS page embeds its file list, a 3.1 GB
  Parquet on Azure blob; the Hugging Face copy is gated, 401): newest year,
  the servicing NPI when valid, else the billing NPI when valid, placed at that NPI's ZIP and CMS specialty
  (taxonomy_map's first `cms_specialty_name`, else the NUCC classification)
  from `clinics` + `provider_individuals`, summed per ZIP x specialty x code.
  Discovery (`supabase/reference/procedure-sources/`, 2026-10-11): 238M rows
  2018 to 2024, 34.4M in 2024; CPT codes are present; cells under 12 patients
  are withheld; 2018 carries trillion-dollar junk and 2024 $51.5B on malformed
  codes, so malformed codes and NPIs, negative amounts and more than $250,000
  per claim line are dropped and counted, as are NPIs not in the directory.
  `TOTAL_PATIENTS` is per month, so `patient_months` is never called a head
  count. Code descriptions come from CMS's physician-by-geography file and,
  best effort, the HCPCS Level II file; state-only codes (Z9525, W1793) have
  none. Medicare hospitals are the Outpatient (APC) and Inpatient (DRG)
  Hospitals by Provider and Service files, newest year, one row per
  hospital and code; CMS blanks counts under 11 and those rows are skipped.
  **Hospitals are listed by distance, not exact ZIP** (2026-10-12): each
  hospital appears only at the address it bills Medicare under, often a
  system's parent campus (Baptist's Collierville hospital is not separate),
  so exact-ZIP matching found nothing for 38017 and only three hospitals in
  the whole 380 area. `medicare_hospitals` (037, built with the others from
  `cdc_places` DENTAL centroids) lets `nearbyHospitals()` average the loaded
  ZIPs' centroids, box-query hospitals, keep the 15 nearest within 25 miles
  (else 50), and fetch their rows by `ccn`; hospitals with no centroid match
  by exact ZIP only. `procedure-tables-check.yml` (manual, read only) prints
  what the panel gets for a ZIP through the public key beside direct counts
  and the tables' policies.
  The panel toggle (`procSource`, `pp.dash.procSource` in localStorage)
  switches source; every source renders with `escHtml` (the Part B renderer
  did not escape until 2026-10-20). **Searching (2026-10-20):** a doctor
  shown Fort Worth gastroenterology found nothing for "colonoscopy" while
  45380/45385 held thousands of patients, because CMS's descriptions use
  their own words ("large bowel using an endoscope"). `assets/procedure-search.js`
  (`ALIASES`, `match`) maps common words to CMS phrases, each checked
  against `supabase/reference/procedure-codes.csv` (dumped from
  `procedure_codes` by `procedure-codes-reference.yml`) in
  `scripts/test-procedure-search.mjs`; never add a phrase the test cannot
  find. **Code lists (2026-10-21, the user's choices: same box, the map's
  ZIPs, by code / clinician / ZIP, no hospital groups):** two or more codes
  and nothing else in the box (`CodeList.parse`, commas, spaces or a pasted
  column) switch the panel to `runCodeList` (350 ms debounce): `loadCodeList`
  asks only for those codes (`hcpcs_cd=in.(...)` 10 ZIPs per request, four
  at a time, `order=npi,hcpcs_cd,place_of_service,id`; Medicaid 50 ZIPs per
  request; `procedure_codes` for descriptions), so it never waits on the
  whole-area load; up to 400 ZIPs; a failed or capped request marks the
  result incomplete with Try again and is never cached (`codeListCache`).
  The list survives a source toggle and a new area; clearing it reloads the
  source (`codeListShown`). Doctor fee and Facility fee columns split
  Medicare's average paid by billing entity (`clinicianAvgPaid` /
  `orgAvgPaid`; the Excel file adds both estimated totals). Medicaid per claim line above 3x Medicare's average per
  service for the same code is flagged (`mcdCheck`, a note under the table
  and a Check column in the Excel file). Views and "Copy as CSV" come from
  `CodeList.summarize` / `toCsv`; every value goes through `escHtml`. Checked
  against the 2026-10-21 Haltom City pull: identical totals. Copy as CSV
  copies the view on screen only. **Download all (Excel)** (`downloadCodeList`,
  the user's choice, 2026-10-21) writes one file through SheetJS
  (`xlsx` 0.18.5 from cdnjs, loaded on first click): Notes (area, codes,
  each code's topic, caveats, INCOMPLETE when any request failed), Medicare
  by code / by clinician (all) / rows, Medicaid by code / rows, By ZIP, and
  Hospital outpatient and inpatient: the nearby hospitals' groups (through
  `procLoad`, cached) whose description matches a topic of the list's codes
  (**by topic**, the user's choice: CPT range first, else the code's
  description; GI reaches Upper, Lower and Complex GI and the GI DRGs, not
  airway endoscopy; anesthesia has no hospital group). Inpatient rows are
  stays, so their estimate is stays x average paid. A failed hospital load is
  written as failed, never as "none". With a code list in the box the
  hospital toggles say why the list shows Medicare clinicians and Medicaid.
  Every source loads through `procLoad(src)`, cached per ZIP list in
  `procCache` (a failed or partial load is never kept; `failed` stops
  retries from the "also in" line), and a search adds
  `paintCross(filter)`: matching codes per other source, loading them in
  the background when the area has at most 100 ZIPs, as buttons that call
  `setProcSource(src, filter)` and keep the search. Empty results say why
  (`PROC_WHY`: Medicare is 65+ and drops codes under 11 patients, so
  pregnancy care barely appears; Medicaid withholds under 12; hospital
  sources list APC/DRG groups, not CPT codes). Medicaid loads 50 ZIPs per
  request. `procedures-panel-check.yml` replays the Part B loader for a city
  and compares it with direct queries, the Medicaid table and CMS's own file
  per data year; for Fort Worth (58 ZIPs) the panel loaded every row the
  table holds, and the table matched CMS's **2024** file exactly for 20 of
  20 sampled gastroenterologists (231 rows each side; 2023 and 2022 did
  not), so `cms_procedures_full` is the complete 2024 release. Private insurance has no public volume data (Transparency in
  Coverage files are prices without volumes; state APCDs are restricted).
- `insurance_payers`: national + per-state plans, public read.
- `leie_exclusions`: `id` primary key (**not** NPI: most rows have none, and
  177 NPIs repeat). Service role only.
- `npi_activity`: last Medicare claims year, services, PECOS enrollment per NPI
  (008). **Upsert, not full refresh**: absence means unknown, not inactive.
- `directory_audits` / `audit_findings`: audit runs and per-NPI findings (008).
- `demand_log`: what was searched, never who (008).
- `zip_enrichment_queue`: ZIPs due for an NPPES backfill (013).
- `cdc_places`: PLACES measures by ZCTA (`zip`, `measureid`, `value`,
  `pop_18plus`, centroid `lat`/`lon`; 009/010). No `KIDNEY` measure in the
  import.
- `cms_provider_cache`: per-NPI CMS lookups, 90-day TTL (017).
- `appointment_requests`, `appointment_briefings`: booking and briefings (018).
  Two-party RLS; no delete policy (cancellation is a status). Briefings have no
  write policy at all; only a function under the service role writes them.
- `medicare_county_enrollment`: current-month Medicare counts per county (019),
  including `county` name. No history by design.
- `zip_county_crosswalk`: HUD ZIP-to-county with residential-address ratio
  (020). ZIP 38017 is 91% Shelby / 9% Fayette by address count vs a misleading
  43%/57% by the Census land-area file; that is why HUD was chosen.
- `census_acs_zcta`: ACS 5-year detail by ZCTA (023), built by
  `scripts/import-census-acs.mjs`: `income_bands` (16 household income bands,
  Under $10k to $200k+; the Census top-codes ZIP income at $200,000 or more, so
  no finer split exists), `median_hh_income`, poverty, `age_male`/`age_female`
  (18 five-year bands), `race`, `education`. `state` is copied from
  `demographics_raw` so `market-score` can rank within a state. Suppressed
  Census values are `null`, never 0. `median_hh_income` 250,001 is the
  Census cap ("$250,000 or more"): the Demographics tab, Insights and
  `get_area_profile` show it as $250,000+, count it as 250,000 in area
  averages and call those averages floors (a report printed "$250,001"). Public read, service-role write. It sits
  beside `demographics_raw`, which is untouched (its income stops at "$100,000
  and over", and its insurance-by-income cut cannot be made finer: ACS does not
  publish it). Migration 024 adds `ins_universe`, `ins_uninsured`, `ins_medicare`,
  `ins_medicaid` (ACS B27001, and the collapsed C27006 / C27007 since the 2024
  5-year ZCTA release has no B27006 / B27007: civilian noninstitutionalized
  population; first loaded 2026-10-05, 38017: 56,456 covered, 3,490 uninsured,
  9,331 Medicare, 2,489 Medicaid; Medicare and Medicaid overlap, never add them). The import finds
  those cells by Census label at run time (`pickInsuranceVars`), trying the
  detailed B table then the collapsed C table for each figure (the 2024 5-year
  ZCTA release returned 404 for `B27006`), and leaves a figure null, with a log
  line, when neither has it. Migration 026 adds `pop_prior`/`pop_prior_year`
  (B01003 from the release five years earlier, for growth; pre-2021 releases
  use 2010 ZCTAs, so the dashboard hides swings above 50%) and `signals` jsonb
  `{key: {n, of}}` for `disability`, `employer`, `direct`, `tricare`, `va`,
  `seniors_alone`, `no_vehicle`, `cov_age` (2026-11-24: the same coverage cells kept in three age bands, `u19`, `a19_64`, `a65`, each `{pop, uninsured, medicare, medicaid, employer, direct, tricare}`, band read from the cell's label, universe from the uninsured table's age subtotals; `pickAgeBands` / `ageFields`; for a per-specialty payer yield) (households with no vehicle, ACS B25044 owners plus renters over all households, added 2026-11-19 for the no-car access split) (`SIGNAL_RULES` in `scripts/lib/acs.mjs`, found by label with
  the same B-then-C fallback; seniors' universe is people 65+ in households).
  Coverage types overlap: never add them. The dashboard shows a signal only when
  every ZIP in view has it. First load 2026-10-06: every B27004/5/8/9 table
  404'd at ZCTA and the C tables were used (6 cells each); disability from
  B18101 (12 cells); growth baseline ACS 2019 for 33,120 ZCTAs. 38017: population
  55,073 to 56,826 (+3.2%), disability 9.4%, employer 72.3%, direct-purchase
  16.1% (includes Medigap, so it runs high), TRICARE 2.8%, VA 1.8%, seniors
  living alone 22.5% of 65+.
- `sahie_county`: Census SAHIE county uninsured estimates (027), **under 65
  only** (the default slice; 65+ is nearly all Medicare), with margin of error
  and year. `market-score` returns `sahie` for the county holding most of the
  ZIP's homes (largest `res_ratio`) and `available:false` when there is no row
  or rate; Insights labels it "under 65" with its source. Public read. First
  load 2026-10-06: SAHIE 2024 (2025 not yet published), 3,144 counties, one
  without a rate; Shelby County TN 12.6% +/-0.8 of 732,633 under 65. Note it
  differs from the ZIP's ACS uninsured share (38017: 6.2%, all ages): different
  area and different ages, both correct.
- `taxonomy_map` (029): one row per NUCC code, loaded from
  `supabase/reference/taxonomy_map.csv` by the backfill job (never by a
  migration, so a NUCC release needs none): official `grouping`,
  `classification`, `specialization`, `display_name`, `section`, CMS
  `cms_specialty_code` / `cms_specialty_name` (several joined with `; `),
  `patient_specialties text[]`, `show_on_map`, `nucc_version`. Public read.
- `zip_centres` (054, 2026-11-19): the Census Gazetteer point for every ZCTA `cdc_places` lacks (Puerto Rico above all), adults from `census_acs_zcta` age bands (20+ plus two fifths of 15 to 19), loaded by `zip-centres.yml` (`scripts/zip-centres.sh`); the view `zip_geo` (security invoker) unions it with `cdc_places` DENTAL centres and is what market-score's catchment and `access-dry-run.sh` read (market-score falls back to `cdc_places` while the view is absent). A ZIP with no PLACES measures is scored with need from the age mix alone or left out, re-weighted, with a caveat on every specialty; unknown need never reads as `latent`.
- `listing_counts_zip` (053, 2026-11-19): `clinics` and `provider_individuals` counted per ZIP (padded), NUCC code and table (`n`, site-weighted `w`, distinct `sites`, the pinned listings' middle `lat`/`lng`; key `k` = zip|code|src), public read, rebuilt by `listing-counts.yml` (weekly Thursday apply, `scripts/build-listing-counts.py`, COPY out, DuckDB, one-transaction load with a count check). market-score reads it for the catchment (`counts_basis: 'zip_totals'`), so dense cities (10001 hit the 60,000-row cap and refused) are counted whole; the nearest competitor is measured to each ZIP's middle of that code's listings; `?npi=` subtracts the viewer's own listing from its ZIP total; an empty, failed or capped read falls back to the listing rows (`'listings'`). `MarketModel` treats a row's `n`, `w` and `sites` as that many listings.
- `provider_individuals` Medicare address columns and `clinician_medicare_sites` (056, 2026-11-20): `address_source` ('medicare' or null), `address_checked`, `nppes_address`/`city`/`state`/`zip`/`latitude`/`longitude` (the NPPES address a Medicare one replaced); `clinician_medicare_sites` (npi, address, city, state, zip, facility, release_date; public read) holds other Medicare offices. Written only by `address-check.yml` apply. Applied 2026-11-20: 138,150 moved (115,647 placed, the rest unpinned), 1,002,333 other-office rows.
- `market_concentration` (057, 2026-11-20, step 7): HHI of Medicare-enrolled clinicians by billing group (`org_pac_id`; no group = solo) per ZIP3 and scored specialty (the clinician's own NUCC code), with `clinicians`, `groups`, `top_group`, `top_share`; cells under 10 clinicians left out. Public read, written only by `hhi-build.yml`. market-score attaches it as `evidence.concentration` (`scored: false`) and Insights prints "Market concentration, not scored". The group view was chosen over the hospital-system view (the user's rule, "the more accurate one"): systems were matched through hospital privileges, which overstate control. Applied 2026-11-20: 16,938 cells (3,988 unconcentrated, 3,952 moderate, 8,998 high).
- `county_preventable_stays` (055, 2026-11-20): County Health Rankings' preventable hospital stays per county (per 100,000 Medicare fee-for-service enrollees), public read, loaded only by `chr-preventable-stays.yml`; read by the back-test.
- `zip_pop_centres` (059, 2026-11-23, step 10, the user's go-ahead): each ZCTA's population-weighted centre (`lat`, `lon`, `pop`, `blocks`): the mean of its 2020 Census blocks' internal points (TIGER/Line TABBLOCK20, `POP20`) weighted by population, blocks assigned by the Census ZCTA-to-block relationship file; a ZCTA with no population takes the plain mean of its block points. Public read, written only by `zip-pop-centres.yml` (`scripts/zip-pop-centres.sh` / `.py`; dry run reports how far each start point moves from `zip_geo` to `supabase/reference/zip-pop-centres.md`, apply runs 059 and loads in one transaction with a count check; refuses under 30,000 ZCTAs or 300M people). `access-dry-run.sh` starts every drive from it when the table exists (else `zip_geo`). Since 2026-11-23 (the user's go-ahead after Anchorage 99503's PLACES centre turned out to sit about 280 miles west, in rural Alaska, and Fairbanks 99701's north of the Arctic Circle) market-score's catchment measures distance between these points too: the home ZIP's point, a box query on this table for neighbours, adults still from `zip_geo` (`catchment.basis` names population-weighted centres); a missing or failed table keeps the old centres. Applied 2026-11-23: 33,774 ZCTAs; start points move a median 0.92 mi (90th 3.62, 99th 12.2); the largest moves are huge Alaska, Idaho and Nevada ZIPs whose people sit far from the shape's middle.
- `zip_drive_minutes` (062, 2026-12-15, UX plan 2.1, the user's choice of nearby pairs only): car minutes (1 to 60, rounded) between population-weighted ZIP centres, from each focus ZIP of an access run to every region ZIP within 60 minutes (never a ZIP to itself, never one whose routing still looks implausible), with the origin `state`; public read, no public write; written only by `access-dry-run.yml` apply after `access_e2sfca`, or by `mode: pairs`, which routes the state and stores only these rows (the state's rows replaced in one transaction, count checked, at least `MIN_ROWS`). **`pairs` writes its report to the runner and commits nothing, and leaves `access_e2sfca` alone**: the CMS comment's figure sheet hashes the 52 committed state reports, so the first fill used `pairs`, not `apply`: all 50 states, DC and Puerto Rico on 2026-12-15 (the access workflow now frees about 25 GB of runner disk first; Texas ran out without it). Read by the patient app.
- `access_e2sfca` (049, 2026-11-18): drive-time E2SFCA listings per 1,000 adults per ZIP and scored specialty (`per_1k`, `catchment_minutes`, `state`), public read, written only by `access-dry-run.yml` apply, read by market-score.
- `market_benchmarks`: benchmarks for the market model (021), keyed
  `(kind, key)`: `measure`, `specialty`, `state_density` (needs 022; first written 2026-09-30, 114 rows) and `care_type` (needs 042, 2026-10-25). The live constraint also allows `demand_model`, so 025 was in fact applied. Public read,
  service-role write.

**Migration 008's four tables (`npi_activity`, `directory_audits`,
`audit_findings`, `demand_log`) have RLS enabled and NO policies.** That is the
access model: anon and authenticated are denied, the service role bypasses.
Do not "fix the missing policies"; a policy on `demand_log` would publish
search behavior. `npi_activity` is published only through `npi-activity.js`'s
column list.

## PHI handling rules

- Never log PHI values. Profile-update audit rows record **field names** only.
- Patient data flows only to the patient's own session and their own
  navigator prompt. On a specialty browse, health history is omitted from the
  prompt entirely.
- Roles are checked server-side (see access model), never read from
  `user_metadata`.
- The published surface, to re-read before shipping any change to it:
  `providers-public.js` (`PUBLIC_COLUMNS`, `ADDED_COLUMNS`), `npi-activity.js` (`ACTIVITY_COLUMNS`), `demand-stats.js` (`MIN_GROUP`), `track.js` (`Track.EVENTS`: what may be counted),
  `lib/query-plan.js` (`TABLES`), `appointment-briefing.js`
  (`BRIEFING_FIELDS`), `market-score.js` (aggregate public data only), and
  `market-assistant.js` (`TOOLS`: anything a tool returns reaches the model
  and then the user).
- **The demographics tab leads with counts** (the user's choice, 2026-10-20): every box shows a number (`fmtCount`: full digits, then 1.2M) with its share in a small `.kpi-sub` line, and the charts plot people or households with the share in the tooltip (`countTip`). Do not turn a box back into a bare percentage. Since 2026-11-03 the tab is the user's "Market" canvas design (`paintAcs` in `index.html`, `.dm-*` in `dashboard-v3.css`), plain DOM from `census_acs_zcta`: summary tiles (counts, share underneath), age pyramid, coverage signals (only when every ZIP has them), 16 income bands (one ZIP: the Census median; an area: the median household of the summed bands, estimated inside its band, never an average of ZIP medians), and a sortable By ZIP table whose rows click like the map's ZIP outline (`dmSelectZip`; the area list, `acsAreaView`, stays while one ZIP is selected). Rows are cached per ZIP (`acsRowCache`, never a failed request), and a failed lookup shows "did not load" with Try again. Median age per ZIP is estimated from the 5-year bands and says so. The old four boxes (`#legacy-kpis`) show only when there is no Census row; the demographics_raw insurance charts stay below. **Health tab (2026-11-03, same canvas):** `healthTab` in `dashboard-v3.js` (`window.ppHealth`, called from `fetchPLACESData` and `fetchCMSCountyData` in `index.html`) reads our own `cdc_places` for the same ZIPs (10 per request, offset pages, four in flight; the newest year per ZIP and measure; rates weighted by `pop_18plus`), the US median ZIP from `market_benchmarks` kind `measure` (only model measures have one; others say "no US figure"), the specialty's `MarketModel.PROFILES` measures first (`market-model.js` is now loaded on the dashboard) and then `CHRONIC`. The county card lists counties holding 1%+ of the map's adults by HUD `res_ratio`, reads `cms_county_utilization` (newest year) and `medicare_county_enrollment`, and sets `window.cmsDataCache`; the old Medicare card is hidden and the CDC API list stays under a details fold. No US figure for the county numbers: we hold none. **Procedures tab (2026-11-03):** only the header changed (`.pr-head`: `#proc-sub` ZIP count and `#proc-meta` source note from `PROC_META` via `procMeta()`, the `.proc-src` buttons kept for `setProcSource` and the audit, `.pr-chip` examples); the result HTML is the same strings, lifted to readable sizes by `#proceduresContent [style*="font-size:.."]` rules in `dashboard-v3.css`, in one teal (the old per-specialty palette, `getSpecColor`, was deleted 2026-11-25). **Reports tab (2026-11-03):** same `reports()` brief, new form: radio-card types (`input[name=rp-type]`), `#rp-focus` (2,000 with counter), `#rp-codes` parsed by `CodeList.parse` and appended to the focus text as "Procedure codes to include: ..." (so the brief's code-list instruction covers it), `.rp-area` strip; the three kinds are still the assistant's `create_deliverable` kinds. **Insights (2026-11-03):** `paintModel`'s verdict is `.ins-v` (archetype badge `.ins-arch`, `.ins-bigscore` with `.ins-sbar`, confidence `.ins-sig` bars, reasons numbered in `.ins-reasons2` with a screen-reader "raises / lowers"); `facBar` stacks the facility verdict counts; `drawProc` lists top codes as `.ins-ptable`. No figure was added: the design's travel, patient-share and vs-2023 numbers are not in our data and were left out (the user's choice, "use what we have"). **Ask AI (2026-11-04):** restyled only (`.as-*` overrides at the end of `dashboard-v3.css`, "Ask" button, no glyphs). **Shade ZIPs by (2026-11-04):** `zipShade` in `dashboard-v3.js` adds a picker to the top of the map key; `window.ppZipShade(zip)` is read by the ZIP layer's `style` in `index.html`, so `resetStyle` keeps the shading. Since 2026-11-24 it shades every ZIP outline in the map's view (up to 800, repainted on pan and zoom; unsearched ZIPs get a thin grey outline when shaded), not only the searched ZIPs: the live audit showed a Collierville search shading 3 of 631 outlines, which the user read as broken; density stays limited to the ZIPs whose listings are loaded (searched ZIPs and neighbor rings; rings were missed until 2026-11-24 and are repainted after they load), and a band never starts and ends on the lowest value. Median household income uses fixed dollar bands (under $50k, 50 to 75, 75 to 100, 100 to 150, 150 to 200, 200 to 250, $250k+; seven colours, ZIP counts per band) and a new mode, households earning $200k or more (the Census's top band, `income_bands[15]` over all 16; under 5% to 40%+), both the user's choice 2026-11-24, so colours mean the same in every city; the other modes keep five equal-count bands. Figures from `acsRowCache` (fetched for missing map ZIPs, failures uncached) or, for density, `currentlyVisiblePractices` per ZIP over `pop_total` (200+ residents). Five quantile bands; equal values say so instead of shading. Per-ZIP opportunity is deliberately absent (a market-score call per ZIP).
- All API values placed in the DOM go through `textContent` (the `h()` / `el()`
  builders), never `innerHTML`. Where the dashboard still builds HTML strings,
  values must be escaped.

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
specialty" rather than the AI helper. The header swaps Appointments and
the account button for a Sign in pill. A guest's search is **not** written
to `demand_log` (`patient-match`'s log mode needs a token; the ZIP backfill
request is public and still sent). `#/join` and `#/login` go to `/join` and
`/signin`.

Not built, because the backend cannot honor them: guest navigator chat
(`patient-match` requires a token) and Google/Apple SSO (`auth-login` is a
password grant).

## The provider pitch is scarcity-led, never demand-led

Every figure on `register-provider.html` is a live count or a live
`market-score` / `providers-public` response. **Never claim patient demand.**
`demand_log` started empty on 2026-08-04, so a trend ("searches up 34%") is
unsupportable. Reinstate a demand figure only when the log supports the exact
sentence, read through `demand-stats`. When `market-score` returns
`available: false`, print the reason; do not synthesize a verdict.

## Demand logging records the search, never the searcher

One `demand_log` row per search: ZIP, taxonomy terms, payer, source, match
count. **No user id, no JWT subject, no free text, no IP.** Fire-and-forget
with a 3s budget.

`demand-stats.js` is public. **`MIN_GROUP = 5` over `WINDOW_DAYS = 90` is not
optional**: below it a group returns `{suppressed:true}` with no count, the
total is withheld when it could reconstruct them (under 5 searches, exactly one
hidden group, or hidden groups summing to under 5: until 2026-11-25 a total of
12 beside a visible 10 revealed a hidden 2), and suppression runs
**before** sorting so the ranking can't leak. Every extra dimension slices the
same rows thinner; re-derive the threshold before adding one.

## The market assistant (`market-assistant.js`)

A manual tool-use loop on Claude Opus 5.5 (`effort: low`), called by the Ask
AI tab in `dashboard-v3.js`.

- **Stepped, because of the 26s ceiling.** An invocation stops starting model
  calls once fewer than 18s remain (`MODEL_MIN_BUDGET_MS`, so past ~5.5s in)
  and tool runs after 16s; every model call and tool races a 23.5s deadline.
  It then returns `done:false` with the conversation, and the browser posts
  `{continue:true, messages}` until `done:true` (up to 12 hops, 8 until
  2026-10-20; a three-part report needs about seven). Pending
  `tool_use` blocks carry across steps. **A model call that writes a
  document needs 15 to 20s, so it must never start late.** Until 2026-09-30 a
  call could start at 12s with the leftover ~11s, and every one-pager that
  followed tool lookups timed out with "That took too long". If a later call
  in an invocation times out anyway, the step is handed back to retry with a
  fresh clock; a first call that times out returns 504.
- **Question length:** up to 6,000 characters (2,000 until 2026-10-22: a
  Reports brief is about 1,200 before the user's Focus, which now takes up to
  2,000 with a live counter instead of a silent 400-character cut that
  dropped half a request). The Reports brief asks for procedures with
  `use_map_area` (it said "within 10 miles"), a pasted code list as one
  `get_procedures` query, and a "Medicare population" section. The builder's
  label reads "N ZIPs on the map · opportunity score anchored on ZIP X".
  **Write it starts a fresh conversation** (`ask(q, shown, {fresh: true})`,
  2026-10-22): it sends no earlier messages and a new `cid`, and the chat's
  old bubbles stay on screen above a `divider` row. A report written into an
  open chat repeated that chat's batched code lookups and its stale "the list
  exceeded the query length" note.
- **History is append-only and echoed verbatim.** The browser stores the API
  messages exactly as returned (thinking blocks included) and sends them back.
  Never edit or reorder earlier turns: that invalidates preserved thinking.
  Only `user`/`assistant` roles are accepted from the client; a new question
  is refused (409) while an assistant turn still has unanswered tool calls.
- **The system prompt is the server's.** Per-turn context (mode, ZIP,
  specialty, and `area_zips`: the ZIPs loaded on the map, `mapZips()` in
  `dashboard-v3.js` = the search's `zipsWithClinics` plus the neighbor seed
  and rings, minus `strayAreaZips`, never `procZips` (a ZIP click narrows
  `procZips` to one ZIP, and a Haltom City report then covered 8 ZIPs while
  the map held dozens, 2026-10-22); validated, at most 120 listed) rides in a
  `<dashboard>` text block at the start of the user turn, so the cached
  prefix (tools + system) never changes. Tools read the newest block back
  from `ctx.messages` (`mapZips()` in `lib/area-profile.js`), so
  continuation steps see it too.
- **Tools** (all read-only): `get_market_insights`, `compare_markets` and
  `run_scenario` (1 to 5 more clinicians; before/after; capped server-side)
  (call `market-score.js`'s handler in-process, cached 10 min per warm
  instance), `find_providers` (`lib/providers-near.js`, rewritten
  2026-10-22: the old version loaded every listing in up to 150 ZIPs,
  stopped at 4,000 rows per table and only then kept the specialty, so a
  Fort Worth GI report named 9 organizations and no gastroenterologist, and
  a 25-mile timeout read as "none found". Now it asks for the specialty's
  NUCC codes inside a location box, `order=latitude,longitude,npi` offset
  pages (10 per table), a radius or the map's ZIPs (`use_map_area`), lists
  the nearest 25 organizations and 25 individuals separately (phone and fax formatted `(901) 555-0100` so the figure check traces them, `with_fax` counts; radius up to 100 miles since 2026-11-16; every hit, up to 5,000, comes back as `_list`, which `market-assistant.js` strips from the model's result and sends to the browser as a `provider_list` action, drawn by `listCard` in `dashboard-v3.js` as a CSV download) with counts for
  every ZIP (map mode lists every map ZIP, 0 only when complete, else null,
  plus `zips_without_listings`; a 20-row cap until 2026-10-24 read as
  "none"), and marks a failed or capped lookup incomplete (both tables failing
  is an error), never empty; a failed page is retried once, and a table
  that still fails reads `null` with `lookups.<table>: 'failed'`, never 0:
  one failed organizations request made a 78-ZIP report say no GI practices
  existed), `get_procedures`
  (`lib/procedures.js`, 2026-10-20: the Procedures panel's four public
  sources around a ZIP or radius, medicare_clinicians / medicaid /
  hospital_outpatient / hospital_inpatient, filtered by CMS specialty name
  (`ilike`, so "Gastroenterology" finds Medicare's "Gastroenterology" and
  Medicaid's "Physician/Gastroenterology") and by a code or words through
  `procedure-search.js`; returns top codes with patients, services and
  service-weighted average allowed and paid, plus `clinician_fee` (entity I)
  and `facility_fee` (entity O, with `billed_by`: surgery centers for scopes,
  labs for pathology, imaging centers for ultrasound) because the blend
  mixes the doctor's fee with the center's (45380: $236 blended, about $103
  for the doctor), totals, and each source's
  caveats as `notes`; a failed or capped request sets `incomplete` and
  "totals are floors", never an empty answer; a `query` holding a list of
  codes (`CodeList.parse`, 2026-10-22) filters `in.(...)`, returns every
  listed code, echoes `code_list` (requested, with rows, without; a report
  once split 46 codes into calls and then misreported which it had asked
  for), keeps up to 1,200 characters (words are cut at 80, which until
  2026-10-22 chopped every list after about 13 codes), is refused on hospital
  sources, names `codes_without_rows` (or "unknown" when a request
  failed) and allows 120 map ZIPs; at most 30 ZIPs otherwise, 8 pages per
  request group, a 14s budget; `use_map_area` searches the map's ZIPs
  instead of a radius and adds `by_zip`, where a ZIP in a failed group
  reads `unknown`, never 0; each Medicaid code carries `per_claim_check` when
  its paid per claim line runs over 3x Medicare's local average per service,
  from a side sample that never marks the result incomplete: a claim line can
  carry several units, and ECG 93000 showed $205.76 per claim line against
  about $10); Medicare reads two tables (2026-11-04): a broad read (no
  specialty, no words, no codes) goes to `medicare_procedures_zip` first, up
  to 120 map ZIPs, and a clinician-row read that is capped or has a failed
  request is retried there; `read_from` says which (`zip_totals` /
  `clinician_rows`), ZIP totals give clinicians per code as the sum of each
  ZIP's billers and `null` for the distinct total, per-specialty and per-ZIP
  clinician counts, with a `zip_totals` note saying so; an empty or
  incomplete summary read leaves the row answer in place), `get_area_profile` (`lib/area-profile.js`,
  2026-10-20, the user's choice of "what's on the map" and "totals plus
  each ZIP": every map ZIP, topped up to 8 with the nearest by PLACES
  centroid and named in `notes`, cut to the nearest 60 (40 until
  2026-10-22); `medicare_age_bands` (60-64 turning 65, 65-69 ... 85+) and
  `medicare.counties` (the Health tab's county Medicare utilization, newest
  year, and enrollment with the Medicare Advantage share, for counties holding
  1%+ of the area's residents by HUD `res_ratio` x ZIP population, labelled
  county-wide); a ZIP not on the
  map gets its own neighbors; `census_acs_zcta` as counts with shares
  (median income is a household-weighted average of ZIP medians and says
  so; Medicare and Medicaid overlap), every PLACES measure weighted by
  adults with estimated adults, per-ZIP lines with the dashboard
  specialty's `PROFILES` measures, and Medicare and Medicaid procedures
  for one CMS specialty name over the nearest 30 through `getProcedures`'
  `opts.zips`; with no specialty a busy area's Medicare rows hit the page
  cap, and because pages are ordered by specialty the codes would rank the
  alphabet's first specialties (live, Fort Worth: radiology "led"), so a
  capped all-specialty read keeps only floor totals and asks for a
  specialty (since 2026-11-04 an all-specialty read covers every area ZIP
  from the ZIP totals table, so that happens only if that read fails too); 13s budget, live 0.6 to 1.9s; the system prompt calls it with
  `get_market_insights` and for every report, which gains an "Area
  profile" section), `query_database` (a plan
  through `lib/query-plan.js`), and two browser effects: `update_map`
  (returned as `actions`) and `create_deliverable` (returned as
  `deliverables`, rendered as a document card). **Reports are written in
  parts** (2026-10-20, the user's choice of about 1,200 words): one model
  call writing ~450 words already takes 15 to 20s, so `PART_WORDS` 450 and
  `MAX_DOC_PARTS` 3; a later part passes `continues` (the first part's id,
  checked against the history's tool results) and `more_parts`; the part
  number is the higher of the history's count and this step's, never the
  sum (both hold a part while its round is being recorded); the browser's
  `addDoc` joins parts by id into one card. Chat memos stay one part.
  Reports carry an "Area profile", a "Health of the area" section
  (`health.key_measures`: the specialty's PLACES measures, then diabetes,
  obesity, blood pressure, depression, heart disease, COPD, local figures
  only, the user's choice) and "Procedures and reimbursement". All but `query_database` use
  `strict: true`. Before `get_procedures` the assistant (and so every report)
  told users procedure volumes and reimbursement were not in ProviderPulse;
  the system prompt now names the tool and only commercial insurance rates
  as missing, and the Reports brief asks for a "Procedures and
  reimbursement" section. `scripts/live/procedures-tool-check.mjs` (a step
  of `procedures-panel-check.yml`) runs the tool against the live database.
- **Stop reasons:** `refusal` drops the declined question from history;
  `max_tokens` with a cut-off tool call answers it with an error result and
  never runs it; `pause_turn` continues.
- **Degrades instead of breaking.** Requests opt into strict schemas and
  server-side refusal fallbacks (`fallbacks: "default"`); a 400 on that
  request shape retries once without them and stays plain for the instance.
- **Rendering:** the browser draws model output with a small markdown-to-DOM
  renderer (text nodes only). Never `innerHTML` model text.

**Figure checking (`lib/answer-check.js`).** Every digit-written figure in a
final answer and in a `create_deliverable` body must trace to a tool result
from the conversation (display rounding allowed: 13.9 for 13.904, 88% for
0.88, 4.2M for 4,213,000; a 5-digit number such as a ZIP must match exactly),
or be derived from two traced figures shown on the same line (sum, difference,
ratio, percent change, share), or appear in the system prompt or the user's own
words. Exempt: list markers, "top 3", the unit in "per 1,000", structure counts
("3 reasons"), years, "of 100". Spelled-out numbers are not checked (known
limit). Error results are never a source.

- **Answers:** one automatic repair round. The draft is never shown; a
  synthetic user turn starting `[automatic check]` names the untraced figures
  and the model answers again. `roundsSinceQuestion` and `alreadyRepaired`
  treat that turn as part of the same question. If it still fails, the answer
  ships with `verification.unverified` and the browser shows an amber note.
- **Documents:** refused at the tool call (is_error, figures named) up to twice
  per part (an issued part resets the count); the third attempt is issued with `doc.unverified`, shown on its
  card. Clean answers cost no extra model call.
- The browser shows "N figures checked against the data" from `verification`.

**Tracing.** One `[assistant-trace]` JSON line per model call, tool run, check
and invocation (`ev: model | tool | check | step | model_error`) in the function
logs: timings, stop reason, token counts, estimated USD at list prices
(`PRICES`, an estimate, not a bill), outcome, and how many figures failed. It
**never** records the question, answer, document text, a ZIP or who asked. `cid`
is a random per-chat id from the browser, only to group one chat's steps; it is
validated against `/^[A-Za-z0-9_-]{8,64}$/` and reset by New chat. Keep it that
way: do not add fields that carry content.

Covered by `scripts/test-market-assistant.mjs` (fake client, no network) and
`scripts/test-answer-check.mjs`.

## The query plan is the boundary

The assistant's `query_database` tool: Claude proposes **one JSON query
plan**; `lib/query-plan.js` decides whether it may run; the server executes
it and returns **pre-summarized** results.

**The model never touches the database.** Only `clinics`, `demographics_raw`,
`hpsa_designations` and `npi_activity` (aggregates) are reachable. Patient,
provider-profile, document, audit and demand tables are absent **by
construction**. `select *` is never permitted.

Two things that broke it:

- **The planner invented vocabulary** (a `Primary Care` category with zero rows
  in Tennessee). The `query_database` tool description carries the real
  values and the vocabulary warning; keep them there.
- **The filtered column must be selected.** The builder force-adds the taxonomy
  column and pushes an `ilike` prefilter into PostgREST so the filter isn't
  applied after the row limit.

Covered by `scripts/test-query-plan.mjs`.

## Which model runs where, and what it sees

| Surface | Model | What reaches the prompt |
|---|---|---|
| `patient-match.js` navigator | `claude-haiku-4-5-20251001` | the patient's own profile and **only specialty-relevant** providers |
| `market-assistant.js` | `claude-opus-5-5`, effort `low` | the conversation, the dashboard context (including the map's ZIPs), and read-only tool results (market score, directory listings, public procedure volumes and payments, the area's Census and CDC PLACES aggregates, allowlisted query summaries) |
| `audit-narrate.js` | `claude-haiku-4-5-20251001` | the `signals` array only |
| `doc-extract.js` | `claude-sonnet-5` | an uploaded document. **PHI**, BAA-gated, off |
| `appointment-briefing.js` | `claude-haiku-4-5-20251001` | concern, conditions, and patient-**approved** facts |
| `report-generate.js` audit | none | renders stored rows |

JSON-producing calls use Structured Outputs (`output_config.format`) plus a
guarded parse. JSON Schema can't express dynamic keys, so use arrays of
objects, not objects keyed by id.

**Constrain the input, not just the instructions.** Every AI bug found here so
far was a bad input faithfully reported.

## Market opportunity model (`assets/market-model.js`)

Runs inside `market-score.js` over a catchment of the ZIP plus every ZCTA
within 10 miles by centroid (see below). For each of the 40 scored specialties
(`SPECIALTIES.SCORED`), with listings assigned by NUCC code:

| Factor | Weight | Input |
|---|---|---|
| need | .333 | PLACES measures per specialty (`PROFILES`) as national percentiles, plus age-mix percentiles within the state. (A learned replacement exists but is **parked**: no usable models, see below.) |
| access | .333 x the specialty's `ACCESS_SHARE` (1, 0.5 or 0), weights renormalised | `100 - per1k / nationalRate * 50`; **zero clinicians = 100**. Where `access_e2sfca` (049) holds the scored ZIP and specialty (the 17 Census South areas since 2026-11-18, the user's choice: TN, AR, MS, AL first, then LA, OK, TX, KY, GA, FL, SC, NC, VA, WV, MD, DE, DC), `per1k` is the drive-time E2SFCA figure (`evidence.access.basis: 'e2sfca'`, `catchment_minutes`, `crude_per_1k` beside it); a what-if adds its listings at the crude rate on top. No row, or a failed read, keeps the 10-mile ratio (`basis: 'specialty'`) |
| pay | .334 | **payer yield** (since 2026-11-20, the user's go-ahead: it beat the insured rate against clinician entry in all 40 specialties) (70%) and income (30%) percentiles within the state. `MarketModel.payerYield`: Census coverage counts weighted commercial 1.43, Medicare 1.0, Medicaid 0.72, uninsured 0, averaged over coverage counts (types overlap) times the insured share; market-score ranks it among the state's ZIPs (`census_acs_zcta` ins_* and `signals` employer/direct/tricare, 30+ ZIPs) and passes `yieldPct` and `payerMix`; `evidence.pay.basis` is `payer_yield` or `insured` (the old insured rate, when coverage counts are missing). Income is ACS median household income (50%), share of households at $100k+ (25%) and low poverty (25%) when `census_acs_zcta` has this ZIP and at least 30 in its state; else the `demographics_raw` share at $75k+. `evidence.pay.income_basis` says which (`acs` or `census75`) |
| shortage | retired | **Not scored since 2026-11-19** (the user's choice: HPSA is a population-to-provider ratio, the method drive-time access replaces, so scoring with it was circular). Its 0.10 was shared out in proportion. The HPSA score for the matching discipline (behavioral → mental, dental → dental, else primary) is reported as `evidence.hpsa_reference` and shown as "for comparison, not scored"; the back-test compares against it |
| competition | not scored | **Shown as a fact since 2026-11-19** (the user's choice after the back-test: distance from the nearest competitor ran -0.18 to -0.74 against where clinicians set up in 2021 to 2025). Still computed (≤1 mi → 30, ≥10 mi → 90, none → 95) and returned in `factors.competition` / `evidence.competition`; never weighted, never a reason. Insights shows it as "Competitors, not scored" |

**Learned access weight (2026-11-20, the user's go-ahead):** `ACCESS_SHARE` in `market-model.js` scales the access weight per specialty by how well access alone tracked county preventable hospital stays in the back-test (rho 0.15+ full, 0.05 to 0.15 half, under 0.05 none; no outcome test keeps full); `weightsFor(label)` renormalises, each specialty returns its own `weights`, reasons and `scores.patient_need` use them, and Insights prints "shown, not counted" for a zero weight. Access still drives the archetype. `UNVALIDATED` specialties (combined score under 0.10 against preventable stays: allergy, oncology, ENT, urgent care, imaging; rheumatology and hospice left the list 2026-11-24) get a caveat and -0.15 confidence. **Learned need and pay weights (2026-11-23, step 9, the user's go-ahead):** `NEED_SHARE` (need alone against preventable stays) and `PAY_SHARE` (payer yield against clinician entry) follow the same thresholds; `weightsFor` multiplies all three and renormalises (if all were zero it falls back to the plain weights; none is), returns `need_share` / `pay_share`, and `scores.patient_need` weights need by `need_share` (a plain mean when neither need nor access is validated). Need none: oncology, urgent care, imaging, hearing; half: allergy, ENT. Pay none: rheumatology, home health; half: 23 others. Rerun 2026-11-24 after the all-state drive-time rerun: every rho moved by 0.01 at most and no specialty crossed a threshold, so all four tables stand. Since 2026-11-24 the back-test's outcome test reads today's access from `access_e2sfca` (against `rate_per_1k_weighted`) where a row exists, else its own 10-mile count (734,067 of 862,080 rows); the 2020 entry test keeps the 10-mile count. That run moved eye care and hearing from full to half access weight and care coordination from none to half, and took rheumatology and hospice off `UNVALIDATED`; need and pay shares were unchanged.

**Back-test evidence in Insights (2026-11-25, the user's go-ahead):** `EVIDENCE` in `market-model.js` holds, per specialty, the counties, the score's and HPSA's rank correlation with preventable stays and the paired-bootstrap verdict (ahead, tied, behind), copied from `backtest-entry.md` section 4a; `evidenceText(label)` words it, and `paintModel` in `dashboard-v3.js` prints it under the two scores for every specialty, and an `UNVALIDATED` specialty's caveat is the same text (no row: "No hospital-outcome back-test exists for this specialty yet"). Update the table when the back-test is rerun; `test-market-model.mjs` checks the 16 / 7 / 10 split and that every `UNVALIDATED` specialty is behind.

**Two scores (2026-11-19, the user's choice):** each specialty also carries `scores.patient_need` (mean of need and access; the back-test found it tracks county ER use better than HPSA in most specialties) and `scores.viability` (ability to pay, the only part that ran positive against clinician entry). Insights prints both under the headline; market-score's scenario and the assistant's insights pass them through.

**The catchment (2026-10-22, the user's choice)** is every ZCTA whose centre is within `CATCHMENT_CORE_MILES` (10); fewer than `CATCHMENT_MIN_NEIGHBORS` (10) that close takes the 10 nearest out to `CATCHMENT_MAX_MILES` (25); a dense core stops at `CATCHMENT_MAX_ZIPS` (60) or once the nearest ZIPs hold `CATCHMENT_MAX_ADULTS` (1,000,000), always keeping the 10 nearest. Until then it was the 10 nearest only, which in a city reach a few miles: Haltom City's reached 4.8 miles and left out 76104's 62 GI listings, so a report read 9 clinicians as thin supply (now 36 ZIPs within 9.9 miles, 122 clinicians, GI 60 balanced to 45 saturated). Listings load in groups of 4 ZIPs, 8 in flight, keyset on `npi` with `strict` paging (`getStrict`: one retry; a group that still fails, usually 57014 on dense Manhattan ZIPs, reloads one ZIP at a time); a load that still fails sets `catchment.listings_failed` and `listings_error` (status and code only) and the model refuses (`available:false`), because an undercount inflates every score. Cap 60,000 rows per table, reported as `truncated`. Live (`scripts/live/market-score-check.mjs`, a step of `procedures-panel-check.yml`): 76117 2.2s, 76104 2.5s, 38017 1.8s, 59601 0.8s, 10001 13.0s (36 ZIPs within 2.9 miles, individuals capped). Describe it with `furthest_miles` (Insights' `catchWords`, the assistant's `catchmentText`), never "within 25 miles". Covered by `scripts/test-catchment.mjs`.

Rules that must hold:

- **Unknown is never average.** A missing factor is dropped and weights
  renormalized; it is never filled with 50.
- **Fallbacks are disclosed and cost confidence.** Confidence is the
  data-backed weight share minus penalties (need from the age mix alone
  −0.15, truncated counts −0.1, under 5,000 adults −0.15, an `UNVALIDATED`
  specialty −0.15); high ≥ 0.8, medium ≥ 0.55. A specialty with no national
  rate has no access factor (never a group stand-in: the group fallbacks were
  removed 2026-11-25).
- **Archetypes** (`classify`): insufficient if low confidence and < 3 factors;
  unserved if 0 clinicians; access ≥ 60 and need ≥ 60 → safety-net if pay < 50,
  else prime; access ≥ 60 and need < 55 → latent; access < 40 → crowded
  premium if pay ≥ 60, else saturated; otherwise balanced.
- **Reasons** are the top 3 factors by distance from 50 × weight, in words.
- **An inverted need measure** (`COLON_SCREEN`, `CHECKUP`, `DENTAL`: low uptake is need) is labelled by what is missing, so its `parts[].value` is `100 - uptake` with `uptake` beside it. Until 2026-10-22 the raw uptake went out under the "missed" label (a report: "58.8% missed colon screening" when 58.8% were screened).

**Places patients go (2026-10-25).** `MarketModel.facilities` counts the
catchment's organizations per facility type (`FACILITY_TYPES`: every door but
Doctors & clinics, plus Low-cost clinics; `facilityCodes(TaxonomyMap)` gives
each type's organization codes only, so a pharmacist is never a pharmacy),
per 10,000 adults, against `market_benchmarks` kind `care_type` (migration
042; the builder writes one row per type). Verdict by the ratio to the US
rate: none (0 sites), thin (< 0.5), below (< 0.8), typical (to 1.5), above.
No US rate means no verdict, a truncated load is a floor with no verdict.
It is a supply reading with no need or payer factor. market-score returns it
as `model.facilities`; Insights shows "Places patients go"; the assistant's
`get_market_insights` returns `places_patients_go`. First live run (2026-10-25,
`market-score-check.mjs`): 76117 low-cost clinics thin (0.32 vs 1.57 per 10k),
labs above; 59601 urgent care none; 10001 truncated, so every verdict null;
timings unchanged (2 to 3s, 10001 13.9s).

HPSA county matching: `countyKey()` strips suffixes (County, Parish, Borough,
City, Census Area, Municipality) and normalizes "St." on both sides. It reports
`basis: 'county'` or `'state'`; it has not been verified against every suffix
variant in live data.

Benchmarks come from `market_benchmarks`, built by
`scripts/build-market-benchmarks.mjs` (quarterly workflow, or run by hand).
Measure anchors are unweighted national ZCTA percentiles; specialty rates are
listings per 1,000 US adults, counted by paging both provider tables on `npi`
in 20 NPI-prefix slices, tallying per `taxonomy_code` and summing each
specialty's codes (by name until 2026-10-11). First full run
2026-09-29: 29 measures and 33 specialties written. That run's log reported
1.8M rows read out of roughly 9M, because parallel workers raced on the
running total; the per-taxonomy tallies were unaffected, and the total is now
computed correctly with a 5M sanity floor.

**Learned need: tried, parked 2026-10-06, removed 2026-11-25** (the user's
go-ahead; `assets/demand-model.js`, `scripts/train-demand-model.mjs`, its
workflow and test are in git history). It was a per-specialty ridge
regression of Medicare fee-for-service patients per 1,000 enrollees on Census
and PLACES inputs, pooled over 25-mile county areas with supply and urbanity
as controls and whole states held out. The second dry run found **0 of 33
usable**: supply and urbanity alone explained 0.38 to 0.78 of the variance and
population inputs added -0.014 to +0.033, because Medicare FFS use follows
supply (the Dartmouth Atlas finding) and claims are counted where the doctor
practises. Lessons that stand if this is ever revisited: claims cannot label
need; a new attempt needs a different label (use by patient residence), never
looser gates (a lower `MIN_GAIN` or no direction check reintroduces
geography-as-need). Migration 025 and any `demand_model` rows in
`market_benchmarks` are unused; market-score no longer reads them or the
catchment's Census rows it fetched for the model.

Tests: `scripts/test-market-model.mjs`.

## Scheduled imports

All in `.github/workflows/`, each with `workflow_dispatch`:

- **LEIE** (`import-leie.mjs`, monthly 8th): **full refresh**, not upsert, so
  reinstated providers disappear. Imports all ~83k records. Aborts under
  50,000 parsed rows.
- **Medicare activity** (`import-medicare-activity.mjs`, monthly 12th): feeds
  `npi_activity` from the Physician & Other Practitioners PUF and PECOS Order &
  Referring. **Dataset URLs are resolved from the CMS DCAT catalog at run time**
  because CMS mints a new UUID per year. The title pattern **excludes** "by
  Provider and Service" / "by Geography and Service" (one row per HCPCS code).
  O&R is republished weekly with the same year, so snapshots sort by full date.
  The 2024 PUF sits under a `/2026-05/` path, so the year is read from the
  title **before** the URL. Volume floors: 500k PUF NPIs, 1M O&R.
- **Medicare enrollment** (`import-medicare-enrollment.mjs`, monthly 18th):
  the source is CMS's **full 2013-to-present history**; the script keeps the
  newest month and **upserts by `fips`**. Suppressed cells are the string
  `"*"`: map to `null`, never 0. Floor: 2,500 counties. It matches the bare
  catalog title through `baseTitle` (`scripts/lib/cms-catalog.mjs`); its own
  anchored match missed the new " : YYYY-MM-DD" stamp and the scheduled run
  of 2026-10-18 failed.
- **Medicare Advantage payers** (`import-medicare-advantage-payers.mjs`,
  monthly 22nd): MA enrollment by state joined to the Contract Directory's
  marketing names; Local/Regional CCP only.
- **ZIP-county crosswalk** (`import-zip-county-crosswalk.mjs`, quarterly 25th):
  HUD API, 51 state-level calls; `year`/`quarter` are siblings of `results[]`,
  not per-row fields. Needs `HUD_API_TOKEN`.
- **Census ACS detail** (`import-census-acs.mjs`, yearly Jan 15): the newest
  ACS 5-year by ZCTA into `census_acs_zcta`. The script resolves the year at
  run time, checks every variable's Census label against `EXPECTED_LABELS`
  (`scripts/lib/acs.mjs`) and refuses to write if one moved, requires 30,000
  ZCTAs and bands that add up on 99% of rows. `CENSUS_API_KEY` is **required** (free; the data API answers "Missing Key" without it, while the metadata calls work without one).
- **Census SAHIE** (`import-sahie.mjs`, yearly Sept 10): newest year found by
  trying back from last year, county slice `AGECAT=0&RACECAT=0&SEXCAT=0&IPRCAT=0`,
  column check before parsing, floor 3,000 counties. Needs `CENSUS_API_KEY`.
- **Market benchmarks** (`build-market-benchmarks.mjs`, quarterly 27th):
  measure percentiles, per-specialty national rates, and per-state density
  (`state_density`). Run it by hand after changing what it computes.
- **CDC PLACES** (`import-cdc-places.mjs`, yearly Sept 20).
- **NPI ZIP enrichment** (`enrich-npi-zips.mjs`, hourly): see below.
- **NPPES weekly refresh** (`nppes-refresh.yml`, Wednesdays 09:23 UTC,
  `scripts/nppes-refresh.sh` / `nppes-refresh.mjs`, rules in
  `scripts/lib/nppes-refresh.mjs`, geocoding in `scripts/lib/geocode-batch.mjs`;
  2026-10-25, the user's choices: the weekly file with an API fallback; add,
  update and remove; accurate geocoding; weekly and automatic). Applies every
  NPPES weekly increment (`NPPES_Data_Dissemination_MMDDYY_MMDDYY_Weekly[_V2].zip`,
  found by `nppes_weekly_names` in `scripts/lib/nppes-url.sh`) that ends
  after `state.json`'s `last_week_end`, oldest first; the first run takes
  every week on offer and says what it cannot cover, and a gap is flagged
  (catch up with `mode: full`, the monthly file). Per record: a new NPI goes
  to `clinics` (NPI-2) or `provider_individuals` (NPI-1, `source:
  nppes_weekly`); a listed one whose name, address, phone or taxonomy changed
  is upserted (a blank incoming phone or code never blanks a stored one; an
  NPI listed under the other entity type is skipped and counted); a
  deactivated one (deactivation date, no later reactivation) is deleted from
  all three tables, and the summary counts any that belong to claimed
  accounts. New pl_pfile sites of this week's NPIs are added to
  `clinic_secondary_locations` (matched case-insensitively on parent, address,
  ZIP; never removed for being absent). Formats follow the national load:
  capitals, "FIRST LAST", the first address line, 10-digit phones, the NUCC
  display name. **Geocoding is accurate or nothing** (no ZIP centres): Census
  batch Exact in the same ZIP (or the same address written another way, below),
  then Google ROOFTOP or RANGE_INTERPOLATED, not
  partial, same ZIP, **off for now** (the user's choice, 2026-10-25: the
  workflow passes no `GOOGLE_GEOCODING_KEY`; add it to the Refresh step's
  env to turn it on); else stored
  with null coordinates (not drawn). An unmoved row keeps its coordinates; a
  moved one with no accurate result loses them rather than keep the old pin.
  A geocoder outage is not "no match": a Census batch that fails is tried
  again after 30s, 1, 2 and 4 minutes (`censusWaitsMs`; three catch-up runs on
  2026-11-03 stopped on two quick 502s each), and only then counts as down;
  over 5% failed in a chunk stops the
  run, and fewer are held back into `state.retry_npis`, looked up through
  the API next run. Two passes: plan to a JSONL file and check `LIMITS`
  (weekly: at least 1,000 records, at most 25,000 deletions and 300,000
  additions or updates; full and api have their own; api never deletes),
  then apply in chunks of 2,000; every step diffs against the database, so
  a rerun writes nothing twice. A run that reaches `--budget-min` (300 in
  file mode, inside the job's 350) stops between chunks, does not mark its
  week done and says how much is left; the next run plans afresh and applies
  only the rest (a `mode: full` catch-up since March takes several runs).
  **The March-to-now catch-up waits for CMS's file** (the user's choice,
  2026-10-25; the download site has said "down for maintenance until further
  notice" since 2026-10-24 and every monthly file 404s). A daily cron
  (`41 7 * * *`) runs `MODE=catchup`: a quiet success while no monthly file
  is offered or once `state.full_done` is set; otherwise the full file, and a
  run that stops at its budget writes `continue=true` to `GITHUB_OUTPUT`, so
  the workflow dispatches the next run itself (`actions: write`). Only the
  run that stopped signals, so an outage mid-catch-up cannot loop. The full
  file's deactivations are deleted (confirmed by CMS); an API sweep never
  infers them, and if it ever does they are to be hidden and listed, not
  deleted (the user's choice). With no weekly file, `auto` sweeps the NPI
  Registry API (`crawlZip`/`makePacer` from `nppes-api-phones.mjs`, both
  types, ZIPs from `cdc_places`, a rotating `api_cursor`, 240-minute
  budget); it cannot see deactivations. `dry_run` plans and geocodes 300
  addresses, writes nothing, keeps the state. State, `latest.md` and
  `history.csv` are committed to `supabase/reference/nppes-refresh/` with
  `[skip netlify]` (an exception to the README rule, like the snapshot).
- **Place unmapped listings** (`place-unmapped.yml`, Thursdays 08:47 UTC,
  apply on schedule, a manual run defaults to `dry_run`;
  `scripts/place-unmapped.sh` / `place-unmapped.mjs`; 2026-10-25): rows with
  null coordinates in the three directory tables (the hourly ZIP job's, the
  refresh's unplaced) get a location only from a Census Exact match in the
  same ZIP (`geocode-batch.mjs`, Google off); psql reads them in an order
  that changes every ISO week (`md5(key || week)`, so unmatched addresses do
  not block the queue), at most `max_rows` (60,000), and the update touches
  only coordinates that are still null (secondary rows get
  `geocode_precision = 'address'`). Both jobs send the Census the street line
  without its suite, unit or floor (`streetOnly`, 2026-11-04: the first apply
  after the catch-up placed 31 of 60,000, and 29,908 misses were Non_Exact,
  mostly "STE A"-style suffixes); a unit word followed by a street type
  ("9 E SIDE DR", "12 SUITE ST") is kept. That rerun placed 9,996, and the
  report showed most of the remaining 19,874 Non_Exact misses were the same
  address written another way, so (2026-11-04, the user's choice: "the
  one-word difference rule") `censusNearExact` also accepts a Non_Exact match
  in the same ZIP with the same house number whose street differs only by one
  direction word on one side ("N TURNER AVE" / "TURNER AVE"), an ordinal
  ("210" / "210TH"), a state route's spelling ("FL-54" / "STATE RD 54",
  "ROUTE 37" / "STATE RTE 37"; a bare "HWY 7" is not a state route) or a space
  ("BASE LINE" / "BASELINE"), after spelling street types the same way. It
  refuses a different or missing street type ("NEW CREEK HWY" / "NEW CREEK
  DR", "WESTFIELD BLVD" / "WESTFIELD"), two different directions, and
  misspellings. Counted as `census_near`. Its first run (2026-11-04) placed 11,434 of 60,000: 1,664 exact and 9,770 by this rule. A dry run counts and geocodes 300. Over
  5% geocoder failures turns the run red; what was placed is still written.
  Summary in `supabase/reference/unmapped-listings.md` (`[skip netlify]`).
  The SQL was checked on a local Postgres 16 before shipping (no CI test:
  CI has no database).
- **E2SFCA access dry run** (`access-dry-run.yml`, manual, read only, 2026-11-17, the user's choice from the scarcity literature they supplied: E2SFCA, drive time, a Tennessee pilot, dry run before any change): `scripts/access-dry-run.sh` exports ZIP centres and adults (`cdc_places` DENTAL) inside a box of the state plus about 60 miles, listings per ZIP and code from both directory tables, and the national specialty rates; clips Geofabrik OpenStreetMap extracts to the box (osmium), builds OSRM (car, MLD) and routes every ZIP centre pair; `scripts/access-dry-run.mjs` computes, per scored specialty, the current crude ratio (10 straight-line miles, at least the 10 nearest out to 25) and E2SFCA (`scripts/lib/e2sfca.mjs`: Luo & Qi 2009 with Dai 2010's Gaussian weight; supply and demand at ZIP centres; catchment edge `CATCHMENT_MINUTES`, 30 for everyday care, 90 for oncology, genetics, infectious disease, plastic surgery, else 60; travel inside a ZIP is half the drive to its nearest neighbour, 2 to 10 minutes; a ZIP with no road link is unknown, never zero), both mapped through the model's access factor, and writes `supabase/reference/access-e2sfca/<state>-dry-run.md` (rank agreement, ZIPs that moved 15+ points, sample ZIPs) plus a per-ZIP CSV artifact. A failed routing request stops the run. **Routing sanity check** (2026-11-17, after the first Tennessee run showed 37218, 37023, 37862 and 37873 jumping 60 to 100 points in nearly every specialty): per ZIP, the median drive minutes per straight-line mile to its 12 nearest ZIPs; above 2.5x the regional median, or under half of them reachable, it is flagged, re-anchored to the best-connected road point snapped from a 5 x 5 grid within about 2.5 km (adopted only if 20% better), and its row and column routed again; still implausible ZIPs are listed, marked `unreliable_routing` in the CSV and left out of the rank comparison. The rerun (2026-11-17) flagged and re-anchored four border ZIPs (24834, 24868 WV; 41554, 41821 KY), none left unreliable; the Tennessee movers (37218, 37023, 37862, 37873) were not routing faults but ZIPs next to dense, low-population medical cores that the 10-mile count over-credits. **`mode: apply`** (input `state_code`, 2026-11-18, the user's go-ahead for TN) runs migration 049 and, in one transaction, replaces that state's rows in `access_e2sfca` with every focus ZIP x specialty that has a figure (every focus ZIP; at least `MIN_ROWS` rows or nothing is written), then checks the count; market-score reads it (see the model's access factor). SQL checked on a local Postgres 16. `focus` takes comma-separated ZIP3 ranges (`300-319,398-399`; Georgia, Texas, Virginia need several), the script needs at least 15 focus ZIPs and apply at least `MIN_ROWS` (400) rows, so DC and Delaware fit. Geofabrik downloads retry on connection errors (`--retry-all-errors`): 13 runs started at once had it refuse connections for minutes. Applied 2026-11-18 to all 17 Census South areas (445,360 rows); Since 2026-11-19 no focus ZIP is left out (the user's rule): a ZIP whose routing still looks implausible is stored as computed (marked in the CSV and report, kept out of the rank comparison only), and one with no road link to any supply would be scored on its own listings over its own adults. The six states that had left ZIPs out (LA, WV, NC, SC, VA, MD) were rerun. Downloads start at a random moment within 5 minutes. Since 2026-11-19 they read the repo's own mirror first (since 2026-12-02 through `gh release download` with the workflow's `GH_TOKEN`, because the repository is private and the public download link needs a login): `osm-mirror.yml` copies every state extract (plus DC and Puerto Rico) from Geofabrik one at a time into the release `osm-extracts`, because Geofabrik refused runners for 30 minutes at a time and the France mirror's paths 404'd; Geofabrik is the fallback. Rerun the mirror before a new round of state runs if the extracts are stale. The workflow's apt installs retry (`Acquire::Retries=8`). It adds 16 GB of swap on `/mnt` first: Texas's region ran out of memory (exit 137) building the walking graph on 2026-11-23. Run at most about 6 states at once. All 50 states, DC and Puerto Rico were rerun and applied 2026-11-23/24 with site-weighted clinicians, drives from population-weighted ZIP centres and travel burden measured to practice pins (California and Illinois for the first time, Puerto Rico new); the report push retries when runs finish together. **People without a car** (2026-11-19, the user's choice, option 3 of three: walking scored, a car-time slowdown as a sensitivity check): the job also builds an OSRM foot graph (port 5001) and exports each ZIP's share of households with no vehicle (`census_acs_zcta.signals.no_vehicle`, ACS B25044); `e2sfcaMulti` in `scripts/lib/e2sfca.mjs` (Mao & Nekorchuk 2013) splits each ZIP's adults into a car group (drive times) and a no-car group (walking times, the same catchment edge in minutes, walking inside a ZIP half the walk to its nearest neighbour, 5 to 20 minutes), both competing for the same supply; the stored `per_1k` is that combined figure. `SLOWDOWN` (2.5x the drive) is computed beside it and reported (rank agreement with walking), never stored. A ZIP with no Census vehicle figure is scored as all-car and counted in the report. Households are applied to adults (no ZCTA table gives vehicles per adult). The report's "People without a car" section gives rank agreement with car-only, ZIPs moved 15+ and the most worsened ZIPs per specialty. States applied before this hold car-only figures until rerun. **Tiers mode** (`mode: tiers`, 2026-12-17, the user's go-ahead after an evidence brief on observed travel; dry run only): `scripts/access-tiers.mjs` (called from `access-dry-run.mjs` once the matrices exist, which then exits) scores every specialty with `TIER_MINUTES` (urban / rural edges in `scripts/lib/e2sfca.mjs`; rural = the ZIP's main county is Micro, Rural or CEAC in the HSD file; unknown keeps the urban edge; home health and hospice keep today's single edge, `SERVICE_AREA`) through `e2sfcaVar` (typed-array multi-mode E2SFCA with an edge per population ZIP; equal edges match `e2sfcaMulti` exactly, tested), beside today's single edge on the same region, and back-tests primary care only against `county_preventable_stays` over a grid of single and two-tier edges (raw and partial Spearman: log adults, income, share 65+, drive minutes to the nearest Medicare hospital; chosen on half A of counties by FIPS hash, read on half B). `scripts/backtest-scope.mjs` (local, no database) writes `supabase/reference/access-tiers/backtest-scope.md` from `market-model.js`'s tables: which access and need weights and unvalidated flags rest on preventable stays, and what a primary-care-only rule would make them (proposal only). Its report goes to `supabase/reference/access-tiers/<state>-tiers.md`, never to `access-e2sfca/` (the figure sheet hashes those). **`mode: tiered_apply`** (2026-12-21, the user's go-ahead after the Tennessee, Montana and New Jersey tiers runs; at most the same input box as tiers): `tieredLoad` in `access-tiers.mjs` stores every focus ZIP x specialty in `access_e2sfca` like apply (one transaction, the state's rows replaced, count checked, at least `MIN_ROWS`), but `ADOPTED_TIERS` (`scripts/lib/e2sfca.mjs`: primary care, mental health, orthopedics, cardiology, rheumatology, neurology; their `TIER_MINUTES` pair is 'evidence'; oncology left out, its rural edge outruns the region) use the urban and rural cut-offs (`liveEdges`) and every other specialty today's single one; `catchment_minutes` is each ZIP's own edge. Its report is `access-tiers/<state>-applied.md`; it writes no `access-e2sfca/` report and leaves `zip_drive_minutes` alone. `TRAVEL_TIERS` in `market-model.js` mirrors the six (tested); the e2sfca evidence carries `cutoff_basis` (`observed_travel` or `fixed`) and Insights says the rural cut-off is from observed travel, not outcome-tested. States not yet rerun keep single-cut-off rows. Pass a box about 120 miles past the state so 180-minute rural oncology edges are not cut off; the report counts ZIPs whose catchment still reaches the edge. **Transit pilot** (input `transit`, 2026-11-25, the user's ask; dry run only, refused with apply): `scripts/access-transit.py` takes every GTFS feed the Mobility Database catalog lists inside the box (no key; feeds wider than 6 degrees, such as intercity coaches, left out), routes ZIP centre pairs with r5py (transit plus walking, median over 10:00 to 11:00 on the next Wednesday, 120 minutes at most), and the no-car group takes the faster of walking and transit; the report `<label>-transit-pilot-dry-run.md` adds "Public transit pilot" (rank agreement with walking and with car-only, ZIPs moved 15+, most improved). Not stored. Pilot metros: New York, Chicago, Washington, Boston, Philadelphia; all five ran 2026-11-25 (validation doc 2.4). Each feed is test-loaded alone with R5's GTFS loader before the network is built (a DC feed crashed the build without naming itself).
- **Export listings by state** (`state-listings-export.yml`, manual, read only, 2026-11-17): for each state in `states` (default `TN AR MS AL`), `<ST>-all-listings.csv` (every `clinics` and `provider_individuals` row: type, NPI, name, taxonomy, address, phone, `fax`, `fax_via_org`, `fax_via_org_name`, `fax_via_org_npi`) and `<ST>-with-fax.csv` (only rows with either fax), zipped as a 7-day artifact and, with `push_branch` (tmp/ only), an orphan branch; delete it after use.
- **Clinician status** (`dac-load.yml`, manual, `scripts/dac-load.sh` / `dac-load.mjs`, helpers `scripts/lib/dac.mjs`; 2026-11-19, step 1 of the scoring upgrade, the user's choices): CMS's Doctors and Clinicians file (Provider Data Catalog `mj5m-pzi6`, about 3.6M rows, 1.64M NPIs; Medicare-enrolled clinicians only, so absence never means inactive) folded to one row per NPI into `clinician_status` (migration 051: `grad_year`, `telehealth`, `sites`, `org_pac_ids`, `cms_specialty`, `release_date`). Supply weight at the main address is 1 for one site and 0.6 (`MAIN_SHARE`) for several, sites the larger of the file's practice addresses and NPPES's (1 + `clinic_secondary_locations` rows), applied to everyone (revised the same day from an even `1 / sites` split, which cut Medicare-heavy specialties 25 to 35%, after the research brief's Badinski et al. finding that a physician's main region carries over 80% of their Medicare work); graduation year is used in the score and shown on the provider side only ("graduated 35+ years ago", a supply-at-risk figure, never a discount and never on the patient side). `dry_run` writes `supabase/reference/clinician-status-dry-run.md` (per scored specialty: listings, after the split, share in the file, share 35+ years out); `apply` runs 051 and 052 and replaces both tables in one transaction, refusing under 1.2M NPIs. Applied 2026-11-19: 1,640,076 clinicians. Migration 052 (applied the same day, 1,273,119 weights): `clinician_weight` (only NPIs whose weight is below 1) and the view `provider_individuals_weighted` (security invoker, `w` defaulting to 1); market-score reads individuals through the view (the default since 2026-11-24), and `MarketModel` sums `w` for the per-1,000 rate (`evidence.access.weighted_clinicians`). **Switch-over (step 10, 2026-11-23, the user's go-ahead):** the benchmark builder reads `clinician_weight` (keyset on npi; the view has no `state`, which state density needs) and stores `rate_per_1k_weighted` / `clinicians_weighted` beside `rate_per_1k` (row counts unchanged); `access-dry-run.sh` counts clinicians by `sum(w)` and takes the weighted national rate (`WEIGHTED=1`, the default; `WEIGHTED=0` reproduces the old run). market-score switched to the weighted pair on 2026-11-24, once every state and Puerto Rico had been rerun weighted (52 drive-time runs, 2026-11-23/24): individuals come from `provider_individuals_weighted` and the specialty benchmark's `rate_per_1k` is replaced by `rate_per_1k_weighted`, so local and national counts stay like for like; `?weighted=0` reproduces the plain counts. `weight-compare.yml` (read only, `scripts/live/weight-compare.mjs`) shows the 10-mile supply rate before and after for chosen ZIPs.
- **Back-test need score** (`backtest-entry.yml`, manual, read only, `scripts/backtest-entry.sh` / `backtest-entry.mjs`, parser `scripts/backtest-nppes.mjs`; 2026-11-19, the user's choice: new clinician entry as the outcome, HPSA as the comparison): every ZIP with 1,000+ adults is scored as of the end of 2020 with `MarketModel.score` (need from today's PLACES, no age mix; access from NPIs enumerated by 2020 in the 10-mile catchment, both tables), "patients need care here" = mean of need and access, against NPI-1 clinicians enumerated 2021 to 2025 per 1,000 catchment adults; HPSA (county by HUD's main county and the specialty's discipline, 0 for a matched county with none) on the same ZIPs. Spearman per specialty, top vs bottom fifth. Limits stated in the report: deactivated NPIs carry no address so 2020 supply is survivors at today's address; entry is where clinicians start, which follows jobs and training. Report `supabase/reference/backtest-entry.md`, per-ZIP CSV as an artifact. Since 2026-11-25 section 4 adds 95% intervals (Bonett-Wright), p-values (t approximation), a paired bootstrap of score minus HPSA over the same counties, partial Spearman controlling for county adults, income and share 65+, and a county holdout (FIPS hash halves) for the weight and caution rules; payer yield, the insured-rate factor and HPSA are compared on the same ZIPs (`scripts/lib/stats.mjs`; numbers also in `backtest-entry-stats.json`). **First run (2026-11-19): the need score ran -0.3 to -0.7 against entry (access alone to -0.9) while HPSA ran +0.05 to +0.29: new clinicians went where supply was already dense, so entry measures where the market sends clinicians, not need.** Redirected the same day (the user's go-ahead): "patients need care here" (need + access, today's supply via `run(input, {supply: 'all'})`) is tested against county outcomes from `cms_county_utilization` (`outcomes()`: preventable hospital stays from `county_preventable_stays` (County Health Rankings, since 2026-11-20; CMS's county PQI rates are NA), ER visits per 1,000, readmission rate; county score = adult-weighted mean of its ZIPs by HUD main county; at least 30 counties or no figure), and "a practice can make it here" (pay from ACS insured rate 70% and median income 30% as within-state percentiles, plus competition) is tested against 2021 to 2025 entry. HPSA gets both tests on the same counties and ZIPs; the first finding stays in the report as section 3. **Payer yield dry run (2026-11-20, the user's go-ahead):** section 2 also tests `payerYield` (Census coverage counts weighted by published payment levels relative to Medicare: commercial 1.43, Medicare 1.0, Medicaid 0.72, uninsured 0; averaged over coverage counts since types overlap, times the insured share), as 70% yield and 30% income percentiles in the state, beside the live pay factor. Result (2026-11-20): yield beat the insured rate in all 40 specialties (e.g. therapy 0.21 to 0.30, primary care 0.06 to 0.12, GI top-vs-bottom fifth 1.04x to 1.37x); made live the same day. Per specialty is in dry run (2026-11-24): `MarketModel.payerYieldAge(covAge, label)` builds the yield from `signals.cov_age`, each band weighted by its people and tilted by the specialty's `PROFILES` age measures (`ageTilt`: 1 + 4 x the weight, that band alone at weight 1); section 2b of the back-test compares it with the one-figure yield on the same ZIPs; nothing live reads it. **Result (2026-11-24): it beat the one-figure yield in no specialty** (equal in about half, lower in the rest: urology 0.06 to 0.04, home health 0.04 to 0.02, nursing homes 0.07 to 0.00, hospice 0.06 to -0.05; 65+ coverage is nearly all Medicare, so tilting toward it removes the commercial signal that predicts entry), so the live score keeps the one-figure yield; `signals.cov_age` stays loaded and no local Medicare price index (pay is ranked within the state, which cancels most of Medicare's geographic adjustment).
- **Preventable hospital stays** (`chr-preventable-stays.yml`, manual, `scripts/import-chr.sh` / `import-chr.mjs`; 2026-11-20): `cms_county_utilization`'s 21 `*_admits_*` columns are empty, and CMS's Medicare Geographic Variation file (the layout they were made from) publishes those county rates as "NA" for every county and year 2014 to 2024 (checked 2026-11-20), so a CMS import was built, dry-run and removed. This job instead reads County Health Rankings' analytic CSV (the newest `analytic_data<year>[_vN].csv` that answers; two header rows, columns found by code `fipscode`, `year`, `v005_rawvalue`, else by name), keeps county rows (FIPS not ending 000) with a rate, and loads `county_preventable_stays` (055: fips, rate per 100,000 Medicare enrollees, release year; public read). `dry_run` (default) stages and rolls back; `apply` runs 055 and replaces the table in one transaction, refusing under 2,500 counties. Report `supabase/reference/chr-preventable-stays.md`. The back-test reads it as its strongest outcome.
- **Doctor address lookup** (`doctor-lookup.yml`, manual, read only, `scripts/live/doctor-lookup.mjs`, 2026-11-20, the user's report that searched doctors show in states they left years ago): names in, every matching `provider_individuals` row out, beside the live NPPES record (`last_updated`), CMS Doctors and Clinicians (`mj5m-pzi6` datastore by NPI) and the newest Medicare by-provider file (data API by NPI). Job log only; named people are never committed. Our NPPES copy is current (full November 2026 file plus weekly files), so a stale address is NPPES's own: clinicians rarely update it.
- **Clinician address check** (`address-check.yml`, manual, read only, `scripts/address-check.mjs`, 2026-11-20, the user's go-ahead after checking three named clinicians: two had moved state, Yunus New Orleans to Mobile AL, Khan Charlotte to Jersey City NJ, and the third's NPPES record was last updated in 2007): every `provider_individuals` row's state and ZIP against CMS Doctors and Clinicians (downloaded like `dac-load.mjs`, browser-like User-Agent; CMS's datastore API answered 403 to a plain one), classed confirmed ZIP / same state other ZIP / other state only / other state that NPPES lists as a secondary site / not in the Medicare file (unknown, never inactive). Counts by state and specialty to `supabase/reference/address-check.md`; the per-NPI list is a 7-day artifact; `check_npis` prints named NPIs in the log only. First run (2026-11-20, CMS release 2026-10-30): 973,245 confirmed ZIP, 527,868 same state other ZIP, 119,952 other state only, 18,918 other state NPPES lists as a secondary site, 5,914,377 not in Medicare (78%); both named movers caught. **`mode: apply`, and monthly on the 4th** (the user's choice 2026-11-20: rules 1 to 3), `scripts/address-apply.sh`: migration 056, then `scripts/address-geocode.mjs` (Census exact or the same address written another way, else no pin) and one transaction: both other-state classes are shown at their Medicare address (the one CMS lists most often), the NPPES address and pin kept in `nppes_*`, `address_source = 'medicare'`, `address_checked` = the CMS release; clinicians shown at a Medicare address who no longer qualify get the NPPES address back; `clinician_medicare_sites` is replaced with the same-state-other-ZIP clinicians' other Medicare offices. Refuses under 1,000 or over 300,000 moves, or 5%+ geocoder failures. The check compares the stored NPPES address (`coalesce(nppes_*, ...)`), so a clinician who moves back is restored. The weekly refresh compares NPPES with `nppes_*` for these rows and updates only that copy (`changes` / `rowFor` in `scripts/lib/nppes-refresh.mjs`). The patient sheet shows a moved clinician at the Medicare address with no note about the old one (the user's choice, 2026-11-20) and lists "Also practises at" (both read by NPI, silent on failure). Not done: a "not confirmed recently" label for long-untouched NPPES records with no Medicare presence (needs NPPES's last-update date).
- **Market concentration dry run** **Removed 2026-11-25 (one-off, done; in git history).** (`hhi-dry-run.yml`, manual, read only, no database, `scripts/hhi-dry-run.mjs`, rules in `scripts/lib/hhi.mjs`, 2026-11-20, step 7): per area (ZIP3 lists) and CMS specialty, HHI of clinicians by Medicare group (`org_pac_id`, CMS Doctors and Clinicians) and by health system (the clinician's hospitals in CMS Facility Affiliation `27ea-46a8`, CCN to AHRQ's 2023 hospital linkage; no system falls back to the group, no group is a solo firm). DOJ/FTC 2023 bands. Report `supabase/reference/hhi-dry-run.md`. To be shown as a fact, never scored.
- **Market concentration build** (`hhi-build.yml`, monthly on the 6th as apply, manual `dry_run` / `apply`, `scripts/hhi-build.sh` / `hhi-build.mjs`, 2026-11-20): exports `provider_individuals` npi and code (read only), streams CMS Doctors and Clinicians, and replaces `market_concentration` (migration 057) in one transaction with a count check; refuses under 5,000 cells. Report `supabase/reference/market-concentration.md`.
- **Network adequacy discovery** (`network-adequacy-discover.yml`, manual, read only, `scripts/network-adequacy-discover.py`, 2026-11-22, step 8: a travel-burden check against CMS's Medicare Advantage time and distance standards per specialty and county type): finds the HSD Reference File on CMS's pages (live, else the Internet Archive), records every sheet's header and samples to `supabase/reference/network-adequacy/discovery.md`, and writes the newest file's provider and facility time and distance limits per county (SSA code), county type and CMS specialty code to `time-distance.csv` (facility codes prefixed F). First run (2026-11-22): the 2026 HSD Reference File (updated 2025-12-17) found on CMS's MA applications page. `access-dry-run.mjs` reads it (with `--td`, `--specmap`, `--zipcounty`): per focus ZIP and mapped specialty, drive minutes to the nearest ZIP with a listing against the CMS maximum for the ZIP's main county (HUD `res_ratio`, county name from `medicare_county_enrollment`, matched to the HSD file by state and normalized name because the file keys counties by SSA code with no FIPS; accents and "(formerly ...)" are dropped, and `supabase/reference/network-adequacy/county-aliases.csv` maps Connecticut's 2022 planning regions to the old county holding most of each region's people, since the 2026 HSD file still uses the old counties; before 2026-11-24 those 12 counties went unmatched), reported as "Travel burden against CMS Medicare Advantage limits" plus a per-ZIP CSV; since 2026-11-23 (`--pins`, from `listing_counts_zip`) the drive ends at the practices' own locations (each ZIP's middle of that specialty's pinned listings, the 8 nearest by straight line routed in one request per focus ZIP; a failed request stops the run), falling back to ZIP centres only for a specialty with no pinned listing; 26 scored specialties are paired with a CMS code in the reviewed `supabase/reference/network-adequacy/specialty-map.csv`; a row's `nucc_classifications` narrows the label, so mental health is checked three ways (psychiatry 029, clinical psychology 036, clinical social work 037; the user's choice, 2026-11-22). Not scored.
- **Menopause directory discovery** **Removed 2026-11-25 (one-off, done; in git history).** (`menopause-directory-discover.yml`, manual, read only, `scripts/menopause-directory-discover.sh`, 2026-11-22, the user's ask after hearing menopause care is in demand and often cash pay): NUCC has no menopause code, so certified clinicians (MSCP) are findable only through The Menopause Society's directory. The job records the directory page's form fields, robots.txt and the site's terms to `supabase/reference/menopause/discovery.md`; it runs no search and saves no practitioner. Nothing is loaded without the Society's permission. First run (2026-11-22): the directory page says "Any unauthorized use, including promotional efforts, is strictly prohibited"; robots.txt does not block the page; menopause.org has no terms-of-use page. So patients may be linked to it, and its data waits on written permission. **Menopause demand dry run** (`menopause-demand.yml`, manual, read only, `scripts/menopause-demand.sh` / `.mjs`, rules in `scripts/lib/menopause.mjs`, the user's go-ahead 2026-11-22): per ZIP in one state, women aged 45 to 59 (`census_acs_zcta.age_female` bands 9 to 11) within 10 straight-line miles per clinician within 10 miles, `CORE` (OB-GYN, gynecology, reproductive endocrinology, OB-GYN and women's health NPs, women's health CNS) and `BROAD` (adds family and internal medicine, family and adult health NPs); report `supabase/reference/menopause/<state>-demand.md`. Not scored, not on the site.
- **AHRQ health systems discovery** **Removed 2026-11-25 (one-off, done; in git history).** (`ahrq-discover.yml`, manual, read only, `scripts/ahrq-discover.mjs`, 2026-11-20, step 7 of the research plan: competition as concentration and shared ownership): finds the Compendium files on AHRQ's page (current, 2023, 2022 pages), downloads each CSV (zips unpacked) and writes columns, row counts and samples to `supabase/reference/ahrq/discovery.md`. The parser waits on what it records.
- **Pins outside their ZIP** (`pin-zip-check.yml`, manual, `scripts/pin-zip-check.sh` / `pin-zip-check.py`, 2026-11-24, the user's report that a 38017 search drew listings well away from it, and the user's rules): every pinned row in the three directory tables is tested against its own ZIP's 2020 Census area (full-resolution TIGER ZCTA); more than `MARGIN_MI` (0.5) miles outside counts as away (distance from the pin to the nearest edge); a ZIP with no Census area is not judged. Flagged rows (up to `max_rows`, 60,000, in an order that changes weekly) are geocoded again through `place-unmapped.mjs` (`--misses` lists the Census matches it did not accept). Reworked 2026-11-24 after the first dry run would have unpinned 299 of 300, mostly right addresses with a mistyped ZIP (Collingswood NJ "80108"): a row whose address the Census finds (exact, or the one-word rule) in another ZIP, with the current pin within `KEEP_MI` (0.25) miles of that match, is kept untouched (`keep.csv`); else a new point that passes the same test moves it; else, only when the pin is `UNPIN_MI` (10) or more miles outside its ZIP and outside Minnesota (10,386 flags, a suspected source problem to look at separately), it loses its pin; nearer unconfirmed pins are left alone (the user's choice after the second dry run: 1,071 of 1,381 sampled unpins were addresses the Census could not find, so not evidence the pin was wrong). A dry run samples 2,000; a geocoder outage unpins nothing. **Azure Maps** (2026-11-24, the user's choice after asking for pins where the clinic really is; Microsoft's terms let geocodes be stored while the Azure account is active, unlike Google's 30 days): inputs `use_azure` and `azure_max` (each lookup billed as a Search transaction, 5,000 free a month then $4.50 per 1,000) send what the Census did not place to `scripts/azure-geocode.mjs` (`scripts/lib/azure-geocode.mjs`, secret `AZURE_MAPS_KEY`); only an `Address` result with High confidence, a Good match code (never Ambiguous or UpHierarchy), a Rooftop or Parcel point and the same house number counts; a building it finds (in the listing's own ZIP, or in another ZIP) moves the pin there when it lies within `AZURE_NEAR_MI` (10) miles of the listing's own ZIP area (the user's rule after the first Azure dry run left 468 buildings in another ZIP and 567 just outside the Census outline unmoved; the keep rule runs first, so a pin already on the building is not rewritten). Over 5% failed requests leaves those rows alone. Tested by `scripts/test-azure-geocode.mjs` (12). `apply` writes in one transaction only to rows still at the flagged point (secondary rows get `geocode_precision` `address` or null) and refuses over 600,000 flagged. `dry_run` flags everything, re-geocodes a sample of 300 and writes nothing. Report `supabase/reference/pin-zip-check.md` (counts by distance, table and state; the `example_zip` input's flagged listings); per-row lists are a 7-day artifact.
- **Validation results** (`docs/validation_results.md`, 2026-11-25, the user's ask for figures citable in a CMS comment and an immigration petition): every number copied from a committed report or computed by `scripts/validation-summary.mjs` (reads only the 52 `access-e2sfca/*-dry-run.md` files: per-specialty range and ZIP-weighted mean of state rhos, summed Medicare Advantage time-limit counts). Since 2026-11-25 it also carries the back-test's intervals, controls and holdout (`backtest-entry.md` section 4), the national rho and weighting crossings (`access-national.md`), moves by state and specialty, and the billing check (`moved-billing.md`, flagged as not a fair test: 2024 billing predates the 2026 moves); the outcome data years come from `outcome-years.md`. Keep it in step when a report it cites is rerun.
- **Drive time vs radius, national** (`access-national.yml`, manual, read only, `scripts/access-national.sh` / `.mjs`, 2026-11-25): one Spearman rho per scored specialty over every ZIP between the stored drive-time access (`access_e2sfca`, weighted rate) and the 10-mile count (crudeRatio's rule, site-weighted supply, weighted rate), with a 95% CI; and per specialty how many ZIPs' 10-mile rate crosses the national rate when site weighting is switched on (plain supply vs plain rate before, weighted vs weighted after). Report `supabase/reference/access-national.md`.
- **Outcome data years** (`outcome-years.yml`, manual, read only, `scripts/outcome-years.sh`, 2026-11-25): per county, the newest `cms_county_utilization` year with an ER and with a readmission figure (the back-test's own selection), every year present, and `county_preventable_stays` by CHR release year. Report `supabase/reference/outcome-years.md`.
- **Moved clinicians billing check** (`moved-billing.yml`, manual, read only, `scripts/moved-billing.sh` / `.mjs`, 2026-11-25): the clinicians shown at a Medicare address (`address_source = 'medicare'`) looked up in the newest Medicare by-provider file (one practice address per NPI); counts billing at the new address, the old NPPES one, both or neither, by ZIP and by state. Report `supabase/reference/moved-billing.md`.
- **Export unplaced listings** (`unplaced-export.yml`, manual, read only,
  2026-11-04): every row with a null latitude or longitude in the three
  directory tables as one CSV of public NPPES fields (table, NPI or parent
  NPI, name, taxonomy, address, city, state, ZIP, phone), a 7-day artifact
  and, with `push_branch` (tmp/ only), an orphan branch; delete it after use.
- **NAD dry run** (`nad-dry-run.yml`, manual, read only, `scripts/nad-dry-run.sh`;
  2026-11-04, the user's choice of a free, storable source for the ~148,000
  listings the Census cannot place; Google was ruled out because its terms
  allow keeping Geocoding coordinates for 30 days only): exports every
  listing with no pin and a 3,000-row sample of refresh-placed clinicians,
  downloads USDOT's National Address Database text zip
  (data.transportation.gov `fc2s-wawr`, input `nad_url` overrides), streams it
  once through DuckDB keeping only rows at our (ZIP, house number) pairs
  (`scripts/nad-candidates.py`: columns found by name, every column text so
  ZIPs keep leading zeros; a missing essential column stops the run and
  prints the header), then matches in Node (`scripts/lib/nad-match.mjs`:
  same ZIP, same house number, street equal or one of `censusNearExact`'s
  one-word differences; several points within 100 m are one place, farther
  apart a tie). States USDOT does not mark public domain (HI, MI, NH, OR) are
  counted and left out; partly public ones (CO, IL, KS, MD, MN, ND, SC, SD)
  are reported apart. The report (`supabase/reference/nad-dry-run.md`) gives
  would-be-placed counts by table, state and NAD `Placement`, and the
  distance between NAD points and the sample's Census pins. First dry run
  (2026-11-04, NAD release 24): 45,020 of 144,896 would be placed (36,910
  in wholly public states); Florida, Nevada and Mississippi have almost no
  NAD rows, California and Pennsylvania few; NAD points sat a median 73 m
  from the Census's interpolated pins. **`mode: apply`** (2026-11-05, the
  user's go-ahead for the wholly public states): reruns the whole dry run,
  then in one transaction writes only `applicable()` matches (placed, a
  state neither `NOT_PUBLIC` nor `PARTLY_PUBLIC`), only to rows whose
  latitude and longitude are both still null and whose address and ZIP equal
  the exported ones, and only when the point is within `FAR_MILES` (25) of
  the ZIP's `cdc_places` centre; at most `MAX_WRITE` (60,000). Secondary rows
  get `geocode_precision = 'nad'` (the other two tables have no provenance
  column), so `supabase/reference/nad-applied.csv` (table, key, point, date
  applied; each run adds to it, never replaces it) is the record of what NAD
  placed; counts in `nad-apply.md`. The SQL was checked on
  a local Postgres 16.
  First apply (2026-11-05): 36,471 written (30,604 clinicians, 5,867
  organizations), 42 refused as far from their ZIP. **County check
  (2026-11-06):** in the partly public states `applicable()` also needs the
  match's NAD county (`county` column, one county across its points, else
  none) on `supabase/reference/nad-public-counties.csv`, built by
  `scripts/build-nad-counties.mjs` (CI runs `--check`) from USDOT's NAD
  County Participation Status layer (`nad-status/county-status-2.jsonl`;
  codes: 10 in the NAD, 20 awaiting, 30 no statewide data, 40 not in public
  domain). A county is public only when every piece is 10; any 40 piece makes
  it not public (six South Dakota counties are split, Minnehaha and Lincoln
  among them). Result: CO 45 public of 64, IL 100 of 102, KS 81 of 105, MD
  22 of 23, MN 53 of 87, ND 53 of 53, SC 2 of 46, SD 1 of 66. Oregon is all
  10 in that layer though USDOT's state note flags it; it stays in
  `NOT_PUBLIC` until the user decides. The 8.5 GB download resumes after a
  reset (`curl -C -`, six tries, then `unzip -t`); the first county-check
  apply lost its connection 13 minutes in and wrote nothing. The rerun
  (2026-11-06) wrote 7,745 (1,338 organizations, 6,407 clinicians): IL 2,054,
  MN 1,870, MD 1,670 of 1,840, CO 1,098, KS 557, ND 408, SC 89, SD 1 of 61;
  44 refused as far from their ZIP. The status layer's `NAME` is
  "Baltimore" for both Baltimore County and Baltimore city, so the list is
  keyed on `NAMELSAD` ("Baltimore city" becomes `BALTIMORE CITY`; both are
  10), which changed no other entry (2026-11-06, the user's go-ahead). The
  report's county table now names the NAD counties it holds back per state. Its
  apply wrote the 170 Maryland rows (48 organizations, 122 clinicians); what
  the NAD can still place but may not is South Dakota's split counties
  (Minnehaha 28, Lincoln 25) and Union (7), plus the same 44 points each run
  refuses as more than 25 miles from their ZIP. A rerun on 2026-11-22 (71,883 unpinned, including the clinicians moved to their Medicare address) wrote 9,834 (8,626 clinicians, 316 organizations, 892 secondary; 46 refused as far). After it, 99,425 listings
  have no pin; the user is taking the rest to another geocoder.
- **ArcGIS points apply** **Removed 2026-11-25 (one-off, done; in git history).** (`arcgis-apply.yml`, manual, `scripts/arcgis-check.py`,
  `scripts/arcgis-apply.sh`, 2026-11-07): the user geocoded the 81,033
  unplaced listings that have a house number (no military mail codes) with
  ArcGIS's **keyless** World Geocoding Service on their own machine and chose
  to load the results **without an Esri storage licence** (Esri's terms allow
  storing only `forStorage=true` requests made with a key; the user was told
  and decided). Claude kept only `PointAddress`, `Subaddress` and
  `StreetAddress` matches with score 90+ whose ArcGIS `Postal` equals the
  listing's ZIP and that are not 25+ miles from the rest of their ZIP: 71,085
  rows (60,105 clinicians, 10,966 organizations, 14 secondary). Points shared
  by many listings were checked: every one holds a single house number
  (hospitals and medical buildings). The rows travel as
  `arcgis-load.csv.gz` on a `tmp/` branch (delete after use with
  `tmp-branch-cleanup.yml`). `mode: check` (default, read only) reports
  whether sampled points lie inside the listing's 2020 ZCTA (Census
  geographies by coordinates), their distance to the Census geocoder's point
  for the same address, and every row's distance to its ZIP's `cdc_places`
  centre, to `supabase/reference/arcgis-check.md`. `dry_run` / `apply` write,
  in one transaction, only rows whose latitude and longitude are both null
  and whose address and ZIP are unchanged, within `FAR_MILES` (25) of the
  ZIP's centre (secondary rows get `geocode_precision = 'arcgis'`, matched on
  parent NPI, address with `address2`, and ZIP). The record
  `supabase/reference/arcgis-applied.csv` names rows and match types only,
  never coordinates; counts in `arcgis-apply.md`. Check (2026-11-07):
  inside the listing's ZCTA for 91.8% of sampled Subaddress, 87.8%
  PointAddress and 73.8% StreetAddress points (most building-level misses
  are institutions with their own ZIP, such as Mayo's 55905, that the Census
  maps into a neighbour); a median 99 m from the Census's fuzzy match for the
  same address; median 1.6 miles from the ZIP centre. By the user's choice
  only PointAddress and Subaddress were loaded (2026-11-08): 66,371 written
  (56,144 clinicians, 10,222 organizations, 5 secondary), 109 refused as more
  than 25 miles from the ZIP centre. The 14,662 of the user's 81,033 not
  loaded (5,254 ZIP, street, landmark or town matches, 5,247 StreetAddress,
  3,837 in another ZIP, 133 score under 90, 120 far, 71 no match) went back
  to the user as a CSV with reasons. About 33,000 listings still have no pin. **Strict cut (2026-11-08, the user's request: "only the ones which are actually the locations")**: `arcgis-apply.yml` modes `strict_dry_run` / `strict_apply` run `scripts/arcgis-revert.sh` over `arcgis-loaded.csv.gz` (the loaded rows with their points and score, on a `tmp/` branch): `scripts/arcgis-strict.py` keeps a point only when the score is 100 and it lies inside the full-resolution TIGER 2020 ZCTA of the listing's own ZIP (no tolerance; a ZIP with no ZCTA cannot be confirmed and fails); failing rows go back to null in one transaction only while they still hold the loaded point (within 1e-7 degrees, since `clinics` stores numeric(10,8)), secondary rows lose `geocode_precision = 'arcgis'`; the keys leave `arcgis-applied.csv` and go to `arcgis-reverted.csv` (table, key, reason), counts in `arcgis-revert.md`. SQL checked on a local Postgres 16. Applied 2026-11-08: 53,322 kept, 13,049 set back (score under 100 7,267, outside own ZIP area 4,456, ZIP with no ZCTA 1,326; 1,745 organizations, 11,299 clinicians, 5 secondary), all still holding the loaded point; they went back to the user in the review CSV. About 46,000 listings have no pin. **Hospital distance check (2026-11-10, the user's go-ahead)**: modes `anchor_dry_run` / `anchor_apply` run `scripts/arcgis-anchor.sh` over `arcgis-noarea.csv.gz` (the 1,326 taken back for a ZIP with no ZCTA, on a `tmp/` branch): it reads every pinned listing in those ZIPs (read only), and `scripts/arcgis-anchor.mjs` puts a point back only when a pin at the same street address in the same ZIP (suite dropped, words spelled alike through `streetOnly` / `streetParts` from `geocode-batch.mjs`) sits on a point no other address shares (so a ZIP centre cannot vouch) and the ArcGIS point is within `MAX_M` (150) m of it. The write goes through `arcgis-apply.sh` (`LOAD_FILE`, `REPORT`), so the same guards apply; re-placed keys rejoin `arcgis-applied.csv` and leave `arcgis-reverted.csv`; counts in `arcgis-anchor.md`. Dry run 2026-11-10: 155 of 1,326 within 150 m (median 0 m: the anchors were almost all the national load's own ArcGIS pins, so agreement, not an independent source), 1,116 with no other pin at the address, 55 farther; **the user chose to leave all 1,326 off the map** (they stay in the review CSV). Not applied.
- **Overture addresses dry run** **Removed 2026-11-25 (one-off, done; in git history).** (`overture-dry-run.yml`, manual, read only, `scripts/overture-dry-run.sh`, 2026-11-10, the user's ask for other free sources after the Census pass of 2026-11-10 placed 2,230 of 46,103 and left about 43,900): exports every listing with no pin, reads the Overture Maps addresses theme from its public S3 bucket with DuckDB (`scripts/overture-candidates.py`: newest release found with `aws s3 ls --no-sign-request`, US rows at our (ZIP, house number) pairs, the point taken from the row's bbox, `placement` = source dataset and licence), matches with `nad-match.mjs`'s `matchOne` (`scripts/overture-dry-run.mjs`) and writes `supabase/reference/overture-dry-run.md` by state and by source and licence. Overture folds in the NAD, so its NAD rows in `NOT_PUBLIC` / non-public counties carry the same limits; there is no apply mode, and a licence is checked per source before one is written. The dev container cannot reach S3, so it runs in Actions. Result (2026-11-10, release 2026-10-21.0): 740 of 43,873 would be placed (17,012 no house number, 17,632 nothing at that number in the ZIP, 8,338 another street, 151 ties), mostly Florida and California county sources, several marked `LicenseRef-Proprietary` (Orange FL 98, Los Angeles 59, Palm Beach 22, Oregon statewide 12); nothing loaded.
- **Nominatim sample test** **Removed 2026-11-25 (one-off, done; in git history).** The workflow only; `scripts/nominatim-sample.mjs` stays, since the daily pass imports its matcher. (`nominatim-sample.yml`, manual, read only, `scripts/nominatim-sample.mjs`, 2026-11-10, the user's ask): a sample of unpinned listings (`nominatim-sample.csv.gz` on a `tmp/` branch, with the ArcGIS point where one exists) sent to the public Nominatim server one request a second (its usage policy; a generic User-Agent naming the repo, never an email), at most 2,000. A building match needs an OpenStreetMap object (`osm_id`, so not a TIGER range estimate) whose own house number and ZIP equal the listing's. No database access, no coordinates kept; counts and the distance to the ArcGIS points go to `supabase/reference/nominatim-sample.md`. Result (2026-11-10): 132 of 500 building matches (49 hospitals, 28 place/house, 14 libraries), 239 no result, 53 another ZIP; median 121 m from the ArcGIS point, 41 within 50 m.
- **Nominatim pass** (`nominatim-run.yml`, manual; daily 03:17 UTC until 2026-12-15, when the schedule was removed because the pass had finished on 2026-11-17, `scripts/nominatim-run.mjs`, 2026-11-10, the user's go-ahead: "run the full set in daily batches and pin only where the two sources agree within 50 m; nothing written until the final count"): input `nominatim-input.csv.gz` on `tmp/nominatim-input` (17,119 unpinned clinics and clinicians whose ArcGIS match was PointAddress or Subaddress, with that point; **do not run `tmp-branch-cleanup.yml` until the pass is finished**, it deletes every `tmp/` branch; with the branch gone the job is a quiet success). Each run checks the next `batch` (3,000, at most 5,000) not yet in `supabase/reference/nominatim-run/results.csv` (table, NPI, result, OSM kind and type, metres from the ArcGIS point, and the OSM point only when within 50 m; ODbL, no ArcGIS coordinates), saves every 250, stops a batch after 10 refusals in a row or 200 failures, and rewrites `latest.md` with the counts, including agreement that leaves out `place/house` on a way (possibly a street-range estimate). Final count (2026-11-17): 17,119 checked, 5,751 with the same house number and ZIP, 1,811 within 50 m of the ArcGIS point. **Apply** (`nominatim-apply.yml`, manual `dry_run` / `apply`, `scripts/nominatim-apply.sh`, picker `scripts/nominatim-pick.py`; 2026-12-15, the user's rule): only matches within 50 m whose OSM object is a healthcare place (`amenity/hospital`, `clinic`, `doctors`, `dentist`, `pharmacy`, `building/hospital`, `office/healthcare`, `shop/chemist`, any `healthcare/*`) or a plain building (`building/yes`, `commercial`, `office`, `retail`): 1,166 of the 1,811; lawyers, restaurants, post offices, libraries, schools, universities, homes and bare `place/house` points are left out. One transaction writes only rows whose latitude and longitude are both still null and whose point is within `FAR_MILES` (25) of their ZIP's `zip_geo` centre; `dry_run` rolls back. Report `nominatim-run/apply.md`; `nominatim-run/applied.csv` records table, NPI and OSM kind (never coordinates). SQL checked on a local Postgres 16; `scripts/test-nominatim-pick.py` (30) in CI. **Applied 2026-12-15** (dry run, then apply, the user's go-ahead): 979 pinned (61 organizations, 918 clinicians); of the 1,166, 148 had been pinned since the pass, 36 were over 25 miles from their ZIP and 3 had left the directory.
- **NAD status discovery** (`nad-status-discover.yml`, manual, read only,
  `scripts/nad-status-discover.sh`, 2026-11-06): the county check for the
  partly public states starts here. Saves the text of USDOT's NAD pages (live,
  else the Internet Archive's latest copy: transportation.gov answers 403 to
  Actions), ArcGIS Online's items about the NAD (`arcgis-items.tsv`), and
  USDOT's own status layers: `NAD_County_Participation_Status` (owner
  `jason.ford_usdot`) and the layers of the "NAD Coverage & Data
  Currentness" web map (fields, counts, and rows when a layer holds at most
  20,000). A keyword filter over the search results was tried first and
  pulled in unrelated "public schools" layers, so the services are named to `supabase/reference/nad-status/`.
  `National_Address_Database_WFL1` is not a status map: three hexbin
  density layers and the address points (layer 3, millions of rows; the
  first run paged it until the job timed out), so only its fields are kept.
  The dev container cannot reach transportation.gov or arcgis.com, so it
  runs in Actions.
- **Hospital campus candidates** (`hospital-campus-candidates.yml`, manual, read
  only, `scripts/hospital-campus-candidates.sh`): one query lists street
  addresses where an organization named hospital or medical center is listed
  under a code outside the hospitals door and no hospital-coded listing sits
  within about 200 m, with how many clinicians list the same address, to
  `supabase/reference/hospital-campus-candidates.csv` / `.md` for review. One
  query, no temp tables (a read-only transaction refuses them; found on a
  local Postgres first).
  Step `parents` (2026-11-03, `scripts/hospital-campus-parents.sh`) reads
  `supabase/reference/hospital-campus-shortlist.csv` (165 rows: a hospital-named
  organization, a hospital department code there, 50+ clinicians at the
  address) and writes `hospital-campus-parents.csv`: every hospital-coded
  organization within about 20 miles of each, nearest first, to find the NPI
  a campus bills under. Still read only; rows reach the campus list by hand. Step `lookup` (input
  `npis`) prints what `clinics`, `provider_individuals` and
  `clinic_secondary_locations` hold for those NPIs (npi columns are text).
  First review, 2026-11-03 (`hospital-campus-review.md`): three added (Via
  Christi St. Joseph, LBJ, Kaiser Ontario); a campus with a hospital-coded
  **secondary location** at its address is already findable and is not a gap.
- **Schema snapshot** (`schema-snapshot.yml`, weekly Mondays): see Supabase
  schema. It commits to `main` itself (`[skip netlify]`); those bot commits
  and `nppes-refresh.yml`'s are the exceptions to the README-per-push rule.
- **Taxonomy inventory** (`taxonomy-inventory.yml`, manual only,
  `scripts/taxonomy-inventory.sh`): one read-only GROUP BY over `clinics`,
  `provider_individuals` and `clinic_secondary_locations` (session forced
  `default_transaction_read_only`), written with the newest NUCC CSV (link
  scraped from nucc.org, highest version) to `supabase/reference/`. Commits to
  `main` like the snapshot. It also fetches the CMS taxonomy crosswalk (a
  warning, not a failure, if CMS is down) and rebuilds `taxonomy-map.js`, so a
  new NUCC release flows through. Until the backfill runs, the directory tables
  store taxonomy **names only**.
- **Taxonomy backfill** **Removed 2026-11-25 (one-off, done; in git history).** The weekly NPPES refresh writes codes for new and changed rows. (`taxonomy-backfill.yml`, manual only): see NUCC
  codes. Inputs `mode` (`dry_run` / `apply`), `disk_free_gb`, `nppes_url`.
  Commits `taxonomy-backfill-summary.md` and `taxonomy-exceptions.csv` (capped
  at 200,000 rows). The NPPES file is about 1 GB zipped, 9M rows; NPPES_MIN_ROWS
  exists only for tests.
- **Organization phone backfill** **Removed 2026-11-25 (one-off, done; in git history).** The weekly NPPES refresh keeps phones current; `scripts/lib/phones.mjs` (the fax backfill uses it) and `scripts/lib/nppes-api-phones.mjs` (the refresh's API crawler and pacer) stay, tested. (`org-phone-backfill.yml`, manual,
  `scripts/org-phone-backfill.sh`, parser `scripts/nppes-phones.mjs`, rules
  in `scripts/lib/phones.mjs`): `dry_run` / `apply` with `disk_free_gb`,
  the taxonomy backfill's pattern (size check, NPPES download, per-prefix
  batches with VACUUM, rerun resumes). Only active NPI-2 rows with a
  plausible 10-digit US number; a row NPPES has no phone for is left alone.
  Summary to `supabase/reference/org-phone-backfill-summary.md`.
  Both NPPES jobs find the monthly file through `scripts/lib/nppes-url.sh`
  (the page link, else the standard names for the last three months, each
  checked with a one-byte ranged GET whose status is logged; the page's text
  is printed when it has no link); an empty `grep` under `pipefail` once
  ended the phone job's dry run silently, and the next run got a 2,642-byte
  page with no links (2026-10-24). Its text read "This site will be down for
  maintenance until further notice", and every monthly file, September's
  included (the taxonomy backfill used it on 2026-10-09), returned 404.
  So `source: api` (the user's choice, 2026-10-24) reads the NPI Registry API
  ZIP by ZIP instead (`scripts/nppes-phones-api.mjs`, rules in
  `scripts/lib/nppes-api-phones.mjs`): every ZIP `clinics` lists, biggest
  first, `enumeration_type=NPI-2`, `address_purpose=PRIMARY` (LOCATION if the
  API refuses it), six in flight with retries; the LOCATION address's phone.
  **Paced** (`makePacer`): the first full pass ran about 25 requests a second
  and got HTTP 403 for everything after about 1,300 ZIPs (the 150-ZIP sample
  at the same speed had passed), so requests start 4 a second, a 403 or 429
  pauses every worker (60s, growing to 4 min) and halves the pace, 300
  answers in a row earn 25% back (at most 6 a second), and eight pauses with
  no answer between stop the run with what it has (`blocked`).
  One query reaches 1,200 records (limit 200, skip up to 1,000), so a ZIP
  that fills it is split by ZIP+4 range (`761170*`, then `7611701*`) and what
  the directory still lists there is looked up NPI by NPI (40,000 at most).
  An answer with `Errors` (HTTP 200) is a failure; a failed ZIP is listed,
  never read as empty; 20% of the first 200 ZIPs failing ends the run. Same
  `npi,phone` output, so matching and apply are unchanged. A full api dry run
  keeps its phones as a 7-day artifact and `from_run` lets apply reuse them;
  `zip_limit` is a dry-run sample of the largest ZIPs. The container cannot
  reach the API (its proxy refuses `npiregistry.cms.hhs.gov`), so it runs in
  Actions only.
- **Fax number backfill** (`fax-backfill.yml`, manual, `scripts/fax-backfill.sh`,
  parser `scripts/nppes-fax.mjs`, 2026-11-16): the phone backfill's pattern
  (size check, NPPES download, per-prefix batches with VACUUM, rerun
  resumes), but for **two** tables at once, since neither had a fax column:
  `clinics` (NPI-2) and `provider_individuals` (NPI-1). The only fax
  anywhere in the product before this was a live, non-persisted NPI
  Registry API lookup in the dashboard popup (`v2/index.html`). `dry_run` /
  `apply` with `disk_free_gb`; migration 047 adds `fax` to both tables.
  `nppes-fax.mjs` reads both entity types from the monthly file in one pass
  (`npi,entity,fax`), reusing `cleanPhone`/`phoneChanges` from
  `scripts/lib/phones.mjs` (the same 10-digit NANP validation and
  already-right diffing phone uses); `fax-backfill.sh` splits that output
  by entity type and runs `scripts/fax-assign.mjs` once per table before
  staging and batch-updating each. `clinic_secondary_locations` gets no fax
  column, matching how it has no phone column either (a secondary site
  uses its parent NPI's numbers). **Source is the monthly file only, no
  API fallback**: the phone backfill's API crawler
  (`scripts/lib/nppes-api-phones.mjs`) is paced for NPI-2 organizations
  only, and building a second-entity-type crawler for a one-time backfill
  wasn't worth it; if the monthly file site is down, wait for it rather
  than add that. Summary to `supabase/reference/fax-backfill-summary.md`.
  Input `tables` (`both`, `clinics`, `provider_individuals`) limits what
  apply writes and what the disk check budgets: the first dry run
  (2026-11-16, November 2026 file) found faxes for 1,051,651 organizations
  (52.8%) and 2,490,990 clinicians (33.0%), and both tables at once needed
  6.4 GB against 5.9 GB free, so they go one at a time.
  **No PECOS fax** (`pecos-fax-discover.yml`, 2026-11-16; job removed 2026-11-25, finding in `supabase/reference/pecos-fax-discovery.md`): none of CMS's public PECOS files (Public Provider Enrollment, Order and Referring, both reassignment lists) has a fax or phone column; only the Provider of Services file has `FAX_PHNE_NUM`, for facilities only, keyed by CCN.
  **Fax via organization** (`fax-via-org.yml`, dry run only, 2026-11-16, the user's rule): a clinician with no fax may show an organization's fax, labelled with its name, only when Medicare's Revalidation Reassignment List has them billing through a group whose PAC ID the Public Provider Enrollment file ties to that organization's NPI **and** their own NPPES address equals the organization's (ZIP, house number, street; suite ignored; `scripts/lib/fax-via-org.mjs`). Several qualifying organizations with different faxes: none. Never by shared address alone. **Applied 2026-11-16** (`mode: apply`, migration 048: `org_fax`, `org_fax_npi`, `org_fax_name` on `provider_individuals`, and on `clinics` always null so one select list serves both tables): 150,116 clinicians (720,479 reassigned to a faxed organization, 179,070 at its address, 28,954 ambiguous). A rerun replaces the set and clears rows that no longer match or now have their own fax. Shown as "Fax ... via <name>" in the portal (`faxText` / `contactLine`), the dashboard popup and `find_providers` (`fax_via_org`, `fax_via_org_name`, `with_fax.individuals_via_organization`); never presented as the clinician's own. **Applied 2026-11-16**: clinics first, then provider_individuals (1h36m); 1,051,651 of 1,992,043 organizations and 2,490,990 of 7,546,513 clinicians now carry a fax.
- **Taxonomy code indexes** **Removed 2026-11-25 (one-off, done; in git history).** Use `concurrent-indexes.yml` (`scripts/build-indexes.sh`) for any concurrent index migration. (`taxonomy-indexes.yml`, manual,
  `scripts/taxonomy-indexes.sh`): applies 030 through psql, because the SQL
  editor wraps a pasted script in one transaction and `CREATE INDEX
  CONCURRENTLY` refuses that (error 25001, 2026-10-09). Drops invalid leftovers
  first; fails unless all three indexes are valid. Use the same pattern for any
  future concurrent index migration.
- **Payer sources** (`payer-sources.yml`, manual, read only,
  `scripts/payer-sources-discover.mjs`): finds the newest CMS Medical Loss
  Ratio public use zip (every insurer per state and market, with covered
  lives) and data.medicaid.gov's Medicaid managed care enrollment by plan,
  and commits their URLs, columns and sample rows to
  `supabase/reference/payer-sources/discovery.md`. Step one of the insurance
  expansion (2026-10-11, the user's scope: private/employer/ACA and Medicaid
  managed care; brand names through a reviewed mapping; at least 1,000
  members in the state; a spreadsheet review before anything loads). The
  parser is written against what discovery records. cms.gov and
  data.medicaid.gov are unreachable from the cloud dev container, so this
  runs in Actions. Discovery (2026-10-11) found the 2024 MLR zip
  (`MR_Submission_Template_Header.csv`: `business_state` incl. a
  "Grand Total" row per company, `company_name`, `dba_marketing_name`,
  `group_affiliation`; `Part1_2_Summary_Data_Premium_Claims.csv`:
  `row_lookup_code` with `cmm_{individual,small_group,large_group}_{yearly,total}`)
  and the Medicaid table (`State` full name, `Program Name`, `Plan Name`,
  `Total Enrollment`, `Year` 2016 to 2024, `Parent Organization`). The same
  job then runs `scripts/build-payer-proposal.mjs` (logic in
  `scripts/lib/payers.mjs`, tests in `scripts/test-payers.mjs`): covered
  lives found by the row lookup's label, summed over the three markets per
  state filing; Medicaid newest year, comprehensive MCO programs only;
  names are the DBA (a filed "N/A" counts as none) or plan name minus
  corporate suffixes unless the exact-match brand map
  `supabase/reference/payer-brand-map.csv` says otherwise (no pattern
  matching; types company, company_state for one company branded per state
  such as HCSC, dba, group, plan, parent; brand `-` leaves a non-medical
  carrier out); the draft (84 entries) is pending the user's review;
  numbers may carry thousands separators; "X dba Y" takes Y and a
  "(formerly ...)" note is dropped; a Medi-Cal "Plan/County" suffix is
  dropped only when it is that row's own Geographic Region; one row per state and brand across
  markets (the table is unique on name and state), primary category
  commercial, then marketplace, then medicaid; one row per state, category and brand,
  at least 1,000 members. Output `payer-proposal.csv` and
  `payer-proposal-summary.md`, for the user's review. Nothing loads yet.
  Third run, 2026-10-11: 73.3M covered lives (fully insured only; self-funded
  employer plans file no MLR), 70.6M Medicaid managed care enrollees; 760
  state plans proposed (365 commercial, 92 individual-market only, 349 with
  Medicaid), 268 already listed, 806 under the cutoff, 53 excluded. Sent to
  the user as a spreadsheet with 99 rows flagged (possibly not medical:
  life insurers, dental and pharmacy managers; legal-looking names;
  look-alike names in the same state and market, e.g. Kaiser three ways in
  Medi-Cal). **Approved 2026-10-11** with non-medical carriers removed
  (Reliance Standard, Nippon Life, State Farm, TennCare's DentaQuest and
  OptumRx) and duplicates merged through `plan` and `company` rows in the
  brand map (state suffixes dropped: Molina Healthcare, Aetna Better Health,
  UnitedHealthcare Community Plan for every UnitedHealthcare Medicaid plan,
  regional and ACO variants folded). A commercial brand and its Medicaid
  brand (UnitedHealthcare vs UnitedHealthcare Community Plan) stay separate
  on purpose. Final run: 661 state plans, 271 already listed.
  `scripts/build-payer-migration.mjs` turns the proposal into migration
  `034_insurance_payers_state_plans.sql` (390 rows, sort order 70, skips
  what 003 lists, `on conflict do nothing`; applied 2026-10-11); regenerate
  rather than edit. A later refresh: rerun the job, then generate the next
  numbered migration (the conflict rule makes it add only new plans).
  Applied: 325 rows went in; 65 names already existed in that state (the
  Medicare Advantage import uses sort order 70 too, and upserts its
  category to `medicare` monthly), listed by the read-only
  `supabase/queries/034_overlaps.sql`. Pickers ignore category, so nothing
  is missing; grouping pickers by type would need several categories per
  name. Reading the loaded list found mistakes the review missed: the brand
  map's "Banner|Aetna" (meant "both names") loaded as one literal name,
  four non-plan names (Multiple Sites, GMS Reinsurance, AMHIC, Holman
  counseling), two cryptic ones (DCS/CHP, HOME) and five same-state
  duplicates (CDPHP, The Health Plan of WV, Scott & White, Fallon, Health
  Partners). Migration 035 fixes the live rows (only 034's own rows; saved
  provider and patient choices follow a rename) and the brand map makes
  the same calls (035 is one `do $$` block: the SQL editor ran a
  begin/commit script's statements separately and lost its temp table,
  42P01; tested on a local Postgres 16 before the rerun); `parseBrandMap` and `build-payer-migration.mjs` now
  refuse a "|" in a name. Lesson: read the generated list itself, not just
  the flagged rows.
- **Database size report** (`db-size-report.yml`, manual, `scripts/db-size-report.sh`):
  read-only sizes of every table and index, dead rows, index use, WAL, to
  `supabase/reference/db-size-report.md`. Run it before any disk decision.
- **NPPES terms check** (`nppes-terms-check.yml`, manual, read only): see
  NUCC codes phase 3a.
- **Procedure sources** (`procedure-sources.yml`, manual, read only) and
  **Procedure tables** (`procedure-tables.yml`, manual, `dry_run` / `apply`
  with `disk_free_gb`): see the 036 tables under Supabase schema. Run the
  tables job yearly after HHS and CMS publish a new year.
- **Procedure summary** (`procedure-summary.yml`, manual,
  `scripts/build-procedure-summary.py`, 2026-11-04): the second try at a
  per-ZIP summary of `cms_procedures_full`, built **outside** the database:
  a plain `COPY` out (read-only session, no ORDER BY, so no server sort
  files), DuckDB sums per ZIP x specialty x code on the runner (patients,
  services, plain and service-weighted average sums, paid split by entity I
  and O), and the report `supabase/reference/procedure-sources/summary-dry-run.md`
  gives the row count, estimated size and dense ZIPs before and after
  (first dry run: 9,781,673 rows to 4,128,906 across 20,747 ZIPs, services
  and patients exact; 02114 25,809 rows to 3,180). `apply` (the user's
  go-ahead, 2026-11-04, 7.2 GB free of 18) loads `medicare_procedures_zip`
  (migration 046): one psql `-1` transaction that truncates and `\copy`s the
  summary, then checks row count and services against DuckDB and writes
  `summary-load.md`. It refuses unless `disk_free_gb` is three times the
  estimate and the table exists. Keys are coalesced to '' (the primary key
  is `(zip, specialty, hcpcs_cd)`), rows with no ZIP are left out. The
  truncate locks the table for the load (minutes), so the panel's large-area
  view waits in that window. Tested end to end on a local Postgres 16.
- **Medicaid code probe** (`medicaid-code-probe.yml`, manual, read only, `scripts/probe-medicaid-codes.py`): a list of codes looked up in HHS's raw file (every year, by the NPI's state in our directory, what one state bills in the same range, the smallest published patient count); commits `supabase/reference/procedure-sources/code-probe.md`. First finding (2026-10-20): Texas Medicaid bills no global delivery code (59400, 59510, 59610); it bills 59409, 59514, 59430 and 59025 (Fort Worth: 627, 70, 1,273 and 2,046 claim lines), and HHS's under-12-patients-per-provider-month suppression hides most deliveries, so delivery counts are floors. 59400 appears in 32 states, 15,083 claim lines nationally in 2024. Quote a workflow input default that is a list of numbers: GitHub read an unquoted `59400,59409,...` as one number and the first run probed a single nonsense code.
- **Procedure codes around a ZIP** (`code-area-report.yml`, manual, read only, `scripts/live/code-area-report.mjs`): inputs a centre ZIP, a radius and a code list; writes CSVs (Medicare rows per clinician, code and place of service with distance; Medicaid rows per ZIP and specialty; hospital outpatient rows whose APC description looks GI or endoscopic, since hospitals report payment groups, not CPT codes; the ZIPs searched) as a 7-day run artifact; with `push_branch` (must start with `tmp/`) it also pushes them to that orphan branch for a cloud session, which cannot reach GitHub's artifact storage. Delete the branch after use with `tmp-branch-cleanup.yml` (manual; deletes every `tmp/` branch and fails if any is left; the session's proxy refuses branch deletes); never merge it. Any failed request stops the run, so a partial pull never passes as complete.
- **Procedures panel check** (`procedures-panel-check.yml`, manual, read only, `scripts/live/procedures-check.mjs`): the panel's Medicare loader replayed for one city, page by page, beside direct queries for one specialty and a list of codes, the same codes in the Medicaid table, and CMS's own file through its data API.
- **Market score check** (`market-score-check.yml`, manual, read only, 2026-11-23): runs `scripts/live/market-score-check.mjs` (this commit's `market-score.js` against the live database through the publishable key) for the `zips` and `specialty` inputs; prints timing, the catchment's ZIPs and distance basis, and the specialty's score. Needs no deploy.
- **Live dashboard audit** (`live-dashboard-audit.yml`, manual, read only): see "A failed query is not an empty answer". It also opens a provider's home with a mocked `profile` response (38017, Family Medicine), searches away, reloads, goes home and presses Back. Since 2026-10-21 it also pastes a GI practice's 46 codes into the Procedures tab for Fort Worth and records each view and its requests. Input `only: zip-shade` (2026-11-24) searches Collierville, TN, picks each "Shade ZIPs by" mode and records the key's note, its scale and how many ZIP outlines carry a shade colour. Input `only: report-context` (2026-10-22) runs just one scenario: a city search plus two neighbor rings, then Reports' Write it, recording the area ZIPs the request carries. Rerun after any change to the dashboard's loaders or its home flow.
- **Live patient app audit** (`live-patient-audit.yml`, manual, read only,
  `scripts/live/patient-audit.mjs`, 2026-10-24): the deployed `/` signed out
  and with a placeholder patient (mocked `profile`), desktop and an iPhone 13
  viewport (one pass on slow 4G with a 4x CPU), about a dozen real searches
  (tiles, typed specialties, plain words, organizations, dense and rural
  ZIPs, a bad ZIP), detail sheets, the AI helper sheet, keyboard tab order,
  axe-core (WCAG 2.2 AA and best practice) and phone layout checks (overflow,
  tap targets under 44 px, text under 12 px, inputs under 16 px). Demand
  logging, the ZIP queue and the AI reply are answered locally, so it writes
  nothing. `push_branch` (tmp/ only) like the code report; delete after use.
  `PW_CHROMIUM` runs it on the dev container's Chromium (`--headless=new`)
  against a local copy, which checks the script but not the data.
- **Apply migration** (`apply-migration.yml`, manual, `scripts/apply-migration.sh`,
  2026-10-25): runs one ordinary migration chosen from the workflow's list
  through psql and prints what it made (for 041: the table, RLS, zero
  policies, zero anon/authenticated grants), then checks the public key
  cannot read it. Refuses concurrent-index files. The file must be in git
  first.
- **TAM counts** (`tam-counts.yml`, manual, read only, `scripts/tam-counts.sh` / `.py`, 2026-11-30): market-sizing counts (clinicians by type, practice size by address and by Medicare group, organization types, multi-site organizations) nationally, for Tennessee and eight Southeast states; `default_transaction_read_only` set inside every psql session (the pooler ignores PGOPTIONS); CMS Doctors and Clinicians fetched with Node (CMS refused curl). Report `supabase/reference/tam/counts.md` and top-50 CSVs.
- **Primary care access map** (`fig-access-map.yml`, manual, read only, `scripts/figures/fig_access_map.sh` / `.py`, 2026-12-01): figure (a) of the methods paper from `access_e2sfca`; outlines simplified to 250 m and fills rasterized so the SVG fits in git. Output `docs/figures/`.
- **CMS comment figure sheet** (`scripts/figures/figure_sheet.mjs`, 2026-12-09): prints every figure cited in the CMS-4214-P comment from committed reports only (no database, no network); its output hash is quoted in the comment, and the public deposit (github.com/hamzailahi/providerpulse-cms-2026, doi:10.5281/zenodo.25022549) carries the same script and reports. Changing the script or those reports changes the hash: do not, unless a new deposit version is published.
- **ZIP market scores** (`zip-scores.yml`, monthly on the 16th as apply, manual `dry_run` / `apply`, `scripts/zip-scores.sh` / `zip-scores.mjs`, loader `scripts/zip-scores-load.sh`, rows from `scripts/lib/zip-scores.mjs`; 2026-12-14, UX plan 1.3, the user's choice of a precomputed table): every ZIP with at least 1,000 adults (`zip_geo`, centre from `zip_pop_centres`), never-scored first then oldest, skipping ZIPs scored in the last 20 days, is scored by calling `market-score.js` in-process through the publishable key (six at a time), so each row is what the live card showed that day. Chunks of 400 ZIPs are written as it goes (one transaction each), so a run that reaches its 320-minute budget keeps its work and dispatches the next run (`actions: write`). Over 10% failed ZIPs fails the run. Every call has its own 60s deadline (`withDeadline`, a ref'd timer; `--zip-timeout-ms`): in the first full run (2026-12-14/15) a few calls never settled, each took a worker out, and when the last did Node exited 13 (unsettled top-level await) about 20,000 ZIPs in, losing the summary and the unsaved chunk; now a hang is a failed ZIP retried next run. `--handler` swaps in a test module. A ZIP market-score refuses for no population (`demographics_raw` population null or 0) is unscorable, not failed: the rerun of 2026-12-15 found 987 of the 1,552 left (e.g. 40517, 42103; 07869 has a second row filed under NC with no population, and `limit=1` can pick it), so the live card could not score them either (fixed the same day: market-score now falls back to the ACS population; a later run scores them). Apply runs migration 061 first. Loader SQL checked on a local Postgres 16.
- **Tests** (`tests.yml`): every pull request and push to main.

Shared helpers live in `scripts/lib/bulk.mjs` (`batchWrite` retries a busy database and splits the chunk since 2026-12-17, after the weekly refresh died on one 57014 timeout); `import-leie.mjs` is
deliberately not rewired onto them.

## Accuracy scoring (`lib/accuracy-signals.js`)

Hand-weighted and explainable: every number must survive "why did you flag my
provider?". Evidence combines through a **logistic**, not a clamped sum (a
clamped sum discarded most evidence and let a deactivated NPI move the score
not at all).

**Unknown is never clean.** A missing input contributes zero weight and is
listed in `signals` as `unknown`.

**Patient reports** (signal 7, 2026-10-25): `audit-run` counts the last
365 days of `listing_reports` per NPI. Two or more closed/moved reports are
moderate negative, one is weak, two wrong-detail reports are weak; none
weighs nothing (most listings are never reported) and a missing table is
`unknown`. Reports are anonymous taps, so they never decide a verdict alone.

**Two findings override the arithmetic**: a deactivated NPI forces
`likely_inactive`; an open OIG name+state flag forces `unverifiable`.

**`Number(null)` is `0` and `Number.isFinite(0)` is `true`.** Check presence
*before* coercion. Getting this backwards aged every NULL claims year 2026
years and graded 43% of `npi_activity` `likely_inactive`. Tests were green
throughout.

## NPI-1 vs NPI-2 decides whether the accuracy engine can say anything

`clinics` is entirely NPI-2 organizations. The behavioral sources (PUF
`Rndrng_NPI`, PECOS O&R) are individuals, and **organizations do not render
services**, so `npi_activity` never joins to an organizational NPI.

| Input | Mean confidence | Verdicts |
|---|---|---|
| Organizations from `clinics` | 0.35 | 5/5 `unverifiable` |
| Individuals from NPPES | 0.66 | 4 `likely_accurate`, 1 `likely_inactive` |

An all-`unverifiable` audit almost always means the wrong **input**. That's why
`audit-run.js` takes explicit `npis[]` only; a sampling mode that drew from
`clinics` was removed.

## NPI ZIP enrichment (hourly backfill)

The national weekly refresh is `nppes-refresh.yml` (see Scheduled imports),
which geocodes; this hourly job stays for searched ZIPs.

A search queues its ZIP (`zip-enrich-request.js`, `lib/zip-enrichment.js`,
30-day freshness) instead of pulling NPPES inline, because an exhaustive pull
doesn't fit a search's budget. `scripts/enrich-npi-zips.mjs` fetches NPI-1 and
NPI-2 per queued ZIP, drops deactivated NPIs, diffs, and inserts what's
missing: NPI-2 into `clinics`, NPI-1 into `provider_individuals`. **No
geocoding here**; rows without coordinates are never drawn until the
weekly `place-unmapped.yml` pass gives them an exact location.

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

## National NPPES bulk-load pipeline (outside this repo)

A one-time national extract from the March 2026 NPPES dissemination file, run
by hand, state by state, on the founder's machine. Not in git, not deployed.
Stages: extract by entity type (dropping deactivated rows); geocode (Census
batch, ZIP-centroid fallback, ArcGIS retry; `geocode_precision` records the
tier); link affiliations by coordinates rounded to ~1m, address-precision only,
ambiguous buildings left unmatched (DC pilot linked ~9.7%, but the output never
reached production); upload by upsert. Credentials come from environment
variables only.

**All 50 states + DC were loaded by 2026-08-15** (spot-checked per state with
`count=planned`). An automated sweep that reported half the states empty was
rate-limiting, not a real gap; verify with spaced-out requests before trusting
a coverage hole. **Puerto Rico is loaded** (checked live 2026-11-19: 1,000+
geocoded rows in each of `clinics` and `provider_individuals` with
`state=eq.PR`; an earlier note here said it was not); `census_acs_zcta`
holds 132 Puerto Rico ZCTAs, but `cdc_places` holds none, so ZIP centres and adults come from `zip_centres` (054) and need is scored without PLACES there.

## Credentials

`ANTHROPIC_API_KEY` (Netlify, Functions scope) belongs to the **project's own
Anthropic API account**, separate from the founder's personal account. Every
model call in `v2/netlify/functions/` bills there; cost and rate-limit
questions are about that account.

`AUDIT_ADMIN_KEY` gates `audit-run`, `audit-narrate` and `report-generate` in
audit mode. Founder-only; **no frontend may ever reference it**. It is a Netlify
secret scoped to Functions, and functions only pick up new env vars on a
**redeploy**. An unset key returns 503. It is separate from `ADMIN_PASSWORD`.
Never write either value into this repo.

## Tests

Plain Node scripts, no runner, each printing `N passed, M failed` and exiting
non-zero on failure. All run in CI (`tests.yml`) after a syntax check of every
function, asset and script and a `require` of every function.

```bash
node scripts/test-accuracy-signals.mjs    # 83: scoring, incl. the Number(null) case and patient reports
node scripts/test-query-plan.mjs          # 61: the market-memo allowlist
node scripts/test-claimed-relevance.mjs   # 49: specialty gating (imports the real practisesAny), NPPES board-name results
node scripts/test-market-model.mjs        # 80: no group or learned-need fallback (missing benchmarks leave a factor out); the back-test evidence lines (ahead, tied, behind, no test); learned need and pay weights (none drops the factor, shares reported, no specialty loses every weight); payer yield replaces the insured rate, falls back without it, mix shares; the learned access weight (full, half, none, renormalised, unknown keeps full, every label real); two scores, competition as a fact; ZIP totals count like listings; the market opportunity model, incl. bucketing by code; places patients go (organizations only, verdicts, no rate no verdict, floors)
node scripts/test-sahie.mjs               # 14: SAHIE parsing, importer, and market-score's county pick
node scripts/test-acs.mjs                 # 51: coverage by age band; households with no vehicle (B25044); the ACS import and the richer income ranking
node scripts/test-scenario.mjs            # 18: the what-if re-score changes supply only; no six-group breakdown, clinicians by code section, shortage per specialty
node scripts/test-market-assistant.mjs    # 69: the assistant, figure repair, tracing, reports in parts (needs npm ci in v2/)
node scripts/test-answer-check.mjs        # 38: which figures count as traced
node scripts/test-signup-gate.mjs         # 12: patient sign-up is closed unless "true", or only for listed testers
node scripts/test-density-benchmark.mjs   # 13: the state density comparison is like for like
node scripts/test-market-benchmarks.mjs   # 12: the site-weighted rate beside the plain one; the benchmark builder end to end, specialty rates by code, care-type site counts
node scripts/test-taxonomy-map.mjs        # 91: NUCC map, no default bucket, primary-code choice, exact-name fallback, reviewed ambiguous names, patient specialty coverage, care types (every organization decided, the review's key calls)
node scripts/test-payers.mjs              # 40: insurance plan proposal: covered lives by label, Grand Total skipped, reviewed brand map exact only, Medicaid newest year and comprehensive plans, 1,000-member cutoff
python3 scripts/test-procedure-tables.py   # 20: Medicaid and Medicare hospital procedure builder end to end on fixtures (needs duckdb; CI installs it)
node scripts/test-patient-query.mjs       # 231: typed words to doors and specialties (whole words, generic words, new categories, low-cost words, misspellings, every related-care entry real), codesFor per label and door, the frozen market list
node scripts/test-area-profile.mjs        # 53: the assistant's get_area_profile (incl. the report's key health measures) on a fake database: the map's ZIPs from the dashboard block, topped up to 8, counts summed, health weighted by adults, per-ZIP procedures, failures never zero
node scripts/test-providers-near.mjs      # 30: the assistant's find_providers: codes in a location box, individuals and organizations, radius or map, failures never "none"
node scripts/test-procedures-tool.mjs     # 50: the assistant's get_procedures on a fake database: weighted averages, words to CMS wording, failures marked incomplete, Medicaid codes by description, nearest hospitals, doctor vs facility fee, a 47-code list in one call with its echo, ZIP totals for broad reads and as the fallback for a failed row read
node scripts/test-area-zips.mjs           # 18: stray ZIPs in a city search: far and tiny goes, near or big stays, multi-city and sprawl stay whole
node scripts/test-code-list.mjs           # 54: Procedures tab code lists: what counts as a list, by-code / clinician / ZIP summaries, doctor vs facility fee, hospital topics, the Download all sheets, CSV
node scripts/test-org-phones.mjs          # 30: phone rules (usable US numbers only, a missing phone never blanks a row) and the refresh's NPI Registry API crawler on a fake API (1,200 ceiling, ZIP+4 splits, one-by-one fill, failures never empty) and its pacer on a fake clock
node scripts/test-fax-backfill.mjs        # 4: fax parsing from the NPPES monthly file, both entity types in one pass, deactivated/blank/implausible/other-entity rows dropped and counted separately
node scripts/test-hhi.mjs               # 8: HHI, bands, a hospital system over the group, solo as its own firm
node scripts/test-backtest.mjs            # 20: payer yield by age band (pediatrics under 19 only, 65+ tilt, a missing band gives none); today's access from the stored drive-time figure (never in the 2020 run); payer yield (commercial over Medicaid, uninsured scales down, missing counts give none); the back-test scorer on synthetic ZIPs: catchments, entry per 1,000 adults, HPSA by county name, unknown need never filled, pay and competition as viability, today's supply, too few counties gives no correlation
node scripts/test-dac.mjs                 # 9: CMS Doctors and Clinicians rows fold per NPI, the main-site weight
node scripts/test-azure-geocode.mjs       # 12: Azure Maps acceptance (rooftop or parcel, high confidence, same house number and ZIP; another ZIP reported), the lookup cap, retries, an outage is not a miss
node scripts/test-e2sfca.mjs              # 37: tiered_apply's live rows (the six on urban and rural cut-offs, the rest on today's single one and equal to today's method, the model's TRAVEL_TIERS in step); two cut-offs (the typed version matches multi-mode exactly with one edge, a longer rural edge reaches more, supply still shared in full, unknown never zero, every specialty has urban and rural edges, the tiers report end to end on a made-up region); multi-mode (car and no-car groups, supply shared in full, walking and slowdown); E2SFCA access: Gaussian weight, supply conserved, past the catchment gets nothing, no road link is unknown, the crude ratio's widening rule
node scripts/test-fax-via-org.mjs         # 8: fax via organization: Medicare reassignment AND the same address, ambiguous faxes skipped
node scripts/test-provider-npis.mjs       # 39: one account, many NPIs: the registry and OIG checks, live only when the registry's person is the account's, caller never sets npi/review_status/account_id, own rows only, published once cleared, bookable through the account, registration refuses an added NPI, admin reject removes an added NPI (logged, claimable again) while approve publishes and an account's own NPI is still only blocked
node scripts/test-self-check.mjs          # 17: a provider's own listing check: providers only, their own NPI whatever the request says, nothing written, fixes match the signals
node scripts/test-demand-stats.mjs        # 18: search demand stats: groups under 5 have no count, the total is withheld when it would reveal one, word-boundary filter, failures never zero
node scripts/test-cms-provider.mjs        # 12: Medicare clinician lookup: only a 2xx with results counts, CMS errors never cached, confirmed empty cached, CMS field names
node scripts/test-provider-locations.mjs  # 16: practice locations: a listing required (never user_metadata), verified and provider_id never written, first site primary, own rows only
node scripts/test-appointment-briefing.mjs # 15: briefings only once confirmed, BRIEFING_FIELDS only, no name or DOB to the model, documents only when exactly "true", disclaimer, no PHI in the audit row
node scripts/test-gates-and-reports.mjs   # 37: document endpoints closed unless exactly "true" (list and delete stay open), the audit report escapes every value, the ZIP backfill queue
node scripts/test-account-role.mjs        # 31: roles come from the database: a provider_profiles or patient_profiles row decides, edited user_metadata gets nothing, a failed lookup is 503, the appointment side follows the row, no function reads user_metadata.role
node scripts/test-callback-request.mjs    # 31: callback requests: only name, phone, time and the resolved owner written (no health detail, no caller address), cleared listings only, honeypot and throttle, owner-only read and update, 90-day purge, failures never ok
node scripts/test-zip-scores.mjs          # 36: a missing ACS state from the county FIPS; a failed ACS read is retried, never "no population"; market-score's population row (the populated row wins, ACS stands in, ACS age bands, unknown insured stays unknown); ZIP market scores: one row per specialty from market-score's answer, failures keep old rows (HTTP, bad body, failed listings, directory outage), only an unscorable ZIP is dropped, null stays null, CSV columns match the table, public read only, the dashboard cards and saved reports wired
node scripts/test-a11y-static.mjs         # 15: every page declares its language, My listing's address inputs are named, scrolling tables are focusable, portal controls 16px on phones, opening hours fit a phone
node scripts/test-i18n.mjs                # 21: Spanish beta: every care type and specialty translated, patterns (counts, distances, drive time, insurance note), names and typed text untouched, never translated twice
node scripts/test-patient-phase2.mjs      # 27: the Medicare box's fallback to the monthly file (no graduation year, a failed read keeps the plain message) and its 26s / 28s budgets; pairs mode commits no report and never writes access_e2sfca; drive times only from stored pairs (same ZIP, missing pair and failed read show miles), the 062 table public read only, the access run's pair rules; the Directions link (Apple or Google, address before pin, nothing to send gives no link, never the patient's location) and the insurance note's wording
node scripts/test-portal-phase1.mjs       # 19: portal Phase 1: specialty searches are a count only over the threshold (hidden otherwise, ZIP only), the three key fields, an added NPI has no pin item, Medicare share summed and never over 100%, CSV quoting and formula guard, Market inside the portal, the five-step checklist
node scripts/test-data-dates.mjs          # 47: the Data as of panel (admin sessions only, page-built links hidden for everyone else): the dates file is valid, the writer keeps dates only and skips an unchanged release, the commit script on a throwaway git remote (pushes after another job's commit, no [skip netlify], nothing for an unchanged release), every source has a job, every page loads the panel
node scripts/test-listing-report.mjs      # 14: report a wrong listing: only npi, issue and source written, bad input refused, repeats throttled, failures never ok
node scripts/test-nppes-refresh.mjs       # 66: a Medicare-addressed clinician keeps the shown address while NPPES changes update only the stored copy; weekly NPPES refresh: file and API records, deactivation vs reactivation, add/update/remove plan, coordinates kept or cleared, limits, week selection and gaps, Census exact (or the same address written another way, one-word differences only) then Google street level only, an outage is not unplaced, end to end on a fake database, a rerun writes nothing
node scripts/test-nad-match.mjs           # 26: the NAD matcher: house numbers, NAD street lines, the one-word rule, units as one place, far points a tie, non-public states left out, only wholly public states applied, partly public states only in listed public counties (split counties never), the dry run's keys, report and apply list on small files
node scripts/test-hospital-campuses.mjs   # 20: the reviewed hospital campus list: every row checked (hospital code, NPI check digit, US point, source, eligibility wording), the asset current, campuses only inside the search box, under their own id, the sheet looks up the billing NPI
node scripts/test-address-fit.mjs         # 16: which geocoder matches a typed address accepts (house number, ZIP, distinctive words; gibberish and a neighbouring number refused)
node scripts/test-admin.mjs               # 29: the admin account: only ADMIN_EMAILS, counts as staff, sign-in reports it, opens the review queue (staff, viewers and patients refused, the shared password still works), guest in the patient app, the switch on four pages; viewer accounts: only VIEWER_EMAILS, staff but never admin, sign-in and refresh report `viewer`, demo listing, switch without the review queue, no NPI can be added
node scripts/test-npi-activity.mjs        # 15: the public Medicare-activity lookup: only its columns, a missing NPI left out, nulls stay null, failures degraded
node scripts/test-procedure-finder.mjs    # 152: the patient procedure finder: every code a real CMS code, every specialty real, words to procedures, per-NPI counts never add patients across codes; the portal footprint (share, doctor vs facility fee)
node scripts/test-display-names.mjs       # 17: listing names for patients: legal suffixes dropped, acronyms kept, "FT WORTH" as Fort Worth; portal.js never redeclares displayName (the Competition-tab "Your practice" regression)
node scripts/test-catchment.mjs           # 15: population-weighted centres decide who is a neighbour, old centres without the table; the market score's catchment: every ZIP within 10 miles, the 10 nearest in sparse areas, 60 ZIPs or 1M adults at most, ZIP groups, a timed-out group one ZIP at a time, a failed load refuses to score
node scripts/test-procedure-search.mjs    # 166: procedures word search: every alias phrase is real CMS wording, what clinicians type finds the codes they mean
python3 -I scripts/test-nominatim-pick.py # 30: which Nominatim matches are pinned (healthcare places and plain buildings within 50 m; lawyers, restaurants, homes and bare house points never), only the two listing tables, apply writes only unpinned rows near their ZIP
node scripts/test-bulk-write.mjs          # 6: batchWrite (scripts/lib/bulk.mjs, used by the NPPES refresh, ZIP enrichment and the CMS/Census imports) retries a statement timeout or 5xx, then halves the chunk down to 25 rows; a 4xx fails at once; a plain insert is resent only after a statement timeout (rolled back), never after a gateway error
node scripts/test-hold-confirm.mjs        # 44: the tab pill glide (old tab remembered across the rebuild, leading edge first, repinned on resize); the progress buttons (never finishing early, raised by steps, emptied on failure, the report flag never sent) and the View as menu's grow point; hold to confirm (fill and drain timing, keyboard, the dialog fallback for a click with no press, every destructive button held, publishing still asks, the helper loaded first) and the skeleton handoff (spent once, first cards only, ends clear)
node scripts/test-phase3.mjs              # 91: UX plan Phase 3: the dashboard split (eight parts in order, then dashboard-v3.js; only the head script inline; the main functions left the page); review reasons shared with the portal, oldest first, bulk approval (approval only, 50 at most, an OIG match refused, a failed re-read changes nothing, viewers refused); product counters (listed names only, every name a page sends is listed, nothing about the caller written, caps, failures never ok, 063 has no policy and no caller column); the status page (staff and admin only, late and failed states, measures, every dated source listed, routed before the catch-all); demo profiles (never an NPI, real specialty and ZIP, the picker calls no function)
```

Frontends are verified in headless Chromium (Playwright) against mocked
Supabase and function responses before shipping; those harnesses are not in
the repo yet.

**Green tests are not sufficient here.** The `Number(null)` bug and both
verdict-override bugs were green throughout. When changing scoring or matching,
look at the output a human would see.

## Verify against real data, not assumptions

Both taxonomy bugs, the LEIE coverage limit, the CMS field names, and the
benchmark timeouts were found by querying live data. The publishable key
allows read-only probing:

```bash
curl -s "$SUPABASE_URL/rest/v1/clinics?select=primary_taxonomy&limit=1000" -H "apikey: $PUBLISHABLE_KEY"
```

`200` with `[]` means the table exists but RLS hid the rows; `404` means the
table is missing; `400` means a column is.
