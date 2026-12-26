// Claiming neither raises nor lowers a practice (2026-12-22). Runs the live
// search code from patient.js, from its requests to its final order, once with a
// practice unclaimed and once claimed. Invented listings, no network.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), A = '../v2/assets/';
const TM = require(A + 'taxonomy-map.js'), EL = require(A + 'enhanced-listing.js'), HC = require(A + 'hospital-campuses.js'), PF = require(A + 'procedure-finder.js'), NS = require(A + 'name-search.js');
const SPEC = require(A + 'specialties.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.error('FAIL', m); } };
const same = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); ok(x === y, m + (x === y ? '' : `: ${x} vs ${y}`)); };

// ---- the live code, with invented tables behind it ---------------------------------
const patient = readFileSync('v2/assets/patient.js', 'utf8');
const cut = (from, to) => { const a = patient.indexOf(from), b = patient.indexOf(to, a); if (a < 0 || b < 0) throw new Error('patient.js moved: ' + from); return patient.slice(a, b); };
const src = readFileSync('v2/assets/directory.js', 'utf8') + '\n' + readFileSync('v2/assets/care-search.js', 'utf8') + cut('function plainType(', '// Street and city') +
  cut('var NAME_LIMIT', '// The two-letter state of a ZIP') + cut('function runNameSearch()', '// Aggregate demand (migration 008)') + cut('function takeRestored(', 'function comingBack(') +
  `var RESULTS_PAGE = 25, findEls = null, registeredFailed = false, registeredDone = true, state = { search: s }; registeredNpis = claimed;
   function track() {} function paintFind() {} function paintPlanNote() {} function foldSearch() {} function logSearch() {} function zipState() { return Promise.resolve(null); }
   function hasPlace() { return true; } function loadRegistered() { return Promise.resolve(); }
   return { run: function () { return new Promise(function (done) { logSearch = done; runProviderSearch(); setTimeout(done, 60); }); }, visible: visibleResults, kindOf: kindOf, plainType: plainType, isLowCost: isLowCost, codeInfo: codeInfo };`;
const live = new Function('window', 'document', 'fetch', 'TaxonomyMap', 'EnhancedListing', 'HospitalCampuses', 'ProcedureFinder', 'NameSearch', 's', 'claimed', 'treatmentSite', 'supportRole', 'inNamedGroup', src);

const LAT = 35.05, LNG = -89.66, up = miles => LAT + miles / 69.09;
const row = (npi, code, miles, address, more) => ({ npi, name: 'INVENTED ' + npi.slice(-3), address, city: 'TESTVILLE', state: 'TN', zip: '38017', primary_taxonomy: TM.get(code).displayName, taxonomy_code: code, latitude: up(miles), longitude: LNG, phone: '9015550100', ...more });
const FAMILY = '207Q00000X', NP = '363LF0000X', CLINIC = '261QP2300X', FQHC = '261QF0400X', ME = '1500000005';
// Neighbours on both sides, in both groups, one of them in the same building.
const AROUND = [row('1500000001', FAMILY, 1, '1 A ST'), row('1500000002', CLINIC, 2.95, '2 B ST'), row('1500000003', FAMILY, 3.05, '3 C ST'), row('1500000004', FAMILY, 6, '4 D ST'),
  row('1500000006', NP, 0.5, '6 F ST'), row('1500000007', NP, 2.95, '7 G ST'), row('1500000008', NP, 3.05, '8 H ST'), row('1500000009', FAMILY, 3, '10 MAIN STREET STE 9')];
async function search({ rows = [], tables = {}, claimed = {}, label = 'Primary care / family doctor', broken, ...more } = {}) {
  const asked = [], listings = AROUND.concat(rows);
  const fetch = async url => {
    const q = decodeURIComponent(String(url)), n = k => +((new RegExp(k + '\\.([-\\d.]+)')).exec(q) || [])[1], list = k => ((new RegExp(k + '=in\\.\\(([^)]*)\\)')).exec(q) || [])[1], J = b => ({ ok: true, json: async () => b });
    asked.push(q);
    if (/cdc_places/.test(q)) return J([{ zip: '38017', lat: LAT, lon: LNG }]);
    if (/cms_procedures_full/.test(q)) return J(tables.procedures || []);
    const t = /\/(clinics|provider_individuals|clinic_secondary_locations)\?/.exec(q); if (!t) return J([]);
    if (t[1] === 'clinic_secondary_locations') return J((tables.secondary || []).filter(r => r.latitude <= n('latitude=lte')));
    const mine = listings.filter(r => TM.get(r.taxonomy_code || FAMILY).individual === (t[1] === 'provider_individuals')), npis = list('npi');
    if (npis) return broken ? { ok: false } : J(mine.filter(r => npis.split(',').includes(r.npi)));
    if (/name(=|\.)ilike/.test(q)) return J(mine);
    const codes = list('taxonomy_code');
    return J(mine.filter(r => r.latitude && r.latitude >= n('latitude=gte') && r.latitude <= n('latitude=lte') && (!codes || codes.split(',').includes(r.taxonomy_code))));
  };
  const spec = SPEC.find(x => x[0] === label);
  const s = { mode: 'care', label, terms: spec ? spec[1].split(',') : [label], door: null, procedure: null, miles: 10, payer: '', zip: '38017', sort: 'best', filters: {}, suggested: {}, all: [], seq: 0, ...more };
  const app = live({ HospitalCampuses: HC }, {}, fetch, TM, EL, HC, PF, NS, s, claimed, SPEC.treatmentSite, SPEC.supportRole, SPEC.inNamedGroup);
  await app.run();
  const cards = app.visible();
  const spot = npi => { const i = cards.findIndex(c => c.npi === npi || c.here.some(x => x.npi === npi)), p = s.all.find(x => x.npi === npi);
    return p ? { card: i + 1, front: !!cards[i] && cards[i].npi === npi, group: p.tier, miles: +p.miles.toFixed(3), code: p.code, pin: app.kindOf(p) + ' ' + p.lat + ' ' + p.lng, type: app.plainType(p), address: p.address, lowCost: app.isLowCost(p), only: app.codeInfo(p).eligibility } : null; };
  return { s, app, asked, cards, spot, order: cards.map(c => [c.npi, ...c.here.map(x => x.npi)]) };
}
const claim = (locations, more) => ({ [ME]: { npi: ME, registered: true, name: 'Claimed Practice', specialty: 'Family Medicine', accepting_new_patients: true, payers: ['Aetna'], locations, ...more } });
const at = (miles, address = '10 Main St, Suite 4', more) => ({ address_line: address, city: 'Testville', state: 'TN', zip: '38017', latitude: up(miles), longitude: LNG, verified: false, ...more });

// ---- same address: same group and place ----------------------------------------------
const KINDS = { 'a clinic': [CLINIC, 0], 'a physician': [FAMILY, 0], 'a nurse practitioner': [NP, 1], 'a low-cost health center': [FQHC, 0] };
for (const [name, [code, group]] of Object.entries(KINDS)) {
  const mine = row(ME, code, 3, '10 MAIN ST'), before = await search({ rows: [mine] });
  ok(before.spot(ME).group === group, name + ': unclaimed, in group ' + group);
  for (const [how, own] of [['placed nearer', 2.85], ['placed farther', 3.15], ['at the same spot', 3]]) {
    const after = await search({ rows: [mine], claimed: claim([at(own)]) });
    same(after.spot(ME), before.spot(ME), `${name}, own entry ${how}: same group, card, distance, code, pin and type`);
    same(after.order, before.order, `${name}, own entry ${how}: nobody else moves`);
    ok(after.s.all.find(p => p.npi === ME).registered === true, `${name}, own entry ${how}: still shown as claimed`);
  }
  same((await search({ rows: [mine], claimed: claim([]) })).order, before.order, name + ', claimed with no address of its own: same order');
}
// ---- a second office, nearer or farther ------------------------------------------------
for (const [name, [code, group]] of Object.entries(KINDS)) {
  const mine = row(ME, code, 5, '10 MAIN ST');
  const near = await search({ rows: [mine], claimed: claim([at(2, '77 Oak Ave')]) }), there = await search({ rows: [row(ME, code, 2, '77 OAK AVE')] });
  ok(near.spot(ME).group === group, name + ', nearer office: the group does not change'); same(near.spot(ME).code, code, name + ', nearer office: carries the registry code');
  same(near.order, there.order, name + ', nearer office: ranks as an unclaimed listing there would');
  const far = await search({ rows: [mine], claimed: claim([at(8, '77 Oak Ave')]) });
  same([far.order, far.spot(ME)], (b => [b.order, b.spot(ME)])(await search({ rows: [mine] })), name + ', farther office: the registry address stays');
}
// ---- the registry row is outside the distance -------------------------------------------
{ const mine = row(ME, NP, 30, '10 MAIN ST'), r = await search({ rows: [mine], claimed: claim([at(2, '77 Oak Ave')], { taxonomy_code: FAMILY }) });
  same([r.spot(ME).code, r.spot(ME).group], [NP, 1], 'registry row 30 miles away: its code is looked up by NPI, and wins over the sign-up copy');
  ok(r.asked.filter(q => /npi=in\.\(/.test(q)).length === 2, 'the lookup is two requests');
  const edge = row(ME, FAMILY, 10.1, '10 MAIN ST'); same((await search({ rows: [edge], claimed: claim([at(9.95)]) })).spot(ME), null, 'one address just outside the distance stays outside when claimed'); }
{ const down = await search({ rows: [row(ME, FAMILY, 30, '10 MAIN ST')], broken: true, claimed: claim([at(2, '77 Oak Ave')], { taxonomy_code: FAMILY }) });
  same([down.spot(ME).code, down.spot(ME).group], [FAMILY, 0], 'the lookup fails: the code NPPES gave at sign-up');
  const fresh = await search({ claimed: claim([at(2, '77 Oak Ave')], { taxonomy_code: FAMILY }) }); same([fresh.spot(ME).code, fresh.spot(ME).group], [FAMILY, 0], 'not in the registry tables yet: the code NPPES gave at sign-up');
  const none = await search({ claimed: claim([at(2, '77 Oak Ave')]) }); ok(none.spot(ME) === null, 'no code anywhere: never guessed from "Family Medicine", so left out of a specialty search');
  same((await search({ rows: [row(ME, FAMILY, 3, '10 MAIN ST')], broken: true, claimed: claim([at(2.85)]) })).order, (await search({ rows: [row(ME, FAMILY, 3, '10 MAIN ST')] })).order, 'the lookup fails with the registry row in the results: same order'); }
// ---- searched by code, never by the words ------------------------------------------------
{ const heart = row(ME, '207RC0000X', 3, '10 MAIN ST');
  ok((await search({ rows: [heart], claimed: claim([at(2, '77 Oak Ave')]) })).spot(ME) === null, 'a cardiologist who claimed as "Family Medicine" does not enter a primary care search');
  const h = await search({ rows: [heart], label: 'Heart / cardiology', claimed: claim([at(2, '77 Oak Ave')]) }); same([h.spot(ME).group, h.spot(ME).miles], [0, 2], 'and is found in cardiology, at the nearer office');
  const va = row(ME, '261QV0200X', 3, '10 MAIN ST'), door = Object.keys(TM.careTypes).map(i => TM.careTypes[i]).find(d => TM.codesForCare(d).includes('261QV0200X'));
  const b = await search({ rows: [va], label: door, door }), a = await search({ rows: [va], label: door, door, claimed: claim([at(2.85)]) });
  ok(b.spot(ME).group === 3 && !!b.spot(ME).only, 'a veterans\' clinic is in the last group'); same([a.spot(ME), a.order], [b.spot(ME), b.order], 'and claiming does not lift it out, in a care type search'); }
// ---- a second NPI on one account -----------------------------------------------------------
{ const second = row('1500000010', FAMILY, 3, '10 MAIN ST'), dentist = row(ME, '122300000X', 3, '10 MAIN ST');
  const added = { '1500000010': { npi: '1500000010', registered: true, name: 'Second Listing', specialty: 'Family Medicine', taxonomy_code: FAMILY, locations: [], payers: [] } };
  const before = await search({ rows: [dentist, second] }), after = await search({ rows: [dentist, second], claimed: { ...claim([at(2.85), at(2, '77 Oak Ave')], { specialty: 'Dentist' }), ...added } });
  same([after.spot('1500000010'), after.order], [before.spot('1500000010'), before.order], 'a second NPI keeps its own code, group and place');
  ok(after.spot(ME) === null && after.s.all.find(p => p.npi === '1500000010').registered, 'the account\'s first NPI, a dentist, stays out'); }
// ---- a bulk secondary office ------------------------------------------------------------------
{ const sec = { ...row(ME, FAMILY, 2, '77 OAK AVE'), phone: undefined }, mine = row(ME, FAMILY, 5, '10 MAIN ST');
  const b = await search({ rows: [mine], tables: { secondary: [sec] } }), a = await search({ rows: [mine], tables: { secondary: [sec] }, claimed: claim([at(1.9, '77 Oak Avenue')]) });
  same([a.spot(ME), a.order], [b.spot(ME), b.order], 'an office the registry lists as secondary: same place'); ok(a.s.all.find(p => p.npi === ME).registered, 'and it keeps the claimed badge'); }
// ---- cards, filters, name and procedure search ----------------------------------------------------
{ const mine = row(ME, FQHC, 5, '10 MAIN ST'), a = await search({ rows: [mine], claimed: claim([at(2, '77 Oak Ave', { phone: '9015550199' })]), payer: 'Aetna' });
  ok(a.spot(ME).lowCost && a.spot(ME).type === (await search({ rows: [mine] })).spot(ME).type, 'the low-cost badge and the type line survive claiming');
  for (const f of ['lowcost', 'verified', 'accepting', 'insurance']) { a.s.filters = { [f]: true }; ok(a.app.visible().some(p => p.npi === ME), 'filter ' + f + ' finds it'); }
  const own = await search({ rows: [row(ME, FAMILY, 3, '10 MAIN ST')], claimed: claim([at(2.85, undefined, { phone: '9015550199' })]) }); ok(/555-0199/.test(own.s.all.find(p => p.npi === ME).phone), 'the practice\'s own phone still shows');
  const n = c => search({ rows: [row(ME, FAMILY, 3, '10 MAIN ST', { name: 'SAMPLE PRACTICE' })], mode: 'name', text: 'Sample Practice', claimed: c });
  const n1 = await n({}), n2 = await n(claim([at(2.85)])); ok(n1.spot(ME) && n1.spot(ME).code === FAMILY, 'name search finds it, with its code'); same([n2.spot(ME), n2.order], [n1.spot(ME), n1.order], 'name search: same place claimed or not');
  const proc = PF.PROCEDURES.find(p => p.label === 'Joint injection'), bill = (npi, k) => ({ npi, entity_code: 'I', provider_name: 'INVENTED', specialty: 'Family Practice', zip: '38017', hcpcs_cd: proc.codes[0], tot_benes: k, tot_srvcs: k });
  const pr = c => search({ rows: [row(ME, FAMILY, 3, '10 MAIN ST')], procedure: proc, label: proc.label, tables: { procedures: [bill(ME, 50), bill('1500000001', 90), bill('1500000004', 20)] }, claimed: c });
  const p1 = await pr({}), p2 = await pr(claim([at(2.85)])); ok(p1.spot(ME) && p1.spot(ME).code === FAMILY && p1.cards.length === 3, 'procedure search finds it, with its code'); same([p2.spot(ME), p2.order], [p1.spot(ME), p1.order], 'procedure search: same place claimed or not'); }
// ---- a search the AI navigator opens in words the table does not know -------------------------------
{ const mine = row(ME, FAMILY, 3, '10 MAIN ST'), nav = c => search({ rows: [mine], label: 'Family Medicine', terms: ['Family Medicine'], claimed: c });
  const b = await nav({}), a = await nav(claim([at(2.85)])); ok(b.spot(ME).group === 0, 'navigator words: found'); same([a.spot(ME), a.order], [b.spot(ME), b.order], 'navigator words: same place claimed or not'); }

// ---- the server publishes the code, for both kinds of listing ------------------------------------------
{ const save = global.fetch, urls = []; Object.assign(process.env, { SUPABASE_URL: 'http://db', SUPABASE_SERVICE_ROLE_KEY: 'x' });
  global.fetch = async u => { urls.push(String(u)); const J = b => ({ ok: true, status: 200, json: async () => b });
    if (/provider_profiles.*select=id,npi/.test(u)) return J([{ id: 'u1', npi: ME }]);
    if (/provider_profiles/.test(u)) return J([{ npi: ME, npi_verified: true, taxonomy_code: FAMILY, taxonomy_desc: 'Family Medicine' }]);
    if (/provider_npis/.test(u)) return J([{ id: 'n1', npi: '1500000010', taxonomy_code: NP, taxonomy_desc: 'Nurse Practitioner, Family' }]);
    return J([]); };
  const out = JSON.parse((await require('../v2/netlify/functions/providers-public.js').handler({ httpMethod: 'GET', queryStringParameters: { all: '1' } })).body).providers; global.fetch = save;
  same([out[ME].taxonomy_code, out['1500000010'].taxonomy_code], [FAMILY, NP], 'claimed and added listings carry their code');
  ok(!('id' in out[ME]) && !('id' in out['1500000010']), 'and still no account id'); }

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
