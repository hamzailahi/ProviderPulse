#!/usr/bin/env bash
# Write one chunk of zip_market_scores (migration 061) in one transaction:
# upsert the chunk's rows, then delete every row of the ZIPs the model can no
# longer score. Called by scripts/zip-scores.mjs --load.
set -euo pipefail
: "${SUPABASE_DB_URL:?}"
CHUNK="$1"; DROP="$2"
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -q -X <<SQL
begin;
create temp table s (like public.zip_market_scores) on commit drop;
\\copy s from '$CHUNK' with (format csv, header true)
create temp table d (zip text) on commit drop;
\\copy d from '$DROP' with (format csv)
insert into public.zip_market_scores select * from s
on conflict (zip, specialty) do update set
  state = excluded.state, lat = excluded.lat, lng = excluded.lng, adults = excluded.adults, score = excluded.score,
  archetype = excluded.archetype, archetype_name = excluded.archetype_name, confidence = excluded.confidence,
  patient_need = excluded.patient_need, viability = excluded.viability, access = excluded.access,
  access_per_1k = excluded.access_per_1k, national_per_1k = excluded.national_per_1k, access_basis = excluded.access_basis,
  clinicians = excluded.clinicians, nearest_competitor_mi = excluded.nearest_competitor_mi, pay_yield_pct = excluded.pay_yield_pct,
  catchment_zips = excluded.catchment_zips, catchment_miles = excluded.catchment_miles, run_date = excluded.run_date;
-- A specialty the model stopped scoring for a ZIP it did score leaves no stale row.
delete from public.zip_market_scores z using (select distinct zip, run_date from s) k
  where z.zip = k.zip and z.run_date < k.run_date;
delete from public.zip_market_scores where zip in (select zip from d);
commit;
SQL
echo "   loaded $(($(wc -l < "$CHUNK") - 1)) rows, dropped $(grep -c . "$DROP" || true) ZIPs"
