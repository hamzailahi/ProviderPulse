# ProviderPulse

[![Tests](https://github.com/hamzailahi/ProviderPulse/actions/workflows/tests.yml/badge.svg)](.github/workflows/tests.yml)
[![LEIE import](https://github.com/hamzailahi/ProviderPulse/actions/workflows/leie-import.yml/badge.svg)](.github/workflows/leie-import.yml)
[![Medicare activity import](https://github.com/hamzailahi/ProviderPulse/actions/workflows/medicare-activity-import.yml/badge.svg)](.github/workflows/medicare-activity-import.yml)
[![Medicare county enrollment import](https://github.com/hamzailahi/ProviderPulse/actions/workflows/medicare-enrollment-import.yml/badge.svg)](.github/workflows/medicare-enrollment-import.yml)
[![Medicare Advantage payers import](https://github.com/hamzailahi/ProviderPulse/actions/workflows/medicare-advantage-payers-import.yml/badge.svg)](.github/workflows/medicare-advantage-payers-import.yml)
[![ZIP-county crosswalk import](https://github.com/hamzailahi/ProviderPulse/actions/workflows/zip-county-crosswalk-import.yml/badge.svg)](.github/workflows/zip-county-crosswalk-import.yml)
[![CDC PLACES import](https://github.com/hamzailahi/ProviderPulse/actions/workflows/cdc-places-import.yml/badge.svg)](.github/workflows/cdc-places-import.yml)
[![Market benchmarks](https://github.com/hamzailahi/ProviderPulse/actions/workflows/market-benchmarks.yml/badge.svg)](.github/workflows/market-benchmarks.yml)
[![License: All Rights Reserved](https://img.shields.io/badge/License-All%20Rights%20Reserved-red.svg)](LICENSE)

Live at **https://providerpulse-v2.netlify.app**

*Last updated 2026-12-28. See the [Changelog](#changelog) for what changed and when.*

## Contents

- [Background](#background)
- [What's in the product](#whats-in-the-product)
- [The market opportunity model](#the-market-opportunity-model)
- [Data](#data)
- [How the AI pieces are scoped](#how-the-ai-pieces-are-scoped)
- [Access control](#access-control)
- [Architecture](#architecture)
- [Running it locally](#running-it-locally)
- [Environment variables](#environment-variables)
- [Scheduled jobs](#scheduled-jobs)
- [Tests](#tests)
- [Known limitations](#known-limitations)
- [Changelog](#changelog)
- [License](#license)

## Background

Provider directories, the kind an insurer or a search tool hands a patient
to find a doctor, are notoriously out of date. A listing can carry an
address the practice moved out of two years ago, a specialty that's no
longer accurate, or an NPI that's been excluded from federal healthcare
programs entirely. Patients act on the listing anyway, because there's
usually no way to tell which entries are trustworthy from the outside.

ProviderPulse is built around that problem from two directions at once.
Think of it as a better Zocdoc with a real map. Patients search for care
near them and request an appointment. Providers get a portal that gives
them a reason to keep their own listing current, plus a market dashboard
that shows where their specialty is underserved. Underneath both sits a
scoring engine that flags listings likely to be stale, using behavioral
signals (Medicare claims activity, PECOS enrollment) rather than trusting
whatever the registry says.

It's a solo project, built end to end: data pipeline, backend, all three
frontends, and the review tooling for the OIG screening step.

## What's in the product

The product has two sides with separate homes. Visitors land on the
homepage at `/` (`home.html`), and patients search at `/find` (`app.html`). Providers land on `/portal` after signing in, and the market
dashboard lives at `/dashboard`. The dashboard is provider-only (plus a
staff allowlist for demos), so patients never see market data.

**Patient side: search-first.** A patient picks a kind of care (13
"doors": doctors and clinics, urgent care, emergency rooms and hospitals,
pharmacies, labs and imaging, mental health and addiction, dental, therapy,
home and senior care, equipment, rides, community services, surgery
centers) or types what they need, a specialty or plain symptoms, and a ZIP
code. Results appear as cards next to a full-size map, limited to the
chosen radius (5, 10, 25 or 50 miles), in "best match" order: the
specialty's own clinicians and places first, sites only some people can
use (VA, military, tribal) last. Listings at one street address fold into
one card. Typing a procedure ("colonoscopy", "cataract surgery") ranks who
nearby billed Medicare for it most in 2024. Filters narrow by low-cost clinics (FQHCs, community and rural
health clinics, health departments), insurance and verified listings. Each result
opens a detail sheet with hours, accepted insurance, and Medicare
credentials pulled live from CMS for individual clinicians (organizations
are recognized from the NPPES enumeration type and told apart honestly,
since Medicare does not publish those details for them). An AI helper is
available as an optional side panel, not the main way in. Nobody has to
sign in to search, open a listing or call. An account is needed only to
request an appointment with a claimed listing, track requests, keep a
profile, or use the AI helper.

The helper maps symptoms and conditions to NPPES taxonomy terms and ranks
by proximity. If the patient has insurance on file, it promotes listings
that have confirmed they take that plan *and* actually practice the
specialty being searched. That second check matters more than it sounds;
see [Data](#data) for what happened before it existed.

**Provider registration.** Registration validates the NPI with a Luhn
checksum, looks it up against the live NPPES registry, rejects deactivated
NPIs outright (NPPES never removes them, it just marks them inactive), and
requires the name on the form to match the registry record. From there it
runs OIG exclusion screening (below). The registration page itself is now
a pitch only; a signed-in provider is sent straight to the portal.

**Provider portal (`/portal`).** A sidebar app with seven sections:

- *Overview*, the home screen: listing completeness, pending appointment
  requests, and a snapshot of the local market.
- *Appointments*: an inbox of patient requests. Providers confirm (and can
  set the time when they do), decline, or mark complete.
- *My listing*: hours, accepted insurance, and profile details, with a
  live count of what's filled in.
- *Locations*: multiple practice addresses, one of them primary.
- *Competition*: nearby listings in the same specialty on a map, and how
  many of them are missing hours or insurance.
- *My NPIs*: add the NPIs of other offices or clinicians, each verified
  against the registry (live at once when the registry lists the account
  holder, otherwise after review) and each with its own listing.
- *Find a referral*: specialists near a ZIP by specialty, distance and plan,
  in the patient search's order with confirmed plans first, and a private
  list of saved specialists.
- *Listing accuracy check* (on Overview): the Directory Accuracy engine run
  on the provider's own listing, with what to fix.
- *Medicare footprint* (on Overview): the provider's own top Medicare codes
  for 2024, with services, patients and average payment, beside the same
  codes within 10 miles: how many others bill them, the provider's share,
  and the doctor's fee and the facility's fee shown apart.
- *Market*: a link into the dashboard, opened on the provider's own ZIP
  and specialty.

**Appointment requests and pre-visit briefings.** Each side can only move
a request in the direction that's theirs to move: a patient cancels, a
provider confirms, declines or completes. That's enforced in code, not
left to row-level security to guess at. Requests are made by NPI, and the
response names the other party without ever exposing internal provider
ids. Once a request is confirmed, the provider gets a short pre-visit
briefing assembled from the patient's profile and, if they've uploaded
and approved anything, the specific facts pulled from those documents.
Nothing the patient hasn't explicitly signed off on is used. The briefing
is organized, not diagnosed, and its non-diagnostic disclaimer is checked
twice: once in the prompt, and again on the way out, so a model that drops
it doesn't get the last word.

**OIG exclusion screening.** NPPES will tell you an NPI exists; it won't
tell you whether that provider has been excluded from Medicare and
Medicaid. That list comes from a separate HHS OIG dataset (LEIE), which
has a real limitation worth stating plainly: only about 10.5% of its
83,000+ records carry a usable NPI. So there are two checks, deliberately
different in severity. An NPI match is a hard block. A name-and-state
match is a flag, not a block. Five different providers named Maria
Hernandez practicing in Florida is a real thing that happens, and
autoblocking on a name collision would lock out legitimate providers. A
flagged listing goes into a review queue where a human compares it
against the matching LEIE record and clears or blocks it. Every decision
is logged.

**Directory Accuracy audit engine.** This is the scoring layer behind the
"is this listing still accurate" question. It's a hand-weighted, explained
model, not a black box. It combines a handful of signals (deactivated
NPPES status, last year of Medicare claims activity, PECOS enrollment)
through a logistic function rather than a clamped sum, because a clamped
sum turned out to discard most of the evidence on well-corroborated
providers. Two findings override the arithmetic outright: a deactivated
NPI always caps at "likely inactive," and an open OIG flag always forces
"unverifiable pending review." A missing input is never treated as a clean
signal. It's recorded as `unknown` and shown in the narrative. Findings
feed a written rationale generated separately from the scoring pass, so a
single audit can't be read two different ways depending on which model
wrote which part.

**Market dashboard (`/dashboard`).** A map plus an insight panel. For a
provider it opens on their own ZIP and specialty, and they can search any
ZIP, city or state from the same screen; the panel keeps reading the area
against their specialty, and a *My market* button goes back home. Staff
running a demo for a prospective client get the same dashboard without the
personal parts.

From 1,000 px wide the map fills the screen and the words float on its left. An arrow hides
them and a divider resizes them. The search is a place, a specialty and, for those who want
it, an exact provider type; afterwards it folds to one line with a Change button. Dots are
colored by the official NUCC groupings under everyday names (vivid colors for individual
clinicians, muted ones for organizations). The map key shows every provider at first, switches
to the chosen specialty alone, and has a checkbox and a count for each group. A numbered
circle has a ring in the colors of the groups inside it. A provider's popup shows its full
classification and code. The page has four places. **Answer** comes first: the result in plain
words, three reasons and how sure we are, from the market opportunity model described
next. **Where** colors the map by result and lists the nearby ZIPs with openings first, with a
side by side comparison of two. Elsewhere ZIPs have no color until one is chosen.
**Area facts** holds people and insurance, health, procedures, and supply and
care. **Ask and reports** holds the assistant and the report builder.
**Procedures** switches between Medicare clinicians
(Part B), Medicare hospital outpatient, Medicare hospital inpatient and
Medicaid, and remembers the choice. **Reports** is a builder on top of the assistant
below: pick a market memo, expansion one-pager or client pitch, the
specialty, optional ZIPs to compare, who it is for and what it must
answer, and the assistant writes it. Every document from the session
collects there for copying, downloading or printing.

**Ask AI: the market assistant.** A chat in Ask and reports that answers
from the same data. It remembers the conversation, suggests questions
about the market on screen, and shows what it is doing as it works
("Scoring 38017 for cardiology"). It can:

- explain a market with the opportunity model (archetype, factors,
  confidence, caveats), citing the numbers;
- profile the whole area on the map: every loaded ZIP (at least 8; the
  nearest are added when the map holds fewer), with Census demographics,
  the CDC health survey measures from Area facts and Medicare and
  Medicaid procedures, as area totals plus a line per ZIP;
- compare two to four ZIPs for a specialty side by side;
- count and list nearby providers of a specialty within a radius;
- report procedure volumes and payments nearby (top CPT/HCPCS codes,
  patients, services, average Medicare allowed and paid, Medicaid claims
  and dollars, hospital APC and DRG groups), with each source's limits;
- answer statewide or cross-market counts through the query-plan allowlist
  described below;
- move the map and set the specialty filter ("show me dermatologists
  near 38138");
- write a market memo, expansion one-pager or pitch summary for a
  prospective client, as a card that can be copied, downloaded or printed
  to PDF. Reports from the report builder run to about 1,200 words, written
  in two or three parts that join into one document, with an area
  profile, a "Health of the area" section and procedures.

## The market opportunity model

The Answer screen classifies 40 of the 44 patient-facing specialties in
the area around a ZIP. Four are searchable but not scored: nobody opens a
practice in Hospital-based clinicians or Other health services, nurses are
almost always employed, and physician assistants already count toward
primary care. A listing
belongs to a specialty by its official NUCC code, the same table patient
search uses. The area is every ZIP whose centre is within 10 miles (at least
the 10 nearest, out to 25 miles in rural areas; at most 60 ZIPs or about 1
million adults in dense cores). It lives in
`v2/assets/market-model.js`, runs inside `market-score.js`, and is covered
by `scripts/test-market-model.mjs`.

Each specialty is scored 0 to 100 from five factors:

| Factor | Weight | What it measures |
|---|---|---|
| Health need | 30% | How common the conditions this specialty treats are locally (CDC PLACES measures chosen per specialty, e.g. heart disease, blood pressure and stroke for cardiology), plus the age mix it serves, against national percentiles |
| Access gap | 30% | Clinicians per 1,000 adults in the catchment vs the national rate for that specialty |
| Ability to pay | 20% | Insured rate (70%) and household income (30%), ranked within the state. Income is median household income, the share of households at $100k+ and low poverty when the Census detail is loaded, else the share at $75k+ |
| Federal shortage | 10% | HRSA shortage-area (HPSA) score for the matching discipline, using the ZIP's own county when it can be matched |
| Room from competitors | 10% | Distance to the nearest same-specialty listing |

The score then maps to an archetype with a one-line strategy: **Prime
expansion**, **Safety-net opportunity**, **Latent demand**, **Crowded
premium market**, **Saturated**, **Balanced**, **Unserved**, or **Not
enough data**.

Three rules keep it honest:

1. **Unknown is never average.** A missing factor is left out and the
   weights are renormalized. It is never filled with 50.
2. **Every fallback is disclosed.** If the shortage score falls back to
   the state median, or a factor has no data, it shows up in that
   specialty's data notes and lowers its confidence (high, medium or low).
3. **Every score explains itself.** The three factors that moved it most
   are written out in plain English, and every factor bar shows the
   evidence behind it.

The provider's own listing is never counted as their competitor. National
benchmarks (percentiles per health measure, listings per 1,000 adults per
specialty) are built by a quarterly job into `market_benchmarks`.

## Data

The map runs on the NPPES national provider registry (organizations and
individual practitioners), CMS's Physician & Other Practitioners dataset
and PECOS Order & Referring file for claims and enrollment activity, CMS
Medicare enrollment and Medicare Advantage contract data, HUD's ZIP-county
crosswalk, CDC PLACES for health measures, HRSA shortage designations,
Census demographics, and the HHS OIG exclusion list. All 50 states plus DC
are loaded: roughly 1.9 million organizations and 7.15 million individual
physicians, around 9 million providers in total. They were loaded through
a one-time national bulk-load pipeline (run by hand, state by state, from
the raw NPPES dissemination file), layered under an hourly incremental job
that backfills whichever ZIP codes actually get searched.

Addresses are geocoded server-side by Google's Geocoding API, with
OpenStreetMap's Nominatim as the free fallback. Map tiles come from
MapTiler: a light gray street map on the patient app and portal, and a light
data-visualization style on the dashboard, so the colored dots stand out.

The least glamorous and most consequential problem in this codebase is
that the same specialty is described three different ways depending on
which import batch a row came from. NPPES calls it "Family Medicine," one
import batch calls it "Family Medicine Physician," and another calls it
just "Facility / Clinic" with no discipline attached at all. Matching
"Family Medicine" against only the long-form vocabulary returned zero
results in production. Expanding to only the long-form terms then hid an
entire ZIP's worth of clinics from the opposite direction, and the map
showed "0 Providers" while pins were still visibly on screen. The fix is
to always match the bare term alongside its expansions, normalized and
compared at word boundaries rather than as a naive substring. The browser
side now shares one implementation (`assets/directory.js`), though the
server functions still carry their own copies. A partial database-level
normalization pass cleaned up part of this (roughly 8,500 rows
mechanically remapped, verified by row-count shift). The "category form"
vocabulary, bucket labels like "Facility / Clinic" that don't correspond
to any real specialty code, was deliberately left alone rather than
guessed at.

City-name search had a related problem: the same city can be stored under
several genuinely different spellings at once. Port St. Lucie, Florida
shows up as `PORT SAINT LUCIE`, `PORT ST LUCIE`, and `PORT ST. LUCIE`.
These aren't typos. All three are real, separately populated rows (675,
302 and 23 in one table alone). The same split shows up for Fort/Ft,
Mount/Mt, North/N, South/S, East/E, West/W, and Sainte/Ste, and some
cities combine two of them (East St. Louis resolves six different ways).
Search now expands whatever a user types across every combination before
querying, rather than trusting an exact match on one spelling.

One more thing worth naming because it shaped a real recommendation bug:
claimed provider listings used to be injected into the care navigator's
candidate list without checking whether they actually practiced the
searched specialty. The one registered family-medicine practice in a ZIP
got recommended for dermatology and cardiology searches alike. The model
wasn't hallucinating; it was reasoning correctly over a candidate list
that had been corrupted before it ever saw it. The fix was upstream of the
prompt: gate the injection on specialty match, and treat an unknown
specialty as a non-match rather than a permissive default. Since
2026-12-22 claimed listings are not added at all: claiming changes neither
who is suggested nor their order.

The dashboard's market-opportunity score had a similar bug, found the same
way: checking live counts rather than trusting the code's own assumption.
It computed provider density from organization-level NPPES records only,
while individual physicians live in a separate table and, in most ZIPs,
outnumber the organizations they might practice at. In one ZIP used to
verify this, 217 organizations were counted and 544 individual physicians
silently excluded, so the score was working from roughly a quarter of the
real supply. Fixing it moved that ZIP from underserved to well served.
That's the more consequential kind of bug: a confidently wrong business
answer rather than a crash. Both tables are now merged at every level the
score computes, and the UI shows the organization/individual split so the
total is something a reader can check.

PostgREST caps every response at 1,000 rows no matter what `limit` says,
so every query that could exceed that pages explicitly (keyset, reading a
repeated key whole when a page ends inside it, or offset), and the response says
when a count is a floor rather than a total.

## How the AI pieces are scoped

Every AI feature in this product is built around one rule: constrain what
the model can see and do, don't just instruct it not to misbehave. A
system prompt is advisory, and a determined-enough input can talk a model
out of it. An absent database table or a pre-filtered candidate list
can't be bypassed that way.

The clearest example is the dashboard assistant's database tool. The model
never writes a query; it proposes a single JSON query plan, and a separate,
non-AI allowlist decides whether that plan is even allowed to run before
anything touches the database. The
model never sees credentials, never writes SQL, and cannot name a table
outside four specific ones (none of which hold patient data, provider
contact information, or audit logs), because those tables aren't in the
allowlist's vocabulary at all. `select *` is rejected outright, so a
future column added to an allowed table doesn't silently start leaking
through an old query plan. This was tested against adversarial phrasings,
including a plan that tried to smuggle in a raw `SELECT`.

The assistant as a whole follows the same rule. Its instructions live on
the server, not in the browser, and every tool it has is read-only over
public aggregate data: the market score, the provider directory, and the
allowlisted tables. Moving the map and writing a document are handed back
to the browser to perform; nothing the model does writes to the database.
Netlify stops a function at 26 seconds, so the assistant works in steps:
a model call only starts when it has close to the whole clock (about 18
seconds), so a long answer such as a one-pager is written at the start of a
fresh call and never squeezed into the tail of one that spent its time on
lookups. Otherwise the step is handed back and the browser continues from
there. The conversation is echoed back exactly as the API
returned it, never edited.

The care navigator only ever sees that patient's own profile, and only
sees candidate providers already filtered to the searched specialty. The
audit engine's narration step sees the decomposed scoring signals and
nothing else, so it can't state a fact the scorer didn't record. If the
model's output fails to parse, the system falls back to a deterministic,
template-built rationale rather than failing the audit or guessing. The
pre-visit briefing follows the same pattern one layer further into PHI:
the model only sees facts the patient has already approved, never the
source documents, with the same deterministic fallback.

Every JSON-producing call (document extraction, audit narration, the
assistant's tool inputs) is constrained with the API's own schema enforcement
rather than a prompt asking nicely for "JSON only, no prose." The earlier
approach mostly worked and occasionally didn't, in a way that was hard to
tell apart from a real parsing bug until it happened in production. A
guarded parse is still kept everywhere, because a refusal or a token-limit
cutoff can produce a response that never reaches the schema check.

The market assistant requires a signed-in provider (or an allowlisted
staff account); it is not an open endpoint.

## Access control

Everything sits behind Postgres row-level security, with the service role
reserved for the handful of operations that legitimately need to bypass
it: writing audit logs, creating profile rows, and publishing the one
intentionally public overlay of registered provider data. Patient health
information is self-only. A signed-in patient's token can read and write
their own profile row and nothing else. There's no self-insert policy at
all (rows are created server-side under the service role), and PHI is
never logged. An audit record for a profile update stores which field
names changed, never the values.

Roles are decided server-side. Supabase `user_metadata` is writable by the
user, so it is never trusted as a role: someone is a provider only if a
`provider_profiles` row exists for them. Demo access for staff comes from
the `STAFF_EMAILS` environment variable, checked on the server.

The functions that publish anything unauthenticated are the places worth
double-checking before adding a field: the public provider lookup (an
explicit column allowlist, only listings whose review status is clear,
never the internal auth id), the aggregate search-demand endpoint (which
answers only the admin until real patients are counted, and always
suppresses any group small enough to be re-identifying; a single search
for a rare specialty in a small ZIP is a fingerprint, not an aggregate),
the market score (public aggregate data only), the query-plan
allowlist described above, and the product counter endpoint (it accepts
only event names from a fixed list and stores counts per page per day,
nothing about who sent them).

One access-control bug shipped and was later found and fixed: two provider
tables were briefly readable by anyone with the public API key, including
the internal auth user id and OIG review status, because a cleanup query
filtered on the wrong string value and silently matched nothing while
still reporting success. The lesson that stuck: verify a policy fix with
the same credentials a real client would use, not with a query built the
same way as the thing you're trying to verify.

A full audit on 2026-09-28 closed several more gaps, including unescaped
values in the dashboard, unauthenticated access to the AI endpoints,
missing input validation on appointment and document endpoints, and
briefings being available for unconfirmed appointments.

## Architecture

Static HTML and vanilla JavaScript on the frontend: no framework, no build
step, no `npm install` to serve the pages. The functions have exactly one
dependency, Anthropic's SDK (`v2/package.json`), which Netlify installs
and bundles on deploy. The backend is Netlify
Functions calling Supabase's REST API directly (no ORM), with Postgres,
authentication and row-level security handled by Supabase. Maps are
Leaflet with MapTiler tiles. AI features run on Anthropic's Claude models,
split by latency and task weight: the fastest model for anything in the
critical path of a patient request, a larger one for longer-form
generation, and Claude Opus 5.5 at low effort for the dashboard assistant,
where reasoning across several tools matters most.

```
v2/home.html                 homepage (/)
v2/app.html                  patient app (/find: search, map, booking)
v2/portal.html               provider portal
v2/index.html                market dashboard (/dashboard)
v2/auth.html                 sign-in, routes each role to its home
v2/register-*.html           registration flows
v2/admin-review.html         review queue: held listings and new public names
v2/status.html               staff status page (/status): data freshness and product counters
v2/assets/                   shared browser modules, several also loaded by functions:
                               directory.js       map, search and taxonomy helpers
                               taxonomy-map.js    NUCC code to official grouping (generated)
                               specialties.js     the 44 patient-facing specialties (40 scored by the market model)
                               market-model.js    the market opportunity model
                               answer-words.js    the plain words on the dashboard's Answer screen
                               map-results.js     the dashboard map's result colors and the nearby ZIP list's order and words
                               dashboard-where.js the map key, nearby ZIPs, comparing two ZIPs and the circle
                               dashboard-key.js   the key floating on the map, and hiding the words
                               dashboard-places.css  the four places and the Answer screen
                               dashboard-look.css    the dashboard's own colors, type and map-first layout
                               track.js           anonymous product counters (the fixed event list), three of them also per claimed listing
                               review-codes.js    review reasons shared by the queue and the portal
                               dashboard-*.js     the market dashboard's script, in nine parts loaded in order
v2/netlify/functions/        backend: auth, matching, scoring, screening, audits, appointments
v2/netlify/functions/lib/    pure logic (scoring, query planning, auth, geocoding)
supabase/migrations/         schema history, applied by hand through the SQL editor
scripts/                     scheduled data imports, the benchmark builder, and test scripts
.github/workflows/           the scheduled jobs and the test workflow
```

Netlify Functions have a hard 26-second ceiling, so anything that chains
external calls (NPPES lookup, geocoding, an Anthropic call) is budgeted
deliberately. `patient-match`, for example, spends roughly 15 seconds
across NPPES, geocoding and the model call, with each step on its own
timeout, so a slow external service returns a clean error instead of the
whole function getting killed mid-response. Anything too large for that
budget, like the national NPPES bulk load or the market benchmarks, runs
as a script instead.

## Running it locally

No build step for the frontend (the `package.json` in `v2/` is for the functions only); it's served as
static files. You need the [Netlify CLI](https://docs.netlify.com/cli/get-started/)
for the functions and a Supabase project for the database.

```bash
npm install -g netlify-cli
git clone https://github.com/hamzailahi/ProviderPulse.git
cd ProviderPulse/v2
npm ci          # the functions' one dependency (Anthropic's SDK)
# create .env with the variables below
netlify dev
```

Schema changes live in `supabase/migrations/` but aren't applied
automatically, and Supabase keeps no history of what was run in its editor,
so these files and `supabase/schema/public.sql` (a weekly snapshot of the
live schema) are the only record. To build a fresh project, run
`supabase/schema/public.sql` once it exists; otherwise the migrations, after
the core tables. `supabase/migrations/README.md` lists every file's status. There's no migration runner: run each file in order, by
hand, in the Supabase SQL editor. The latest is
`071_clinics_search_index.sql` (applied 2026-12-27: faster searches of organizations; `supabase/queries/070_search_speed.sql` measures it as a visitor); `070_search_indexes.sql` (applied 2026-12-26: faster searches by specialty); `069_saved_specialists.sql` (applied by 2026-12-23: a practice's own list of saved specialists); `068_listing_name_changes.sql` (applied by 2026-12-23: new public names wait for review); `067_listing_confirmations.sql` (applied by 2026-12-23: the date a practice last confirmed its details); `066_medicare_assignment.sql` (applied by 2026-12-23: whether a clinician accepts Medicare's rates; the December 4, 2026 file is loaded); `065_booking_counts.sql` (not yet applied: booking link clicks and booked counts per claimed listing); `064_listing_events.sql` (applied 2026-12-22 by the "Apply migration" job: leads per claimed listing); `063_product_events.sql` (applied 2026-12-15 by the "Apply migration" job); `062_zip_drive_minutes.sql` (applied 2026-12-15 by `access-dry-run.yml`; filled for every state, DC and Puerto Rico the same day); `061_zip_market_scores.sql` (applied 2026-12-14 by `zip-scores.yml`; `060_callback_requests.sql` was applied 2026-12-14 by the "Apply migration" job); concurrent-index files go through `concurrent-indexes.yml`; 031 and 032 are marked do-not-run, and `030_taxonomy_code_indexes.sql` runs after the taxonomy backfill.

## Environment variables

| Variable | Required for |
|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | every function |
| `ANTHROPIC_API_KEY` | care navigator, market assistant (including reports), audit narration, briefings. This is the project's own Anthropic API account, separate from any personal account, so all AI usage bills there |
| `GOOGLE_GEOCODING_KEY` | primary geocoder; without it, geocoding falls back to Nominatim. |
| `ADMIN_EMAILS` | the operator's own account (create it in Supabase: Authentication, Add user). It counts as staff, gets a "View as" switch between the patient app, portal, dashboard and review queue, and opens the review queue without the shared password |
| `VIEWER_EMAILS` | comma-separated viewer accounts for marketing and partners, one email per person (create each in Supabase: Authentication, Add user). A viewer sees the patient app as a guest, the portal's read-only demo listing and the market dashboard with Ask AI, through the same "View as" switch as the admin, but never the review queue. Remove an email to cut that person off (they lose access when their session next refreshes, within an hour) |
| `STAFF_EMAILS` | comma-separated emails allowed into the dashboard for demos without a provider profile |
| `ADMIN_PASSWORD` | the OIG review queue (`admin-review.html`) |
| `AUDIT_ADMIN_KEY` | the Directory Accuracy audit engine (`audit-run`, `audit-narrate`, and `report-generate`, which now only renders audits) |
| `PATIENT_SIGNUP_ENABLED` | opens patient registration. **Closed unless set to exactly `true`**, since patient PHI storage isn't live until a Supabase BAA is in place. Existing patients can still sign in |
| `PATIENT_SIGNUP_EMAILS` | comma-separated emails allowed to register as patients while sign-up is otherwise closed, for internal testing with the tester's own information. Everyone else still gets "not open yet" |
| `SEARCH_COUNTS_SINCE` | the date (YYYY-MM-DD) from which patient searches count as real. **Leave it unset until real patients use the site.** Search counts reach practices only when this date has come and `PATIENT_SIGNUP_ENABLED` is `true`, and never include earlier searches. The admin sees the counts either way |
| `ENHANCED_LISTINGS` | comma-separated 10-digit NPIs whose claimed, verified, cleared listing is drawn larger in the patient app (a trial, 2026-12-22). Missing or empty means nobody; invalid entries are ignored. It never changes search order. Takes effect after the next deploy, then within about two minutes |
| `CALLBACK_REQUESTS_ENABLED` | lets patients leave a name and phone number for a claimed practice to call. **Off unless set to exactly `true`**, until an attorney approves collecting them. **Do not set it to `true` until automatic 90-day deletion is in place**: the form promises deletion after 90 days, but today a request is deleted only when its practice opens the portal. While off, new requests are refused before anything is read or stored and patients see the practice's phone number; practices can still view and close the requests they have |
| `DOCUMENT_UPLOAD_ENABLED` | patient document upload endpoints |
| `CENSUS_API_KEY` | `import-census-acs.yml`, `import-sahie.yml` and `population-dry-run.yml`; a free Census API key (https://api.census.gov/data/key_signup.html, activate it from the email) stored as a GitHub secret. Required: the Census answers data requests without one with "Missing Key" |
| `SUPABASE_DB_URL` | `schema-snapshot.yml`, `taxonomy-inventory.yml`, `db-size-report.yml` and the other database jobs; the Session pooler connection string from Supabase's Connect button (port 5432, with the database password), stored as a GitHub secret. The direct connection string won't work from GitHub's runners |
| `HUD_API_TOKEN` | `zip-county-crosswalk-import.yml` only; a free HUD USER token stored as a GitHub secret, not a Netlify variable |

The MapTiler key is public by design and restricted to the site's domain
in the MapTiler console.

## Scheduled jobs

GitHub Actions keep the backing data current. Every job can also be run
by hand from the Actions tab (`workflow_dispatch`).

| Workflow | Cadence | Source |
|---|---|---|
| `zip-scores.yml` | monthly, the 16th (continues itself until done) | scores every ZIP with 1,000+ adults by calling the market score itself, for the dashboard's "Where should I open?" ranking (`zip_market_scores`, migration 061). After a scoring change, run it with `rescore_before` set to that day's date to score every ZIP again |
| `leie-import.yml` | monthly, the 8th | HHS OIG exclusion list; a full refresh, not an upsert, so a reinstated provider actually disappears from the table |
| `medicare-activity-import.yml` | monthly, the 12th | CMS Physician & Other Practitioners PUF + PECOS Order & Referring |
| `medicare-enrollment-import.yml` | monthly, the 18th | CMS Medicare Monthly Enrollment, newest month only, overwriting the table rather than accumulating history |
| `medicare-advantage-payers-import.yml` | monthly, the 22nd | CMS MA enrollment by state joined to the MA Contract Directory, so plans show the brand name patients recognize rather than the legal entity |
| `payer-sources.yml` | manual, read only | finds the CMS insurer filings (MLR) and Medicaid managed care plan files the expanded plan list is built from, and records their columns and samples |
| `zip-county-crosswalk-import.yml` | quarterly, the 25th of Jan/Apr/Jul/Oct | HUD USPS ZIP Code Crosswalk API: which county each ZIP falls in, weighted by residential addresses |
| `import-sahie.yml` | yearly, September 10 (SAHIE trails by about two years) | Census SAHIE county uninsured estimates for people under 65 into `sahie_county` |
| `import-census-acs.yml` | yearly, January 15 (the ACS 5-year release lands each December) | ACS 5-year detail by ZIP into `census_acs_zcta`: household income in 16 bands, median income, poverty, age by sex, race and ethnicity, education |
| `market-benchmarks.yml` | quarterly, the 27th of Jan/Apr/Jul/Oct | builds the market model's benchmarks from CDC PLACES and the provider tables: national health-measure percentiles, national listings per specialty, and each state's listings per 1,000 residents, by the older count and by all residents. `residents_only` writes just the all-residents averages |
| `cdc-places-import.yml` | yearly, September 20 | CDC PLACES health measures by ZCTA |
| `nppes-refresh.yml` | weekly, Wednesdays | NPPES weekly files: adds new organizations, clinicians and secondary sites, updates moved or changed listings, and removes deactivated NPIs across the directory. New and moved addresses are placed only by an exact Census match; anything else is stored unplaced, never at a guessed point (a Google tier is built in but off). Falls back to the NPI Registry API when CMS's download site is down, refuses to write when a week's totals look abnormal, and commits its summary to `supabase/reference/nppes-refresh/`. a daily check starts the one-time March-to-now catch-up from the monthly file the day CMS offers it again (`mode: full` runs it by hand) |
| `address-rule.yml` | weekly, Thursdays, once it has been applied by hand | finds which addresses have evidence of a workplace and hides the street of every other listing; `dry_run` only counts, `undo` puts the originals back |
| `hidden-address-check.yml` | weekly, Thursdays, read only | reads the live site as a visitor and fails if a hidden street, pin, phone or fax appears anywhere |
| `place-unmapped.yml` | weekly, Thursdays | gives listings that have no map coordinates an exact location from the Census geocoder (up to 60,000 a week), filling in only what is missing; an address without an exact match stays off the map |
| `hospital-campus-candidates.yml` | manual, read only | lists likely hospital campuses missing from patient search (a hospital-named organization under a pharmacy, lab or similar code, no hospital listing nearby) for review before any are added |
| `npi-zip-enrich.yml` | hourly | incremental NPPES backfill, limited to ZIPs someone has actually searched |
| `taxonomy-inventory.yml` | manual only | lists every taxonomy name stored in the directory tables with row counts, plus the newest official NUCC code set and the CMS Medicare specialty crosswalk, in `supabase/reference/`, and rebuilds the taxonomy map from them; read only against the database |
| `procedure-sources.yml` | manual, read only | describes the Medicaid provider spending file (HHS) and the Medicare hospital outpatient and inpatient files (CMS) the Procedures panel's extra sources are built from |
| `procedure-tables.yml` | manual, yearly once HHS and CMS publish a new year | builds the Procedures panel's Medicaid table (per ZIP, specialty and procedure code) and the Medicare hospital tables (per hospital and payment group) from those files; `dry_run` writes nothing and reports what was dropped and how big it is; `apply` refuses unless the free disk entered covers the load |
| `procedure-summary.yml` | manual, after a new CMS year is loaded | adds up the Medicare procedures table per ZIP, specialty and code on the GitHub runner (no sorting in the database); `dry_run` reports the size, `apply` loads `medicare_procedures_zip` (migration 046) in one transaction, checks the totals, and refuses unless the free disk entered is three times the estimate |
| `concurrent-indexes.yml` | manual | builds a migration's indexes without locking the tables (038, location indexes; 070, the same by specialty; 071, one index for searches of organizations in place of 038's), dropping failed leftovers first and failing unless every index ends valid |
| `live-dashboard-audit.yml` | manual, read only | drives the live dashboard in a headless browser (ZIP, city, state, several ZIPs, specialty filter, neighbors, every tab, and a provider's home with a mocked profile) and reports every failed or slow request, console error and screenshot |
| `code-area-report.yml` | manual, read only | pulls a list of procedure codes within a radius of one ZIP (Medicare by clinician, Medicaid by ZIP and specialty, Medicare hospital outpatient GI and endoscopy groups) and uploads the CSVs as a run artifact for a spreadsheet; optionally pushes them to a throwaway `tmp/` branch, deleted after use |
| `tmp-branch-cleanup.yml` | manual | deletes every `tmp/` branch (the throwaway data branches above) |
| `procedures-panel-check.yml` | manual, read only | replays the dashboard's Medicare procedures requests for one city and compares what loads with direct queries for one specialty and a list of codes |
| `medicaid-code-probe.yml` | manual, read only | looks codes up in HHS's raw Medicaid file: every year, by state, what one state bills instead, and the suppression threshold |
| `procedure-codes-reference.yml` | manual | saves CMS's plain-language procedure descriptions to `supabase/reference/procedure-codes.csv`, the text the panel's word search is tested against |
| `population-dry-run.yml` | manual, read only | compares the population count used until 2026-12-24 with all residents for every ZIP: scores and labels that move, state averages against Census totals, searches that would pick another ZIP, and the plan's three stop conditions. The report is on the run's page, with full tables to download; about an hour. A red run means a condition failed or could not be checked |
| `public-query-check.yml` | manual, read only | runs one directory query exactly as the browser does (publishable key) and prints status, time and rows, to tell an empty result from a failed one |
| `procedure-tables-check.yml` | manual, read only | shows what the Procedures panel gets for one ZIP through the public key, beside direct counts and the tables' policies |
| `nppes-terms-check.yml` | manual, read only | sends every specialty's registry search term to NPPES and records what comes back |
| `db-size-report.yml` | manual only | read-only report of table, index and write-ahead-log sizes and dead rows, written to `supabase/reference/db-size-report.md` |
| `live-patient-audit.yml` | manual, read only | drives the deployed patient app on desktop and phone with real searches and records timings, results, accessibility (axe-core) and layout problems; `push_branch` (tmp/ only) copies the results for a cloud session |
| `apply-migration.yml` | manual only | runs one ordinary migration from a fixed list through psql and prints what it made, then checks the public key cannot read a private table (041) |
| `schema-snapshot.yml` | weekly, Mondays | dumps the live database's structure (tables, indexes, policies, grants; no data) to `supabase/schema/public.sql` and commits it only when it changed, so every such commit records a schema change |
| `tests.yml` | every pull request and push to main | syntax check, loading every function, and the test scripts below |

## Tests

No test runner and no dependencies: plain Node scripts that print a
pass/fail count and exit non-zero on failure. All of them run in CI on
every pull request and push to main.

```bash
node scripts/test-accuracy-signals.mjs    # the directory-accuracy scoring engine
node scripts/test-query-plan.mjs          # the query-plan allowlist behind the assistant's database tool
node scripts/test-claimed-relevance.mjs   # AI navigator: the same suggestions in the same order, claimed or not; NPPES board names
node scripts/test-market-model.mjs        # the market opportunity model
node scripts/test-sahie.mjs               # Census county uninsured estimates and how Insights reports them
node scripts/test-medicare-mix.mjs         # a ZIP's Medicare count never exceeds its population; the Medicare Advantage share names its county or state
node scripts/test-acs.mjs                 # the Census detail import, and the richer income ranking
node scripts/test-scenario.mjs            # the what-if re-score changes supply only
node scripts/test-answer-check.mjs        # assistant figures must trace to tool results
node scripts/test-density-benchmark.mjs   # the state comparison is like for like, and honest when unavailable
node scripts/test-market-benchmarks.mjs   # the benchmark builder counts each specialty's listings by code
node scripts/test-signup-gate.mjs         # patient sign-up is closed unless explicitly opened
node scripts/test-short-answer.mjs        # short answers in Ask, and the closed section of figures under them
node scripts/test-market-assistant.mjs    # the assistant: steps, tools, history rules (needs npm ci in v2/)
node scripts/test-payers.mjs              # the insurance plan proposal: names, members, Medicaid plans, the cutoff
python3 scripts/test-procedure-tables.py  # the Medicaid and Medicare hospital procedure builder, end to end on small files (needs duckdb)
node scripts/test-taxonomy-map.mjs        # the NUCC taxonomy map: no default bucket, primary-code choice, exact-name fallback, the reviewed ambiguous-name list, specialty coverage
node scripts/test-patient-query.mjs       # what a patient's typed words resolve to, and that every specialty finds listings by code
node scripts/test-providers-near.mjs      # the assistant's competitor lookup: distance from where residents live, codes in a location box, clinicians and organizations, failures never "none"
node scripts/test-catchment.mjs           # the market score's area: every ZIP within 10 miles, ZIP groups, a failed load refuses to score
node scripts/test-provider-npis.mjs        # one account, many NPIs: checks, review, own rows only, publishing and booking
node scripts/test-self-check.mjs           # a provider's own listing check: their NPI only, nothing written
node scripts/test-account-role.mjs        # roles come from the database (a provider or patient profile row), never from what an account says about itself
node scripts/test-demand-stats.mjs        # search demand stats: small groups and any total that would reveal them are withheld
node scripts/test-cms-provider.mjs        # Medicare clinician lookup: the real failure reported, CMS errors never cached as "not found"
node scripts/test-provider-locations.mjs  # practice locations: only real providers, never "verified" from the browser
node scripts/test-appointment-briefing.mjs # pre-visit briefing: confirmed visits only, no name or date of birth to the model
node scripts/test-gates-and-reports.mjs   # document upload stays off, audit report escaping, ZIP backfill queue
node scripts/test-listing-report.mjs       # report a wrong listing: only the NPI and issue are stored, repeats throttled
node scripts/test-admin.mjs                 # the admin and viewer accounts and their view switch
node scripts/test-address-fit.mjs          # typed addresses only match places that fit what was typed
node scripts/test-nad-match.mjs            # the National Address Database matcher: same number and street only, far-apart points refused, non-public states left out
node scripts/test-hospital-campuses.mjs     # the reviewed hospital campus list and how patient search shows it
node scripts/test-nppes-refresh.mjs        # weekly NPPES refresh: new, changed and deactivated NPIs, accurate geocoding only, limits, a rerun writes nothing
node scripts/test-npi-activity.mjs         # the public Medicare-activity lookup: published columns only, unknown never "inactive"
node scripts/test-procedure-finder.mjs     # the patient procedure finder: real CMS codes, words to procedures, per-clinician counts
node scripts/test-display-names.mjs       # listing names and cities as patients see them
node scripts/test-org-phones.mjs          # phone rules (usable numbers, which rows change) and the weekly refresh's NPI Registry API crawler on a fake API
node scripts/test-procedures-tool.mjs     # the assistant's procedures tool on a fake database: averages, word search, failures reported, hospitals, the per-ZIP totals table for broad reads
node scripts/test-area-zips.mjs           # stray ZIPs a city search leaves out
node scripts/test-code-list.mjs           # Procedures tab code lists: what counts as a list, the by-code, by-clinician and by-ZIP summaries
node scripts/test-area-profile.mjs        # the assistant's area profile: the map's ZIPs, topped up to 8, counts add up, health weighted by adults, failures never zero
node scripts/test-procedure-search.mjs    # the procedures search: words like "colonoscopy" find CMS's own wording, checked against real descriptions
node scripts/test-home.mjs                # the homepage: addresses, old links and signed-in patients sent on, Spanish, what was typed searched on /find and kept nowhere
node scripts/test-provider-page.mjs       # the For providers page: links and short address, sign-up opens the provider form, pictures, no unsourced number or promise
node scripts/test-dashboard-shared.mjs    # one specialty for every picker, need reasons and counts that name what they cover, procedures that survive a redraw, Medicaid first for pediatrics, the phone width on every page
node scripts/test-dashboard-places.mjs    # the four places, old links, the new labels and the Answer screen's words, missing figures never shown as zero
node scripts/test-where-map.mjs           # the dashboard's one map, its colors by result, the nearby list (a stale opening is never named), comparing two ZIPs, the first click on a ZIP, and every map tool still reachable
node scripts/test-dashboard-openings.mjs  # the dashboard\'s "Biggest opening" line, the answer it opens on and the report request: real openings only, the untested note, a plain line when none qualify
node scripts/test-listing-leads.mjs       # leads per claimed listing: counting, repeats, claimed and cleared only, day and period edges, a missing table, each physician only their own; booking link clicks, and booked counts a practice keeps
node scripts/test-name-review.mjs         # a new public name waits for an admin: own and added NPIs, direct writes refused, registration, before 068
node scripts/test-referral-finder.mjs     # Find a referral: the patient search's order, confirmed plans first, a private saved list, nothing logged
node scripts/test-home-address.mjs        # no hidden street, pin, phone or fax on any page or lookup; "This is my home address"; the portal and review queue
python3 scripts/test-address-rule.py      # what counts as evidence of a workplace (needs duckdb)
node scripts/test-listing-confirm.mjs     # "These details are still right": who may confirm, the server's date, each listing on its own, before 067, 90 days, both languages, search order unchanged
node scripts/test-enhanced-listing.mjs   # enhanced listings: who qualifies, what the card and page show, https booking links, and identical search order, filters, pins and navigator picks with the setting on or off
node scripts/test-guided-search.mjs       # guided search: the same requests, results, order and pins as the form for every choice, Back and Edit, 911 and 988, nothing stored or counted, Spanish
node scripts/test-language-search.mjs     # the search survives a language change, both ways: what comes back, what is never kept, used once, nothing counted twice
node scripts/test-map-fit.mjs             # dashboard results zoom into the part of the map no panel covers
node scripts/test-zip-rescore.mjs         # rescoring every ZIP after a scoring change: who is due, refused dates, the hand-off between runs
node scripts/test-places.mjs              # a typed place as ZIPs, counts by ZIP, areas with too many listings to load
node scripts/test-population.mjs          # one population count: new averages only with the new count, no specialty score moves on 720 ZIPs, no population data is never zero
node scripts/test-population-dry-run.mjs  # the population dry run on invented data: a ZIP in two states, no older count, failed reads, every stop condition
node scripts/test-zip-state.mjs           # one rule for which state a ZIP is in: misfiled ZIPs, state lines, no county row, failed reads
node scripts/test-listing-count.mjs       # a provider count that did not load is "not available", never zero
node scripts/test-paged-reads.mjs         # a ZIP split across two pages of results keeps all its health measures
node scripts/test-ranking-trial.mjs       # the trial "Best match" score (docs/ranking-trial.md): points, unknown against no, what never counts, the limit, the live order untouched; the "patients without insurance" wording
node scripts/test-late-claimed.mjs        # results that do not wait for the claimed list end the same as results that do; nothing moves under someone using the list; a list that never arrives
node scripts/test-index-migrations.mjs    # indexes built without locking a table, an old one dropped only after the new one is valid, and the speed query read as a visitor
node scripts/test-reuse.mjs               # figures kept between requests: never a failed read, read again when the data changes; long listing reads stay whole and in order
node scripts/test-claimed-place.mjs       # the same practice claimed and unclaimed: same group, place, pin and badges, in care, name and procedure searches
node scripts/test-search-page.mjs         # the search page as a visitor uses it: treatment sites after doctors in every specialty, assistants and technicians after the lead professionals, searches for a place headed with it, Medicare's rates, related care, chosen insurance, computer layout, Medicare records, searches opened from "Describe it"
node scripts/test-phase3.mjs              # the dashboard split's load order, demo profiles, the review queue's reasons and bulk approval, the product counters (listed names only, nothing about the caller) and the staff status page
```

The frontends are checked by driving them in a headless browser against
mocked data before each release, but those harnesses aren't in the repo
yet.

Passing tests haven't been a reliable signal of correctness on their own
here. A couple of real production bugs (a coercion bug that misread every
missing claims-activity year as year zero, and two scoring overrides that
were quietly outvoted by the arithmetic around them) shipped with every
test green, and only surfaced from reading the rendered output a user
would see. Worth keeping in mind before trusting a passing suite over
looking at real output.

## Known limitations

About one listing in five shows "Exact address not shown", because nothing
proves the address is a workplace. In a hand check of 100 of them, 29 were
clearly workplaces. A practice can fix its own in the portal
([docs/home-addresses.md](docs/home-addresses.md)).

`clinics.primary_taxonomy` still holds three vocabularies for the same
specialty depending on the import batch, and matching is done with the
same word-boundary rule in several places rather than against one
normalized stored value. A partial database cleanup has happened, but the
real fix belongs in the schema.

Individual-physician-to-clinic affiliation is inferred live in the browser
from shared coordinates rather than read from a stored link. The pipeline
stage meant to produce that link produced no rows in production, so the
map falls back to a same-coordinate guess.

The Medicare Advantage share is a county figure, not a ZIP one: CMS
publishes it by county. For a ZIP in several counties it is their shares
averaged by how much of the ZIP's homes sit in each, using HUD's
residential-address ratio rather than land area (ZIP 38017 is 91% Shelby
County / 9% Fayette County by address count, but a misleading 43%/57% by land
area). When the crosswalk has no rows for a ZIP, the state-wide share is
used, and the place is always named. The number of ZIP residents with Medicare is
separate: a Census five-year survey estimate that runs about 12% below CMS's
own totals.

The HRSA shortage score in the market model now uses the ZIP's own county
when its name can be matched to `hpsa_designations` (which strips the
"County"/"Parish"/"Borough" suffix, so both sides are normalized the same
way). The match hasn't been verified across every suffix variant in live
data yet. Where it fails, the model uses the state median and says so in
the data notes.

CDC PLACES as imported has no kidney-disease measure, so nephrology and
urology need is scored from diabetes, blood pressure and age instead.

The weekly NPPES refresh only covers weeks NPPES still offers. The
directory was loaded from the March 2026 file; the changes since then come
from the monthly file in a one-time catch-up, which a daily check starts as
soon as CMS's download site (down for maintenance since 2026-10-24) offers
it again. A
listing the Census could not match exactly (Google geocoding is built in
but switched off for now) is stored without
coordinates and stays off the map until its address changes.

The appointment and briefing flows are verified by hand and in the
browser harness, but don't yet have dedicated scripts in `scripts/`.

## Changelog

### 2026-12-28

- **Home addresses are no longer published (ready, not switched on).** A street appears only where there is evidence that it is a workplace. Other listings show the name, specialty, city, state and ZIP with "Exact address not shown", and no pin, distance or directions. If it looks like a home, the phone and fax go too. The database enforces this for every page, download, AI answer and lookup.
- **Every listing has "This is my home address".** No sign-in is needed. It hides the street, pin, phone and fax at once and sends the owner a review. Hospitals and other busy workplaces wait for the review instead. In the portal, a practice can confirm its workplace or hide the address.
- **Hidden listings still count.** They are placed by ZIP, so counts and scores stay the same. They do not jump ahead in a search because of it.
- **Two jobs for this:** one applies the rule each week, and one reads the live site as a visitor and fails if a hidden address shows. Other jobs no longer print streets in their public logs.

- **A place without a specialty now gets a question, not one specialty's score.** Typing "houston" asks "What kind of care?" with a list to choose from, and offers up to five of the strongest openings there as buttons. Where asks the same question, and a report cannot be written until a specialty is chosen. The map and its counts are unchanged, and saved links that name a specialty open as before.
- **An empty ZIP offers a wider search.** When a ZIP has no listing of the kind searched, a button runs the same search within 10 miles.
- **The score says when it counts more than the map shows.** After a search for pediatricians, one line beside the score reads "The map shows only pediatric physicians; the score counts everyone in pediatrics." It also appears when the map key or a filter hides some of them.
- **A big city gets its colors in seconds.** ZIP outlines now come in small files, one for each area, so Houston no longer waits for all of Texas. A whole state opens on its counts and colors first, and its listings follow.
- **A new line in the search box starts clean.** Typing "houston" after a search for pediatricians no longer keeps the old provider types.
- **Job names mean the people who do the job.** "Pediatricians" shows pediatric physicians, not dentists, school counselors or therapists. "Cardiologists", "psychiatrists", "radiologists" and about 40 other names work the same way. A button offers nurse practitioners where they have their own type, and another shows the whole specialty.
- **Places show their proper names.** "miles of collierville, tn" reads "Collierville, TN", and "ny" reads "New York State". Well-known parts of New York City are named with their ZIP, such as "Upper West Side (10025)" and "West Village (10014)".
- **Circles on the map no longer cover each other** when a specialty is chosen.
- **Answers name places people know.** An answer about part of a big city now uses a neighborhood only when most organizations in that ZIP use it in their own address ("Elmhurst, Queens (11373)", "Sylmar (91342)"). Everywhere else it gives the borough or city and the ZIP, such as "Brooklyn (11208)" or "Houston (77084)". Map-service names such as "Booklyn", "Apple store", "Skid Row" and "Batlimore" are gone.
- **The search box reads services typed without "in".** "Wound care germantown tn", "sleep study memphis" and "blood work 38017" find the care and the place. About 130 such lines are now tested. "Radiation therapy" is cancer care and "sports physical" is primary care, in patient search too. Wound care shows primary care and says why: the registry lists very little under wound care itself.
- **The dashboard has one search box for a whole request.** Type "cardiologists in Manhattan", "kids dentists near 38017" or "dermatologists within 5 miles of Upper East Side". It fills in Place, Specialty and Exact provider type below, so you can see how it was read and change it. Everyday words and common typos work ("shrink", "OB", "hart docter"). When part of a line is not understood, the rest is kept, the page says which part it was, and offers close matches. It uses no AI. The link reopens the same search.
- **The search box reads messier lines.** Short words ("ortho", "psych", "endo") mean the whole specialty, and an exact type is chosen only when it is clearly named. A real English word is never "corrected" ("Black" had become "back"). "Spanish speaking", "takes medicaid", "open now", "affordable", and words about a clinician's race or gender are named as not used, and the specialty is still found.
- **The search box tries the whole place first.** "Midtown Memphis" is searched as Midtown. When a longer name is not found, the page offers the bigger city as a button and never uses it by itself. A neighborhood name found in several cities takes the only large one and says so ("Upper West Side" had meant Buffalo), or asks when there are several.
- **The map key and the note agree on who is a person.** Both now go by what the federal registry says each listing is, so a cardiology group practice counts under Organizations as "Physician practices" and no longer under Individuals as "Physicians".
- **Patient search knows everyday needs** such as "std testing", "flu shot", "pap smear", "birth control", "wisdom teeth" and "pink eye".
- **Patient search knows more words too,** because both searches now share one list: "shrink", "OB", "orthodontist", "bone doctor", "nurses" and "PCP" among them.
- **Big-city maps are readable.** Circles that would touch become one until you zoom in, every circle shows its number, and the map opens closer to where the providers are. A phone's map is a little taller.
- **The map counts people, not addresses.** It reads "1,286 clinicians and 256 organizations in heart / cardiology, at 417 addresses". Second offices are under Details and are no longer added to the count.
- **Los Angeles includes Van Nuys, Venice, San Pedro, North Hollywood and Encino, and San Diego includes La Jolla.** Boston, Houston, Memphis and Nashville had smaller gaps of the same kind, now closed. Miami still leaves out Miami Beach and Coral Gables.
- **A big city's answer names the place it covers.** Cardiology in New York City now reads "Already crowded around Elmhurst, Queens (11373)", says the rest of the city can differ, and has a button that lists the city's best ZIPs from the saved monthly results, with their date. No score changed.
- **Big cities are complete on the dashboard.** "Manhattan, NY" showed 68 listings and now shows 104,581. "New York, NY" showed an arbitrary 53,349 and now shows 285,830. An area with too many listings to draw one by one shows a circle for each ZIP with its full count, and the map key uses the same counts. Zooming in to a few ZIPs, or choosing a specialty, loads every listing asked for.
- **Search by the names people use.** Boroughs, "NYC", counties ("Shelby County, TN", except in Connecticut) and neighborhoods ("Upper East Side", "Midtown, Memphis", "Hollywood, CA") now find their ZIPs. A neighborhood's ZIPs are listed on the map, because the map service gives only its center. "Houston TX" and "Houston, Texas" work without the exact form.
- **A slow, earlier search can no longer replace a later one.**
- **The site opens on a new homepage.** It asks what you need and where, offers nine kinds of care, and shows what a claimed listing can hold, in English and Spanish. Patient search moved to `/find`. What you type on the homepage is searched there and never shows in the address bar. Old links still work, and signed-in patients go straight to search.
- **An address the homepage's search can't match shows its choices.** The message said to pick from a list that was not open. In Spanish, that message and four like it are now in Spanish.
- **The help bubble beside the dashboard's score no longer makes the panel scroll sideways,** and an open one stays inside the panel.
- **The portal's five next steps line up:** five across where they fit, one under the other where they don't.
- **The two cards on the portal's Market page no longer touch.**
- **Every page now has the dashboard's look.** Patient search, the provider portal, sign-in, the provider page, and the status, review and "page not found" pages share the navy bar, blue actions, the Geist font and rounded buttons. Search is yellow. Map pins are blue for places and navy for clinicians.
- **The portal's menu is a navy side bar** on a computer. On a phone it stays a row under the top bar.
- **Pressing Search with an empty box asks what you need,** right beside the box, in English and Spanish. It used to open a "Sign in to continue" panel.
- **The note on a big city's map is one short line.** Details opens the rest. Someone who searched a city is told to search a ZIP, not a city again.
- **The map key says "At least"** when the map holds only part of the area, the same as the note.
- **"Admin: view as" no longer covers buttons on a phone.** It is a strip at the top of every page that shows it.
- **A signed-in patient's page fits a phone.** The header was wider than the screen and cut off the booking form. The name gives way to the logo there.
- **The map key can be opened on a phone while a note is showing.** The note used to cover it.
- **The three pictures on the provider page are new,** taken from today's screens with invented practices.
- **Patient search and the portal have a light gray map,** so the pins stand out. Town names and highway numbers are still there. On a phone the map credit moved to the top, clear of the List button.
- **In Spanish, the highlight on "Buscar atención" fits its words,** and the page is exactly one screen tall on a computer.
- **"Admin: view as" no longer covers a dashboard button on a computer.** The panel stops above it.
- **Portal pages start right under the menu on a phone.** Short pages such as Appointments had empty space first.
- **Cards that touched on Competition and My NPIs** have the usual gap.

### 2026-12-27

- **The market dashboard has a new look, with the map first.** On screens 1,000 pixels and wider the map fills the screen and the answer floats on its left. An arrow hides the answer, and the divider still resizes it. The bar is navy, with yellow for Search and Change.
- **An open key on the map.** It shows every provider at first, switches to only the chosen specialty, and has a checkbox and a count for each provider group in plain names. Numbered circles have a ring in the group colors.
- **ZIPs start with no color,** so the providers stand out. Where still starts on Result.
- **After a search, the search folds to one line** with a Change button. Exact provider types moved from Map options into the search. The place and ZIP are always shown in full.
- **The note on the map and the key give the same number.** The note used to count every listing read, students and listings with no location included, which the map never shows.
- **Houston no longer freezes the dashboard.** All 12,929 addresses used to go on the map one by one and come off again before they were grouped. Now they are grouped first, and the ZIP outlines are read in the background and drawn a few at a time, nearest first.
- **Numbered circles count each address once.** When the map redrew while a big city was still loading, thousands of addresses were counted twice. Five-digit counts are short in the circle ("20k"), with the full number in the tooltip.
- **A city search zooms to the city.** Listings plotted far away no longer stretch the map. They stay in the lists and the counts, and a note says how many there are.
- **Sign out stays on the right** for accounts with no portal. It used to sit under the Answer button.
- **Specialty names keep their initials** in sentences: "behavior therapy (ABA)", "women's health / OB-GYN".
- **The dashboard has a Sign out button.**
- **Ask gives short answers to simple questions.** "Why is primary care 'Few clinicians, less need' in 38017?" gets two or three sentences. The rest of the figures sit under it in a closed "Show the figures" section, made from the data already loaded and checked like the answer. Reports, comparisons and questions that ask for detail are as full as before.
- **The busiest ZIPs open in about a second.** A first look at Houston's 77030 took up to 14 seconds, because every clinician there was read to count them. ZIPs with 3,000 or more listings (367 of them) now use the count made each week, and the page gives its date. No score, label or opening changed. If the weekly count is missing or old, the site counts as before.
- **Migration 071 is applied.** As a visitor, heart care in Phoenix now reads 381 pages, down from about 12,900.
- Five older tests that GitHub never ran now run there: dashboard places, dashboard shared parts, language search, map fit and the population dry run.
- **Searches of organizations can be fast for visitors too, once migration 071 is applied.** Yesterday's index helped clinicians and second addresses, but the database still picked the old one for organizations when the website asked, though not when the owner did. On a local copy of the live size, heart care in Los Angeles went from 20,308 pages read to 637. Results and their order stay the same.
- **Every index test now runs as a visitor,** not as the owner, who gets different plans.
- The two tests added yesterday now run on GitHub too; they had been left off its list.

### 2026-12-26

- **Searches and the market dashboard load faster.** Patient results show as soon as the listings are in, instead of waiting for the list of claimed practices. Those details are added after; if you are already using the list, a button offers them and nothing moves. The answer for a ZIP no longer waits on readings that can run together, and figures for a whole state or the country are reused for up to ten minutes unless the data changes. On a search the map says it is loading, and Supply and care no longer waits for the map.
- **Ask answers first.** Two or three sentences, with a table or billing codes only when the question needs them. The score for the place on screen now travels with the question, which saves a round trip for most questions. Every figure is still checked against the data.
- **On phones, the counts at the top of Area facts stand two across.**
- No score, label, order or search result changed: `scripts/live/speed-compare.mjs` compares the old and new code on the live data.
- **An index for faster searches is written, not applied** (migration 070). The site works without it, but the first search in a busy area nobody has looked at lately can still take 5 to 8 seconds until it is applied.
- **You can now resize the dashboard's map.** Drag the divider between the map and the words, or use the arrow keys. Double-click it to go back to the usual size. The size is remembered in your browser, with one for Where and one for Answer and Area facts. Tablets and phones, where the map sits above or apart, have no divider.
- **Opening a reason no longer stretches the other two.** The explanation opens under all three, one at a time. What the score counts moved into the "i" beside it.
- **Area facts is much shorter.** People and insurance now shows six counts, age and income, about a third of the old length. Coverage, education, race and the insurance charts are folded below, all still there. Supply and care starts with supply. Nothing shows "--" while it waits.
- **Ask and reports starts with the question box,** then examples. The report form fits a laptop screen, with specialty, codes and comparison ZIPs under "More choices". Saved reports appear once there are some.
- **Map options is shorter.** The circle tool moved under "More options".
- No score, label or figure changed.
- **The weekly jobs routine asks first.** It lists the missed jobs and what each would change in the live database, and starts none until the owner says yes. It also starts five jobs in the mode that saves their work; by hand they default to a trial run.

### 2026-12-24

- **Nothing changes on the site: these are working tools for the people who run it.**
- **Three pages now say how ProviderPulse decides:** `docs/PRODUCT.md` (who it serves and what wins when goals collide), `docs/DESIGN.md` (look, words and behavior) and `docs/SECURITY.md` (what is protected, from whom, and where not to be over-cautious). They are first drafts, taken from rules already in force, for the owner to correct.
- **Three repeatable routines for Claude.** `verify` opens nine pages on a desktop and a phone in about 20 seconds and reports script errors, missing files, blank pages and sideways scrolling, with screenshots. `ship` takes a change live in a fixed order, with a code review, and asks before it merges. `weekly-jobs` lists the scheduled data jobs that missed their slot, without starting any.

### 2026-12-23

- **One population figure everywhere.** On since December 24 (UTC), when its state averages were written. Scores, Area facts, Ask AI and reports all use every resident the Census counts: 56,826 for 38017 instead of 56,456 in some places. Insured and uninsured rates keep their own base, the people the insurance question covers. Specialty scores and labels did not change.
- **A ZIP the Census counts nobody in says there is no population data.** 19 West Virginia ZIPs lose a score that rested on a wrong count. Their pages never show a zero.
- **A city search can open on another ZIP,** because it takes the one with the most residents. If some counts did not load, the page says a larger ZIP may have been missed.
- **A code that is not a US state says so.** "ZA" used to load a few stray listings and answer for whichever ZIP they named.
- **The population dry run passed.** The second run compared 1,324,303 specialty scores and none changed, all 52 state totals were within 3% of the Census, and every ZIP counted in one state.
- **The map note no longer counts pins that are not listings.** Heart in 38017 read "1 listing at 2 addresses", because a claimed practice's extra office was counted. Extra offices and the care navigator's picks stay on the map, but outside the note and the numbered circles, and "What the symbols mean" says so when there are any. Hovering a numbered circle now says addresses, which is what it counts.
- **The dashboard map shows the answer.** ZIPs are colored by result for the chosen specialty: opening, possible opening not tested, few clinicians with less need, not an opening, and not enough data. The searched ZIP has a dark outline. A line under the map says what the colors mean and when the results were run. On wide screens the map also stands beside Answer and Area facts, where it follows the section being read.
- **Nearby ZIPs are short rows, openings first.** Each has a distance, a result and one reason, with the figures under Details. A ZIP marked as an opening in the monthly run is scored again before the page calls it one. If none is an opening, the page says so. Two ZIPs can be compared side by side.
- **One "Map options" button replaces the map key and the options panel.** It is closed to start and never covers the map. Every earlier tool is still there. County lines now start off, and a circle is drawn around the searched ZIP unless another center is chosen.
- **Clicking a ZIP on the map opens a small card** with its result and a "See this ZIP's answer" button. Before, a click moved the whole page to that ZIP. The first click or tap opens it, and nothing on the map moves under the pointer.
- **The map note gives listings and addresses.** It reads, for example, "64 dental listings at 28 addresses, in ZIP 38017", because the numbered circles on the map count addresses. The note follows when you hide a kind of listing or draw a circle, and "What the symbols mean" says the same. Two spellings of one address at the same place count once.
- **The answer appears about 0.3 to 0.5 seconds sooner,** because it no longer waits for the map's listings. If they fail to load, the answer still shows, with a note.
- **The stored rankings can be refreshed after a scoring change.** The ZIP scores job skips anything scored in the last 20 days, so a run now would have kept the rankings from December 14 and 15. It takes an optional date, `rescore_before`: every ZIP last scored before it is scored again, over as many runs as that needs. The job also says how many ZIPs are due and about how long they will take. Nothing changes when no date is given.
- **Every ZIP is now scored in the right state.** Our older Census table files 122 populated ZIPs under the wrong state (Virginia Beach's 23454 under Vermont) and 273 under two, and the newer one has no state for 8,152. Ability to pay and age mix are ranked within a state, so those scores were compared with the wrong places or left out the ZIP's own figures. One rule, starting from the county that holds most of a ZIP's homes, now decides the state everywhere. 144 ZIPs change state and 43 that could not be scored now can be. One ZIP, 20317 in Washington, has no state any source settles and is no longer guessed at.
- **Many specialty scores move because of it.** 7,683 mostly small ZIPs had been scored without their own age and income figures and now have them, so their scores can move a lot. Most other ZIPs shift by a point or two, because each state's comparison list is now complete. No weight, formula, label or opening rule changed. The stored rankings under "Where" keep the old scores until they are refreshed.
- **A provider count that does not load no longer reads as zero.** 10016 in Manhattan showed 1,394 organizations and 0 clinicians because the clinician lookup timed out. The dashboard, registration page, Ask AI and reports now say the count could not load, and supply is left out of the score then. The lookup is also fast enough to finish: 10016 has 10,773 clinicians. Counts no longer stop at 6,000, which had cut short 34 busy ZIPs.
- **Health measures are no longer lost in dense areas.** Where an area covers more than 30 ZIPs, some measures of one or two ZIPs were skipped between pages of results. All are read now, and if they do not load the score says so.
- **The market dashboard uses a wide screen.** From about 1,200 pixels the bars and content share one centered column, and Area facts lists its sections down the left. The band behind "See nearby ZIPs" and "Ask why" is gone, the line beside the score is reworded, and "Data as of" is now "Data dates".
- **The market dashboard opens on an answer.** After a search it says in plain words whether the area looks like an opening for the specialty, gives three reasons, and says how complete the data is and how the score did against hospital data. The score is smaller, with a line explaining why a higher number can be a weaker result. Everything else on that screen stays closed until opened. No score or opening rule changed: 20 ZIPs and 40 specialties match before and after.
- **Four places replace the six tabs.** Answer, Where (the map, nearby ZIPs and compare), Area facts (people, health, procedures, supply and care), and Ask and reports. On a phone they sit at the bottom. One line at the top names the specialty and place, with Change beside it. Old links still open the right area, specialty and place.
- **New names for results.** "Prime expansion" is now "Strong opening", or "Possible opening, not tested" where no hospital data exists to check it. "Unserved" is "None listed nearby", "Balanced" is "Not a clear opening", and both crowded types are "Already crowded". A specialty whose scores did not hold up is never called an opening. The dashboard, portal, provider page, Ask AI and reports all use them.
- **The whole-area score is gone** from the dashboard, Ask AI and reports. Three separate shortage scores became one, under Supply and care.
- **The empty green circle on the map is in the key.** It marks a claimed practice at an address it gave us that the federal registry has not confirmed.
- **An area with no population row no longer leaves the last area's score on screen**, and a failed load now says so with Try again.
- **Changing the language keeps the search.** Pressing Español or English on the patient page brings back the same specialty or name, place, distance, insurance, filters and sort, and reopens the listing that was open. It is held in that browser tab, used once and cleared, and never goes in the address bar. After a guided search only the specialty, place and distance return; words typed about symptoms are never kept. A search or profile view brought back this way is not counted twice.
- **The dashboard map keeps its results in view.** The note above the map no longer covers the Insights tab on tablets and narrow windows. Zooming to results now uses only the part of the map that Filters, the map key and the side panel leave clear. The lower half of the map, which could stay blank after a search, now fills.
- **A population dry run is ready to start by hand.** "Population dry run" compares today's population count with all residents for every ZIP and marks each of the plan's stop conditions passed, failed or not checked. It only reads. It has not been run, and no score has changed.
- **The market dashboard now fits a phone.** It lacked the setting that tells a phone to use its own width. Search, Filters, the map key and all six tabs now work at phone size; before, the phone layout would have hidden the search box. On tablets and narrow windows search takes its own row, and the Ask bar gives way to the Ask AI tab. On a computer, that bar no longer covers the side panel.
- **One specialty across the dashboard.** Changing it in Filters, the verdict, the ranked list, Reports or Ask AI changes it everywhere, with the map and the link. A specialty the site lists but does not score now says so.
- **Procedures appear right after a search.** The data had loaded, but redrawing the map put the "click a ZIP" message back over it. Clearing a clicked ZIP now brings the searched area's figures back.
- **Need reasons name the right comparison.** Health measures are ranked against ZIPs across the US, and age shares against ZIPs in the same state. The dashboard, the portal, Ask AI and reports now say which. No score changed: 20 ZIPs and all 40 specialties match before and after.
- **Each count says what area it covers.** Heart in 38017 has 1 listing on the map, in that ZIP, and 104 behind its score, in that ZIP and its 10 nearest. The map note now counts listings, not kinds of provider.
- **Pediatrics leads with Medicaid**, with the reason, and Medicare follows as a short note. This applies to the Insights card, Procedures, Ask AI and reports.
- **The dashboard plan records the decisions** (Mockup A, no whole-area score, new labels, population first) and the changes to Mockup A. The new layout has not started.
- **A plan for a simpler market dashboard, with two clickable mockups** (`docs/dashboard-rework.md`, `docs/mockups/`). It lists everything on today's page with a decision for each, moves it into four places (Answer, Where, Area facts, Ask and reports), plans the population switch, and orders the work in 11 small pull requests. The live dashboard has not changed.
- **Found while planning, not fixed yet:** stored "Where should I open?" rankings can lag behind newer drive times.
- **Migrations 068 and 069 are applied**, so a new public name now waits for review and "My specialists" can appear. Both ran twice on a scratch database and passed, including a direct rename attempt and running 043 again.
- **A new public name waits for review.** When a practice changes the name patients see, the current name stays live and the new one waits on the admin review page, for the account's own NPI and for added NPIs. The practice sees "Waiting for review" with both names, can withdraw the new one, and is told if it is not approved. Everything else still saves at once. This starts when migration 068 is applied, which also stops an owner changing the name straight in the database. Apply it after this version of the site is live.
- **"Find a referral" in the provider portal.** Pick a specialty, ZIP, distance and, if wanted, a plan. Results come from the patient search's own data and order. With a plan chosen, listings that confirmed it lead and the rest say "Insurance not confirmed, call to check". Searches are not saved, and there is nowhere to type about a patient.
- **"My specialists", a private list.** A practice can save and remove specialists; only that account sees the list, and saving never changes the order. It appears once migration 069 is applied. Read-only accounts can search but not save.
- **Migration 067 is applied and the December 4, 2026 Medicare file is loaded**, so confirmed dates and Medicare's rates can show.
- **The admin review page fits a phone.** Its filters ran off the side.
- **Practices can say "These details are still right", and patients see the date.** My listing in the provider portal opens with what patients see (name, address, phone, hours, insurance, new patients), an Edit link beside each and one button. The listing then reads "Confirmed by the practice on December 23, 2026", in English and Spanish. Each NPI and location is confirmed separately, only by its approved owner, and the server sets the date. Never confirmed shows nothing. After 90 days the date stays and the portal reminds the practice; no email is sent. Saving an edit confirms nothing, and search order never changes. All of it stays hidden until migration 067 is applied.
- **A practice can change the name patients see** in My listing (also once 067 is applied).
- **A claimed listing shows the phone number the practice gave.** The registry's number used to win, so a number changed in the portal never reached patients. No listing live on this date changes.
- **Assistants, technicians and similar roles now come after the lead professionals** in dental, eye care, hearing, podiatry, nutrition, physical and occupational therapy, speech, behavior therapy and mental health searches, and under the Dental, Therapy & rehab and Mental health & addiction tiles. Searching for one by name ("optician", "dental hygienist") lists that group first and names it in the heading. Therapists, counselors and audiologists stay level.
- **Migration 066 (Medicare's rates) is applied**, and its scratch database test passed outside this repository. The newer Medicare file is not loaded yet, so listings show nothing about rates.
- **A clinician's listing can say whether they accept Medicare's rates:** "Accepts Medicare's approved amount" or "May charge more than Medicare's approved amount", in English and Spanish, beside the date of the Medicare file. Nothing shows when the file does not say, and it never affects search order. It appears once migration 066 is applied and the "Clinician status load" job has run; until then the page is as before.
- **The "Clinician status load" dry run now says what it would do to market scores:** how many of 2,000 random ZIPs' scores would change and by how much, after the weekly counts and after the quarterly national rates. It also says what share rests on stored drive-time figures, which the load does not change. An `apply` stops before changing anything if migration 066 is missing.
- **Lung searches list respiratory therapists after lung doctors, their practices, nurse practitioners, physician assistants and sleep labs.** In 97301 two therapists had come before the first doctor.
- **A search for a kind of place by name is headed with that place.** "Iron infusion" now reads "Infusion centers · 7 within 10 mi", where it said "Cancer care / oncology". The same goes for all 11 kinds of place, while searching and when nothing is found.

### 2026-12-22

- **In every doctor specialty, places that only treat, test or sell now come after the doctors, their practices, and nurse practitioners and physician assistants.** This covers sleep labs, infusion, endoscopy, lithotripsy, cardiac rehab and mammography centers, residential treatment, medical day care for children, and eyewear and hearing aid stores; it replaces the kidney-only rule, with the same kidney results. Typing one by name ("sleep lab", "drug rehab", "hearing aids") lists those places first. When no doctor is nearby, they still show. Clinics and hospitals stay level with doctors. Urgent care, pharmacy, imaging, home health, nursing homes, equipment and hospice did not change.
- **The listing page reads fully in Spanish**, including the Medicare lines, notes about a kind of place, procedure names, and the call-back and appointment forms. Names, addresses and official specialty names stay in English.
- **The AI navigator no longer favors claimed practices.** It used to add claimed practices from the patient's ZIP and list them first, and those went to the top of the search it opened. Its three suggestions are now the same, in the same order, whether or not a practice has claimed its listing. It still says when a suggested practice told us it takes the patient's plan. A search opened from "Describe it" also starts clean: after a care type or procedure search it could show the old results under the new name.
- **"From Medicare records" now opens with our monthly copy and its release date.** Patients no longer wait for CMS's live service, which refuses requests from our servers ("403 Access Denied"); that was the real reason behind "didn't answer in time". Medical school, practice and Medicare assignment came only from that service, so they no longer show. Organizations no longer show this section, because Medicare's file lists individual clinicians only. The dashboard's lookup now records why CMS did not answer.
- **Results start higher on computers.** "Help me search" sits beside the tabs and the sort menu beside the number of results. Phones are unchanged.
- **A chosen insurance plan that no practice in the results has told us about** now shows one line saying so, and to call to confirm.
- **Kidney searches list kidney doctors and their practices first, then dialysis centers, then dialysis nurses and technicians.** Typing "dialysis" lists the centers first. Other specialties keep their order.
- **Related care buttons appear only for a condition the patient typed, and after the third result.** Choosing a specialty or care group by name no longer shows them (six names did). For kidney care they are now dialysis centers, labs and imaging, and a dietitian.
- **Claiming a listing no longer changes where a practice ranks.** When a practice's own address was the nearer one, the site lost its specialty code and ranked it with the nurse practitioners, without its "Low cost" badge if it had one. It now keeps the code from the federal registry, and the registry's spot on the map when both are the same address. Practices missing from our copy of the registry use the code given when they signed up. If there is no code at all, the practice's own address is left out of specialty searches; one is never guessed from the specialty's name. The public claimed-listing data now includes that code, which is already public in the registry.
- **A new "Best match" order was tried on paper; the live order has not changed.** The write-up is in `docs/ranking-trial.md`. On real listings near four ZIPs the trial score changed no top 10 within 10 miles, because only one practice has claimed so far. The write-up covers how much claiming would help, a suggested half mile limit, and two other ways to sort the procedure search. It also reports a flaw in today's order: a claimed practice whose own address entry is used loses its specialty code and drops a group. That is not fixed yet.
- **"Takes Uninsured / self-pay" now reads "Sees patients without insurance"** on result cards, the filter, the note under it, the listing page and the portal preview, in English and Spanish. A practice that gave us its plans without that one reads "Doesn't say if it sees patients without insurance, call to confirm". The filter and the stored choice work as before.
- **Patients who find the search form hard can press "Help me search".** It asks one question per screen, in English or Spanish: the kind of care, where, insurance and how far. Then it fills in the same search form and presses Search, so the results and their order are the form's own. The answers show above the results, each with an Edit link. The first screen says to call 911 in an emergency, and picking emergency care, rides or mental health shows 911 or 988 before going on. "Not sure" opens the "Describe it" helper for someone signed in, and offers primary care to everyone else. The answers are never stored, counted or put in the address bar; the counters record only that a guided search started and finished.
- On a 320px-wide phone the patient app's header and care tiles no longer run off the side. The note about which practices told us their insurance plans now appears in Spanish; it had stayed in English.
- Practices can see booking link clicks and count patients who booked. The "Leads from ProviderPulse" card, its CSV and the admin's view now show "Booking link clicks", taps on a listing's Book online link, which are never called bookings. A new "+1 booked" button lets a practice count a patient who says they found it on ProviderPulse, with an undo for that day; only the listing, the day and a count (0 to 50) are stored, and there is nowhere to type a patient's details. The admin sees the counts and cannot change them, and the viewers' demo shows invented numbers. All of this starts once migration `065_booking_counts.sql` is applied, which has not been done yet; until then the other lead counts carry on and the button stays hidden. In Spanish, the "Takes [plan]" badge on result cards is now translated.
- **Four small listing fixes.** A listing's page no longer says "Insurance not confirmed" above the practice's own list of plans when the patient hasn't chosen a plan. Office hours read as 12-hour times ("8:00 AM to 5:00 PM") on search cards, in the portal preview and in the market map's popups, in English and Spanish. On phones, the button bar on an enhanced listing's page fits one row: the call button says "Call", screen readers still hear the number, and the number stays printed further down the page. "More locations" now counts separate addresses, so a practice with two offices says "1 more location"; different suites in one building are one location. Search order, distances and pins did not change.
- **On a computer, a claimed listing's buttons now sit under its details instead of beside them.** In Spanish the call button covered the last digit of the phone number, and in English it squeezed the address into a narrow column. "1 more location" on standard cards is now translated into Spanish.
- **A trial of enhanced listings: a claimed practice you choose gets a larger card and a fuller page in the patient app.** The new `ENHANCED_LISTINGS` setting in Netlify holds the NPIs, separated by commas. Empty or missing means nobody, and only claimed, verified, cleared listings qualify. The card, labelled "Enhanced listing", adds the practice's description, today's hours, the plans it takes and booking, call and directions buttons, and leaves out anything not filled in. Search order, filters, map pins and the AI navigator's picks are the same with the setting on or off, which a test checks. English and Spanish.
- **The portal has a "Listing preview" page** showing a practice its own standard and enhanced listing side by side, with what is still missing. The demo practice now has invented hours, phone, locations and a booking link. My listing gains an optional booking link, which must start with https, and its small preview card now shows the buttons patients really see. Booking link clicks are counted for the whole site only, not yet per practice.
- **Written reports state incomes, supply rates and distances correctly, and a report found to be wrong is corrected.** Income cutoffs now reach the assistant as figures with a plain label, so "52.9% of households earn $100,000 or more" passes the figure check, which is unchanged. Supply rates say they are adjusted, not the clinician count divided by adults, and percentile ranks are named as such. Ask AI's provider lists now measure distance from where a ZIP's residents live, as the market score does, so counts within a radius change a little and Puerto Rico ZIPs can be searched. When the assistant finds an error in a report it wrote in the same chat, it changes the report itself, a copy saved in the browser included; copies already sent or downloaded are not updated. No score, label or opening changed.
- **The verdict card, Ask AI and written reports now follow the same openings rule.** With no specialty chosen, the dashboard's "Opportunity verdict" card opened on the highest score, which was oncology in a crowded market for 38017. It now opens on the strongest real opening, says when that score is not yet tested, and shows "No strong openings" with a specialty picker when nothing qualifies; the procedures card follows it. A specialty you choose, or the practice's own, still shows its real score and label. Ask AI and reports are now sent the openings as a separate list worked out on the server, with instructions to call nothing else an opening, to say when the list is empty and to say when a score is untested. No score or label changed.
- **The dashboard's "Biggest opening" line now names real openings only.** It ranked by score alone, so 38017 could show oncology in a crowded market. It now follows the same rule as `/providers`: high need, thin supply, and not one of the seven specialties the back-test went against. A specialty that was never tested says so, and when nothing qualifies the line reads "No strong openings". Scores and the full specialty table are unchanged.
- **Physicians no longer see patient search counts.** The `/providers` ZIP check said "9 patient searches for Primary care / family doctor here in the last 90 days", and the portal had a "Patient searches" tile, a "What patients search for near you" card and a line on the Market page. Only signed-in patient accounts are counted and patient sign-up has been closed since 2026-09-30, so those are most likely test searches. The counts are now withheld by the server for everyone except the admin, whose portal still shows them, marked "Admin only". Nothing stored was deleted. They return only when patient sign-up is open and the new `SEARCH_COUNTS_SINCE` setting holds a start date; searches before that date are never shown to practices.
- **"Strongest openings" on `/providers` now lists real openings only.** For 38017 it began with oncology, labelled "Crowded premium market". It now lists only specialties labelled "Prime expansion" or "Safety-net opportunity", the two labels that need both high need and thin supply, and leaves out the seven specialties where the back-test found the federal shortage measure did better: allergy, oncology, rheumatology, ENT, urgent care, imaging and hospice. A specialty the back-test never covered, such as pediatrics, says its score is not yet tested. When nothing qualifies, the page says so. No score changed.
- **A page to send physicians to, at `/providers`.** The patient app now links to it as "For providers" in the header and footer, in English and Spanish. The page itself is in English and is rewritten around three benefits (be found by patients, see your leads, know your local market), each with a picture of the real screen filled with invented data, then how to claim a listing in three steps. It says claiming is free. The old address still works.
- "Claim your listing" now opens the provider sign-up form. It used to open the patient form unless the visitor switched tabs.
- Removed from that page: two counts that live data did not support (20,272 "shortage areas" also counted facilities and population groups, from a June load; 2,353 of the 27,927 "ZIP codes with census data" have no population figure), and a shortage score shown as the visitor's area that was really a state median. Its ZIP check now says "not claimed yet" instead of "no hours or insurance on file", and "individual clinicians" instead of "individual physicians", and gives the Medicare Advantage share as the ZIP's county figure. "More than 9 million listings" was checked: the live count was 9,621,579.
- The providers page's ZIP check now says how far its scoring area really reaches. It printed the outer limit, "within 25 miles", when most areas stop at about 10.
- On phones, the patient app's page now takes its full height, so the footer sits below the results.
- Corrected the Medicare count in Insights. It was labelled "in this ZIP" but was close to a whole county's total: ZIP 38017 showed 153,684 beneficiaries among 56,456 residents, and the figure was above the population in 28,463 of 31,794 ZIPs. It is now the Census estimate of the ZIP's own residents with Medicare (9,331 in 38017), and a figure above the population is never shown. The Medicare Advantage share is now labelled with the county or state it describes, in Insights, the market verdict, provider registration and Ask AI, and a ZIP that crosses county lines now weighs each county by where the ZIP's homes are (38017 goes from 48.2% to 47.4%; 1,414 ZIPs move by more than a point). Opportunity scores do not change.
- Physicians can now see the leads ProviderPulse sent them. A "Leads from ProviderPulse" card on the portal Overview shows profile views, call clicks and directions clicks for the practice's own claimed listings: the last 7 and 30 days, the change from the period before, and a CSV download. The admin sees every live claimed listing. The site's anonymous counters now also count these three per listing and day, storing only the NPI, event, day and count, and still nothing for browsers that send Do Not Track or Global Privacy Control. Migration `064_listing_events.sql`, which holds the counts, was applied on 2026-12-22; earlier days cannot be filled in.
- Patients can no longer leave a name and phone number for a practice to call them, until an attorney approves collecting them. The new `CALLBACK_REQUESTS_ENABLED` setting is off unless it is exactly `true`. While it is off, the server refuses new requests before reading or storing anything, and claimed listings show the practice's phone number where "Ask them to call you" was, in English and Spanish. Practices can still view and close the requests they already have, the portal says why no new ones arrive, and no existing request was deleted. Automatic 90-day deletion must be in place before the setting is ever turned on.

### 2026-12-21

- **Shorter working instructions for Claude.** `CLAUDE.md` went from 2,553 lines
  to 107: the rules that apply to every session, plus an index. The detail moved
  unchanged into 14 topic files in `.claude/rules/` that load when matching code
  is opened, and notes on finished one-off jobs moved to `docs/retired-jobs.md`.
  A new test, `test-claude-docs.mjs`, keeps the file short and the topic files
  loadable. Nothing in the product changed.
- Drive-time access now uses a longer cut-off in rural counties for the six specialties where studies of real patient travel back it: primary care (30 minutes in cities, 60 in rural counties), mental health (45 and 90), and orthopedics, cardiology, rheumatology and neurology (60 and 90). Rural means the ZIP's main county is Micro, Rural or CEAC in CMS's network adequacy file. Every other specialty, oncology included, keeps its single cut-off. Insights says when a figure uses the longer rural cut-off and that it is based on observed travel, not outcome-tested. States switch over one at a time through a new `tiered_apply` mode of the drive-time job; until a state is rerun, its figures use one cut-off. The reports behind the CMS figures are not touched.
- The urban and rural cut-off dry run was repeated in Montana (every ZIP rural) and New Jersey (none rural). In both, the change behaved as designed, and county preventable hospital stays again could not tell the cut-offs apart.

### 2026-12-17

- Slow buttons now show their own progress. While the market assistant answers, the Ask button turns into a bar ("Working", or "Writing report" for a report from the Reports tab) that rises with each finished step. In the portal, the listing accuracy check runs inside its button the same way, and the bar fills to the end before the results appear. The bar never claims to be done early: it slows near 90% until the answer lands, and a failure empties it at once.
- New dry-run mode for the drive-time access job (`tiers`): it scores every specialty with an urban and a rural travel cut-off (rural patients travel 1.5 to 2.5 times as far, per Medicare claims studies) beside today's single cut-off, and back-tests primary care alone against county preventable hospital stays across a grid of cut-offs, chosen on half the counties and checked on the other. Its report goes to `supabase/reference/access-tiers/`; nothing live changes and the reports behind the CMS figures are not touched. First run: Tennessee.
- New report on which live market-score weights rest on county preventable hospital stays, an outcome that mainly measures primary care: 20 of 40 specialties, primary care included, have their access weight switched off by it today, and 26 would change under a primary-care-only rule. It is a proposal only (`supabase/reference/access-tiers/backtest-scope.md`); nothing live changed.
- "Data as of" now shows only for the admin account. Patients, providers, staff and viewers no longer see the link or its footer; the data jobs still record their dates, and the staff status page still uses them.
- The demo banner's Reset button (admin and viewer accounts in the portal) now lines up with "Show this demo" and has the same outline, in grey.
- In the patient app, the highlight on the Find care / Find a doctor or clinic by name tabs now slides to the tab you pick: its front edge moves first and the back edge catches up.
- The weekly NPPES refresh and the other data imports no longer fail on one slow database moment. A batch that times out is tried again, then sent in smaller pieces; only a database that keeps refusing stops the run. This week's refresh had died on its first write to the organizations table and was rerun.
- The admin and viewer "View as" menu now grows out of its button and shrinks back into it, instead of popping in. With reduced motion turned on it opens instantly.

### 2026-12-16

- Deleting things now takes a press and hold instead of a pop-up. Removing an NPI or a practice location in the portal, deleting a document or cancelling an appointment request in the patient app, and blocking or rejecting in the review queue all fill a bar across the button while it is held. Letting go early drains it back and the button says "Keep holding". Holding Space or Enter works from the keyboard. A screen reader or switch device that cannot hold still gets the old confirmation dialog. Publishing from the review queue still asks with a dialog.
- Patient search results no longer snap in over the loading placeholders. On the first paint of a new search, the placeholder's shimmer sweeps across the first six cards and leaves the results behind it. Repaints for drive times or filters do not replay it, and with reduced motion turned on the cards simply appear.

### 2026-12-15

- The "From Medicare records" box on a clinician's page now waits longer for CMS (up to about 24 seconds on the server, 28 in the browser, from 20 and 22), so fewer lookups end with "Medicare's records service didn't answer in time". When CMS still doesn't answer, the box now shows what CMS's monthly Doctors and Clinicians file says instead (Medicare specialty, enrolment, telehealth and the file's date), labelled as such, with a button to try the live lookup again.
- The market dashboard page is now mostly markup: its 4,600-line inline script moved, unchanged, into eight files under `v2/assets/` (`dashboard-core.js` to `dashboard-ai.js`), loaded in the same order. Nothing a user sees changed; checked side by side in a headless browser. Future dashboard changes touch one smaller file instead of the whole page.
- The Spanish switch is no longer marked beta: the header button now reads "Español", and in Spanish a short note says names, addresses and registry specialties stay in English as the government publishes them. A native speaker's review is still welcome.
- Listings with no map pin can now be placed where OpenStreetMap and the operator's ArcGIS run agree within 50 metres, but only at healthcare places (hospitals, clinics, doctors, dentists, pharmacies) or plain office, commercial and retail buildings. A new manual job (`nominatim-apply.yml`) dry-runs first, writes only to listings still without a pin and near their own ZIP, and keeps a record of what it placed. It ran the same day and pinned 979 listings (61 organizations, 918 clinicians). The daily Nominatim check, finished since November, no longer runs on a schedule.
- Phase 3 of the UX plan, for the people who run ProviderPulse. The OIG review queue now lists the longest wait first, shows how many days each listing has waited, can be filtered by kind and by reason, and can approve up to 50 listings at once. Any listing with an OIG name match is still decided one at a time, and the server refuses it in a bulk request whatever the page sends. The reasons use the same wording the provider sees on their portal banner.
- New staff status page at `/status` (the admin and `STAFF_EMAILS` accounts, not viewers). It shows when each data source last changed against how often it should, so a scheduled job that stopped shows as late. It also shows the ZIP market scores' last run and the new product counters.
- Anonymous product counters: page views, steps (a search run, a detail sheet opened, a callback sent, the market summary opened) and errors are counted per page per day. No user, session, address, ZIP or search text is stored, only names from a fixed list, and browsers that send Do Not Track or Global Privacy Control send nothing. The counts appear on the status page; migration 063, which holds them, was applied the same day with the public key shut out.
- The admin and viewer demo listing in the portal can now be pointed at any ZIP and specialty for a sales demo. The choice stays in that browser and is never saved as a listing.
- Drive times now cover the whole country. The ZIP-to-ZIP drive minutes behind the patient app's "12 min" estimates were filled for all 50 states, DC and Puerto Rico in one round of routing jobs, so every nearby result shows a drive time where the road network connects the two ZIPs. Market scores and the CMS comment's figures were not touched.
- Accessibility and phone pass on the provider portal and dashboard: screen readers now hear names for the address fields on My listing, the dashboard declares its language, the listings and Medicare tables can be scrolled with the keyboard, every portal form field is 16px on phones (so iPhones no longer zoom in), and the opening-hours rows fit a phone screen instead of pushing the page sideways. An automated WCAG check of every portal page and the dashboard now reports no violations.
- The patient app has a Spanish version, marked beta. An "Español (beta)" button in the header switches the interface (search, care types, all 44 specialties, results, filters, the detail sheet and the call-back form) and remembers the choice on that device. Provider names, addresses and registry specialty names stay as registered. It waits on a native speaker's review before it is announced.
- The drive-time access job sizes its swap file to the runner's free disk; a runner image change had sent a fixed 16 GB file to the system disk, which failed the job before it started.
- The drive-time job now clears unused preinstalled tools from its runner first (about 25 GB), since large states ran out of disk building the routing graph once the runner lost its spare disk.
- Patient results now show an estimated drive time next to the distance ("3.2 mi · 12 min"), and the detail sheet says "about 12 min drive (ZIP to ZIP estimate)". The times come from the same OpenStreetMap road routing the drive-time access scores use, stored for every pair of ZIPs within 60 minutes of each other (migration 062). Farther pairs, the patient's own ZIP and any pair not yet computed show miles only. The table fills state by state through a new `pairs` mode of the access job, which stores only the drive minutes and leaves the access scores and their committed reports unchanged.
- Patients get a Directions button on every listing's detail sheet. It opens the phone's own maps app (Apple Maps on iPhone and iPad, Google Maps elsewhere) with the practice's address; the patient's own location is never sent.
- The insurance filter is more honest. With a plan picked, a line under the filters says the "Takes" badge covers only practices that told us their plans, how many did here, and that others may still take it, so call to confirm. A claimed listing that did not list the plan now says "not listed, call to confirm".
- The monthly ZIP scoring job no longer stalls when a single market-score call never answers: each ZIP now has a 60-second limit and counts as failed (retried next run) instead. The first full run scored about 20,000 of 21,552 ZIPs before that stall stopped it; the rest were scored by a rerun. About 1,000 ZIPs cannot be scored at all, because the older Census table has no population for them (for example 40517 in Lexington); the dashboard says so for those ZIPs, as it already did.
- Those ZIPs can now be scored. When the older Census table has no population for a ZIP, the market score uses the newer Census survey's population, insured share and age mix instead (ranked against the same state's ZIPs in that survey), and says which it used. Where a ZIP has two rows, the one with a population is used (07869 had an empty North Carolina row beside its New Jersey one). Most of these ZIPs are in Kentucky, which also lacks most CDC health measures, so the age mix is what gives them a need reading. A ZIP with no population in either table is still not scored. The monthly ranking now covers 21,545 of the 21,552 ZIPs with at least 1,000 adults.

### 2026-12-14

- Guests can now ask a claimed practice to call them back. Patient sign-up stays closed until the health-data agreements are signed, so on a claimed listing a guest sees "Ask them to call you" instead of a sign-in wall, and leaves a name, phone number and best time of day (no health details). The practice sees the requests at the top of its Appointments page, marks them called or closes them, and they are deleted after 90 days. Signed-in patients still send full appointment requests. Migration 060 was applied the same day.
- The provider portal explains itself better. A listing held for review now says why in plain words (for a name match on the federal exclusion list: that shared names are common and a person checks it) and that nothing needs sending. A new "How patients see you" card shows the listing's card as patients get it, with the three missing details that would strengthen it. The listing accuracy check runs by itself when it has never run or is over 30 days old, keeps its last result, and fixes that only NPPES can make link straight to NPPES (insurer directories copy it). New callback requests count in the Overview and the sidebar badge.
- The market dashboard's Insights tab has a folded "What these words mean" box under the verdict: plain explanations of the opportunity score, the two sub-scores, need, access, pay, catchment, confidence, HPSA and competitors, plus every area type with what it suggests doing. Area-type chips in the specialty list show that advice on hover.
- Trust labels now read the same everywhere. A claimed listing says "Verified by ProviderPulse" on cards, details, filters and the portal (hover explains: the practice claimed it and its NPI was checked against NPPES); an unclaimed one says "From the federal registry" in its details, with a note to call to confirm; a practice-added address says so. The dashboard's map key explains the teal ring, the orange navigator ring and pins with no ring.
- Long dashboard loads now show their progress over the map, with the seconds elapsed and, after 10 seconds, a note that large areas can take up to a minute and a single ZIP is faster. It disappears when the load finishes.
- The market dashboard's Insights tab adds "Where should I open?": the ZIPs within 10, 25 or 50 miles ranked by opportunity score for the chosen specialty, each with patient need, whether a practice can make it, drive-time access against the national rate, the nearest competitor and payer yield, plus a live "with one more clinician" re-score. The ranking comes from a new monthly job that scores every ZIP with at least 1,000 adults through the same market score the dashboard uses. Until its first run, the card says the rankings are not built yet.
- Insights also compares the scored ZIP with any other ZIP side by side for the same specialty, and reports written by the assistant can now be saved in the browser (with their area and date) and reopened, printed or removed from the Reports tab.
- The provider portal's Market tab now answers in the portal itself: one card with the opportunity score for the practice's ZIP and specialty, the two sub-scores, the top reasons, the nearest competitor (shown, not scored) and the back-test evidence, with "Open full dashboard" as the next step. Under it, patient searches for the practice's own specialty in its ZIP over 90 days, or "fewer than 5, hidden" when the group is too small to show.
- Portal additions for practice managers: the Overview checklist now has five steps (email, listing, insurance, accuracy check, see your market) and stays until all are done; the Listing strength card shows the three search filters that decide whether patients find you (accepting new patients, insurance, telehealth); My NPIs opens with one table of every listing (status, how complete, filters set, last check); Competition adds a "You vs them" line (same-specialty counts at 5, 10 and 25 miles, the nearest, your share of nearby Medicare services for your top codes) and a CSV download of the list.
- Every page now has a "Data as of" link (the portal and dashboard headers, the patient start page, a footer elsewhere). It opens one list of the public sources behind ProviderPulse (NPPES, Medicare addresses, billing, enrollment and plans, the OIG exclusion list, Census ACS and SAHIE, CDC PLACES, the HUD crosswalk, drive-time access, national benchmarks), each with the date we last loaded a new release and, where known, the publisher's release. The dates are written by the import jobs themselves when they load something new (`v2/data-dates.json`), so they cannot go stale by hand; a job that finds the same release again changes nothing.
- Patients get a "Free or low-cost care" tile on the home screen (community health centers, rural clinics, health departments), which runs the same search a typed "free clinic" did.
- A UX plan for the product (`docs/ux-plan-2026-12.md`): every user type's questions mapped to today's screens, with phased changes, providers first.

### 2026-12-09

- Materials for a public comment on CMS proposed rule CMS-4214-P (provider directory accuracy): the filed text and PDF (`docs/CMS-4214-P_comment_final.md`, `docs/CMS-4214-P_comment_Ilahi.pdf`), the provenance notes and a frozen figure sheet. `scripts/figures/figure_sheet.mjs` prints every cited figure from committed reports alone (no database, no network); the same script and reports are published as a public deposit, doi:10.5281/zenodo.25022549.
- `docs/validation_results.md`: the national drive-time vs 10-mile rank agreement runs 0.60 to 0.86 by specialty, not 0.60 to 0.81 (behavior therapy was left out).

### 2026-12-02

- The GitHub repository is now private (the operator's choice). The drive-time access job now reads its mirrored road data with the workflow's own login, since the release's public download link no longer works for a private repository. GitHub Actions minutes now count against the account's monthly allowance, so heavy jobs (the state-by-state drive-time runs above all) should be run sparingly.

### 2026-12-01

- Methods-paper material: `docs/manuscript_methods.md` (every method detail with file and line references), a taxonomy-to-specialty supplement table and two figures in `docs/figures/`, with a read-only job (`fig-access-map.yml`) that draws the primary care access map.

### 2026-11-30

- A read-only market sizing job (`tam-counts.yml`) counts physicians, dentists, advanced practice clinicians and practice sizes nationally and for Tennessee and the Southeast; results in `supabase/reference/tam/`.

### 2026-11-25

- Clean-up and security, the user's go-ahead: the appointment, briefing, AI care navigator and document endpoints now take a caller's role (patient or provider) from the database, from the profile row only registration creates, instead of a label the account holder can edit. Until now anyone could call themselves a patient and use the navigator's AI calls. A failed lookup answers "try again", never either role. Removed the parked learned demand model (it never produced a usable model; the score no longer reads its rows or fetches the Census rows it needed, so each market score makes one fewer database request), the scoring model's unused specialty-group fallbacks, and eleven finished one-off GitHub jobs with their scripts (taxonomy backfill and indexes, organization phone backfill, ArcGIS, Overture and Nominatim sample geocoding trials, the concentration dry run, and the CMS, PECOS, AHRQ and menopause discovery jobs). Everything removed stays in git history and their reports stay in `supabase/reference/`. A new test file (31 tests) covers the role checks.

- Code review: the public search-demand figures no longer show a total that would let someone work out a hidden small count (a total of 12 beside a visible 10 revealed 2 searches); the practice-locations page now checks the account really owns a provider listing instead of trusting a role the account sets itself; the printed directory audit no longer breaks on a confidence stored as text. Removed about 6,500 characters of unused dashboard code (an old colour palette, a v1 session banner, four helpers from the retired AI endpoint) and an unused directory helper. Five new test files (98 tests) cover demand stats, the Medicare lookup, practice locations, pre-visit briefings, the document gate, the audit report and the ZIP backfill queue.

- The caution note on the five weakest specialties now gives the back-test figures instead of a general warning.

- Insights now says, under each specialty's score, how well that score tracked preventable hospital stays in the back-test, beside the federal shortage designation, and asks for care where it did worse.

- Corrected the validation document's opening note, which still said no significance tests had been run.

- The validation document now reports the public transit pilot for people without a car in Boston, Chicago, Washington DC, Philadelphia and New York City.

- The validation document now names the data year behind each back-test outcome (ER visits and readmissions 2024; preventable stays from the 2025 County Health Rankings release).

- A read-only report now shows which data year each county's ER, readmission and preventable-stay figure in the back-test comes from.

- The validation results document now carries confidence intervals, results with controls and on held-out counties, one national drive-time comparison per specialty, how site weighting moves ZIPs across the national rate, moved clinicians by state and specialty, and the Medicare Advantage time check with every county matched.

- A public transit pilot for people without a car: in five metros, the drive-time access check can now also route households with no vehicle by bus and train (published timetables), as a report beside the walking figure. Nothing live changes.

- The back-test now reports confidence intervals, p-values, results with controls and on held-out counties; new read-only jobs give the drive-time vs radius comparison nationally and check where moved clinicians billed Medicare. The address check reports moved clinicians by state and specialty as counts.

- New docs/validation_results.md: every validation figure (back-test, drive time vs radius, address corrections, Medicare Advantage time limits) with the script and query behind it, and a plain list of results that do not exist yet. A small script, scripts/validation-summary.mjs, totals the 52 state drive-time reports.

### 2026-11-24

- Pins Azure Maps places on the actual building now move there even when the listing's ZIP was mistyped, as long as the building is within 10 miles of that ZIP.

- The pin check can now ask Azure Maps to place addresses the free Census geocoder cannot, pinning only exact building matches. It is off unless switched on per run, with a cap on paid lookups.

- Pins outside their ZIP: only pins 10 or more miles off that can't be confirmed will be removed. Nearer ones stay until there is evidence they are wrong, and Minnesota is held back for a separate look.

- The check for pins outside their ZIP now keeps a pin when the address is right but the listing's ZIP was mistyped, instead of removing it. The first trial run would have taken almost every flagged listing off the map.

- "Shade ZIPs by: listings shown per 10,000 residents" now covers ZIPs added with + Add neighbors, and the shading refreshes after each ring loads. Before, only the first searched ZIPs were shaded.

- Tested a payer score tuned to each specialty's patient ages against where clinicians actually opened practices. It did no better than the current single score for any specialty (and worse for senior-focused ones), so the score stays as it is.

- New check for map pins that sit outside their own ZIP: it finds listings drawn more than half a mile outside their ZIP's Census boundary, geocodes their address again, and keeps a new pin only if it lands inside the ZIP; otherwise the pin is removed. A dry run comes first.

- Income shading on the dashboard map is more detailed: median household income now uses seven fixed dollar bands (under $50k up to $250k or more), so a wealthy ZIP looks wealthy in any city, and a new option shades by the share of households earning $200,000 or more.

- "Shade ZIPs by" on the dashboard map now colours every ZIP in view and updates as you pan or zoom. Before, it coloured only the few ZIPs a search had loaded (3 shapes for Collierville), so it looked like it did nothing. Listing density still covers only the searched ZIPs.

- The dashboard's Filters panel now starts closed from the first moment the page draws (it used to show open until the page's scripts finished). The live audit gained a check for "Shade ZIPs by", reported as not working.

- The dashboard's map key is shorter: each section lists its five largest provider groups first with a "Show more" link for the rest, and the symbol explanations fold away under "What the symbols mean".

- The travel-time check against Medicare Advantage limits now matches every county: Doña Ana, Kusilvak, Oglala Lakota and Connecticut's nine planning regions were unmatched before.
- The yearly Census import now keeps insurance coverage split by age (under 19, 19 to 64, 65 and over), the first step toward a payer score that follows each specialty's patients.

- Scores now weigh access a little differently, after testing the drive-time access figures against county preventable hospital stays: eye care and hearing count access at half weight, care coordination gains half weight, and rheumatology and hospice no longer carry the "not validated" caveat.

- The back-test now checks the access score the live site actually uses: where a drive-time access figure is stored for a ZIP and specialty, it is tested against county preventable hospital stays instead of the older 10-mile count.

- The back-test was rerun after the drive-time rebuild. Results moved by at most 0.01, so no specialty's need, access or pay weight changed.
- Every state, DC and Puerto Rico now has drive-time access rebuilt the new way: clinicians who split time across offices count 0.6 at their main one, drives start where people live and end at the practices themselves. California and Illinois have drive-time figures for the first time, and Puerto Rico is covered.
- The market score now counts clinicians with that site weighting by default, against the matching weighted national rate.
- The drive-time job retries saving its report when another state's run saves at the same moment (Oregon's figures were stored but its report was lost to that race).

### 2026-11-23

- The drive-time job now adds swap space on its runner, so very large regions such as Texas no longer run out of memory building the walking-route graph.
- New read-only Market score check job: scores chosen ZIPs against the live data and shows which neighbouring ZIPs each catchment used and how distances were measured.
- The market score now picks a ZIP's neighbours by where people live, not by the middle of each ZIP's shape. Some shape middles were badly off (Anchorage 99503's sat about 280 miles away in rural Alaska), so those areas were scored against the wrong neighbours.
- Drive-time start points now sit where each ZIP's people live (2020 Census blocks weighted by population) for all 33,774 ZIPs. The typical start point moved under a mile; big rural ZIPs moved much more.
- Drive times will start from each ZIP's population-weighted centre (where its residents live, from 2020 Census blocks) instead of the middle of the ZIP's shape. A new job builds these points; the drive-time job uses them once loaded.
- Market benchmarks now also store a site-weighted national rate per specialty (clinicians who split time across offices count 0.6 at their main address). The live score still reads the plain rate until every state's drive-time figures are rerun with the same weighting.
- The drive-time job now counts clinicians by site weight and measures travel burden to the practices' own locations rather than ZIP centres.
- Each specialty's opportunity score now weights patient need and ability to pay by how well each tracked real outcomes in the back-test, as access already was. Oncology, imaging and urgent care now rest on ability to pay; rheumatology and home health on need. The weights shown on Insights follow.

### 2026-11-22

- New read-only menopause care demand check: women aged 45 to 59 per gynecology and women's health clinician within 10 miles of each ZIP, one state at a time. The Menopause Society's directory forbids unauthorized use, so none of its listings are copied.
- Patients typing "perimenopause", "hot flashes" or "HRT" now get women's health clinicians, as "menopause" already did.
- Added a read-only check of The Menopause Society's practitioner directory (its search form, robots rules and terms of use) to decide whether its list can be licensed or linked. It saves no practitioner records.
- The travel-burden check now judges mental health three ways, as CMS does: psychiatrists, psychologists and social workers each against their own drive-time limit.
- The drive-time access job now also checks travel burden: for each ZIP and specialty, minutes to the nearest clinician against CMS's 2026 Medicare Advantage time limit for that county type. Read only, shown in the state report for review, not scored.
- Dropped two database indexes nothing used, freeing about 140 MB of disk.
- 9,834 more listings now have an exact map pin from the National Address Database, including many doctors moved to their current Medicare address.
- Started step 8: a read-only job finds CMS's Medicare Advantage travel time and distance limits per specialty, so each area can be checked against them.
- Fixed a stale test that still expected the retired shortage factor in the ZIP score.

### 2026-11-20

- Market concentration is live on Insights: 16,938 ZIP3 and specialty figures nationwide, shown beside competitors and never scored.

- Insights will show market concentration for each specialty (how much of the local Medicare clinicians the largest billing groups hold), as a fact beside competitors and never part of the score. A monthly job computes it for every ZIP3 area in the country.

- Market concentration dry run now links doctors to health systems through their hospitals: about 55% of Medicare clinicians in Memphis and Fort Worth tie to a system, and Memphis reads far more concentrated by system than by practice group (Baptist alone holds 40 to 79% in many specialties).

- New read-only dry run that measures how concentrated each local market is (HHI) by Medicare group and by hospital-linked health system, starting with Memphis and Fort Worth.

- Clinicians who moved to another state now show at their current Medicare address: 138,150 moved (115,647 on the map), and 1,002,333 other Medicare offices feed "Also practises at".

- The project log now reaches back to the first upload on 2026-05-13: the months before this changelog began are filled in from the code history, so the log covers 412 changes over 68 working days.
- New manual job, AHRQ health systems discovery: records what AHRQ's Compendium of U.S. Health Systems files contain (which hospitals and physician groups belong to which system), the first step toward showing when competitors in an area share an owner.
- Clinicians whose Medicare enrollment shows they moved to another state are now listed at their Medicare address only. Clinicians in the right state but at other offices get an "Also practises at" list. The check reruns every month on CMS's new file, and anyone who no longer qualifies goes back to the registry address. The weekly registry refresh no longer overwrites a corrected address.
- New: docs/project-log.md, every change since the project began with its date, for review. It is generated from this changelog and kept in step automatically.
- New manual job, Clinician address check: compares every clinician's listed state and ZIP with their current Medicare enrollment (CMS, monthly) and counts how many look moved, as a dry run before any listing changes. Prompted by doctors found listed in states they left years ago; the national registry keeps whatever address a clinician last entered.
- New manual job, Doctor address lookup: for named clinicians, shows our listing beside the live national registry (with its last-updated date), their current Medicare enrollment addresses and where they billed Medicare, to check reports of outdated locations. Output stays in the job log.
- Ability to pay now uses payer yield: the area's mix of commercial, Medicare, Medicaid and uninsured residents, weighted by what each kind of coverage typically pays, plus household income. It predicted where new clinicians set up better than the old insured rate in every specialty. Insights shows the coverage mix behind it.
- The back-test now also tries a "payer yield" version of ability to pay: each area's insurance mix weighted by what each kind of coverage typically pays (commercial above Medicare, Medicaid below, uninsured nothing). It is a test only; the live score is unchanged until it proves better.
- The opportunity score now weights nearby supply per specialty, learned from the back-test. For everyday care (dental, mental health, eye care, therapy, chiropractic, nutrition, hearing) access still counts fully; for orthopedics, diabetes care, podiatry and general surgery it counts half; for specialists patients usually travel to (cardiology, GI, kidney, neurology and others, and also primary care, where local health need predicted outcomes far better than the head count) it is shown but not counted, because it did not track preventable hospital stays. Seven specialties whose score did not track that outcome at all (allergy, oncology, rheumatology, ENT, urgent care, imaging, hospice) now carry a caution and lower confidence.
- New: preventable hospital stays per county from County Health Rankings (3,069 counties), used to test the need score.
### 2026-11-19

- The market opportunity score no longer rewards distance from competitors. The back-test showed new clinicians set up near existing ones, so "room from competitors" predicted the wrong direction. It is now shown as a fact (nearest same-specialty practice) and the score is health need, access gap and ability to pay, a third each. Insights also shows two plain scores: "Patients need care here" (need and access) and "A practice can make it here" (ability to pay).
- New manual job, Preventable hospital stays: loads County Health Rankings' per-county count of hospital stays that good outpatient care usually prevents (per 100,000 Medicare enrollees), so the back-test can check the "patients need care here" score against it. CMS's own county rates for this are published as blank, so a CMS-based job was tried and removed.
- The back-test now tests each half of the score against what it claims: the need half against avoidable hospital admissions, ER visits and readmissions by county, and the business half against where new clinicians started. Its first run found that new clinicians in 2021 to 2025 went mostly to areas already well supplied, not to the areas of greatest need.

- A back-test job checks the need score against reality: it scores every ZIP as of the end of 2020 and compares that with where new clinicians started practising in 2021 to 2025, with the federal shortage designation tested the same way for comparison.

- Drive-time access now counts people without a car. Each ZIP's adults are split by the Census share of households with no vehicle; that group is measured on walking times over real street and path networks, and both groups compete for the same clinicians (the multi-mode method of Mao and Nekorchuk, 2013). A version with transit-like slower travel is reported beside it as a check, not scored. States take this on at their next drive-time run.

- The federal shortage-area (HPSA) score no longer counts toward any market score. HPSA is itself a population-to-provider ratio, the method the drive-time access figure improves on, so scoring with it was circular. Its weight is shared across need, access, payers and competition, and the HPSA figure still appears, marked "for comparison, not scored".

- Puerto Rico can now be scored. ZIPs the CDC's health data leaves out get their centre from the Census and their adult count from Census age data, so market scores and drive-time access work there; need is scored from the age mix only, and each score says so.

- Market scores in dense cities now count every competitor. A weekly job stores listing counts per ZIP and specialty code, and the score reads those totals instead of every listing, so areas like Manhattan no longer hit a row cap and refuse to score.

- Loaded the site weights (migration 052): 1,273,119 clinicians count less than 1 at their main address. Corrected the docs: Puerto Rico's listings are in the directory; only the CDC health data is missing there.
- Drive-time access now covers 49 of 51 areas, Alaska and Hawaii included; California and Illinois failed on map downloads and rerun next. The job now reads OpenStreetMap extracts from the repo's own mirror (new job: OpenStreetMap extracts mirror) instead of hitting Geofabrik for every run.
- Market score can now count a multi-site clinician as 0.6 at the main address (migration 052: `clinician_weight` and a `provider_individuals_weighted` view), behind a test switch (`?weighted=1`) until a before/after check of real markets is approved. A new read-only job, Site weighting before and after, compares them.
- Loaded `clinician_status` (migration 051): 1,640,076 Medicare-enrolled clinicians with graduation year, telehealth and practice sites. The site weighting was revised the same day: a clinician with several sites now counts 0.6 at the main address (primary care -15%, cardiology -22%, GI -19%, pediatrics -6% nationally). Nothing reads it yet; the score switches only after a before/after check of real markets.
- Built the loader for step 1 of the scoring upgrade (dry run first, nothing written yet): CMS's Doctors and Clinicians file becomes a `clinician_status` table (migration 051), one row per clinician with graduation year, telehealth and practice sites. A clinician with several practice sites will count 0.6 at their main address instead of 1 (the larger of CMS's and NPPES's site count decides), and the share who graduated 35+ years ago will show on the provider side only, never to patients.
- Started step 1 of the scoring upgrade: a read-only discovery job for CMS's Doctors and Clinicians file (active Medicare clinicians, every practice site, graduation year), before anything is loaded.
- Look up a doctor or clinic by name or NPI. Patients get a "Find a doctor or clinic by name" tab beside "Find care": a ZIP or address is optional, nearby matches come first, closest name fit leads, and listings with no map location still appear. Providers get the same lookup on the portal's Competition page and behind a "Find a provider" button on the dashboard, with phone and fax, an optional state filter, and Show on map or Load this ZIP's market. Migration 050 adds the name indexes this needs (built the same day, 380 MB in all).
- Drive-time access no longer leaves any ZIP out. The island and ferry ZIPs that kept the 10-mile count (in Louisiana, West Virginia, North Carolina, South Carolina, Virginia and Maryland) now get their drive-time figure too, flagged in the state reports where the road times look doubtful.

### 2026-11-18

- Drive-time access now covers the whole Census South: Louisiana, Oklahoma, Texas, Kentucky, Georgia, Florida, South Carolina, North Carolina, Virginia, West Virginia, Maryland, Delaware and DC joined Tennessee, Arkansas, Mississippi and Alabama. A few island and ferry ZIPs whose road times could not be trusted keep the 10-mile count.
- Drive-time access now covers Arkansas, Mississippi and Alabama as well as Tennessee: market scores for ZIPs in all four states measure access by drive time instead of a 10-mile count.
- Market scores in **Tennessee** now measure access by drive time. Each specialty's supply is the E2SFCA drive-time figure (clinicians weighted by how far they are by road and shared with every community that drives to them), stored per ZIP in a new table (migration 049) by the access job's `apply` mode. Other states keep the 10-mile count until their own run, and Insights says which method a score used.

### 2026-11-17

- Added a read-only drive-time access study, `access-dry-run.yml`: the Enhanced Two-Step Floating Catchment Area method (E2SFCA, Luo & Qi 2009) with a Gaussian distance decay and specialty-specific catchments (30, 60 or 90 minutes), routed on OpenStreetMap roads with OSRM. It compares that method with the market score's current 10-mile access ratio for every ZIP in one state, starting with Tennessee. The live score is unchanged until the results are reviewed.
- The access study now checks its own routing: a ZIP whose drives are implausibly long for their straight-line distance (its centre snapped onto a road cut off from the network) is moved to the best-connected nearby road and routed again, and any still implausible is listed and left out of the comparison.
- Added `state-listings-export.yml` (manual, read only): per state, a CSV of every organization and clinician with phone, fax and the organization fax, plus a second CSV of only those with a fax.

### 2026-11-16

- Added a `fax` column to `clinics` and `provider_individuals` (migration 047), filled from the NPPES monthly file by a new manual job, `fax-backfill.yml`. Fax numbers previously only showed up as a live lookup in the dashboard's popup and were never stored or searchable. The first check found fax numbers for about 1.05 million organizations and 2.49 million clinicians; the job can fill one table at a time so it fits the database's free disk.
- The fax backfill finished on 2026-11-16. 1,051,651 of 1,992,043 organizations and 2,490,990 of 7,546,513 clinicians now have a stored fax number.
- Providers now see fax numbers in the portal: beside each nearby competitor on the Competition tab, and for their own listing in the registry box on My listing. Patients do not see fax numbers.
- **Fax via organization applied (migration 048):** 150,116 clinicians with no fax of their own now show the fax of the organization they work for, always labelled "via <organization>". Each one bills through that organization in Medicare and lists the same practice address. It shows in the portal (My listing, Competition), the dashboard map popups and Ask AI's provider lists and CSV (`fax_via_org` columns).
- Added a read-only dry run, `fax-via-org.yml`, that counts how many clinicians with no fax of their own could show their organization's fax. It counts a clinician only when Medicare's reassignment list says they bill through that organization **and** their own practice address is that organization's address, and the fax would be labelled with the organization's name. Nothing is written yet.
- The PECOS check found that CMS's public PECOS files carry no fax numbers. Only the Provider of Services file (facilities only, keyed by CMS certification number) has them.
- Added a read-only check, `pecos-fax-discover.yml`, that lists CMS's PECOS and provider files and whether any carries a fax number.
- Ask AI can now list providers with their contact numbers: `find_providers` searches up to 100 miles (25 before), shows phone and fax beside the nearest listings, counts how many carry a fax, and offers the whole list (name, NPI, address, phone, fax, distance; up to 5,000 rows) as a **Download CSV** card under the answer. Example: "list orthopedic clinics and doctors with fax numbers within 100 miles of 38018".
- The market dashboard's map popups now show the stored phone and fax (labelled) straight away, before the slower live registry lookup finishes.

### 2026-11-11

- Fixed every nearby competitor in the Competition tab showing as "Your practice." Both `assets/directory.js` and `assets/portal.js` load as plain scripts and each declared a function named `displayName` with a different shape; portal.js's version (loaded second) shadowed directory.js's name-cleanup function for every call made from inside portal.js, including Competition's row builder, so a real competitor's name had no `.org_name`/`.first_name`/`.last_name` to read and fell back to the "your own listing" label. Renamed portal.js's helper to `listingName`; added a regression check to `scripts/test-display-names.mjs`.
- Fixed "NPI null" on My NPIs and My listing for an account with no NPI on file (the admin/viewer demo listing): both now read "No NPI on file" instead of concatenating a null NPI into the text.

### 2026-11-10

- The weekly Census placement job was run over every listing still without a pin: 2,230 of 46,103 placed (1,035 exact, 1,195 the same address written another way). About 43,900 remain.
- A read-only test of another free address source, Overture Maps' open address points (`overture-dry-run.yml`), reports how many of the remaining listings it could place, by state and by each record's source and licence. It writes nothing. Result: 740 of 43,873 (1.7%), a good share from sources marked proprietary, so nothing was loaded.
- A read-only test of Nominatim, OpenStreetMap's free geocoder (`nominatim-sample.yml`): 500 unpinned listings, one request a second, counting only real buildings with the same house number and ZIP. Result: 132 of 500 matched, 41 within 50 m of the ArcGIS point.
- The full Nominatim pass now runs in daily batches (`nominatim-run.yml`, about 3,000 listings a day, one request a second) over the 17,119 unpinned listings ArcGIS placed at a building. It records where the two sources agree within 50 m and writes nothing to the database; pins go in only after the operator has seen the final count.
- Viewer accounts for marketing and partners: one login per person, listed in the new `VIEWER_EMAILS` Netlify setting and created by the operator in Supabase. A viewer gets the admin's "View as" switch between the patient app (as a guest), the provider portal's read-only demo listing and the market dashboard (Ask AI and Reports included), without the OIG review queue, and can save nothing.
- A second check for the ArcGIS pins taken back because their ZIP has no Census area (single-institution ZIPs such as UCSF's 94143 and UConn Health's 06030): a pin goes back on the map only when another listing at the same street address already has a pin from another source, a point no other address shares, and the ArcGIS point is within 150 m of it (`arcgis-anchor.sh`, workflow modes `anchor_dry_run` and `anchor_apply`). Its dry run found 155 that would qualify, but almost all of them only agreed with an earlier ArcGIS pin, so by the operator's choice none were put back.

### 2026-11-08

- 66,371 more listings now have a map pin (56,144 clinicians, 10,222 organizations, 5 second practice addresses) from the operator's own ArcGIS run, loaded by the operator's decision without an Esri storage licence. Only building-level matches went in (the building itself or a suite in it, score 90 or more, in the listing's own ZIP, within 25 miles of the ZIP's centre); street-level estimates and ZIP or town centres were left out and handed back for review. About 33,000 listings still have no pin.
- A stricter cut for those ArcGIS pins, at the operator's request (only points that are exactly the place): a pin stays only when ArcGIS scored the match 100 and the point lies inside the full-resolution 2020 Census area of the listing's own ZIP. Pins that fail go back to no pin and to the operator's review list (`arcgis-revert.sh`, workflow modes `strict_dry_run` and `strict_apply`; record of what was taken back in `supabase/reference/arcgis-reverted.csv`, no coordinates). Applied the same day: 53,322 pins stay; 13,049 were taken back (7,267 scored under 100, 4,456 fell outside their own ZIP area, 1,326 in ZIPs with no Census area to check against). About 46,000 listings now have no pin.

### 2026-11-07

- A new job, ArcGIS points apply, checks and then loads map pins the operator geocoded with ArcGIS on their own machine for listings no free source could place. It first runs a read-only accuracy check (is each point inside its ZIP, how far from the Census's point for the same address, how far from the ZIP centre), then can write only address-level matches to listings that still have no pin. The operator chose to load these from ArcGIS's keyless service without an Esri storage licence. Only the list of rows written, not the coordinates, is kept in the repository.

### 2026-11-06

- Address points from the National Address Database can now also be used in the partly public states, county by county: only counties the U.S. Department of Transportation's county status map shows wholly in the database with no non-public piece (all of North Dakota, most of Illinois, Kansas, Maryland, Colorado and Minnesota, two South Carolina counties, one South Dakota county). Counties marked not public domain, or split between the two, stay out. The first run placed 7,745 more listings. Baltimore City is now listed apart from Baltimore County (both public), so its listings can be placed too; that placed the last 170 Maryland listings the database could reach.
- A new read-only job, NAD status discovery, saves what the U.S. Department of Transportation publishes about which parts of its National Address Database are public domain, so the partly public states can be checked county by county before any of their address points are used.

### 2026-11-05

- Listings without a map pin in the states whose National Address Database data is public domain now get the address point that database holds for them, when the ZIP, the house number and the street agree (the same one-word rule as the Census placement). Only rows still without a pin are touched, a point more than 25 miles from its ZIP's centre is refused, and every row written is listed so it can be found again. Partly public states (CO, IL, KS, MD, MN, ND, SC, SD) and non-public ones (HI, MI, NH, OR) are left for later.

### 2026-11-04

- A new read-only job, Export unplaced listings, writes every listing that still has no map pin to one CSV (public NPPES fields: NPI, name, specialty, address, phone), so the remainder can be reviewed or sent to another geocoder.
- Listings without a map pin are now matched to an exact street address more often: the suite, unit or floor is dropped before the Census lookup, since it never changes the building. The first placement run after the NPPES catch-up had placed only 31 of 60,000 listings, half of them missed because of suite numbers.
- A new read-only check, NAD dry run, measures how many of the listings without a map pin the U.S. Department of Transportation's National Address Database could place at their real address point, state by state, and how closely its points agree with the Census pins we already have. It writes nothing; loading would come only after the numbers are reviewed.
- A second pass over hospital campus candidates (80 busy addresses not on the first list) found three hospitals already findable and one real gap: Phoenix Indian Medical Center now shows under Emergency rooms & hospitals, with a note that its 24-hour emergency room treats anyone while other care is for eligible American Indian and Alaska Native patients.
- Ask AI and its reports now read Medicare procedures from the summed per-ZIP table when a question covers every specialty or the map is large, so the answer covers every ZIP on the map instead of stopping at a page limit and ranking whichever specialties came first alphabetically. A specialty or code question still reads clinician by clinician, and switches to the summed table if that read times out.
- A whole-state search on the dashboard no longer stops partway on big states. Texas used to time out after 14,000 individual clinicians and say the map was partly loaded; when that happens now, the rest of the state loads ZIP by ZIP, spread across the whole state, up to the usual 25,000 per listing type.
- The Procedures tab now loads Medicare billing for large areas (more than 100 ZIPs, a whole state included) from a table already summed per ZIP, specialty and code, so they no longer time out half loaded. Smaller areas still load clinician by clinician, which the Insights card needs, and switch to the summed table when a dense ZIP such as 02114 times out. The figures are the same either way. On a large area the Insights card says billing is read as ZIP totals instead of claiming it did not load (migration 046, applied and loaded the same day: 4.1 million summed rows, totals checked against the source, 1.2 GB).
- More listings get a map pin: when the Census finds the same house number in the same ZIP and the street differs only by one small word (a missing North or South, "210" for "210th", "FL-54" for "State Rd 54", "Base Line" for "Baseline"), the pin is placed. A different street type or a misspelling still leaves the listing unplaced, so "New Creek Hwy" never lands on "New Creek Dr". The suite fix alone took the last placement run from 31 placed listings to 9,996. The first run with this rule placed 11,434 more, 9,770 of them through it.
- The repository now ignores Python's `__pycache__` folders, so local test runs leave nothing to commit.
- A new read-only job, Procedure summary, measures how small a per-ZIP Medicare procedures summary would be. It copies the procedures table out as a plain scan and adds it up on the GitHub runner, so the database does no sorting, and it writes nothing back. This is the first step toward a Procedures tab that loads whole states and dense ZIPs without timing out.
- `docs/hipaa-readiness.md` lists every service that would see patient information (Supabase, Netlify Functions, the Anthropic API, Supabase's auth emails), what each vendor's BAA requires as far as their public pages say, and the order to sign them before patient sign-up opens.
- After a city or multi-ZIP search, the dashboard now offers "+ Add neighbors", which adds a ring of bordering ZIPs around the whole searched area (up to 150 ZIPs). Before, the button only appeared after clicking one ZIP, and a new search no longer carries over rings from the last one.
- The NPPES refresh and the weekly unmapped-listings job now wait out short Census geocoder outages (retrying after 30 seconds, then 1, 2 and 4 minutes) instead of stopping after two quick failures. The March-to-now catch-up had stopped three times on brief Census errors; each run kept what it had applied, about 38,000 to 380,000 changes at a time.
- The dashboard's Ask AI tab matches the new design: "Ask about this market" with a plain note that every figure is checked and answers are a starting point, suggestion chips that wrap, and an Ask button.
- The dashboard's map key has a new "Shade ZIPs by" picker: residents 65 and over, uninsured share, median household income, or listings shown per 10,000 residents. ZIPs fall into five bands with about the same number of ZIPs each, and ZIPs with no figure stay unshaded and are counted. The design's per-ZIP opportunity shading is not offered, because it would need a separate model run for every ZIP.

### 2026-11-03

- Hospital campus review: a shortlist of 165 likely campuses (a hospital-named organization at a hospital department code, 50+ clinicians at the address) is saved beside the full candidate list, and the read-only candidates job has a new "parents" step that lists the hospital-coded listings within about 20 miles of each, so the hospital NPI a campus bills under can be found before it is checked and added by hand. A third step, "lookup", prints what the directory holds for a list of NPIs.
- Three hospitals now show under Emergency rooms & hospitals where patient search had none: Ascension Via Christi St. Joseph (Wichita), Harris Health LBJ Hospital (Houston) and Kaiser Permanente Ontario. Each bills under a parent hospital's NPI registered elsewhere, so the registry listed only pharmacies or units at the site. The review of the rest of the shortlist is in `supabase/reference/hospital-campus-review.md`.
- Deaconess Midtown Hospital in Evansville now sits on its own campus on the map; its registry record carries the wrong ZIP and had been placed about 3.5 miles west (migration 045).
- The dashboard's Demographics tab follows the new design: an area summary (population with its change since 2019, households, insured, uninsured, Medicare and Medicaid with a reminder that the last two overlap), an age-by-sex pyramid, coverage signals, household income across all 16 Census bands with the median's band marked, income and education shares, and a By ZIP table you can sort and click to see one ZIP while the rest of the area stays listed. Everything comes from the Census rows the tab already read; a failed lookup now says so with Try again instead of hiding the section.
- The Health tab follows the new design too. It leads with the CDC PLACES measures the market model uses for your specialty, then six chronic conditions, each as the share of adults across the map's ZIPs (weighted by adults), the estimated number of adults, and a tick for the US median ZIP. Below that, a county card shows Original Medicare use (ER visits, inpatient stays, readmission rate, spending per person) and the Medicare Advantage share for each county holding the map's residents, with a picker between them. The full list of PLACES measures is still there, folded under "Every CDC PLACES measure".
- The Procedures tab has the new look: a heading with how many ZIPs it covers, the four sources as large buttons with a line on what each one counts, a labelled search box, and examples to try (colonoscopy, skin biopsy, a list of codes, office visit). The result tables are larger and use one colour. Searching, code lists, the three views and the Excel download work as before. The live dashboard audit now also prints what the Demographics and Health tabs show.
- The Reports tab follows the new design: report types as cards you pick, a larger "What should it focus on?" box with a hint and a counter, a separate box for procedure codes that says which codes it read, and the area in a strip with a link back to the map search. Codes pasted there go into the report's code lookup the same way codes in the focus box always have.
- Insights opens with the new verdict card: the archetype as a badge with its strategy, the opportunity score large with a bar, confidence as signal bars, and the model's reasons numbered. "Places patients go" gains a bar showing how many kinds of place are missing, thin, typical or above the US rate, and the procedures card lists its top codes as a table with patient counts and average Medicare payment.

### 2026-10-30

- New look, from the design system the operator drew up: Inter for reading, a serif for headings, solid teal for actions and places, indigo for clinicians, 8px corners and soft shadows. Every page is now light only, and body text is 16px.
- Patient search: labelled fields ("What do you need?", "Near", distance, insurance) instead of one fused bar, white result cards with numbered markers that match the map pins (indigo circle for a clinician, teal square for a place), and calmer loading, empty and error states.
- The provider detail opens as a right-hand panel on desktop and a bottom sheet on phones, with Call (or Request appointment, for claimed listings) at the top instead of the bottom. Emoji icons are gone from the patient app.
- Provider portal: the same look, with line icons in the side menu, serif page titles and a new **Next steps** card at the top of Overview. Its ring tracks four things: a complete listing, insurance added, the accuracy check run (remembered in this browser), and any other NPIs added.
- Sign in and sign up: a two-column page with a short pitch beside the form that changes with the Patient / Provider tab (it folds to a headline on phones), underlined role tabs and sentence-case labels. The provider pitch page, the review queue and the not-found page share the new form styling.
- Market dashboard: restyled to the same palette (teal actions and selected tabs, ink text, 8px corners) without changing its layout or density, and its status messages and buttons no longer start with emoji. The live dashboard audit now treats a status line that does not end in "..." as a finished result.
- Fixes from the first live audit of the new design: the Near box is announced as a combobox (an accessibility error), the specialty and related-search chips are back to 44px tap targets on phones, the Sort menu is 16px so iOS no longer zooms, and the "Sign in" link under the sign-up form is a full-size target. The patient audit script now taps the start screen's specialty chips, which replaced the old tiles.
- The dashboard's state and city status line no longer starts with a check mark (it was written as an escape code, so the first pass missed it); a load with failed parts now reads "Partly loaded" instead of a warning sign.

### 2026-10-28

- Patient sign-up can now be opened to named testers only (`PATIENT_SIGNUP_EMAILS`), so the operator can try the patient account with their own information while sign-up stays closed to everyone else. Document uploads stay off.

### 2026-10-27

- **An admin account with a "View as" switch.** One account, set by the new
  `ADMIN_EMAILS` setting, gets a small menu on every page to move between the
  patient app (seen as a guest), the provider portal, the market dashboard
  and the review queue, which it opens without the shared password. The
  switch only moves between pages; each page still checks on the server what
  the account may do. In the provider portal the admin sees a read-only
  demo practice, so every view can be looked at; nothing it changes is saved.

### 2026-10-25

- **A typed address no longer jumps to a random place.** The map service
  always offers some match, so nonsense text once moved a search to a
  street in Oklahoma. Typed text now has to fit the match (house number,
  ZIP, and street or town names); otherwise the patient is asked to pick
  from the suggestions or enter a ZIP.
  A number that is not a 5-digit ZIP ("1234") now says so instead of
  searching around some street number.
- **Baptist Memorial Hospital-Collierville now appears under Emergency rooms
  & hospitals.** Some hospital campuses have no registry entry of their own:
  they bill under a parent hospital's number at another address, so the
  federal registry lists the site only as, say, its pharmacy. A short
  reviewed list adds those campuses to patient search, each with a note that
  it bills under its parent. A new read-only job lists likely campuses for
  review before any more are added.
  The live patient app audit now also searches the hospitals door at 38017,
  searches by street address, and tries an address that cannot be found.
- **Listings that never appeared on the map now get placed.** A weekly job
  finds directory listings stored without coordinates (mostly ones added by
  the searched-ZIP backfill) and gives each an exact location from the
  Census geocoder, up to 60,000 a week. Addresses with no exact match stay
  off the map rather than at a guessed point. Each run's summary says why
  the rest did not match (no match, a fuzzy match, another ZIP).
- **The server no longer writes searched addresses into its logs.** The
  geocoder used to log the address it looked up, and patient searches can
  contain a home address. It now logs only which service answered.
- **Rejecting an added NPI in admin review now takes it off the account.**
  Before, a rejected NPI stayed attached as blocked, so the real practice
  could never claim it. The rejection and its reason are kept in the audit
  log, and the confirmation says what will happen.
- **The retired medicalpracticemap site no longer rebuilds.** It was disabled
  in Netlify, and its build settings now skip every build, so pushes to the
  repo only deploy providerpulse-v2.
- **My NPIs reads more clearly.** The add form and its result now sit inside
  their card, and a listing held for review says plainly whose name the
  registry shows and whose name the account is in.
- **The directory now refreshes itself from NPPES every week.** A new
  scheduled job reads NPPES's weekly files and adds new organizations,
  clinicians and secondary sites, updates listings that moved or changed
  name, phone or specialty, and removes NPIs that NPPES deactivated. New and
  moved addresses get coordinates only from an exact Census match; an
  address the Census cannot match exactly is kept off the map rather than
  pinned at a guess. When CMS's download site is down it falls
  back to the NPI Registry API, it refuses to write a week whose numbers look
  abnormal, and each run's summary is committed to the repo.
- **The directory will catch up on everything since March as soon as CMS's
  NPPES download site is back.** It has been down for maintenance since
  2026-10-24. A daily check notices the monthly file the morning it returns
  and applies every new, changed and deactivated NPI since the March load,
  continuing across runs until done.
- **Patients can search from a street address or their current location.**
  The Near box now takes a ZIP, an address (with suggestions as you type) or
  the location button. Distances on results and in the detail sheet are
  measured from that point in straight-line miles. The address stays in the
  browser for this visit only; our servers see the ZIP and nothing else.
- **One provider account can now hold many NPIs.** A practice with several
  offices, a pharmacy chain or a group with several clinicians adds each
  NPI on the portal's new My NPIs page. We check each one against the
  federal registry and the OIG exclusion list like a new sign-up. It goes
  live at once when the registry lists the account holder (as the clinician,
  or the organization's authorized official); otherwise it waits in the
  admin review queue with the reason shown. Each NPI keeps its own listing
  (hours, insurance, availability), edited in My listing through a switcher,
  shows on the patient map as a verified listing once approved, and can be
  booked; the provider sees which NPI each request was for. New tables
  `provider_npis` and `provider_npi_insurance` (migration 044, applied
  the same day, so adding NPIs is switched on).
- **Security fix: signed-in users could change columns the app never lets
  them change.** Through the database's public API, a provider could clear
  their own OIG review hold or change their NPI, mark a location verified,
  and a patient could confirm their own appointment request. Migration 043
  limits signed-in users to the exact columns the app writes and checks
  appointment status changes in the database by who is asking. Nothing the
  app does changed.

- **The start screen no longer lists care twice.** Under the 13 kinds of
  care, a second grid repeated dental, mental health and urgent care. It is
  now one line of specialties no door already covers (primary care, skin,
  eyes, children, heart, orthopedics, women's health) plus a link to all 44.

- **Search understands more of what patients type.** Misspelled specialties
  ("dermotologist", "cardiolgist") now find the right one, as do
  "obstetrician", "midwife", "opthamologist", pharmacy names such as
  Walgreens and CVS, "covid test" (urgent care) and "help at home" (home and
  senior care). Result cards no longer repeat the city when a listing
  stores its whole address in the street line. Found by today's live audit,
  which also confirmed "knee pain" now leads with orthopedic and sports
  medicine physicians, "pharmacy" with pharmacies and "urgent care" with
  urgent care clinics.

- **Market Insights shows the places patients go.** A new card counts the
  pharmacies, urgent cares, hospitals, labs, home and senior care agencies,
  equipment suppliers, low-cost clinics and other facilities in the same
  area the market score uses, per 10,000 adults, against the national rate,
  and flags what is thin or missing ("Thin or missing here: urgent care,
  low-cost clinics"), with the nearest site for each. Ask AI reads the same
  figures. The national rates come from the quarterly benchmark job (new
  migration 042; first written today, 101,251 pharmacies nationally, 3.9
  per 10,000 adults). Live for Haltom City (76117): pharmacies typical (322),
  labs above the US rate, mental health and addiction below, low-cost
  clinics thin (25 sites, 0.32 per 10,000 adults against 1.57).
- **Market scores reflect the re-filed care types.** Benchmarks were rebuilt
  after the change, so urgent care no longer counts surgery centers and
  ambulances, and pharmacy no longer counts pharmacies the public cannot use.

- **Providers can check their own listing's accuracy.** A "Listing accuracy
  check" card on the portal Overview runs the same engine as the Directory
  Accuracy audit on the provider's own NPI and address: the federal
  registry, Medicare activity, saved locations and patient reports. It
  shows a plain verdict and what to fix, such as adding the registered
  address as a location or updating NPPES after a move. Nothing is saved,
  and nobody can check another provider's listing.

- **Providers see their Medicare footprint.** The portal's Overview now
  lists a provider's top Medicare codes for 2024 (services, patients,
  average payment) next to the same codes within 10 miles: how many other
  clinicians and centers bill them, the provider's share, and what doctors
  and facilities were paid nearby, shown separately because a blended
  figure mixes the two. If the nearby figures fail to load, only the
  provider's own are shown.

- **Patients can report a wrong listing.** Every provider's detail sheet has
  "Report a wrong listing": one tap says it is closed, moved, has the wrong
  phone or specialty, or is not taking patients. Nothing else is collected
  (no text, no account, no IP address). The Directory Accuracy audit now
  counts the last year's reports as weak evidence, never a verdict on its
  own. New table `listing_reports` (migration 041), applied by a new manual
  "Apply migration" job.

- **Searching a condition offers the rest of the care that goes with it.**
  "Diabetes" still lists diabetes specialists, with a row of one-tap
  searches under the count: primary care, dietitians, a diabetic eye exam,
  foot care, pharmacies and supplies. Fifteen conditions have one (heart
  health, recovery from addiction, pregnancy, cancer, back and joint pain,
  breathing, memory, kidney care, autism, stroke and others), and the row
  stays while the patient works through it. Fixed in the same change:
  switching from a specialty search to a procedure search could stop the
  results from drawing.

- **Provider pages say whether a clinician still sees Medicare patients.**
  The detail sheet now shows "Billed Medicare in 2024 (812 services)" or
  "Last billed Medicare in 2019 ... call to check", and whether they are
  enrolled in Medicare, from CMS's public claims and enrollment files. A new
  public lookup, `npi-activity`, returns only those fields; a clinician with
  no record shows nothing rather than "inactive".

- **Patients can search by procedure.** Typing "colonoscopy", "cataract
  surgery", "mammogram", "knee replacement" or about 25 other procedures
  lists the clinicians and centers nearby who billed traditional Medicare
  for it in 2024, the busiest first ("Billed Medicare 468 times in 2024, at
  least 98 patients"). A note says what the numbers leave out (mostly 65
  and over; CMS hides anyone under 11 patients for a code) and links to the
  whole specialty. Nearest first is one tap away.

- **Patients start from what they need.** The start screen leads with 13
  kinds of care, and typed words go to them: "pharmacy" now lists
  pharmacies instead of individual pharmacists, "urgent care" lists urgent
  care centers instead of emergency doctors and surgery centers, "x-ray"
  and "blood test" list labs and imaging centers. "Doctors & clinics" opens
  the specialty list. Results are in "best match" order, so "knee pain"
  leads with orthopedic and sports medicine physicians rather than athletic
  trainers; "Nearest first" is one tap away. Listings at one address fold
  into one card ("+5 more at this address"). A **Low-cost clinics** filter
  appears whenever a search finds FQHCs, community or rural health clinics
  or health departments, and "free clinic" or "no insurance" turns it on.
  Emergency and ambulance searches say to call 911. A ZIP typed into the
  search bar now counts when a tile is tapped.

- **Every listing type now has a care type ("door"), approved from the
  care-types spreadsheet.** Thirteen doors, from Doctors & clinics to Rides &
  transport, each built from official NUCC codes, with a low-cost flag on
  FQHCs, community, migrant and rural health clinics, health departments and
  charities, and a note on who can use VA, military and tribal sites. 21
  specialty assignments changed with it: surgery centers and ambulances are
  no longer "urgent care" (an urgent care search had returned about 13,900
  surgery centers), four pharmacy types the public cannot walk into left
  Pharmacy, and 13 facility types that belonged nowhere (adult mental health
  clinics, birth centers, MRI centers, pain clinics and others) now have a
  specialty. The benchmarks were rebuilt the same day.

- **The monthly Medicare enrollment import works again.** CMS started adding
  a release date to its dataset titles, so the import could no longer find
  "Medicare Monthly Enrollment" and its October 18 run failed. It now ignores
  the date, as the other CMS imports already did.
### 2026-10-24

- **Pharmacies, urgent cares, clinics and hospitals now show a phone
  number.** The organization phone job ran: 1,894,376 of 1,901,951
  organizations (99.6%) got their practice phone from the federal NPI
  Registry, and patient search shows it with a Call button on phones.
- **Busy areas load instead of timing out.** In dense places such as
  Manhattan or central Fort Worth, a 10-mile search could exceed the
  database's 3-second limit on one part of the directory, so results came
  back incomplete or not at all. A part that times out is now asked again
  as four smaller areas, then sixteen, then 64, for up to about seven
  seconds; after that the list shows what loaded as "At least N". Only what still
  fails after that is reported as missing. The portal's Competition tab
  uses the same search.
- **Provider details show who else is at the same address.** Opening a
  listing now lists the other registry entries at that spot, places first,
  with their type and phone number, and says they may be separate
  practices, since the registry doesn't record who works where. The
  details also show the official type name instead of the stored text.
- **Map pins match the list.** The results on screen get numbered pins that
  match their cards, teal for places (clinics, pharmacies, hospitals) and
  indigo for individual clinicians, with a key in the corner. Results
  further down the list are small dots. Hovering a card raises its pin.
- **On phones the search folds away after you search.** The form, which
  used to fill two thirds of the screen above the results, folds into one
  line ("Dental · 76117 · 10 mi"). Tap it to change the search. The first
  result now starts near the top of the screen.
- **Compact result cards.** A desktop screen now holds about six results
  instead of three and a half. Cards drop the initials circle, show the
  official name of what each provider is ("General Practice Dentistry",
  "Urgent Care Clinic"), and put the phone number in the details line. On
  phones a Call button carries it. A colored left edge tells places (teal)
  from individual clinicians (indigo).
- **Anyone can search for care without signing in.** The find-care app used
  to open on a sign-in card, and with patient sign-up closed a visitor
  could not get past it. Now search, results, provider details and phone
  numbers are open to everyone. Requesting an appointment, viewing
  requests, the account page and the AI helper ask you to sign in. Searches
  by visitors who are not signed in are not added to the demand log.
- **Search results say what they really know.** The "Accepting new
  patients", insurance, telehealth and verified filters only work on
  practices that have claimed their listing, so they now appear only when a
  search finds some, each showing how many it would keep. When part of the
  directory doesn't answer, the count reads "At least N" and the note offers
  Try again.
- **Listing names read like names, not legal filings.** Results and the
  portal's Competition list drop suffixes such as PLLC, Inc. and P.A.
  ("Haltom Dental, P.A." shows as "Haltom Dental"), keep acronyms like CVS
  in capitals, and write "FT WORTH" as Fort Worth.
- **On phones the Map button no longer covers results.** It used to float
  over the list and sat on the first result's Call button. It now sits in
  the results count row, which stays pinned under the header while you
  scroll. On the map it still floats at the bottom, where nothing is under it.
- **The find-care app is easier to use with a keyboard, a screen reader or a
  thumb.** Each page now has a main heading, and the results count is a
  heading too. The sign-in card's "Create an account" link and the
  initials circles meet contrast standards. Filter chips and result cards
  show a focus ring, and Enter or Space on a focused card selects it. On
  phones, buttons and chips are at least 44px tall. The sign-up form's
  labels grew from 11px to 12.5px.
- **Phones no longer zoom in when you tap a search field.** The find-care
  search bar, the sort menu and the "Not sure who to see?" box used text
  smaller than 16px, so iPhones zoomed the page on every tap. They are 16px
  on phones and small tablets now.
- **A live audit of the patient app.** A new manual job, "Live patient app
  audit", opens the deployed find-care app as a visitor and as a placeholder
  patient, on a desktop and on a phone (once on slow 4G). It runs about a
  dozen real searches and opens provider details, then records timings,
  result counts, phone coverage, accessibility problems and phone layout
  issues. It writes nothing: search logging and the AI helper are answered
  locally.
- **A job to give organizations a phone number.** Pharmacies, urgent cares,
  hospitals and other organizations have no phone in the directory. The new
  "Organization phone backfill" job reads each one's practice phone from the
  NPPES monthly file. Run `dry_run` first: it writes nothing and reports how
  many would get a number. `apply` adds the column (migration 040) and fills
  it in batches, and it refuses unless the free disk you enter covers the
  rewrite. Patient search shows organization phones once it has run.
  Both NPPES jobs now find the monthly file more reliably: when the download
  page offers no recognizable link, they print the page's text, then try the
  standard file names for the last three months and log each answer, instead
  of stopping without a message.
- **Organization phones can come from the NPI Registry API.** CMS's NPPES
  download site is down for maintenance, and every monthly file returns "not
  found". The phone job now has a `source` choice: `api` asks the federal NPI
  Registry for every ZIP in the directory instead (a few hours). Large ZIPs
  are split so none is cut off at the API's 1,200-result limit, and a ZIP
  that fails is reported, never counted as having no organizations. A full
  `api` dry run keeps its results for a week, so `apply` can reuse them with
  `from_run` instead of asking again. `zip_limit` tries the largest ZIPs
  only, as a quick test. The registry turned the first full pass away for
  asking too fast, so the job now paces itself (about 4 requests a second)
  and backs off whenever it is refused.
- **Patient search shows clinicians' phone numbers.** Results now carry the
  practice phone from the federal registry for individual clinicians, with a
  tap-to-call link; before, only claimed listings showed one. Organizations
  have no phone in the data yet.
- **"Claim this listing" fills in the NPI.** The dashboard's claim link opens
  the pitch page, and its sign-up button now opens the provider form with the
  NPI already entered (it still has to pass the registry check).
- **Competitor counts list every ZIP.** Ask AI's competitor lookup showed
  only the 20 ZIPs with the most listings, so a report read ZIPs missing from
  that list as having no GI listings. Every ZIP is now listed; on a map
  search each map ZIP appears, with 0 only when the lookup completed and
  "unknown" when it did not.
### 2026-10-22

- **"Missed screening" figures now show the share that missed.** For colon
  screening, checkups and dental visits, low uptake is what signals need, so
  the model labels them "missed colon screening" and so on, but it reported
  the share who were screened. A Haltom City report said 58.8% of adults had
  missed colon screening when 58.8% were screened (about 41% missed). The
  model now reports the share missing with the uptake beside it, and Insights
  no longer reads "low missed colon screening".
- **The opportunity score now counts every ZIP within 10 miles.** It used to
  count the ZIP and its 10 nearest ZIPs, which in a city span only a few
  miles, while Insights and Ask AI called the area "within 25 miles". A Haltom
  City report put 9 GI clinicians in "the 25-mile catchment" while listing 62
  in Fort Worth's medical district 6 miles away. Now the score counts every
  ZIP within 10 miles (at least the 10 nearest, out to 25 miles in rural
  areas; at most 60 ZIPs or about 1 million adults in dense cores), and
  Insights and Ask AI describe it by its real reach. Every specialty's score
  can move. Haltom City GI: 36 ZIPs within 9.9 miles, 122 clinicians, score 45
  (saturated), where it read 9 clinicians and 60 (balanced). A listing load
  that fails even after a retry now refuses to score instead of undercounting
  competitors. Measured live: 0.8 to 2.5 seconds for Haltom City, Fort Worth,
  Collierville and Helena, 13 seconds for Manhattan (capped, with a caveat).
  The procedures panel check runs this score live for five ZIPs.
- **Competitor lists no longer read a failed lookup as "no practices".** One
  failed request for organizations made a report say no GI practices or
  surgery centers came back. A failed page is now retried once, and if it
  still fails the organization count is reported as unknown, not zero.
- **The organization side of a Medicare fee is labelled by who billed it.**
  For scopes it is the surgery center's facility fee, but for pathology it is
  labs and for ultrasound imaging centers. The assistant now gets those
  biller types, plus a note that these averages run below the fee schedule
  (Medicare pays 80% after sequestration, and a second scope in a session is
  paid less).
- **Each report starts a fresh conversation.** The Reports tab used to write
  into whatever Ask AI chat was open, so a new report inherited the old
  chat's tool calls and notes (one repeated an earlier chat's batched code
  lookups and its stale "the list exceeded the query length" note). Write it
  now sends no earlier messages; the old chat stays on screen above a divider.
- **Capped incomes read "$250,000 or more".** The Census caps a ZIP's median
  household income and stores the cap as 250,001, which a report printed as
  "$250,001" for Southlake (76092). The Demographics tab, Insights and Ask AI
  now say "$250,000+", and an area average that includes a capped ZIP says it
  is a floor.
- **The live dashboard audit's report scenario records which brief is
  live**: whether the deployed report brief checks codes against the lookup's
  echo, and how many earlier chat messages a report sends. Its neighbor ring
  steps still time out (no ZIP is selected after a city search); a first
  attempt to click 76117 before them hung the run and was taken out.
- **City searches keep ZIPs with no official centre.** A ZIP that Census
  maps do not place, such as a PO-box ZIP like 76199 in Fort Worth, stays
  in the area rather than being treated as a stray. A few mistyped ZIPs on
  listings stay too (26109, 75179 and 76100 in a Fort Worth search), which
  is the price of never dropping real ones.
- **Doctor fee and facility fee are shown apart.** A procedure done in a
  surgery center is billed twice: the physician's professional fee and the
  center's facility fee. The blended average mixed them (colonoscopy with
  biopsy, 45380, read $236 while the doctor's own fee was about $103). The
  Procedures tab's code list now has Doctor fee and Facility fee columns, the
  Excel download adds both averages and both estimated totals, and Ask AI and
  reports quote the clinician's fee for what a physician is paid.
- **A pasted code list reaches Ask AI whole.** The assistant's procedure
  lookup cut its search text at 80 characters, about 13 codes, so a 46-code
  list arrived chopped mid-code and the AI split it into chunks, then
  misreported which codes it had asked for. A list of up to 100 codes now
  goes through in one call per source, and the result echoes the codes
  requested, those with rows and those without, so the AI checks gaps against
  that list. A code list sent to a hospital source is refused with advice to
  search by words, since hospitals report payment groups.
- **Competitor lists in Ask AI and reports are now complete.** The lookup
  used to load every listing nearby, stop at 4,000 per table and only then
  pick the specialty, so around Fort Worth it named 9 GI organizations and
  no gastroenterologist, and a 25-mile search that timed out read as "none
  found". It now asks only for the specialty's codes, covers a radius or
  every ZIP on the map, lists practices and surgery centers separately from
  individual clinicians with counts per ZIP, and says when a lookup was
  incomplete instead of calling the area empty.
- **Medicaid amounts per claim come with a warning.** A Medicaid claim line
  can carry several units, so paid per claim line is not a price per
  service. Where it runs more than three times Medicare's local average for
  the same code (an ECG showed $205.76 per claim line against about $10),
  the AI, the code-list view and the Excel file flag it as unreliable.

- **Reports cover the whole map and everything you ask.** Four fixes after
  a Haltom City report came back thin. Clicking one ZIP to see its numbers
  no longer shrinks the AI's area to that ZIP; the search and every neighbor
  ring always count, and the Report builder now says "N ZIPs on the map".
  The Focus box takes 2,000 characters with a counter (it silently kept only
  the first 400, which dropped half of that request). Procedures are read
  across the map's ZIPs instead of within 10 miles, and a pasted list of
  codes is reported code by code, naming the ones with no data. Reports gain
  a Medicare population section: the Medicare-eligible age bands (60-64, then
  65-69 up to 85 and over) and the Health tab's county Medicare figures
  (traditional vs Medicare Advantage enrollment, ER visits, hospital stays,
  readmissions, nursing facility, home health and hospice use). The live
  area-profile check prints both.

- **The live dashboard audit can run one diagnostic on its own.** Its new
  `only: report-context` option searches "haltom city, tx", adds two
  neighbor rings, presses Write it on the Reports tab and records which ZIPs
  the request tells the AI are on the map. It was added after a Haltom City
  report covered 8 ZIPs while the map held many more.

### 2026-10-21

- **Download all for a code list.** With codes pasted into the Procedures
  tab, a Download all (Excel) button saves one spreadsheet: notes, Medicare
  by code, by clinician (everyone, not just the top 200) and every raw row,
  Medicaid by code and by row, totals by ZIP, and the hospital outpatient and
  inpatient payment groups at the nearest hospitals that match your codes'
  topics (GI codes bring the Upper, Lower and Complex GI groups and the GI
  inpatient groups, for example). Hospitals report payment groups rather
  than CPT codes, so the hospital toggles now say why a code list shows
  Medicare clinicians and Medicaid. Copy as CSV still copies the view on
  screen.

- **City searches no longer pull in far-off ZIPs.** A few mis-addressed
  listings used to drag distant ZIPs onto the map: "Fort Worth, TX" brought
  in an Austin ZIP, one in West Virginia and Stephenville, and they flowed
  into Demographics, Health, Procedures and the AI's area (Austin's ZIP was
  the third busiest in a Fort Worth code list). Most were mistyped ZIPs on
  listings that really are in Fort Worth. A ZIP with under 1% of the
  listings whose official centre lies more than 25 miles from every main ZIP
  of the search is now kept out of Demographics, Health, Procedures and the
  AI's area; the listings stay on the map where their addresses are, and
  only listings that are themselves far away are removed. The map says
  which. ZIP and state searches are unchanged, and searches of several
  cities keep each city whole.

- **Paste a list of codes into the Procedures tab.** Type or paste two or
  more CPT or HCPCS codes into the Procedures search box (commas, spaces or a
  column straight from a spreadsheet) and the tab switches to a code list for
  every ZIP on the map: by code (Medicare billers, patients, services, office
  vs facility, average allowed and paid, estimated Medicare paid, then
  Medicaid claim lines and paid), by clinician (who bills them, ranked by
  estimated Medicare paid) and by ZIP, each with a Copy as CSV button. Codes
  with no rows are named with the reason. It loads only those codes, so it is
  quicker than the full procedures load. A single code or a word works as
  before.
- **The live dashboard audit now tries a code list.** It searches Fort
  Worth, pastes a GI practice's 46 codes into the Procedures tab and records
  each view, its timing and every request.

- **Procedure codes around a ZIP, as a spreadsheet.** A new manual job
  pulls any list of CPT or HCPCS codes within a chosen radius of a ZIP:
  traditional Medicare by clinician (patients, services, average allowed
  and paid, office or facility), Medicaid by ZIP and specialty, and the
  gastrointestinal and endoscopy payment groups at nearby hospitals. It
  reads only and leaves its CSVs on the run. First used for a GI code set
  around Haltom City and Fort Worth.

### 2026-10-20

- **Longer reports, with a health section.** Reports now run to about
  1,200 words instead of 450. Writing that much at once would hit the
  server's time limit, so the AI writes a report in two or three parts
  and they join into one document card (it says "the rest is on its way"
  until the last part lands). Every report also gets a "Health of the
  area" section from the CDC health survey on the Health tab: the
  measures behind the specialty's need score first, then diabetes,
  obesity, high blood pressure, depression, heart disease and COPD, each
  as a share of adults and an estimated number of adults for the area.
  Memos asked for in chat stay short.
- **Ask AI and reports look at the whole area, not one ZIP.** A new
  area profile reads every ZIP loaded on the map (the search plus any
  neighbor rings). When the map holds fewer than 8, the nearest ZIPs are
  added and named. It returns people, households, income, poverty, age,
  insurance coverage, education and population change; every CDC PLACES
  health survey measure as a share of adults and an estimated count; and
  Medicare and Medicaid procedure totals and top codes. Each comes as
  area totals plus a line per ZIP, so an answer can say which neighbor is
  oldest, least insured or busiest. Market questions and every report now
  use it, and reports gain an "Area profile" section. A failed read is
  reported as incomplete, never as zero. The procedures tool can also
  search the map's ZIPs instead of a radius.
- **Procedures on the Market tab.** The Insights view that the portal's
  Market tab opens on now has a "Procedures and reimbursement" card for the
  specialty in focus: how many of its clinicians on the map billed
  traditional Medicare, their services, about what Medicare paid, the top
  five codes with patients and average payment, and a Medicaid line where
  Medicaid pays that specialty here, with links to the full Procedures tab
  and to Ask AI. Clinicians are matched by their own NPI and specialty code,
  the same definition the map and the scores use.
- **Ask AI and reports can read procedure data.** The assistant used to
  say ProviderPulse had no procedure volumes or reimbursement. It now has a
  procedures tool over the same four sources as the Procedures tab (Medicare
  clinicians, Medicaid, Medicare hospital outpatient and inpatient), so it
  can answer "what do gastroenterologists bill within 10 miles of 76104 and
  what does Medicare pay?" with real codes, patients, services and average
  payments (43239, 2,762 patients, $60.65 average Medicare payment), and it
  carries each source's limits (traditional Medicare only, small counts
  withheld). Reports now include a "Procedures and reimbursement" section.
  Commercial insurance rates are still not available.
- **Why Fort Worth shows no Medicaid deliveries under 59400.** Texas
  Medicaid does not bill the global delivery codes (59400, 59510, 59610) at
  all. Providers bill the parts separately: 59409 (vaginal delivery only,
  28,202 claim lines statewide in 2024), 59514 (cesarean delivery only),
  59430 (postpartum care) and 59025 (fetal non-stress test). In Fort Worth's 58
  ZIPs that is 627 claim lines for 59409, 70 for 59514 and 1,273 for 59430.
  Those are floors: HHS withholds any provider, code and month with fewer
  than 12 patients, and most obstetricians deliver fewer than 12 Medicaid
  babies a month, so much of the volume never reaches the public file.
  Nationally only 32 states bill 59400 at all (15,083 claim lines in 2024). Search those
  codes, or "delivery" or "postpartum" (now understood too), to see Texas
  deliveries. A new read-only probe job
  looks codes up in HHS's raw file.
- **The demographics tab leads with numbers.** Every box now shows a count
  first (52,966 insured, 3,490 uninsured, 13,050 households at $100k or
  more, 20,000 adults with a bachelor's degree) with its share in small
  type underneath, and the charts count people and households instead of
  percentages; hovering a bar shows its share.
- **One market dashboard instead of two modes.** The My market / Explore
  switch is gone. A provider's dashboard opens on their own ZIP and
  specialty as before, and searching anywhere else now happens on the same
  screen: the Insights tab keeps showing where they stand in their
  specialty for whatever area is scored, and a *My market* button in the
  top bar brings them back. A specialty picked in the filters now carries
  over to the next search instead of the map quietly showing everything
  under a filter that still named one specialty.
- **The procedures search understands the words clinicians use.** CMS
  writes its own plain-language descriptions, so a colonoscopy reads
  "Biopsy of large bowel using a flexible endoscope" and searching
  "colonoscopy" found almost nothing, although Fort Worth gastroenterologists
  bill thousands of them to Medicare. Common words (colonoscopy, EGD, ERCP,
  Pap smear, mammogram, pregnancy ultrasound, delivery, echo, EKG, knee
  replacement and others) now reach CMS's wording, and every one is tested
  against CMS's real descriptions.
- **One search covers every procedure source.** Searching in any source now
  adds a line saying how many matching codes the other sources hold for the
  same area (Medicare clinicians, hospital outpatient, hospital inpatient,
  Medicaid), and one click switches source with the search kept. Medicaid
  now loads 50 ZIPs per request, so a state search no longer fails.
- **An empty search says why.** Traditional Medicare covers people 65 and
  older, and CMS drops any code a clinician billed for fewer than 11
  Medicare patients, so pregnancy care barely appears there: Fort Worth has
  no Medicare rows for deliveries or pregnancy ultrasounds, while Medicaid
  holds thousands of ultrasound claims. The panel now says this, and notes
  that hospital sources list payment groups rather than CPT codes.
- **A check for missing procedure data.** A manual, read-only job replays
  the Medicare procedures panel for a city and compares what it loads with
  the table itself and with CMS's own file. For Fort Worth the panel loaded
  every row the table holds (266 OB-GYN rows from 57 clinicians, all the GI
  codes), and the table matches CMS's 2024 release exactly.
- **The dashboard's address follows the search.** After each search the
  link names the area and specialty, so a refresh, a bookmark or a shared
  link reopens the same view, and the browser's Back button returns to the
  previous search. Bordering ZIPs added on top are not part of the link.
- **Explore searches by city or state show every provider again.** A live
  audit of the dashboard found that searching a city ("Collierville, TN",
  "Memphis") or a state ("RI") loaded organizations only: the individual
  clinician and secondary-address tables had no city or state index, timed
  out, and the map said "Loaded" anyway (Collierville showed 221 listings
  against 988 for its ZIP). Migration 039 adds those indexes. When part of
  the directory does not answer, a notice on the map now says what is
  missing, and very large areas stop at 25,000 listings per table with a
  note instead of paging without end.
- **The Medicare procedures panel no longer hammers the database on large
  areas.** For a state it asked for every ZIP at once, timed out, and then
  retried without end because it read the error as data. It now asks ten
  ZIPs at a time, stops on an error and says what did not load.
- **Health measures load for large areas.** The Health tab asked CDC for a
  whole state's ZIPs in one request (1,381 for Texas), which the browser
  refused. It now asks 100 ZIPs at a time and notes any group that did not
  answer.
- **City scores anchor on the city itself.** A city search also picks up
  listings filed under the same city name elsewhere, and the score could
  land on one of those ZIPs ("Memphis" was scored on 37066, Gallatin). The
  anchor is now the most populous ZIP among those holding at least 1% of
  the listings on the map.
- **ZIP outlines for big states retry once.** Texas's outline file is large
  and its download was seen cutting off, leaving nothing to click; the map
  now tries a second time.
- **A live audit of the dashboard.** A manual, read-only job drives the
  deployed dashboard through every kind of search and tab, plus a
  provider's home with a stand-in profile, and reports what failed or ran
  slow.

### 2026-10-13

- **Competition and patient search no longer show "none nearby" by
  mistake.** Searching an area for a specialty asked the database for every
  listing in a map box, and with no location index on the two main provider
  tables that query ran past the database's 3-second limit. The page read
  the failure as zero results, so the portal's Competition tab showed no
  primary care doctors within any distance of 38017. Migration 038 adds the
  missing location indexes (applied; the same query now answers in under
  2 seconds with 980 primary care listings within 10 miles of 38017), and
  both pages now say when the directory did not answer instead of
  claiming there is nobody there.
- **A check for directory queries.** A manual, read-only job runs one query
  as the browser does and shows whether it returned nothing or failed.

### 2026-10-12

- **Hospital procedures now show the nearest hospitals.** The Medicare
  hospital outpatient and inpatient views came up empty for most ZIPs
  (Collierville, 38017, had none), because each hospital is listed only at
  the address it bills Medicare under, often a system's main campus. They
  now list hospitals within 25 miles of the area in view (50 if none),
  closest first, each with its distance (3,084 hospitals loaded, 2,977 of
  them placed on the map). A new read-only check job shows what the
  panel receives for any ZIP.

### 2026-10-11

- **Procedures now cover Medicaid and Medicare hospitals.** The Procedures
  tab has a switch: Medicare clinicians (what it showed before), Medicare
  hospital outpatient (by payment group), Medicare hospital inpatient (by
  diagnosis group) and Medicaid. Medicaid comes from the provider spending
  file HHS released in February 2026, newest year (2024), placed at each
  provider's ZIP and specialty in our directory, with claims, total paid and
  paid per claim. HHS withholds small cells (under 12 patients), and its
  monthly patient counts cannot be added into a head count, so the panel
  shows "patient-months" and says why. Junk rows in the source (malformed
  codes, impossible amounts) are dropped and counted, never shown. Private
  insurance has no public equivalent: insurers publish prices, not volumes.
  Loaded 2026-10-11: 3.1 million Medicaid rows covering $189B of 2024
  spending across 21,013 ZIPs, and 208,000 hospital rows from about 3,000
  hospitals.
- **Procedure data beyond Medicare Part B, step one.** A new manual,
  read-only job describes the files the Procedures panel will add: the
  Medicaid provider spending by procedure that HHS released in February
  2026, and Medicare's hospital outpatient and inpatient files. It records
  their columns, sizes and quirks so the importers are written against the
  real files. Nothing is loaded yet.
- **Insurance list cleanup.** A second read of the newly loaded plans found
  a few that slipped through review: "Banner|Aetna" in Arizona showed with a
  stray bar (now "Banner Aetna"), four entries were not plan names at all
  (a reinsurer, a counseling program, a placeholder and an unrecognisable
  legal name) and five plans appeared twice under slightly different names
  in one state (CDPHP, The Health Plan of West Virginia, Baylor Scott &
  White, Fallon Health, HealthPartners). Migration 035 fixes them; anyone
  who already picked a renamed plan keeps it under the new name. (Its first
  version failed harmlessly in the Supabase SQL editor and changed nothing;
  it now runs as one block, and is applied.)
- **Which new insurance plans were already listed.** A read-only query,
  `supabase/queries/034_overlaps.sql`, lists the plans from the October
  insurance load whose name was already in that state's list under another
  type (mostly Medicare Advantage brands), so the load left them as they
  were.
- **Mental health searches no longer suggest neurologists.** The national
  registry files psychiatrists and neurologists under one board, "Psychiatry
  & Neurology", so the care navigator's search for a psychiatrist also
  returned neurologists (about a quarter of results in a live check), and a
  neurology search returned psychiatrists. Those results are now dropped
  before the navigator sees them, and the search widens to nearby ZIPs when
  too few remain.
- **Checking the registry search terms.** A new manual, read-only job sends
  every specialty's registry search term to the live NPPES API, the way the
  care navigator does, and records how many providers come back and whether
  they really practise that specialty. First run: all 44 terms pass,
  including the 11 categories added in October, which could not be checked
  when they were written.
- **Insurance plan list approved.** The review removed carriers that are
  not medical plans (Reliance Standard Life, Nippon Life, State Farm, and
  TennCare's dental and pharmacy managers) and merged duplicate names, so
  each plan appears once per state under the name on the member card: state
  suffixes are gone ("Molina Healthcare of Texas" is "Molina Healthcare"),
  Medicaid plans read UnitedHealthcare Community Plan, Aetna Better Health,
  Humana Healthy Horizons and so on, and regional variants fold together
  (Partnership HealthPlan, WellSense, Kaiser Permanente). A migration
  generated from the approved list (390 new state plans: 150 commercial,
  33 marketplace-only, 207 Medicaid) is applied, so they are in every plan
  picker now; 271 more were already listed.
- **More insurance plans, step one.** A new manual, read-only job finds
  the official CMS files listing every company selling private, employer
  and marketplace health insurance in each state, and every Medicaid
  managed care plan, and records what they contain. The expanded plan list
  will be built from them, shown as card brand names, limited to insurers
  with at least 1,000 members in a state, and reviewed as a spreadsheet
  before it reaches the plan pickers. Medicare Advantage plans already load
  monthly from CMS. The first proposal covers 760 state plans (private,
  employer, marketplace and Medicaid managed care) and is out for review.
- **Health-need profiles for the new categories reviewed.** Hospice now
  weighs cognitive disability (dementia is its leading diagnosis), as does
  speech therapy; care coordination is driven by social need (no insurance,
  food insecurity, no reliable transport, diabetes) instead of frailty.
  Nursing and Physician assistant are no longer scored as markets, since
  nurses are employed and most PAs already count toward primary care; both
  stay fully searchable. The model now scores 40 categories. The national
  benchmarks were rebuilt so the three new measures have national
  percentiles (food insecurity and transport are published for about
  24,000 of 30,000 areas; elsewhere those parts are left out, never
  guessed).
- **The old six provider groups are retired.** The opportunity panels no
  longer score Primary care, Specialty, Surgical, Dental and Behavioral as
  broad groups (their national rates were counted from organizations only
  and understated supply). Everything now comes from the per-specialty
  model: Insights shows where a provider's own specialty stands, the
  biggest openings among specialties already present, and which ones have
  no listing nearby; the pitch page lists the six strongest openings and how
  many specialties are absent. Clinician counts follow each listing's
  official classification, and the federal shortage score used for each
  specialty is chosen per specialty. No keyword-based classifier is left.
- **Market scores count providers by their official code.** The market
  model, the AI assistant's provider lookups, the national benchmark job
  and the (parked) demand trainer now decide a listing's specialty from its
  NUCC code through the approved table, the same way patient search does.
  The model now scores 42 categories: the 33 it scored before (speech
  therapy under its new name) and nine of the new ones, each with a
  provisional health-need profile. Hospital-based clinicians and Other
  health services stay searchable but are not scored.
- **National benchmarks rebuilt by code.** The "Build market benchmarks"
  job reran on all 9 million listings, so every scored category, new ones
  included, is compared against a national rate counted the same way as
  the local one (for example primary care 4.78 listings per 1,000 adults,
  orthopedics 0.42 now that general surgeons count under General surgery).

### 2026-10-09

- **Patient search finds providers by their official code.** Picking or
  typing a specialty now finds every listing whose NUCC code belongs to it,
  per the approved table, instead of matching words in the taxonomy name.
  Eleven new categories are searchable (among them Hearing & audiology,
  Behavior therapy (ABA), Nursing, Physician assistant and General surgery),
  and "Speech & hearing" is now "Speech & language therapy". The same
  change covers the provider portal's Competition tab and the dashboard's
  specialty filter. Typed searches match whole words: "primary care doctor"
  works as before, "hearing" now finds audiologists instead of ear, nose
  and throat doctors, "knee surgery" stays with orthopedics, and generic
  words such as "physician" or "hospital" go to the AI helper rather than a
  wrong category. Market scores still use the previous 33 categories until
  their benchmarks are rebuilt on codes.
- **Patient specialties by official code approved.** The reviewed table
  is now the record of which search category each code belongs to, and a
  test fails if any visible clinician code is left without one. Patient
  search switches over in the next step, together with a fix so that
  typing "hearing" no longer lands on Ear, nose & throat.
- **Patient specialties by official code: proposal ready for review.** A
  draft assigns every one of the 883 NUCC codes to patient search
  categories, so that every visible individual clinician can be found
  (today about 3.3 million listings belong to no category). It keeps the
  existing categories, splits hearing out of speech therapy, and adds
  eleven, including Behavior therapy (ABA), Nursing, Physician assistant,
  Care coordination, Hospital-based clinicians and General surgery. 45
  codes are flagged for a decision. Patient search does not change until
  the proposal is approved.
- **The map now groups providers by their official classification.** Dots
  are colored by the NUCC grouping of each listing's own taxonomy code,
  read from the code rather than guessed from the name: vivid colors for
  individual clinicians, muted ones for organizations. The map key lists
  every grouping in view with a count and a checkbox to hide or show it.
  Popups and tooltips show the full path (for example Ambulatory Health
  Care Facilities › Clinic/Center › Primary Care) and the code. Students
  are left off the map. A listing with a missing or unrecognized code is
  hidden and counted in the key rather than dropped into a catch-all
  group. Search by specialty and the market scores are unchanged for now;
  they move to codes in phase 3, after review.
- **Every listing now carries its official taxonomy code.** The backfill
  gave 10,175,696 of 10,175,703 listings their NUCC code from the September
  NPPES file (7 remain, all old labels with no exact NUCC match, listed for
  review), and the code columns are indexed. Nothing on the map or in search
  changes yet; the next step colors the map by the official NUCC groupings.
- **Procedures summary tried and dropped.** Shrinking the 4 GB Medicare
  procedures table into a ZIP-level summary turned out too slow and too heavy
  for the database's disk, and briefly broke the Procedures panel while it
  ran. It is cancelled and cleaned up (migration 033); the panel reads the
  original table again, exactly as before. The disk was grown to 18 GB, which
  makes room for the taxonomy backfill instead.
- **Ambiguous taxonomy names get their general code.** Listings whose name
  NUCC uses for two codes (Pharmacist, Psychologist, Podiatrist, Clinical
  Neuropsychologist, Military Hospital) get the general code from a short
  reviewed list, rather than being left without one.
- **Database size report.** A new manual, read-only job lists where the
  database's disk goes (each table's data and indexes, dead rows left by
  updates, unused indexes, write-ahead log), so decisions about compacting
  or growing the disk start from numbers.
### 2026-10-08

- **Official taxonomy codes, phase 1 of 3.** Listings are moving from
  keyword-based groups to the official NUCC classification. This step adds
  the groundwork only; the map and search behave exactly as before. A
  `taxonomy_map` table holds every NUCC code with its official grouping,
  classification and specialization, the matching Medicare specialty, and
  whether it shows on the map (students are hidden). Every listing gets a
  `taxonomy_code` taken from NPPES by NPI, through a new manual job that
  first checks there is enough database disk for the rewrite (tables,
  staging and write-ahead log). Anything it
  cannot place goes to an exceptions file with a reason, never into a
  default group. New hourly backfill rows get their code too. Next:
  phase 2 colors the map by the official groupings, and phase 3 rebuilds
  patient specialty search on codes after a review of every assignment.
Newest first. Every change pushed to `main` gets an entry here.

### 2026-10-06
- **Taxonomy inventory.** First run: 909 distinct taxonomy names over
  about 10.2 million listings, 893 of them official NUCC names. A new manual job records every taxonomy name the
  directory stores, how many listings carry it, and the official NUCC code
  list, so naming and grouping can be reviewed against the real data. The
  directory itself stores names only, not NUCC codes.
- **Security fix applied: migration 028.** The first schema snapshot showed
  that two tables left over from the retired v1 site, `access_requests`
  (names, emails, organizations) and `access_codes` (emails and access
  codes), could be read by anyone with the site's public key. Nothing uses
  them any more. 028 removes the public rules and privileges and keeps the
  rows. It is applied, and the next snapshot confirmed the public access is
  gone. The snapshot also confirmed migration 016 is applied and found three
  CMS tables made in the dashboard that are now documented.
- **The database structure is now kept in git.** Supabase doesn't save SQL
  run in its editor, and the core tables were made by clicking in the
  dashboard, so nothing recorded them. A new weekly job dumps the live
  structure (tables, indexes, security policies, grants; never data) to
  `supabase/schema/public.sql` and commits only when it changed. It refuses
  to write a dump that looks incomplete or contains a credential. Needs the
  GitHub secret `SUPABASE_DB_URL`. For a one-off copy without the secret,
  `supabase/schema-snapshot.sql` is a read-only query for the SQL editor.
  The migrations README now lists all 27 files with their status.
- **Census signals and SAHIE are live.** Migrations 026 and 027 are applied
  and both imports ran. ZIP 38017 now shows growth since 2019 (+3.2%),
  disability (9.4%), coverage by type (employer 72.3%, individual 16.1%,
  TRICARE 2.8%, VA 1.8%) and seniors living alone (22.5% of people 65+).
  Its county, Shelby, reads 12.6% uninsured under 65 (SAHIE 2024, plus or
  minus 0.8). That is higher than the ZIP's own 6.2% because it covers a
  whole county and only people under 65.
- **County uninsured rate from Census SAHIE.** Insights now shows the
  uninsured rate for people under 65 in the county where most of the ZIP's
  homes are, with its margin of error and year. SAHIE is the Census Bureau's
  model-based estimate, which blends survey and administrative records and is
  steadier than survey data alone for small counties. To switch it on, apply
  migration 027 and run "Import Census SAHIE" once.
- **More Census signals by ZIP.** The Census detail block on the Demographics
  tab now also shows population change over five years, the share of people
  with a disability, employer, individual-purchase, TRICARE and VA insurance,
  and the share of people 65 and over who live alone. Insurance types overlap,
  so those shares are not meant to add up. A signal is only shown when every
  ZIP in view has it, and a five-year change above 50% is hidden because it
  usually means the ZIP's boundary changed in 2020. To switch it on, apply
  migration 026 and run "Import Census ACS detail" again.
- **Learned demand model parked; health need stays hand-weighted.** The
  reworked model's dry run found no specialty where population (age, income,
  insurance, education, CDC health measures) predicts Medicare use beyond what
  local supply already explains. Supply and urbanity alone explained 40 to 78
  percent of the variation; population added under 3 points, and the one
  near-pass (eye care) had diabetes pointing the wrong way. This is the
  well-known pattern that Medicare use follows where doctors are. Health need
  keeps its CDC-and-age score, the training workflow is now manual only, and
  migration 025 does not need to be applied.
- **Demand model reworked before switching it on.** The first training run
  showed the model mostly learning where doctors cluster, not where patients
  need care: older and sicker areas came out as low demand, because Medicare
  counts patients where the doctor practises and people travel to hubs. Each
  training area is now a county plus everything within 25 miles; local supply
  and urbanity are accounted for during training and held at average when
  scoring; a model must add accuracy beyond supply alone; and a specialty's
  own conditions must push demand the right way (more heart disease cannot
  mean less cardiology). The kidney measure, which has no data, no longer
  knocks out Kidney and Urology. Nothing is live yet: run "Train demand
  model" as a dry run again first.

### 2026-10-05
- **CMS file lookup fixed for both Medicare jobs.** The CMS data catalog now
  adds a release date to the end of dataset titles, so the lookup for the
  Medicare claims file found nothing and the first demand-model training run
  stopped. Titles are now matched without that date, which also keeps the
  monthly Medicare activity import working. "Train demand model" also accepts
  a direct link to the file as a fallback.
- **A learned demand model.** For each specialty, a model now learns how many
  Medicare patients its doctors actually see per 1,000 Medicare enrollees in a
  county, from real CMS claims, and what about the local population predicts
  that: age, income, poverty, insurance, education and the CDC health measures
  for that specialty. It is tested on whole states it never saw, and only
  specialties that pass replace the hand-weighted "health need" factor. Where
  it is used, Insights says "learned from Medicare use", shows the expected
  patients per 1,000 enrollees and the three inputs that drove it, and notes
  that it only sees traditional Medicare. Children's care, OB-GYN and dental
  are never trained this way. To switch it on, apply migration 025, then run
  "Train demand model" (use the dry run first to read each specialty's score).
- **Census insurance import fixed.** The first run skipped Medicare and
  Medicaid because the Census does not publish the detailed Medicare table for
  ZIPs in the 2024 release. The import now falls back to the Census's collapsed
  tables and keeps whichever figures it finds instead of dropping all three.

### 2026-10-01
- **Insurance from the Census, including Medicare and Medicaid.** The Census
  detail block now shows how many people are uninsured, on Medicare and on
  Medicaid, each with its share, from the American Community Survey. The
  Uninsured and Insured Rate boxes at the top use the Census's own uninsured
  count when it covers everything in view, instead of subtracting the older
  insured figure from total population. Medicare and Medicaid overlap (people
  with both appear in each), so the two must not be added. To switch it on,
  apply migration 024, then run "Import Census ACS detail" again.
- **Demographics tab trimmed.** The two older charts that the Census detail
  now covers better (age distribution and household income, both capped at
  coarse bands) are gone. The insurance-rate charts by age, income and race
  stay, because the detailed Census data has no insurance figures.
- **The Census import needs a free API key.** The first runs failed because
  the Census refuses data requests without one ("Missing Key"). The workflow
  now checks for the `CENSUS_API_KEY` secret up front and says how to get one.
- **The Census import now explains and survives a bad API key.** The Census
  answers an invalid or not-yet-activated key with a web page rather than data,
  which made the first import run crash with a confusing error. It now prints
  what the Census said and retries without the key.
- **Detailed Census data by ZIP.** The Demographics tab has a new "Census
  detail" block: household income in eight bands up to $200k+ (the Census
  stores sixteen), median household income, poverty rate, the share of
  households at $100k and $200k and over, age by sex in 18 five-year bands,
  race and ethnicity, and education. For a selected ZIP it is exact; for an
  area it sums the ZIPs in view. The Census does not publish ZIP-level
  household income above $200,000, so there is no $200-500k split, and it
  does not publish insurance by income beyond $100k+, so the existing
  insurance-by-income chart is unchanged. To switch it on, apply migration
  023, then run "Import Census ACS detail" once.
- **Ability to pay uses the richer income.** Where the new data is loaded,
  the income half of that factor is median household income, the share of
  households at $100k and over, and low poverty, each ranked within the
  state. Scores for those ZIPs can move. Without the data it falls back to the
  share at $75k and over, as before, and the evidence line says which was used.

### 2026-09-30
- **Tidied the "Opportunity by specialty group" card on Insights.** It used to
  run the group names into their labels in one unstyled block. Each group now
  has its own row with a name, a bar for the score and a coloured label. The
  explanatory sentence lost its dash too.
- **"What if?" on Insights and in Ask AI.** Under the score breakdown, pick
  "1 more", "2 more" or "3 more" to see how the chosen specialty would score
  in this ZIP if that many clinicians opened at its centre: score, type,
  clinicians nearby, listings per 1,000 adults, room from competitors and
  access. Ask AI answers "what if I open here" the same way. Only supply
  changes; payer mix, practice size and capacity are not modelled, and the
  result says so. If you are signed in, your own listing is left out of "Now".
- **State benchmarks are live.** The benchmark build completed after migration 022 and wrote 114 rows, including a listings-per-1,000 figure for every state. Insights now compares a market with its own state's average.
- **Fixed the state benchmark build failing on save.** The first run computed
  every state's listings per 1,000 residents but the database refused to store
  them, because the table only allowed two kinds of row. Migration 022 widens
  it. Run it in the Supabase SQL editor, then re-run "Build market benchmarks".
- **The Ask AI assistant now checks its own numbers.** Every figure in an
  answer or a generated document has to come from a market lookup made in that
  conversation, or be a sum, difference, ratio or percent change shown beside
  the figures it comes from. An answer with an untraceable figure is sent back
  for one rewrite before you see it. A document that cannot be fixed is still
  issued, with the figures flagged on its card. Answers show "N figures checked
  against the data". Figures written as words ("two cardiologists") are not
  checked.
- **Assistant usage is now measured.** The function logs record, per step, how
  long each model call and lookup took, token counts, an estimated cost and how
  many figures failed the check. They never contain the question, the answer,
  a document or who asked.
- **Long assistant answers no longer time out.** Asking for a document
  (an expansion one-pager, for example) ended in "That took too long"
  whenever the assistant had spent its first seconds on lookups, because the
  write started with only about 11 seconds left. A model call now starts only
  when it has close to a full clock, and the step is handed back to continue
  with a fresh one otherwise. Documents are also asked to stay under 450
  words. If it still says it took too long, try a narrower question.
- **"Provider supply" now compares a market with its own state.** Insights
  used to compare listings per 1,000 residents with one hard-coded national
  figure (5.8) that counted organizations only, while the local number also
  counted individual clinicians, so nearly every market looked well
  supplied. The comparison is now this state's listings per 1,000 residents,
  built from the same tables and the same counting rule, and the text says
  which state ("42% below the TN average of 24.9"). The whole-area score
  (40% of it is this comparison) and its label change accordingly. If a
  state's benchmark has not been built, the comparison is left out and the
  score rests on payer mix and shortage, rather than assuming an average.
  **Run the "Build market benchmarks" workflow once to create the state
  figures** (it is the same job as before and reads the same tables).
- **Patient sign-up is now closed by default.** It previously stayed open
  unless `PATIENT_SIGNUP_ENABLED` was set to `false`, contrary to the docs,
  so an unset variable allowed health information to be collected before the
  Supabase BAA. It now opens only when the variable is exactly `true`, the
  same rule the document endpoints use. Sign-in for existing accounts and
  provider registration are unaffected, and the sign-up form tells visitors
  they can still search for care without an account.
- **Neighboring ZIPs fixed.** "Add Neighbors" on the dashboard now adds
  only ZIPs that share a border with the selected one, instead of every ZIP
  whose bounding box overlaps it. Clicking again adds the next ring out.
  A double click no longer ends in a false "No neighboring ZIPs found", and
  when every bordering ZIP is already loaded it says so. Area totals now
  cover every ZIP loaded, not just the latest ring.
- **Filters survive loading neighbors.** A specialty or taxonomy filter
  used to reset to "everything" when neighboring ZIPs loaded. It now stays;
  taxonomies that appear for the first time join it only if they match the
  chosen specialty, and every new taxonomy gets its checkbox.

### 2026-09-29
- **Reports runs on the assistant.** The Reports tab is now a builder:
  choose a market memo, expansion one-pager or client pitch, the specialty,
  ZIPs to compare, the audience and a focus question, and the assistant
  writes it from the market model. Documents collect in the tab for copy,
  download and print. The old single-shot report writer, which only saw
  clinics loaded in the browser, is retired.
- Documented that the Anthropic API key belongs to the project's own
  account, separate from personal accounts.
- **Market assistant.** Ask AI on the dashboard is rebuilt as a
  conversational assistant that uses the market model, compares ZIPs,
  finds nearby providers, moves the map, and writes memos, one-pagers and
  client pitches you can copy, download or print. It replaces the old
  single-question chat and the separate Memo button, which only saw the
  clinics loaded in the browser. The functions now carry one dependency,
  Anthropic's SDK, which Netlify installs on deploy.
- The map's zoom buttons no longer sit under the dashboard sidebar.
- **Engineering notes restored.** The project's `CLAUDE.md` (architecture
  rules, security boundaries, data gotchas, incident history) is back in the
  repo, updated for this week's changes. Secrets and local machine details
  were left out, since the repo is public.
- **National benchmarks built.** The first full run wrote benchmarks for 29
  health measures and all 33 specialties, so the Insights tab now compares
  each specialty against its own national rate. The builder's log
  undercounted rows read (a race between parallel workers); the saved
  benchmarks were unaffected, and the count and its sanity floor are fixed.
- **Market opportunity model.** The Insights tab now classifies all 33
  specialties with a score, archetype, strategy, confidence, reasons and
  data notes (see [above](#the-market-opportunity-model)). Adds
  `market_benchmarks` (migration 021), `scripts/build-market-benchmarks.mjs`
  and the quarterly `market-benchmarks.yml` job. The benchmark builder
  counts specialties by paging through the provider tables on their NPI
  index, after a first version timed out on unindexed text searches.
- **Market dashboard redesign.** My market and Explore modes, Insights
  first, collapsible filters with a specialty picker, six-group map colors
  with a key, a lighter map style, and a layout matching the portal.
  Staff demo access through `STAFF_EMAILS`.
- **Provider portal.** New `/portal` with Overview, Appointments, My
  listing, Locations, Competition and Market. Providers can set the
  appointment time when confirming. The registration page became a pitch
  that sends signed-in providers to the portal.
- **Patient side redesign.** Search-first layout with a full-size map,
  5/10/25/50-mile radius, filters, detail sheets and an optional AI helper.
- **Medicare credentials on detail sheets.** Fixed "Credential lookup is
  unavailable" (a client timeout shorter than the server's, and CMS errors
  being cached as misses). Organizations are now recognized from the
  NPPES enumeration type rather than the table a row came from.

### 2026-09-28
- **Patient and provider sides split.** Patients get a request-to-book
  flow; the dashboard became provider-only; roles are checked against
  `provider_profiles`, never user-editable metadata.
- **Full audit.** Security and correctness fixes across functions,
  frontend and migrations (escaping, auth on AI endpoints, input
  validation, 1,000-row paging, briefing access). Removed the dead
  `map.html`.
- **CI.** Added `tests.yml`, running on every pull request and push to main.

### 2026-09-17
- **Google geocoding.** Consolidated three copies of the geocoding chain
  into `lib/geocode.js`, with Google as the primary geocoder and Nominatim
  as fallback.
- A 3D Google Maps view was added to the dashboard and reverted the same
  day.

### 2026-09-16
- **Map tiles.** Moved from CARTO to Esri Canvas, then to MapTiler.

### 2026-08-19
- **Medicare Advantage payers.** Monthly import of MA plan brands per state
  from CMS.
- **ZIP-level Medicare mix.** Added the HUD ZIP-county crosswalk and used
  it to make the Medicare mix ZIP-level.

## License

All Rights Reserved; see [LICENSE](LICENSE). The source is public for
portfolio and evaluation purposes; reuse requires permission.
