// CLAUDE.md stays short, and every topic file in .claude/rules can load.
// Claude Code's own guidance: under 200 lines for CLAUDE.md, and a path-scoped
// rule over 40,000 characters is cut off in a 200K-context session.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = f => readFileSync(path.join(root, f), 'utf8');
let passed = 0, failed = 0;
const ok = (name, cond) => { cond ? passed++ : (failed++, console.log('FAIL', name)); };

const main = read('CLAUDE.md');
ok('CLAUDE.md is under 200 lines', main.split('\n').length < 200);

const files = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).trim().split('\n');
const expand = p => {
  const m = p.match(/^(.*?)\{([^{}]*)\}(.*)$/);
  return m ? m[2].split(',').flatMap(x => expand(m[1] + x + m[3])) : [p];
};
const rules = readdirSync(path.join(root, '.claude/rules')).filter(f => f.endsWith('.md'));
for (const f of rules) {
  const text = read('.claude/rules/' + f);
  ok(`${f} is under 40,000 characters`, text.length < 40000);
  ok(`${f} is listed in CLAUDE.md`, main.includes('`' + f + '`'));
  const front = text.match(/^---\npaths:\n((?: {2}- ".*"\n)+)---\n/);
  ok(`${f} has a paths list`, !!front);
  for (const [, p] of (front ? front[1] : '').matchAll(/- "(.*)"/g)) {
    for (const one of expand(p)) ok(`${f}: ${one} matches a file`, files.some(x => path.matchesGlob(x, one)));
  }
}
for (const [, f] of main.matchAll(/\| `([\w-]+\.md)` \|/g)) ok(`${f} exists`, rules.includes(f));

// Principle pages are listed, and every skill can be found and points at real files.
for (const f of ['PRODUCT', 'DESIGN', 'SECURITY']) ok(`docs/${f}.md exists and is listed`, read(`docs/${f}.md`) && main.includes(`docs/${f}.md`));
for (const s of readdirSync(path.join(root, '.claude/skills'))) {
  const text = read(`.claude/skills/${s}/SKILL.md`);
  const front = text.match(/^---\nname: (.+)\ndescription: (.+)\n---\n/);
  ok(`skill ${s} has its own name and a description under 1,024 characters`, front?.[1] === s && front[2].length < 1024);
  ok(`skill ${s} is listed in CLAUDE.md`, main.includes('`' + s + '`'));
  for (const [f] of text.matchAll(/(?:\.claude|docs|scripts|supabase)\/[\w./-]+\.(?:mjs|md|json)/g)) ok(`skill ${s}: ${f} exists`, existsSync(path.join(root, f)));
  for (const [f] of text.matchAll(/[\w-]+\.yml/g)) ok(`skill ${s}: workflow ${f} exists`, existsSync(path.join(root, '.github/workflows', f)));
}
// Weekly jobs: nothing starts without the user's yes, and every scheduled job says what it changes.
{
  const w = read('.claude/skills/weekly-jobs/SKILL.md'), dir = path.join(root, '.github/workflows');
  const list = w.indexOf('**List the missed jobs for the user.**'), wait = w.indexOf('**Ask which to start, and stop there.**'), start = w.indexOf('Start each approved job');
  ok('weekly-jobs lists the jobs, waits for a yes, and only then starts them', list > 0 && wait > list && start > wait && w.indexOf('/dispatches') > wait);
  ok('and it lists what each will change in the live database', w.slice(list, wait).includes('what it will change in the live database'));
  for (const f of readdirSync(dir)) {
    const y = readFileSync(path.join(dir, f), 'utf8');
    if (!/^\s*- cron:/m.test(y)) continue;
    const row = w.split('\n').find(l => l.startsWith('| `' + f + '` |')) || '';
    ok(`${f} says what it changes`, row.split('|')[2]?.trim().length > 10);
    // Some jobs only try things out unless told to apply: the row must say how.
    if (/^      mode:[\s\S]*?default: '?dry_run/m.test(y)) ok(`${f} is started with mode=apply`, row.includes('inputs[mode]=apply'));
  }
}
// The weekly-jobs checker: which slot was last, and what a set of runs means.
const { lastSlot, verdict } = await import('../.claude/skills/weekly-jobs/due.mjs');
const at = s => Date.parse(s + 'Z'), now = at('2026-12-24T08:00');
const slot = (cron, want) => ok(`last slot of ${cron}`, lastSlot(cron, now) === at(want));
slot('23 9 * * 3', '2026-12-23T09:23');
slot('47 8 * * 4', '2026-12-17T08:47');
slot('0 7 25 1,4,7,10 *', '2026-10-25T07:00');
slot('0 10 15 1 *', '2026-01-15T10:00');
slot('15 * * * *', '2026-12-24T07:15');
const ran = (created_at, conclusion, status = 'completed') => ({ created_at: created_at + 'Z', conclusion, status });
const due = at('2026-12-23T09:23');
ok('a success since the slot is done', verdict(due, [ran('2026-12-23T16:45', 'success')], now) === 'done');
ok('an older success does not count', verdict(due, [ran('2026-12-22T16:45', 'success')], now) === 'missed');
ok('a failure since the slot is missed', verdict(at('2026-12-24T07:00'), [ran('2026-12-24T07:10', 'failure')], now) === 'missed');
ok('a run on its way is running', verdict(due, [ran('2026-12-24T07:50', null, 'in_progress')], now) === 'running');
ok('no run within 12 hours is only late', verdict(at('2026-12-24T07:00'), [], now) === 'late');

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
