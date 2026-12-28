# Supabase migrations

Supabase keeps no history of SQL run in its editor. **This folder, plus the
schema snapshot, is the only record of the database's structure.** If SQL
is run anywhere else, save it here as the next numbered file first.

## Two records, and why both exist

| Record | What it is | How it's kept |
|---|---|---|
| `supabase/migrations/NNN_*.sql` | every change since the start, in order, with the reasoning in comments | written with each change, by hand |
| `supabase/schema/public.sql` | what the live database actually is today, including the core tables made by clicking in the dashboard | the **Schema snapshot** GitHub Action dumps it weekly (Mondays) and commits it only when something changed |

The core tables (`clinics`, `demographics_raw`, `hpsa_designations`,
`provider_profiles`, `provider_insurance`, `patient_profiles`, `audit_log`,
`access_requests`, `access_codes`, and the CMS tables `cms_county_utilization`,
`cms_procedures_full`, `cms_zip_procedures`) were created in the dashboard and have no migration file.
The snapshot is their record. A snapshot commit that no migration explains
means someone changed the database by hand: write the matching migration.

Setting the snapshot up needs one GitHub secret, `SUPABASE_DB_URL`: in
Supabase, click **Connect**, choose **Session pooler**, copy the string, put
the database password in it, and save it under GitHub, Settings, Secrets and
variables, Actions. (The "Direct connection" string will not work: GitHub's
runners have no IPv6.) Without the secret, `supabase/schema-snapshot.sql` is
a read-only query that produces the same record from the SQL editor.

## How to run a migration

Supabase dashboard, **SQL Editor**, **New query**, paste the whole file,
**Run**. Files are written to be re-runnable (`if not exists`,
`drop policy if exists` before `create policy`). Some wrap their work in
`begin` / `commit`: run those as one execution.

## Order and status

Status as of 2026-10-06, checked against the first schema snapshot.

| # | File | What it adds | Status |
|---|---|---|---|
| 001 | `001_leie_exclusions.sql` | OIG exclusion list for registration screening | applied |
| 002 | `002_patient_documents.sql` | patient document upload and extracted facts (PHI) | **held back** until BAAs are in place, see below |
| 003 | `003_insurance_payers.sql` | insurance plans by state | applied |
| 004 | `004_provider_review_status.sql` | review flag for name-based exclusion matches | applied |
| 005 | `005_provider_availability.sql` | opening hours and appointment settings | applied |
| 006 | `006_provider_locations.sql` | one account, many practice sites | applied |
| 007 | `007_fix_location_verified.sql` | corrects 006's `verified` backfill | applied |
| 008 | `008_directory_audits.sql` | Medicare activity, audit runs, findings, demand log (RLS on, no policies, on purpose) | applied |
| 009 | `009_cdc_places.sql` | CDC PLACES health measures by ZIP | applied |
| 010 | `010_cdc_places_centroids.sql` | ZIP centroids on `cdc_places` | applied |
| 011 | `011_lock_provider_profiles_select.sql` | security fix: closes anon reads of provider profiles | applied |
| 012 | `012_fix_011_cmd_filter.sql` | makes 011's cleanup actually match | applied |
| 013 | `013_npi_zip_enrichment.sql` | `provider_individuals` and the enrichment queue | applied 2026-08-10 |
| 014 | `014_clinic_secondary_locations.sql` | secondary practice addresses (needs 013) | applied 2026-08-10 |
| 015 | `015_provider_individuals_affiliation.sql` | `affiliated_clinic_npi` | applied |
| 016 | `016_clinics_npi_unique.sql` | `unique(npi)` on `clinics` after a dedupe | applied (the snapshot shows `clinics_npi_unique`) |
| 017 | `017_cms_provider_cache.sql` | 90-day cache of CMS lookups | applied |
| 018 | `018_appointments.sql` | appointment requests and briefings | applied |
| 019 | `019_medicare_county_enrollment.sql` | Medicare enrollment by county | applied |
| 020 | `020_zip_county_crosswalk.sql` | HUD ZIP to county crosswalk | applied |
| 021 | `021_market_benchmarks.sql` | market model benchmarks | applied |
| 022 | `022_market_benchmarks_state_density.sql` | allows the `state_density` kind | applied |
| 023 | `023_census_acs_zcta.sql` | ACS 5-year detail by ZIP | applied |
| 024 | `024_census_acs_insurance.sql` | insurance columns on `census_acs_zcta` | applied |
| 025 | `025_demand_model.sql` | allows the `demand_model` kind | not applied, not needed while the demand model is parked |
| 026 | `026_census_acs_signals.sql` | growth and market signals on `census_acs_zcta` | applied 2026-10-06 |
| 027 | `027_sahie_county.sql` | Census SAHIE county uninsured estimates | applied 2026-10-06 |
| 028 | `028_lock_v1_access_tables.sql` | **security fix**: closes public reads of v1's `access_requests` and `access_codes` (names, emails, access codes) | applied 2026-10-06, confirmed by the snapshot |
| 029 | `029_taxonomy_codes.sql` | `taxonomy_map` table, and `taxonomy_code` / `taxonomy_code_source` on the three directory tables (nullable, no rewrite) | applied 2026-10-08; backfill applied 2026-10-09 |
| 030 | `030_taxonomy_code_indexes.sql` | indexes on `taxonomy_code`, built concurrently (no begin/commit) | applied 2026-10-09 by the **Taxonomy code indexes** workflow (the SQL editor cannot run concurrent index builds) |
| 031 | `031_cms_procedures_by_zip.sql` | ZIP-level procedures summary | **abandoned, do not run** (too slow on this disk; see 033) |
| 032 | `032_drop_cms_procedures_full.sql` | would drop the per-provider procedures table | **abandoned, do not run**; the table stays |
| 033 | `033_abandon_procedures_summary.sql` | ends a stuck 031 build and drops `cms_procedures_by_zip`; `cms_procedures_full` untouched | written, **run now** |
| 034 | `034_insurance_payers_state_plans.sql` | 390 state insurance plans (commercial, marketplace, Medicaid managed care), generated by `scripts/build-payer-migration.mjs` from the approved proposal; safe to re-run | applied 2026-10-11 |
| 035 | `035_insurance_payers_cleanup.sql` | after 034: "Banner|Aetna" renamed, 4 non-plan names removed, 2 unclear names spelled out, 5 same-state duplicates merged; saved choices follow; safe to re-run | applied 2026-10-11 |
| 036 | `036_procedure_sources.sql` | `medicaid_procedures`, `medicare_hospital_procedures`, `procedure_codes` for the Procedures panel toggle; public read; filled by `procedure-tables.yml` | applied 2026-10-11, loaded the same day |
| 037 | `037_medicare_hospitals.sql` | `medicare_hospitals`: one row per hospital at its ZIP centre, so the Procedures panel lists hospitals within 25 miles; filled by `procedure-tables.yml` | applied and loaded 2026-10-12 |
| 038 | `038_geo_indexes.sql` | location indexes on `clinics` and `provider_individuals` (the map-box searches timed out without them); concurrent, run with `concurrent-indexes.yml` | applied 2026-10-13 by the workflow (74 MB + 215 MB, both valid) |
| 039 | `039_city_state_indexes.sql` | `(state, city)` and `(city)` indexes on `provider_individuals` and `clinic_secondary_locations` (Explore city and state searches timed out without them); concurrent, run with `concurrent-indexes.yml` | applied 2026-10-20 by the workflow, all four valid |
| 040 | `040_clinics_phone.sql` | `phone` column on `clinics` (organizations had none); filled from NPPES by `org-phone-backfill.yml`, which runs this file in apply mode | applied 2026-10-24 by the job's apply run (1,894,376 of 1,901,951 rows filled) |
| 041 | `041_listing_reports.sql` | `listing_reports`: one row per patient "report a wrong listing" tap (NPI, issue from a fixed list, time; no free text, user or IP); RLS on, no policies, service role only | applied 2026-10-25 by `apply-migration.yml` |
| 042 | `042_benchmark_care_type.sql` | allows kind `care_type` in `market_benchmarks` (organizations per facility type per 10,000 adults), keeping `demand_model`, which the live constraint already had | applied 2026-10-25 by `apply-migration.yml` |
| 043 | `043_column_grants.sql` | anon and authenticated lose INSERT/UPDATE/DELETE on `provider_profiles`, `provider_locations`, `appointment_requests` and get back only the columns the functions write; `trg_appointment_guard` enforces status transitions by party (a provider could clear their own review hold, a patient confirm their own request) | applied 2026-10-25 by `apply-migration.yml` |
| 044 | `044_provider_npis.sql` | `provider_npis` and `provider_npi_insurance` (one account, many NPIs), one-owner trigger across both listing tables, `appointment_requests.npi` with its guard, explicit service-role grants (incl. 041's table) | applied 2026-10-25 in the SQL editor; confirmed the same day: the public key gets permission denied (42501) on both new tables |
| 045 | `045_deaconess_midtown_pin.sql` | Deaconess Midtown Hospital's listings at 600 Mary St, Evansville moved from a point 3.5 miles west onto the hospital; one-shot data fix that refuses a second run | applied 2026-11-03 by `apply-migration.yml` |
| 046 | `046_medicare_procedures_zip.sql` | `medicare_procedures_zip`: `cms_procedures_full` summed per ZIP, specialty and code (4.1M rows), public read, filled by `procedure-summary.yml` in apply mode | applied 2026-11-04 by `apply-migration.yml` (public key reads, cannot write); loaded the same day by `procedure-summary.yml` apply: 4,128,906 rows, services match, 1,182 MB with its key, 62s |
| 047 | `047_fax_numbers.sql` | `fax` on `clinics` and `provider_individuals`, filled from the NPPES monthly file by `fax-backfill.yml`, which runs this file in apply mode | applied 2026-11-16 by the job's apply runs |
| 048 | `048_org_fax.sql` | `org_fax`, `org_fax_npi`, `org_fax_name` (fax of the organization a clinician bills through at the same address; always null on `clinics`) | applied 2026-11-16 by `fax-via-org.yml` apply (150,116 clinicians) |
| 049 | `049_access_e2sfca.sql` | `access_e2sfca`: drive-time E2SFCA access per ZIP and scored specialty, public read; market-score uses it where present | applied by `access-dry-run.yml` apply (Tennessee first, 2026-11-18) |
| 050 | `050_name_search_indexes.sql` | pg_trgm and trigram GIN indexes on `clinics.name` and `provider_individuals.name` for name search; concurrent, run with `concurrent-indexes.yml` | applied 2026-11-19 by `concurrent-indexes.yml` in 2.6 minutes, both valid (clinics 115 MB, individuals 265 MB) |
| 051 | `051_clinician_status.sql` | `clinician_status`: one row per NPI from CMS's Doctors and Clinicians file (graduation year, telehealth, practice sites, group PAC IDs); public read, written only by `dac-load.yml` | applied 2026-11-19 by `dac-load.yml` apply: 1,640,076 clinicians (CMS file released 2026-10-30) |
| 052 | `052_clinician_weight.sql` | `clinician_weight` (NPIs with a site weight below 1) and the `provider_individuals_weighted` view; public read, written only by `dac-load.yml` | applied 2026-11-19 by `dac-load.yml` apply: 1,273,119 clinicians with a weight below 1 |
| 053 | `053_listing_counts_zip.sql` | `listing_counts_zip`: listings per ZIP, code and table for market-score; public read, written only by `listing-counts.yml` | applied 2026-11-19 by `listing-counts.yml` apply: 1,883,409 rows, 9,548,758 listings |
| 054 | `054_zip_centres.sql` | `zip_centres` (Census Gazetteer centres and ACS adults for ZCTAs PLACES lacks) and the `zip_geo` view; public read, written only by `zip-centres.yml` | applied 2026-11-19 by `zip-centres.yml` apply: 775 ZCTAs with adults (Puerto Rico 132, 2.71M adults), Gazetteer 2025 |
| 055 | `055_county_preventable_stays.sql` | `county_preventable_stays` (County Health Rankings preventable hospital stays per county), public read, written only by `chr-preventable-stays.yml` | applied 2026-11-20 by `chr-preventable-stays.yml` apply: 3,069 counties, CHR 2025 release, median 2,743 per 100,000 |
| 056 | `056_clinician_medicare_address.sql` | Medicare address columns on `provider_individuals` (`address_source`, `address_checked`, `nppes_*`) and `clinician_medicare_sites`, public read; written only by `address-check.yml` apply | applied 2026-11-20 by `address-check.yml` apply: 138,150 clinicians shown at their Medicare address (115,647 with a pin), 1,002,333 other Medicare offices |
| 057 | `057_market_concentration.sql` | `market_concentration`: HHI by Medicare billing group per ZIP3 and specialty, public read; written only by `hhi-build.yml` | applied 2026-11-20 by `hhi-build.yml` apply: 16,938 cells |
| 058 | `058_drop_unused_indexes.sql` | Drops `provider_individuals_taxonomy_idx` and `npi_activity_refreshed_idx` (never used, about 140 MB) | applied 2026-11-22 by `apply-migration.yml` |
| 059 | Population-weighted ZIP centres from 2020 Census blocks (`zip_pop_centres`, public read); applied and loaded by `zip-pop-centres.yml` apply | applied 2026-11-23 (33,774 ZCTAs) |
| 060 | `060_callback_requests.sql` | `callback_requests`: a guest's name, 10-digit phone and time of day for a cleared claimed listing (no health details); RLS on, no policies, anon/authenticated revoked; written and read only by `callback-request.js` under the service role | applied 2026-12-14 by `apply-migration.yml` (RLS on, 0 policies, 0 anon/authenticated grants) |
| 061 | `061_zip_market_scores.sql` | `zip_market_scores`: market-score's answer per ZIP and scored specialty, for the dashboard's "Where should I open?" ranking; public read, written only by `zip-scores.yml` | applied 2026-12-14 by `zip-scores.yml` (`mode: apply`), which runs it before scoring |
| 062 | `062_zip_drive_minutes.sql` | `zip_drive_minutes`: car drive minutes between ZIP centres for pairs within 60 minutes, for the patient app's drive times; public read, written only by `access-dry-run.yml` apply (one origin state at a time) | applied by `access-dry-run.yml` (`mode: apply`), which runs it before loading; filled for all 50 states, DC and Puerto Rico on 2026-12-15 by `mode: pairs` |
| 063 | `063_product_events.sql` | `product_events`: anonymous product counters, one row per day, page, kind (view, step, error) and listed event name with a count; no user, session, IP or text. RLS on, no policies, anon and authenticated revoked; `product_events_add(date, jsonb)` adds a batch and only the service role may run it (UX plan 3.1) | applied 2026-12-15 by `apply-migration.yml` (table present, RLS on, 0 policies, 0 anon/authenticated grants, anon cannot run the function) |
| 064 | `064_listing_events.sql` | `listing_events`: profile views, call clicks and directions clicks per claimed listing (NPI), event and UTC day with a count; no user, session, IP or time of day. RLS on, no policies, anon and authenticated revoked; `listing_events_add(date, jsonb)` adds a batch and only the service role may run it | applied 2026-12-22 by `apply-migration.yml` |
| 065 | `065_booking_counts.sql` | `listing_events` also takes `booking_link_open` (booking link clicks); `listing_booked`: patients a practice says booked, one row per NPI and UTC day with a count from 0 to 50 and nothing else. RLS on, no policies, anon and authenticated revoked; `listing_booked_step(text, date, integer)` adds or takes back one and only the service role may run it; safe to re-run | **not yet applied** (choose it in `apply-migration.yml`; the site works without it and hides the booked button) |
| 066 | `066_medicare_assignment.sql` | `clinician_status.medicare_assignment`: `Y` accepts Medicare's approved amount as full payment, `M` may charge more, null unknown; one empty nullable column, safe to re-run, filled by `dac-load.yml` | applied by the user by 2026-12-23, and the December 4, 2026 Medicare file is loaded, so values show. The scratch database test was done outside this repository and passed: 066 run twice, the full load, a failed load rolling back, and public read-only rights |
| 067 | `067_listing_confirmations.sql` | `listing_confirmations`: the date a practice last pressed "These details are still right", one row per listing (own NPI, added NPI or location) with the account and NPI. RLS on, no policies, anon and authenticated revoked, so only `listing-confirm.js` sets a date; safe to re-run | applied by the user by 2026-12-23. The scratch database test was done outside this repository and passed: 067 run twice |
| 068 | `068_listing_name_changes.sql` | `listing_name_changes`: a new public name waiting for an admin, one row per listing. Closed to anon and authenticated. Also takes `org_name` out of 043's update grant on `provider_profiles` and adds a trigger that refuses the change, so an owner cannot rename a listing through the REST API and running 043 again cannot reopen it; safe to re-run | applied by the user by 2026-12-23, after the site that needs it. The scratch database test was done outside this repository and passed: 068 run twice, a direct rename attempt refused, and 043 run again without reopening it |
| 069 | `069_saved_specialists.sql` | `saved_specialists`: an account and an NPI it saved in the referral finder, nothing else. Closed to anon and authenticated, so only `my-specialists.js` reads and writes it; safe to re-run | applied by the user by 2026-12-23. The scratch database test was done outside this repository and passed: 069 run twice |
| 070 | `070_search_indexes.sql` | specialty-first location indexes on `clinics`, `provider_individuals` and `clinic_secondary_locations`, so a search reads one specialty's listings near a place instead of every listing at that latitude; concurrent, run with `concurrent-indexes.yml`, about 500 MB | applied 2026-12-26 by the workflow, all three valid. Visitors' searches of `clinics` do not use its index there: see 071 |
| 071 | `071_clinics_search_index.sql` | replaces `clinics_geo_idx` (038) with `clinics_geo_code_idx` (latitude, longitude, taxonomy_code), which visitors' searches do use well; concurrent, run with `concurrent-indexes.yml`; the old one goes only once the new one is valid. Running 038 again afterwards would bring the slow plan back | applied 2026-12-27 by the workflow: the new index is valid (95 MB), the old one is gone. As a visitor, heart care in Phoenix reads 381 pages, 12,900 before |
| 072 | `072_home_addresses.sql` | home addresses: a street is published only with evidence of a workplace. Private tables for the originals and the evidence, triggers that hide a row as it is saved, and the functions behind "This is my home address". Also closes the street column of `cms_procedures_full` and all of `cms_provider_cache` to visitors. Hides nothing already there until `address-rule.yml` runs with `apply`; undo with the same job | **not applied**: waiting for the owner. Parsed, but never run on any database |

Only 014 depends on another file (013). Everything else is creation order.

## Why 002 is held back

`002` creates storage for uploaded medical records, the most sensitive PHI
this system would hold. Do not run it in production until BAAs are in place
with **both** Supabase (Team plan or above) and Anthropic, on the API account
`doc-extract.js` uses, since document contents leave our infrastructure when
they are read. The code is gated behind `DOCUMENT_UPLOAD_ENABLED`, so the
feature stays dark either way. Running `002` in a dev project is fine.

## Adding an insurance plan

No code change needed. `state = null` means national, shown in every state.

```sql
insert into public.insurance_payers (name, state, category, sort_order)
values ('Some Regional Plan', 'TN', 'commercial', 60);
```

Plan names, Medicaid brands and Blue Cross licensees change. A missing plan
degrades gracefully (both forms offer "Other"), but a wrong name looks worse
than a missing one, so review the list before launch.
