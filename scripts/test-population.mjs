// The population switch (v2/assets/population.js, 2026-12-23): the new count is
// used only with the new averages, one figure everywhere, a ZIP with nobody
// counted says so, and no specialty score or label moves. The site's own scoring
// code runs on 720 real ZIP codes with invented figures, 130 of them filed under
// a wrong state in the older table, as 122 were live.
//
// node scripts/test-population.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { memory, scorers, assignStates, stateTotals, averages, withAverages, withoutVersion, compareZip, newDirectory, pickZip } from './lib/population-dry-run.mjs';
const require = createRequire(import.meta.url);
const P = require('../v2/assets/population.js'), ZS = require('../v2/assets/zip-state.js'), MM = require('../v2/assets/market-model.js');
const { SCORED } = require('../v2/assets/specialties.js'), TM = require('../v2/assets/taxonomy-map.js'), Q = require('../v2/netlify/functions/lib/query-plan.js');
const read = p => readFileSync(new URL('../v2/' + p, import.meta.url), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.error('FAIL', m, x === undefined ? '' : JSON.stringify(x).slice(0, 500)); } };
process.env.SUPABASE_URL = 'https://db.test'; process.env.SUPABASE_ANON_KEY = 'k';

// ---- 720 ZIPs in six states -----------------------------------------------------
let s0 = 11; const rnd = () => (s0 = (s0 * 16807) % 2147483647) / 2147483647, int = (a, b) => Math.round(a + rnd() * (b - a));
const STATES = ['TN', 'VA', 'WV', 'KY', 'MD', 'CO'], codes = SCORED.slice(0, 12).map(s => TM.codesFor(s[0])[0]);
const t = { demographics: [], census: [], zipCounties: [], shortages: [], medicare: [], benchmarks: [], extraCentres: [], centres: [], popCentres: [], placesByZip: new Map(), accessByZip: new Map(), countsByZip: new Map(), dir: newDirectory() };
let id = 1; const wrong = [], people = {};
STATES.forEach((st, i) => {
  const zips = []; for (let z = Number(ZS.ranges(st)[0][0]); zips.length < 120; z++) { const p = String(z).padStart(5, '0'); if (ZS.stateOf(p) === st) zips.push(p); }
  const fips = { TN: '47', VA: '51', WV: '54', KY: '21', MD: '24', CO: '08' }[st] + '001';
  t.shortages.push({ id: i + 1, state: st, hpsa_score: 12, hpsa_type: 'Geographic', discipline: 'Primary Care', county: 'Sample' });
  t.medicare.push({ fips, state: st, county: 'Sample', total_benes: 1000, original_medicare_benes: 600, ma_and_other_benes: 400, data_month: 'August', data_year: 2026 });
  zips.forEach((z, k) => {
    const old = int(900, 40000), now = k === 5 ? 0 : Math.round(old * (0.97 + rnd() * (k % 9 ? 0.1 : 1.4)));
    const filed = k % 11 < 2 && wrong.length < 130 ? (wrong.push(z), STATES[(i + 1) % 6]) : st;
    const bands = o => ({ 'Total: Under 6 years': o * 0.08 * rnd(), 'Total: 6 to 18 years': o * 0.2 * rnd(), 'Total: 19 to 25 years': o * 0.1, 'Total: 26 to 34 years': o * 0.1 * rnd(), 'Total: 35 to 44 years': o * 0.1, 'Total: 65 to 74 years': o * 0.12 * rnd(), 'Total: 75 years and older': o * 0.05, 'Total: HH Income Pop': 1000, 'Total: $75,000 to $99,999': int(50, 300), 'Total: $100,000 and over': int(50, 500) });
    t.demographics.push({ id: id++, zip: z, state: filed, 'Total Population': old, 'Insured Population': Math.round(old * (0.8 + 0.19 * rnd())), ...bands(old) });
    t.census.push({ zip: z, state: st, acs_year: 2024, pop_total: now, households: 400, median_hh_income: int(35000, 140000), poverty_universe: old, poverty_below: int(10, old / 5), income_bands: Array.from({ length: 16 }, () => int(5, 60)), ins_universe: old, ins_uninsured: int(10, old / 6), ins_medicare: int(10, old / 5), ins_medicaid: int(10, old / 4), signals: {}, age_male: Array(18).fill(now / 36), age_female: Array(18).fill(now / 36) });
    t.zipCounties.push({ id: id++, zip: z, fips, res_ratio: 1 });
    const at = { zip: z, lat: 31 + i * 3 + (k % 12) * 0.05, lon: -90 + i * 3 + Math.floor(k / 12) * 0.05 };
    t.popCentres.push(at); t.centres.push({ ...at, pop_18plus: Math.round(old * 0.75) });
    t.placesByZip.set(z, MM.measureIds().map(m => ({ zip: z, measureid: m, value: 5 + 20 * rnd(), pop_18plus: Math.round(old * 0.75), data_year: 2023 })));
    t.accessByZip.set(z, SCORED.slice(0, 12).map(s => ({ specialty: s[0], per_1k: 0.1 + rnd(), catchment_minutes: 30 })));
    t.countsByZip.set(z, codes.map((c, j) => ({ k: [z, c, 'i'].join('|'), zip: z, taxonomy_code: c, src: 'i', n: 1 + (k + j) % 7, w: 1 + (k + j) % 7, sites: 1, lat: at.lat, lng: at.lon })));
    t.dir.zip[1].set(z, int(5, old / 30)); people[st] = (people[st] || 0) + old;
  });
});
for (const m of MM.measureIds()) t.benchmarks.push({ kind: 'measure', key: m, data: { p05: 6, p25: 10, p50: 15, p75: 20, p95: 24, n: 9000, data_year: 2023 } });
for (const [s] of SCORED) t.benchmarks.push({ kind: 'specialty', key: s, data: { rate_per_1k: 0.5, rate_per_1k_weighted: 0.5 } });
for (const st of STATES) t.benchmarks.push({ kind: 'state_density', key: st, data: { per_1k: 17, listings: Math.round(people[st] * 0.017), population: people[st] } });

const places = assignStates(t), avg = averages(t, stateTotals(places).people), code = scorers(), before = memory(withoutVersion(t)), T2 = withAverages(t, avg), after = memory(T2);
const rows = [], raw = new Map();
for (const p of places.values()) { const a = await code.now(p.zip, before), b = await code.next(p.zip, after); raw.set(p.zip, [a, b]); rows.push(compareZip(p, a, b)); }
const both = rows.filter(r => r.old != null && r.now != null), n = both.reduce((x, r) => x + r.scored, 0);
ok(rows.length === 720 && both.length === 714 && both.every(r => r.scored > 5), 'every ZIP is scored both ways, except the six nobody is counted in', [rows.length, both.length]);
ok(wrong.length >= 122 && wrong.every(z => places.get(z).state !== t.demographics.find(r => r.zip === z).state), 'the ZIPs filed under a wrong state are among them', wrong.length);
const words = d => JSON.stringify(d.model.specialties.map(x => [x.specialty, x.score, x.archetype_name, x.confidence, x.factors, x.reasons]));
ok(n > 5000 && both.every(r => words(raw.get(r.zip)[0]) === words(raw.get(r.zip)[1])), 'no specialty score, label, factor or reason moves: ' + n + ' compared', both.filter(r => r.spec.length).slice(0, 3));
ok(both.every(r => JSON.stringify(raw.get(r.zip)[0].catchment) === JSON.stringify(raw.get(r.zip)[1].catchment)), 'nor does the area counted');
ok(both.filter(r => r.move).length > 100, 'the whole-area score does move, so the switch is on');
ok(both.every(r => { const [a, b] = raw.get(r.zip).map(d => d.metrics); return a.insured_rate === b.insured_rate && a.state_insured_rate === b.state_insured_rate && b.insurance_base === a.population && b.population === places.get(r.zip).now; }), 'the insured rate keeps its base while the population changes');
ok(both.every(r => { const [a, b] = raw.get(r.zip).map(d => d.metrics); return a.benchmark_per_1k === 17 && b.benchmark_per_1k === Math.round(avg.get(r.state).now * 10) / 10 && a.population_version === '' && b.population_version === P.VERSION; }), 'each count meets its own average');
const gone = rows.filter(r => r.now == null).map(r => raw.get(r.zip)[1]);
ok(gone.length === 6 && gone.every(d => d.available === false && /^No population data for this ZIP/.test(d.reason) && !/"population":0/.test(JSON.stringify(d))), 'a ZIP nobody is counted in says there is no population data, never zero', gone[0]);

// ---- old averages never meet new counts, whatever fails -----------------------------
const z = both[3].zip, st = both[3].state;
const without = f => ({ ...T2, benchmarks: T2.benchmarks.filter(r => !f(r)) });
let d = await code.now(z, memory(without(r => r.key === P.VERSION)));
ok(d.metrics.population === both[3].oldPop && d.metrics.benchmark_per_1k === 17, 'new averages with no marker: the older count and average stay', d.metrics);
d = await code.now(z, memory(without(r => r.key === P.VERSION + ':' + st)));
ok(d.metrics.population === both[3].newPop && d.metrics.benchmark_per_1k === null, 'a state missing from the new set is not compared; the old average is not borrowed', d.metrics);
const failing = (db, rx) => async (u, o) => (rx.test(decodeURIComponent(String(u))) ? { ok: false, status: 500, json: async () => ({}) } : db(u, o));
d = await code.now(z, failing(after, /key=eq\.residents-v1&/)); ok(d.available === false && /unavailable right now/.test(d.reason), 'the version could not be read: no score, not a guess', d);
d = await code.now(z, failing(after, /census_acs_zcta\?zip=eq/)); ok(d.available === false && /unavailable right now/.test(d.reason), 'the resident count could not be read: no score, not the older count', d);
d = await code.now(z, failing(before, /census_acs_zcta\?zip=eq/)); ok(d.available && d.metrics.population === both[3].oldPop, 'before the switch that read is still optional');

// ---- going back is one line --------------------------------------------------------
const src = read('assets/population.js'); ok((src.match(/var VERSION = 'residents-v1';/g) || []).length === 1, 'one line names the version');
P.VERSION = '';
d = await code.now(z, after); ok(JSON.stringify(d) === JSON.stringify(raw.get(z)[0]), 'emptied, the scorer answers exactly as before, averages in the database or not');
ok(await P.live(async () => { throw new Error('asked'); }) === false, 'and pages do not ask');
P.VERSION = 'residents-v1';

// ---- the pages ------------------------------------------------------------------------
const page = (version, bad) => { const log = []; const m = { exports: {} }; new Function('module', src)(m); const X = m.exports;
  const get = async path => { log.push(path); const u = decodeURIComponent(path); if (bad && bad.test(u)) return null;
    if (u.startsWith('market_benchmarks')) return version ? [{ data: { complete: true } }] : [];
    if (u.startsWith('census')) return [{ zip: '38017', state: 'TN', pop_total: 56826 }, { zip: '24843', state: 'WV', pop_total: 0 }, { zip: '99999', state: null, pop_total: 700 }];
    return [{ zip: '38017', state: 'TN', 'Total Population': 56456, 'Insured Population': 52966 }, { zip: '38017', state: 'MS', 'Total Population': null }, { zip: '24843', state: 'WV', 'Total Population': 300 }]; };
  return { rows: () => X.rows(['38017', '24843', '99999'], get), log }; };
const of = (l, k) => l.find(r => r.zip === k);
let l = await page(false).rows(); ok(of(l, '38017')['Total Population'] === 56456 && l.length === 2, 'before: the older count, one row a ZIP', l);
l = await page(true).rows(); ok(of(l, '38017')['Total Population'] === 56826 && of(l, '38017')['Insured Rate Base'] === 56456 && of(l, '38017')['Insured Population'] === 52966, 'after: 56,826, with the insured base beside it', l);
ok(of(l, '24843')['Total Population'] === null && of(l, '99999')['Total Population'] === 700, 'nobody counted is null; a ZIP only the Census table has is there', l);
l = await page(true, /^census/).rows(); ok(l.length === 2 && l.every(r => r['Total Population'] === undefined), 'the count did not load: unknown, never the older one', l);
l = await page(true, /^market/).rows(); ok(l.every(r => r['Total Population'] === undefined), 'the version did not load: unknown too', l);
ok(await page(true, /^demographics/).rows() === null, 'the older table did not load: a failure, not an empty area');
ok(P.people(0) === null && P.people(null) === null && P.people('') === null && P.people('12') === 12, 'zero people is no data');
const files = ['core', 'map', 'zips', 'health', 'acs', 'v3', 'where'].map(f => read('assets/dashboard-' + f + '.js')).join('\n');
ok(!/rest\/v1\/demographics_raw/.test(files) && (files.match(/demographicRows\(/g) || []).length === 5, 'every page read goes through the one loader', (files.match(/demographicRows\(/g) || []).length);
ok(/m\.insurance_base - m\.insured_population/.test(files) && !/m\.population \|\| 0\) - /.test(files), 'the uninsured are counted from the insurance base');
ok(read('index.html').indexOf('assets/population.js') < read('index.html').indexOf('assets/dashboard-core.js'), 'the switch loads before the pages use it');

// A city search takes the ZIP with the most people, and none when no count is known.
const v3 = read('assets/dashboard-v3.js'), body = v3.slice(v3.indexOf('    var unread = false;'), v3.indexOf('    if (!best) {'));
const choose = demo => new Function('demo', 'per', 'total', 'let areaInfo = null;' + body + 'return [best, unread];')(demo, { 38017: 50, 38018: 50 }, 100);
ok(choose({ 38017: { 'Total Population': 10 }, 38018: { 'Total Population': 20 } }).join() === '38018,false' && choose({ 38017: { 'Total Population': null } })[0] === null, 'the most people, never a ZIP with none');
ok(choose({ 38017: { 'Total Population': 10 }, 38018: {} }).join() === '38017,true', 'a count that did not load is noticed');
ok(pickZip(new Map([['1', 5], ['2', 5]]), () => null) === null, 'as the dry run has it');
// Codes that are no state.
ok(['ZA', 'AE', 'XX', 'on', ''].every(c => !ZS.isState(c)) && ['TN', 'pr', 'DC', 'GU'].every(ZS.isState), 'ZA is not a state');
const core = read('assets/dashboard-core.js'); ok(/if \(code && !ZipState\.isState\(code\)\) \{ statusEl\.textContent = `\$\{code\} is not a US state\./.test(core) && core.indexOf('ZipState.isState(code)') < core.indexOf('await searchMultipleZips(commaParts, run)'), 'and is said so before anything is loaded');

// ---- Ask AI ------------------------------------------------------------------------------
const plan = p => Q.validatePlan(p).plan, big = plan({ table: 'demographics_raw', select: ['zip', 'Total Population', 'Insured Population'], filters: [{ column: 'state', op: 'eq', value: 'TN' }, { column: 'Total Population', op: 'gt', value: 50000 }] });
const path = decodeURIComponent(Q.buildPath(big, true)); ok(/^census_acs_zcta\?/.test(path) && /pop_total=gt\.50000/.test(path) && /pop_total=gt\.0/.test(path) && !/Total Population/.test(path), 'a population question reads the count in use', path);
ok(/^demographics_raw\?/.test(Q.buildPath(big)), 'and the older one before the switch');
const got = Q.summarise(big, Q.fromResidents(big, [{ zip: '38017', state: 'TN', pop_total: 56826, ins_universe: 56456, ins_uninsured: 3490 }])).rows[0];
ok(got['Total Population'] === 56826 && got['Insured Population'] === 52966 && got['People the insurance question covers'] === 56456, 'Ask AI says 56,826 too', got);
ok(Q.fromResidents(big, [{ zip: '1', ins_universe: null, ins_uninsured: null, pop_total: 5 }])[0]['Insured Population'] === null, 'an unknown insured count stays unknown');
const two = plan({ table: 'demographics_raw', select: ['zip'], filters: [{ column: 'zip', op: 'in', value: ['38017', '24751'] }] });
ok(Q.withoutPeople(two, [{ zip: '38017' }]).join() === '24751' && Q.withoutPeople(big, []).length === 0, 'a ZIP asked for by name with no population is named, not dropped');
ok(/cannot|not filtered/.test(Q.residentsRefusal(plan({ table: 'demographics_raw', select: ['zip'], filters: [{ column: 'Insured Population', op: 'gt', value: 5 }] }))) && Q.residentsRefusal(big) === null, 'a filter it cannot run is refused, not ignored');
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
