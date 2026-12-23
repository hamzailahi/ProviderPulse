// "These details are still right" (2026-12-23): who may confirm a listing, that the
// server sets the date, each listing on its own, what patients see in both
// languages, the 90-day reminder, and that search order never changes. Invented
// data against a fake database that keeps rows. No network.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { page, settle, listing } from './lib/patient-page.mjs';
const require = createRequire(import.meta.url);
const E = require('../v2/assets/enhanced-listing.js'), I = require('../v2/assets/i18n.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const same = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ': ' + JSON.stringify(a));
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
console.error = () => {};
Object.assign(process.env, { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'svc',
  ADMIN_EMAILS: 'owner@example.org', VIEWER_EMAILS: 'viewer@example.org, viewer2@example.org', STAFF_EMAILS: 'staff@example.org', ENHANCED_LISTINGS: '' });
const realFetch = globalThis.fetch, RealDate = Date;
let clock = '2026-12-23T18:00:00Z';
const setClock = () => { globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(clock); } static now() { return RealDate.parse(clock); } }; };
setClock();

const u = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const A = '1000000001', A2 = '1000000002', B = '2000000001', PEND = '3000000001', V = '4000000001', HELD = '1000000003';
const users = { a: [u(1), 'a@example.org'], b: [u(2), 'b@example.org'], pend: [u(3), 'p@example.org'], viewer: [u(4), 'viewer@example.org'], viewer2: [u(5), 'viewer2@example.org'],
  admin: [u(6), 'owner@example.org'], staff: [u(7), 'staff@example.org'], patient: [u(8), 'pat@example.org'] };
const LOC = u(11), LOC2 = u(12), ADDED = u(21), HELDID = u(22), BLOC = u(13), PLOC = u(14);
let DB, sent;
function reset() {
  sent = [];
  const place = { city: 'Collierville', state: 'TN', zip: '38017', latitude: 35.05, longitude: -89.66, verified: false };
  DB = { down: {}, before: false,
    provider_profiles: [{ id: u(1), npi: A, org_name: 'Alpha Clinic', address_line: '1 Main Street', ...place, phone: '9015550101', review_status: 'clear', npi_verified: true, taxonomy_code: '207Q00000X' },
      { id: u(2), npi: B, org_name: 'Beta Clinic', address_line: '9 Beta Rd', ...place, review_status: 'clear', npi_verified: true }, { id: u(3), npi: PEND, org_name: 'Pending', address_line: '3 Hold Rd', ...place, review_status: 'pending' },
      { id: u(5), npi: V, org_name: 'Viewer Clinic', address_line: '4 View Rd', ...place, review_status: 'clear' }],
    provider_npis: [{ id: ADDED, account_id: u(1), npi: A2, org_name: 'Alpha North', address_line: '7 North Rd', ...place, review_status: 'clear' }, { id: HELDID, account_id: u(1), npi: HELD, org_name: 'Alpha Held', review_status: 'pending' }],
    provider_locations: [{ id: LOC, provider_id: u(1), label: 'East', address_line: '200 East Ave', ...place }, { id: LOC2, provider_id: u(1), label: 'West', address_line: '300 West Ave', ...place }, { id: BLOC, provider_id: u(2), address_line: '9 Beta Rd', ...place }, { id: PLOC, provider_id: u(3), address_line: '3 Hold Rd', ...place }],
    provider_insurance: [], provider_npi_insurance: [], listing_confirmations: [], audit_log: [] };
}
const db = async (url, opts = {}) => {
  const x = new URL(String(url)), method = opts.method || 'GET', J = (b, status = 200) => ({ ok: status < 300, status, json: async () => b, text: async () => JSON.stringify(b) });
  sent.push({ method, path: x.pathname, body: opts.body });
  if (x.pathname === '/auth/v1/user') { const t = users[String(opts.headers.Authorization).slice(7)]; return t ? J({ id: t[0], email: t[1], user_metadata: { role: 'provider', npi: A } }) : J({}, 401); }
  const t = x.pathname.replace('/rest/v1/', '');
  if (DB.down[t]) { if (DB.down[t] === 'throw') throw new TypeError('network'); return J({}, DB.down[t]); }
  if (!DB[t] || (DB.before && t === 'listing_confirmations')) return J({ code: 'PGRST205' }, 404);
  if (method === 'POST') { const row = JSON.parse(opts.body), at = t === 'listing_confirmations' && DB[t].findIndex(r => r.listing_id === row.listing_id); if (at !== false && at >= 0) DB[t][at] = row; else DB[t].push(row); return J(null, 201); }
  let rows = DB[t].slice();
  for (const [k, v] of x.searchParams) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict'].includes(k)) continue;
    const [, op, val] = v.match(/^(eq|in|gt|not)\.(.*)$/);
    rows = rows.filter(r => op === 'eq' ? String(r[k]) === val : op === 'in' ? val.slice(1, -1).replace(/"/g, '').split(',').includes(r[k]) : op === 'gt' ? r[k] > val : r[k] != null);
  }
  const cols = x.searchParams.get('select').split(',');
  return J(rows.slice(+(x.searchParams.get('offset') || 0)).map(r => Object.fromEntries(cols.map(c => [c, r[c] ?? null]))));
};
globalThis.fetch = db;
const F = require('../v2/netlify/functions/listing-confirm.js'), pub = require('../v2/netlify/functions/providers-public.js');
const call = async (who, body, method = 'POST') => { const r = await F.handler({ httpMethod: method, headers: who ? { authorization: 'Bearer ' + who } : {}, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }); return { status: r.statusCode, body: JSON.parse(r.body) }; };
const publish = async q => { const r = await pub.handler({ httpMethod: 'GET', queryStringParameters: q || { all: '1' }, headers: {} }); return JSON.parse(r.body); };
const kept = () => DB.listing_confirmations;

// ---- the owner, and the date ------------------------------------------------------------
reset();
{ const r = await call('a', { id: u(1) });
  same(r, { status: 200, body: { id: u(1), on: '2026-12-23', due: false } }, 'the owner confirms their own listing, dated today');
  same(kept(), [{ listing_id: u(1), account_id: u(1), npi: A, confirmed_on: '2026-12-23' }], 'only the listing, account, NPI and date are kept');
  ok(DB.audit_log.length === 1 && DB.audit_log[0].action === 'listing_confirmed', 'it is in the audit log'); }
{ for (const extra of [{ on: '2027-01-01' }, { confirmed_on: '2020-01-01' }, { date: 'x' }, { npi: B }]) { const n = kept().length; ok((await call('a', { id: LOC, ...extra })).status === 400 && kept().length === n, 'a date or anything else sent by the browser is refused: ' + Object.keys(extra)); }
  for (const bad of ['', 'x', '[]', 'null', '{}', { id: 5 }, { id: '1' }, { id: u(1) + ',x' }, { id: null }]) ok((await call('a', bad)).status === 400, 'malformed: ' + JSON.stringify(bad)); }
{ clock = '2027-01-15T18:00:00Z'; await call('a', { id: u(1) }); same(kept().map(r => r.confirmed_on), ['2027-01-15'], 'confirming again moves the one date');
  clock = '2026-12-24T03:30:00Z'; same((await call('a', { id: u(1) })).body.on, '2026-12-23', '9:30 PM in Chicago is still the 23rd, not tomorrow'); clock = '2026-12-23T18:00:00Z'; }

// ---- each on its own ----------------------------------------------------------------------
reset();
{ ok((await call('a', { id: LOC })).status === 200 && kept().length === 1 && kept()[0].npi === A, 'one location confirmed');
  let p = (await publish()).providers;
  ok(p[A].confirmed_on === undefined && p[A2].confirmed_on === undefined && p[A].locations.map(l => l.confirmed_on || null).join() === '2026-12-23,', 'only that location shows a date');
  ok((await call('a', { id: ADDED })).status === 200, 'an added NPI confirmed'); p = (await publish()).providers;
  ok(p[A2].confirmed_on === '2026-12-23' && p[A].confirmed_on === undefined && p[B].confirmed_on === undefined, 'the account\'s own NPI is still unconfirmed');
  const g = await call('a', undefined, 'GET'); same(Object.keys(g.body.dates).sort(), [LOC, ADDED].sort(), 'the portal reads its own dates'); same((await call('b', undefined, 'GET')).body.dates, {}, 'and nobody else\'s'); }

// ---- everyone else ------------------------------------------------------------------------
reset();
for (const [who, id, status, what] of [[null, u(1), 401, 'signed out'], ['nobody', u(1), 401, 'an expired session'], ['b', u(1), 403, 'another practice'], ['b', LOC, 403, 'another practice, a location'], ['b', ADDED, 403, 'another practice, an added NPI'],
  ['pend', u(3), 403, 'an owner still under review'], ['pend', PLOC, 403, 'a location of a listing under review'], ['a', HELDID, 403, 'an added NPI under review'], ['a', u(99), 403, 'a listing that does not exist'],
  ['viewer', u(1), 403, 'a read-only account'], ['viewer2', u(5), 403, 'a read-only account that has a listing'], ['admin', u(1), 403, 'the admin, someone else\'s listing'], ['staff', u(1), 403, 'staff'], ['patient', u(1), 403, 'a patient who set their own role to provider']]) {
  const r = await call(who, { id }); ok(r.status === status && !kept().length, what + ': ' + status + ', nothing kept (got ' + r.status + ')');
}
ok((await call('viewer', undefined, 'GET')).body.can_confirm === false && (await call('a', undefined, 'GET')).body.can_confirm === true, 'the portal is told a read-only account cannot confirm');
ok((await call('a', { id: u(1) }, 'DELETE')).status === 405, 'nothing else is accepted');

// ---- 90 days --------------------------------------------------------------------------------
for (const [on, late] of [['2026-09-24', false], ['2026-09-23', true], ['2026-12-23', false], ['2024-01-01', true]]) { reset(); DB.listing_confirmations.push({ listing_id: u(1), account_id: u(1), npi: A, confirmed_on: on });
  const g = await call('a', undefined, 'GET'); ok(g.body.dates[u(1)].due === late && g.body.dates[u(1)].on === on, on + ': due ' + late); ok((await publish()).providers[A].confirmed_on === on, on + ': patients still see the date'); }

// ---- before 067, and failures ---------------------------------------------------------------
{ reset(); const plain = await publish(), one = await publish({ npis: A }); DB.before = true;
  same(await publish(), plain, 'before 067: the public answer is the same, all listings'); same(await publish({ npis: A }), one, 'before 067: and for one');
  ok(!JSON.stringify(plain).includes('confirmed_on') && !JSON.stringify(plain).includes(LOC) && !JSON.stringify(plain).includes(u(1)) && !plain.providers[PEND], 'no date field, no internal id, no listing under review');
  same(await call('a', undefined, 'GET'), { status: 200, body: { ready: false } }, 'before 067: the portal is told to show nothing'); ok((await call('a', { id: u(1) })).status === 503, 'before 067: a press says it is not on yet');
  for (const how of [500, 400, 'throw']) { reset(); DB.down.listing_confirmations = how; same(await publish(), plain, 'dates that do not load (' + how + ') leave listings as they were, still filtered by review'); ok((await call('a', undefined, 'GET')).status === 503, 'and the portal says so, never "not confirmed"'); }
  for (const t of ['provider_profiles', 'provider_npis', 'provider_locations']) { reset(); DB.down[t] = 500; ok((await call('a', { id: u(1) })).status === 503 && !kept().length, t + ' did not load: try again, never "not yours"'); } }
{ reset(); for (const id of [u(1), LOC, ADDED]) await call('a', { id }); const j = JSON.stringify(await publish()); ok(![u(1), LOC, ADDED].some(x => j.includes(x)), 'no internal id is ever published'); }
{ reset(); DB.listing_confirmations.push({ listing_id: u(77), account_id: u(9), npi: A2, confirmed_on: '2026-01-01' }); ok((await publish()).providers[A2].confirmed_on === undefined, 'a former owner\'s date is never shown for the new one'); }

// ---- the migration's text -------------------------------------------------------------------
{ const sql = read('supabase/migrations/067_listing_confirmations.sql').replace(/--.*$/gm, '');
  ok(/create table if not exists/.test(sql) && (sql.match(/create index if not exists/g) || []).length === 2 && !/\bdrop\b|\bdelete from\b|\bupdate public|insert into|create policy|grant [^;]*to (anon|authenticated)/i.test(sql), 'safe to re-run, changes no row, opens nothing to the browser');
  ok(/enable row level security/.test(sql) && /revoke all on public\.listing_confirmations from public, anon, authenticated/.test(sql), 'row level security on, public access revoked'); }

// ---- which date an address gets -------------------------------------------------------------
{ const reg = { address_line: '1 Main Street', zip: '38017', confirmed_on: '2026-12-01', locations: [{ address_line: '1 Main St Ste 2', zip: '38017', confirmed_on: '2026-01-01' }, { address_line: '200 East Ave', zip: '38017', confirmed_on: '2026-11-02' }, { address_line: '300 West Ave Ste 1', zip: '38017', confirmed_on: '2026-10-01' }, { address_line: '300 West Avenue Suite 2', zip: '38017' }] };
  const on = (a, z = '38017') => E.confirmedOn(reg, a, z);
  same([on('1 MAIN ST'), on('200 East Avenue'), on('300 West Ave'), on('5 Other St'), on('200 East Ave', '10027'), on(''), E.confirmedOn(null, 'x', '1')], ['2026-12-01', '2026-11-02', null, null, null, null, null], 'an address shows its own date, or none');
  same([E.longDate('2026-12-23'), E.longDate('2026-03-01'), E.longDate(null), E.longDate('soon'), E.longDate('2026-13-01')], ['December 23, 2026', 'March 1, 2026', null, null, null], 'dates in words'); }

// ---- the public page ------------------------------------------------------------------------
globalThis.Date = RealDate; globalThis.fetch = realFetch;
{ const FAM = '207Q00000X', rows = [listing('1000000001', 'ALPHA', '1 MAIN ST', FAM, 35.05), listing('1000000009', 'NEAR', '5 NEAR RD', FAM, 35.046), listing('1000000010', 'FAR', '6 FAR RD', FAM, 35.09)];
  const reg = more => ({ [A]: { npi: A, registered: true, verified: true, name: 'Alpha Clinic', specialty: 'Family Medicine Physician', taxonomy_code: FAM, address_line: '1 Main Street', zip: '38017', phone: '9015550177', payers: ['Medicare'], locations: [], ...more } });
  const go = async claimed => { const p = await page({ listings: rows, claimed }); await p.form('Primary care / family doctor', '38017', 10, ''); const order = p.$('.results').all('.res').map(c => c.getAttribute('data-npi')); p.location.hash = '#/p/' + A; await settle(); return { order, sheet: p.$('.sheet').textContent, line: p.$('.sheet .confirmed') }; };
  const never = await go(reg()), conf = await go(reg({ confirmed_on: '2026-12-23' })), old = await go(reg({ confirmed_on: '2025-02-03' }));
  ok(!never.line && !/confirmed by/i.test(never.sheet), 'never confirmed: nothing');
  same([conf.line.textContent, old.line.textContent], ['Confirmed by the practice on December 23, 2026', 'Confirmed by the practice on February 3, 2025'], 'the date shows, however old');
  same(I.translate(conf.line.textContent), 'Confirmado por la consulta el 23 de diciembre de 2026', 'in Spanish');
  ok(Array.from({ length: 12 }, (_, i) => E.longDate('2026-' + String(i + 1).padStart(2, '0') + '-05')).every(d => /^Confirmado por la consulta el 5 de [a-z]+ de 2026$/.test(I.translate('Confirmed by the practice on ' + d))), 'every month has Spanish');
  same(conf.order, never.order, 'confirming does not change the order'); same(old.order, never.order, 'nor does an old date'); ok(conf.order.indexOf(A) > 0, 'a nearer unconfirmed practice still comes first');
  const other = await go(reg({ address_line: '88 Elsewhere Rd', confirmed_on: '2026-12-23' })); ok(!other.line, 'a date for another address is not shown on this one');
  const rich = await go(reg({ enhanced: true, confirmed_on: '2026-12-23', locations: [{ address_line: '1 Main Street', zip: '38017', city: 'X', state: 'TN' }, { address_line: '200 East Ave', zip: '38017', city: 'X', state: 'TN' }] }));
  same((rich.sheet.match(/Confirmed by the practice/g) || []).length, 1, 'an enhanced page dates each location, and only the confirmed one');
  ok(/\(901\) 555-0177/.test(conf.sheet) && !/555-0100/.test(conf.sheet), 'patients see the phone the practice gave, the one it confirms, not the registry\'s'); }
{ const src = read('v2/assets/care-search.js'), order = src.slice(src.indexOf('function tierOf')).replace(/\/\/.*/g, ''); ok(/function orderListings/.test(order) && !/confirm/i.test(order), 'the ordering code never reads a confirmed date'); }

// ---- the portal's list of what to confirm ----------------------------------------------------
{ const src = read('v2/assets/portal.js'), lift = name => { const i = src.indexOf('function ' + name + '('); let k = src.indexOf('{', i), d = 0; for (; ; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) break; } return src.slice(i, k + 1); };
  const ctx = vm.createContext({ EnhancedListing: E, titleCase: x => x, S: {} }); for (const n of ['listingName', 'confirmUnits', 'unitWhere']) vm.runInContext(lift(n), ctx);
  const units = (S, added) => { Object.assign(ctx.S, { profile: null, insurance: [], locations: [], confirm: { dates: {} } }, S); ctx.added = added || null; return vm.runInContext('confirmUnits(added)', ctx); };
  const p = { id: u(1), org_name: 'Alpha', address_line: '1 Main Street', zip: '38017', phone: '1', review_status: 'clear' };
  const L = [{ id: LOC, address_line: '1 Main St Ste 4', zip: '38017', phone: '2' }, { id: LOC2, address_line: '300 West Ave', zip: '38017' }];
  same(units({ profile: p, locations: L }).map(x => [x.id, x.kind, x.phone]), [[u(1), 'own', '2'], [LOC2, 'location', '1']], 'one entry per place; the listing\'s own building is not asked twice');
  same(units({ profile: { ...p, review_status: 'pending' }, locations: L }).length, 0, 'nothing to confirm while under review');
  same(units({ profile: p }, { id: ADDED, npi: A2, org_name: 'North', address_line: '7 North Rd', zip: '38017', status: 'live', insurance: ['Aetna'] }).map(x => [x.id, x.ins[0]]), [[ADDED, 'Aetna']], 'an added NPI is its own entry'); same(units({ profile: p }, { id: HELDID, status: 'review' }).length, 0, 'not while it is held');
  ok(['profile', 'provider-npis', 'provider-locations'].every(f => !/listing_confirmations/.test(read('v2/netlify/functions/' + f + '.js'))), 'saving an edit never writes a confirmation'); }
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
