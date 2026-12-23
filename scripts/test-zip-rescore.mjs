// "rescore_before" on the ZIP scores job (2026-12-23): after a scoring change
// every ZIP last scored before a date is due again, and a run that reaches its
// time budget hands the same date to the next. The real shell script, scorer
// loop and workflow step run here against a pretend database and a pretend gh.
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.error('FAIL', m, x === undefined ? '' : JSON.stringify(x).slice(0, 600)); } };
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), today = day(0);
const dir = mkdtempSync(join(tmpdir(), 'rescore-')), bin = join(dir, 'bin'), dbf = join(dir, 'db.json'), ghf = join(dir, 'gh.txt'), sqlf = join(dir, 'sql.txt');
mkdirSync(bin);
const script = (name, body) => writeFileSync(join(bin, name), body, { mode: 0o755 });
// The database: {zip: last run_date or null}. It answers the export with the
// cutoff the query really asks for, and a load stamps the ZIPs with their run_date.
script('psql', `#!${process.execPath}
const fs = require('fs'), db = JSON.parse(fs.readFileSync(${JSON.stringify(dbf)}));
if (process.argv.includes('-c')) { console.log('t'); process.exit(); }
if (process.argv.includes('-f')) process.exit();
const sql = fs.readFileSync(0, 'utf8'); fs.appendFileSync(${JSON.stringify(sqlf)}, sql);
let m = /< (?:date '([\\d-]+)'|current_date - (\\d+))\\) order by/.exec(sql);
if (m) {
  const cut = m[1] || new Date(Date.now() - m[2] * 864e5).toISOString().slice(0, 10), out = /to '([^']+)'/.exec(sql)[1];
  const due = Object.keys(db).filter(z => db[z] === null || db[z] < cut).sort((a, b) => (db[a] || '').localeCompare(db[b] || '') || a.localeCompare(b));
  fs.writeFileSync(out, 'zip,state,lat,lng,adults\\n' + due.map(z => z + ',TN,35,-89,5000\\n').join(''));
} else {
  const [chunk, drop] = [...sql.matchAll(/from '([^']+)'/g)].map(x => fs.readFileSync(x[1], 'utf8').trim().split('\\n'));
  chunk.slice(1).forEach(l => { const v = l.split(','); db[v[0]] = v[v.length - 1]; });
  drop.filter(Boolean).forEach(z => { db[z] = null; });
  fs.writeFileSync(${JSON.stringify(dbf)}, JSON.stringify(db));
}
`);
script('gh', `#!/bin/sh\nprintf '%s\\n' "$@" > ${ghf}\n`);
// The scorer: 90999 has no data, 90998 always fails, "down" fails everything.
writeFileSync(join(dir, 'h.cjs'), `exports.handler = async e => { const z = e.queryStringParameters.zip; await new Promise(r => setTimeout(r, 25));
  if (process.env.DOWN) { await new Promise(r => setTimeout(r, 200)); return { statusCode: 200, body: JSON.stringify({ available: false, reason: 'No population data' }) }; }
  if (z === '90999') return { statusCode: 200, body: JSON.stringify({ available: false, reason: 'No population data' }) };
  if (z === '90998') return { statusCode: 500, body: '' };
  return { statusCode: 200, body: JSON.stringify({ zip: z, state: 'TN', model: { specialties: [{ specialty: 'Dental', score: 50 }] } }) }; };`);
const rel = join(dir, 'h.cjs');
script('node', `#!/bin/sh\nexec ${process.execPath} "$@" --handler ${JSON.stringify(rel).slice(1, -1)}\n`);

const yml = readFileSync('.github/workflows/zip-scores.yml', 'utf8');
const step = yml.slice(yml.indexOf('- name: Continue a stopped run')), handOff = step.slice(step.indexOf('run: |') + 6).split('\n').map(l => l.trim()).filter(Boolean).join('\n');
const env = { ...process.env, PATH: bin + ':' + process.env.PATH, SUPABASE_DB_URL: 'postgres://none', WORK: join(dir, 'w'), CONCURRENCY: '4' };
const setDb = d => writeFileSync(dbf, JSON.stringify(d)), db = () => JSON.parse(readFileSync(dbf, 'utf8'));
function run(o = {}) {
  const outf = join(dir, 'out.txt'), sumf = join(dir, 'sum.txt'); for (const f of [outf, sumf, ghf, sqlf]) rmSync(f, { force: true });
  const r = spawnSync('bash', ['scripts/zip-scores.sh'], { env: { ...env, GITHUB_OUTPUT: outf, GITHUB_STEP_SUMMARY: sumf, MODE: 'apply', ...o }, encoding: 'utf8' });
  const rd = f => (existsSync(f) ? readFileSync(f, 'utf8') : '');
  return { code: r.status, out: r.stdout, err: r.stderr, sum: rd(sumf), sql: rd(sqlf), more: /continue=true/.test(rd(outf)) };
}
// What the workflow step sends gh, and the inputs the next run gets from it.
function next(o) {
  const r = spawnSync('bash', ['-e', '-c', handOff], { env: { ...env, RESCORE_BEFORE: '', ...o, GITHUB_STEP_SUMMARY: join(dir, 'sum.txt') }, encoding: 'utf8' });
  const args = readFileSync(ghf, 'utf8').trim().split('\n'), inputs = Object.fromEntries(args.filter(a => /^\w+=/.test(a)).map(a => a.split('=')));
  return { code: r.status, args, env: { MODE: inputs.mode, RESCORE_BEFORE: inputs.rescore_before || '' } };
}
const many = (n, d) => Object.fromEntries(Array.from({ length: n }, (_, i) => [String(90001 + i), d]));

// ---- who is due ------------------------------------------------------------------
setDb({ ...many(6, day(-9)), 91001: day(-40), 91002: today, 91003: null });
let r = run();
ok(r.code === 0 && /== 2 ZIPs due/.test(r.out) && /< current_date - 20\)/.test(r.sql) && !/date '/.test(r.sql.split('order by')[0]), 'without a date, the 20-day rule as before', r.out);
ok(!r.more && db()['91001'] === today && db()['90001'] === day(-9), 'and only those are scored', db());
setDb({ ...many(6, day(-9)), 91001: day(-40), 91002: today, 91003: null, 91004: day(-3) });
r = run({ RESCORE_BEFORE: day(-3) });
ok(r.code === 0 && /== 8 ZIPs due/.test(r.out) && db()['91004'] === day(-3) && db()['90001'] === today, 'with a date, every ZIP last scored before it, however recent; the day itself is not before it', r.out);
ok(/ZIPs due: 8 \(last scored before /.test(r.sum) && /about 1 minute, in 1 run /.test(r.sum), 'the count and the estimate are printed', r.sum);
r = run({ RESCORE_BEFORE: day(-3) }); ok(/== 0 ZIPs due/.test(r.out) && r.code === 0 && !r.more, 'asked again, nothing is due', r.out);
setDb(many(3, day(-1))); r = run({ RESCORE_BEFORE: today });
ok(/== 3 ZIPs due/.test(r.out), 'today is allowed'); r = run({ RESCORE_BEFORE: today }); ok(/== 0 ZIPs due/.test(r.out), 'and what it scored today is not due again', r.out);
setDb(many(5, day(-1))); r = run({ RESCORE_BEFORE: today, MODE: 'dry_run', SAMPLE: '2' });
ok(/== 5 ZIPs due/.test(r.out) && /ZIPs scored: 2 /.test(r.out) && Object.values(db()).every(d => d === day(-1)) && !r.more, 'a dry run counts them and writes nothing', r.out);

// ---- dates it will not take --------------------------------------------------------
for (const bad of ['2026-02-30', '12/23/2026', 'yesterday', '2026-1-5', day(1), "2026-12-01' or true --", ' ']) {
  r = run({ RESCORE_BEFORE: bad }); ok(r.code === 1 && /::error::rescore_before/.test(r.out) && r.sql === '' && !r.more, 'refused before the database is touched: ' + bad, [r.code, r.out]);
}

// ---- the hand-off ------------------------------------------------------------------
const since = day(-2), total = 60;
setDb({ ...many(total, day(-9)), 90998: day(-9), 90999: day(-9), 92000: today });
let o = { RESCORE_BEFORE: since }, runs = 0, left = [], sent = [];
do {
  r = run({ ...o, BUDGET_MIN: '0.002' }); runs++; left.push(Object.values(db()).filter(d => d !== today).length);
  if (r.more) { const n = next(o); sent.push(n.env); o = n.env; }
} while (r.more && runs < 25);
ok(runs > 2 && runs < 25 && !r.more, 'a list longer than one run is finished by several, then it stops', { runs, left });
ok(sent.length === runs - 1 && sent.every(e => e.MODE === 'apply' && e.RESCORE_BEFORE === since), 'each run starts the next with the same date', sent);
ok(left.every((n, i) => !i || n < left[i - 1] || n === 2), 'each run goes on where the last one stopped', left);
ok(Object.entries(db()).every(([z, d]) => d === today || z === '90998' || z === '90999'), 'every ZIP is scored again; one that fails keeps its old rows', db());
let n = next({}); ok(n.args.join(' ') === 'workflow run zip-scores.yml --ref main -f mode=apply', 'without a date the next run is started as before', n.args);
setDb(many(20, day(-9))); r = run({ RESCORE_BEFORE: since, BUDGET_MIN: '0.001', DOWN: '1' });
ok(r.code === 1 && !r.more && /no further run is started/.test(r.err), 'a run that scores nothing never starts another', [r.code, r.err]);

// ---- the workflow --------------------------------------------------------------------
ok(/rescore_before:\n\s+description: Optional/.test(yml) && (yml.match(/RESCORE_BEFORE: \$\{\{ inputs\.rescore_before \}\}/g) || []).length === 2, 'the input reaches both steps through the environment');
ok(!/run:[^\n]*inputs\.rescore_before|\n {10}[^\n:]*\$\{\{ inputs\.rescore_before/.test(yml), 'and is never pasted into a command');
rmSync(dir, { recursive: true, force: true });
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
