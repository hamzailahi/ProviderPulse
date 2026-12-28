---
paths:
  - "v2/assets/{taxonomy-map,specialties,directory,patient,portal,market-model}.js"
  - "v2/assets/dashboard*"
  - "v2/netlify/functions/{patient-match,market-score,demand-stats,payers}.js"
  - "v2/netlify/functions/lib/providers-near.js"
  - "scripts/*taxonomy*"
  - "scripts/build-market-benchmarks.mjs"
  - "scripts/propose-patient-specialties.mjs"
  - "scripts/test-patient-query.mjs"
  - "supabase/reference/*taxonomy*"
---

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
`market-score.js` and `scripts/build-market-benchmarks.mjs`.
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
   `TaxonomyMap.groupings`, so a new NUCC release needs no code change. The key's `I`/`O` comes from the listing's
   table, not its code (2026-12-28; `groupingKey`), so a group can also stand in the other half, in its own color
   (`PLAIN_ORG` names it there, such as "Physician practices"). The
   provider groups in the map key (plain names in `PLAIN_GROUP`, the official one in the tooltip;
   a grouping without one shows its official name; `dashboard-v3.js`, fed by `window.onGroupingCounts` after each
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
   `resolveQuery` (in `specialty-words.js` since 2026-12-28) matches label words as **whole words** (a substring test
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
the model; "Biggest opening" uses `MarketModel.openings` since 2026-12-22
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

**A specialty's name inside a sentence** goes through `MarketModel.lowerName` (2026-12-27),
never `toLowerCase()`, which wrote "behavior therapy (aba)" and "ob-gyn".
