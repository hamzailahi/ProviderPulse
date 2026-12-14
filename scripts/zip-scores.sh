#!/usr/bin/env bash
# ZIP market scores (UX plan 1.3, 2026-12-14): exports the ZIP list (read
# only), then scripts/zip-scores.mjs. MODE=dry_run scores SAMPLE ZIPs and
# writes nothing; MODE=apply runs migration 061 and writes as it goes.
# ZIPs with at least MIN_ADULTS adults, never-scored first, then the oldest;
# ZIPs scored in the last FRESH_DAYS days are skipped, so a run that stopped
# at its budget is continued by the next.
set -euo pipefail
: "${SUPABASE_DB_URL:?}"
MODE="${MODE:-dry_run}"; SAMPLE="${SAMPLE:-60}"; MIN_ADULTS="${MIN_ADULTS:-1000}"; FRESH_DAYS="${FRESH_DAYS:-20}"
WORK="${WORK:-/tmp/zip-scores}"; mkdir -p "$WORK"
if [ "$MODE" = apply ]; then psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -q -X -f supabase/migrations/061_zip_market_scores.sql; fi
HAS=$(psql "$SUPABASE_DB_URL" -tAX -c "select to_regclass('public.zip_market_scores') is not null")
LAST="null::date"; [ "$HAS" = t ] && LAST="(select max(run_date) from public.zip_market_scores s where s.zip = g.zip)"
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -q -X <<SQL
begin transaction read only;
\\copy (select g.zip, a.state, round(coalesce(p.lat, g.lat)::numeric, 5) lat, round(coalesce(p.lon, g.lon)::numeric, 5) lng, g.adults from (select zip, avg(lat) lat, avg(lon) lon, max(pop_18plus) adults from public.zip_geo where zip ~ '^[0-9]{5}\$' group by zip) g left join public.zip_pop_centres p on p.zip = g.zip left join public.census_acs_zcta a on a.zip = g.zip where g.adults >= $MIN_ADULTS and ($LAST is null or $LAST < current_date - $FRESH_DAYS) order by $LAST nulls first, g.adults desc) to '$WORK/zips.csv' with (format csv, header true)
commit;
SQL
echo "== $(($(wc -l < "$WORK/zips.csv") - 1)) ZIPs due"
if [ "$MODE" = apply ]; then
  node scripts/zip-scores.mjs --zips "$WORK/zips.csv" --out "$WORK" --concurrency "${CONCURRENCY:-6}" --budget-min "${BUDGET_MIN:-320}" --load
else
  node scripts/zip-scores.mjs --zips "$WORK/zips.csv" --out "$WORK" --concurrency "${CONCURRENCY:-6}" --limit "$SAMPLE"
fi
