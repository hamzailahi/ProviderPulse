// Today's patient search, lifted unchanged from the live app's own files so the
// trial compares against the real order and not a copy of it.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const TaxonomyMap = require('../../v2/assets/taxonomy-map.js');
const { treatmentSite, supportRole, inNamedGroup } = require('../../v2/assets/specialties.js');
const EnhancedListing = require('../../v2/assets/enhanced-listing.js');
const HospitalCampuses = require('../../v2/assets/hospital-campuses.js');
const ProcedureFinder = require('../../v2/assets/procedure-finder.js');
const at = f => new URL('../../v2/assets/' + f, import.meta.url);

export function liveSearch(fetchImpl) {
  const patient = readFileSync(at('patient.js'), 'utf8');
  const cut = (from, to) => {
    const a = patient.indexOf(from), b = patient.indexOf(to, a);
    if (a < 0 || b < 0) throw new Error('patient.js moved: ' + from);
    return patient.slice(a, b);
  };
  const code = readFileSync(at('directory.js'), 'utf8') +
    '\n' + cut('function fmtPhone(', '\n}\n') + '\n}\n' +
    'var registeredNpis = {}, state = {};\n' +
    cut('function buildResults(rows, s)', '// Aggregate demand (migration 008)') +
    '\nreturn { milesBox, milesBetween, locateZip, zipsNear, inBatches, tableQuery, providerBoxQuery, specialtyCodes, codeFilter, addrKey, tierOf, buildResults, loadClaimedRegistry,' +
    ' setClaimed: function (r) { registeredNpis = r; }, visible: function (s) { state.search = s; return visibleResults(); } };';
  return Object.assign(new Function('window', 'document', 'fetch', 'TaxonomyMap', 'EnhancedListing', 'HospitalCampuses', 'treatmentSite', 'supportRole', 'inNamedGroup', code)(
    {}, {}, fetchImpl, TaxonomyMap, EnhancedListing, HospitalCampuses, treatmentSite, supportRole, inNamedGroup), { TaxonomyMap, HospitalCampuses, ProcedureFinder });
}

export function newSearch(label, terms, miles, payer = '') {
  return { mode: 'care', label, terms, door: null, procedure: null, miles, payer, sort: 'best', filters: {}, suggested: {}, center: null, all: [] };
}
