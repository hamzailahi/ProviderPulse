// The population dry run (scripts/population-dry-run.mjs) on an invented country:
// 52 states, a ZIP in two of them, a ZIP with no older count, one the Census says
// is empty, and reads that fail. The site's real scoring code runs throughout.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { run, report, files, censusTotals } from './population-dry-run.mjs';
import { scorers, compareZip, pickZip, reader, spellings } from './lib/population-dry-run.mjs';
const require = createRequire(import.meta.url);
const MM = require('../v2/assets/market-model.js'), { SCORED } = require('../v2/assets/specialties.js'), TM = require('../v2/assets/taxonomy-map.js'), ZS = require('../v2/assets/zip-state.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.error('FAIL', m, x === undefined ? '' : JSON.stringify(x).slice(0, 400)); } };

// ---- an invented country -------------------------------------------------------
const FIPS = 'AL01 AK02 AZ04 AR05 CA06 CO08 CT09 DE10 DC11 FL12 GA13 HI15 ID16 IL17 IN18 IA19 KS20 KY21 LA22 ME23 MD24 MA25 MI26 MN27 MS28 MO29 MT30 NE31 NV32 NH33 NJ34 NM35 NY36 NC37 ND38 OH39 OK40 OR41 PA42 RI44 SC45 SD46 TN47 TX48 UT49 VT50 VA51 WA53 WV54 WI55 WY56 PR72'.split(' ').map(x => [x.slice(0, 2), x.slice(2)]);
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const T = { demographics_raw: [], census_acs_zcta: [], zip_county_crosswalk: [], hpsa_designations: [], medicare_county_enrollment: [], market_benchmarks: [], cdc_places: [], zip_centres: [], zip_pop_centres: [], access_e2sfca: [], listing_counts_zip: [], clinics: [], provider_individuals: [], provider_individuals_weighted: [], sahie_county: [], market_concentration: [] };
let id = 1, npiN = 1000000000;
const codes = SCORED.slice(0, 6).map(s => [s[0], TM.codesFor(s[0])[0]]);
function zip(z, st, { old = 10000, now = old, oldState = st, acsState = st, at = [35, -89], n = 6, city = 'Town' } = {}) {
  const f = FIPS.find(x => x[0] === st)[1] + '001';
  if (old !== undefined && old !== null) for (const s of [].concat(oldState)) T.demographics_raw.push({ id: id++, zip: z, state: s, 'Total Population': old, 'Insured Population': Math.round(old * (0.8 + 0.19 * rnd())), 'Total: Under 6 years': old * 0.07, 'Total: 6 to 18 years': old * 0.15 * rnd(), 'Total: 19 to 25 years': old * 0.1, 'Total: 26 to 34 years': old * 0.1, 'Total: 35 to 44 years': old * 0.1, 'Total: 65 to 74 years': old * 0.1 * rnd(), 'Total: 75 years and older': old * 0.05, 'Total: HH Income Pop': old * 0.4, 'Total: $75,000 to $99,999': old * 0.1, 'Total: $100,000 and over': old * 0.2 * rnd() });
  if (now !== null) T.census_acs_zcta.push({ zip: z, state: acsState, acs_year: 2024, pop_total: now, households: 4000, median_hh_income: 40000 + Math.round(60000 * rnd()), poverty_universe: now, poverty_below: Math.round(now * 0.1 * rnd()), income_bands: Array(16).fill(250), ins_universe: now, ins_uninsured: Math.round(now * 0.1 * rnd()), ins_medicare: Math.round(now * 0.15), ins_medicaid: Math.round(now * 0.2 * rnd()), signals: {}, age_male: Array(18).fill(200), age_female: Array(18).fill(210) });
  T.zip_county_crosswalk.push({ id: id++, zip: z, fips: f, res_ratio: 1 });
  T.zip_pop_centres.push({ zip: z, lat: at[0], lon: at[1] });
  for (const m of MM.measureIds()) T.cdc_places.push({ zip: z, measureid: m, value: 5 + 20 * rnd(), pop_18plus: 7000, data_year: 2023, lat: at[0], lon: at[1] });
  for (let i = 0; i < n; i++) {
    const [spec, code] = codes[i % codes.length], src = i % 3 ? 'i' : 'c';
    T[src === 'c' ? 'clinics' : 'provider_individuals'].push({ npi: String(npiN++), zip: z, city, state: st, taxonomy_code: code, primary_taxonomy: spec });
    const k = [z, code, src].join('|'), row = T.listing_counts_zip.find(r => r.k === k);
    if (row) { row.n++; row.w++; } else T.listing_counts_zip.push({ k, zip: z, taxonomy_code: code, src, n: 1, w: 1, sites: 1, lat: at[0], lng: at[1] });
  }
  T.access_e2sfca.push({ zip: z, specialty: codes[0][0], per_1k: 0.5, catchment_minutes: 30 });
}
// A real ZIP of the state: the site works a ZIP's state out from its digits.
const zipIn = st => { for (let z = Number(ZS.ranges(st)[0][0]); ; z++) if (ZS.stateOf(z) === st) return String(z).padStart(5, '0'); };
FIPS.forEach(([st, f], i) => {
  T.medicare_county_enrollment.push({ fips: f + '001', state: st, county: 'Sample County', total_benes: 1000, original_medicare_benes: 600, ma_and_other_benes: 400, data_month: 'August', data_year: 2026 });
  T.hpsa_designations.push({ id: id++, state: st, hpsa_score: 12, hpsa_type: 'Geographic', discipline: 'Primary Care', county: 'Elsewhere' });
  if (st !== 'TN' && st !== 'KY') zip(zipIn(st), st, { old: 700000, at: [30 + i % 15, -100 + i] });
});
for (let i = 0; i < 40; i++) { zip(String(38000 + i), 'TN', { old: 20000, now: 20000 + i * 5, at: [35 + i * 0.03, -89.9 + i * 0.02], n: 5 + i % 9, city: i < 3 ? 'BIGCITY' : 'TOWN ' + i }); zip(String(40000 + i), 'KY', { old: 20000, at: [37 + i * 0.03, -86], n: 4 + i % 5, city: 'KTOWN ' + i }); }
const set = (z, f) => { T.census_acs_zcta.filter(r => r.zip === z).forEach(f); };
set('38002', r => { r.pop_total = 60000; r.ins_universe = 20000; });                      // three times the residents
zip('38400', 'TN', { old: 90000, oldState: ['TN', 'KY'], acsState: 'TN', at: [36.4, -88], n: 30, city: 'BORDER' });   // in two states
zip('38401', 'TN', { old: null, now: 5000, acsState: null, at: [36.5, -88.1], city: 'NEWTOWN' });                  // no older count, no state
zip('38402', 'TN', { old: 3000, now: 0, at: [36.6, -88.2], city: 'EMPTIED' });                                    // the Census lists no residents
T.clinics.find(r => r.zip === '38001').city = 'BIGCITY';
T.demographics_raw.push({ id: id++, zip: '00000', state: 'IA', 'Total Population': null });
for (const [st] of FIPS) {
  const people = T.demographics_raw.filter(r => r.state === st).reduce((s, r) => s + (r['Total Population'] || 0), 0), listings = 20000;
  T.market_benchmarks.push({ kind: 'state_density', key: st, data: { per_1k: Number((listings / people * 1000).toFixed(2)), listings, population: people } });
}
for (const [s] of codes) T.market_benchmarks.push({ kind: 'specialty', key: s, data: { rate_per_1k: 0.4, rate_per_1k_weighted: 0.4 } });
// The scale matters: listings per person near the averages, so scores can move.
T.market_benchmarks.forEach(r => { if (r.kind === 'state_density') { r.data.listings = Math.round(r.data.population * 0.0004); r.data.per_1k = Number((r.data.listings / r.data.population * 1000).toFixed(2)); } });

// ---- a database that answers the way the real one does ----------------------------
const sent = [];
function server({ fail: bad, once } = {}) {
  const failed = {};
  return async (url, o = {}) => {
    const u = new URL(String(url)), name = u.pathname.split('/').pop(); sent.push([o.method || 'GET', name, !!o.body]);
    if (bad === name || (once === name && !failed[name] && (failed[name] = true))) return { ok: false, status: 500, json: async () => ({ code: '57014' }) };
    let rows = name === 'zip_geo' ? T.cdc_places.filter(r => r.measureid === 'DENTAL').map(r => ({ ...r, source: 'cdc_places' })).concat(T.zip_centres) : T[name];
    if (!rows) throw new Error('no table ' + name);
    const cmp = (v, op, x) => { x = x.replace(/^"|"$/g, ''); const y = typeof v === 'number' ? Number(x) : x; if (v == null) return false; return op === 'eq' ? v === y : op === 'neq' ? v !== y : op === 'gt' ? v > y : op === 'gte' ? v >= y : op === 'lt' ? v < y : v <= y; };
    const split = s => { const out = []; let d = 0, q = false, c = ''; for (const ch of s) { if (ch === '"') q = !q; if (!q && ch === '(') d++; if (!q && ch === ')') d--; if (ch === ',' && !d && !q) { out.push(c); c = ''; } else c += ch; } return out.concat(c); };
    const one = e => { const g = /^(or|and)\((.*)\)$/s.exec(e); if (g) { const p = split(g[2]).map(one); return r => g[1] === 'or' ? p.some(f => f(r)) : p.every(f => f(r)); } const [, k, op, x] = /^([^.]+)\.(\w+)\.(.*)$/s.exec(e); return r => cmp(r[k], op, x); };
    const tests = [];
    for (const [k, v] of u.searchParams) {
      if (['select', 'order', 'limit'].includes(k)) continue;
      if (k === 'or') tests.push(one('or' + v)); else if (/^in\./.test(v)) { const l = split(v.slice(4, -1)); tests.push(r => l.includes(String(r[k]))); } else { const [, op, x] = /^(\w+)\.(.*)$/s.exec(v); tests.push(r => cmp(r[k], op, x)); }
    }
    rows = rows.filter(r => tests.every(f => f(r)));
    const order = (u.searchParams.get('order') || '').split(',').filter(Boolean).map(x => x.split('.'));
    rows = rows.slice().sort((a, b) => { for (const [k, d] of order) if (a[k] !== b[k]) return (a[k] < b[k] ? -1 : 1) * (d === 'desc' ? -1 : 1); return 0; });
    return { ok: true, status: 200, json: async () => structuredClone(rows.slice(0, Math.min(1000, Number(u.searchParams.get('limit') || 1000)))) };
  };
}
const quiet = { say() {}, wait: 1, checkZips: ['38017', '38400', '38401', '40003', '38402'] };
const right = () => { const m = new Map(FIPS.map(([st, f]) => [f, T.census_acs_zcta.filter(r => { const a = FIPS.find(x => x[0] === (r.state || 'TN')); return a[0] === st; }).reduce((s, r) => s + r.pop_total, 0)])); return m; };
const census = { year: 2024, by: right() };

// ---- a whole run --------------------------------------------------------------------
const R = await run({ ...quiet, fetchFn: server(), census }), rep = report(R), row = z => R.rows.find(r => r.zip === z), p = z => R.places.get(z);
ok(sent.length > 500 && sent.every(s => s[0] === 'GET' && !s[2]), 'every request is a read');
ok(R.live.every(x => x.result === 'same'), 'the tables in memory score a ZIP exactly as the database does', R.live);
ok(rep.verdict === 'CLEAR' && rep.stop.every(s => s[1] === 'PASS') && /All three stop conditions passed/.test(rep.md), 'all three pass on clean data', rep.stop);
ok(R.rows.reduce((s, r) => s + r.scored, 0) > 500 && R.rows.every(r => !r.spec.length || r.now == null), 'specialty scores were compared and none moved', R.rows.filter(r => r.spec.length && r.now != null).slice(0, 2));
// A ZIP in two states.
const st = R.avg.get('TN'), ky = R.avg.get('KY');
ok(p('38400').listed.join() === 'TN,KY' && p('38400').state === 'TN' && R.totals.counted.filter(c => c[0] === '38400').length === 1, 'a ZIP in two states is counted once', p('38400'));
ok(ky.oldPeople === 890000 && ky.people === 800000 && ky.now > ky.old, 'the second state loses its people and its average rises', ky);
ok(/Listed under two or more states today: 1 ZIPs, 90,000 people/.test(rep.md), 'and the report says so');
// No older count.
ok(p('38401').state === 'TN' && p('38401').old === null && row('38401').basis === 'acs' && row('38401').old != null && row('38401').now != null, 'no older count: the state comes from the county file, and it is scored both ways', row('38401'));
ok(st.people === 40 * 20000 + 5 * 780 - 20010 + 60000 + 90000 + 5000, 'its residents join the new state total', st.people);
// The Census lists nobody.
ok(row('38402').old != null && row('38402').now === null && row('38402').spec.length && row('38402').spec.every(x => /loses its score/.test(x.why)), 'an emptied ZIP loses its score, with the reason', row('38402'));
ok(/Gain: 0\. Lose: 1\./.test(rep.md) && /\| 38402 \| TN \| loses \| 3,000 \| 0 \|/.test(rep.md), 'the report lists it');
// A big move, its label, and the insured rate's base.
const big = row('38002'); ok(big.move > 5 && big.newPop === 60000 && /38002/.test(rep.md.split('20 largest whole-area moves')[1].split('###')[0]), 'the largest move is listed', big);
// The same code; only the averages stored under the version name differ.
const { now, next } = scorers(), stored = T.market_benchmarks.slice();
const one = await now('38002', server());
T.market_benchmarks.push({ kind: 'state_density', key: 'residents-v1:TN', data: { per_1k: st.now } });
const early = await now('38002', server());
T.market_benchmarks.push({ kind: 'state_density', key: 'residents-v1', data: { complete: true, states: 52 } });
const two = await next('38002', server());
ok(early.metrics.population === 20000 && early.metrics.benchmark_per_1k === one.metrics.benchmark_per_1k && early.score === one.score, 'averages without their marker change nothing', early.metrics);
ok(two.metrics.benchmark_per_1k === Math.round(st.now * 10) / 10 && Math.round(two.score) === big.now, 'with it, the new count meets the new average, as the report said', [two.metrics, big]);
ok((await run({ ...quiet, wait: 0, fetchFn: server(), census })).live.every(x => x.result === 'same'), 'after the switch the live check still compares like with like');
T.market_benchmarks = stored;
ok(one.metrics.insured_rate === two.metrics.insured_rate && one.metrics.population === 20000 && two.metrics.population === 60000, 'the insured rate keeps the older count as its base', [one.metrics, two.metrics]);
ok(Math.round(one.score) === big.old, 'today\'s score is the site\'s own');
const line = rep.md.split('\n').find(l => l.startsWith('| Whole-area score')), moved = R.rows.filter(r => r.move).map(r => Math.abs(r.move));
ok(line.includes('| ' + [1, 3, 5, 10].map(s => moved.filter(m => m >= s).length).join(' | ') + ' |'), 'the four thresholds are counted', line);
// Searches.
ok(R.picks.find(x => x.search === 'BIGCITY, TN').changed && /\| BIGCITY, TN \| \d+ \| 38000 \| 38002 \|/.test(rep.md), 'a city search that would pick another ZIP', R.picks.filter(x => x.changed));
ok(pickZip(new Map([['1', 1000], ['2', 5]]), z => (z === '2' ? 9e5 : 10)) === '1', 'a ZIP with under 1% of the listings is not picked');
ok(spellings()('St. Louis').includes('SAINT LOUIS'), 'city spellings are the page\'s own');
const f = files(R); ok(f['zips.csv'].split('\n').length === R.rows.length + 2 && /38402/.test(f['specialties.csv']) && /"BIGCITY, TN"/.test(f['searches.csv']), 'full tables are kept');

// ---- each stop condition can fail, and a gap is never a pass -------------------------
const off = new Map(census.by); off.set('47', Math.round(off.get('47') * 1.04));
let x = report({ ...R, pub: { year: 2024, by: off } }); ok(x.verdict === 'STOP' && x.stop[1][1] === 'FAIL' && /TN/.test(x.stop[1][2]) && /\| TN .*\| FAIL \|/.test(x.md), 'a state more than 3% off stops it', x.stop[1]);
off.set('47', Math.round(census.by.get('47') * 1.029)); ok(report({ ...R, pub: { year: 2024, by: off } }).stop[1][1] === 'PASS', 'under 3% passes');
x = report({ ...R, pub: { failed: 'no Census key was given' } }); ok(x.verdict === 'INCOMPLETE' && x.stop[1][1] === 'NOT CHECKED' && /not a pass/.test(x.md), 'no Census totals: not checked', x.stop[1]);
x = report({ ...R, totals: { ...R.totals, counted: R.totals.counted.concat([['38400', 'KY']]) } }); ok(x.verdict === 'STOP' && x.stop[2][1] === 'FAIL' && /38400/.test(x.stop[2][2]), 'a ZIP counted in two states stops it', x.stop[2]);
const later = structuredClone(two); later.model.specialties[0].score += 4;
const strange = compareZip(p('38002'), one, later); ok(strange.spec.length === 1 && strange.spec[0].why === null, 'a specialty move with no reason is seen', strange.spec);
x = report({ ...R, rows: R.rows.concat(strange) }); ok(x.verdict === 'STOP' && x.stop[0][1] === 'FAIL' && /NOT EXPLAINED/.test(x.md), 'and stops it', x.stop[0]);
x = report({ ...R, broken: ['38017'] }); ok(x.verdict === 'INCOMPLETE' && x.stop[0][1] === 'NOT CHECKED' && /Could not be scored: 1/.test(x.md), 'a ZIP that could not be scored leaves it unchecked');
x = report({ ...R, limit: 5 }); ok(x.verdict === 'INCOMPLETE', 'a sample is never a pass');
x = report({ ...R, live: [{ zip: '38017', result: 'different' }] }); ok(x.verdict === 'INCOMPLETE' && /different: 38017/.test(x.md), 'a mismatch with the live site is not a pass');

// ---- failed reads ------------------------------------------------------------------------
const tables = ['demographics_raw', 'census_acs_zcta', 'zip_county_crosswalk', 'hpsa_designations', 'market_benchmarks', 'zip_centres', 'cdc_places', 'zip_pop_centres', 'access_e2sfca', 'listing_counts_zip', 'clinics', 'provider_individuals', 'medicare_county_enrollment'];
const results = await Promise.all(tables.map(t => run({ ...quiet, wait: 0, fetchFn: server({ fail: t }), census }).then(() => 'finished', e => e.message)));
tables.forEach((t, i) => ok(results[i].startsWith(t + ' did not load (HTTP 500)'), t + ': a failed read stops the run, it is never an empty table', results[i]));
const again = await run({ ...quiet, fetchFn: server({ once: 'clinics' }), census });
ok(again.reads.retries === 1 && JSON.stringify(again.rows) === JSON.stringify(R.rows), 'one failed page is asked for again, with the same answer', again.reads);
const empty = await run({ ...quiet, fetchFn: async (u, o) => (/\/access_e2sfca/.test(u) ? { ok: true, status: 200, json: async () => [] } : server()(u, o)), census }).then(() => 'finished', e => e.message);
ok(/access table came back empty/.test(empty), 'an empty table stops it too', empty);
const rd = reader({ url: 'http://x', key: 'k', wait: 0, fetchFn: async () => ({ ok: true, json: async () => ({ message: 'no' }) }) });
ok(await rd.get('t?x').then(() => 0, e => /not a list/.test(e.message)), 'an error body is a failure');
ok((await censusTotals(2024, '', null)).failed && (await censusTotals(2024, 'k', async () => ({ ok: true, text: async () => '<html>' }))).failed && !/secretkey/.test(JSON.stringify(await censusTotals(2024, 'secretkey', async u => { throw new Error(u); }))), 'Census totals that do not load are reported, without the key');
let moved2 = ''; try { scorers('nothing here'); } catch (e) { moved2 = e.message; } ok(/has changed/.test(moved2), 'a changed scoring file stops the job rather than comparing it with itself');
// The command itself: unreachable database, no figures, exit 2.
const cli = spawnSync('node', ['-e', `globalThis.fetch=async()=>({ok:false,status:503});globalThis.setTimeout=(f=>(g,ms,...a)=>f(g,0,...a))(setTimeout);process.argv[1]=${JSON.stringify(process.cwd() + '/scripts/population-dry-run.mjs')};process.argv.push('--out','${process.env.TMPDIR || '/tmp'}/pop-dry-run-test');import('file://'+process.argv[1])`], { encoding: 'utf8', timeout: 60000 });
ok(cli.status === 2 && /Not finished, so none of the three stop conditions was checked/.test(cli.stdout), 'the command says it did not finish', [cli.status, cli.stdout.slice(-300), cli.stderr.slice(-300)]);

// ---- the job ---------------------------------------------------------------------------------
const y = readFileSync('.github/workflows/population-dry-run.yml', 'utf8'), src = readFileSync('scripts/population-dry-run.mjs', 'utf8') + readFileSync('scripts/lib/population-dry-run.mjs', 'utf8');
ok(/permissions:\n  contents: read\n/.test(y) && !/schedule:|SERVICE_ROLE|SUPABASE_DB_URL|contents: write/.test(y), 'the job can only read, and only starts by hand');
ok(!/SERVICE_ROLE|method: *'(POST|PATCH|PUT|DELETE)'|psql/.test(src), 'nothing in it can write');
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
