-- One location index on organizations that visitors' searches can use well.
--
-- Why (2026-12-27): 070 fixed clinicians and second addresses, but searches of
-- clinics still used the old index. clinics keeps latitude and longitude as
-- numeric; the other two tables keep them as double precision. The tables have
-- row level security, and PostgreSQL then uses what it knows about a column only
-- through leakproof operators. Those on double precision are, those on numeric
-- are not. So for a visitor (role anon) it guesses that a search box holds 1
-- row, and clinics_geo_idx looks almost free: cost 2.70. It then opens every
-- organization in the box to check its specialty, 12,803 rows for 98 in Phoenix.
-- The owner's role skips row level security, so a test as postgres looks fine.
--
-- Adds:    clinics_geo_code_idx (latitude, longitude, taxonomy_code). The same
--          guess now leads to an index that holds the specialty, so only matching
--          rows are opened. On a local copy of the live size, read as anon, heart
--          care fell from 9,241 pages to 308 in Phoenix. Map searches with no
--          specialty use it as they used the old one, for about the same pages.
-- Removes: clinics_geo_idx (latitude, longitude), only once the new one is
--          valid. Both cannot stay: a search for a single code still picked the
--          old one, 2.65 against 2.66.
-- Row level security, policies and column types are unchanged.
--
-- Size: about 25% more than the index it replaces, so 126 MB becomes roughly
-- 160 MB. Both exist while it builds.
--
-- Run it with the "Concurrent indexes" workflow (choose 071), when no import is
-- running: the table stays usable. Safe to re-run. If the build fails, the run
-- stops there and the old index stays. Test it with
-- supabase/queries/070_search_speed.sql, which reads as a visitor.
--
-- To undo, in this order:
--   create index concurrently clinics_geo_idx on public.clinics (latitude, longitude)
--     where latitude is not null and longitude is not null;
--   drop index concurrently public.clinics_geo_code_idx;

create index concurrently if not exists clinics_geo_code_idx
  on public.clinics (latitude, longitude, taxonomy_code)
  where latitude is not null and longitude is not null;

do $$
begin
  if not exists (select 1 from pg_index where indexrelid = to_regclass('public.clinics_geo_code_idx') and indisvalid) then
    raise exception 'clinics_geo_code_idx is not valid: the old index stays';
  end if;
end $$;

drop index concurrently if exists public.clinics_geo_idx;
