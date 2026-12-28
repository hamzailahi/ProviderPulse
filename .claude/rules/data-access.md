---
paths:
  - "v2/assets/**"
  - "v2/netlify/functions/**"
  - "scripts/**"
---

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

**Paging on a key that repeats (2026-12-23).** "Rows after the last key" loses
the rest of a key when a page ends inside it: `cdc_places` has 33 rows per ZIP,
so every catchment over 30 ZIPs lost some health measures. `pagedGet`
(`market-score.js`) and `pagedAll` (`providers-public.js`) now drop the last
key of a full page and read it whole on the next one. Page any new query on a
unique key, or do the same.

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
search clears it. Since 2026-12-28 an area that would reach the cap is shown by counts
instead (`places-and-big-areas.md`); the cap and its notice are what is left when the counts do not load. The Medicare procedures loader asked for all of a state's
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

## Asking for less, at the same time (2026-12-26)

`market-score` runs independent reads together and keeps whole-state and
national figures in the instance's memory through `lib/reuse.js`: only a whole
read, only once its newest row is an hour old, for ten minutes at most, and
every request checks for newer data first. Use it for anything shared by a whole
state; never keep a listing count or a read that failed. In the browser,
`tableQuery` asks for the first page alone and then three at a time, joined in page order.
Before changing any of this run `node scripts/live/speed-compare.mjs`
(read only: `scores`, `searches` or `map`, `--part 1/8`, `--before <commit>`),
which runs the old and new code on the live data and reports every difference.
`--index 071` instead hands the page the listings in a new index's order: results
are keyed by NPI, so their order never rests on the database's. The one list that
does is "other listings at this address", among entries with the same name.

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

## Verify against real data, not assumptions

Both taxonomy bugs, the LEIE coverage limit, the CMS field names, and the
benchmark timeouts were found by querying live data. The publishable key
allows read-only probing:

```bash
curl -s "$SUPABASE_URL/rest/v1/clinics?select=primary_taxonomy&limit=1000" -H "apikey: $PUBLISHABLE_KEY"
```

`200` with `[]` means the table exists but RLS hid the rows; `404` means the
table is missing; `400` means a column is.
