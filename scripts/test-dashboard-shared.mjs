// The dashboard's shared choices and its wording (2026-12-23): one specialty for
// every picker, a need reason that names what it is compared with, counts that
// name their area, procedures that survive a redraw, Medicaid first for
// children's care, and the phone width on every page.
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url), M = req('../v2/assets/market-model.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.error('FAIL', m); } };
const read = f => readFileSync('v2/' + f, 'utf8');
const v3 = read('assets/dashboard-v3.js'), ui = read('assets/dashboard-ui.js'), mp = read('assets/dashboard-map.js'), core = read('assets/dashboard-core.js'), pr = read('assets/dashboard-procedures.js');
const fnSrc = (src, n, end = '\n}\n') => { const i = src.indexOf('function ' + n + '('); if (i < 0) throw new Error('no ' + n); return src.slice(i, src.indexOf(end, i) + end.length); };

// Phone width: a page without this line is drawn at computer width and shrunk.
for (const f of readdirSync('v2').filter(x => x.endsWith('.html')))
  ok(/<meta name="viewport" content="width=device-width, initial-scale=1/.test(read(f)), f + ' tells a phone to use its own width');

// Need wording. PLACES measures rank among US ZIPs, age shares in the state.
const reason = (specialty, parts, v) => {
  // explain() is private; read it as the page does, through the source.
  const src = read('assets/market-model.js'), part = src.slice(src.indexOf('  var NEED_VS'), src.indexOf("  // Share of values strictly below v") > src.indexOf('  var NEED_VS') ? src.indexOf("  // Share of values strictly below v") : src.length);
  const body = part.slice(0, part.indexOf('\n  }\n', part.indexOf('function explain(')) + 5);
  return new Function('MEASURE_NAME', 'ord', body + ';return explain')(M.MEASURE_NAME, n => String(n))('need', v, { parts }, specialty);
};
const us = { measure: 'CHD', percentile: 70 }, st = { demo: 'over65', label: 'residents 65+', percentile: 40 }, kid = { demo: 'under18', label: 'children under 18', percentile: 88 };
let t = reason('Pediatrics (children)', [kid], 88);
ok(t === 'Modelled need is higher than in most ZIPs in the state (percentile 88), from the share of children under 18 alone.', 'age alone: the state, never the US: ' + t);
t = reason('x', [us], 71); ok(/higher than in most US ZIPs \(percentile 71\)/.test(t) && !/state/.test(t), 'health measures alone: the US: ' + t);
t = reason('x', [us, st], 34); ok(/below average \(average percentile 34\)/.test(t) && /ZIPs across the US, the share of residents 65\+ with ZIPs in the state/.test(t) && !/than in most/.test(t), 'both: each named, no single claim: ' + t);
t = reason('x', [us], 50); ok(/about average among US ZIPs/.test(t), 'the middle reads as a sentence: ' + t);
t = reason('x', [us], 20); ok(/lower than in most US ZIPs/.test(t), 'low need: ' + t);
ok(M.needScope([kid]) === 'state' && M.needScope([us]) === 'us' && M.needScope([us, st]) === 'mixed' && M.needVs(kid) === 'ZIPs in the state' && M.needVs(us) === 'US ZIPs', 'one rule for the page and the server');
for (const f of ['assets/market-model.js', 'assets/dashboard-v3.js', 'netlify/functions/market-assistant.js', 'register-provider.html'])
  ok(!/than most of the US|every other ZIP in the country/.test(read(f)), f + ' has no blanket US comparison');
const ev = new Function('MarketModel', 'ordinal', 'fmtN', 'money', fnSrc(v3, 'evidenceLine') + ';return evidenceLine')(M, n => n + 'th', String, String);
t = ev('need', { parts: [us, st] }); ok(/of US ZIPs/.test(t) && /of ZIPs in the state/.test(t), 'score details name both: ' + t);
t = ev('need', { parts: [kid] }); ok(/among ZIPs in the state/.test(t) && !/US/.test(t), 'score details name the state: ' + t);
const ma = read('netlify/functions/market-assistant.js');
const plain = new Function(fnSrc(ma, 'plainEvidence') + ';return plainEvidence')();
const p = plain({ need: { basis: 'measures', parts: [Object.assign({ value: 7 }, us), kid] } }, { state: 'TN' });
ok(p.need.parts[0].compared_with === 'ZIPs across the US' && p.need.parts[0].percentile === 70 && p.need.parts[1].compared_with === 'ZIPs in TN' && p.need.parts[1].percentile === 88, 'Ask AI and reports receive the comparison with each figure');

// One specialty. Every picker goes through applySpecialty, which tells the rest.
const own = v3.split('\n').filter(l => /focusSpec = /.test(l) && !/^var /.test(l.trim()));
ok(own.every(l => /focusSpec = (label \|\| null|null)/.test(l)), 'nothing sets the specialty on its own: ' + own.join(' | '));
ok(/applySpecialty\(label\)/.test(fnSrc(v3, 'pickInPanel')) && (v3.match(/pickInPanel\(/g) || []).length >= 2 && (v3.match(/fold\('others', '[^']+', rankBody\(d, M, /g) || []).length === 2, 'the answer and the question share the ranked list and its pick');
ok(/spec\.addEventListener\('change', function \(\) \{ applySpecialty\(spec\.value\); \}\);/.test(v3) && !/dataset\.touched/.test(v3), 'so does Reports');
ok(/function currentSpec\(\) \{ return sharedSpec\(\); \}/.test(v3) && /function spec\(\) \{ return sharedSpec\(\); \}/.test(v3), 'Ask AI and Health read it back');
const ap = fnSrc(v3, 'applySpecialty');
ok(/paintInsights\(\);\s*tellSpecialty\(\);/.test(ap), 'All specialties repaints and tells the rest too');
const shared = (chosen, model, mine) => new Function('focusSpec', '$', 'lastScore', 'pickHeadline', 'mySpec', fnSrc(v3, 'chosenSpec') + fnSrc(v3, 'sharedSpec') + ';return sharedSpec()')(
  chosen, () => ({ value: '' }), model && { model: { specialties: [1] } }, () => model, mine && { label: mine });
ok(shared('Dental', { specialty: 'Eye care' }, 'Urology') === 'Dental' && shared(null, { specialty: 'Eye care' }, null) === 'Eye care' && shared(null, null, 'Urology') === 'Urology' && shared(null, null, null) === null, 'a pick, then what the verdict shows, then their own');
const uns = (c) => new Function('chosenSpec', fnSrc(v3, 'unscoredNote') + ';return unscoredNote')(() => c)({ specialties: [{ specialty: 'Eye care' }] }, { specialty: 'Eye care' });
ok(uns('Eye care') === null && /^X is on the map but has no score, so this shows Eye care/.test(uns('X')), 'a specialty we do not score is explained, not swapped silently');

// The map can show less than the score counts, and one sentence says so (2026-12-28).
{
  const mapSrc = readFileSync(new URL('../v2/assets/dashboard-map.js', import.meta.url), 'utf8'), src = fnSrc(mapSrc, 'mapFewer', '\n        }\n');
  const few = (o = {}) => new Function('window', 'specialtyCodeSet', 'selectedTaxonomies', 'taxonomies', 'hiddenGroupings', 'selectedSources', 'bigArea', 'groupedData', 'TaxonomyMap', 'groupingKey', src + ';return mapFewer')(
    { ppEveryone: !!o.every }, o.codes ? new Set(o.codes) : null, new Set(o.names || ['x', 'y']), new Set(['x', 'y']), new Set(o.hidden || []), new Set(o.sources || ['clinic', 'individual', 'secondary']), o.big || null,
    { a: { practices: [{ _src: 'individual', 'Taxonomy Code': '1', 'Primary Taxonomy': 'x' }, { _src: 'clinic', 'Taxonomy Code': '2', 'Primary Taxonomy': 'y' }] } }, { get: c => ({ g: c }) }, (e, p) => (p ? 'I|' : 'O|') + e.g)(['1', '2']);
  ok(few() === '' && few({ codes: ['1', '2'] }) === '' && few({ every: true, codes: ['1'] }) === '', 'everything on the map: nothing to say');
  ok(few({ codes: ['1'] }) === 'types' && few({ codes: ['9'] }) === '', 'fewer types than the score, and another specialty altogether');
  ok(few({ names: ['x'] }) === 'some' && few({ hidden: ['O|2'] }) === 'some' && few({ sources: ['clinic'] }) === 'some' && few({ hidden: ['I|2'] }) === '', 'types, groups or sources switched off, and only where they hide a listing the score counts');
  const big = { zips: ['1'], counts: { zips: { 1: { c: { 2: 4 }, i: { 1: 3 } } } }, names: new Map([['1', 'x'], ['2', 'y']]) };
  ok(few({ big, hidden: ['I|1'] }) === 'some' && few({ big, hidden: ['I|2'] }) === '', 'the same for an area shown by counts');
  const M2 = createRequire(import.meta.url)('../v2/assets/market-model.js');
  const say = (f, t) => new Function('mapFewer', 'types', 'TaxonomyMap', 'MarketModel', 'typeWords', fnSrc(v3, 'fewerNote') + ';return fewerNote')(() => f, t, { codesFor: () => [] }, M2, M2.lowerName)({ specialty: 'Pediatrics (children)' });
  ok(say('types', { name: 'Pediatric physicians' }) === 'The map shows only pediatric physicians; the score counts everyone in pediatrics.' && say('some', null) === 'The map leaves some types out; the score counts everyone in pediatrics.' && say('', null) === '', 'one short sentence, or none');
}
// Nobody of the kind asked for in one ZIP: the same search within 10 miles.
{
  const run = (o = {}) => new Function('search', 'loadedQ', 'chosenSpec', 'types', 'homePending', 'partLoaded', 'zipsWithClinics', 'groupedData', 'TaxonomyMap', 'MarketModel', 'isJob', 'zip5', 'typeWords', fnSrc(v3, 'noneInZip') + ';return noneInZip()')(
    o.search || { state: '' }, o.q || '38066', () => 'spec' in o ? o.spec : 'Dental', o.types || null, false, !!o.part, new Set(o.q ? [] : ['38066']), { a: { practices: [{ 'ZIP Code': o.zip || '38066', 'Taxonomy Code': o.code || '9' }] } }, { codesFor: () => ['1', '2'] },
    { lowerName: x => x.toLowerCase() }, w => /ists$/.test(w), z => z, x => x.toLowerCase());
  ok(run().words === 'No dental listings were found in ZIP 38066.' && run({ types: { codes: ['1'], name: 'Dentists' } }).words === 'No dentists are listed in ZIP 38066.', 'none of the kind: it says so');
  ok(run({ code: '1' }) === null && run({ code: '1', zip: '38017' }) !== null && run({ spec: null }) === null, 'not when one is listed there, and not when no kind was asked for');
  ok(run({ part: true }) === null && run({ search: { state: 'failed', q: '38066', msg: 'x' } }) === null && run({ search: { state: 'loading', q: '38066' } }) === null && run({ q: 'Memphis, TN' }) === null, 'never after a failed or unfinished load, nor for a city');
  ok(run({ search: { state: 'none', q: '72000', msg: 'No providers found' }, spec: null }).zip === '72000', 'a ZIP with no listings at all gets the button too');
  ok(/omniSearch\('within ' \+ AskBox\.NEAR_MILES/.test(fnSrc(v3, 'widen')), 'and the button searches within the usual near distance');
}

// Counts say what they cover.
ok(!/matching provider type/.test(ui) && ui.indexOf('renderMap();', ui.indexOf('function applyNavigatorTaxonomyFilter')) < ui.indexOf('sayCount(label'), 'the map note is counted after the map is redrawn');
const mapJs = readFileSync(new URL('../v2/assets/dashboard-map.js', import.meta.url), 'utf8'), note = { textContent: '' };
// The words of the map note, lifted out: who is shown, in people and not rows.
const SAY = 'const noStreet = a => String(a || "").startsWith("Exact address not shown"); let bigArea = null, bigTally = null, countNote, hiddenGroupings = new Set(), specialtyCodeSet = null, selectedTaxonomies = new Set(), taxonomies = new Set(), unplacedCount = 0; const sayOffices = (n) => { window.offices = n; };' + mapJs.slice(mapJs.indexOf('const isJob = '), mapJs.indexOf('\n', mapJs.indexOf('const ofWhat = '))) + ['whoShown', 'whoWords', 'inPlace', 'sayCount'].map(f => { const at = mapJs.indexOf('function ' + f + '('), one = mapJs.slice(at, mapJs.indexOf('\n', at)); return /\}$/.test(one) ? one + '\n' : fnSrc(mapJs, f, '\n        }\n'); }).join('');
const row = (i, src) => ({ NPI: String(i), _src: src || 'individual' }), rows = (n, src) => Array.from({ length: n }, (_, i) => row(i, src));
const say = (n, a, label, part) => { new Function('currentlyVisiblePractices', 'markers', 'mapPlaceWords', 'document', 'window', SAY + (globalThis.setUp || '') + ';return sayCount')(Array.isArray(n) ? n : rows(n), Array(a).fill(0), () => 'ZIP 38017', { getElementById: () => note }, { ppEveryone: false })(label, part); return note.textContent; };
ok(say(64, 28, 'dental') === '64 clinicians in dental, at 28 addresses, in ZIP 38017', 'the map note gives people, addresses and the ZIP: ' + note.textContent);
ok(say(64, 28, 'cardiologists') === '64 clinicians listed as cardiologists, at 28 addresses, in ZIP 38017', 'a job name reads as one: ' + note.textContent);
ok(say(1, 1, 'dental') === '1 clinician in dental, at 1 address, in ZIP 38017' && say(1200, 300, 'every', true) === 'At least 1,200 clinicians, at 300 addresses, in ZIP 38017' && say(0, 2, 'dental') === '0 clinicians in dental on the map, in ZIP 38017', 'one, everyone, at least, and none: ' + note.textContent);
ok(say([...rows(3), ...rows(2, 'clinic'), ...rows(3, 'secondary')], 5, 'dental') === '3 clinicians and 2 organizations in dental, at 5 addresses, in ZIP 38017', 'a second office counts nobody twice: ' + note.textContent);
ok(say([...rows(3), { ...row(9), 'Primary Practice Address': 'Exact address not shown, ZIP 38017' }], 4, 'every') === '4 clinicians, at 3 addresses, in ZIP 38017. 1 listing has no exact address shown', 'a hidden street is not counted as an address: ' + note.textContent);
ok(say(rows(2, 'clinic'), 2, 'every') === '2 organizations, at 2 addresses, in ZIP 38017' && say(rows(2), 0, 'every') === '2 clinicians, none of them on the map, in ZIP 38017', 'organizations alone, and listings with no place on the map: ' + note.textContent);
globalThis.setUp = "taxonomies.add('a').add('b'); selectedTaxonomies.add('a');"; ok(say(9, 3, 'every') === '9 clinicians of the types you chose, at 3 addresses, in ZIP 38017', 'types picked by hand are said: ' + note.textContent); globalThis.setUp = '';
{
  const core = readFileSync(new URL('../v2/assets/dashboard-core.js', import.meta.url), 'utf8');
  ok((core.match(/countWhenDrawn\(clinicData\);/g) || []).length === 3 && !/Loaded [^\n]*(providers'|ZIPs`|cities`);/.test(core), 'a finished search gives the count drawn on the map, the key\'s number, never the rows read');
}
// One listing and one extra office: the note and the numbered circles count the listing only.
{
  const markers = [{}], onMap = [], cluster = [];
  const add = new Function('markers', 'map', 'window', 'clusterLayer', fnSrc(ui, 'addExtraPin', '\n        }\n') + ';return addExtraPin')(markers, 'map', { clusterLayer: 1 }, { addLayer: m => cluster.push(m) });
  add({ addTo(m) { onMap.push(m); return this; } });
  new Function('currentlyVisiblePractices', 'markers', 'mapPlaceWords', 'document', 'let window = {}; ' + SAY + ';return sayCount')([row(1)], markers, () => 'ZIP 38017', { getElementById: () => note })('heart / cardiology');
  ok(note.textContent === '1 clinician in heart / cardiology, at 1 address, in ZIP 38017', 'an extra office is not an address of the listing: ' + note.textContent);
  ok(onMap.join() === 'map' && markers.length === 2 && !cluster.length, 'the extra pin is on the map and in no numbered circle');
  ok((ui.match(/addExtraPin\(marker\);/g) || []).length === 2 && !/clusterLayer\.addLayer/.test(ui), 'both kinds of extra pin are added that way');
  const words = new Function(fnSrc(v3, 'extraPinWords') + ';return extraPinWords')();
  ok(/^1 extra pin is on the map now: .*It is not counted/.test(words(1)) && /^3 extra pins are .*They are not counted/.test(words(3)) && /row\.hidden = !n/.test(v3) && /onExtraPins\(markers\.filter\(m => m\.extraPin\)\.length\)/.test(mapJs), 'the symbols say so when there are any');
}
ok(/countNote && !pinsWait && said\.textContent === countNote\.text\) sayCount\(countNote\.label/.test(fnSrc(mapJs, 'renderMap', '\n        }\n')) && /How many addresses are close together, not how many listings/.test(v3), 'it follows a switch or a circle, and the symbols say what a bubble counts');
const cl = new Function('search', 'mapListings', 'partLoaded', 'fmtN', 'inPlace', 'catchWords', fnSrc(v3, 'countsLine') + ';return countsLine')({ state: '' }, () => 1, false, String, () => 'in ZIP 38017', () => 'this ZIP and its 10 nearest (within 10 mi)');
t = cl({ catchment: {} }, { specialty: 'Heart / cardiology', clinicians: 104, evidence: { access: { basis: 'e2sfca', catchment_minutes: 60 } } });
ok(t === 'On the map: 1 listing at addresses in ZIP 38017. Behind the score: 104 listings in this ZIP and its 10 nearest (within 10 mi). Its rate per 1,000 adults covers a wider area, about 60 minutes by car.', 'both numbers and the drive-time rate name their own area: ' + t);
t = new Function('search', 'mapListings', 'partLoaded', 'fmtN', 'inPlace', 'catchWords', fnSrc(v3, 'countsLine') + ';return countsLine')({ state: 'loading' }, () => { throw new Error('old listings counted'); }, false, String, () => '', () => 'this ZIP')({ catchment: {} }, { specialty: 'Dental', clinicians: 4 });
const some = new Function('search', 'mapListings', 'partLoaded', 'fmtN', 'inPlace', 'catchWords', fnSrc(v3, 'countsLine') + ';return countsLine')({ state: '' }, () => 9, true, String, () => 'in Houston', () => 'this ZIP')({ catchment: {} }, { specialty: 'Dental', clinicians: 4 });
ok(/^On the map: at least 9 listings/.test(some), 'a partly loaded area says at least: ' + some);
ok(t === null, 'an answer that is in before its listings does not count the old ones: ' + t);
ok(!/within the catchment/.test(fnSrc(v3, 'evidenceLine')), 'no "within the catchment"');

// Procedures: a redraw must not wipe what loaded, and a late reply for an old area is dropped.
const up = mp.slice(mp.indexOf('function updateDemographics()'));
ok(/if \(!areaPanelZips\.length && !procZips\.length\) \{[^}]*placesMetrics[^}]*proceduresContent[^}]*\}/.test(up) && (up.match(/getElementById\('proceduresContent'\)/g) || []).length === 1, 'the "click a ZIP" prompt shows only while nothing is loaded');
ok(/if \(panelNarrowed !== zipPadded\)/.test(up), 'a clicked ZIP loads once, not on every redraw');
ok(/areaPanelZips = allLoadedZips;/.test(core), 'a search records its area');
ok(/procSource !== 'medicare' \|\| procKey\(\) !== area/.test(ui) && /procSource !== src \|\| procKey\(\) !== area/.test(pr), 'a late reply for another area is dropped');

// Children's care: Medicaid by itself, never remembered, and a reader's own pick stands.
const box = { log: [], store: {} };
const mk = new Function('box', 'procSource', 'document', 'localStorage', 'otherProcData', 'renderOtherProcedures',
  pr.slice(pr.indexOf('const MEDICAID_FIRST ='), pr.indexOf('function procSpecNote()')) +
  'function setProcSource(src, keep, auto) { procSource = src; if (!auto) { procBefore = null; box.store.src = src; } } return { spec: procForSpecialty, pick: s => setProcSource(s, ""), now: () => procSource };');
let x = mk(box, 'medicare', { getElementById: () => null }, {}, null, () => {});
x.spec('Pediatrics (children)'); ok(x.now() === 'medicaid' && box.store.src === undefined, 'pediatrics moves to Medicaid without being remembered');
x.spec('Dental'); ok(x.now() === 'medicare', 'leaving it goes back');
x.spec('Pediatrics (children)'); x.pick('medicare'); ok(x.now() === 'medicare', 'Medicare can still be picked');
x.pick('hospital'); x.spec('Dental'); ok(x.now() === 'hospital', 'and a pick stands');
const kids = fnSrc(v3, 'drawProcMedicaidFirst');
ok(kids.indexOf("'Medicaid: '") < kids.indexOf("'Medicare: '") && kids.indexOf('MEDICAID_FIRST_WHY') < kids.indexOf("'Medicaid: '"), 'the card gives the reason, Medicaid, then Medicare');
ok(/Medicaid billing did not load/.test(kids) && /No Medicaid billing by/.test(kids) && /did not load for this area/.test(kids), 'a failed load and none billed read differently');
ok(/lead that section with Medicaid/.test(v3) && /for pediatrics lead with Medicaid/.test(ma), 'reports and Ask AI follow the same order');

// ---- the note on the map: one short line, the rest under Details (2026-12-28) ----
{ const src = readFileSync('v2/assets/dashboard-core.js', 'utf8');
  const [line, text] = ['loadLineFor', 'loadWarningFor'].map(n => new Function('PROVIDER_SOURCE_CAP', 'SOURCE_WORDS', fnSrc(src, n, '\n        }\n') + ';return ' + n)(25000, { clinics: 'practices', provider_individuals: 'clinicians' }));
  const big = Object.assign([], { capped: ['clinics', 'provider_individuals'], failed: [] }), down = Object.assign([], { capped: [], failed: ['clinics'] }), whole = Object.assign([], { capped: [], failed: [] });
  ok(line(big, true) === 'Only part of this city. Search a ZIP.' && !/city or ZIP/.test(text(big, true)) && /Search a ZIP for full coverage/.test(text(big, true)), 'someone who searched a city is told to search a ZIP');
  ok(/Search a city or ZIP/.test(line(big)) && /Search a city or ZIP/.test(text(big)), 'a state search may still pick a city');
  ok(/did not load/.test(line(down, true)) && !/part of/.test(line(down, true)), 'a failed load is said as one');
  ok(line(whole, true) === '' && text(whole, true) === '', 'a whole area has no note');
  ok([line(big), line(big, true), line(down, true), line(whole, true, 'x')].every(l => l && l.length <= 60), 'the short line stays short');
  const key = readFileSync('v2/assets/dashboard-key.js', 'utf8'); ok(/some = typeof partLoaded !== 'undefined' && partLoaded/.test(key) && /some \? 'At least ' : ''/.test(key), 'the key says "At least" whenever the note does'); }

console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
