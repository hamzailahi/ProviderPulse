// Supplement table for the methods paper: every NUCC code to the patient
// specialty (or specialties) it counts in, from the generated
// v2/assets/taxonomy-map.js (built from supabase/reference/taxonomy-overrides.csv
// by scripts/build-taxonomy-map.mjs). One row per code x specialty; a code in
// no specialty gets one row with an empty specialty. Read only.
// node scripts/figures/export_taxonomy_specialty.mjs > docs/supplement/taxonomy_specialty_map.csv
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const T = require('../../v2/assets/taxonomy-map.js');
const { SCORED } = require('../../v2/assets/specialties.js');
const scored = new Set(SCORED.map(s => s[0]));
const q = v => (/[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
const out = ['taxonomy_code,specialty,scored_in_market_model,section,grouping,classification,specialization,show_on_map,nucc_version'];
for (const code of T.codes().slice().sort()) {
  const t = T.get(code);
  const specs = t.patientSpecialties && t.patientSpecialties.length ? t.patientSpecialties : [''];
  for (const s of specs) out.push([code, s, s ? (scored.has(s) ? 'yes' : 'no') : '', t.individual ? 'Individual' : 'Non-Individual', t.grouping, t.classification, t.specialization, t.showOnMap ? 'yes' : 'no', T.version].map(q).join(','));
}
console.log(out.join('\n'));
