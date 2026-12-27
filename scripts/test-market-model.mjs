// Tests for v2/assets/market-model.js, the explainable market-opportunity model.
//
// node scripts/test-market-model.mjs

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../v2/assets/market-model.js');
const SPECIALTIES = require('../v2/assets/specialties.js').SCORED;

let pass = 0, fail = 0;
const check = (l, c, d) => { if (c) { pass++; console.log(`  PASS  ${l}`); } else { fail++; console.log(`  FAIL  ${l}${d ? '\n        ' + d : ''}`); } };

const norm = s => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const taxMatches = (stored, terms) => terms.some(t => (' ' + norm(stored)).includes(' ' + norm(t)));
const milesBetween = (a, b, c, d) => Math.hypot((c - a) * 69, (d - b) * 55);
const CARD = SPECIALTIES.find(s => s[0] === 'Heart / cardiology');
const PRIMARY = SPECIALTIES.find(s => s[0] === 'Primary care / family doctor');
const DERM = SPECIALTIES.find(s => s[0] === 'Skin / dermatology');
const anchors = { p05: 2, p25: 4, p50: 6, p75: 8, p95: 10 };

function base(over) {
  return Object.assign({
    specialties: [CARD],
    rows: [],
    taxMatches, milesBetween,
    center: { lat: 35, lng: -90 },
    adults: 100000,
    places: { CHD: 9, BPHIGH: 9, HIGHCHOL: 9, STROKE: 9 },
    demo: { over65: 80 },
    pay: { insuredPct: 80, incomePct: 70 },
    shortage: { primary: { score: 15, basis: 'county' } },
    benchmarks: { measures: { CHD: anchors, BPHIGH: anchors, HIGHCHOL: anchors, STROKE: anchors },
                  specialties: { 'Heart / cardiology': { rate_per_1k: 0.2 } } },
    radiusMiles: 25
  }, over || {});
}
const cardRows = (n, dist) => Array.from({ length: n }, () => ({ primary_taxonomy: 'Cardiovascular Disease Physician', latitude: 35 + dist / 69, longitude: -90 }));
const one = input => M.score(input).specialties[0];

console.log('1. Archetypes');
let r = one(base({ rows: cardRows(5, 6) }));   // 0.05/1k vs 0.2 national: thin
check('high need + thin supply + good payers = Prime expansion', r.archetype === 'prime', JSON.stringify(r.factors));
check('score is high', r.score >= 65, String(r.score));
r = one(base({ rows: cardRows(5, 6), pay: { insuredPct: 20, incomePct: 15 } }));
check('same but weak payers = Safety-net opportunity', r.archetype === 'safety_net');
r = one(base({ rows: [] }));
check('no clinicians at all = Unserved', r.archetype === 'unserved' && r.clinicians === 0);
check('unserved still gets a high competition factor', r.factors.competition === 95);
r = one(base({ rows: [], benchmarks: null }));
check('zero clinicians means access 100 even without a national rate', r.factors.access === 100 && r.evidence.access.basis === 'none_found');
r = one(base({ rows: cardRows(60, 0.5) }));    // 0.6/1k vs 0.2 national: dense
check('dense supply + strong payers = Crowded premium', r.archetype === 'crowded_premium', JSON.stringify(r.factors));
r = one(base({ rows: cardRows(60, 0.5), pay: { insuredPct: 20, incomePct: 20 } }));
check('dense supply + weak payers = Saturated', r.archetype === 'saturated');
r = one(base({ rows: cardRows(5, 6), places: { CHD: 3, BPHIGH: 3, HIGHCHOL: 3, STROKE: 3 }, demo: { over65: 10 } }));
check('thin supply but low need = Latent demand', r.archetype === 'latent', JSON.stringify(r.factors));
r = one(base({ rows: cardRows(20, 3) }));      // 0.2/1k = national
check('supply at the national rate reads access 50', r.factors.access === 50, String(r.factors.access));

console.log('\n2. Unknown is never average');
r = one(base({ rows: cardRows(5, 6), pay: {} }));
check('missing payer data leaves pay out (not 50)', r.factors.pay === undefined || r.factors.pay === null);
const full = one(base({ rows: cardRows(5, 6) }));
check('missing a factor lowers confidence', ['high', 'medium', 'low'].indexOf(r.confidence) >= ['high', 'medium', 'low'].indexOf(full.confidence));
r = one(base({ specialties: [DERM], rows: [], places: {}, demo: {}, pay: {}, shortage: {}, benchmarks: null }));
check('no data at all = Not enough data', r.archetype === 'insufficient' && r.confidence === 'low');

console.log('\n3. Benchmarks and fallbacks');
r = one(base({ rows: cardRows(5, 6), benchmarks: null }));
check('without a national rate, access is left out, never filled', r.factors.access == null && !r.evidence.access);
check('without measure anchors, need rests on the age mix only', r.evidence.need && r.evidence.need.basis === 'demographic' && r.evidence.need.parts.every(x => x.demo));
check('need from the age mix alone lowers confidence vs full benchmarks', r.confidence !== 'high' || full.confidence === 'high');
check('the removed group fallbacks are ignored if a caller still passes them', one(base({ rows: cardRows(5, 6), benchmarks: null, groupNeedPct: { specialty: 70 }, groupAccess: { specialty: 65 } })).factors.access == null);
check('no result carries a learned-need or group basis', !JSON.stringify(r).includes('"learned"') && !JSON.stringify(r).includes('"group"'));
r = one(base({ rows: cardRows(5, 6), shortage: { primary: { score: 12, basis: 'state' } } }));
check('HPSA is reported for comparison but never scored (retired 2026-11-19)', r.factors.shortage === undefined && r.evidence.hpsa_reference && r.evidence.hpsa_reference.basis === 'state' && !('shortage' in r.factors), JSON.stringify(r.factors));
const rNo = one(base({ rows: cardRows(5, 6) }));
check('the score does not move with the HPSA score', rNo.score === r.score);

console.log('\n4. Need measures');
const prim = one(base({ specialties: [PRIMARY], places: { CHECKUP: 2 }, demo: {},
  benchmarks: { measures: { CHECKUP: anchors }, specialties: { 'Primary care / family doctor': { rate_per_1k: 0.6 } } } }));
check('prevention measures are inverted (low checkups = high need)', prim.evidence.need.parts[0].inverted && prim.factors.need >= 90, JSON.stringify(prim.evidence.need));
{
  const ck = prim.evidence.need.parts.find(x => x.measure === 'CHECKUP');
  check('an inverted measure reports the share missing, with the uptake beside it', ck && ck.label === 'missed checkups' && ck.uptake != null && Math.abs(ck.value - (100 - ck.uptake)) < 0.11, JSON.stringify(ck));
}
check('every model measure is a known PLACES id list', M.measureIds().includes('CHD') && M.measureIds().includes('KIDNEY'));
check('every scored specialty has a profile', SPECIALTIES.every(s => M.PROFILES[s[0]]));

console.log('\n5. Reasons');
r = one(base({ rows: cardRows(5, 6) }));
check('a reason per weighted factor (cardiology: access carries no weight), strongest first', r.reasons.length === 2 && !r.reasons.some(x => x.factor === 'access') && r.reasons.every(x => x.text.length > 10));
check('reasons name the driving condition', r.reasons.some(x => /heart disease|blood pressure|cholesterol|stroke/.test(x.text)), JSON.stringify(r.reasons));
r = one(base({ rows: cardRows(5, 6), pay: { insuredPct: 91, incomePct: 72 } }));
check('percentiles read as ordinals (91st, 72nd)', JSON.stringify(r.reasons).includes('91st') || JSON.stringify(r.reasons).includes('72nd') || !r.reasons.some(x => /percentile/.test(x.text)), JSON.stringify(r.reasons));
{ const R = ['high', 'medium', 'low']; check('missing benchmarks never raise confidence', R.indexOf(one(base({ rows: cardRows(5, 6), benchmarks: null })).confidence) >= R.indexOf(one(base({ rows: cardRows(5, 6) })).confidence)); }
check('strategy text accompanies every archetype', Object.values(M.ARCHETYPES).every(a => a.strategy.length > 20));

console.log('\n6. Percentile helpers');
check('pct interpolates between anchors', Math.round(M.pct(anchors, 7)) === 63);
check('pct clamps to 5 and 95', M.pct(anchors, 0) === 5 && M.pct(anchors, 99) === 95);
check('pct refuses missing anchors', M.pct(null, 5) === null);
check('rankIn is a percentile within a sample', M.rankIn([1, 2, 3, 4], 3) === 62.5);

console.log('\n7. Specialty membership by NUCC code (phase 3b)');
{
  const TM = require('../v2/assets/taxonomy-map.js');
  const byCode = M.score(base({ specialties: [CARD, DERM], codesFor: l => TM.codesFor(l), rows: [
    // the stored name says cardiology, the code says dermatology: the code wins
    { primary_taxonomy: 'Cardiovascular Disease Physician', taxonomy_code: '207N00000X', latitude: 35, longitude: -90 },
    { primary_taxonomy: 'Cardiovascular Disease Physician', taxonomy_code: '207RC0000X', latitude: 35, longitude: -90 },
    { primary_taxonomy: 'Cardiovascular Disease Physician', taxonomy_code: null, latitude: 35, longitude: -90 }
  ] })).specialties;
  const c = byCode.find(s => s.specialty === CARD[0]), d = byCode.find(s => s.specialty === DERM[0]);
  check('with codesFor, a listing counts under its code\'s specialty, not its name', c.clinicians === 1 && d.clinicians === 1, `card ${c.clinicians}, derm ${d.clinicians}`);
  check('a listing with no code counts in no specialty', c.clinicians + d.clinicians === 2);
  check('every scored specialty has codes', SPECIALTIES.every(s => TM.codesFor(s[0]).length > 0));
}

console.log('\nPlaces patients go: organizations per care type against the national rate');
{
  const T = require('../v2/assets/taxonomy-map.js');
  const codes = M.facilityCodes(T);
  check('every facility type has organization codes, and no clinician code', M.FACILITY_TYPES.every(t => codes[t].length > 0 && codes[t].every(c => !T.get(c).individual)));
  check('a pharmacist is not a pharmacy', !codes.Pharmacies.includes('183500000X') && codes.Pharmacies.includes('3336C0003X'));
  check('low-cost clinics are the safety-net codes', codes['Low-cost clinics'].includes('261QF0400X') && codes['Low-cost clinics'].length === T.safetyNetCodes().length);
  const rows = [
    { npi: 'p1', taxonomy_code: '3336C0003X', latitude: 0.01, longitude: 0 }, { npi: 'p1', taxonomy_code: '3336C0003X', latitude: 0.01, longitude: 0 },
    { npi: 'p2', taxonomy_code: '3336C0003X', latitude: 0.05, longitude: 0 }, { npi: 'u1', taxonomy_code: '261QU0200X', latitude: 0.2, longitude: 0 },
    { npi: 'x1', taxonomy_code: '183500000X', latitude: 0, longitude: 0 }
  ];
  const f = M.facilities({ rows, codesByType: codes, rates: { Pharmacies: 2, 'Urgent care': 0.2, Dental: 1 }, adults: 10000, center: { lat: 0, lng: 0 }, milesBetween });
  const by = t => f.find(x => x.type === t);
  check('a listing repeated in one place counts once', by('Pharmacies').sites === 2);
  check('per 10,000 adults and the ratio to the national rate', by('Pharmacies').per_10k_adults === 2 && by('Pharmacies').ratio === 1 && by('Pharmacies').verdict === 'typical');
  check('above the national rate reads above', by('Urgent care').ratio === 5 && by('Urgent care').verdict === 'above');
  check('nearest site in miles', by('Pharmacies').nearest_miles === 0.7);
  check('no sites reads none', by('Dental').sites === 0 && by('Dental').verdict === 'none');
  check('no national rate: a count and no verdict, never average', by('Labs & imaging').national_per_10k === null && by('Labs & imaging').verdict === 'none' &&
    M.facilities({ rows, codesByType: codes, rates: {}, adults: 10000 }).find(x => x.type === 'Pharmacies').verdict === null);
  const thin = M.facilities({ rows, codesByType: codes, rates: { Pharmacies: 5 }, adults: 10000 }).find(x => x.type === 'Pharmacies');
  check('under half the national rate reads thin', thin.ratio === 0.4 && thin.verdict === 'thin');
  const capped = M.facilities({ rows, codesByType: codes, rates: { Pharmacies: 2 }, adults: 10000, truncated: true }).find(x => x.type === 'Pharmacies');
  check('a capped load is a floor with no verdict', capped.floor === true && capped.verdict === null);
}


console.log('E2SFCA drive-time access (049)');
{
  const crude = one(base({ rows: cardRows(5, 6) }));
  const e2 = one(base({ rows: cardRows(5, 6), accessE2sfca: { 'Heart / cardiology': { per_1k: 0.4, catchment_minutes: 60 } } }));
  check('a stored drive-time figure replaces the crude ratio', e2.evidence.access.basis === 'e2sfca' && e2.evidence.access.per_1k === 0.4 && e2.factors.access === 0, JSON.stringify(e2.evidence.access));
  check('the crude ratio is kept beside it for reference', e2.evidence.access.crude_per_1k === crude.evidence.access.per_1k);
  check('without a stored figure the crude ratio still applies', crude.evidence.access.basis === 'specialty');
  const other = one(base({ rows: cardRows(5, 6), accessE2sfca: { 'Skin / dermatology': { per_1k: 9, catchment_minutes: 60 } } }));
  check('another specialty\'s figure is never used', other.evidence.access.basis === 'specialty');
  const what = one(base({ rows: cardRows(5, 6).concat([{ npi: 'scenario', primary_taxonomy: 'Cardiovascular Disease Physician', latitude: 35, longitude: -90 }]), accessE2sfca: { 'Heart / cardiology': { per_1k: 0.1, catchment_minutes: 60 } } }));
  check('a what-if listing still adds supply on top of the drive-time figure', what.evidence.access.per_1k === 0.11, String(what.evidence.access.per_1k));
  check('the drive-time basis is recorded', e2.evidence.access.basis === 'e2sfca');
}
console.log('ZIP totals (053)');
{
  const rows = cardRows(10, 6);
  const listed = one(base({ rows }));
  const total = one(base({ rows: [Object.assign({}, rows[0], { n: 10, w: 10, sites: 10 })] }));
  check('a ZIP total of n counts the same as n listings', total.clinicians === 10 && total.evidence.access.per_1k === listed.evidence.access.per_1k, JSON.stringify(total.evidence.access));
  const wt = one(base({ rows: [Object.assign({}, rows[0], { n: 10, w: 6, sites: 10 })] }));
  check('its weighted sum sets the rate, the head count stays n', wt.clinicians === 10 && wt.evidence.access.weighted_clinicians === 6);
}
console.log('Two scores, competition as a fact (2026-11-19)');
{
  const r = one(base({ rows: cardRows(5, 6) }));
  check('competition is not weighted', !('competition' in M.WEIGHTS) && Math.abs(M.WEIGHTS.need + M.WEIGHTS.access + M.WEIGHTS.pay - 1) < 1e-9);
  check('competition is still returned as a fact', r.factors.competition != null && r.evidence.competition != null);
  check('no reason cites competition', !(r.reasons || []).some(x => x.factor === 'competition'));
  check('cardiology patient_need is need alone (access share 0)', r.scores.patient_need === Math.round(r.factors.need), JSON.stringify(r.scores));
}
console.log('Learned access weight (2026-11-20)');
{
  const w = M.weightsFor('Dental'), z = M.weightsFor('Heart / cardiology'), h = M.weightsFor('Orthopedics & sports injury'), u = M.weightsFor('Pediatrics (children)');
  check('full share keeps the thirds', Math.abs(w.access - 0.333) < 1e-9 && Math.abs(w.need + w.access + w.pay - 1) < 1e-9);
  check('no share drops access and renormalises', z.access === 0 && Math.abs(z.need + z.pay - 1) < 1e-9 && Math.abs(z.need - 0.333 / (0.333 + 0.334 * 0.5)) < 1e-9);
  check('half share is between', h.access > 0 && h.access < w.access);
  check('a specialty with no outcome test keeps full weight', u.access_share === 1);
  check('every table entry is a scored specialty', Object.keys(M.ACCESS_SHARE).concat(Object.keys(M.UNVALIDATED), Object.keys(M.NEED_SHARE), Object.keys(M.PAY_SHARE)).every(l => SPECIALTIES.some(s => s[0] === l)));
  const onc = M.weightsFor('Cancer care / oncology'), rh = M.weightsFor('Arthritis / rheumatology');
  check('learned need: none drops need (oncology rests on pay)', onc.need === 0 && onc.access === 0 && Math.abs(onc.pay - 1) < 1e-9);
  check('learned pay: none drops pay (rheumatology rests on need)', rh.pay === 0 && Math.abs(rh.need - 1) < 1e-9);
  check('learned shares are reported', onc.need_share === 0 && onc.pay_share === 0.5 && w.need_share === 1 && w.pay_share === 1);
  check('no specialty loses every weight', SPECIALTIES.every(s => { const x = M.weightsFor(s[0]); return Math.abs(x.need + x.access + x.pay - 1) < 1e-9; }));
  const r = one(base({ rows: cardRows(5, 6) }));
  check('per-specialty weights are returned', r.weights && r.weights.access === 0);
  check('the score ignores access when its share is 0', Math.abs(r.score - (r.factors.need * z.need + r.factors.pay * z.pay) / (z.need + z.pay)) <= 1, JSON.stringify([r.score, r.factors]));
  check('viability is ability to pay', r.scores.viability === (r.factors.pay == null ? null : Math.round(r.factors.pay)));
}
console.log('Payer yield (2026-11-20)');
{
  const lo = one(base({ rows: cardRows(5, 6), pay: { insuredPct: 90, incomePct: 50, yieldPct: 20 } }));
  const hi = one(base({ rows: cardRows(5, 6), pay: { insuredPct: 90, incomePct: 50, yieldPct: 80 } }));
  check('yield replaces the insured rate in pay', lo.factors.pay === 29 && hi.factors.pay === 71 && hi.evidence.pay.basis === 'payer_yield', JSON.stringify([lo.factors.pay, hi.factors.pay]));
  const old = one(base({ rows: cardRows(5, 6), pay: { insuredPct: 90, incomePct: 50 } }));
  check('no yield keeps the insured rate', old.factors.pay === 78 && old.evidence.pay.basis === 'insured');
  check('payer mix shares', JSON.stringify(M.payerMix({ insured: 0.9, employer: 60, direct: 0, tricare: 0, medicare: 25, medicaid: 15 })) === '{"commercial_pct":60,"medicare_pct":25,"medicaid_pct":15,"uninsured_pct":10}');
}
console.log('Back-test evidence (2026-11-25)');
{
  const E = M.EVIDENCE, rows = Object.values(E);
  check('16 ahead, 7 behind, 10 tied, as in the report', rows.filter(r => r[3] > 0).length === 16 && rows.filter(r => r[3] < 0).length === 7 && rows.filter(r => r[3] === 0).length === 10);
  check('every evidence label is a scored specialty', Object.keys(E).every(l => SPECIALTIES.some(x => (Array.isArray(x) ? x[0] : x) === l)), Object.keys(E).filter(l => !SPECIALTIES.some(x => (Array.isArray(x) ? x[0] : x) === l)).join(', '));
  check('dental text carries its figures', /0\.43 vs 0\.13, 2,978 counties/.test(M.evidenceText('Dental')));
  check('a flagged specialty says read with care', /with care/.test(M.evidenceText('Cancer care / oncology')));
  check('no row says no test', /No hospital-outcome back-test/.test(M.evidenceText('Pediatrics (children)')));
  check('every caution specialty is behind HPSA', Object.keys(M.UNVALIDATED).every(l => E[l] && E[l][3] < 0));
}
check('a specialty inside a sentence keeps its initials', [['Behavior therapy (ABA)', 'behavior therapy (ABA)'], ["Women's health / OB-GYN", "women's health / OB-GYN"], ['Nursing (RN, LPN)', 'nursing (RN, LPN)'], ['Heart / cardiology', 'heart / cardiology']].every(x => M.lowerName(x[0]) === x[1]) && M.lowerName(null) === '');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
