#!/usr/bin/env bash
# Figure (a) of the methods paper: stored drive-time E2SFCA access for primary
# care by ZCTA (access_e2sfca, migration 049). Read only: one SELECT in a
# read-only transaction, then scripts/figures/fig_access_map.py draws it on
# Census 2020 ZCTA boundaries. Env: SUPABASE_DB_URL. Writes docs/figures/.
set -euo pipefail
: "${SUPABASE_DB_URL:?}"
W="${WORK:-/tmp/fig-access}"; mkdir -p "$W"
SPEC='Primary care / family doctor'
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -q -X <<SQL
begin transaction read only;
\\copy (select zip, state, per_1k, catchment_minutes from public.access_e2sfca where specialty = '$SPEC' order by zip) to '$W/access.csv' with (format csv, header true)
\\copy (select key, data->>'rate_per_1k_weighted' rate_weighted, data->>'rate_per_1k' rate from public.market_benchmarks where kind = 'specialty' and key = '$SPEC') to '$W/rate.csv' with (format csv, header true)
commit;
SQL
wc -l "$W/access.csv"
curl -fsSL --retry 5 --retry-all-errors -o "$W/zcta.zip" https://www2.census.gov/geo/tiger/GENZ2020/shp/cb_2020_us_zcta520_500k.zip
python3 scripts/figures/fig_access_map.py "$W/access.csv" "$W/rate.csv" "$W/zcta.zip" docs/figures
