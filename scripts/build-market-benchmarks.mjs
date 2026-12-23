// Build the national benchmarks the market model scores against, into
// market_benchmarks (migration 021).
//
// Two kinds of row:
//
//   kind 'measure'   key = PLACES measure id (CHD, DIABETES, ...)
//                    data = { p05, p25, p50, p75, p95, n, data_year }
//                    Percentiles of the ZIP-level crude prevalence across every
//                    ZCTA PLACES publishes. Unweighted by population on purpose:
//                    the question the model asks is "how does this catchment
//                    compare with a typical US ZIP", not with a typical adult.
//
//   kind 'state_density' key = 2-letter state code
//                    data = { per_1k, listings, organizations, individuals, population, zips }
//                    ALL listings (clinics + provider_individuals, every taxonomy)
//                    per 1,000 residents in that state. The whole-area "Provider
//                    supply" line in Insights compares a ZIP with this, so numerator
//                    and denominator must match what market-score.js counts locally:
//                    every listing, both tables, over Census population. (It used to
//                    compare with a hard-coded 5.8 built from organizations alone,
//                    which overstated supply.)
//                    Since 2026-12-23 also key 'residents-v1:TN': the same
//                    listings over ALL residents (census_acs_zcta), and key
//                    'residents-v1', the marker that says that set is complete.
//                    v2/assets/population.js decides which set the site reads.
//
//   kind 'care_type' key = a facility type (MarketModel.FACILITY_TYPES, 2026-10-25)
//                    data = { rate_per_10k, sites, adults }
//                    Organization listings nationally whose code is in that
//                    care type (MarketModel.facilityCodes: the door's
//                    organization codes, or the safety-net codes for Low-cost
//                    clinics), per 10,000 US adults. Needs migration 042.
//
//   kind 'specialty' key = specialty label from assets/specialties.js
//                    data = { rate_per_1k, clinicians, adults, rate_per_1k_weighted, clinicians_weighted }
//                    Listings nationally whose NUCC taxonomy_code the reviewed
//                    table puts in the specialty (TaxonomyMap.codesFor), per
//                    1,000 US adults: the same membership market-score.js
//                    applies locally. Listings with no code count in no
//                    specialty (they still count in state density).
//
// WHY A FULL SCAN, NOT count=exact + ilike. primary_taxonomy has no index, so
// an ilike count over ~7M rows hits the statement timeout (57014, confirmed
// on the first run). Instead every row's code is read in 1,000-row pages
// keyed on npi (the primary key / unique index on both tables, so each page
// is an index range scan), split into 20 NPI-prefix slices fetched in
// parallel, and tallied per distinct code here.
//
// Until this has run, market-score.js falls back to the six broad groups and
// says so in every specialty's caveats and confidence.
//
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
// Run: node scripts/build-market-benchmarks.mjs [--dry-run] [--residents-only]

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const MarketModel = require('../v2/assets/market-model.js');
const SPECIALTIES = require('../v2/assets/specialties.js').SCORED;
// A specialty's national rate counts the listings whose NUCC code the reviewed table puts in it.
const TaxonomyMap = require('../v2/assets/taxonomy-map.js');
const ZipState = require('../v2/assets/zip-state.js');
const Population = require('../v2/assets/population.js');

const TABLE = 'market_benchmarks';
const GEO_MEASURE = 'DENTAL';   // same measure market-score.js reads pop_18plus from
const dryRun = process.argv.includes('--dry-run');
const residentsOnly = process.argv.includes('--residents-only');

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required');
const H = { apikey: SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` };

async function rest(path, init = {}, attempt = 1) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { ...H, ...(init.headers || {}) } });
  if (!res.ok) {
    if (attempt < 3 && res.status >= 500) { await new Promise(r => setTimeout(r, attempt * 2000)); return rest(path, init, attempt + 1); }
    throw new Error(`${path.slice(0, 80)}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  }
  return res;
}

// Keyset on zip is safe here: (zip, measureid) is the primary key, so zip is
// unique within one measure.
async function measureRows(id) {
  const out = [];
  let last = '';
  for (;;) {
    const res = await rest(`cdc_places?measureid=eq.${id}${last ? `&zip=gt.${last}` : ''}&select=zip,value,pop_18plus,data_year&order=zip&limit=1000`);
    const rows = await res.json();
    out.push(...rows);
    if (rows.length < 1000) return out;
    last = rows[rows.length - 1].zip;
  }
}

function quantile(sorted, q) {
  if (!sorted.length) return null;
  const i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
  return Number((sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo)).toFixed(3));
}


// NPIs are 10 digits beginning 1 or 2: slices "10".."29" cover every row.
const SLICES = Array.from({ length: 20 }, (_, i) => String(10 + i));

async function tallySlice(table, prefix, tally, stateTally, wtally) {
  const upper = String(Number(prefix) + 1);
  let last = null, n = 0;
  for (;;) {
    const seek = last ? `npi=gt.${last}` : `npi=gte.${prefix}`;
    const res = await rest(`${table}?select=npi,taxonomy_code,state&${seek}&npi=lt.${upper}&order=npi&limit=1000`);
    const rows = await res.json();
    for (const r of rows) {
      const t = r.taxonomy_code || ''; tally.set(t, (tally.get(t) || 0) + 1);
      // Site weight (migration 052): 1 unless the clinician splits time across offices.
      const w = table === 'provider_individuals' && WEIGHTS.has(String(r.npi)) ? WEIGHTS.get(String(r.npi)) : 1;
      wtally.set(t, (wtally.get(t) || 0) + w);
      const st = String(r.state || '').trim().toUpperCase();
      if (st) stateTally.set(st, (stateTally.get(st) || 0) + 1);
    }
    n += rows.length;
    if (rows.length < 1000) return n;
    last = rows[rows.length - 1].npi;
  }
}

const WEIGHTS = new Map();
async function loadWeights() {
  let last = '';
  for (;;) {
    const res = await rest(`clinician_weight?select=npi,w${last ? `&npi=gt.${last}` : ''}&order=npi&limit=1000`);
    const rows = await res.json();
    for (const r of rows) { const w = Number(r.w); if (Number.isFinite(w)) WEIGHTS.set(String(r.npi), w); }
    if (rows.length < 1000) break;
    last = rows[rows.length - 1].npi;
  }
  console.log(`  site weights below 1: ${WEIGHTS.size.toLocaleString()} clinicians`);
}

async function tallyTable(table) {
  const tally = new Map(), stateTally = new Map(), wtally = new Map();
  let total = 0, next = 0;
  const worker = async () => {
    // Not `total += await ...`: that reads `total` before awaiting, so
    // parallel workers overwrite each other (the first run logged 1.8M of ~9M).
    while (next < SLICES.length) { const n = await tallySlice(table, SLICES[next++], tally, stateTally, wtally); total += n; }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  console.log(`  ${table}: ${total.toLocaleString()} rows, ${tally.size} distinct taxonomy codes, ${(tally.get('') || 0).toLocaleString()} without one`);
  return { tally, stateTally, wtally, total };
}

// Census population and ZIP count by state: each ZIP once, in the state the
// shared rule gives it (v2/assets/zip-state.js, 2026-12-23). Until then the
// stored state was used, so 273 ZIPs counted in two states and 122 in a wrong
// one. Walked on `id`, which is unique; `zip` is not. ZIPs with a NULL
// population (PO boxes, mostly) contribute nothing, as they do locally.
async function statePopulation() {
  const pop = new Map(), zips = new Map(), each = new Map();
  let last = '';
  for (;;) {
    const res = await rest(`demographics_raw?select=id,zip,state,%22Total%20Population%22${last ? `&id=gt.${last}` : ''}&order=id&limit=1000`);
    const rows = await res.json();
    for (const r of rows) {
      const p = Number(r['Total Population']) || 0, e = each.get(r.zip) || { people: 0, named: [] };
      e.people = Math.max(e.people, p); e.named.push(r.state); each.set(r.zip, e);
    }
    if (rows.length < 1000) break;
    last = rows[rows.length - 1].id;
  }
  for (const [zip, e] of each) {
    const st = ZipState.stateOf(zip, e.named);
    if (!st || e.people <= 0) continue;
    pop.set(st, (pop.get(st) || 0) + e.people);
    zips.set(st, (zips.get(st) || 0) + 1);
  }
  return { pop, zips, each };
}

// All residents by state, the count behind the versioned averages (2026-12-23):
// census_acs_zcta, each ZIP once, in the state the shared rule gives it.
async function residentsByState(each) {
  const pop = new Map(), zips = new Map();
  let last = '';
  for (;;) {
    const res = await rest(`census_acs_zcta?select=zip,state,pop_total${last ? `&zip=gt.${last}` : ''}&order=zip&limit=1000`);
    const rows = await res.json();
    for (const r of rows) {
      const n = Population.people(r.pop_total), st = n && ZipState.stateOf(r.zip, ((each.get(r.zip) || {}).named || []).concat(r.state || []));
      if (!st) continue;
      pop.set(st, (pop.get(st) || 0) + n);
      zips.set(st, (zips.get(st) || 0) + 1);
    }
    if (rows.length < 1000) break;
    last = rows[rows.length - 1].zip;
  }
  return { pop, zips };
}

async function main() {
  const rows = [];

  // US adults, from the same PLACES population column the catchment uses.
  const geo = await measureRows(GEO_MEASURE);
  const adults = geo.reduce((s, r) => s + (Number(r.pop_18plus) || 0), 0);
  console.log(`US adults (PLACES ${GEO_MEASURE} pop_18plus): ${adults.toLocaleString()} across ${geo.length} ZCTAs`);
  if (adults < 150e6) throw new Error(`adult total ${adults} is implausibly low; PLACES import incomplete?`);

  for (const id of MarketModel.measureIds()) {
    const got = id === GEO_MEASURE ? geo : await measureRows(id);
    const vals = got.map(r => Number(r.value)).filter(v => isFinite(v)).sort((a, b) => a - b);
    if (vals.length < 1000) { console.log(`  ${id}: only ${vals.length} values, skipped`); continue; }
    const data = { p05: quantile(vals, 0.05), p25: quantile(vals, 0.25), p50: quantile(vals, 0.5),
      p75: quantile(vals, 0.75), p95: quantile(vals, 0.95), n: vals.length, data_year: got[0].data_year || null };
    console.log(`  ${id}: p05 ${data.p05}  p50 ${data.p50}  p95 ${data.p95}  (n ${data.n})`);
    rows.push({ kind: 'measure', key: id, data });
  }

  console.log('\nReading every listing\'s taxonomy (this takes a few minutes)');
  const clinics = await tallyTable('clinics');
  // Site weights (2026-11-23, step 10): clinician_weight holds only NPIs whose
  // weight is below 1 (migration 052); everyone else counts 1. Row counts are
  // unchanged, and the weighted rate is stored beside the plain one.
  await loadWeights();
  const individuals = await tallyTable('provider_individuals');
  // MIN_LISTINGS exists only so a test can run this against a small fake database.
  const minListings = Number(process.env.MIN_LISTINGS) || 5e6;
  if (clinics.total + individuals.total < minListings) throw new Error(`fewer than ${minListings.toLocaleString()} listings read; NPPES load incomplete?`);
  const merged = new Map(clinics.tally);
  for (const [t, n] of individuals.tally) merged.set(t, (merged.get(t) || 0) + n);
  const mergedW = new Map(clinics.tally);
  for (const [t, n] of individuals.wtally) mergedW.set(t, (mergedW.get(t) || 0) + n);

  // Like-for-like density per state: every listing over Census population.
  const { pop, zips: zipCount, each } = await statePopulation();
  const totalPop = [...pop.values()].reduce((a, b) => a + b, 0);
  console.log(`\nCensus population across ${pop.size} states/territories: ${totalPop.toLocaleString()}`);
  if (totalPop < 250e6) throw new Error(`population total ${totalPop} is implausibly low; demographics_raw incomplete?`);
  let allListings = 0;
  for (const [st, popN] of [...pop.entries()].sort()) {
    const orgs = clinics.stateTally.get(st) || 0, people = individuals.stateTally.get(st) || 0;
    const listings = orgs + people;
    if (!listings || popN < 100000) { console.log(`  ${st}: skipped (${listings} listings, population ${popN})`); continue; }
    allListings += listings;
    const data = { per_1k: Number(((listings / popN) * 1000).toFixed(2)), listings, organizations: orgs, individuals: people, population: popN, zips: zipCount.get(st) || 0 };
    console.log(`  ${st}: ${listings.toLocaleString()} listings / ${popN.toLocaleString()} people = ${data.per_1k}/1k`);
    rows.push({ kind: 'state_density', key: st, data });
  }
  console.log(`  all states: ${(allListings / totalPop * 1000).toFixed(2)} listings per 1,000 residents`);

  // The same listings over ALL residents, beside the rows above and never in
  // place of them, under a version name (v2/assets/population.js). The marker row
  // goes in the same request: the site uses this version only once it is there.
  const VERSION = Population.VERSION || 'residents-v1';
  const now = await residentsByState(each);
  const residents = [...now.pop.values()].reduce((a, b) => a + b, 0);
  if (residents < 320e6) throw new Error(`resident total ${residents} is implausibly low; census_acs_zcta incomplete?`);
  let built = 0;
  console.log(`\nAll residents (${VERSION}): ${residents.toLocaleString()} across ${now.pop.size} states/territories`);
  for (const [st, n] of [...now.pop.entries()].sort()) {
    const orgs = clinics.stateTally.get(st) || 0, people = individuals.stateTally.get(st) || 0, listings = orgs + people;
    if (!listings || n < 100000) { console.log(`  ${st}: skipped (${listings} listings, ${n} residents)`); continue; }
    const per_1k = Number(((listings / n) * 1000).toFixed(2)), was = rows.find(r => r.kind === 'state_density' && r.key === st);
    console.log(`  ${st}: ${listings.toLocaleString()} listings / ${n.toLocaleString()} residents = ${per_1k}/1k (older count: ${was ? was.data.per_1k : 'none'})`);
    rows.push({ kind: 'state_density', key: VERSION + ':' + st, data: { per_1k, listings, organizations: orgs, individuals: people, population: n, zips: now.zips.get(st) || 0 } });
    built++;
  }
  const want = ZipState.states().length;
  if (built < want) throw new Error(`only ${built} of ${want} states have a resident average; nothing written`);
  rows.push({ kind: 'state_density', key: VERSION, data: { complete: true, states: built, population: residents } });

  for (const [label] of SPECIALTIES) {
    let clinicians = 0, weighted = 0;
    for (const code of TaxonomyMap.codesFor(label)) { clinicians += merged.get(code) || 0; weighted += mergedW.get(code) || 0; }
    const data = { rate_per_1k: Number(((clinicians / adults) * 1000).toFixed(4)), clinicians, adults,
      rate_per_1k_weighted: Number(((weighted / adults) * 1000).toFixed(4)), clinicians_weighted: Math.round(weighted) };
    console.log(`  ${label}: ${clinicians.toLocaleString()} listings, ${data.rate_per_1k}/1k (site-weighted ${weighted.toFixed(1)})`);
    if (clinicians > 0) rows.push({ kind: 'specialty', key: label, data });
  }

  // Places patients go: organizations per care type (market-score's facilities).
  const facilityCodes = MarketModel.facilityCodes(TaxonomyMap);
  for (const type of MarketModel.FACILITY_TYPES) {
    let sites = 0;
    for (const code of facilityCodes[type]) sites += merged.get(code) || 0;
    const data = { rate_per_10k: Number(((sites / adults) * 10000).toFixed(4)), sites, adults };
    console.log(`  ${type}: ${sites.toLocaleString()} sites, ${data.rate_per_10k} per 10k adults`);
    if (sites > 0) rows.push({ kind: 'care_type', key: type, data });
  }

  // --residents-only (2026-12-23): write the resident averages and their marker and
  // nothing else, so turning them on cannot also refresh a national rate.
  const mine = r => r.kind === 'state_density' && (r.key === VERSION || r.key.startsWith(VERSION + ':'));
  const out = residentsOnly ? rows.filter(mine) : rows;
  console.log(`\n${out.length} benchmark rows${residentsOnly ? ` to write, of ${rows.length} worked out: only the resident averages` : ''}`);
  if (dryRun) { console.log('dry run, nothing written'); return; }
  const stamped = out.map(r => ({ ...r, refreshed_at: new Date().toISOString() }));
  await rest(`${TABLE}?on_conflict=kind,key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify(stamped)
  });
  console.log('written');
}

main().catch(e => { console.error(e); process.exit(1); });
