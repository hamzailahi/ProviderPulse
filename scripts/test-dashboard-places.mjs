// The market dashboard's four places, its Answer screen and the new labels
// (2026-12-23, docs/dashboard-rework.md, steps 5 to 7).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../v2/assets/market-model.js'), W = require('../v2/assets/answer-words.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.error('FAIL', m, x === undefined ? '' : JSON.stringify(x)); } };
const read = f => readFileSync('v2/' + f, 'utf8');
const html = read('index.html'), ui = read('assets/dashboard-ui.js'), v3 = read('assets/dashboard-v3.js'), core = read('assets/dashboard-core.js');
const fnSrc = (src, n) => { const i = src.search(new RegExp('^( *)function ' + n + '\\(', 'm')), pad = src.slice(i).match(/^ */)[0]; return src.slice(i, src.indexOf('\n' + pad + '}\n', i) + pad.length + 3); };

// Labels: display only. The stored names and the opening rule do not move.
ok(M.ARCHETYPES.prime.name === 'Prime expansion' && M.ARCHETYPES.balanced.name === 'Balanced', 'the names zip_market_scores stores are unchanged');
ok(M.labelFor('prime', 'Heart / cardiology') === 'Strong opening' && M.labelFor('safety_net', 'Chiropractic') === 'Opening, weaker coverage', 'tested openings');
ok(M.labelFor('prime', 'Pediatrics (children)') === 'Possible opening, not tested', 'an untested opening says so');
const against = Object.keys(M.EVIDENCE).filter(s => M.EVIDENCE[s][3] < 0).concat(Object.keys(M.UNVALIDATED));
ok(against.length && against.every(s => M.labelFor('prime', s) === 'Not a clear opening'), 'a specialty whose back-test went against the score is never called an opening');
ok(M.labelFor('latent', 'Dental') === 'Few clinicians, less need' && M.labelFor('crowded_premium', 'Dental') === 'Already crowded' && M.labelFor('saturated') === 'Already crowded' && M.labelFor('unserved') === 'None listed nearby' && M.labelFor(undefined) === 'Not enough data', 'the rest');
// Every label that reads as an opening is one MarketModel.openings would list.
const specs = [...new Set(Object.keys(M.EVIDENCE).concat(against, ['Pediatrics (children)', 'Dental']))];
ok(Object.keys(M.ARCHETYPES).every(a => specs.every(s => /opening/i.test(M.labelFor(a, s).replace('Not a clear opening', '')) === !!M.openings([{ specialty: s, archetype: a, score: 80, clinicians: 3 }]).length)), 'labels and the openings list agree for every specialty');

// The answer's words.
const row = (specialty, archetype, f, extra) => Object.assign({ specialty, archetype, score: 60, factors: f, weights: { need: 1, access: 1, pay: 1 }, confidence: 'high', caveats: [], clinicians: 4,
  evidence: { need: { parts: [{ label: 'heart disease', measure: 'CHD', percentile: f.need }] }, access: { basis: 'e2sfca', catchment_minutes: 60, per_1k: 0.2, national_per_1k: 0.24 }, pay: { payer_mix: { commercial_pct: 60, medicare_pct: 20, medicaid_pct: 15, uninsured_pct: 5 } } } }, extra);
const d = { zip: '38017', state: 'TN', catchment: { zip_count: 11, furthest_miles: 10, adults_18plus: 245100 } };
const text = a => JSON.stringify(a);
let a = W.build(d, row('Heart / cardiology', 'prime', { need: 80, access: 75, pay: 62 }));
ok(a.tone === 'open' && /strong opening/.test(a.head) && a.reasons.length === 3 && a.reasons.every(r => r.mark === 'up'), 'strong: a yes and three reasons', a);
ok(a.reasons.every(r => r.sources.length) && a.reasons.every(r => /38017|TN|US/.test(r.title + r.short)), 'each reason names its area and its sources');
ok(a.area === 'Covers 38017 and its 10 nearest ZIPs, up to 10 miles out: 245,100 adults.', 'the area it covers', a.area);
ok(/The score alone is not the answer\. An opening needs both high need and few clinicians, so a place can score well and still not be one\./.test(a.scoreLine), 'the score is explained beside it');
a = W.build(d, row('Heart / cardiology', 'saturated', { need: 34, access: 20, pay: 30 }));
ok(a.head === 'Already crowded.' && a.reasons.every(r => r.mark === 'down'), 'weak', a);
a = W.build(d, row('Pediatrics (children)', 'prime', { need: 88, access: 80, pay: 95 }));
ok(a.tone === 'check' && /not tested yet/.test(a.head) && a.sure.record[0] === 'Not tested', 'untested', a);
a = W.build(d, row('Hospice & palliative care', 'prime', { need: 88, access: 80, pay: 95 }));
ok(/Not a clear opening/.test(a.head) && /did not hold up/.test(a.sub) && a.sure.record[0] === 'Weak', 'back-test against: not an opening, and why', a);
a = W.build(d, row('Heart / cardiology', 'balanced', { need: null, access: null, pay: null }, { score: null, evidence: {}, clinicians: null, confidence: 'low' }));
ok(a.score === null && a.reasons.every(r => r.mark === 'unknown') && /not counted as (zero|average)/.test(text(a)) && a.sure.data[0] === 'Thin' && !/undefined|NaN|null per|\bnull,? of/.test(text(a.reasons)), 'missing figures are unknown, never zero or average', a);
ok(W.notScorable('No population data for this ZIP, so it cannot be scored') && !W.notScorable('Scoring is unavailable right now') && !W.notScorable(''), 'no data is told apart from a failed read');

// Four places. Every old tab has one, and each panel is on the page once.
const places = [...html.matchAll(/<button[^>]*data-go="(\w+)"/g)].map(m => m[1]);
ok(places.join() === 'answer,where,facts,ask', 'four places', places);
const TAB = new Function('return ' + ui.match(/TAB_PLACE = (\{[\s\S]*?\});/)[1])();
ok(['insights', 'demographics', 'health', 'procedures', 'ai', 'reports'].every(t => places.includes(TAB[t])), 'every old tab opens a place', TAB);
for (const id of ['insights-panel', 'dashboard-panel', 'health-panel', 'procedures-panel', 'ai-panel', 'reports-panel', 'care-panel', 'map', 'filter-rail', 'where-cards', 'hpsaMetrics', 'addressInput', 'ctx-spec', 'dbStatus', 'closePanelBtn'])
  ok(html.split('id="' + id + '"').length === 2, 'on the page once: ' + id);
ok(['market-model', 'answer-words', 'dashboard-v3'].map(f => html.indexOf('src="assets/' + f + '.js"')).every((x, i, l) => x > 0 && (!i || x > l[i - 1])), 'scripts load in order');

// Links. &place= wins; pins and addresses open Where; the rest open Answer.
const lp = new Function(fnSrc(ui, 'linkPlace') + ';return linkPlace')();
const L = { '': 'answer', '#q=38017': 'answer', '#q=38017&spec=Dental': 'answer', '#zip=38017&tax=Dentist': 'answer', '#q=38017&spec=Dental&place=facts': 'facts', '#q=38017&place=ask': 'ask', '#q=38017&place=nope': 'answer',
  '#pin=35,-89,Sample': 'where', '#goto=1 Main St': 'where', '#zip=38017&rec=1&pins=x': 'where', '#zip=38017&rec=1&pins=x&place=answer': 'answer' };
for (const h in L) ok(lp(h) === L[h], 'link ' + (h || '(none)') + ' opens ' + L[h], lp(h));
ok(!/switchTab\('insights', true\)/.test(v3) && /linkPlace\(location\.hash/.test(v3), "the page starts on the link's place, so it is not dropped");

// States: a failure never shows a number.
const pa = fnSrc(v3, 'paintAnswer');
ok(/never counted as zero/.test(pa) && /notScorable/.test(pa) && /could not load/.test(pa), 'loading, failed and no-data are separate');
ok(!/d\.score\b/.test(v3), 'the whole-area score is not shown');
// One specialty picker for the area; Reports keeps its own linked list.
ok(!/id="specialty-select"/.test(html) && (v3.match(/'specialty-select'[^)]*\}/g) || []).length >= 1, 'one picker, in the place line');
// The map key names both claimed-practice pins.
ok(/lg-pin open/.test(v3) && /registry has not confirmed/.test(v3) && /\.lg-pin\.open/.test(read('assets/dashboard-v3.css')), 'the hollow green ring is in the map key');
ok(/drawLocationPins/.test(core + ui + v3 + read('assets/dashboard-map.js')), 'and is still drawn');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
