#!/usr/bin/env node
// Population dry run (2026-12-23; docs/dashboard-rework.md section 5, steps 1
// and 2). Compares today's population count, the people the insurance question
// covers, with all residents for every ZIP: the whole-area score, every
// specialty score, each state's average, and the ZIP a search picks.
//
// READ ONLY. It uses the site's public key, which cannot write, and its reader
// can only GET. It reads each table once, holds it in memory, and runs the
// site's own scoring code twice for every ZIP. Nothing on the site changes.
//
//   node scripts/population-dry-run.mjs --out DIR [--limit N]
// CENSUS_API_KEY (optional) reads each state's published total. Without it that
// stop condition is reported as not checked, never as passed.
// Run it with population-dry-run.yml. It exits 0 when every condition passed,
// 1 when one failed and 2 when something could not be checked.
import { writeFileSync, mkdirSync, appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { reader, loadTables, memory, scorers, assignStates, stateTotals, averages, withAverages, withoutVersion, searchPicks, compareZip } from './lib/population-dry-run.mjs';

export const LIVE = { url: 'https://khkmdultmrggpfvkbfzj.supabase.co', key: 'sb_publishable_20jR_VjWJuUyj2_oiaHeZg_8VWHlJbQ' };
const STEPS = [1, 3, 5, 10], n0 = v => (v == null ? 'none' : Number(v).toLocaleString('en-US'));
const CHECK_ZIPS = ['38017', '10016', '59601', '99503', '00907', '80310', '07869', '33604', '77002', '60614', '04401', '96813'];
const same = (a, b) => JSON.stringify([a.score, a.label, ((a.model || {}).specialties || []).map(x => [x.specialty, x.score])]) === JSON.stringify([b.score, b.label, ((b.model || {}).specialties || []).map(x => [x.specialty, x.score])]);

// Each state's published total, same release as the ZIP table.
export async function censusTotals(year, key, fetchFn = fetch) {
  if (!key) return { failed: 'no Census key was given' };
  if (!year) return { failed: 'the Census table names no single year' };
  try {
    const r = await fetchFn(`https://api.census.gov/data/${year}/acs/acs5?get=NAME,B01003_001E&for=state:*&key=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(30000) });
    const rows = r.ok ? JSON.parse(await r.text()) : null;
    if (!Array.isArray(rows) || rows.length < 50) return { failed: 'the Census did not return its state totals' };
    return { year, by: new Map(rows.slice(1).map(x => [String(x[2]).padStart(2, '0'), Number(x[1])]).filter(x => x[1] > 0)) };
  } catch (e) { return { failed: 'the Census did not answer' }; }
}

export async function run({ url = LIVE.url, key = LIVE.key, fetchFn = fetch, censusKey = '', census, limit = 0, checkZips = CHECK_ZIPS, wait, say = console.log, now = () => Date.now() } = {}) {
  const t0 = now(), mins = () => ((now() - t0) / 60000).toFixed(1);
  process.env.SUPABASE_URL = url; process.env.SUPABASE_ANON_KEY = key;
  const code = scorers();                       // first: stop before reading anything if the code moved
  const rd = reader({ url, key, fetchFn, ...(wait === undefined ? {} : { wait }) });
  const t = await loadTables(rd, m => say(`${mins()} min  ${m}`));
  const readMin = mins();
  for (const name of ['demographics', 'census', 'zipCounties', 'shortages', 'medicare', 'benchmarks', 'centres', 'popCentres', 'places', 'access', 'listingCounts', 'organizations', 'clinicians']) {
    if (!(Array.isArray(t[name]) ? t[name].length : t[name].rows)) throw new Error(`The ${name} table came back empty, so nothing can be compared`);
  }
  const places = assignStates(t), totals = stateTotals(places), avg = averages(t, totals.people);
  const oldDb = memory(withoutVersion(t)), newDb = memory(withAverages(t, avg)), siteDb = memory(t);
  const years = [...new Set(t.census.map(r => r.acs_year).filter(Boolean))];
  const pub = census || await censusTotals(years.length === 1 ? years[0] : null, censusKey, fetchFn);

  // The tables in memory must score a ZIP as the live site does.
  const live = [];
  for (const z of checkZips) {
    let a = null; try { a = await code.now(z, fetchFn); } catch (e) { /* counted below */ }
    const b = await code.now(z, siteDb), off = !a || /unavailable right now/.test(a.reason || '') || (a.model && a.model.available === false && /did not answer/.test(a.model.reason || ''));
    live.push({ zip: z, result: off ? 'no answer' : same(a, b) ? 'same' : 'different' });
  }
  const rows = [], broken = [];
  const list = [...places.values()].filter(p => p.old || p.now).sort((a, b) => (a.zip < b.zip ? -1 : 1)).slice(0, limit || undefined);
  let last = now();
  for (const p of list) {
    const a = await code.now(p.zip, oldDb), b = await code.next(p.zip, newDb);
    const bad = [a, b].find(d => d.failed || /unavailable right now/.test(d.reason || '') || (d.available && !d.model) || (d.model && d.model.available === false && /did not answer|unavailable right now/.test(d.model.reason || '')));
    if (bad) broken.push(p.zip); else rows.push(compareZip(p, a, b));
    await new Promise(r => setImmediate(r));
    if (now() - last > 60000) { last = now(); say(`${mins()} min  scored ${n0(rows.length)} of ${n0(list.length)} ZIPs`); }
  }
  return { t, places, totals, avg, pub, live, rows, broken, total: list.length, limit, picks: searchPicks(t.dir, places), reads: rd.stats, readMin, mins: mins(), date: new Date(now()).toISOString().slice(0, 10) };
}

const FIPS = 'AL01 AK02 AZ04 AR05 CA06 CO08 CT09 DE10 DC11 FL12 GA13 HI15 ID16 IL17 IN18 IA19 KS20 KY21 LA22 ME23 MD24 MA25 MI26 MN27 MS28 MO29 MT30 NE31 NV32 NH33 NJ34 NM35 NY36 NC37 ND38 OH39 OK40 OR41 PA42 RI44 SC45 SD46 TN47 TX48 UT49 VT50 VA51 WA53 WV54 WI55 WY56 PR72'
  .split(' ').map(x => [x.slice(0, 2), x.slice(2)]);
const table = (head, rows) => rows.length ? ['| ' + head.join(' | ') + ' |', '|' + head.map(() => '---').join('|') + '|', ...rows.map(r => '| ' + r.join(' | ') + ' |')].join('\n') : 'None.';
const steps = moves => STEPS.map(s => n0(moves.filter(m => Math.abs(m) >= s).length));
const sign = v => (v > 0 ? '+' : '') + v;

export function report(R) {
  const { rows, avg, pub, places, totals } = R;
  const both = rows.filter(r => r.move != null), spec = rows.flatMap(r => r.spec.map(x => ({ ...x, zip: r.zip, state: r.state })));
  const paired = spec.filter(x => x.old != null && x.now != null), lost = rows.filter(r => r.old != null && r.now == null), gained = rows.filter(r => r.old == null && r.now != null);
  const odd = spec.filter(x => !x.why), whole = !R.broken.length && !R.limit;

  // Stop conditions: PASS, FAIL, or NOT CHECKED. A gap is never a pass.
  const stop = [], states = [];
  const liveBad = R.live.filter(x => x.result === 'different'), liveSame = R.live.filter(x => x.result === 'same').length;
  stop.push(['A specialty score moves for a reason this report cannot explain',
    odd.length ? 'FAIL' : !whole ? 'NOT CHECKED' : 'PASS',
    odd.length ? `${n0(odd.length)} specialty scores in ${n0(new Set(odd.map(x => x.zip)).size)} ZIPs moved with no known reason`
      : !whole ? `no unexplained move so far, but ${R.limit ? 'only a sample ran' : n0(R.broken.length) + ' ZIPs could not be scored'}`
        : `${n0(rows.reduce((s, r) => s + r.scored, 0))} specialty scores compared; ${spec.length ? n0(spec.length) + ' changed, all explained below' : 'none changed'}`]);
  let far = [], missing = [];
  for (const [st, f] of FIPS) {
    const a = avg.get(st) || { people: 0 }, c = pub.by ? pub.by.get(f) : null, off = c ? (a.people - c) / c * 100 : null;
    if (off == null) missing.push(st); else if (Math.abs(off) > 3) far.push(st);
    states.push([st, a.old == null ? 'none' : a.old.toFixed(2), a.now == null ? 'none' : a.now.toFixed(2), a.old && a.now ? sign(Math.round((a.now / a.old - 1) * 1000) / 10) + '%' : '', n0(a.oldPeople), n0(a.people), n0(c), off == null ? 'not checked' : sign(Math.round(off * 100) / 100) + '%', off == null ? 'NOT CHECKED' : Math.abs(off) > 3 ? 'FAIL' : 'PASS']);
  }
  stop.push(['A state\'s new population is more than 3% from the Census state total', far.length ? 'FAIL' : missing.length ? 'NOT CHECKED' : 'PASS',
    far.length ? `more than 3% off: ${far.join(', ')}` + (missing.length ? `; no published total for ${missing.length}` : '') : missing.length ? (pub.failed || 'no published total for ' + missing.join(', ')) : `all ${FIPS.length} within 3%`]);
  const seen = new Map(); totals.counted.forEach(([z, s]) => { if (!seen.has(z)) seen.set(z, new Set()); seen.get(z).add(s); });
  const twice = [...seen].filter(([, s]) => s.size > 1), repeats = totals.counted.length - seen.size;
  stop.push(['A ZIP counts in two states', twice.length || repeats ? 'FAIL' : 'PASS',
    twice.length || repeats ? `${twice.length} ZIPs in two states, ${repeats} counted again: ${twice.slice(0, 20).map(x => x[0]).join(', ')}` : `${n0(totals.counted.length)} ZIPs, each counted once`]);
  const verdict = stop.some(s => s[1] === 'FAIL') ? 'STOP' : stop.some(s => s[1] !== 'PASS') || liveBad.length || !liveSame ? 'INCOMPLETE' : 'CLEAR';

  const was2 = [...places.values()].filter(p => p.listed.length > 1), noState = [...places.values()].filter(p => p.now > 0 && !p.state);
  const cross = [...places.values()].filter(p => p.now > 0 && p.state && p.county && p.county !== p.state), sum = l => l.reduce((s, p) => s + (p.now || 0), 0);
  const top = both.filter(r => r.move).sort((a, b) => Math.abs(b.move) - Math.abs(a.move) || (b.newPop || 0) - (a.newPop || 0)).slice(0, 20);
  const labels = new Map(); both.filter(r => r.oldLabel !== r.newLabel).forEach(r => { const k = r.oldLabel + ' to ' + r.newLabel; labels.set(k, (labels.get(k) || 0) + 1); });
  const picks = R.picks.filter(p => p.changed), cities = picks.filter(p => p.kind === 'city').sort((a, b) => b.listings - a.listings);
  const why = new Map(); spec.forEach(x => { const k = x.why || 'NOT EXPLAINED'; why.set(k, (why.get(k) || 0) + 1); });

  const md = [`# Population dry run, ${R.date}`, '',
    { CLEAR: '**All three stop conditions passed.** Nothing was written.', STOP: '**Stop. At least one stop condition failed.** Nothing was written.', INCOMPLETE: '**Not finished: at least one check could not be completed, so this is not a pass.** Nothing was written.' }[verdict], '',
    '## Stop conditions', '', table(['Stop if', 'Result', 'Detail'], stop.map(s => [s[0], '**' + s[1] + '**', s[2]])), '',
    `Check against the live site: ${liveSame} of ${R.live.length} ZIPs scored exactly the same from the tables this job read as from the live database` + (liveBad.length ? `; different: ${liveBad.map(x => x.zip).join(', ')}` : '') + (R.live.some(x => x.result === 'no answer') ? `; no answer: ${R.live.filter(x => x.result === 'no answer').map(x => x.zip).join(', ')}` : '') + '.', '',
    '## Scores that move', '',
    table(['', 'Compared', '1 point or more', '3 or more', '5 or more', '10 or more'], [
      ['Whole-area score, ZIPs', n0(both.length), ...steps(both.map(r => r.move))],
      ['Specialty scores', n0(rows.reduce((s, r) => s + r.scored, 0)), ...steps(paired.map(x => x.now - x.old))],
      ['ZIPs with any specialty that moved', n0(rows.filter(r => r.scored).length), ...STEPS.map(s => n0(new Set(paired.filter(x => Math.abs(x.now - x.old) >= s).map(x => x.zip)).size))]]), '',
    '### 20 largest whole-area moves', '', table(['ZIP', 'State', 'People, old', 'People, new', 'Listings per 1,000, old', 'New', 'Score, old', 'New', 'Move'],
      top.map(r => [r.zip, r.state, n0(r.oldPop), n0(r.newPop), r.oldPer1k == null ? 'none' : r.oldPer1k.toFixed(1), r.newPer1k == null ? 'none' : r.newPer1k.toFixed(1), r.old, r.now, sign(r.move)])), '',
    '### Why specialty scores or labels changed', '', table(['Reason', 'Specialty scores'], [...why].map(([k, n]) => [k, n0(n)])), '',
    '### 20 largest specialty moves', '', table(['ZIP', 'Specialty', 'Old', 'New', 'Reason'], paired.filter(x => x.now !== x.old).sort((a, b) => Math.abs(b.now - b.old) - Math.abs(a.now - a.old)).slice(0, 20).map(x => [x.zip, x.specialty, x.old, x.now, x.why || 'NOT EXPLAINED'])), '',
    '## Result labels that change', '', table(['Whole-area label', 'ZIPs'], [...labels].sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, n0(n)])), '',
    `Specialty labels that change: ${n0(spec.filter(x => x.oldLabel && x.newLabel && x.oldLabel !== x.newLabel).length)}.`, '',
    '## ZIPs that gain or lose a score', '', `Gain: ${n0(gained.length)}. Lose: ${n0(lost.length)}.`, '',
    lost.length + gained.length ? table(['ZIP', 'State', 'Change', 'People, old', 'People, new', 'Reason'], lost.map(r => [r, 'loses']).concat(gained.map(r => [r, 'gains'])).sort((a, b) => (b[0].oldPop || 0) - (a[0].oldPop || 0)).slice(0, 30).map(([r, c]) => [r.zip, r.state, c, n0(r.oldPop), n0(r.newPop), r.reason || ''])) + (lost.length + gained.length > 30 ? '\n\nThe 30 largest are shown; zips.csv has them all.' : '') : 'None.', '',
    '## Searches that would pick another ZIP', '', `${n0(cities.length)} of ${n0(R.picks.filter(p => p.kind === 'city').length)} city searches, and ${n0(picks.length - cities.length)} of ${n0(R.picks.filter(p => p.kind === 'state').length)} state searches.`, '',
    table(['Search', 'Listings', 'ZIP scored today', 'ZIP scored after'], cities.slice(0, 30).concat(picks.filter(p => p.kind === 'state')).map(p => [p.search, n0(p.listings), p.old || 'none', p.now || 'none'])) + (cities.length > 30 ? '\n\nThe 30 cities with the most listings are shown; searches.csv has them all.' : ''), '',
    '## State averages', '', table(['State', 'Listings per 1,000, old', 'New', 'Change', 'People, old', 'People, new', 'Census total' + (pub.year ? ', ' + pub.year : ''), 'Off by', 'Within 3%'], states), '',
    '## Counting each ZIP once', '',
    `- Listed under two or more states today: ${n0(was2.length)} ZIPs, ${n0(sum(was2))} people. Each now counts once, in the state its score already uses.`,
    `- Residents but no state anywhere: ${n0(noState.length)} ZIPs, ${n0(sum(noState))} people, left out of every average${noState.length ? ': ' + noState.slice(0, 15).map(p => p.zip).join(', ') : ''}.`,
    `- Counted in a state other than their main county's: ${n0(cross.length)} ZIPs, ${n0(sum(cross))} people` + (cross.length ? ` (largest: ${cross.sort((a, b) => b.now - a.now).slice(0, 10).map(p => `${p.zip} ${p.state}, county in ${p.county}`).join('; ')})` : '') + '.', '',
    '## What this leaves out', '',
    '- State averages use the listing counts already stored, so only the population differs. The switch would recount listings too.',
    '- City searches here leave out secondary office addresses and the 25,000-listing cap on one search. For a ZIP listed in two states the older count used is the larger one.',
    '- Insurance and age rankings still compare a ZIP with the same ZIPs as today, two-state ones included.',
    R.broken.length ? `- **Could not be scored: ${n0(R.broken.length)} ZIPs** (${R.broken.slice(0, 20).join(', ')}). They are in none of the counts above.` : '- Every ZIP with a population was scored.',
    R.limit ? `- **A sample of ${n0(R.limit)} ZIPs, not a full run.**` : '',
    `- ${n0(R.reads.requests)} read requests (${n0(R.reads.retries)} repeated), ${n0(R.reads.rows)} rows; reading took ${R.readMin} minutes, the whole run ${R.mins}.`, ''].join('\n');
  return { md, verdict, stop };
}

const cell = v => (v == null ? '' : /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
const csv = (cols, rows) => [cols.join(','), ...rows.map(r => cols.map(c => cell(r[c])).join(','))].join('\n') + '\n';
export function files(R) {
  return { 'zips.csv': csv(['zip', 'state', 'oldPop', 'newPop', 'listings', 'oldPer1k', 'newPer1k', 'old', 'now', 'move', 'oldLabel', 'newLabel', 'basis', 'reason'], R.rows),
    'specialties.csv': csv(['zip', 'state', 'specialty', 'old', 'now', 'oldLabel', 'newLabel', 'why'], R.rows.flatMap(r => r.spec.map(x => ({ zip: r.zip, state: r.state, ...x, why: x.why || 'NOT EXPLAINED' })))),
    'searches.csv': csv(['search', 'kind', 'listings', 'old', 'now'], R.picks.filter(p => p.changed)) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
  const out = arg('out', 'population-dry-run'); mkdirSync(out, { recursive: true });
  const show = md => { writeFileSync(out + '/report.md', md); console.log('\n' + md); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n'); };
  try {
    const R = await run({ censusKey: process.env.CENSUS_API_KEY || '', limit: Number(arg('limit', 0)) || 0 });
    const r = report(R);
    for (const [name, text] of Object.entries(files(R))) writeFileSync(out + '/' + name, text);
    show(r.md);
    process.exit(r.verdict === 'CLEAR' ? 0 : r.verdict === 'STOP' ? 1 : 2);
  } catch (e) {
    show(`# Population dry run\n\n**Not finished, so none of the three stop conditions was checked.** ${e.message}. Nothing was written, and no partial figures are shown.\n`);
    process.exit(2);
  }
}
