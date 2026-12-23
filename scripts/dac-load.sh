#!/usr/bin/env bash
# Step 1 loader: MODE=dry_run (read only, and says what market scores would
# change) or apply (replace clinician_status and clinician_weight in one
# transaction; needs migration 066, which the user applies). Needs
# SUPABASE_DB_URL, WORK. SCORE_ZIPS: how many ZIPs the dry run scores.
set -euo pipefail
: "${SUPABASE_DB_URL:?}" "${WORK:?}"
mkdir -p "$WORK"; REPORT=supabase/reference/clinician-status-dry-run.md
has066=$(psql "$SUPABASE_DB_URL" -At -X -c "select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'clinician_status' and column_name = 'medicare_assignment'")
if [ "${MODE:-dry_run}" = apply ] && [ "$has066" != 1 ]; then
  echo "::error::Apply migration 066_medicare_assignment.sql first. Nothing was changed."; exit 1
fi
# An apply rewrites the report: keep the dry run's answer about scores.
SCORES="$WORK/scores.md"; sed -n '/^## Market scores/,/^## Applied/{/^## Applied/!p}' "$REPORT" > "$SCORES" 2>/dev/null || true
OLD_RELEASE=$(grep -o 'file released [0-9-]*' "$REPORT" 2>/dev/null | head -1 || true)
echo "== Export (read only)"
psql "$SUPABASE_DB_URL" -X -q -v ON_ERROR_STOP=1 -c "set default_transaction_read_only=on" \
  -c "\copy (select npi, taxonomy_code, zip from public.provider_individuals) to '$WORK/individuals.csv' csv" \
  -c "\copy (select parent_npi, count(*) from public.clinic_secondary_locations where entity_type = '1' group by parent_npi) to '$WORK/secondary.csv' csv" \
  -c "\copy (select npi, w from public.clinician_weight) to '$WORK/old-weights.csv' csv"
wc -l "$WORK/individuals.csv" "$WORK/secondary.csv" "$WORK/old-weights.csv"
node scripts/dac-load.mjs --individuals "$WORK/individuals.csv" --secondary "$WORK/secondary.csv" --old-weights "$WORK/old-weights.csv" \
  --out "$WORK/clinician_status.csv" --weights "$WORK/clinician_weight.csv" --deltas "$WORK/deltas.csv" --report "$REPORT"
if [ "${MODE:-dry_run}" != apply ]; then
  [ "$has066" = 1 ] && m="is applied" || m="is not applied yet, so an apply would stop before changing anything"
  printf '\nMigration 066 (the Medicare rates column) %s.\n' "$m" >> "$REPORT"
  echo "== Market scores, before and after (read only)"
  psql "$SUPABASE_DB_URL" -X -q -v ON_ERROR_STOP=1 -c "set default_transaction_read_only=on" \
    -c "\copy (select zip from (select distinct zip from public.zip_market_scores) z order by md5(zip)) to '$WORK/zips.csv' csv"
  node scripts/dac-score-changes.mjs --deltas "$WORK/deltas.csv" --zips "$WORK/zips.csv" --report "$REPORT" --limit "${SCORE_ZIPS:-2000}"
else
  if [ -s "$SCORES" ] && [ "$OLD_RELEASE" = "$(grep -o 'file released [0-9-]*' "$REPORT" | head -1)" ]; then { echo; cat "$SCORES"; } >> "$REPORT"; fi
  echo "== Apply"
  psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/migrations/051_clinician_status.sql
  psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/migrations/052_clinician_weight.sql
  psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -1 \
    -c "truncate public.clinician_status" \
    -c "\copy public.clinician_status (npi, ind_pac_id, grad_year, telehealth, sites, org_pac_ids, cms_specialty, release_date, medicare_assignment) from '$WORK/clinician_status.csv' csv" \
    -c "truncate public.clinician_weight" \
    -c "\copy public.clinician_weight (npi, w) from '$WORK/clinician_weight.csv' csv"
  got=$(psql "$SUPABASE_DB_URL" -At -X -c "select count(*) from public.clinician_status")
  want=$(wc -l < "$WORK/clinician_status.csv")
  [ "$got" = "$want" ] || { echo "::error::loaded $got of $want"; exit 1; }
  printf '\n## Applied %s\n\n- %s clinicians stored in clinician_status.\n' "$(date -u +%F)" "$got" >> "$REPORT"
fi
