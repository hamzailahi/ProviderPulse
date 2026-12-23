#!/usr/bin/env node
// Writes v2/assets/zip-state.js's table: the state each ZIP is in, from the
// HUD ZIP-to-county file (zip_county_crosswalk, migration 020). 2026-12-23:
// demographics_raw files 122 populated ZIPs, 2.7 million people, under another
// state, and census_acs_zcta copied its states from there.
//
//   node scripts/build-zip-states.mjs            read the live table, rewrite the file
//   node scripts/build-zip-states.mjs --compare  read it and list what would change
//   node scripts/build-zip-states.mjs --check    no network: the file is whole and in step
//
// Reads through the public key, which cannot write. A page that fails four
// times stops the run and leaves the file as it was: a failed read is never an
// empty answer. Run it after each crosswalk import; that job runs --compare.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { reader } from './lib/population-dry-run.mjs';
const FILE = new URL('../v2/assets/zip-state.js', import.meta.url);
const load = () => { const r = createRequire(import.meta.url); delete r.cache[r.resolve(FILE.pathname)]; return r(FILE.pathname); };
const LIVE = { url: 'https://khkmdultmrggpfvkbfzj.supabase.co', key: 'sb_publishable_20jR_VjWJuUyj2_oiaHeZg_8VWHlJbQ' };
const MIN_ZIPS = 35000;            // a full table holds about 38,700
const A = '  // table:start\n', B = '  // table:end\n';

// { one: {VA: '201,220-246'}, mixed: {'203': {DC: '01-05'}} } from every row.
export function buildTable(rows, mainCounty) {
  const by = new Map();
  for (const r of rows) { const z = String(r.zip || '').trim().padStart(5, '0'); if (/^\d{5}$/.test(z)) (by.get(z) || by.set(z, []).get(z)).push(r); }
  const pre = new Map(), unread = [];
  for (const [z, list] of by) {
    const m = mainCounty(list);
    if (!m) { unread.push(z); continue; }
    const k = z.slice(0, 3); if (!pre.has(k)) pre.set(k, new Map());
    pre.get(k).set(z.slice(3), m.state);
  }
  const single = {}, mixed = {};
  for (const [k, m] of [...pre].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const states = [...new Set(m.values())];
    if (states.length === 1) (single[states[0]] = single[states[0]] || []).push(k);
    else { mixed[k] = {}; for (const st of states.sort()) mixed[k][st] = runs([...m].filter(x => x[1] === st).map(x => x[0]).sort()); }
  }
  const one = {}; Object.keys(single).sort().forEach(st => { one[st] = runs(single[st]); });
  return { one, mixed, zips: by.size, unread, first: by };
}
function runs(list) {
  const out = []; let from = null, last = null;
  const push = () => out.push(from === last ? from : from + '-' + last);
  for (const x of list) { if (last != null && +x === +last + 1) { last = x; continue; } if (last != null) push(); from = last = x; }
  if (last != null) push();
  return out.join(',');
}
const text = (t, date) => A + `  var AS_OF = '${date}', ZIPS = ${t.zips};\n  var ONE = {\n${Object.entries(t.one).map(([st, r]) => `    ${st}: '${r}'`).join(',\n')}\n  };\n  var MIXED = {\n` +
  Object.entries(t.mixed).map(([k, m]) => `    '${k}': { ${Object.entries(m).map(([st, r]) => `${st}: '${r}'`).join(', ')} }`).join(',\n') + '\n  };\n' + B;
const swap = (src, body) => { const a = src.indexOf(A), b = src.indexOf(B); if (a < 0 || b < a) throw new Error('zip-state.js has lost its table marks'); return src.slice(0, a) + body + src.slice(b + B.length); };

export async function main(argv = process.argv.slice(2), { fetchFn = fetch, say = console.log, wait, min = MIN_ZIPS } = {}) {
  const Z = load();
  if (argv.includes('--check')) {
    const n = Z.states().length, bad = Z.problems();
    if (bad.length || n !== 52) { say('zip-state.js: ' + (bad[0] || n + ' states, not 52')); return 1; }
    say(`zip-state.js: ${n} states, ${Z.ZIPS} ZIPs, HUD file ${Z.AS_OF}`); return 0;
  }
  const rd = reader({ url: LIVE.url, key: LIVE.key, fetchFn, parallel: 4, ...(wait === undefined ? {} : { wait }) });
  const rows = await rd.walk('zip_county_crosswalk', 'id,zip,fips,state,res_ratio,data_year,data_quarter', ['id']);
  const t = buildTable(rows, Z.mainCounty);
  if (t.zips < min) throw new Error(`only ${t.zips} ZIPs read, so the file was left as it was`);
  const now = Z.withTable(t.one, t.mixed), moved = [];
  for (const [z, list] of t.first) {
    const m = Z.mainCounty(list), want = m && m.state, got = now.stateOf(z);
    if (want && got !== want) throw new Error(`the packed table gives ${z} ${got}, the county file ${want}`);
    if (want && Z.stateOf(z) !== want) moved.push(`${z} ${Z.stateOf(z) || 'none'} to ${want}`);
  }
  const date = rows.reduce((m, r) => { const d = `${r.data_year} Q${r.data_quarter}`; return d > m ? d : m; }, '');
  say(`${t.zips.toLocaleString()} ZIPs in the HUD file (${date}); ${moved.length} differ from zip-state.js${moved.length ? ': ' + moved.slice(0, 20).join('; ') : ''}`);
  if (t.unread.length) say(`no readable county: ${t.unread.join(', ')}`);
  if (argv.includes('--compare')) { if (moved.length) say('::warning::Some ZIPs changed state. Run node scripts/build-zip-states.mjs and commit v2/assets/zip-state.js.'); return 0; }
  writeFileSync(FILE, swap(readFileSync(FILE, 'utf8'), text(t, date)));
  say('wrote v2/assets/zip-state.js'); return 0;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().then(c => { process.exitCode = c; }, e => { console.error('Not finished, file unchanged: ' + e.message); process.exitCode = 1; });
