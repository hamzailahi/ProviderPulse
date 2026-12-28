// No page or function gives out an address we hide (2026-12-28, migration 072). Invented
// data: one clinician at a home, one unknown, one workplace. The visitor uses the public
// key, so the pretend database gives only what 072 leaves in the public rows; the
// real street and phone are only in the "federal registry" and in the practice's own
// account, and must not come out of any function, page, link or download.
// The SQL itself is not run here: this reads its text for the locks that matter, and
// scripts/live/hidden-address-check.mjs reads the real database as a visitor.
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { open, settle, listing } from './lib/patient-page.mjs';
const require = createRequire(import.meta.url);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
console.error = () => {};
Object.assign(process.env, { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'svc', ADMIN_EMAILS: 'owner@example.org', VIEWER_EMAILS: 'viewer@example.org', ENHANCED_LISTINGS: '', ADMIN_PASSWORD: '' });

const HOME = '1000000001', UNKNOWN = '1000000002', WORK = '1000000003';
const STREET = '42 SECRET LN', PHONE = '9015550142', LAT = 35.123456;
const secret = t => /secret\s*l/i.test(t) || t.includes('35.1234');
const phone = t => t.replace(/[^\d]/g, '').includes(PHONE);
const u = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
let calls, answers;
const J = (b, status = 200) => ({ ok: status < 300, status, headers: { get: () => null }, json: async () => b, text: async () => JSON.stringify(b) });
const classOf = p => p.npi === WORK ? 'workplace' : p.npi === HOME ? 'home' : 'unknown';
const net = async (url, o = {}) => {
  const x = new URL(String(url)), path = x.pathname.replace('/rest/v1/', ''), body = o.body ? JSON.parse(o.body) : null;
  calls.push({ path, body, q: decodeURIComponent(x.search), method: o.method || 'GET' });
  for (const [re, f] of answers) if (re.test(path + decodeURIComponent(x.search))) { const a = f(body, x); if (a) return a.json ? a : J(a); }
  if (x.hostname === 'npiregistry.cms.hhs.gov') return J({ result_count: 1, results: [{ number: x.searchParams.get('number'), enumeration_type: 'NPI-1', basic: { first_name: 'ANN', last_name: 'SAMPLE', authorized_official_telephone_number: PHONE },
    taxonomies: [{ code: '207Q00000X', desc: 'Family Medicine', primary: true }], practiceLocations: [{ address_1: STREET, telephone_number: PHONE }],
    addresses: [{ address_purpose: 'MAILING', address_1: STREET, telephone_number: PHONE }, { address_purpose: 'LOCATION', address_1: STREET, address_2: '', city: 'MEMPHIS', state: 'TN', postal_code: '381030000', telephone_number: PHONE, fax_number: PHONE }] }] });
  if (path === 'rpc/address_classes') return J(body.p.map((p, i) => ({ i, class: classOf(p) })));
  if (path === 'zip_geo') return J([{ zip: '38103', lat: 35.15, lon: -90.05 }]);
  if (path === '/auth/v1/user') { const t = String(o.headers.Authorization).slice(7), n = { a: 1, b: 2, viewer: 3, admin: 4 }[t]; return n ? J({ id: u(n), email: { 1: 'a@example.org', 2: 'b@example.org', 3: 'viewer@example.org', 4: 'owner@example.org' }[n] }) : J({}, 401); }
  return J([]);
};
const real = globalThis.fetch; globalThis.fetch = net;
const reset = (...a) => { calls = []; answers = a; };
const run = async (f, e) => { const r = await require('../v2/netlify/functions/' + f + '.js').handler({ httpMethod: 'GET', headers: {}, queryStringParameters: {}, ...e }); return { status: r.statusCode, text: r.body || '', body: JSON.parse(r.body || '{}') }; };
const post = (f, body, who, ip = '1') => run(f, { httpMethod: 'POST', body: JSON.stringify(body), headers: { 'x-nf-client-connection-ip': ip, ...(who ? { authorization: 'Bearer ' + who } : {}) } });

// ---- the name and NPI lookup ----------------------------------------------------------
reset();
{ const h = await run('nppes-lookup', { queryStringParameters: { npi: HOME } }), n = await run('nppes-lookup', { queryStringParameters: { npi: UNKNOWN } }), w = await run('nppes-lookup', { queryStringParameters: { npi: WORK } });
  ok(h.status === 200 && !secret(h.text) && !phone(h.text) && /MEMPHIS/.test(h.text), 'NPI lookup, a home: town only');
  ok(!secret(n.text) && phone(n.text), 'NPI lookup, unknown: no street, the phone stays');
  ok(secret(w.text) && phone(w.text), 'NPI lookup, a workplace: everything');
  reset([/address_classes/, () => J({}, 500)]); const d = await run('nppes-lookup', { queryStringParameters: { npi: WORK } });
  ok(!secret(d.text) && !phone(d.text), 'the rule cannot be read: nothing is given out'); }

// ---- Medicare ------------------------------------------------------------------------------
reset([/data\.cms|data-api|dataset/, () => J([{ Rndrng_NPI: HOME, Rndrng_Prvdr_Last_Org_Name: 'SAMPLE', Rndrng_Prvdr_St1: STREET, Rndrng_Prvdr_City: 'MEMPHIS', Rndrng_Prvdr_State_Abrvtn: 'TN', Rndrng_Prvdr_Zip5: '38103' }])],
  [/cms_provider_cache/, () => J([{ npi: HOME, address: STREET, found: true, first_name: 'ANN', phone: PHONE, fetched_at: new Date().toISOString(), cached_at: new Date().toISOString() }])]);
{ const r = await run('cms-provider', { queryStringParameters: { npi: HOME } }); ok(r.status === 200 && !secret(r.text) && !phone(r.text), 'Medicare lookup: no street or phone, from the cache or live: ' + r.status + r.text.slice(0, 200)); }

// ---- what a claimed practice typed -----------------------------------------------------------
const place = { address_line: '42 Secret Lane', city: 'Memphis', state: 'TN', zip: '38103', latitude: LAT, longitude: -90.01, phone: PHONE };
const profile = npi => ({ id: u(1), npi, org_name: 'Sample Practice', ...place, review_status: 'clear', npi_verified: true, taxonomy_code: '207Q00000X' });
const accounts = npi => [[/^provider_profiles/, () => J([profile(npi)])], [/^provider_locations/, () => J([{ id: u(11), provider_id: u(1), label: 'East', ...place }])]];
{ reset(...accounts(HOME)); const h = await run('providers-public', { queryStringParameters: { all: '1' } });
  ok(h.status === 200 && h.text.includes(HOME) && !secret(h.text) && !phone(h.text), 'a claimed home: no street, pin or phone');
  reset(...accounts(UNKNOWN)); const n = await run('providers-public', { queryStringParameters: { all: '1' } });
  ok(n.text.includes(UNKNOWN) && !secret(n.text) && /address_hidden/.test(n.text), 'a claimed listing nobody confirmed: no street or pin');
  reset(...accounts(WORK)); ok(secret((await run('providers-public', { queryStringParameters: { all: '1' } })).text), 'a confirmed workplace is shown'); }

// ---- "This is my home address" -----------------------------------------------------------------
{ reset([/address_mark_home/, b => J(b.p_npi === '9999999999' ? { found: false } : { found: true, hidden: b.p_npi !== WORK })]);
  const r = await post('home-address', { npi: HOME });
  ok(r.status === 200 && r.body.hidden === true, 'one tap hides, with no account');
  ok(JSON.stringify(calls.map(c => c.body)) === JSON.stringify([{ p_npi: HOME, p_source: 'visitor', p_cap: 200 }]), 'only the NPI is sent on: no name, account or IP');
  ok((await post('home-address', { npi: WORK }, null, '2')).body.hidden === false, 'a hospital waits for review');
  ok((await post('home-address', { npi: '9999999999' }, null, '3')).status === 404 && (await post('home-address', { npi: '12' }, null, '3')).status === 400 && (await run('home-address', {})).status === 405, 'unknown, malformed and GET are refused');
  let last; for (let i = 0; i < 6; i++) last = await post('home-address', { npi: HOME }, null, '4'); const other = await post('home-address', { npi: HOME }, null, '5');
  ok(last.status === 429 && other.status === 200, 'the sixth request in an hour from one caller is refused, another caller is not');
  reset([/address_mark_home/, () => J({}, 404)]); ok((await post('home-address', { npi: HOME }, null, '6')).status === 503, 'before 072: says it did not save'); }

// ---- the portal --------------------------------------------------------------------------------
{ const db = [...accounts(UNKNOWN).map(([re, f]) => [re, (b, x) => x.searchParams.toString().includes(u(1)) ? f() : J([])]), [/address_mark_home/, () => J({ found: true, hidden: true })], [/address_confirm_work/, () => J({ confirmed: 1 })]];
  reset(...db); const g = await run('address-choice', { headers: { authorization: 'Bearer a' } });
  ok(g.body.states[u(1)] === 'hidden' && g.body.states[u(11)] === 'hidden' && g.body.can_change, 'the owner sees which addresses are hidden');
  reset(...db); const w = await post('address-choice', { id: u(1), choice: 'workplace' }, 'a'), c = calls.find(x => /confirm_work/.test(x.path));
  ok(w.body.state === 'shown' && c.body.p_npi === UNKNOWN && c.body.p_source === 'provider' && c.body.p_places.length === 1, 'confirming a workplace speaks for that one address');
  reset(...db); ok((await post('address-choice', { id: u(1), choice: 'home' }, 'a')).body.state === 'home' && calls.some(x => /mark_home/.test(x.path)), 'hiding works from the portal');
  for (const [who, code] of [['b', 403], ['viewer', 403], [null, 401]]) { reset(...db); const r = await post('address-choice', { id: u(1), choice: 'workplace' }, who); ok(r.status === code && !calls.some(x => /rpc\/address_(confirm|mark)/.test(x.path)), (who || 'signed out') + ' cannot change it'); }
  for (const bad of [{}, { id: u(1) }, { id: 'x', choice: 'home' }, { id: u(1), choice: 'show' }]) ok((await post('address-choice', bad, 'a')).status === 400, 'malformed: ' + JSON.stringify(bad));
  reset(...db.slice(0, 2), [/rpc/, () => J({}, 404)]); ok((await run('address-choice', { headers: { authorization: 'Bearer a' } })).body.ready === false, 'before 072 the portal shows nothing new'); }

// ---- the owner's review --------------------------------------------------------------------------
{ const marks = [[/^address_marks/, () => J([{ id: 7, npi: HOME, hid: true, why: null, created_at: '2026-12-28T10:00:00Z' }])], [/^provider_individuals/, () => J([{ npi: HOME, name: 'ANN SAMPLE', city: 'MEMPHIS', state: 'TN', zip: '38103' }])], [/address_review/, () => J({ found: true, npi: HOME })]];
  reset(...marks); const q = await run('admin-review', { headers: { authorization: 'Bearer admin' } }), h = (q.body.pending || []).find(p => p.kind === 'home');
  ok(h && h.mark_id === 7 && h.hidden && !secret(q.text), 'a request waits in the review queue, without the street');
  reset(...marks); ok((await post('admin-review', { mark_id: 7, action: 'show_again' }, 'admin')).status === 200 && calls.find(c => /address_review/.test(c.path)).body.p_action === 'undo', 'the owner can undo it');
  reset(...marks); ok((await post('admin-review', { mark_id: 7, action: 'show_again' }, 'a')).status === 401, 'nobody else can');
  reset([/^address_marks/, () => J({}, 500)]); ok((await run('admin-review', { headers: { authorization: 'Bearer admin' } })).body.homes_failed === true, 'a failed read is not an empty queue'); }
globalThis.fetch = real;

// ---- patient search: what a visitor sees ------------------------------------------------------------
const hid = { ...listing(HOME, 'HIDDEN SAMPLE', null, '207Q00000X', 35.045), address_hidden: true, phone: '9015550101' }, shown = { ...listing(WORK, 'SHOWN SAMPLE', '7 OPEN RD', '207Q00000X', 35.05), phone: '9015550107' };
{ let marked = null;
  const p = open({ wide: true, hash: '#/find', listings: [hid, shown], claimed: {}, answer: (url, o) => /home-address/.test(url) ? (marked = JSON.parse(o.body), { ok: true, hidden: true }) : null }); await settle();
  await p.form('Family Medicine', '38017', 25, ''); const r = p.result(), card = r.cards.find(c => /Hidden Sample/i.test(c)) || '', other = r.cards.find(c => /Shown Sample/i.test(c)) || '';
  ok(/Exact address not shown/.test(card) && !/\bmi\b/.test(card), 'a hidden card says so and gives no distance: ' + card.slice(0, 140));
  ok(r.cards.indexOf(other) === 0, 'a hidden listing does not jump ahead because it sits at the middle of its ZIP');
  ok(/7 Open Rd/i.test(other) && !/Exact address/.test(other), 'a workplace card is as before');
  ok(r.pins.filter(x => x[0] === 'pin').length === 1, 'only the workplace has a pin: ' + r.pins.filter(x => x[0] === 'pin').length);
  p.location.hash = '#/p/' + HOME; await settle();
  ok(p.has('This is my home address') && !p.has('Directions') && !p.has('Show on map'), 'its page offers the button, and no directions or map');
  await p.tap('This is my home address'); ok(marked === null, 'the first tap only asks'); await p.tap('Hide it now');
  ok(!/tel:|9015550/.test(JSON.stringify([...p.$('.sheet').walk()].map(n => n.attrs))) && /no longer shown/.test(p.$('.sheet').textContent), 'the open page drops the phone at once');
  ok(marked && marked.npi === HOME && Object.keys(marked).length === 1, 'the second sends the NPI alone'); }

// ---- pages ask only for what a visitor may read ------------------------------------------------------
const assets = readdirSync(new URL('../v2/assets/', import.meta.url)).filter(f => f.endsWith('.js'));
for (const f of assets) { const s = read('v2/assets/' + f); ok(!/address1/.test(s), f + ' never asks Medicare billing rows for a street'); }

// ---- the migration's locks --------------------------------------------------------------------------------
const sql = read('supabase/migrations/072_home_addresses.sql'), code = sql.replace(/--.*/g, '');
for (const t of ['clinics', 'provider_individuals', 'clinic_secondary_locations', 'clinician_medicare_sites']) ok(new RegExp('create trigger hide_address before insert[^;]*on public\\.' + t + ' ').test(code), t + ': every write goes through the rule');
for (const t of ['clinics', 'provider_individuals', 'clinic_secondary_locations']) ok(new RegExp(t + '_hidden_has_no_street check \\(not address_hidden or \\(?address is null').test(code), t + ': the database refuses a hidden row with a street');
const made = [...code.matchAll(/create table if not exists public\.(\w+)/g)].map(m => m[1]), locked = (/foreach t in array array\[([^\]]*)\]/.exec(code) || ['', ''])[1];
ok(made.length === 7 && made.every(t => locked.includes(`'${t}'`)), 'every new table is locked');
const fns = [...code.matchAll(/create or replace function public\.(\w+)/g)].map(m => m[1]), closed = code.slice(code.indexOf('for f in select'));
ok(fns.length === 18 && fns.every(f => closed.includes(`'${f}'`)), 'every new function is closed to visitors: ' + fns.filter(f => !closed.includes(`'${f}'`)));
ok(!/create policy/.test(code) && !/grant[^;]*(listing_private|address_marks)[^;]*to (anon|authenticated)/.test(code), 'nothing opens them again');
ok(/revoke select on public\.cms_procedures_full from anon, authenticated/.test(code) && !/grant select \([^)]*address/.test(code), 'Medicare billing rows: the street column is closed');
ok(!/listing_private/.test(readdirSync(new URL('../v2/assets/', import.meta.url)).map(f => f.endsWith('.js') ? read('v2/assets/' + f) : '').join('')), 'no page names the private table');

console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
