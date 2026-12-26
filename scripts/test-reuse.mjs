// Figures kept between requests (v2/netlify/functions/lib/reuse.js) and long
// listing reads asked for a few pages at a time (v2/assets/directory.js,
// 2026-12-26). Invented rows, no network.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { reuse, settled, clear, MAX_AGE_MS, SETTLE_MS, _kept } = createRequire(import.meta.url)('../v2/netlify/functions/lib/reuse.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.error('FAIL', m); } };
const yes = () => true, realNow = Date.now;
const reader = (...answers) => { const f = async () => { f.n++; const a = answers[Math.min(f.n, answers.length) - 1]; if (a instanceof Error) throw a; return a; }; f.n = 0; return f; };

{ const r = reader('a', 'b'); await reuse('k', { read: r, current: yes }); ok(await reuse('k', { read: r, current: yes }) === 'a' && r.n === 1, 'a whole read is used again'); }
clear();
{ const r = reader(null, 'whole'); ok(await reuse('k', { read: r, current: yes }) === null, 'a failed or partial read is handed back as nothing');
  ok(_kept.size === 0, 'and never kept'); ok(await reuse('k', { read: r, current: yes }) === 'whole' && r.n === 2, 'the next request reads again'); }
clear();
{ const r = reader(new Error('x'), 'whole'); let threw = false; await reuse('k', { read: r, current: yes }).catch(() => { threw = true; });
  ok(threw && _kept.size === 0 && await reuse('k', { read: r, current: yes }) === 'whole', 'a read that breaks is not kept and does not block the next'); }
clear();
{ const r = reader({ at: 1 }, { at: 2 }); await reuse('k', { read: r, current: yes });
  ok((await reuse('k', { read: r, current: async v => v.at === 2 })).at === 2 && r.n === 2, 'newer data behind the copy means it is read again');
  ok((await reuse('k', { read: r, current: async v => v.at === 2 })).at === 2 && r.n === 2, 'and the new copy is then kept'); }
clear();
{ const r = reader('a', 'b'); await reuse('k', { read: r, current: yes, settled: () => false }); ok(_kept.size === 0, 'nothing is kept while an import may still be writing');
  await reuse('j', { read: r, current: yes }); Date.now = () => realNow() + MAX_AGE_MS + 1; const again = reader('c'); ok(await reuse('j', { read: again, current: yes }) === 'c', 'a copy past its age is read again whatever the check says'); Date.now = realNow; }
clear();
{ const r = reader('a'); const all = await Promise.all([1, 2, 3].map(() => reuse('k', { read: r, current: yes }))); ok(r.n === 1 && all.every(x => x === 'a'), 'requests at the same moment share one read'); }
clear();
for (let i = 0; i < 60; i++) await reuse('k' + i, { read: async () => i, current: yes });
ok(_kept.size <= 24, 'the number kept is capped');
{ const at = ms => ({ u: new Date(Date.now() - ms).toISOString() });
  ok(settled([at(SETTLE_MS + 5000), at(9e8)], 'u') && !settled([at(9e8), at(60000)], 'u'), 'settled looks at the newest row');
  ok(!settled([{}, {}], 'u') && !settled([], 'u') && !settled(null, 'u'), 'rows that cannot show their date are not settled'); }

// ---- long listing reads --------------------------------------------------------------
{ const src = readFileSync('v2/assets/directory.js', 'utf8'); let busy = 0, most = 0, asked = [];
  const table = total => async url => { const at = +/offset=(\d+)/.exec(url)[1]; asked.push(at); busy++; most = Math.max(most, busy);
    await new Promise(r => setTimeout(r, 12 - at / 1000)); busy--; if (at === table.bad) return { ok: false };   // later pages answer sooner
    return { ok: true, json: async () => Array.from({ length: Math.max(0, Math.min(1000, total - at)) }, (_, i) => at + i) }; };
  const load = async (total, bad) => { asked = []; most = 0; table.bad = bad;
    const q = new Function('fetch', 'window', 'document', src + ';return tableQuery;')(table(total), {}, {}); return q('t', 'x', 'f'); };
  const long = await load(5200); ok(long.length === 5200 && long.every((x, i) => x === i) && !long.failed, 'six pages come back whole and in order'); ok(most > 1 && most <= 3, 'at most three pages at a time, got ' + most);
  ok((await load(400)).length === 400 && asked.length === 1, 'a short answer is one request');
  const cut = await load(5200, 2000); ok(cut.failed && cut.length === 2000 && cut.every((x, i) => x === i), 'a failed page ends the list there and says so, as before'); }

console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
