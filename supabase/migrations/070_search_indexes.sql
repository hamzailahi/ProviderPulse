-- Specialty-first location indexes on the three listing tables.
--
-- Why (2026-12-26): a search asks for the listings of one specialty inside a
-- latitude/longitude box. The indexes from 038 are on (latitude, longitude)
-- only, so the database walks every listing in the country between two
-- latitudes, then opens the row of every listing in the box, all specialties,
-- to check its code. In a large city that is tens of thousands of rows for a
-- few hundred answers, read from disk when they are not in memory: heart
-- clinics near 76117 and orthopedics near 33604 ran past the public role's
-- 3-second limit on the first try and answered in under a second on the next.
--
-- With the specialty code first, only that specialty's entries are read, and
-- only the rows that match are opened. On 2.5 million invented listings a search
-- read about 7 to 150 times fewer pages (52,104 to 7,744 or 449 in the largest town,
-- by specialty).
--
-- The site does not need these: without them searches answer the same, slower.
-- 038's indexes stay, because map searches without a specialty use them.
--
-- Size: about 500 MB in all, estimated from the same test (7.55, 2.0 and 1.14
-- million rows). Check free space first ("DB size report" workflow).
--
-- CONCURRENTLY keeps the tables usable while each index builds, but cannot
-- run inside a transaction block, which the Supabase SQL editor uses. Run it
-- with the "Concurrent indexes" workflow (choose 070), when no import is
-- running. Safe to re-run; a failed build leaves an INVALID index that the
-- workflow drops first. Run supabase/queries/070_search_speed.sql before and
-- after to see the difference. To undo: drop index concurrently, one per name.

create index concurrently if not exists clinics_code_geo_idx
  on public.clinics (taxonomy_code, latitude, longitude)
  where latitude is not null and longitude is not null;
create index concurrently if not exists provider_individuals_code_geo_idx
  on public.provider_individuals (taxonomy_code, latitude, longitude)
  where latitude is not null and longitude is not null;
create index concurrently if not exists clinic_secondary_locations_code_geo_idx
  on public.clinic_secondary_locations (taxonomy_code, latitude, longitude)
  where latitude is not null and longitude is not null;
