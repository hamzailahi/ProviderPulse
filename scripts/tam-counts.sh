#!/usr/bin/env bash
# Read-only counts for a total addressable market model (2026-11-30, the
# user's ask). The session is forced read only; every statement is a plain
# SELECT copied out to CSV, and all grouping happens on the runner in DuckDB
# (scripts/tam-counts.py), so the database does no sorts or temp files.
# Writes nothing to the database. Report: supabase/reference/tam/counts.md.
set -euo pipefail
: "${SUPABASE_DB_URL:?SUPABASE_DB_URL is required}"
WORK="${WORK:-$(mktemp -d)}"
mkdir -p "$WORK"
# The pooler ignores startup options, so every psql call sets read only
# itself, in the same session as its statement (first run, 2026-11-30, showed off).
export PGOPTIONS='-c statement_timeout=0'
Q="$WORK/queries.sql"
: > "$Q"

run_copy() {   # name, select
  local name="$1" sql="$2"
  printf -- '-- %s (started %s UTC)\n%s;\n\n' "$name" "$(date -u '+%F %T')" "$sql" >> "$Q"
  echo "exporting $name"
  psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -q -c "set default_transaction_read_only = on" -c "\\copy ($sql) to '$WORK/$name.csv' csv header"
  echo "  $(($(wc -l < "$WORK/$name.csv") - 1)) rows"
}

# Proof the session is read only, recorded in the report.
psql "$SUPABASE_DB_URL" -At -c "set default_transaction_read_only = on" -c "show default_transaction_read_only" > "$WORK/readonly.txt"

# Streets held back since migration 072: this job counts addresses, so it reads the
# originals. Nothing but counts leaves it.
orig() {   # table, key expression, column
  if [ "$HAS" = t ]; then echo "coalesce($1.$3, (select h.$3 from public.listing_private h where h.tbl = '$1' and h.key = $2)) as $3"; else echo "$1.$3"; fi; }
HAS=$(psql "$SUPABASE_DB_URL" -At -c "select to_regclass('public.listing_private') is not null")
PI() { orig provider_individuals provider_individuals.npi "$1"; }; CS() { orig clinic_secondary_locations clinic_secondary_locations.id::text "$1"; }

run_copy data_dates "select 'provider_individuals' as tbl, max(refreshed_at)::text as newest, count(*)::text as n from provider_individuals
 union all select 'clinics', max(created_at)::text, count(*)::text from clinics
 union all select 'clinic_secondary_locations', max(refreshed_at)::text, count(*)::text from clinic_secondary_locations
 union all select 'npi_activity', max(refreshed_at)::text, count(*)::text from npi_activity
 union all select 'npi_activity max last_medicare_activity_year', max(last_medicare_activity_year)::text, null from npi_activity
 union all select 'clinician_status release_date', max(release_date)::text, count(*)::text from clinician_status
 union all select 'clinician_medicare_sites release_date', max(release_date)::text, count(*)::text from clinician_medicare_sites
 union all select 'taxonomy_map', max(loaded_at)::text || ' NUCC ' || max(nucc_version), count(*)::text from taxonomy_map"

run_copy taxonomy_map "select nucc_code, grouping, classification, specialization, section from taxonomy_map"

run_copy individuals "select npi, taxonomy_code, $(PI address), zip, state, address_source, $(PI nppes_address), nppes_zip, nppes_state from provider_individuals"

run_copy clinics "select npi, name, taxonomy_code, $(orig clinics clinics.npi address), zip, state from clinics"

run_copy secondary "select parent_npi, entity_type, taxonomy_code, $(CS address), $(CS address2), zip, state from clinic_secondary_locations"

run_copy npi_activity "select npi, last_medicare_activity_year, pecos_enrolled from npi_activity"

run_copy clinician_status "select npi, cardinality(org_pac_ids) as n_groups, sites, release_date from clinician_status"

SITES="select npi, address, zip, state from clinician_medicare_sites"
[ "$HAS" = t ] && SITES="select npi, address, zip, state from clinician_medicare_sites where address <> 'Exact address not shown' union all select h.npi, h.address, s.zip, s.state from public.listing_private h join clinician_medicare_sites s on s.npi = h.npi and s.zip = split_part(h.key, '|', 2) and s.address = 'Exact address not shown' where h.tbl = 'clinician_medicare_sites'"
run_copy clinician_medicare_sites "$SITES"

# CMS Doctors and Clinicians national file (Provider Data Catalog mj5m-pzi6),
# found the way scripts/dac-load.mjs finds it.
# Node's fetch, as dac-load.mjs does: CMS's edge refused curl with 403.
node --input-type=module - "$WORK" <<'JS'
import { createWriteStream, writeFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
const work = process.argv[2];
const HDRS = { 'User-Agent': 'Mozilla/5.0 (compatible; ProviderPulse-loader)', Accept: 'application/json,text/csv,*/*' };
let meta;
for (let i = 0; i < 6 && !meta; i++) {
  const r = await fetch('https://data.cms.gov/provider-data/api/1/metastore/schemas/dataset/items/mj5m-pzi6?show-reference-ids=false', { headers: HDRS });
  const t = await r.text();
  try { meta = JSON.parse(t); } catch { console.log(`metastore try ${i + 1}: HTTP ${r.status}`); await new Promise(s => setTimeout(s, 5000 * (i + 1))); }
}
if (!meta) throw new Error('CMS metastore did not answer with JSON');
const dist = (meta.distribution || []).find(d => /csv/i.test(JSON.stringify(d))) || meta.distribution[0];
const url = dist.downloadURL || (dist.data && dist.data.downloadURL);
console.log(`CMS file: ${url} (modified ${meta.modified || ''})`);
const res = await fetch(url, { headers: HDRS });
if (!res.ok) throw new Error(`CMS file: HTTP ${res.status}`);
await pipeline(Readable.fromWeb(res.body), createWriteStream(`${work}/dac.csv`));
writeFileSync(`${work}/dac-source.txt`, `${url}\n${meta.modified || ''}\n`);
JS
echo "  $(($(wc -l < "$WORK/dac.csv") - 1)) rows"

# NPPES refresh state (when the directory tables were last refreshed).
git show origin/main:supabase/reference/nppes-refresh/state.json > "$WORK/nppes-state.json" 2>/dev/null || git show FETCH_HEAD:supabase/reference/nppes-refresh/state.json > "$WORK/nppes-state.json" 2>/dev/null || echo '{}' > "$WORK/nppes-state.json"

python3 scripts/tam-counts.py "$WORK" supabase/reference/tam
