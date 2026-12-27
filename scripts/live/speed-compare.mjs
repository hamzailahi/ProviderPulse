#!/usr/bin/env node
// Same answers, less waiting (2026-12-26): runs the site's code from two versions of
// the repo against the live database and compares every result exactly.
//
//   scores    market-score for ZIPs in every state and Puerto Rico, big and small,
//             with different specialties and options: the whole answer, byte for byte
//   searches  patient searches (specialty, kind of care, procedure, name): every
//             result, its order, group and labels
//   map       the dashboard's ZIP, several-ZIP and city searches: every listing in
//             the order it is drawn, with its Census figures, and the notes
//
// Read only: it sends GET requests with the public key, as a visitor's browser does.
// Both versions are given the same database replies where they ask the same question,
// so a listing added in between cannot look like a difference. Where the database did
// not answer one of them in time the pair is asked again, then counted apart as "not
// compared", never as a match.
//
//   node scripts/live/speed-compare.mjs                     everything, against origin/main
//   node scripts/live/speed-compare.mjs scores --part 1/6   a sixth of the scores
//   --before <ref>    the version to compare with (default origin/main)
//   --out <folder>    where to save the detail (default: not saved)
//   --index 071       searches only: both sides run this checkout, and the second gets
//                     the organizations in the order migration 071's index returns
//                     them (latitude, longitude, code; the rest reversed, the worst
//                     case), so an order that leans on the database's shows up
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, symlinkSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { AsyncLocalStorage } from 'node:async_hooks';

const args = process.argv.slice(2), opt = n => { const i = args.indexOf('--' + n); return i < 0 ? null : args[i + 1]; };
const kinds = args.includes('--index') ? ['searches'] : ['scores', 'searches', 'map'].filter(k => !args.some(a => ['scores', 'searches', 'map'].includes(a)) || args.includes(k));
const [part, parts] = (opt('part') || '1/1').split('/').map(Number);
const here = path.resolve(import.meta.dirname, '../..');
const URL_ = process.env.SUPABASE_URL = 'https://khkmdultmrggpfvkbfzj.supabase.co';
const KEY = process.env.SUPABASE_ANON_KEY = 'sb_publishable_20jR_VjWJuUyj2_oiaHeZg_8VWHlJbQ';
const ref = opt('before') || 'origin/main';
const before = mkdtempSync(path.join(tmpdir(), 'pp-before-'));
execFileSync('tar', ['-x', '-C', before], { input: execFileSync('git', ['archive', ref, 'v2/netlify/functions', 'v2/assets', 'scripts'], { cwd: here, maxBuffer: 1 << 30 }) });
if (existsSync(path.join(here, 'v2/node_modules'))) symlinkSync(path.join(here, 'v2/node_modules'), path.join(before, 'v2/node_modules'));

// ---- one set of replies for both versions ------------------------------------------
const realFetch = globalThis.fetch;
let slots = 10; const line = [];
const slot = async fn => { if (slots > 0) slots--; else await new Promise(r => line.push(r)); try { return await fn(); } finally { if (line.length) line.shift()(); else slots++; } };
function shared() {
  const kept = new Map();
  const get = async (url, o = {}) => {
    const u = String(url), h = o.headers || {}, k = u + '|' + (h.Prefer || '');
    if ((o.method || 'GET') !== 'GET' || !u.startsWith(URL_)) return new Response('[]', { status: 200 });
    if (!kept.has(k)) {
      const r = await slot(() => realFetch(u, { headers: h, signal: AbortSignal.timeout(20000) })).catch(() => null);
      const body = r ? await r.text() : '';
      if (!r || !r.ok) { get.bad = true; return new Response(body || '{}', { status: r ? r.status : 500 }); }
      kept.set(k, { body, headers: { 'content-type': 'application/json', 'content-range': r.headers.get('content-range') || '' }, status: r.status });
    }
    const v = kept.get(k);
    return new Response(v.body, { status: v.status, headers: v.headers });
  };
  return get;
}
// The same listings as migration 071's index hands them over, cut into the same pages.
const asIndex = get => async (url, o) => {
  const m = /^(.*\/clinics\?latitude=gte.*)&limit=1000&offset=(\d+)$/.exec(String(url));
  if (!m) return get(url, o);
  const all = [];
  for (let at = 0; ; at += 1000) {
    const r = await get(`${m[1]}&limit=1000&offset=${at}`, o);
    if (!r.ok) return r;
    const b = await r.json(); all.push(...b);
    if (b.length < 1000) break;
  }
  all.reverse().sort((a, b) => a.latitude - b.latitude || a.longitude - b.longitude || (a.taxonomy_code < b.taxonomy_code ? -1 : a.taxonomy_code > b.taxonomy_code ? 1 : 0));
  return new Response(JSON.stringify(all.slice(+m[2], +m[2] + 1000)), { status: 200, headers: { 'content-type': 'application/json' } });
};
const db = async p => { for (let i = 0; i < 4; i++) { const r = await realFetch(`${URL_}/rest/v1/${p}`, { headers: { apikey: KEY } }).catch(() => null); if (r && r.ok) return r.json(); } throw new Error('could not read ' + p); };

// ---- what to compare -----------------------------------------------------------------
const ST = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR'.split(' ');
const req = createRequire(import.meta.url), SPEC = req(path.join(here, 'v2/assets/specialties.js')), TM = req(path.join(here, 'v2/assets/taxonomy-map.js')), PF = req(path.join(here, 'v2/assets/procedure-finder.js'));
const labels = SPEC.map(x => x[0]), doors = Object.values(TM.careTypes);
const byState = {};
await Promise.all(ST.map(async st => { byState[st] = (await slot(() => db(`census_acs_zcta?state=eq.${st}&select=zip,pop_total&order=pop_total.desc.nullslast,zip&limit=1000`))); }));
const nth = (st, f) => { const l = byState[st]; return l[Math.min(l.length - 1, Math.floor((l.length - 1) * f))].zip; };

const jobs = [];
if (kinds.includes('scores')) {
  const seen = new Set(); let n = 0;
  const add = (zip, more) => { if (!zip || (seen.has(zip) && !more)) return; seen.add(zip); jobs.push({ kind: 'score', q: { zip, specialty: labels[n++ % labels.length], ...more } }); };
  ['10016', '77030', '38017', '38103', '97301', '10001', '60614', '90210', '33604', '94110', '02139', '00501', '96898', '20500', '00901', '24751', '99950'].forEach(z => add(z));
  for (const f of [0, 0.03, 0.12, 0.3, 0.55, 0.85]) for (const st of ST) add(nth(st, f));
  for (const [i, st] of ST.entries()) if (i % 5 === 0) { const z = nth(st, 0.2); add(z, { weighted: '0' }); add(z, { add: '2' }); add(z, { npi: 'from-zip' }); }
}
if (kinds.includes('searches')) {
  let n = 0;
  const add = (zip, s) => jobs.push({ kind: 'search', zip, s: { miles: [10, 5, 25][n % 3], sort: n % 4 === 3 ? 'near' : 'best', payer: n % 5 === 2 ? 'Aetna' : '', invented: n++ % 2 === 0, ...s } });
  labels.forEach((label, i) => [0.02, 0.25, 0.6].forEach((f, j) => add(nth(ST[(i * 3 + j * 17) % ST.length], f), { label })));
  doors.forEach((door, i) => [0.02, 0.4].forEach((f, j) => add(nth(ST[(i * 5 + j * 11) % ST.length], f), { label: door, door })));
  PF.PROCEDURES.slice(0, 26).forEach((p, i) => add(nth(ST[(i * 7) % ST.length], 0.05), { label: p.label, procedure: p.label }));
  ['Smith', 'Garcia', 'John Miller', 'Patel', 'Sunrise Dental', 'Family Medicine', 'Nguyen', 'Walgreens', 'Mary Johnson', 'Community Health Center', 'Kim', 'Children Hospital'].forEach((text, i) => { add(nth(ST[i * 4], 0.1), { mode: 'name', text }); add('', { mode: 'name', text }); });
  ['97301|Dental', '76117|Heart / cardiology', '38103|Primary care / family doctor', '38017|Kidney / nephrology', '10016|Primary care / family doctor', '60614|Dental'].forEach(x => { const [z, l] = x.split('|'); add(z, doors.includes(l) ? { label: l, door: l, miles: 10 } : { label: l, miles: 10 }); });
}
if (kinds.includes('map')) {
  ST.forEach((st, i) => jobs.push({ kind: 'map', q: nth(st, [0, 0.1, 0.4, 0.8][i % 4]) }));
  ['Collierville, TN', 'Boise, ID', 'Salem, OR', 'Fort Collins, CO', 'Burlington, VT', 'Memphis, TN', 'Santa Fe, NM', 'Cambridge, MA', '38017, 38103, 38654', '02139, 02138', 'Boise, ID, Salem, OR'].forEach(q => jobs.push({ kind: 'map', q }));
}
const mine = jobs.filter((_, i) => i % parts === part - 1);

// ---- the two versions ----------------------------------------------------------------
const load = root => {
  const r = createRequire(path.join(root, 'v2/netlify/functions/x.js')), a = f => readFileSync(path.join(root, 'v2/assets', f), 'utf8');
  const cut = (t, from, to) => { const i = t.indexOf(from), j = t.indexOf(to, i); if (i < 0 || j < 0) throw new Error('moved: ' + from); return t.slice(i, j); };
  const patient = a('patient.js'), core = a('dashboard-core.js'), A = f => r(path.join(root, 'v2/assets', f));
  const page = a('directory.js') + '\n' + a('care-search.js') + cut(patient, '// NPI -> registered listing', '/* ---------- provider card') + cut(patient, 'function plainType(', '// Street and city') +
    cut(patient, 'var NAME_LIMIT', '// Anonymous product counters') + cut(patient, 'function runNameSearch()', '// Aggregate demand (migration 008)') + cut(patient, 'function hasPlace', '// How the starting point') +
    `var RESULTS_PAGE = 25, state = { search: s }, findEls = null, first = null; function track() {} function foldSearch() {} function paintPlanNote() {} function logSearch() {} function takeRestored() { return false; }
     function paintFind() { if (first === null && !s.loading) first = Date.now(); } function api() { return claimedList(); }
     return { run: function () { runProviderSearch(); }, visible: visibleResults, kindOf: kindOf, plainType: plainType, isLowCost: isLowCost, codeInfo: codeInfo, firstAt: function () { return first; } };`;
  const care = new Function('window', 'document', 'fetch', 'TaxonomyMap', 'EnhancedListing', 'HospitalCampuses', 'ProcedureFinder', 'NameSearch', 's', 'claimedList', 'treatmentSite', 'supportRole', 'inNamedGroup', page);
  const SP = A('specialties.js'), PFin = A('procedure-finder.js'), lib = [A('taxonomy-map.js'), A('enhanced-listing.js'), A('hospital-campuses.js'), PFin, A('name-search.js')];
  return {
    score: r('./market-score.js').handler,
    care: (s, fetch, claimed) => { s.procedure = s.procedure ? PFin.PROCEDURES.find(p => p.label === s.procedure) : null; const d = SP.find(x => x[0] === s.label); s.terms = d ? d[1].split(',') : s.label ? [s.label] : [];
      return care({ HospitalCampuses: lib[2] }, {}, fetch, ...lib, s, claimed, SP.treatmentSite, SP.supportRole, SP.inNamedGroup); },
    map: { src: cut(core, 'function cityNameVariants', '// How one ZIP is drawn'), pop: a('population.js'), zipState: A('zip-state.js'), areaZips: A('area-zips.js') },
  };
};
const reorder = opt('index') === '071';
const V = [load(reorder ? here : before), load(here)];
const als = new AsyncLocalStorage();
globalThis.fetch = (u, o) => (als.getStore() || realFetch)(u, o);

async function score(v, job, fetch) {
  return als.run(fetch, async () => { const r = await v.score({ httpMethod: 'GET', headers: {}, queryStringParameters: job.q }); return r.statusCode + ' ' + r.body; });
}
async function care(v, job, fetch, claimed) {
  const s = { mode: 'care', label: '', text: '', zip: job.zip, first: '', filters: {}, suggested: {}, all: [], seq: 0, door: null, procedure: null, ...structuredClone(job.s) };
  delete s.invented;
  const t = Date.now();
  // The new version gets the claimed list late, as a first visit does.
  const app = v.care(s, fetch, () => new Promise(r => setTimeout(() => r({ providers: claimed }), 400)));
  app.run();
  while (s.loading || s.waiting) { await new Promise(r => setTimeout(r, 10)); if (Date.now() - t > 90000) return 'too slow'; }
  const say = p => ({ ...p, here: (p.here || []).map(x => x.npi), type: app.plainType(p), kind: app.kindOf(p), low: app.isLowCost(p), only: app.codeInfo(p).eligibility });
  return JSON.stringify({ error: s.error, partial: s.partial, truncated: s.truncated, dense: s.dense, center: s.center, all: s.all.length, cards: app.visible().map(say) });
}
async function map(v, job, fetch) {
  const els = {}, el = id => els[id] || (els[id] = { textContent: '', value: '', style: {}, addEventListener(e, f) { this.on = f; } });
  let drawn = null;
  const ctx = vm.createContext({ document: { getElementById: el }, fetch, SUPABASE_URL: URL_, SUPABASE_KEY: KEY, ZipState: v.map.zipState, AreaZips: v.map.areaZips, AbortSignal, setTimeout, console, window: {}, processData: d => { drawn = JSON.parse(JSON.stringify(d)); }, note: '' });
  vm.runInContext(v.map.pop + '\n' + v.map.src.replace(/function requestZipEnrichment\(zips\) \{/, '$& return;') + '\nsetLoadWarning = m => { note = m; };', ctx);
  el('dbSearchInput').value = job.q;
  await el('dbSearchBtn').on();
  return JSON.stringify({ drawn, said: el('dbStatus').textContent, note: ctx.note });
}

// Invented claimed practices made from the search's own listings: a few with plans and
// a new phone, some with a second office, so the late details have something to change.
async function inventClaims(job, get) {
  const s = await care(V[0], job, get, {});
  const rows = (JSON.parse(s).cards || []).filter(p => p.lat && p.src !== 'secondary').filter((_, i) => i % 7 === 0).slice(0, 6);
  return Object.fromEntries(rows.map((p, i) => [p.npi, { npi: p.npi, registered: true, name: 'Invented Practice ' + i, specialty: 'Family Medicine', taxonomy_code: p.code, phone: '9015550' + (100 + i), payers: i % 2 ? ['Aetna'] : [], accepting_new_patients: i % 3 === 0,
    telehealth: false, locations: [{ address_line: p.address, city: p.city, state: p.state, zip: p.zip, latitude: p.lat + 0.001, longitude: p.lng, verified: false }].concat(i % 3 ? [] : [{ address_line: '9 Invented Way', city: p.city, state: p.state, zip: p.zip, latitude: p.lat + 0.02, longitude: p.lng, verified: false }]) }]));
}

let same = 0, apart = [], differ = []; const tally = { score: [0, 0], search: [0, 0], map: [0, 0] }, states = new Set(), specs = new Set(); let shown = 0;
const name = j => j.kind + ' ' + (j.kind === 'score' ? JSON.stringify(j.q) : j.kind === 'map' ? j.q : `${j.zip || 'anywhere'} ${j.s.text || j.s.label} ${j.s.miles} mi ${j.s.sort}${j.s.payer ? ' plan' : ''}${j.s.invented ? ' with claimed' : ''}`);
async function pair(job) {
  tally[job.kind][1]++;
  if (job.q && job.q.npi === 'from-zip') { const r = await db(`provider_individuals?zip=eq.${job.q.zip}&select=npi&order=npi&limit=1`); if (r[0]) job.q.npi = r[0].npi; else delete job.q.npi; }
  let a, b;
  const get = shared();
  for (let turn = 0; turn < 4; turn++) {
    get.bad = false;
    if (job.kind === 'score') [a, b] = [await score(V[0], job, get), await score(V[1], job, get)];
    else if (job.kind === 'map') [a, b] = [await map(V[0], job, get), await map(V[1], job, get)];
    else { const claimed = job.s.invented && job.s.mode !== 'none' ? await inventClaims(job, get) : {}; [a, b] = [await care(V[0], job, get, claimed), await care(V[1], job, reorder ? asIndex(get) : get, claimed)]; }
    if (!get.bad) break;
  }
  if (a === b && !get.bad) { same++; tally[job.kind][0]++; if (job.kind === 'score') { specs.add(job.q.specialty); const d = JSON.parse(a.slice(4)); if (d.state) states.add(d.state); if (d.model && d.model.available !== false && d.model.specialties) shown++; } return; }
  if (get.bad) { apart.push(name(job) + (a === b ? ' (both answered alike, with a part that timed out)' : '')); return; }
  let i = 0; while (a[i] === b[i]) i++;
  differ.push({ job: name(job), before: a.slice(Math.max(0, i - 160), i + 160), after: b.slice(Math.max(0, i - 160), i + 160) });
}
let next = 0; const t0 = Date.now();
await Promise.all(Array.from({ length: 4 }, async () => { while (next < mine.length) { const j = mine[next++]; try { await pair(j); } catch (e) { apart.push(name(j) + ': ' + e.message); } } }));
const report = { before: reorder ? 'this checkout, as migration 071 orders it' : ref, part: `${part}/${parts}`, seconds: Math.round((Date.now() - t0) / 1000), compared: mine.length, same, by_kind: tally, scored: shown, states: states.size, specialties: specs.size, not_compared: apart, different: differ };
if (opt('out')) { mkdirSync(opt('out'), { recursive: true }); writeFileSync(path.join(opt('out'), `${kinds.join('-')}-${part}of${parts}.json`), JSON.stringify(report, null, 1)); }
console.log(JSON.stringify(report, null, 1));
process.exit(differ.length ? 1 : 0);
