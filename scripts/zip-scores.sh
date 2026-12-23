#!/usr/bin/env bash
# ZIP market scores (UX plan 1.3, 2026-12-14): exports the ZIP list (read
# only), then scripts/zip-scores.mjs. MODE=dry_run scores SAMPLE ZIPs and
# writes nothing; MODE=apply runs migration 061 and writes as it goes.
# ZIPs with at least MIN_ADULTS adults, never-scored first, then the oldest;
# ZIPs scored in the last FRESH_DAYS days are skipped, so a run that stopped
# at its budget is continued by the next.
# RESCORE_BEFORE=YYYY-MM-DD (after a scoring change) replaces the FRESH_DAYS
# rule: every ZIP last scored before that date is due. A ZIP this scores gets
# today's date, which is never before RESCORE_BEFORE, so it is not due again and
# the next run, given the same date, takes up where this one stopped.
set -euo pipefail
: "${SUPABASE_DB_URL:?}"
MODE="${MODE:-dry_run}"; SAMPLE="${SAMPLE:-60}"; MIN_ADULTS="${MIN_ADULTS:-1000}"; FRESH_DAYS="${FRESH_DAYS:-20}"; ZIPS_PER_MIN=79
RESCORE_BEFORE="${RESCORE_BEFORE:-}"
if [ -n "$RESCORE_BEFORE" ]; then
  # Checked before anything touches the database: it goes into the query below.
  if ! [[ "$RESCORE_BEFORE" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || [ "$(date -u -d "$RESCORE_BEFORE" +%F 2>/dev/null)" != "$RESCORE_BEFORE" ]; then
    echo "::error::rescore_before is not a date. Write it as YYYY-MM-DD, for example 2026-12-23."; exit 1
  fi
  if [[ "$RESCORE_BEFORE" > "$(date -u +%F)" ]]; then
    echo "::error::rescore_before ($RESCORE_BEFORE) is in the future (today is $(date -u +%F) UTC)."; exit 1
  fi
fi
WORK="${WORK:-/tmp/zip-scores}"; mkdir -p "$WORK"
if [ "$MODE" = apply ]; then psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -q -X -f supabase/migrations/061_zip_market_scores.sql; fi
HAS=$(psql "$SUPABASE_DB_URL" -tAX -c "select to_regclass('public.zip_market_scores') is not null")
LAST="null::date"; [ "$HAS" = t ] && LAST="(select max(run_date) from public.zip_market_scores s where s.zip = g.zip)"
STALE="current_date - $FRESH_DAYS"; [ -n "$RESCORE_BEFORE" ] && STALE="date '$RESCORE_BEFORE'"
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -q -X <<SQL
begin transaction read only;
\\copy (select g.zip, a.state, round(coalesce(p.lat, g.lat)::numeric, 5) lat, round(coalesce(p.lon, g.lon)::numeric, 5) lng, g.adults from (select zip, avg(lat) lat, avg(lon) lon, max(pop_18plus) adults from public.zip_geo where zip ~ '^[0-9]{5}\$' group by zip) g left join public.zip_pop_centres p on p.zip = g.zip left join public.census_acs_zcta a on a.zip = g.zip where g.adults >= $MIN_ADULTS and ($LAST is null or $LAST < $STALE) order by $LAST nulls first, g.adults desc) to '$WORK/zips.csv' with (format csv, header true)
commit;
SQL
DUE=$(($(wc -l < "$WORK/zips.csv") - 1))
echo "== $DUE ZIPs due"
# The first full run (2026-12-14) scored about 20,000 ZIPs in 252 minutes, six
# at a time; a short one the next morning went almost twice as fast.
MINUTES=$(( (DUE + ZIPS_PER_MIN - 1) / ZIPS_PER_MIN )); BUDGET="${BUDGET_MIN:-320}"
awk -v due="$DUE" -v m="$MINUTES" -v b="$BUDGET" -v r="$ZIPS_PER_MIN" -v before="$RESCORE_BEFORE" 'BEGIN {
  runs = int((m + b - 1) / b); if (runs < 1) runs = 1
  printf "- ZIPs due: %d%s\n- Estimated time to score them all: about %s, in %d run%s (at %d ZIPs a minute, the pace of the full run on 2026-12-14)\n",
    due, before == "" ? "" : " (last scored before " before ", or never)", m < 90 ? m (m == 1 ? " minute" : " minutes") : sprintf("%.1f hours", m / 60), runs, runs == 1 ? "" : "s", r }' | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
if [ "$MODE" = apply ]; then
  node scripts/zip-scores.mjs --zips "$WORK/zips.csv" --out "$WORK" --concurrency "${CONCURRENCY:-6}" --budget-min "$BUDGET" ${RESCORE_BEFORE:+--rescore} --load
else
  node scripts/zip-scores.mjs --zips "$WORK/zips.csv" --out "$WORK" --concurrency "${CONCURRENCY:-6}" --limit "$SAMPLE"
fi
