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
export PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=0'
Q="$WORK/queries.sql"
: > "$Q"

run_copy() {   # name, select
  local name="$1" sql="$2"
  printf -- '-- %s (started %s UTC)\n%s;\n\n' "$name" "$(date -u '+%F %T')" "$sql" >> "$Q"
  echo "exporting $name"
  psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -q -c "\\copy ($sql) to '$WORK/$name.csv' csv header"
  echo "  $(($(wc -l < "$WORK/$name.csv") - 1)) rows"
}

# Proof the session is read only, recorded in the report.
psql "$SUPABASE_DB_URL" -At -c "show default_transaction_read_only" > "$WORK/readonly.txt"

run_copy data_dates "select 'provider_individuals' as tbl, max(refreshed_at)::text as newest, count(*)::text as n from provider_individuals
 union all select 'clinics', max(created_at)::text, count(*)::text from clinics
 union all select 'clinic_secondary_locations', max(refreshed_at)::text, count(*)::text from clinic_secondary_locations
 union all select 'npi_activity', max(refreshed_at)::text, count(*)::text from npi_activity
 union all select 'npi_activity max last_medicare_activity_year', max(last_medicare_activity_year)::text, null from npi_activity
 union all select 'clinician_status release_date', max(release_date)::text, count(*)::text from clinician_status
 union all select 'clinician_medicare_sites release_date', max(release_date)::text, count(*)::text from clinician_medicare_sites
 union all select 'taxonomy_map', max(loaded_at)::text || ' NUCC ' || max(nucc_version), count(*)::text from taxonomy_map"

run_copy taxonomy_map "select nucc_code, grouping, classification, specialization, section from taxonomy_map"

run_copy individuals "select npi, taxonomy_code, address, zip, state, address_source, nppes_address, nppes_zip, nppes_state from provider_individuals"

run_copy clinics "select npi, name, taxonomy_code, address, zip, state from clinics"

run_copy secondary "select parent_npi, entity_type, taxonomy_code, address, address2, zip, state from clinic_secondary_locations"

run_copy npi_activity "select npi, last_medicare_activity_year, pecos_enrolled from npi_activity"

run_copy clinician_status "select npi, cardinality(org_pac_ids) as n_groups, sites, release_date from clinician_status"

run_copy clinician_medicare_sites "select npi, address, zip, state from clinician_medicare_sites"

# CMS Doctors and Clinicians national file (Provider Data Catalog mj5m-pzi6),
# found the way scripts/dac-load.mjs finds it.
META=$(curl -fsSL --retry 5 --retry-all-errors -A 'Mozilla/5.0 (compatible; ProviderPulse-loader)' \
  'https://data.cms.gov/provider-data/api/1/metastore/schemas/dataset/items/mj5m-pzi6?show-reference-ids=false')
DAC_URL=$(printf '%s' "$META" | python3 -c 'import json,sys; m=json.load(sys.stdin); d=[x for x in m["distribution"] if "csv" in json.dumps(x).lower()] or m["distribution"]; x=d[0]; print(x.get("downloadURL") or x["data"]["downloadURL"])')
DAC_MOD=$(printf '%s' "$META" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("modified",""))')
echo "CMS file: $DAC_URL (modified $DAC_MOD)"
curl -fsSL --retry 5 --retry-all-errors -A 'Mozilla/5.0 (compatible; ProviderPulse-loader)' -o "$WORK/dac.csv" "$DAC_URL"
printf '%s\n%s\n' "$DAC_URL" "$DAC_MOD" > "$WORK/dac-source.txt"
echo "  $(($(wc -l < "$WORK/dac.csv") - 1)) rows"

# NPPES refresh state (when the directory tables were last refreshed).
git show origin/main:supabase/reference/nppes-refresh/state.json > "$WORK/nppes-state.json" 2>/dev/null || git show FETCH_HEAD:supabase/reference/nppes-refresh/state.json > "$WORK/nppes-state.json" 2>/dev/null || echo '{}' > "$WORK/nppes-state.json"

python3 scripts/tam-counts.py "$WORK" supabase/reference/tam
