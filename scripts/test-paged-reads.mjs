// Pages of 1,000 rows never lose part of a ZIP (2026-12-23). market-score walks
// cdc_places on `zip`, which has a row per measure: a page that ended partway
// through a ZIP was followed by "ZIPs after this one", so the rest was skipped.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
process.env.SUPABASE_URL = 'https://db.test'; process.env.SUPABASE_ANON_KEY = 'anon';
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.error('FAIL', m, x === undefined ? '' : JSON.stringify(x).slice(0, 400)); } };
const MM = require('../v2/assets/market-model.js'), ids = MM.measureIds().slice().sort();

// 40 ZIPs, one person-weighted figure each. The 31st ZIP straddles row 1,000 and
// is the only one with a high value, so losing its later measures shows.
const zips = Array.from({ length: 40 }, (_, i) => String(38001 + i)), odd = zips[Math.floor(1000 / ids.length)];
const at = z => ({ lat: 35 + (Number(z) - 38001) * 0.002, lon: -89.66 });
const places = zips.flatMap(z => ids.map(m => ({ zip: z, measureid: m, value: z === odd ? 90 : 10, pop_18plus: 1000, data_year: 2023 })));
let placesDown = 0, boxDown = false, pages = 0;
const db = async url => {
  const u = new URL(String(url)), name = u.pathname.split('/').pop(), P = u.searchParams, J = rows => ({ ok: true, status: 200, json: async () => rows });
  const after = k => P.getAll(k).filter(v => v.startsWith('gt.')).map(v => v.slice(3))[0];
  if (name === 'cdc_places' && P.has('measureid') && P.get('measureid').startsWith('in.')) {
    if (placesDown > 0) { placesDown--; return { ok: false, status: 500, json: async () => ({}) }; }
    pages++; return J(places.filter(r => !after('zip') || r.zip > after('zip')).slice(0, 1000));
  }
  if (name === 'zip_geo') {
    if (boxDown && P.has('lat')) return { ok: false, status: 500, json: async () => ({}) };
    return J(zips.map(z => ({ zip: z, ...at(z), pop_18plus: 1000, source: 'cdc_places' })).filter(r => (P.getAll('zip').some(v => v.startsWith('eq.')) ? 'eq.' + r.zip === P.get('zip') : !after('zip') || r.zip > after('zip'))));
  }
  if (name === 'demographics_raw') return J(zips.map((z, i) => ({ id: i, zip: z, state: 'TN', 'Total Population': 5000, 'Insured Population': 4500 })).filter(r => !P.getAll('zip').some(v => v.startsWith('eq.') && v !== 'eq.' + r.zip) && !after('zip')));
  if (name === 'market_benchmarks' && !P.has('key')) return J(ids.map(m => ({ kind: 'measure', key: m, data: { p05: 0, p25: 5, p50: 12, p75: 40, p95: 100 } })));
  return J([]);
};
globalThis.fetch = db;
const { handler } = require('../v2/netlify/functions/market-score.js');
// The model is given the averages market-score made from the rows it read.
let given = null; const realScore = MM.score; MM.score = i => { given = i; return realScore(i); };
const score = async () => JSON.parse((await handler({ httpMethod: 'GET', queryStringParameters: { zip: '38001' }, headers: {} })).body);
let d = await score();
ok(d.catchment && d.catchment.zip_count === 40 && pages >= 2, 'the area takes more than one page', [d.catchment && d.catchment.zip_count, pages]);
const expect = (39 * 10 + 90) / 40, off = ids.filter(m => Math.abs((given ? given.places[m] : NaN) - expect) > 1e-9);
ok(given && off.length === 0, `every ZIP counts toward every measure (${off.length} of ${ids.length} lost ${odd})`, off);
placesDown = 1; d = await score();
ok(d.model && Array.isArray(d.model.specialties), 'one failed page is asked for again');
placesDown = 99; d = await score();
ok(d.model && d.model.available === false && /did not answer/.test(d.model.reason), 'measures that do not load refuse the score rather than leave need to the age mix', d.model && d.model.reason);
placesDown = 0; boxDown = true; d = await score();
ok(d.model && d.model.available === false && /did not answer/.test(d.model.reason), 'so does a list of nearby ZIPs that did not load', d.model && d.model.reason);
boxDown = false;

// ---- the published listings' own paging, on an NPI several rows can share -----------
const src = read('v2/netlify/functions/providers-public.js'), a = src.indexOf('const ALL_PAGE_CAP'), b = src.indexOf('\n}\n', a);
const rows = Array.from({ length: 1500 }, (_, i) => ({ npi: String(1000000000 + Math.floor(i / 3)), id: i }));
const walk = new Function('fetch', src.slice(a, b + 2) + ';return pagedAll;')(async url => {
  const g = /npi=gt\.(\d+)/.exec(url); return { ok: true, json: async () => rows.filter(r => !g || r.npi > g[1]).slice(0, 1000) };
});
let got = await walk('http://x/t?a=1', 'npi', {});
ok(got.ok && got.rows.length === 1500 && new Set(got.rows.map(r => r.id)).size === 1500, 'every row of an NPI that a page splits is read, once', got.rows.length);
const one = Array.from({ length: 1000 }, (_, i) => ({ npi: '1', id: i }));
got = await new Function('fetch', src.slice(a, b + 2) + ';return pagedAll;')(async () => ({ ok: true, json: async () => one }))('http://x/t?a=1', 'npi', {});
ok(got.truncated === true, 'a page of one value is reported as cut off, not walked for ever');
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
