#!/usr/bin/env bash
# Pins listings where OpenStreetMap (Nominatim) and the user's ArcGIS run agree
# within 50 m (2026-12-15, the user's go-ahead: healthcare places and plain
# buildings only). The points come from supabase/reference/nominatim-run/
# results.csv (ODbL, © OpenStreetMap contributors), which the daily pass
# finished on 2026-11-17. KINDS below is the user's rule: hospitals, clinics,
# doctors, dentists, pharmacies, every OSM healthcare tag, and buildings tagged
# yes, commercial, office or retail. Lawyers, restaurants, post offices,
# libraries, schools, universities, homes and bare "house" points are left out.
#
# In one transaction a row is written only while its latitude and longitude
# are both still null, and only when the point lies within FAR_MILES of its
# own ZIP's centre (zip_geo). MODE=dry_run rolls back. The record kept in git
# (nominatim-run/applied.csv) names rows and OSM kinds, never coordinates.
#
# Env: SUPABASE_DB_URL, MODE (dry_run | apply), FAR_MILES (25)
set -euo pipefail
cd "$(dirname "$0")/.."
: "${SUPABASE_DB_URL:?Set SUPABASE_DB_URL}"
MODE="${MODE:-dry_run}"; FAR_MILES="${FAR_MILES:-25}"
case "$MODE" in dry_run|apply) ;; *) echo "MODE must be dry_run or apply" >&2; exit 2;; esac
WORK="${WORK:-$(mktemp -d)}"
DIR=supabase/reference/nominatim-run
python3 scripts/nominatim-pick.py "$DIR/results.csv" "$WORK/load.csv" > "$WORK/pick.txt"
cat "$WORK/pick.txt"
n=$(($(wc -l < "$WORK/load.csv") - 1))
[ "$n" -ge 1 ] && [ "$n" -le 5000 ] || { echo "row count $n out of range" >&2; exit 1; }
END=$([ "$MODE" = apply ] && echo commit || echo rollback)
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -q -X -At > "$WORK/out.txt" <<SQL
begin;
set local statement_timeout = '15min';
create temp table g (tbl text, npi text, lat double precision, lng double precision, osm_kind text) on commit drop;
\\copy g from '$WORK/load.csv' with (format csv, header true)
create temp table rowzip on commit drop as
  select 'clinics'::text tbl, c.npi::text npi, c.zip from public.clinics c where c.npi::text in (select npi from g where tbl = 'clinics')
  union all
  select 'provider_individuals', p.npi::text, p.zip from public.provider_individuals p where p.npi::text in (select npi from g where tbl = 'provider_individuals');
create temp table zc on commit drop as
  select zip, avg(lat)::float8 clat, avg(lon)::float8 clon from public.zip_geo
  where lat is not null and zip in (select distinct lpad(zip, 5, '0') from rowzip) group by zip;
create temp table ok on commit drop as
  select g.* from g join rowzip r using (tbl, npi) left join zc on zc.zip = lpad(r.zip, 5, '0')
  where zc.zip is null or 69.0 * sqrt((g.lat - zc.clat)^2 + ((g.lng - zc.clon) * cos(radians(zc.clat)))^2) <= $FAR_MILES;
select 'not_found=' || ((select count(*) from g) - (select count(*) from g join rowzip using (tbl, npi)));
select 'far_from_zip=' || ((select count(*) from g join rowzip using (tbl, npi)) - (select count(*) from ok));
create temp table done (tbl text, npi text, osm_kind text) on commit drop;
with u as (update public.clinics c set latitude = o.lat, longitude = o.lng from ok o
  where o.tbl = 'clinics' and c.npi::text = o.npi and c.latitude is null and c.longitude is null returning o.tbl, o.npi, o.osm_kind)
insert into done select * from u;
with u as (update public.provider_individuals c set latitude = o.lat, longitude = o.lng from ok o
  where o.tbl = 'provider_individuals' and c.npi::text = o.npi and c.latitude is null and c.longitude is null returning o.tbl, o.npi, o.osm_kind)
insert into done select * from u;
select tbl || '=' || count(*) from done group by tbl order by tbl;
\\copy (select tbl, npi, osm_kind from done order by tbl, npi) to '$WORK/done.csv' with (format csv, header true)
$END;
SQL
cat "$WORK/out.txt"
total=$(($(wc -l < "$WORK/done.csv") - 1))
far=$(sed -n 's/^far_from_zip=//p' "$WORK/out.txt"); gone=$(sed -n 's/^not_found=//p' "$WORK/out.txt")
{
  echo "# Nominatim points: $MODE"; echo
  echo "Run $(date -u '+%F %H:%M') UTC by scripts/nominatim-apply.sh. Points where OpenStreetMap and the user's ArcGIS run agree within 50 m, healthcare places and plain buildings only (the user's rule, 2026-12-15). Written only to listings still without a pin, within $FAR_MILES miles of their ZIP's centre.$([ "$MODE" = apply ] || echo ' Dry run: rolled back, nothing written.') Points © OpenStreetMap contributors (ODbL)."; echo
  sed 's/^/- /' "$WORK/pick.txt"
  echo "- No longer in the directory: ${gone:-0}"
  echo "- Left out, more than $FAR_MILES miles from the ZIP's centre: ${far:-0}"
  echo "- Left out, already pinned since the pass: $((n - ${gone:-0} - ${far:-0} - total))"
  grep -v '^far_from_zip=\|^not_found=' "$WORK/out.txt" | sed 's/^/- written, /'
  echo "- Listings $([ "$MODE" = apply ] && echo pinned || echo 'that would be pinned'): **$total**"
} > "$DIR/apply.md"
cat "$DIR/apply.md"
if [ "$MODE" = apply ]; then
  python3 - "$WORK/done.csv" "$DIR/applied.csv" "$(date -u +%F)" <<'PY'
import csv, os, sys
new, rec, day = sys.argv[1:]
rows = list(csv.DictReader(open(rec))) if os.path.exists(rec) else []
have = {(r['tbl'], r['npi']) for r in rows}
for r in csv.DictReader(open(new)):
    if (r['tbl'], r['npi']) not in have:
        r['applied_on'] = day; rows.append(r)
rows.sort(key=lambda r: (r['tbl'], r['npi']))
w = csv.DictWriter(open(rec, 'w', newline=''), fieldnames=['tbl', 'npi', 'osm_kind', 'applied_on'], lineterminator='\n')
w.writeheader(); w.writerows(rows)
PY
fi
