// The parts of the population dry run (scripts/population-dry-run.mjs):
// a reader that can only read, the tables held in memory, the site's own
// scoring code run over them, and the comparison. Nothing here can write.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import Module from 'node:module';
import vm from 'node:vm';
const FN = new URL('../../v2/netlify/functions/market-score.js', import.meta.url).pathname;
const require = createRequire(import.meta.url);
const MarketModel = require('../../v2/assets/market-model.js');
const ZipState = require('../../v2/assets/zip-state.js');
const Population = require('../../v2/assets/population.js');
const POP = 'Total Population';
export const pad = z => String(z == null ? '' : z).trim().padStart(5, '0');
const num = v => (v == null || v === '' || !isFinite(Number(v)) ? null : Number(v));

// ---- reading ----------------------------------------------------------------
// GET only: there is no method argument to get wrong. A page that fails is tried
// four times, then the whole run stops. A failed read is never an empty table.
export class ReadFailed extends Error {}
export function reader({ url, key, fetchFn = fetch, parallel = 8, wait = 1500 }) {
  const stats = { requests: 0, retries: 0, rows: 0 };
  let live = 0; const line = [];
  const slot = async () => { if (live >= parallel) await new Promise(r => line.push(r)); else live++; };
  const free = () => { const n = line.shift(); if (n) n(); else live--; };
  async function get(path) {
    await slot();
    try {
      let why = '';
      for (let i = 0; i < 4; i++) {
        if (i) { stats.retries++; await new Promise(r => setTimeout(r, wait * i)); }
        stats.requests++;
        try {
          const r = await fetchFn(`${url}/rest/v1/${path}`, { headers: { apikey: key, Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
          if (!r.ok) { why = 'HTTP ' + r.status; continue; }
          const b = await r.json();
          if (Array.isArray(b)) { stats.rows += b.length; return b; }
          why = 'the answer was not a list';
        } catch (e) { why = e && e.name === 'TimeoutError' ? 'no answer in 20 seconds' : 'network error'; }
      }
      throw new ReadFailed(`${path.split('?')[0]} did not load (${why})`);
    } finally { free(); }
  }
  // Every row, page by page on one or two columns that together are unique.
  async function walk(table, select, keys, filter, each) {
    const out = []; let last = null;
    const q = v => '%22' + encodeURIComponent(String(v)) + '%22';
    for (;;) {
      const [a, b] = keys;
      const from = !last ? '' : !b ? `&${a}=gt.${encodeURIComponent(last[a])}`
        : `&${a}=gte.${encodeURIComponent(last[a])}&or=(${a}.gt.${q(last[a])},and(${a}.eq.${q(last[a])},${b}.gt.${q(last[b])}))`;
      const page = await get(`${table}?select=${select}${filter ? '&' + filter : ''}${from}&order=${keys.join(',')}&limit=1000`);
      if (each) page.forEach(each); else for (const r of page) out.push(r);
      if (page.length < 1000) return out;
      const next = page[page.length - 1];
      if (last && keys.every(k => next[k] === last[k])) throw new ReadFailed(table + ' repeated a page');
      last = next;
    }
  }
  return { get, walk, stats };
}

const AGE_INCOME = ['Total: Under 6 years', 'Total: 6 to 18 years', 'Total: 19 to 25 years', 'Total: 26 to 34 years', 'Total: 35 to 44 years',
  'Total: 65 to 74 years', 'Total: 75 years and older', 'Total: HH Income Pop', 'Total: $75,000 to $99,999', 'Total: $100,000 and over'];
const qcol = c => '%22' + encodeURIComponent(c) + '%22';
export const zipSlices = Array.from({ length: 100 }, (_, i) => String(i).padStart(2, '0'));
export const npiSlices = Array.from({ length: 200 }, (_, i) => String(100 + i));
const zipRange = p => `zip=gte.${p}000` + (p === '99' ? '' : `&zip=lt.${String(Number(p) + 1).padStart(2, '0')}000`);
const npiRange = p => `npi=gte.${p}0000000` + (p === '299' ? '' : `&npi=lt.${Number(p) + 1}0000000`);

export async function loadTables(rd, say = () => {}) {
  const t = {};
  const job = async (name, f) => { t[name] = await f(); say(`read ${name}: ${(Array.isArray(t[name]) ? t[name].length : t[name].rows).toLocaleString()} rows`); };
  // Rows go straight into compact shapes: some of these tables hold over a million.
  const packed = async (slices, table, select, keys, filter, put) => {
    let rows = 0;
    await Promise.all(slices.map(s => rd.walk(table, select, keys, filter(s), r => { rows++; put(r, s); })));
    return rows;
  };
  const places = new Map(), access = new Map(), counts = new Map(), dir = newDirectory();
  await Promise.all([
    job('demographics', () => rd.walk('demographics_raw', ['id', 'zip', 'state', qcol(POP), qcol('Insured Population')].concat(AGE_INCOME.map(qcol)).join(','), ['id'])),
    job('census', () => rd.walk('census_acs_zcta', 'zip,state,acs_year,pop_total,households,median_hh_income,poverty_universe,poverty_below,income_bands,ins_universe,ins_uninsured,ins_medicare,ins_medicaid,signals,age_male,age_female', ['zip'])),
    job('zipCounties', () => rd.walk('zip_county_crosswalk', 'id,zip,fips,res_ratio', ['id'])),
    job('shortages', () => rd.walk('hpsa_designations', 'id,state,hpsa_score,hpsa_type,discipline,county', ['id'])),
    job('medicare', () => rd.walk('medicare_county_enrollment', 'fips,state,county,total_benes,original_medicare_benes,ma_and_other_benes,data_month,data_year', ['fips'])),
    job('benchmarks', () => rd.walk('market_benchmarks', 'kind,key,data', ['kind', 'key'])),
    job('extraCentres', () => rd.walk('zip_centres', 'zip,lat,lon,pop_18plus,source', ['zip'])),
    job('centres', () => rd.walk('cdc_places', 'zip,lat,lon,pop_18plus', ['zip'], 'measureid=eq.DENTAL')),
    job('popCentres', () => rd.walk('zip_pop_centres', 'zip,lat,lon', ['zip'])),
    job('places', async () => ({ rows: await packed(MarketModel.measureIds(), 'cdc_places', 'zip,measureid,value,pop_18plus,data_year', ['zip'], m => 'measureid=eq.' + m,
      r => { if (!places.has(r.zip)) places.set(r.zip, []); places.get(r.zip).push(r); }) })),
    job('access', async () => ({ rows: await packed(zipSlices, 'access_e2sfca', 'zip,specialty,per_1k,catchment_minutes', ['zip', 'specialty'], zipRange,
      r => { if (!access.has(r.zip)) access.set(r.zip, []); access.get(r.zip).push({ specialty: r.specialty, per_1k: r.per_1k, catchment_minutes: r.catchment_minutes }); }) })),
    job('listingCounts', async () => ({ rows: await packed(zipSlices, 'listing_counts_zip', 'k,zip,taxonomy_code,src,n,w,sites,lat,lng', ['zip', 'k'], zipRange,
      r => { if (!counts.has(r.zip)) counts.set(r.zip, []); counts.get(r.zip).push(r); }) })),
    job('organizations', async () => ({ rows: await packed(npiSlices, 'clinics', 'npi,zip,city,state', ['npi'], npiRange, r => addListing(dir, r, 0)) })),
    job('clinicians', async () => ({ rows: await packed(npiSlices, 'provider_individuals', 'npi,zip,city,state', ['npi'], npiRange, r => addListing(dir, r, 1)) }))
  ]);
  return Object.assign(t, { placesByZip: places, accessByZip: access, countsByZip: counts, dir });
}

// Listings per ZIP as written, per state, and per city and ZIP.
export const newDirectory = () => ({ zip: [new Map(), new Map()], state: new Map(), city: new Map() });
export function addListing(d, r, table) {
  const z = String(r.zip == null ? '' : r.zip); d.zip[table].set(z, (d.zip[table].get(z) || 0) + 1);
  const st = String(r.state || '').trim().toUpperCase(); if (!st) return;
  d.state.set(st, (d.state.get(st) || 0) + 1);
  const z5 = z.trim().split('-')[0].padStart(5, '0'), city = String(r.city || '').trim().toUpperCase().replace(/\s+/g, ' ');
  if (!/^\d{5}$/.test(z5) || z5 === '00000') return;
  const add = k => { let m = d.city.get(k); if (!m) d.city.set(k, m = new Map()); m.set(z5, (m.get(z5) || 0) + 1); };
  if (city) add(city + '|' + st);
  add('|' + st);
}

// ---- the tables, answered the way the database answers market-score.js -------
// Pages of 1,000 in key order, as the real one gives them. A question this does
// not know stops the run: it must never look like an empty answer.
const reply = rows => ({ ok: true, status: 200, json: async () => rows });
const by = (rows, k) => { const m = new Map(); rows.forEach(r => { const v = k(r); if (!m.has(v)) m.set(v, []); m.get(v).push(r); }); return m; };
export function memory(t) {
  const asc = k => (a, b) => (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0);
  const page = (rows, key, after) => {
    let i = 0;
    if (after != null) { let lo = 0, hi = rows.length; while (lo < hi) { const m = (lo + hi) >> 1; if (rows[m][key] > after) hi = m; else lo = m + 1; } i = lo; }
    return i === 0 && rows.length <= 1000 ? rows : rows.slice(i, i + 1000);
  };
  const sortedBy = (m, k) => { for (const v of m.values()) v.sort(asc(k)); return m; };
  const demZip = by(t.demographics, r => r.zip), demAll = t.demographics.slice().sort(asc('zip'));
  const acsZip = new Map(t.census.map(r => [r.zip, r])), acsAll = t.census.slice().sort(asc('zip'));
  const cw = sortedBy(by(t.zipCounties, r => pad(r.zip)), 'id'), hpsa = sortedBy(by(t.shortages, r => r.state), 'id');
  const medState = sortedBy(by(t.medicare, r => r.state), 'fips'), medFips = new Map(t.medicare.map(r => [r.fips, r]));
  const geoRows = t.centres.map(r => ({ ...r, source: 'cdc_places' })).concat(t.extraCentres).sort(asc('zip'));
  const geo = new Map(geoRows.map(r => [r.zip, r])), pop = new Map(t.popCentres.map(r => [r.zip, r]));
  const grid = rows => { const g = new Map(); rows.forEach(r => { if (r.lat == null) return; const k = Math.floor(r.lat) + '|' + Math.floor(r.lon); if (!g.has(k)) g.set(k, []); g.get(k).push(r); }); return g; };
  const geoGrid = grid(geoRows), popGrid = grid(t.popCentres);
  const box = (g, P) => {
    const n = k => P.getAll(k).reduce((o, v) => { const [op, x] = [v.slice(0, 3), Number(v.slice(4))]; o[op] = x; return o; }, {});
    const la = n('lat'), lo = n('lon'), out = [];
    for (let a = Math.floor(la.gte); a <= Math.floor(la.lte); a++) for (let b = Math.floor(lo.gte); b <= Math.floor(lo.lte); b++)
      for (const r of g.get(a + '|' + b) || []) if (r.lat >= la.gte && r.lat <= la.lte && r.lon >= lo.gte && r.lon <= lo.lte) out.push(r);
    return out.sort(asc('zip'));
  };
  for (const v of t.placesByZip.values()) v.sort(asc('measureid'));
  for (const v of t.countsByZip.values()) v.sort(asc('k'));
  // Only how many listings a ZIP has matters to the whole-area score, so one set
  // of numbered stand-ins serves every ZIP.
  const pool = [];
  const standIns = (n, after) => { const i = after == null ? 0 : Number(after) + 1; while (pool.length < Math.min(n, i + 1000)) pool.push({ npi: String(pool.length).padStart(10, '0'), taxonomy_code: null }); return pool.slice(i, Math.min(n, i + 1000)); };
  // One ZIP, or a run of them (`gte`, `lt`) from a cursor (`gt`).
  const byZip = (one, all) => P => {
    const z = Object.fromEntries(P.getAll('zip').map(v => [v.slice(0, v.indexOf('.')), v.slice(v.indexOf('.') + 1)]));
    if (z.eq) return one(z.eq);
    if (!z.gte) throw new Error('unexpected read: a table without a ZIP or a run of them');
    const at = v => { let lo = 0, hi = all.length; while (lo < hi) { const m = (lo + hi) >> 1; if (all[m].zip >= v) hi = m; else lo = m + 1; } return lo; };
    return page(all.slice(at(z.gte), z.lt ? at(z.lt) : all.length), 'zip', z.gt);
  };
  const zipsIn = v => v.replace(/^in\.\(|\)$/g, '').split(',');

  const tables = {
    demographics_raw: byZip(z => demZip.get(z) || [], demAll),
    census_acs_zcta: byZip(z => [acsZip.get(z)].filter(Boolean), acsAll),
    zip_county_crosswalk: P => {
      const rows = cw.get(/zip\.eq\.(\d{5})/.exec(P.get('or'))[1]) || [];
      return /res_ratio/.test(P.get('order')) ? rows.slice().sort((a, b) => (Number(b.res_ratio) || 0) - (Number(a.res_ratio) || 0)).slice(0, 1) : page(rows, 'id', P.has('id') ? Number(P.get('id').slice(3)) : null);
    },
    hpsa_designations: P => page(hpsa.get(P.get('state').slice(3)) || [], 'id', P.has('id') ? Number(P.get('id').slice(3)) : null),
    medicare_county_enrollment: P => {
      const f = P.getAll('fips'), inn = f.find(v => v.startsWith('in.')), after = f.find(v => v.startsWith('gt.'));
      const rows = inn ? zipsIn(inn).map(x => medFips.get(x)).filter(Boolean).sort(asc('fips')) : medState.get(P.get('state').slice(3)) || [];
      return page(rows, 'fips', after ? after.slice(3) : null);
    },
    market_benchmarks: P => P.has('key') ? t.benchmarks.filter(r => r.kind === P.get('kind').slice(3) && r.key === P.get('key').slice(3)) : t.benchmarks.slice(0, 500),
    zip_geo: P => {
      const z = P.getAll('zip'), eq = z.find(v => v.startsWith('eq.')), inn = z.find(v => v.startsWith('in.')), after = z.find(v => v.startsWith('gt.'));
      return eq ? [geo.get(eq.slice(3))].filter(Boolean) : inn ? zipsIn(inn).map(x => geo.get(x)).filter(Boolean) : page(box(geoGrid, P), 'zip', after ? after.slice(3) : null);
    },
    zip_pop_centres: P => {
      const z = P.getAll('zip'), eq = z.find(v => v.startsWith('eq.')), after = z.find(v => v.startsWith('gt.'));
      return eq ? [pop.get(eq.slice(3))].filter(Boolean) : page(box(popGrid, P), 'zip', after ? after.slice(3) : null);
    },
    listing_counts_zip: P => page(zipsIn(P.get('zip')).flatMap(z => t.countsByZip.get(z) || []).sort(asc('k')), 'k', P.has('k') ? P.get('k').slice(3) : null),
    cdc_places: P => {
      const z = P.getAll('zip'), inn = z.find(v => v.startsWith('in.')), after = z.find(v => v.startsWith('gt.'));
      if (!inn) return [];              // a centre zip_geo does not have either
      return page(zipsIn(inn).sort().flatMap(x => t.placesByZip.get(x) || []), 'zip', after ? after.slice(3) : null);
    },
    access_e2sfca: P => t.accessByZip.get(P.get('zip').slice(3)) || [],
    sahie_county: () => [], market_concentration: () => []   // shown beside the score, never in it
  };
  const listings = i => P => {
    // The whole catchment, listing by listing: only asked when it has no totals.
    if (/primary_taxonomy/.test(P.get('select'))) return [];
    const forms = zipsIn(P.getAll('zip').find(v => v.startsWith('in.')));
    return standIns(forms.reduce((n, z) => n + (t.dir.zip[i].get(z) || 0), 0), P.has('npi') ? P.get('npi').slice(3) : null);
  };
  tables.clinics = listings(0); tables.provider_individuals = listings(1); tables.provider_individuals_weighted = () => [];
  return async (url, o = {}) => {
    if (o.method && o.method !== 'GET') throw new Error('the dry run never writes');
    const u = new URL(String(url)), name = u.pathname.split('/').pop();
    if (!tables[name]) throw new Error('unexpected read: ' + name);
    return reply(tables[name](u.searchParams));
  };
}

// ---- the site's scoring code, with each set of averages -----------------------
// One file, run twice (2026-12-23; until the switch was built the job swapped two
// lines of it in memory). Which count it uses depends only on whether the averages
// stored under the version name are there (v2/assets/population.js), so `now` reads
// tables without them and `next` reads tables with them.
export function scorers(source = readFileSync(FN, 'utf8')) {
  if (!Population.VERSION) throw new Error('v2/assets/population.js names no version, so there is no second count to compare');
  if (!/Population\.isLive\(/.test(source) || !/Population\.averageKey\(state, byResidents\)/.test(source)) throw new Error('market-score.js has changed: it no longer chooses its population by the stored version. Update this job.');
  // Each copy gets its own fetch, so two can never read each other's tables.
  const load = src => {
    const m = { exports: {} }, box = { fetch: null };
    vm.runInThisContext(Module.wrap(src.replace(/^/, 'const fetch = (...a) => __box.fetch(...a);')).replace(/^\(function \(/, '(function (__box, '), { filename: FN })
      .call(m.exports, box, m.exports, createRequire(FN), m, FN, new URL('.', 'file://' + FN).pathname);
    return async (zip, fetchFn) => {
      box.fetch = fetchFn;
      const r = await m.exports.handler({ httpMethod: 'GET', queryStringParameters: { zip }, headers: {} });
      return r.statusCode === 200 ? JSON.parse(r.body) : { available: false, reason: 'HTTP ' + r.statusCode, failed: true };
    };
  };
  return { now: load(source), next: load(source) };
}

// ---- one state per ZIP, and the averages ---------------------------------------
// The site's own rule (v2/assets/zip-state.js), so a ZIP counts once, in the
// state its score is ranked in. `county` is the live table's main county, kept
// beside it so the report shows when that file has gone out of date.
export function assignStates(t) {
  const dem = by(t.demographics, r => r.zip), cw = by(t.zipCounties, r => pad(r.zip)), out = new Map();
  const main = z => { const m = ZipState.mainCounty(cw.get(z)); return m ? m.state : null; };
  const acs = new Map(t.census.map(r => [r.zip, r]));
  for (const z of new Set([...dem.keys(), ...acs.keys()])) {
    if (!/^\d{5}$/.test(z) || z === '00000') continue;
    const rows = dem.get(z) || [], a = acs.get(z) || null, county = main(z);
    const listed = [...new Set(rows.filter(r => num(r[POP]) > 0).map(r => String(r.state || '').trim().toUpperCase()).filter(Boolean))];
    out.set(z, { zip: z, state: ZipState.stateOf(z, rows.map(r => r.state).concat(a ? a.state : [])), county, listed,
      old: Math.max(0, ...rows.map(r => num(r[POP]) || 0)) || null, now: a && num(a.pop_total) != null ? num(a.pop_total) : null });
  }
  return out;
}
export function stateTotals(places) {
  const people = new Map(), counted = [];
  for (const p of places.values()) if (p.state && p.now > 0) { people.set(p.state, (people.get(p.state) || 0) + p.now); counted.push([p.zip, p.state]); }
  return { people, counted };
}
// Same rule as build-market-benchmarks.mjs: listings over people, two decimals,
// no average under 100,000 people. The listings are the stored ones, so only the
// population differs.
export function averages(t, people) {
  const stored = new Map(t.benchmarks.filter(r => r.kind === 'state_density' && /^[A-Z]{2}$/.test(r.key)).map(r => [r.key, r.data])), out = new Map();
  for (const st of new Set([...stored.keys(), ...people.keys()])) {
    const o = stored.get(st) || null, n = people.get(st) || 0, listings = o ? o.listings : t.dir.state.get(st) || 0;
    out.set(st, { old: o ? Number(o.per_1k) : null, oldPeople: o ? o.population : null, people: n, listings, now: listings && n >= 100000 ? Number((listings / n * 1000).toFixed(2)) : null });
  }
  return out;
}
// The tables as they were before the version was written, and as they are after.
const versioned = r => r.kind === 'state_density' && !/^[A-Z]{2}$/.test(r.key);
export const withoutVersion = t => ({ ...t, benchmarks: t.benchmarks.filter(r => !versioned(r)) });
export function withAverages(t, avg) {
  const mine = [...avg].filter(([, a]) => a.now != null).map(([st, a]) => ({ kind: 'state_density', key: Population.averageKey(st, true), data: { per_1k: a.now, listings: a.listings, population: a.people } }));
  return { ...t, benchmarks: withoutVersion(t).benchmarks.concat(mine, { kind: 'state_density', key: Population.VERSION, data: { complete: true, states: mine.length } }) };
}

// ---- city and state searches ----------------------------------------------------
// dashboard-v3.js scores the most populous ZIP holding at least 1% of a search's
// listings. The spellings a city search accepts come from dashboard-core.js.
export function spellings() {
  const core = readFileSync(new URL('../../v2/assets/dashboard-core.js', import.meta.url), 'utf8');
  const a = core.indexOf('const CITY_ABBREV = '), b = core.indexOf('function cityEqOr(');
  if (a < 0 || b < 0) throw new Error('dashboard-core.js has changed: the city spellings were not found');
  return new Function(core.slice(a, b) + ';return cityNameVariants')();
}
export function pickZip(per, popOf) {
  let total = 0; for (const n of per.values()) total += n;
  for (const share of [0.01, 0]) {
    let best = null, most = 0;
    for (const z of [...per.keys()].sort()) { const p = popOf(z) || 0; if (per.get(z) >= total * share && p > most) { most = p; best = z; } }
    if (best) return best;
  }
  return null;
}
export function searchPicks(dir, places) {
  const variants = spellings(), seen = new Set(), out = [];
  for (const k of dir.city.keys()) {
    if (seen.has(k)) continue;
    const [city, st] = k.split('|'), per = new Map();
    const keys = city ? [...new Set(variants(city).map(v => v.toUpperCase() + '|' + st).concat(k))] : [k];
    keys.forEach(x => { seen.add(x); (dir.city.get(x) || new Map()).forEach((n, z) => per.set(z, (per.get(z) || 0) + n)); });
    const old = pickZip(per, z => (places.get(z) || {}).old), now = pickZip(per, z => (places.get(z) || {}).now);
    let listings = 0; for (const n of per.values()) listings += n;
    if (old || now) out.push({ search: city ? city + ', ' + st : 'all of ' + st, kind: city ? 'city' : 'state', listings, old, now, changed: old !== now });
  }
  return out;
}

// ---- comparing one ZIP -------------------------------------------------------------
export function compareZip(p, a, b) {
  const has = d => !!(d && d.available && d.score != null), m = d => (d && d.metrics) || {};
  const row = { zip: p.zip, state: p.state, oldPop: p.old, newPop: p.now, oldPer1k: num(m(a).providers_per_1k), newPer1k: num(m(b).providers_per_1k),
    listings: num(m(a).total_listings) ?? num(m(b).total_listings), old: has(a) ? a.score : null, now: has(b) ? b.score : null, oldLabel: has(a) ? a.label : null, newLabel: has(b) ? b.label : null,
    basis: m(a).population_basis || m(b).population_basis || null, reason: has(b) ? '' : (b && b.reason) || '', move: null, spec: [], scored: 0 };
  if (row.old != null && row.now != null) row.move = row.now - row.old;
  const sp = d => new Map((has(d) && d.model && d.model.specialties || []).map(x => [x.specialty, x]));
  const A = sp(a), B = sp(b);
  for (const name of new Set([...A.keys(), ...B.keys()])) {
    const x = A.get(name), y = B.get(name), o = x ? x.score : null, n = y ? y.score : null;
    if (o != null) row.scored++;
    if (o === n && (x || {}).archetype_name === (y || {}).archetype_name) continue;
    // Known reasons. Anything else is one the report cannot explain.
    const why = has(a) && !has(b) ? 'the ZIP loses its score: the Census lists no residents'
      : !has(a) && has(b) ? 'the ZIP gains a score' : row.basis === 'acs' ? 'the ZIP already falls back to Census figures' : null;
    row.spec.push({ specialty: name, old: o, now: n, oldLabel: x ? x.archetype_name : null, newLabel: y ? y.archetype_name : null, why });
  }
  return row;
}
