---
paths:
  - "v2/netlify/functions/**"
  - "v2/netlify.toml"
---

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
succeeding. It waited 22s from then; then 28s against the server's 26s, until the page stopped calling it (2026-12-22).

Anything bigger than the budget does not belong in a function. The LEIE
import, the Medicare imports and the market benchmarks all run in GitHub
Actions for that reason.

## Access model: patients, providers, staff

- **Roles are decided server-side.** Supabase `user_metadata` is writable by
  the account holder, so it is never a trust boundary. `lib/auth.js`:
  `getUser()` validates the JWT; `isProvider()` checks that a
  `provider_profiles` row exists for the user (service role);
  `isStaff()` checks the email against `STAFF_EMAILS`, and staff count as
  providers. `isAdmin()` (2026-10-25, the user's choice: the operator's own
  account with its own email and password) checks `ADMIN_EMAILS`, a separate
  Netlify list; an admin is also staff. `auth-login` / `auth-refresh` return
  `admin`, the session stores it, and `assets/admin-switch.js` (on `home.html`, `app.html`,
  `portal.html`, `index.html`, `admin-review.html`, `status.html`) shows a "View as" menu
  for admin sessions only (since 2026-12-17 it grows out of its button: `transform-origin` from layout offsets, which ignore the menu's own scale; reduced motion opens it instantly). Up to 900px wide it is a strip at the top of the page, never over it. The menu only moves between pages; each page's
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
  `/find` unless the session is staff; that redirect is the UX half, the function
  checks are the enforcement half.
- `auth-login` / `auth-refresh` return `role` and `staff`, and `auth.html`
  routes by what the **server** returns: patients to `/find`, providers to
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
  **Leads per listing** (2026-12-22, migrations 064, 065): `sheet_open`,
  `call_tap`, `directions_open` and `booking_link_open` may carry `npi` (`Track.forListing`; an NPI anywhere
  else, or a malformed one, is 400). Those are also added to `listing_events`,
  only for NPIs with `review_status` clear in `provider_profiles` or
  `provider_npis`. The site and listing counts are written separately: either
  can fail (503) without losing the other, and a missing 064 table is skipped.
  **`booking_link_open` goes in its own call**: before 065 the table refuses it
  (400, `23514`, treated as fine) and a shared batch would lose the rest.
- **listing-leads.js** (2026-12-22): the read side, for the portal's "Leads from
  ProviderPulse" card. `GET [?npi=]`: a provider account (`accountRole`) gets
  its own cleared listings, `isAdmin` every cleared one, everyone else 403,
  another account's NPI 403. Periods are 7 and 30 whole UTC days ending
  yesterday; a previous period that counting does not fully cover is null,
  never 0 (`since` is the table's first day, or the listing's `created_at` if
  later, so a new owner never sees an earlier one's counts). Reads page past
  1,000 rows or fail whole (503). A missing table is `available: false`.
  Callback requests are left out. Booking clicks and booked counts (065) have
  their own first day (`booking.since`, `booked.since`) and are null, never 0,
  before it; `booked.ready` false hides the portal's button; `booked.today` is
  today's count, outside the periods; `booked.can_edit` is false for the admin.
- **booked-count.js** (2026-12-22, migration 065): the portal's "+1 booked" and
  "Undo last". `POST {npi, action: 'add'|'undo'}` and nothing else: any other
  field is 400, so no patient detail can be sent. Only the account's own cleared
  listing; the admin and viewers are always 403. Today (UTC) only, 0 to 50
  (409 at either end). Never log the body.
- **lib/name-review.js** (2026-12-23, migration 068): a new public name is held, not
  saved, for the account's own NPI (`profile.js`) and added NPIs (`provider-npis.js`),
  live or still under review. `org_name` stays the live name, so nothing that reads it
  changes; GET adds `name_change` (`pending` or `rejected`). Sending the current name
  withdraws it. Only a 404 table saves directly as before; any other failed read is
  503. `admin-review.js` lists them as kind `name` (never in bulk) and decides by
  `request_id`, claimed first, so a name sent since is never approved unseen.
- **my-specialists.js** (2026-12-23, migration 069): the caller's own saved NPIs, 200
  at most. The account comes from the session and a body with anything but `npi` is
  400; viewers and accounts with no listing cannot write; `ready: false` before 069.
- **listing-confirm.js** (2026-12-23, migration 067): "These details are still
  right". `POST {id}` and nothing else (a date sent is 400); the server's own date,
  US Pacific so no patient reads tomorrow's. Only the account's own cleared listing,
  added NPI or location; viewers 403, and staff lists open nothing. `GET` gives the
  caller's dates and `due` (over 90 days); `ready: false` before 067 hides the
  portal's card. Saving an edit never confirms.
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
  enforcement layer (a new name aside, `lib/name-review.js`). PUT whitelists fields (`PROVIDER_FIELDS` /
  `PATIENT_FIELDS`) and verifies the PATCH touched a row. It **does not** create
  a missing provider row (that would let any account become a provider).
- **providers-public.js**: public, unauthenticated lookup of claimed listings by
  NPI (`?npis=`) or all (`?all=1`, capped). **`PUBLIC_COLUMNS` is the security
  boundary**: it runs under the service role, so every field it returns is
  published. Never add `id`, email or anything patient-related. `provider_id`
  is stripped from `locations[]`, as is a location's `id`. `confirmed_on` comes from
  its own query (`loadConfirmed`), so a missing 067 never reaches the 400 fallback. Only `review_status=eq.clear` listings are
  returned; it falls back without the filter only on a 400 (column missing),
  never on other errors. `address_line` is published deliberately (it is
  already public in NPPES). Fails soft with `{providers:{}, degraded:true}`.
  `ENHANCED_LISTINGS` (2026-12-22, a trial) adds `enhanced: true` to those
  NPIs when claimed, verified and cleared; it changes nothing else in the
  answer. `booking_url` is published only if https (`EnhancedListing.httpsUrl`);
  `profile.js` and `provider-npis.js` refuse to save any other link.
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
  (2026-09-29), and the report form is a builder that sends it a brief.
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
  `clinics` stores codes; the mapping is in the file. The `medicare` field
  holds two figures for two places (2026-12-22, the user's choice).
  `zip_beneficiaries` is the ZIP's own count of residents with Medicare, from
  `census_acs_zcta.ins_medicare` (ACS 5-year; about 12% under CMS totals), with
  `zip_beneficiaries_status` `ok`, `none` or `failed`; a count above the
  population is left out. `medicare_advantage_pct` is a **county** share
  (`level: 'county'`, places in `area`): each county's own share averaged by
  the part of the ZIP's homes in it, else the state's (`level: 'state'`).
  **Never multiply a county count by `res_ratio`**: it is the share of the ZIP
  in the county, not of the county in the ZIP. Until 2026-12-22 that product
  was shown as the ZIP's count and beat the population in 28,463 of 31,794
  ZIPs (38017: 153,684 among 56,456). Accepts `?specialty=` (model headline) and
  `?npi=` (the viewer's own listing is not a competitor), and `?add=1..5`
  ("what if I open here": re-scores the same catchment with N extra listings of
  that specialty at the ZIP centre and returns `model.scenario` with before,
  after and assumptions; supply only, need, payers and shortage are held fixed). Returns
  `available:false` with a reason rather than a synthesized score.
  **Speed (2026-12-26):** reads that do not need each other run together, a
  catchment's listings are read in parallel boxes and put back in the old order,
  and state and national figures come through `lib/reuse.js` (see the data access
  rules). Keep the order of rows: ties are broken by it.
  **Which count (2026-12-23):** `assets/population.js` names one version,
  `residents-v1`: all residents (`census_acs_zcta.pop_total`). Its state averages
  are `state_density` rows keyed `residents-v1:TN`, and the row keyed
  `residents-v1` (`complete: true`) says the set is whole. Without that row the
  scorer uses the older count and the older averages; it never mixes them. If the
  marker or, once it is there, the ACS row cannot be read, the answer is "Scoring
  is unavailable right now". `metrics.population_version` says which was used and
  `metrics.insurance_base` is the older count, always the base of the insured rate:
  never subtract the insured from `population`. **To go back**, set `VERSION` to
  `''`. The paragraph below is about the older table, still read for the insured
  rate, age mix and state medians.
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
  then scored). The state never comes from either row: it is `ZipState.stateOf`
  (`assets/zip-state.js`, see the market model rules), and a ZIP it cannot
  place answers "No state data for this ZIP, so it cannot be scored".
  **Counts that did not load (2026-12-23):** `metrics.listings_status` is `ok`,
  `failed` or `partial`; anything but `ok` leaves the missing count and every
  total built on it `null`, leaves supply out of the score, says so in
  `finding` and sends `no-store`. The lookup asks `zip=in.(...)`: the old
  `or=(zip.eq.10016,zip.eq.10016)` made Postgres walk the NPI index and hit the
  3-second limit in ZIPs with thousands of clinicians. It stops at
  `LOCAL_MAX_ROWS` (60,000; 48334 has 37,600 listings).
  **Stored counts for the largest ZIPs (2026-12-27):** from `STORED_FROM` (3,000)
  listings, 367 ZIPs, the ZIP's own counts come from `listing_counts_zip`, not from
  the listings (77030 cold: 14 s, now about 1 s). Counted live instead when the
  stored rows are missing, failed, cut at 1,000, lack a table, are over
  `STORED_MAX_DAYS` (15) old, or when supply is not at its floor of 0 with
  `STORED_MARGIN` to spare: a small lag there could move the score.
  `metrics.listings_counted_on` is the stored count's date, else null; every place
  that shows the count shows it (`sources`, Area facts, Ask).
- **demand-stats.js**: aggregate read of `demand_log` with suppression, for the
  admin only until real patients are counted (see demand logging).
- **market-assistant.js**: provider-only (staff included). The dashboard's
  Ask AI. See "The market assistant" below. (It replaced `ai-query.js` on
  2026-09-29; that endpoint accepted a client-written system prompt and only
  saw clinics loaded in the browser.)
- **patient-match.js**: AI care navigator, signed-in patients only. Maps
  conditions and chat keywords to NPPES taxonomy terms
  (`CONDITION_TAXONOMY` / `KEYWORD_TAXONOMY`; chat intent overrides profile
  conditions) or takes an explicit `specialty`. Searches NPPES by ZIP, ranks by
  closeness (claiming never counts, 2026-12-22), keeps the top 3, geocodes, then Claude
  (15s abort) presents them. `mode:'log'` records a directory search in
  `demand_log` without running the AI. Returns
  `{ reply, providers, zip, taxonomies, map_taxonomies }`.
- **cms-provider.js**, **nppes-lookup.js**: read-only lookups for the detail
  sheet (`patient.js` calls `nppes-lookup`) and dashboard popups. `cms-provider` is
  backed by `cms_provider_cache` (90-day TTL). **Only a 2xx response with a
  `results` array is an answer**; CMS 4xx/5xx responses are never cached as
  "not found". The CMS API returns **lowercase snake_case** keys
  (`provider_first_name`), not the Data Dictionary's display names; this broke
  every field silently until 2026-08-13. Verify field names against a live
  query. Medicare publishes these details for **individual clinicians only**:
  the patient sheet decides person vs organization from the NPPES
  `enumeration_type` (NPI-1 vs NPI-2), **not** from which table the row came
  from. A failed lookup returns `failure` (`blocked` for 401/403/429,
  `timeout`, `network`, `error`), `status` and CMS's message; after `blocked`
  the GET fallback is skipped, so a refusal is not pressed twice. Since
  2026-12-22 the patient sheet shows `clinician_status` first (CMS's monthly
  Doctors and Clinicians file, public read) with its release date, never
  graduation year, and does not call `cms-provider`: CMS answers our servers with
  403 "Access Denied" (Akamai; same from another cloud server, while a browser
  works). Do not work around the block. Only the dashboard popup still calls it.
  An NPI-2 has no section; no row for a clinician says "not in the monthly file", never "inactive"; a failed read
  says "could not load".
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
  cannot book (patient sign-up is closed until the BAAs), so this lets them
  leave a number. **New requests are off unless `CALLBACK_REQUESTS_ENABLED` is
  exactly `true`** (2026-12-22, until an attorney approves collecting names and
  numbers): a POST is then 503 `closed: true` before the body is parsed or the
  database called, while `GET` and `PATCH` work as before. Public `GET ?open=1`
  answers `{open}` and reads nothing; the practice's `GET` carries `open` too.
  The pages treat it as off until told otherwise (`loadCallbacksOpen` and
  `canAsk` in `patient.js`, `S.callbacksOpen` in `portal.js`) and show the
  practice's number as the main button instead. While on, on a claimed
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
  that account's requests older than 90 days (`RETAIN_DAYS`); nothing else
  deletes them, so a practice that never opens its portal keeps them longer
  than the form promises. The portal's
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
  stop it), and `GLOSSARY` / `glossaryBody()` in the Answer screen's "What these words mean"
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
  Since 2026-12-22 every search tile and card shows only when `S.demand.available`
  (`searchesShown`; the admin also sees a failed load), so practices see none.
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
  Where's nearby list and comparison are in `dashboard-where.js` since
  2026-12-23 (see the maps and dashboard rules); each live check calls
  `market-score` once per ZIP, and "Work it out" calls it with `add=1`.
  Reports: `docCard` has Save / Remove; saved reports live in localStorage
  `pp.dash.savedReports` (at most 30, title, kind, body, area, date; a full
  store says so), listed under "Saved reports" in Ask and reports.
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
