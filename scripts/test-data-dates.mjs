// The "Data dates" panel (UX plan 0.7): the dates file, its writer, the commit
// script on a throwaway git remote, the jobs that call it and the pages.
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { KEYS, setSource, validate, cleanAsOf } from './data-dates.mjs';

const require = createRequire(import.meta.url);
const DD = require('../v2/assets/data-dates.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.error('FAIL', m); } };

// 1. The panel and the writer agree on the sources.
ok(JSON.stringify(DD.SOURCES.map(s => s[0])) === JSON.stringify(KEYS), 'panel SOURCES keys equal KEYS, same order');
const live = JSON.parse(readFileSync('v2/data-dates.json', 'utf8'));
ok(validate(live).length === 0, 'committed v2/data-dates.json is valid: ' + validate(live).join('; '));

// 2. setSource.
const t1 = setSource({ sources: {} }, 'nppes', 'week ending 2026-12-06', '2026-12-14');
ok(t1.sources.nppes.updated === '2026-12-14' && t1.sources.nppes.as_of === 'week ending 2026-12-06', 'new source recorded');
ok(setSource(t1, 'nppes', 'week ending 2026-12-06', '2026-12-21') === null, 'same release: unchanged, no commit');
const t2 = setSource(t1, 'nppes', 'week ending 2026-12-13', '2026-12-21');
ok(t2.sources.nppes.updated === '2026-12-21', 'new release moves the date');
const t3 = setSource(t2, 'leie', '', '2026-12-21');
ok(t3.sources.leie.updated === '2026-12-21' && !('as_of' in t3.sources.leie), 'no release: date only');
ok(setSource(t3, 'leie', '', '2026-12-21') === null, 'same day again: unchanged');
ok(Object.keys(t3.sources).join() === 'nppes,leie', 'sources kept in panel order');
let threw = false; try { setSource(t3, 'bogus', '', '2026-12-21'); } catch { threw = true; }
ok(threw, 'unknown key refused');
ok(cleanAsOf('<b>2024</b>\n claims') === 'b 2024 /b claims', 'as_of loses markup characters and newlines');
ok(cleanAsOf('x'.repeat(100)).length === 60, 'as_of capped at 60');
ok(validate({ sources: { nppes: { updated: '2026-12-14', count: 5 } } }).length === 1, 'extra field refused (dates only)');
ok(validate({ sources: { nppes: { updated: 'yesterday' } } }).length === 1, 'bad date refused');

// 3. The panel's rows: every source, missing ones as null.
const rows = DD.rows({ sources: { leie: { updated: '2026-12-08' } } });
ok(rows.length === KEYS.length && rows.find(r => r.key === 'leie').updated === '2026-12-08' && rows.find(r => r.key === 'nppes').updated === null, 'rows cover every source, unknown is null');
ok(DD.fmtDate('2026-12-10') === 'Dec 10, 2026', 'date wording');
const src = readFileSync('v2/assets/data-dates.js', 'utf8');
ok(/function mount\(\) \{\s*if \(!adminSession\(\)\) \{ hideAll\(\); return; \}/.test(src), 'the panel mounts only for an admin session; everyone else gets nothing');
ok(/return !!\(s && s\.admin && s\.access_token\)/.test(src), 'admin means the session the server marked admin (not viewer or staff)');
ok(/\[data-dates-open\],\[data-dates-link\],\.pp-dates-narrow\{display:none!important\}/.test(src), 'links built by page scripts are hidden too');
ok(!/innerHTML/.test(src), 'panel never uses innerHTML');

// 4. The commit script on a throwaway remote.
const dir = mkdtempSync(join(tmpdir(), 'dd-'));
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const origin = join(dir, 'origin.git'); git(dir, 'init', '-q', '--bare', '-b', 'main', origin);
const seed = join(dir, 'seed'); git(dir, 'clone', '-q', origin, seed);
mkdirSync(join(seed, 'v2')); mkdirSync(join(seed, 'scripts'));
writeFileSync(join(seed, 'v2/data-dates.json'), JSON.stringify({ sources: {} }) + '\n');
for (const f of ['data-dates.mjs', 'data-dates-commit.sh']) writeFileSync(join(seed, 'scripts', f), readFileSync(join('scripts', f)));
git(seed, '-c', 'user.name=t', '-c', 'user.email=t@t', 'add', '.'); git(seed, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'seed'); git(seed, 'push', '-q', 'origin', 'HEAD:main');
const job = join(dir, 'job'); git(dir, 'clone', '-q', origin, job);
// Another job pushes first: the script must start from the new main.
git(seed, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'someone else'); git(seed, 'push', '-q', 'origin', 'HEAD:main');
const run = (...a) => execFileSync('bash', [join(job, 'scripts/data-dates-commit.sh'), ...a], { cwd: job, encoding: 'utf8' });
ok(/recorded/.test(run('sahie', '2024 estimates')), 'records and pushes');
const check = join(dir, 'check'); git(dir, 'clone', '-q', origin, check);
const pushed = JSON.parse(readFileSync(join(check, 'v2/data-dates.json'), 'utf8'));
ok(pushed.sources.sahie && pushed.sources.sahie.as_of === '2024 estimates', 'the pushed file holds the date');
ok(git(check, 'log', '-1', '--format=%s') === 'Data dates: sahie (2024 estimates)' && !/skip netlify/.test(git(check, 'log', '-1', '--format=%s')), 'commit redeploys (no [skip netlify])');
ok(/someone else/.test(git(check, 'log', '--format=%s')), 'the other job\'s commit kept');
ok(/unchanged/.test(run('sahie', '2024 estimates')), 'same release again: nothing pushed');
ok(git(check, 'rev-parse', 'HEAD') === (git(check, 'fetch', '-q'), git(check, 'rev-parse', 'origin/main')), 'no new commit for an unchanged release');

// 5. Jobs call it with real keys; pages load the panel.
const wf = '.github/workflows';
const calls = readdirSync(wf).flatMap(f => [...readFileSync(join(wf, f), 'utf8').matchAll(/data-dates-commit\.sh (\w+)/g)].map(m => [f, m[1]]));
ok(calls.length >= 12, `${calls.length} jobs record a date`);
ok(calls.every(([, k]) => KEYS.includes(k)), 'every job uses a known key');
ok(KEYS.every(k => calls.some(([, c]) => c === k)), 'every source has a job that records it');
for (const [f] of calls) ok(/^permissions:\n\s+contents: write/m.test(readFileSync(join(wf, f), 'utf8')), `${f} may push`);
for (const p of ['home.html', 'app.html', 'portal.html', 'index.html', 'auth.html', 'register-provider.html', '404.html', 'admin-review.html'])
  ok(/assets\/data-dates\.js/.test(readFileSync(join('v2', p), 'utf8')), `${p} loads the panel`);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
