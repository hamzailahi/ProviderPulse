// One rule for which state a ZIP is in (2026-12-23): v2/assets/zip-state.js,
// the table it is built from, and every place that uses it.
// Until then market-score took the state demographics_raw files a ZIP under, and
// 23454 (Virginia Beach) was ranked against Vermont.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
process.env.SUPABASE_URL = 'https://db.test'; process.env.SUPABASE_ANON_KEY = 'anon';
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.error('FAIL', m, x === undefined ? '' : JSON.stringify(x).slice(0, 300)); } };

// ---- the scorer, end to end: a ZIP filed under Vermont, ranked in Virginia ------
const VT = '05001', dem = (id, zip, state, insured, pop = 10000) => ({ id, zip, state, 'Total Population': pop, 'Insured Population': pop * insured });
let demRows = [dem(1, '23454', 'VT', 0.9)], failing = '';
for (let i = 0; i < 40; i++) { demRows.push(dem(10 + i, String(23501 + i), 'VA', 0.80 + i * 0.001)); demRows.push(dem(60 + i, String(5001 + i).padStart(5, '0'), 'VT', 0.97)); }
demRows.push(dem(200, '23501', 'OH', 0.2));                      // a second row, under another state
demRows.push(dem(201, '20001', 'DC', 0.5), dem(202, '20317', null, 0.5));
const seen = [];
globalThis.fetch = async url => {
  const u = new URL(String(url)), name = u.pathname.split('/').pop(), P = u.searchParams; seen.push(decodeURIComponent(u.pathname + u.search));
  if (failing && name === failing) return { ok: false, status: 500, json: async () => ({ code: '57014' }) };
  const J = rows => ({ ok: true, status: 200, json: async () => rows });
  if (name === 'demographics_raw') {
    let r = demRows;
    if (P.has('state')) r = r.filter(x => x.state === P.get('state').slice(3));
    for (const v of P.getAll('zip')) { const [op, x] = [v.slice(0, v.indexOf('.')), v.slice(v.indexOf('.') + 1)]; r = r.filter(q => (op === 'eq' ? q.zip === x : op === 'gte' ? q.zip >= x : op === 'lt' ? q.zip < x : q.zip > x)); }
    return J(r.slice().sort((a, b) => (a.zip < b.zip ? -1 : 1)));
  }
  if (name === 'market_benchmarks' && P.has('key')) return J([{ data: { per_1k: 30 } }]);
  return J([]);
};
const { handler, onePerZip } = require('../v2/netlify/functions/market-score.js');
const score = async zip => JSON.parse((await handler({ httpMethod: 'GET', queryStringParameters: { zip }, headers: {} })).body);
let d = await score('23454');
ok(d.state === 'VA', '23454 is in Virginia, whatever our table files it under', d.state);
ok(d.metrics && d.metrics.state_insured_rate > 0.8 && d.metrics.state_insured_rate < 0.85, 'and is compared with Virginia\'s ZIPs, not Vermont\'s', d.metrics && d.metrics.state_insured_rate);
ok(seen.some(u => /market_benchmarks.*key=eq\.VA/.test(u)) && !seen.some(u => /eq\.VT\b/.test(u)), 'against Virginia\'s average');
d = await score('05001');
ok(d.metrics.state_insured_rate === 0.97, 'and it has left Vermont\'s ranking', d.metrics.state_insured_rate);
d = await score('20317');
ok(d.available === false && d.state === null && /No state data/.test(d.reason), 'a ZIP whose state nothing settles is refused, not guessed', d);
failing = 'zip_county_crosswalk'; d = await score('23454');
ok(d.state === 'VA' && d.available, 'the state does not wait on the county table, so that read failing changes nothing', d.state);
failing = 'demographics_raw'; d = await score('23454');
ok(d.available === false && /unavailable right now/.test(d.reason), 'a failed Census read is unavailable, never another answer', d);
failing = '';

// ---- the rule ---------------------------------------------------------------------
const Z = require('../v2/assets/zip-state.js');
ok(['23454', '20874', '37087', '07087', '30022'].map(z => Z.stateOf(z)).join() === 'VA,MD,TN,NJ,GA', 'the ZIPs checked live');
ok(Z.stateOf('42223') === 'TN', 'a ZIP across a state line goes with the county holding most of its homes (Fort Campbell, 91% Tennessee)');
ok(Z.stateOf('07869', ['NC', 'NJ']) === 'NJ', 'a ZIP listed under two states has one');
ok(Z.stateOf('14261') === 'NY' && Z.stateOf('00740') === 'PR', 'not in the county file: the state its first three digits belong to');
ok(Z.stateOf('20317') === null && Z.stateOf('20317', 'DC') === 'DC' && Z.stateOf('20317', ['DC', 'VA']) === null, 'digits shared by several states: our own table settles it only when it names one');
ok(Z.stateOf('2114') === 'MA' && Z.stateOf('23454-1234') === 'VA' && [null, '', 'abc', '123456'].every(x => Z.stateOf(x) === null), 'a dropped leading zero is put back; not a ZIP is unknown');
ok(Z.mainCounty([{ fips: '01001', res_ratio: 0.2 }, { fips: '13001', res_ratio: 0.8 }]).state === 'GA', 'the largest share of homes wins');
ok(Z.mainCounty([{ fips: '13001', res_ratio: 0.5 }, { fips: '01001', res_ratio: 0.5 }]).state === 'AL', 'a tie always falls the same way');
ok(Z.mainCounty([]) === null && Z.mainCounty([{ fips: 'x', res_ratio: 1 }]) === null, 'no readable county is unknown');
ok(Z.stateFromFips('08013') === 'CO' && Z.stateFromFips('6037') === 'CA' && Z.stateFromFips('48') === 'TX' && Z.stateFromFips('99001') === null, 'county codes to states');
ok(!Z.problems().length && Z.states().length === 52, 'every state is there and no ZIP is in two', Z.problems());
// Reading a state by its runs finds each of its ZIPs, and only those once kept.
let missed = 0; for (let n = 0; n < 100000; n += 7) { const z = String(n).padStart(5, '0'), st = Z.stateOf(z); if (st && !Z.ranges(st).some(([a, b]) => z >= a && (!b || z < b))) missed++; }
ok(missed === 0, 'a state\'s runs cover all its ZIPs', missed);
ok(Z.rangeFilter(['22000', '24700']) === 'zip=gte.22000&zip=lt.24700' && Z.ranges('AK')[0][1] === null, 'the filter for a run');
ok(onePerZip([dem(1, '23501', 'OH', 0.2, 50000), dem(2, '23501', 'VA', 0.8), dem(3, '23502', 'VA', 0.8)], 'VA').map(r => r['Insured Population']).join() === '8000,8000', 'a ZIP listed twice counts once, by its own state\'s row');

// ---- building the table -------------------------------------------------------------
const B = await import('./build-zip-states.mjs');
const rows = [['35004', '01001', 1], ['35005', '01001', 1], ['42201', '21001', 1], ['42223', '47125', 0.9], ['42223', '21047', 0.1]].map(([zip, fips, res_ratio], i) => ({ id: i + 1, zip, fips, res_ratio, data_year: '2026', data_quarter: '2' }));
const t = B.buildTable(rows, Z.mainCounty), small = Z.withTable(t.one, t.mixed);
ok(small.stateOf('35099') === 'AL' && small.stateOf('42223') === 'TN' && small.stateOf('42201') === 'KY' && small.stateOf('42299') === null, 'the packed table says what the county file says', t);
const before = read('v2/assets/zip-state.js');
const tries = async (f, argv, min) => { let said = ''; const r = await B.main(argv, { fetchFn: f, wait: 0, min, say: m => { said += m + '\n'; } }).then(c => c, e => 'stopped: ' + e.message); return [r, said]; };
let r = await tries(async () => ({ ok: false, status: 500 }), []);
ok(/^stopped: zip_county_crosswalk did not load/.test(r[0]) && read('v2/assets/zip-state.js') === before, 'a failed read stops the build and leaves the file alone', r);
r = await tries(async () => ({ ok: true, json: async () => rows }), []);
ok(/^stopped: only 4 ZIPs read/.test(r[0]) && read('v2/assets/zip-state.js') === before, 'so does a table that came back short', r);
r = await tries(async () => ({ ok: true, json: async () => [{ ...rows[0], fips: '13001' }] }), ['--compare'], 1);
ok(r[0] === 0 && /35004 AL to GA/.test(r[1]) && /::warning::/.test(r[1]) && read('v2/assets/zip-state.js') === before, 'the import job lists what a new file would change, and writes nothing', r);
ok((await tries(null, ['--check']))[0] === 0, 'the committed file is whole');

// ---- everyone uses it --------------------------------------------------------------------
ok(!/demographics_raw\?state=eq|census_acs_zcta\?state=eq/.test(['v2/netlify/functions/market-score.js', 'v2/assets/dashboard-core.js'].map(read).join()), 'no page or function picks a state\'s ZIPs by the stored column');
for (const f of ['v2/netlify/functions/market-score.js', 'v2/netlify/functions/lib/query-plan.js', 'v2/assets/dashboard-core.js', 'scripts/build-market-benchmarks.mjs', 'scripts/import-census-acs.mjs', 'scripts/lib/population-dry-run.mjs', 'scripts/backtest-entry.mjs', 'scripts/menopause-demand.mjs']) ok(/ZipState\.stateOf\(/.test(read(f)), f + ' uses the shared rule');
ok(read('v2/index.html').indexOf('assets/zip-state.js') < read('v2/index.html').indexOf('assets/dashboard-core.js'), 'the dashboard loads it first');
ok(/build-zip-states\.mjs --compare/.test(read('.github/workflows/zip-county-crosswalk-import.yml')), 'the county import compares its new file with the site\'s');
const { rowsFrom } = await import('./lib/zip-scores.mjs');
const one = rowsFrom('23454', { statusCode: 200, body: JSON.stringify({ zip: '23454', state: 'VA', available: true, catchment: {}, model: { specialties: [{ specialty: 'x', score: 1 }] } }) }, { state: 'VT' });
ok(one.rows[0].state === 'VA', 'a stored ranking carries the state it was ranked in');
// The assistant's own queries.
const Q = require('../v2/netlify/functions/lib/query-plan.js'), plan = f => Q.validatePlan({ table: 'demographics_raw', select: ['zip'], filters: f });
const p = plan([{ column: 'state', op: 'eq', value: 'VA' }]), path = decodeURIComponent(Q.buildPath(p.plan));
ok(p.ok && !/state=eq/.test(path) && /zip\.gte\.22000,zip\.lt\.24700/.test(path), 'the assistant asks for a state\'s ZIPs by the rule', path);
const s = Q.summarise(p.plan, [dem(1, '23454', 'VT', 0.9), dem(2, '23501', 'OH', 0.9, 0), dem(3, '23501', 'VA', 0.9), dem(4, '20001', 'DC', 0.9)]);
ok(s.matched === 2 && s.rows.every(x => x.state === 'VA'), 'and gets each once, in its own state', s);
ok(!plan([{ column: 'state', op: 'neq', value: 'VA' }]).ok && !plan([{ column: 'state', op: 'eq', value: 'Virginia' }]).ok, 'a state it cannot work out is refused, not answered with nothing');
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
