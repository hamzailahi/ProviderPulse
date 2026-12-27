-- READ ONLY. How much the database reads for one busy search: heart care
-- within about 10 miles of Fort Worth 76117, all three listing tables.
-- Run it in the Supabase SQL editor before and after building an index
-- (migrations 070 and 071). It changes nothing.
--
-- It reads as anon, the role the website uses. Always test an index that way:
-- the owner (postgres) skips row level security and can get a different, better
-- plan. After 070 the owner's search of clinics read 139 pages while a
-- visitor's still read 12,900. Run the whole file at once: "set local" lasts
-- only for the statements sent with it.
--
-- What to compare, in the first "Buffers" line of the result:
--   shared hit + read   pages looked at. This is the fair number: it does not
--                       depend on what happened to be in memory. Expect it to
--                       fall by several times.
--   read                pages that had to come from disk, the slow part.
-- "Execution Time" on the last line falls too, but a second run is always
-- faster than a first, so compare first runs with first runs.
-- After 071 the plan should name clinics_geo_code_idx for organizations and the
-- *_code_geo_idx indexes for the other two. "Rows Removed by Filter" in the
-- thousands means a search opens every listing in the box again.

set local role anon;
set local statement_timeout = '60s';
explain (analyze, buffers)
select 'organizations' as listings, count(name) from public.clinics
  where taxonomy_code in (
  '207RA0002X','207RA0001X','207RC0000X','207RC0001X','207RH0005X','207RI0011X','207UN0901X','2080P0202X',
  '202K00000X','2086S0129X','208G00000X','163WC3500X','246X00000X','246XC2901X','246XS1301X','246XC2903X',
  '246W00000X','261QR0404X')
    and latitude between 32.658 and 32.948 and longitude between -97.440 and -97.095
union all
select 'clinicians' as listings, count(name) from public.provider_individuals
  where taxonomy_code in (
  '207RA0002X','207RA0001X','207RC0000X','207RC0001X','207RH0005X','207RI0011X','207UN0901X','2080P0202X',
  '202K00000X','2086S0129X','208G00000X','163WC3500X','246X00000X','246XC2901X','246XS1301X','246XC2903X',
  '246W00000X','261QR0404X')
    and latitude between 32.658 and 32.948 and longitude between -97.440 and -97.095
union all
select 'second addresses' as listings, count(name) from public.clinic_secondary_locations
  where taxonomy_code in (
  '207RA0002X','207RA0001X','207RC0000X','207RC0001X','207RH0005X','207RI0011X','207UN0901X','2080P0202X',
  '202K00000X','2086S0129X','208G00000X','163WC3500X','246X00000X','246XC2901X','246XS1301X','246XC2903X',
  '246W00000X','261QR0404X')
    and latitude between 32.658 and 32.948 and longitude between -97.440 and -97.095;
