---
paths:
  - "v2/netlify/functions/market-assistant.js"
  - "v2/netlify/functions/lib/{short-answer,answer-check,area-profile,providers-near,procedures,query-plan}.js"
  - "v2/assets/dashboard-{ai,v3}.js"
  - "scripts/test-{short-answer,market-assistant,answer-check,area-profile,providers-near,procedures-tool,query-plan}.mjs"
---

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
- **Short answers with a closed section (2026-12-27, the user's choice).**
  `lib/short-answer.js`: a question about one specialty's reading in one place
  (`isShort`) gets `reply: short` in its `<dashboard>` block, and the server cuts a
  reply that runs on to its opening prose, three sentences at most (`shorten`). The
  history keeps the whole reply, as preserved thinking needs. `figuresUnder` adds
  `figures`, "Show the figures" on the page: built from `get_market_insights`'
  result, no model call, each row through the figure check, an untraced row left
  out. No section when the question names another specialty or ZIP than the score
  loaded. Reports, comparisons, lists, words asking for detail and any lookup
  beyond the score stay whole. Tests: `scripts/test-short-answer.mjs`.
- **Answer first, load less (2026-12-26, the user's choice).** The prompt asks
  for the answer in two or three sentences, tables and billing codes only when
  the question needs them, and `get_area_profile` only for reports and questions
  about people. The score for the ZIP and specialty on screen rides in the
  question turn as a `<market_data>` block (`aheadBlock`): the exact
  `get_market_insights` result, once per place per chat, dropped if it fails or
  takes over 4 seconds. The figure check counts it as a tool result, by its
  place in the turn, never as the user's words (`isAhead`). A reply is still
  shown whole, after its figures are checked, so nothing is streamed.
- **Openings come from a list, never from the ranking (2026-12-22, the user's
  choice).** `get_market_insights` returns `openings` (`openingsFor`, from
  `MarketModel.openings`, each with `tested_against_hospital_data`) and
  `openings_note`; `[]` means none qualify, `null` means it could not be worked
  out. `back_test` (supported, mixed, against, untested) rides on the specialty
  detail, the ranking, comparisons and scenarios; `compare_markets` adds
  `is_opening`. The system prompt allows only that list for openings and
  opportunities, in answers and documents, and the Reports brief repeats it.
- **No unit or cutoff may stand only in a key name (2026-12-22).** The figure
  check reads values, not keys: `households_100k_plus` made "$100,000 or more"
  untraceable, and a report wrote "top income bracket". `get_area_profile`
  gives each cutoff a `label` and a value (`threshold_usd`, `from_age`,
  `below_age`) and `test-area-profile.mjs` walks the keys. `plainEvidence`
  rewrites market-score's evidence for the model only: percentile ranks that
  the score calls `_pct` become `_percentile`, `per_1k` becomes
  `adjusted_rate_per_1k_adults` with `rate_basis` (drive-time shared or
  site-weighted, never the clinician count over adults), and `nearest_miles`
  says it can point to the middle of a ZIP's listings. Never put an example
  figure in the system prompt: the check accepts any number found there.
- **Distances in `find_providers` start at `zip_pop_centres` (2026-12-22)**, the
  market score's own point, else the PLACES centre; `distance_from` says which.
  `get_area_profile` and `get_procedures` still use the PLACES centre.
- **Corrections (`correct_document`, 2026-12-22).** Exact-passage edits to a
  document written in this conversation. The server rebuilds the text from the
  history (`documentNow`), applies all edits or none, checks the changed lines
  (an untraced figure is always refused) and returns the whole document with
  `corrected`; the browser's `addDoc` replaces the card and a saved copy by id.
  It must be the only document call in its turn. A final reply that talks of an
  error with no correction since the question gets one nudge (`SYNTHETIC_DOC`,
  a wording test, separate from the figure repair). The result never echoes
  document text, which would make its figures a source. A fresh report starts a
  new conversation, so older reports cannot be corrected.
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
  Need evidence carries `compared_with` per figure (`plainEvidence`, 2026-12-23): US ZIPs
  for health measures, the state's for age shares. Pediatrics leads with Medicaid.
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

**Population questions (2026-12-23)** use the count in use (`assets/population.js`).
Once its averages are stored, `demographics_raw` plans run on `census_acs_zcta`
under the same column names (`buildPath(plan, true)`, `fromResidents`), leave out
ZIPs with nobody counted, and carry the insurance base beside the insured count. A
filter on the insured count is refused there, because it is worked out, not stored.
`get_area_profile` leaves those ZIPs out and names them in `notes`.

Covered by `scripts/test-query-plan.mjs` and `scripts/test-population.mjs`.
