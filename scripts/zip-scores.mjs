#!/usr/bin/env node
// Scores ZIPs for zip_market_scores (migration 061, UX plan 1.3) by calling
// market-score.js in-process, through the publishable key, exactly as the
// dashboard does. One call returns every scored specialty for that ZIP.
//
//   node scripts/zip-scores.mjs --zips Z.csv --out DIR [--concurrency 6]
//        [--budget-min 320] [--limit N] [--load] [--rescore]
// Z.csv: zip,state,lat,lng,adults (oldest-scored first). Every --chunk ZIPs
// (default 400) the rows go to DIR/chunk-N.csv and the ZIPs the model cannot
// score to DIR/drop-N.txt; with --load each chunk is written to the database
// by scripts/zip-scores-load.sh straight away, so a run that stops at its
// budget keeps what it did. A failed ZIP is listed and keeps its old rows.
// --rescore (a rescore_before run): do not start another run after one that
// scored nothing, or it would go round for ever on the same ZIPs.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync, appendFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { rowsFrom, csvLine, COLUMNS } from './lib/zip-scores.mjs';
const require = createRequire(import.meta.url);
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://khkmdultmrggpfvkbfzj.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_20jR_VjWJuUyj2_oiaHeZg_8VWHlJbQ';
const arg0 = k => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : undefined; };
// --handler is for tests: a module exporting handler() in market-score's shape.
const { handler } = require(arg0('handler') ? new URL(arg0('handler'), 'file://' + process.cwd() + '/').pathname : '../v2/netlify/functions/market-score.js');
// Every call gets its own deadline (2026-12-15): the first full run had a
// few calls that never settled. Each took a worker out, and when the last one
// did, Node found nothing left to wait on and quit with code 13 (unsettled
// top-level await), skipping the summary and the unsaved chunk. This timer
// is a normal (ref'd) one, so it keeps the process alive and turns a hang
// into a failed ZIP that the next run retries.
const ZIP_TIMEOUT_MS = +(arg0('zip-timeout-ms') || 60000);
function withDeadline(p) {
  return new Promise(resolve => {
    const t = setTimeout(() => resolve({ statusCode: 599, body: '', timedOut: true }), ZIP_TIMEOUT_MS);
    Promise.resolve(p).then(v => { clearTimeout(t); resolve(v); }, () => { clearTimeout(t); resolve({ statusCode: 500, body: '' }); });
  });
}

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const out = arg('out', '/tmp/zip-scores'); mkdirSync(out, { recursive: true });
const conc = Math.max(1, Math.min(10, +arg('concurrency', 6)));
const chunkSize = +arg('chunk', 400);
const budgetMs = +arg('budget-min', 320) * 60000;
const limit = +arg('limit', 0);
const load = process.argv.includes('--load');
const runDate = new Date().toISOString().slice(0, 10);
const lines = readFileSync(arg('zips'), 'utf8').trim().split('\n');
const head = lines.shift().split(',');
let zips = lines.map(l => { const v = l.split(','); return Object.fromEntries(head.map((h, i) => [h, v[i]])); }).filter(z => /^\d{5}$/.test(z.zip));
if (limit) zips = zips.slice(0, limit);

const t0 = Date.now();
const stats = { ok: 0, unscorable: 0, failed: 0, rows: 0, slowest: 0 }, failedZips = [], times = [];
let chunk = [], drop = [], n = 0, idx = 0, stopped = false;
function flush() {
  if (!chunk.length && !drop.length) return;
  const f = `${out}/chunk-${n}.csv`, d = `${out}/drop-${n}.txt`;
  writeFileSync(f, COLUMNS.join(',') + '\n' + chunk.map(csvLine).join('\n') + (chunk.length ? '\n' : ''));
  writeFileSync(d, drop.join('\n') + (drop.length ? '\n' : ''));
  if (load) {
    const r = spawnSync('bash', ['scripts/zip-scores-load.sh', f, d], { stdio: 'inherit' });
    if (r.status !== 0) { console.error('load failed for ' + f); process.exit(1); }
  }
  n++; chunk = []; drop = [];
}
async function worker() {
  while (idx < zips.length) {
    if (Date.now() - t0 > budgetMs) { stopped = true; return; }
    const z = zips[idx++];
    const s = Date.now();
    let res;
    try { res = await withDeadline(handler({ httpMethod: 'GET', queryStringParameters: { zip: z.zip }, headers: {} })); }
    catch (e) { res = { statusCode: 500, body: '' }; }
    const ms = Date.now() - s; times.push(ms); stats.slowest = Math.max(stats.slowest, ms);
    const r = rowsFrom(z.zip, res, { state: z.state, lat: z.lat, lng: z.lng, adults: z.adults, runDate });
    stats[r.outcome]++;
    if (r.outcome === 'ok') { chunk.push(...r.rows); stats.rows += r.rows.length; }
    else if (r.outcome === 'unscorable') drop.push(z.zip);
    else { failedZips.push(z.zip + ' ' + (res.timedOut ? 'no answer in ' + ZIP_TIMEOUT_MS / 1000 + 's' : r.reason)); if (res.timedOut) stats.hung = (stats.hung || 0) + 1; }
    if (chunk.length >= chunkSize * 40 || drop.length >= chunkSize) flush();
  }
}
await Promise.all(Array.from({ length: conc }, worker));
flush();
times.sort((a, b) => a - b);
const done = stats.ok + stats.unscorable + stats.failed;
const summary = [
  `# ZIP market scores, ${runDate}`, '',
  `- ZIPs scored: ${stats.ok.toLocaleString()} (${stats.rows.toLocaleString()} rows), cannot be scored: ${stats.unscorable}, failed (old rows kept, retried next run): ${stats.failed}${stats.hung ? ` (${stats.hung} gave no answer within ${ZIP_TIMEOUT_MS / 1000}s)` : ''}`,
  `- ZIPs left for the next run: ${(zips.length - done).toLocaleString()}${stopped ? ' (stopped at the time budget)' : ''}`,
  `- time per ZIP: median ${((times[Math.floor(times.length / 2)] || 0) / 1000).toFixed(1)}s, slowest ${(stats.slowest / 1000).toFixed(1)}s; ${conc} at a time; ${((Date.now() - t0) / 60000).toFixed(0)} min in all`,
  load ? '- written to zip_market_scores as it went' : '- dry run: nothing written',
  failedZips.length ? `- first failures: ${failedZips.slice(0, 15).join('; ')}` : ''
].join('\n');
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n');
const stuck = process.argv.includes('--rescore') && load && stopped && !stats.ok;
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `continue=${stopped && load && !stuck ? 'true' : 'false'}\n`);
if (stuck) { console.error('Nothing was scored before the time budget, so no further run is started.'); process.exit(1); }
// Too many failures means the database or the function is unwell: fail the run.
if (done >= 50 && stats.failed / done > 0.1) { console.error('Over 10% of ZIPs failed.'); process.exit(1); }
