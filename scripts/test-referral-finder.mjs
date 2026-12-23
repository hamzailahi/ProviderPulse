// "Find a referral" and "My specialists" (2026-12-23, migration 069): who can read
// and change a saved list, and that the finder shows the patient search's own
// results and order, with confirmed plans first. Invented accounts. No network.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { page, settle, listing } from './lib/patient-page.mjs';
import { pretendDb, caller, npiOf, uid } from './lib/pretend-db.mjs';
const require = createRequire(import.meta.url), read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const same = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ': ' + JSON.stringify(a) + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' not ' + JSON.stringify(b)));
console.error = () => {};
Object.assign(process.env, { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'svc', ADMIN_EMAILS: 'owner@example.org', VIEWER_EMAILS: 'viewer@example.org, viewer2@example.org', STAFF_EMAILS: 'staff@example.org' });
const list = caller(require('../v2/netlify/functions/my-specialists.js'));
const N = i => npiOf(String(600000000 + i)), X = N(1), Y = N(2);
let db;
function reset() {
  const user = (n, email) => ({ id: uid(n), email });
  db = pretendDb({ users: { a: user(1, 'a@example.org'), b: user(2, 'b@example.org'), viewer: user(3, 'viewer@example.org'), viewer2: user(4, 'viewer2@example.org'), owner: user(5, 'owner@example.org'), staff: user(6, 'staff@example.org'), patient: user(7, 'p@example.org') },
    tables: { provider_profiles: [1, 2, 4].map(n => ({ id: uid(n), npi: N(90 + n) })), saved_specialists: [], audit_log: [] } });
  globalThis.fetch = db.fetch;
}
const add = (who, npi) => list(who, 'POST', { body: { npi } }), drop = (who, npi) => list(who, 'DELETE', { body: { npi } }), get = async who => (await list(who, 'GET')).body;

// ---- the saved list ---------------------------------------------------------------
reset();
same([(await add('a', X)).status, (await add('a', X)).status, (await add('a', Y)).status, (await add('b', Y)).status], [200, 200, 200, 200], 'a practice saves, and twice is once');
same([await get('a'), (await get('b')).npis], [{ ready: true, can_save: true, npis: [X, Y] }, [Y]], 'each account reads only its own');
same(db.t.saved_specialists.map(r => Object.keys(r)), Array(3).fill(['account_id', 'npi']), 'an account and an NPI are all that is kept');
await drop('b', X); same((await get('a')).npis, [X, Y], 'another account cannot remove from it');
for (const body of [{ npi: X, account_id: uid(1) }, { npi: X, note: 'text' }, { npi: '1234567890' }, { npi: [X] }, { npi: 'or=(1)' }, {}, null, 'x']) same([(await list('b', 'POST', { body })).status, (await list('b', 'DELETE', { body })).status], [400, 400], 'refused: ' + JSON.stringify(body).slice(0, 40));
same([(await get('a')).npis.length, (await get('b')).npis.length], [2, 1], 'none of those changed a list');
same((await list('b', 'GET', { query: { account_id: uid(1) } })).body.npis, [Y], 'asking for another account\'s list gives your own');
await drop('a', X); same((await get('a')).npis, [Y], 'removing works');
for (const who of ['viewer', 'viewer2', 'patient', 'staff', 'owner']) same([(await add(who, X)).status, (await drop(who, Y)).status, (await get(who)).can_save, (await get(who)).npis], [403, 403, false, []], who + ' can look, but not save or remove');
for (const who of [null, 'nobody']) same([(await list(who, 'GET')).status, (await add(who, X)).status, (await drop(who, Y)).status], [401, 401, 401], 'signed out is refused');
for (const m of ['GET', 'POST', 'PATCH', 'DELETE']) same((await db.fetch('https://db.example/rest/v1/saved_specialists?account_id=eq.' + uid(1), { method: m, headers: { Authorization: 'Bearer b' }, body: m === 'GET' ? undefined : '{}' })).status, 403, m + ' straight to the table is refused');
same(db.t.audit_log.length, 0, 'saving is not logged');
reset(); for (let i = 0; i < 200; i++) db.t.saved_specialists.push({ account_id: uid(1), npi: N(1000 + i) });
same([(await add('a', X)).status, (await add('a', N(1000))).status, (await add('b', X)).status], [409, 200, 200], 'a list holds 200');
reset(); db.applied.clear(); same([await get('a'), (await add('a', X)).status], [{ ready: false }, 503], 'before 069 the list says it is not there');
reset(); db.down.saved_specialists = 500; same([(await list('a', 'GET')).status, (await add('a', X)).status, (await drop('a', X)).status], [503, 503, 503], 'a failed read is never an empty list');
const S = read('supabase/migrations/069_saved_specialists.sql').replace(/--.*/g, '');
ok(/enable row level security/.test(S) && /revoke all on public\.saved_specialists from public, anon, authenticated/.test(S) && /create table if not exists/.test(S) && !/policy|note|text,|search|drop/i.test(S.replace(/npi\s+text/, '')), '069 is closed, keeps no notes and can run twice');

// ---- the finder, beside the patient search -------------------------------------------
const HEART = ['207RC0000X', '207RC0000X', '363LF0000X', '207RI0011X', '207RC0000X', '246W00000X', '207RC0000X'];
const rows = HEART.concat(HEART, HEART, HEART, HEART).map((c, i) => listing(N(i), 'HEART ' + i, (i % 9 === 8 ? '8 SHARED RD STE ' + i : i + ' TEST RD'), c, 35.045 + ((i * 7) % 31) * 0.003));
const far = rows.map((r, i) => [r, i]).filter(([r]) => r.taxonomy_code === '207RC0000X').sort((a, b) => b[0].latitude - a[0].latitude), [K1, K2, K3] = far.map(x => x[0]);
const claim = (r, more) => ({ name: 'Claimed ' + r.npi, taxonomy_code: r.taxonomy_code, specialty: 'Cardiology', address_line: r.address, zip: r.zip, locations: [], payers: [], ...more });
const claimed = { [K1.npi]: claim(K1, { payers: ['Medicare'], confirmed_on: '2026-12-20' }), [K2.npi]: claim(K2, { payers: ['TennCare'], confirmed_on: '2026-12-20' }), [K3.npi]: claim(K3) };
const LABEL = 'Heart / cardiology';
async function finder(o = {}) {
  let asked = [], saved = o.saved ? o.saved.slice() : [];
  const answer = async (q, x) => {
    if (/clinician_status/.test(q)) return o.ratesDown ? { status: 500 } : [{ npi: K1.npi, medicare_assignment: 'Y' }, { npi: K2.npi, medicare_assignment: 'M' }, { npi: K3.npi, medicare_assignment: null }];
    const by = /npi=in\.\(([^)]*)\)/.exec(q); if (by && /\/(clinics|provider_individuals)\?/.test(q)) return rows.filter(r => by[1].split(',').includes(r.npi) && /provider_individuals/.test(q));
  };
  const p = await page({ listings: rows, claimed: o.claimed || claimed, answer }), c = p.ctx;
  const SPEC = vm.runInContext('SPECIALTIES', c), label = SPEC.find(x => /heart|cardio/i.test(x[0]))[0];
  vm.runInContext(read('v2/assets/referral-finder.js'), c);
  const src = read('v2/assets/portal.js'), at = src.indexOf('function h(tag, attrs)');   // the portal's own builder
  vm.runInContext(src.slice(at, src.indexOf('function $(id)', at)) + '\nfunction clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }', c);
  const api = async (path, x = {}) => { asked.push((x.method || 'GET') + ' ' + path + (x.body ? ' ' + JSON.stringify(x.body) : ''));
    if (/payers/.test(path)) return { payers: [{ name: 'Medicare' }, { name: 'TennCare' }, { name: 'Aetna' }] };
    if (/providers-public/.test(path)) { if (o.claimsDown) throw new Error('x'); return { providers: o.claimed || claimed }; }
    if (/my-specialists/.test(path)) { if (x.method) { saved = saved.filter(n => n !== x.body.npi).concat(x.method === 'POST' ? [x.body.npi] : []); return {}; } if (o.listDown) throw new Error('x'); return o.before ? { ready: false } : { ready: true, can_save: !o.viewer, npis: saved }; } };
  const el = c.ReferralFinder.view({ h: c.h, clear: c.clear, api, toast() {}, profile: { zip: '38017' }, demo: !!o.demo, head: (t, s) => c.h('div', {}, c.h('h1', {}, t), c.h('p', {}, s)) });
  p.doc.body.appendChild(el); await settle(); await settle();
  const $ = s => el.querySelector(s);
  const go = async (plan, spec = label) => { $('#rf-spec').value = spec; $('#rf-miles').value = '10'; $('#rf-plan').value = plan || ''; el.querySelector('form').fire('submit'); for (let i = 0; i < 6; i++) await settle(); };
  const cards = () => el.querySelector('.rf-results').all('.res').filter(x => !x.under('.rf-here')).map(x => ({ npi: x.attrs['data-npi'], text: x.textContent }));
  return { p, c, el, $, go, cards, asked, label, saved: () => saved, requests: () => p.requests.slice(), text: () => el.textContent };
}
{ const f = await finder(); f.p.requests.length = 0;
  same([f.$('#rf-zip').value, f.el.all('textarea').length, f.el.all('input').length], ['38017', 0, 1], 'it starts at the practice\'s ZIP, and the ZIP is the only box to type in');
  ok(/Do not enter patient details here/.test(f.text()), 'it says not to enter patient details');
  await f.go('', ''); ok(/Choose a specialty/.test(f.text()), 'a specialty is needed');
  // The patient app's own search, through its own form, over the same listings.
  const patient = async payer => { await f.p.form(f.label, '38017', 10, payer); return f.p.doc.body.all('.results')[0].all('.res').map(x => x.attrs['data-npi']); };
  await f.go(''); let mine = f.cards().map(x => x.npi), theirs = await patient('');
  ok(mine.length === 25 && f.el.querySelector('.rf-results').all('.res').length > 25, 'the fixture fills a page and folds a shared address');
  same(mine, theirs, 'with no plan it is the patient search\'s order, card for card');
  ok(!/not confirmed/i.test(f.el.querySelector('.rf-results').textContent), 'and nothing is said about plans');
  const kept = JSON.stringify(f.p.stored); f.p.requests.length = f.asked.length = 0; await f.go('Medicare'); mine = f.cards(); same(JSON.stringify(f.p.stored), kept, 'a search keeps nothing in the browser'); const sent = f.requests().concat(f.asked).join('\n'); theirs = await patient('Medicare');
  same(mine[0].npi, K1.npi, 'with a plan, the listing that confirmed it leads'); ok(theirs[0] !== K1.npi, 'though patients see it further down');
  same(mine.slice(1).map(x => x.npi), theirs.filter(n => n !== K1.npi).slice(0, 24), 'and everyone else keeps the patient search\'s order');
  ok(/Takes Medicare/.test(mine[0].text) && mine.slice(1).every(x => /Insurance not confirmed, call to check/.test(x.text) && !/Takes /.test(x.text)), 'the rest say "Insurance not confirmed, call to check"');
  ok(!/(doesn.t|does not|don.t|do not) (take|accept)|not accepted|out of network|not listed, call/i.test(f.el.querySelector('.rf-results').textContent), 'nobody is said not to take it');
  const one = mine[0].text; ok(/Claimed/.test(one) && /TEST RD/i.test(one) && /\d mi/.test(one) && /\(901\) 555-0100/.test(one) && /Medicare's rates: Accepts Medicare's approved amount/.test(one) && /Details confirmed by the practice on December 20, 2026/.test(one), 'a result has name, address, distance, phone, rates and confirmed date: ' + one);
  const other = mine.find(x => x.npi === K3.npi); ok(!other || !/Medicare's rates|Details confirmed/.test(other.text), 'unknown rates and dates say nothing');
  ok(sent.includes('provider_individuals?') && !/patient-match|zip-enrich|track|demand|geocoding|POST/.test(sent), 'or anywhere else: it only reads: ' + (/.*(patient-match|zip-enrich|track|demand|geocoding|POST).*/.exec(sent) || [sent.slice(0, 300)])[0].slice(0, 300));
  await f.go('Aetna'); same(f.cards().map(x => x.npi), await patient(''), 'a plan nobody confirmed leaves the order alone'); ok(/No practice here has confirmed this plan with us yet, so call to check/.test(f.text()), 'and says so plainly'); }
// Saved, claimed or confirmed changes nothing.
{ const a = await finder(), b = await finder({ saved: far.slice(0, 5).map(x => x[0].npi) }), c = await finder({ claimed: {} });
  for (const x of [a, b, c]) await x.go('Aetna'); const o = x => x.cards().map(y => y.npi);
  same([o(b), o(c)], [o(a), o(a)], 'being saved, claimed or confirmed never moves a listing'); }
// The list on the page.
{ const f = await finder(); await f.go(''); const npi = f.cards()[0].npi, btn = () => f.el.querySelector('.rf-results').all('button').find(b => b.attrs['data-save'] === npi);
  btn().click(); await settle(); await settle(); same([f.saved(), btn().textContent], [[npi], 'Remove from my list'], 'Save adds it'); ok(/My specialists \(1\)/.test(f.text()), 'the list shows it');
  btn().click(); await settle(); await settle(); same([f.saved(), btn().textContent], [[], 'Save'], 'and Remove takes it off'); }
{ const f = await finder({ saved: [K1.npi, npiOf('699999999')] }); for (let i = 0; i < 6; i++) await settle(); const t = f.$('.rf-mine').textContent; ok(/Claimed/.test(t) && /Accepts Medicare's approved amount/.test(t) && /No longer in the directory/.test(t), 'saved listings show their details, and one that left the directory says so: ' + t); }
for (const [o, m] of [[{ viewer: true }, 'a read-only account'], [{ demo: true }, 'the demo']]) { const f = await finder(o); await f.go(''); ok(f.cards().length > 5 && !f.el.all('button').some(b => b.attrs['data-save']) && /read only: it can search, but not save/.test(f.text()), m + ' searches but has no Save'); }
{ const f = await finder({ before: true }); await f.go(''); ok(f.cards().length > 5 && !/My specialists|Save/.test(f.text()), 'before 069 the search works and the list is hidden'); }
{ const f = await finder({ listDown: true, ratesDown: true, claimsDown: true }); await f.go('Medicare'); ok(f.cards().length > 5 && /did not load/.test(f.text()) && /rates could not be loaded/.test(f.text()) && /Confirmed plans could not be loaded/.test(f.text()) && !/No practice here/.test(f.text()), 'failed reads are said, and never read as "none"'); }
const cs = read('v2/assets/care-search.js'), app = read('v2/app.html'), portal = read('v2/portal.html');
ok([app, portal].every(h => h.includes('assets/care-search.js')) && !/function (buildResults|tierOf|orderListings)/.test(read('v2/assets/patient.js') + read('v2/assets/referral-finder.js')) && /function orderListings/.test(cs), 'there is one ranking, loaded by both pages');
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
