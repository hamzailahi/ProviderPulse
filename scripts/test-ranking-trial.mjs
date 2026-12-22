// The trial "Best match" score (docs/ranking-trial.md, 2026-12-22): the points,
// unknown against no, what must never count, the suggested limit, and that the
// live site does not use it. Invented listings, no network.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { trialScore, trialOrder, POINTS } from './ranking-trial/score.mjs';
import { liveSearch, newSearch } from './ranking-trial/live-order.mjs';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.error('FAIL', m); } };
const near = (a, b, m) => ok(Math.abs(a - b) < 1e-9, `${m}: ${a} vs ${b}`);
const ctx = { radius: 10, planChosen: true }, noPlan = { radius: 10, planChosen: false };
const x = o => ({ tier: 0, miles: 5, takesPlan: undefined, accepting: undefined, ...o });

// The points
ok(POINTS.fit === 45 && POINTS.distance === 25 && POINTS.plan === 15 && POINTS.accepting === 10 && Object.keys(POINTS).length === 4, 'the points asked for, and no part for a confirmed date');
near(trialScore(x({ miles: 0, takesPlan: true, accepting: true }), ctx), 100, 'everything right is 100');
near(trialScore(x({ takesPlan: true, accepting: true }), ctx), 100 * (45 + 12.5 + 25) / 95, 'plan chosen: out of 95');
near(trialScore(x({ takesPlan: true, accepting: true }), noPlan), 100 * (45 + 12.5 + 10) / 80, 'no plan: its 15 points are spread over the rest');
near(trialScore(x({ takesPlan: false }), noPlan), trialScore(x({}), noPlan), 'no plan chosen: the listing\'s plans do not count');
ok(trialScore(x({ miles: 2 }), ctx) > trialScore(x({ miles: 3 }), ctx), 'nearer scores higher');
ok([0, 1, 2, 3].every((t, i, a) => !i || trialScore(x({ tier: t }), ctx) < trialScore(x({ tier: a[i - 1] }), ctx)), 'a better fit scores higher');

// Unknown is not a no
for (const part of ['takesPlan', 'accepting']) {
  const [yes, unknown, no] = [true, undefined, false].map(v => trialScore(x({ [part]: v }), ctx));
  ok(yes > unknown && unknown > no, part + ': yes above unknown above no');
  ok(trialScore(x({ [part]: null }), ctx) === unknown, part + ': a blank is unknown, not no');
}
near(trialScore(x({}), ctx), 100 * 57.5 / 70, 'unknown is left out, so an unclaimed listing is scored on fit and distance alone');
near(trialScore(x({ miles: 0 }), ctx), 100, 'an unclaimed listing can still score 100');

// Never used
const BANNED = { enhanced: [true, false], paid: [true, false], payment: [0, 500], plan_tier: ['gold', null], profile_views: [0, 900], leads: [0, 900], clicks: [0, 900], call_clicks: [0, 900],
  booking_clicks: [0, 900], booked: [0, 50], callbacks: [0, 40], volume: [{ services: 1 }, { services: 90000 }], medicare_services: [0, 90000], medicaid_claims: [0, 90000],
  registered: [true, false], updated_at: ['2020-01-01', '2026-12-22'], npi_verified: [true, false] };
const pool = [], v3 = [true, false, undefined];
for (let i = 0; i < 40; i++) pool.push({ id: i, ...x({ tier: i % 4, miles: (i * 37 % 100) / 10, takesPlan: v3[i % 3], accepting: v3[(i >> 1) % 3] }) });
const ids = (list, c) => trialOrder(list, c).map(p => p.id).join();
for (const c of [ctx, noPlan, { ...ctx, claimBoostMiles: 0.5 }]) for (const [field, [low, high]] of Object.entries(BANNED)) {
  const plain = ids(pool, c);
  ok(ids(pool.map((p, i) => ({ ...p, [field]: i % 2 ? low : high })), c) === plain && ids(pool.map((p, i) => ({ ...p, [field]: i % 2 ? high : low })), c) === plain, field + ' does not move anyone');
}
const read = new Set();
trialOrder(pool.map(p => new Proxy(p, { get(o, k) { read.add(String(k)); return o[k]; } })), ctx);
ok([...read].sort().join() === 'accepting,miles,takesPlan,tier', 'the score reads four facts and nothing else: ' + [...read]);

// Order
ok(ids([{ id: 'va', ...x({ tier: 3, miles: 0, takesPlan: true, accepting: true }) }, { id: 'far', ...x({ tier: 2, miles: 9.9, accepting: false }) }], ctx) === 'far,va', 'sites open to some people only stay last');
ok(ids([1, 2, 3].map(id => ({ id, ...x({}) })), ctx) === '1,2,3', 'equal scores keep their order');

// The suggested limit
const limit = { ...ctx, claimBoostMiles: 0.5 }, yes = m => x({ miles: m, takesPlan: true, accepting: true });
ok(trialScore(yes(5), ctx) > trialScore(x({ miles: 4 }), ctx), 'without a limit, claiming can beat a doctor a mile closer');
ok(trialScore(yes(5), limit) < trialScore(x({ miles: 4.4 }), limit) && trialScore(yes(5), limit) > trialScore(x({ miles: 4.6 }), limit), 'the limit: half a mile and no more');
near(trialScore(yes(5), ctx), trialScore(x({ miles: 5 * 70 / 95 }), ctx), 'the write-up: a claimed doctor at 5 miles ranks like an unclaimed one at 3.7');
near(trialScore({ ...yes(5), tier: 1 }, ctx), trialScore(x({ tier: 1, miles: 5 * 70 / 95 - 30 / 19 }), ctx), 'the write-up: a nurse practitioner at 5 miles ranks like one at 2.1');
near(trialScore(x({ accepting: false }), limit), trialScore(x({ accepting: false }), ctx), 'the limit does not soften a no');

// The live order is untouched: the live code still sorts by group, then distance
const L = liveSearch(() => { throw new Error('no network in tests'); });
const s = newSearch('Primary care / family doctor', ['Family Medicine Physician'], 10);
const card = (npi, code, miles, more) => ({ npi, code, miles, address: '', ...more });
s.all = [card('a', '363LF0000X', 0.1), card('b', '207Q00000X', 9), card('c', '207Q00000X', 3, { registered: true, accepting_new_patients: true, takes_your_insurance: true, enhanced: true }), card('d', '207Q00000X', 2.9)];
ok(L.visible(s).map(p => p.npi).join() === 'd,c,b,a', 'today: the specialty first, nearest first, claiming worth nothing');
const files = dir => readdirSync(dir).flatMap(f => f === 'node_modules' ? [] : statSync(dir + '/' + f).isDirectory() ? files(dir + '/' + f) : /\.(js|mjs|html)$/.test(f) ? [dir + '/' + f] : []);
ok(files('v2').every(f => !/ranking-trial|trialScore|trialOrder/.test(readFileSync(f, 'utf8'))), 'nothing on the site loads the trial');
const script = readFileSync('scripts/ranking-trial/compare.mjs', 'utf8') + readFileSync('scripts/ranking-trial/live-order.mjs', 'utf8');
ok(!/method\s*:|writeFile|SERVICE_ROLE/.test(script), 'the comparison only reads');
const doc = readFileSync('docs/ranking-trial.md', 'utf8');
ok(!/\b\d{10}\b/.test(doc) && !/\(\d{3}\) \d{3}/.test(doc) && !doc.includes('\u2014') && /Listing A/.test(doc), 'the write-up carries no NPI or phone number');

// "Patients without insurance" wording; the stored value does not change
const words = new Function('window', 'document', readFileSync('v2/assets/directory.js', 'utf8') + ';return planWords;')({}, {});
const none = words('Uninsured / self-pay');
ok(none.takes === 'Sees patients without insurance' && none.yours === none.takes && !/Uninsured|self-pay/.test(Object.values(none).join()), 'no insurance reads as people say it');
ok(words('Aetna').takes === 'Takes Aetna' && words('Aetna').yours === 'Takes your Aetna' && words('Aetna').unlisted === 'Aetna not listed, call to confirm' && words('Aetna').may === 'take Aetna', 'every other plan reads as before');
ok(/'Uninsured \/ self-pay'/.test(readFileSync('v2/netlify/functions/payers.js', 'utf8')) && /SELF_PAY = 'Uninsured \/ self-pay'/.test(readFileSync('v2/assets/guided-search.js', 'utf8')), 'the stored value is the same');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
