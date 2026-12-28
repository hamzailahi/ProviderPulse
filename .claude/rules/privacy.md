---
paths:
  - "v2/netlify/functions/**"
  - "v2/assets/{patient,portal,track}.js"
  - "supabase/migrations/**"
---

## PHI handling rules

- Never log PHI values. Profile-update audit rows record **field names** only.
- Patient data flows only to the patient's own session and their own
  navigator prompt. On a specialty browse, health history is omitted from the
  prompt entirely.
- Roles are checked server-side (see access model), never read from
  `user_metadata`.
- The published surface, to re-read before shipping any change to it:
  `providers-public.js` (`PUBLIC_COLUMNS`, `ADDED_COLUMNS`), `npi-activity.js` (`ACTIVITY_COLUMNS`), `demand-stats.js` (`MIN_GROUP`), `track.js` (`Track.EVENTS`: what may be counted; `Track.LISTING_EVENTS`: what may name a claimed listing), `listing-leads.js` (a practice sees only its own counts, by day; never add a time of day, ZIP or anything about the visitor), `booked-count.js` (a listing, a day and a count the practice keeps; never a text box or a field about the patient),
  `lib/query-plan.js` (`TABLES`), `appointment-briefing.js`
  (`BRIEFING_FIELDS`), `market-score.js` (aggregate public data only), and
  `market-assistant.js` (`TOOLS`: anything a tool returns reaches the model
  and then the user).
- All API values placed in the DOM go through `textContent` (the `h()` / `el()`
  builders), never `innerHTML`. Where the dashboard still builds HTML strings,
  values must be escaped.

## Home addresses (2026-12-28, migration 072)

The rule is in `docs/SECURITY.md`, the evidence and numbers in `docs/home-addresses.md`.

- **A hidden listing is one with no `address`.** Pages and functions test that, so they
  behave the same before and after 072. Its `latitude`/`longitude` are the middle of its
  ZIP: use them for counts and area reads, never for a pin, distance or directions.
  `rankMiles` (care-search) adds 2 miles for order only, so a ZIP's middle never wins.
- **The triggers `hide_address` decide, not the caller.** A job writes the true address
  and the trigger moves it to `listing_private` (service role only). An update that
  leaves the address empty keeps the original. New rows start hidden.
- **A job that needs a true address** (matching, geocoding, counts) reads
  `listing_private` through `scripts/lib/listing-private.mjs` or a `coalesce`, and
  prints no street. Anything that compares an address with ours must do the same, or a
  hidden listing looks changed every week.
- **Live lookups pass through `lib/shown-address.js`** before anything is returned
  (`nppes-lookup`, `cms-provider`): a federal answer holds the street we hid. If the
  check itself fails, the street is left out.
- `home-address.js`: public `POST {npi}`, 5 an hour per caller, 200 hidden a day in
  total, then marks wait for review. Hospitals, addresses with ten or more unrelated
  clinicians and ones the practice confirmed also wait. No name, account or IP is kept.
- `address-choice.js`: the practice's own answer in the portal, owner only, audited.
- `admin-review.js` kind `home`: `keep_hidden` or `show_again`, never in bulk.
- Never select `*`, or filter by `address` or `phone`, for a visitor on
  `cms_procedures_full` or `cms_provider_cache`: 072 closed both.

## A language change keeps the search in the tab, once

`pp.lang.search` (sessionStorage, 2026-12-23) holds a search across the reload a
language change needs, is removed as soon as it is read, and expires after a
minute. It never holds guided answers or anything typed about symptoms, and
nothing from it goes in the address bar, a log or a count.

## Demand logging records the search, never the searcher

One `demand_log` row per search: ZIP, taxonomy terms, payer, source, match
count. **No user id, no JWT subject, no free text, no IP.** Fire-and-forget
with a 3s budget.

**Closed to all but the admin since 2026-12-22 (the user's choice).** Only
signed-in patients are logged and patient sign-up is closed, so the rows are
test searches. `publicSince` in `demand-stats.js` opens it only when
`PATIENT_SIGNUP_ENABLED` is `true` and `SEARCH_COUNTS_SINCE` is a date that has
come, and earlier searches are never counted for the public. Until then
everyone gets `available:false, reason:'not_counting_patients'` before the log
is read; an admin token gets the counts with `admin_only:true`, `no-store`.

`demand-stats.js` is public once open. **`MIN_GROUP = 5` over `WINDOW_DAYS = 90` is not
optional**: below it a group returns `{suppressed:true}` with no count, the
total is withheld when it could reconstruct them (under 5 searches, exactly one
hidden group, or hidden groups summing to under 5: until 2026-11-25 a total of
12 beside a visible 10 revealed a hidden 2), and suppression runs
**before** sorting so the ranking can't leak. Every extra dimension slices the
same rows thinner; re-derive the threshold before adding one.

`providers-public` also publishes a claimed listing's `taxonomy_code` (2026-12-22):
the NUCC code NPPES holds for the NPI, public there already.
And `confirmed_on` (2026-12-23), the day the practice confirmed a listing or location:
a date only, never a time or who pressed the button.

The guided search's answers (kind of care, place, insurance, distance) are never
stored, logged, counted or put in the address bar; see `maps-and-dashboard.md`.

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

**Find a referral** (2026-12-23) asks for a specialty, ZIP, distance and plan, never
anything about a patient. Never log, count or store a search there (no demand log, ZIP
queue or `track` step), and never add a free-text field or a note to a saved listing.
