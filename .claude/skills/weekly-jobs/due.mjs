#!/usr/bin/env node
// Which scheduled jobs missed their last slot? Reads each workflow's own cron
// lines and its latest runs through `gh api`. Read only: it starts nothing.
//
// Run: node .claude/skills/weekly-jobs/due.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';

const run = promisify(execFile);
const root = path.resolve(import.meta.dirname, '../../..');
const REPO = 'repos/hamzailahi/providerpulse';
const gh = async p => JSON.parse((await run('gh', ['api', p], { maxBuffer: 5e7 })).stdout);
const HOUR = 36e5;

const has = (field, n) => field === '*' || field.split(',').some(p => {
  const m = p.match(/^(\*|\d+)(?:-(\d+))?(?:\/(\d+))?$/);
  if (!m) throw new Error('cannot read cron field ' + field);
  const from = m[1] === '*' ? 0 : +m[1], to = m[2] ? +m[2] : (m[1] === '*' || m[3]) ? 99 : from;
  return n >= from && n <= to && (n - from) % (+m[3] || 1) === 0;
});
// The latest time at or before `now` that a five-field cron (UTC) names.
export function lastSlot(cron, now = Date.now()) {
  const [mi, h, dom, mon, dow] = cron.trim().split(/\s+/);
  for (let t = Math.floor(now / 6e4) * 6e4, i = 0; i < 400 * 1440; i++, t -= 6e4) {
    const d = new Date(t);
    if (has(mi, d.getUTCMinutes()) && has(h, d.getUTCHours()) && has(dom, d.getUTCDate())
      && has(mon, d.getUTCMonth() + 1) && has(dow, d.getUTCDay())) return t;
  }
  return null;
}
// done: a success since the slot. running: one is on its way. late: GitHub often
// starts a scheduled job hours after its time, so give it 12. missed: start it by hand.
export function verdict(slot, runs, now = Date.now()) {
  const since = runs.filter(r => Date.parse(r.created_at) >= slot);
  if (since.some(r => r.conclusion === 'success')) return 'done';
  if (since.some(r => r.status !== 'completed')) return 'running';
  if (!since.length && now - slot < 12 * HOUR) return 'late';
  return 'missed';
}

if (process.argv[1] === import.meta.filename) {
  const dir = path.join(root, '.github/workflows');
  const day = t => new Date(t).toISOString().slice(0, 16).replace('T', ' ');
  console.log('Repo is ' + (await gh(REPO)).visibility);
  const jobs = readdirSync(dir).flatMap(f => {
    const crons = [...readFileSync(path.join(dir, f), 'utf8').matchAll(/^\s*- cron:\s*['"](.+?)['"]/gm)].map(m => m[1]);
    // The NPPES refresh also has a daily catch-up slot; the weekly one is what matters.
    const weekly = f === 'nppes-refresh.yml' ? crons.filter(c => !c.endsWith('* * *')) : crons;
    // An hourly job is judged on the last 12 hours, not on the last hour alone.
    const slotOf = c => lastSlot(c) - (c.split(/\s+/)[1] === '*' ? 12 * HOUR : 0);
    return weekly.length ? [{ f, slot: Math.max(...weekly.map(slotOf)) }] : [];
  });
  const rows = await Promise.all(jobs.map(async ({ f, slot }) => {
    try {
      const { workflow_runs: runs } = await gh(`${REPO}/actions/workflows/${f}/runs?per_page=20`);
      const ok = runs.find(r => r.conclusion === 'success');
      return [verdict(slot, runs), f, slot, ok ? 'last success ' + day(ok.created_at) : 'no success in the last 20 runs'];
    } catch (e) { return ['unknown', f, slot, 'could not read its runs: ' + e.message.split('\n')[0]]; }
  }));
  const order = ['missed', 'unknown', 'late', 'running', 'done'];
  for (const [v, f, slot, note] of rows.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]) || a[1].localeCompare(b[1])))
    console.log(`${v.padEnd(8)} ${f.padEnd(40)} due ${day(slot)}  ${note}`);
  console.log('\nTimes are UTC. "done" means a run succeeded; a dry run started by hand counts too.');
  console.log('NPPES weekly file: last applied week ends ' + JSON.parse(readFileSync(path.join(root, 'supabase/reference/nppes-refresh/state.json'), 'utf8')).last_week_end + ' in this checkout.');
}
