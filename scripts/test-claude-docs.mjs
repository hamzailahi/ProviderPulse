// CLAUDE.md stays short, and every topic file in .claude/rules can load.
// Claude Code's own guidance: under 200 lines for CLAUDE.md, and a path-scoped
// rule over 40,000 characters is cut off in a 200K-context session.
import { readFileSync, readdirSync } from 'node:fs';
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

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
