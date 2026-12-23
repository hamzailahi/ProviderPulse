#!/usr/bin/env node
// node scripts/dac-score-changes.mjs --deltas F --zips F --report F [--limit 2000]
//      [--concurrency 6] [--budget-min 60]
// Appends to the clinician status dry-run report how many market scores the load
// would change and by how much (lib/dac-scores.mjs). Reads through the public
// key only and refuses anything but a read. Exits 1, and says so in the report,
// when under 90% of the ZIPs tried could be checked.
//   deltas: zip,code,change in weight    zips: one a line, already shuffled
import { createRequire } from 'node:module';
import { readFileSync, appendFileSync } from 'node:fs';
import { install, countsPatch, ratesPatch, scoreZip, newTally, tally, report } from './lib/dac-scores.mjs';
const require = createRequire(import.meta.url);
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://khkmdultmrggpfvkbfzj.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_20jR_VjWJuUyj2_oiaHeZg_8VWHlJbQ';
globalThis.fetch = install(globalThis.fetch);
const { handler } = require('../v2/netlify/functions/market-score.js');
const TaxonomyMap = require('../v2/assets/taxonomy-map.js');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const deltas = new Map(readFileSync(arg('deltas'), 'utf8').split('\n').filter(Boolean).map(l => { const [z, c, d] = l.split(','); return [z + ',' + c, Number(d)]; }));
const zips = readFileSync(arg('zips'), 'utf8').split('\n').filter(z => /^\d{5}$/.test(z));
const todo = zips.slice(0, Math.max(1, Number(arg('limit', 2000)) || 2000));
const patches = [countsPatch(deltas), ratesPatch(deltas, l => TaxonomyMap.codesFor(l))];
const counts = newTally(), rates = newTally(), t0 = Date.now(), stopAt = t0 + Number(arg('budget-min', 60)) * 60000;
let next = 0, checked = 0, failed = 0;

// A call that never answers must not hold a worker (zip-scores.mjs, 2026-12-15).
const deadline = p => new Promise(done => { const t = setTimeout(() => done(null), 120000); p.then(v => { clearTimeout(t); done(v); }, () => { clearTimeout(t); done(null); }); });
await Promise.all(Array.from({ length: Math.min(10, Number(arg('concurrency', 6))) }, async () => {
  while (next < todo.length && Date.now() < stopAt) {
    const zip = todo[next++], got = await deadline(scoreZip(handler, zip, patches));
    if (!got) { failed++; continue; }
    checked++; tally(counts, zip, got[0], got[1]); tally(rates, zip, got[0], got[2]);
    if (checked % 200 === 0) console.log(`${checked} ZIPs checked, ${failed} failed`);
  }
}));
const bad = !checked || failed / (checked + failed) > 0.1;
const text = bad
  ? `## Market scores: could not be worked out\n\nOnly ${checked} of ${checked + failed} ZIPs could be scored, so there is no safe answer. Run the dry run again before any apply.\n`
  : report({ counts, rates, checked, failed, zips: zips.length, minutes: Math.max(1, Math.round((Date.now() - t0) / 60000)) });
appendFileSync(arg('report'), '\n' + text);
console.log(text);
process.exit(bad ? 1 : 0);
