---
paths:
  - "scripts/test-*"
  - ".github/workflows/tests.yml"
---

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
node scripts/test-claude-docs.mjs         # CLAUDE.md under 200 lines; every topic file listed, under 40,000 characters, its paths matching real files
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
