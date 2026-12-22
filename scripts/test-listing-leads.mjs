// Leads per claimed listing (2026-12-22): the browser counter naming a listing,
// track.js writing listing_events only for cleared claimed listings, and
// listing-leads.js giving each physician their own and the admin all of them.
// The fake database below keeps rows, so counts are checked end to end. No network.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
console.error = () => {};

Object.assign(process.env, { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'svc',
  ADMIN_EMAILS: 'owner@example.org', VIEWER_EMAILS: 'viewer@example.org', STAFF_EMAILS: '' });

// ---- a clock the tests can set ---------------------------------------------
const RealDate = Date;
let clock = '2026-12-22T12:00:00Z';
globalThis.Date = class extends RealDate {
  constructor(...a) { if (a.length) super(...a); else super(clock); }
  static now() { return RealDate.parse(clock); }
};

// ---- a fake database that keeps what it is sent ----------------------------
const A = '1000000001', A2 = '1000000002', B = '2000000001', PENDING = '3000000001', BLOCKED = '3000000002', UNCLAIMED = '9000000009';
const users = { tokA: { id: 'aaa', email: 'a@example.org' }, tokB: { id: 'bbb', email: 'b@example.org' }, tokPend: { id: 'ppp', email: 'p@example.org' },
  tokAdmin: { id: 'adm', email: 'owner@example.org' }, tokView: { id: 'vvv', email: 'viewer@example.org' }, tokPat: { id: 'pat', email: 'pat@example.org' } };
let DB, sent;
function reset() {
  sent = [];
  DB = {
    provider_profiles: [
      { id: 'aaa', npi: A, org_name: 'Alpha Clinic', review_status: 'clear', created_at: '2026-01-05T00:00:00Z' },
      { id: 'bbb', npi: B, org_name: null, first_name: 'Bea', last_name: 'Test', review_status: 'clear', created_at: '2026-01-05T00:00:00Z' },
      { id: 'ppp', npi: PENDING, org_name: 'Pending Clinic', review_status: 'pending', created_at: '2026-01-05T00:00:00Z' },
      { id: 'xxx', npi: BLOCKED, org_name: 'Blocked Clinic', review_status: 'blocked', created_at: '2026-01-05T00:00:00Z' }],
    provider_npis: [{ id: 'n1', account_id: 'aaa', npi: A2, org_name: 'Alpha North', review_status: 'clear', created_at: '2026-01-05T00:00:00Z' }],
    patient_profiles: [{ id: 'pat' }],
    listing_events: [], listing_booked: [], site: {}, noTable: false, before065: false, down: {}
  };
}
const put = (npi, event, day, n) => DB.listing_events.push({ npi, event, day, n });
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(String(url)), method = opts.method || 'GET';
  sent.push({ path: u.pathname, search: decodeURIComponent(u.search), method, body: opts.body });
  const J = (b, status = 200) => ({ ok: status < 300, status, json: async () => b, text: async () => JSON.stringify(b) });
  if (u.pathname === '/auth/v1/user') { const t = String(opts.headers.Authorization).replace('Bearer ', ''); return users[t] ? J(users[t]) : J({}, 401); }
  const table = u.pathname.replace('/rest/v1/', '');
  if (DB.down[table] === 'throw') throw new TypeError('network');
  if (DB.down[table]) return J({}, DB.down[table]);
  if ((DB.noTable && /listing_(events|booked)/.test(table)) || (DB.before065 && /listing_booked/.test(table))) return J({ code: 'PGRST205' }, 404);
  if (table === 'rpc/product_events_add') { for (const r of JSON.parse(opts.body).p_rows) DB.site[r.name] = (DB.site[r.name] || 0) + r.n; return J(null, 204); }
  if (table === 'rpc/listing_events_add') {
    const { p_day, p_rows } = JSON.parse(opts.body);
    // One statement, as in Postgres: a row the event check refuses stops the whole batch.
    const takes = ['sheet_open', 'call_tap', 'directions_open'].concat(DB.before065 ? [] : ['booking_link_open']);
    if (p_rows.some(r => !takes.includes(r.event))) return J({ code: '23514', message: 'violates check constraint "listing_events_event_check"' }, 400);
    for (const r of p_rows) {
      const at = DB.listing_events.find(x => x.npi === r.npi && x.event === r.event && x.day === p_day);
      if (at) at.n += r.n; else put(r.npi, r.event, p_day, r.n);
    }
    return J(null, 204);
  }
  if (table === 'rpc/listing_booked_step') {   // 065: 0 to 50, null when nothing changed
    const { p_npi, p_day, p_step } = JSON.parse(opts.body);
    let at = DB.listing_booked.find(x => x.npi === p_npi && x.day === p_day);
    if (p_step === 1 && !at) DB.listing_booked.push(at = { npi: p_npi, day: p_day, n: 0 });
    if (!at || at.n + p_step < 0 || at.n + p_step > 50) return J(null);
    at.n += p_step; return J(at.n);
  }
  if (!Array.isArray(DB[table])) return J({}, 404);
  let rows = DB[table].slice();
  for (const [k, v] of u.searchParams) {
    if (['select', 'order', 'limit', 'offset'].includes(k)) continue;
    const m = v.match(/^(eq|gte|lt|in|not)\.(.*)$/);
    rows = rows.filter(r => m[1] === 'eq' ? String(r[k]) === m[2] : m[1] === 'gte' ? r[k] >= m[2] : m[1] === 'lt' ? r[k] < m[2]
      : m[1] === 'in' ? m[2].slice(1, -1).split(',').includes(r[k]) : r[k] != null);
  }
  const order = (u.searchParams.get('order') || '').split(',').map(o => o.split('.')[0]).filter(Boolean);
  rows.sort((a, b) => { for (const o of order) if (a[o] !== b[o]) return a[o] < b[o] ? -1 : 1; return 0; });
  const off = Number(u.searchParams.get('offset') || 0), lim = Math.min(1000, Number(u.searchParams.get('limit') || 1000));
  return J(rows.slice(off, off + lim));
};

const track = require('../v2/netlify/functions/track.js'), leads = require('../v2/netlify/functions/listing-leads.js');
let ip = 0;
const post = body => track.handler({ httpMethod: 'POST', headers: { 'x-nf-client-connection-ip': '192.0.2.' + (++ip % 250) + ':' + ip }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const step = (name, npi, n = 1) => ({ page: 'app', kind: 'step', name, n, ...(npi ? { npi } : {}) });
const get = async (token, q = {}, method = 'GET') => {
  const r = await leads.handler({ httpMethod: method, headers: token ? { authorization: 'Bearer ' + token } : {}, queryStringParameters: q });
  return { status: r.statusCode, body: JSON.parse(r.body || '{}') };
};
const rowsFor = npi => DB.listing_events.filter(r => r.npi === npi);

// ---- counting --------------------------------------------------------------
reset();
{ const r = await post({ events: [step('sheet_open', A), step('call_tap', A), step('directions_open', A)] });
  ok(r.statusCode === 204 && rowsFor(A).length === 3 && rowsFor(A).every(x => x.n === 1 && x.day === '2026-12-22'), 'each of the three events is counted once for the listing');
  ok(rowsFor(A).every(x => Object.keys(x).sort().join() === 'day,event,n,npi'), 'only NPI, event, day and count are stored');
  ok(DB.site.sheet_open === 1 && DB.site.call_tap === 1 && DB.site.directions_open === 1, 'the site-wide counters still count the same events');
  const rpc = sent.find(s => s.path.endsWith('product_events_add'));
  ok(!rpc.body.includes(A), 'the site-wide table never receives an NPI');
  ok(!sent.some(s => String(s.body).includes('192.0.2')), 'the caller\'s address is never written'); }
{ await post({ events: [step('call_tap', A, 2)] }); await post({ events: [step('call_tap', A), step('call_tap', A)] });
  const c = rowsFor(A).filter(x => x.event === 'call_tap');
  ok(c.length === 1 && c[0].n === 5, 'repeat clicks add to the same row: 1 + 2 + 1 + 1 = 5'); }
{ reset(); await post({ events: [step('call_tap', A, 9999)] }); ok(rowsFor(A)[0].n === 50, 'one send adds at most 50 to a count'); }
{ reset(); await post({ events: [step('call_tap', A), step('call_tap', B), step('call_tap')] });
  ok(rowsFor(A)[0].n === 1 && rowsFor(B)[0].n === 1 && DB.listing_events.length === 2 && DB.site.call_tap === 3, 'listings are kept apart, and a click with no listing counts site-wide only'); }
{ reset(); await post({ events: [step('sheet_open', A2)] }); ok(rowsFor(A2).length === 1, 'an NPI added to an account counts too'); }

// ---- booking link clicks, and a database still without 065 -----------------
const all4 = [step('sheet_open', A, 3), step('call_tap', A, 2), step('directions_open', A), step('booking_link_open', A, 2)];
const kept = npi => rowsFor(npi).map(x => x.event + x.n).sort().join();
{ reset(); const r = await post({ events: all4 });
  ok(r.statusCode === 204 && kept(A) === 'booking_link_open2,call_tap2,directions_open1,sheet_open3', 'a booking link click is counted for the listing beside the others'); }
{ reset(); DB.before065 = true;
  const one = await fetch('https://db.example/rest/v1/rpc/listing_events_add', { method: 'POST', body: JSON.stringify({ p_day: '2026-12-22', p_rows: [{ npi: A, event: 'call_tap', n: 1 }, { npi: A, event: 'booking_link_open', n: 1 }] }) });
  ok(one.status === 400 && !DB.listing_events.length, 'the danger: before 065 one booking row in a shared batch drops the call too');
  const r = await post({ events: all4 });
  ok(r.statusCode === 204 && kept(A) === 'call_tap2,directions_open1,sheet_open3', 'before 065: views, calls and directions are all kept and the send succeeds');
  ok(DB.site.booking_link_open === 2, 'before 065: the booking click still counts site-wide');
  ok(sent.filter(s => s.path.endsWith('listing_events_add')).slice(1).every(s => { const ev = JSON.parse(s.body).p_rows.map(x => x.event); return !ev.includes('booking_link_open') || ev.every(e => e === 'booking_link_open'); }), 'booking clicks never share a batch with the other counts');
  reset(); DB.before065 = true; ok((await post({ events: [step('booking_link_open', A)] })).statusCode === 204 && !DB.listing_events.length, 'before 065: a booking click alone is no error'); }
{ reset(); await post({ events: [step('booking_link_open', UNCLAIMED), step('booking_link_open', PENDING)] }); ok(!DB.listing_events.length && DB.site.booking_link_open === 2, 'booking clicks on unclaimed or pending listings count site-wide only'); }

// ---- claimed and cleared only ----------------------------------------------
for (const [npi, what] of [[UNCLAIMED, 'an unclaimed'], [PENDING, 'a pending'], [BLOCKED, 'a blocked']]) {
  reset(); const r = await post({ events: [step('call_tap', npi)] });
  ok(r.statusCode === 204 && !DB.listing_events.length && DB.site.call_tap === 1, what + ' listing is not counted, the site total is');
}
{ reset(); await post({ events: [step('call_tap', UNCLAIMED), step('call_tap', A)] }); ok(DB.listing_events.length === 1 && rowsFor(A).length === 1, 'a mixed send keeps only the claimed listing'); }
for (const [e, why] of [[step('call_tap', '123'), 'a short NPI'], [{ ...step('call_tap'), npi: 1000000001 }, 'an NPI that is not text'], [step('search_run', A), 'an NPI on another event'],
  [{ page: 'portal', kind: 'step', name: 'market_open', n: 1, npi: A }, 'an NPI on another page'], [step('call_tap', A + '),id.eq.(1'), 'a crafted NPI']]) {
  reset(); ok((await post({ events: [e] })).statusCode === 400 && !sent.length, why + ' refuses the send before any database call');
}

// ---- failures --------------------------------------------------------------
{ reset(); DB.noTable = true; const r = await post({ events: [step('call_tap', A)] });
  ok(r.statusCode === 204 && DB.site.call_tap === 1, 'before migration 064 the send succeeds and the site total still counts'); }
for (const [t, how] of [['rpc/listing_events_add', 500], ['provider_profiles', 500], ['provider_profiles', 'throw'], ['provider_npis', 500]]) {
  reset(); DB.down[t] = how; const r = await post({ events: [step('call_tap', A)] });
  ok(r.statusCode === 503 && DB.site.call_tap === 1 && !DB.listing_events.length, `${t} failing (${how}) is reported, counts nothing for the listing and keeps the site total`);
}
{ reset(); DB.down['rpc/product_events_add'] = 500; const r = await post({ events: [step('call_tap', A)] });
  ok(r.statusCode === 503 && rowsFor(A).length === 1, 'the site counter failing does not lose the listing count'); }

// ---- the browser side ------------------------------------------------------
function browser(nav = {}, extra = {}) {
  const out = [], on = {};
  const w = { navigator: { sendBeacon: (u, b) => { out.push(JSON.parse(b)); return true; }, ...nav }, addEventListener: (k, f) => { on[k] = f; }, ...extra };
  vm.runInNewContext(read('v2/assets/track.js'), { window: w, setTimeout: () => 1, clearTimeout: () => {}, fetch: extra.fetch || (() => Promise.reject(new Error('down'))) });
  return { T: w.Track, out, leave: () => on.pagehide() };
}
{ const b = browser(); b.T.step('app', 'call_tap', A); b.T.step('app', 'call_tap', A); b.T.step('app', 'call_tap', B); b.T.step('app', 'call_tap', null); b.leave();
  const e = b.out[0].events;
  ok(e.length === 3 && e.find(x => x.npi === A).n === 2 && e.find(x => x.npi === B).n === 1 && e.filter(x => !('npi' in x)).length === 1, 'the page sends one count per listing, and none for an unclaimed one');
  reset(); ok((await post(b.out[0])).statusCode === 204 && rowsFor(A)[0].n === 2 && DB.site.call_tap === 4, 'what the page sends is what the server stores'); }
{ const b = browser(); b.T.step('app', 'search_run', A); b.T.step('app', 'call_tap', 'campus-1'); b.leave();
  ok(b.out[0].events.length === 2 && b.out[0].events.every(e => !('npi' in e)), 'an NPI that may not be sent is dropped, the event still counts'); }
for (const [nav, extra, why] of [[{ doNotTrack: '1' }, {}, 'Do Not Track'], [{}, { doNotTrack: '1' }, 'Do Not Track on the window'], [{ globalPrivacyControl: true }, {}, 'Global Privacy Control']]) {
  const b = browser(nav, extra); b.T.step('app', 'call_tap', A); b.T.step('app', 'sheet_open', A); b.T.step('app', 'booking_link_open', A); b.leave(); ok(!b.out.length, why + ' sends nothing');
}
{ let threw = false; const b = browser({ sendBeacon: () => { throw new Error('blocked'); } }, { fetch: () => { throw new Error('blocked'); } });
  try { b.T.step('app', 'call_tap', A); b.leave(); } catch { threw = true; } ok(!threw, 'a browser that blocks the counter gets no error'); }

// ---- the patient page ------------------------------------------------------
const app = read('v2/assets/patient.js');
{ const line = app.match(/function track\(kind, name, npi\) .*/)[0], lead = app.match(/function leadNpi\(p\) .*/)[0];
  const run = (win, expr) => vm.runInNewContext(`${line}\n${lead}\n${expr}`, { window: win });
  let threw = false; try { run({}, "track('step','call_tap','1')"); run({ Track: { step() { throw new Error('x'); } } }, "track('step','call_tap','1')"); } catch { threw = true; }
  ok(!threw, 'the page\'s counter never throws, with the script missing or broken');
  ok(run({}, `leadNpi({ npi: '${A}', registered: true })`) === A && run({}, `leadNpi({ npi: '${A}' })`) === null && run({}, 'leadNpi(null)') === null, 'only a claimed listing is named'); }
{ const tels = app.split('\n').filter(l => /href: telHref\(/.test(l)); ok(tels.length >= 6 && tels.every(l => /data-lead-npi/.test(l)), 'every listing phone link carries its listing'); }
ok(!/preventDefault/.test(app.slice(app.indexOf('Counters (UX plan 3.1)'), app.indexOf("$('#acctBtn')"))) && !/preventDefault/.test(app.match(/href: directionsHref\(p\).*/)[0]), 'counting never holds back a phone or directions link');

// ---- date boundaries -------------------------------------------------------
{ reset(); clock = '2026-12-21T23:59:59.999Z'; await post({ events: [step('call_tap', A)] }); clock = '2026-12-22T00:00:00.000Z'; await post({ events: [step('call_tap', A)] });
  ok(rowsFor(A).map(r => r.day).join() === '2026-12-21,2026-12-22' && rowsFor(A).every(r => r.n === 1), 'clicks either side of midnight UTC are two days'); clock = '2026-12-22T12:00:00Z'; }
{ const p = leads._periodsFor('2026-12-22');
  ok(p.d7.from === '2026-12-15' && p.d7.to === '2026-12-21' && p.d7.prev_from === '2026-12-08' && p.d7.prev_to === '2026-12-14', '7 days end yesterday and the previous 7 end the day before they start');
  ok(p.d30.from === '2026-11-22' && p.d30.prev_from === '2026-10-23' && p.d30.prev_to === '2026-11-21', '30 days and the previous 30');
  const l = leads._periodsFor('2028-03-01'); ok(l.d7.to === '2028-02-29' && l.d7.from === '2028-02-23', 'a leap day');
  const y = leads._periodsFor('2027-01-03'); ok(y.d7.from === '2026-12-27', 'a year end'); }
{ reset(); put(B, 'call_tap', '2026-10-01', 1);   // counting began long before
  for (const [day, n] of [['2026-12-22', 1000], ['2026-12-21', 1], ['2026-12-15', 2], ['2026-12-14', 4], ['2026-12-08', 8], ['2026-12-07', 16], ['2026-11-22', 32], ['2026-11-21', 64], ['2026-10-23', 128], ['2026-10-22', 256]]) put(A, 'call_tap', day, n);
  const { body: d } = await get('tokA');
  ok(d.totals.d7.call_tap === 3 && d.totals.d7_prev.call_tap === 12, 'the 7-day edges: both ends in, today and the day before out');
  ok(d.totals.d30.call_tap === 63 && d.totals.d30_prev.call_tap === 192, 'the 30-day edges');
  ok(d.daily.reduce((s, r) => s + r.call_tap, 0) === 63, 'the daily rows behind the CSV add up to the 30-day total'); }

// ---- no earlier period is not zero -----------------------------------------
{ reset(); put(A, 'call_tap', '2026-12-10', 3); put(A, 'call_tap', '2026-12-20', 2);
  const { body: d } = await get('tokA');
  ok(d.since === '2026-12-10' && d.totals.d7.call_tap === 2 && d.totals.d7_prev === null && d.totals.d30_prev === null && d.periods.d7.complete && !d.periods.d30.complete, 'a period from before counting began is null, never 0'); }
{ reset(); put(B, 'call_tap', '2026-10-01', 1); put(A, 'call_tap', '2026-10-30', 9); DB.provider_profiles[0].created_at = '2026-12-16T09:00:00Z'; DB.provider_npis = [];
  put(A, 'call_tap', '2026-12-18', 2); const { body: d } = await get('tokA');
  ok(d.since === '2026-12-16' && d.totals.d30.call_tap === 2 && d.totals.d30_prev === null, 'a new owner never sees counts from before they claimed the listing'); }
{ reset(); const { status, body: d } = await get('tokA'); ok(status === 200 && d.available && d.since === null && d.totals.d7_prev === null, 'an empty table reads as not started'); }

// ---- who sees what ---------------------------------------------------------
reset(); put(A, 'call_tap', '2026-12-20', 5); put(A2, 'sheet_open', '2026-12-20', 7); put(B, 'call_tap', '2026-12-20', 11); put(PENDING, 'call_tap', '2026-12-20', 13);
{ const { body: d } = await get('tokA');
  ok(d.scope === 'own' && d.listings.map(l => l.npi).join() === A + ',' + A2 && d.totals.d7.call_tap === 5 && d.totals.d7.sheet_open === 7, 'a physician gets their own listings, added NPIs included');
  ok(!JSON.stringify(d).includes(B), 'and nothing about another physician'); }
{ const r = await get('tokA', { npi: B }); ok(r.status === 403 && !JSON.stringify(r.body).includes('11') && !sent.some(s => /listing_events/.test(s.path) && s.search.includes(B)), 'asking for another physician\'s listing is refused and never read'); }
{ const r = await get('tokB', { npi: A2 }); ok(r.status === 403, 'nor an NPI added to someone else\'s account'); }
{ const r = await get('tokA', { npi: UNCLAIMED }); ok(r.status === 403, 'an unclaimed listing gets the same refusal'); }
{ const { body: d } = await get('tokA', { npi: A2 }); ok(d.listings.length === 1 && d.totals.d7.sheet_open === 7 && d.totals.d7.call_tap === 0, 'their own listing can be asked for alone'); }
{ const { body: d } = await get('tokB'); ok(d.listings.length === 1 && d.listings[0].name === 'Bea Test' && d.totals.d7.call_tap === 11, 'the other physician sees theirs'); }
{ const { body: d } = await get('tokPend'); ok(d.listings.length === 0 && d.totals.d7.call_tap === 0, 'a listing under review has no leads to show'); }
{ const { body: d } = await get('tokAdmin'); ok(d.scope === 'all' && d.listings.length === 3 && d.totals.d7.call_tap === 16 && d.listings.find(l => l.npi === B).d7.call_tap === 11, 'the admin sees every cleared claimed listing, not the pending or blocked ones'); }
ok((await get()).status === 401 && (await get('nope')).status === 401, 'signed out is 401');
ok((await get('tokPat')).status === 403 && (await get('tokView')).status === 403, 'a patient and a viewer are 403');
ok((await get('tokA', { npi: 'x' })).status === 400 && (await get('tokA', {}, 'POST')).status === 405, 'a bad NPI is 400, a write is 405');

// ---- booking clicks and booked counts in the read --------------------------
const book = (npi, day, n) => DB.listing_booked.push({ npi, day, n });
{ reset(); DB.before065 = true; put(A, 'call_tap', '2026-10-01', 1); put(A, 'call_tap', '2026-12-20', 5); const { status, body: d } = await get('tokA');
  ok(status === 200 && d.totals.d7.call_tap === 5 && d.totals.d7.booking_link_open === null && d.totals.d7.booked === null && d.booking.ready === false && d.booked.ready === false, 'before 065 the card still loads; booking clicks are not counted yet, not 0, and the booked button is off'); }
{ reset(); put(A, 'call_tap', '2026-10-01', 1); put(A, 'booking_link_open', '2026-12-10', 1); put(A, 'booking_link_open', '2026-12-20', 4);
  book(A, '2026-12-18', 2); book(A, '2026-12-22', 3); book(B, '2026-12-20', 9); book(B, '2026-12-22', 7);
  const { body: d } = await get('tokA');
  ok(d.totals.d7.booking_link_open === 4 && d.totals.d30.booking_link_open === 5 && d.totals.d7_prev.call_tap === 0 && d.totals.d7_prev.booking_link_open === null, 'booking clicks have their own first day: no earlier period is claimed for them');
  ok(d.totals.d7.booked === 2 && d.totals.d30.booked === 2 && d.booked.today[A] === 3 && d.booked.day === '2026-12-22' && d.booked.can_edit === true, 'booked totals end yesterday and today is given apart');
  ok(!JSON.stringify(d.booked).includes(B) && d.listings.find(l => l.npi === A).d30.booked === 2, 'and never another practice\'s');
  const ad = (await get('tokAdmin')).body; ok(ad.totals.d7.booked === 11 && ad.booked.can_edit === false && ad.listings.find(l => l.npi === B).d30.booked === 9 && ad.totals.d7.booking_link_open === 4, 'the admin sees every practice\'s counts, read only'); }
{ reset(); put(A, 'call_tap', '2026-10-01', 1); book(A, '2026-12-18', 5); DB.provider_profiles[0].created_at = '2026-12-20T00:00:00Z'; DB.provider_npis = []; const { body: d } = await get('tokA'); ok(d.totals.d7.booked === 0, 'a new owner never sees booked counts from before they claimed the listing'); }
{ reset(); DB.down.listing_booked = 500; ok((await get('tokA')).status === 503, 'a failed booked read is 503, never none booked'); }

// ---- +1 booked and undo ----------------------------------------------------
const booked = require('../v2/netlify/functions/booked-count.js');
const press = async (token, body, method = 'POST') => { const r = await booked.handler({ httpMethod: method, headers: token ? { authorization: 'Bearer ' + token } : {}, body: typeof body === 'string' ? body : JSON.stringify(body) }); return { status: r.statusCode, body: JSON.parse(r.body || '{}') }; };
const add = npi => ({ npi, action: 'add' }), undo = npi => ({ npi, action: 'undo' });
{ reset(); const a = await press('tokA', add(A)), b = await press('tokA', add(A)), c = await press('tokA', undo(A));
  ok(a.body.n === 1 && b.body.n === 2 && c.body.n === 1 && c.body.day === '2026-12-22', 'add, add, undo: 1, 2, 1');
  const w = JSON.parse(sent.filter(s => s.path.endsWith('listing_booked_step'))[0].body);
  ok(Object.keys(w).sort().join() === 'p_day,p_npi,p_step' && w.p_day === '2026-12-22', 'only the NPI, the day and the step reach the database');
  ok((await press('tokA', add(A2))).body.n === 1, 'an NPI added to the account can be counted too'); }
{ reset(); const r = await press('tokA', undo(A)); ok(r.status === 409 && !DB.listing_booked.length, 'undo with nothing today: refused, never below 0');
  book(A, '2026-12-21', 4); ok((await press('tokA', undo(A))).status === 409 && DB.listing_booked[0].n === 4, 'undo never reaches into yesterday');
  let r2; for (let i = 0; i < 51; i++) r2 = await press('tokA', add(A)); ok(r2.status === 409 && DB.listing_booked.find(x => x.day === '2026-12-22').n === 50, 'the 51st in a day is refused'); }
for (const [tok, npi, status, who] of [['tokB', A, 403, 'another practice'], ['tokB', A2, 403, 'another practice, for an added NPI'], ['tokPend', PENDING, 403, 'a practice under review'], ['tokA', UNCLAIMED, 403, 'an unclaimed listing'],
  ['tokAdmin', A, 403, 'the admin'], ['tokView', A, 403, 'a viewer'], ['tokPat', A, 403, 'a patient'], [null, A, 401, 'signed out'], ['nope', A, 401, 'a bad token']]) {
  reset(); book(A, '2026-12-22', 2); const x = await press(tok, add(npi)), y = await press(tok, undo(npi));
  ok(x.status === status && y.status === status && !sent.some(s => s.path.endsWith('listing_booked_step')), who + ' can neither add nor undo');
}
{ reset(); DB.provider_profiles.push({ id: 'adm', npi: '7000000001', org_name: 'Own', review_status: 'clear', created_at: '2026-01-01T00:00:00Z' }, { id: 'vvv', npi: '7000000002', org_name: 'Own', review_status: 'clear', created_at: '2026-01-01T00:00:00Z' });
  ok((await press('tokAdmin', add('7000000001'))).status === 403 && (await press('tokView', add('7000000002'))).status === 403 && (await get('tokView')).body.booked.can_edit === false, 'the admin and a viewer stay read only even with a listing of their own'); }
for (const [b, why] of [[{ ...add(A), name: 'x' }, 'a name'], [{ ...add(A), note: 'x' }, 'a note'], [{ ...add(A), day: '2026-12-01' }, 'a day'], [{ ...add(A), n: 5 }, 'a number'], [{ npi: A }, 'no action'], [{ npi: A, action: 'constructor' }, 'an odd action'], [{ npi: 1000000001, action: 'add' }, 'an NPI that is not text'], ['[]', 'a list'], ['', 'an empty body']]) {
  reset(); ok((await press('tokA', b)).status === 400 && !DB.listing_booked.length, why + ' in the request is refused, nothing is stored');
}
{ reset(); ok((await press('tokA', add(A), 'GET')).status === 405, 'a read is 405');
  DB.before065 = true; const r = await press('tokA', add(A)); ok(r.status === 503 && /not switched on/.test(r.body.error), 'before 065 a press is told so');
  for (const [t, how] of [['provider_profiles', 500], ['provider_npis', 500], ['provider_profiles', 'throw'], ['rpc/listing_booked_step', 500]]) { reset(); DB.down[t] = how; const x = await press('tokA', add(A)); ok(x.status === 503 && !DB.listing_booked.length, `${t} failing (${how}) is 503, never "not yours"`); } }

// ---- reading: missing table, failures, long answers ------------------------
{ reset(); DB.noTable = true; const r = await get('tokA'); ok(r.status === 200 && r.body.available === false && !r.body.totals, 'before migration 064 the card is told so, with no zeros'); }
{ reset(); DB.down.listing_events = 500; const r = await get('tokA'); ok(r.status === 503 && !r.body.totals, 'a failed read is 503, never no leads'); }
{ reset(); DB.down.provider_npis = 500; ok((await get('tokA')).status === 503, 'a failed listing lookup is 503, never fewer listings'); }
{ reset(); DB.provider_profiles = []; for (let i = 0; i < 40; i++) { const npi = String(4000000000 + i); DB.provider_profiles.push({ id: 'z' + i, npi, org_name: 'P' + i, review_status: 'clear', created_at: '2026-01-01T00:00:00Z' });
    for (let d = 1; d <= 30; d++) for (const e of ['sheet_open', 'call_tap', 'directions_open']) put(npi, e, new RealDate(RealDate.parse('2026-12-22') - d * 864e5).toISOString().slice(0, 10), 1); }
  const { body: d } = await get('tokAdmin'); ok(d.totals.d30.call_tap === 1200 && d.totals.d30.directions_open === 1200, '3,600 rows are read past the 1,000-row limit'); }

// ---- callbacks stay out, whatever the switch says --------------------------
for (const v of [undefined, 'true']) { if (v) process.env.CALLBACK_REQUESTS_ENABLED = v; else delete process.env.CALLBACK_REQUESTS_ENABLED;
  reset(); const r = await get('tokA'); ok(!sent.some(s => /callback/.test(s.path)) && !/callback/i.test(JSON.stringify(r.body)), `callback requests are not in the leads (${v || 'off'})`); }

// ---- the card --------------------------------------------------------------
const portal = read('v2/assets/portal.js');
{ const part = portal.slice(portal.indexOf('var LEAD_LABELS'), portal.indexOf('function leadsCard()'));
  const cell = portal.slice(portal.indexOf('function csvCell(v)'), portal.indexOf('function competitionCsv(c)'));
  const box = {}; vm.runInNewContext(part + cell + '; out.csv = leadsCsv; out.change = leadChange; out.labels = LEAD_LABELS;', { out: box, Date: RealDate, listingName: () => 'Demo' });
  ok(box.labels.map(l => l[1]).join() === 'Profile views,Call clicks,Directions clicks,Booking link clicks', 'the four labels');
  ok(box.change(5, null) === 'No earlier period yet' && box.change(5, 3) === 'Up 2 from 3' && box.change(1, 3) === 'Down 2 from 3' && box.change(3, 3) === 'Same as before (3)' && box.change(2, 0) === 'Up 2 from 0', 'the change in words');
  reset(); DB.provider_profiles[0].org_name = '=Alpha, "Clinic"'; put(A, 'call_tap', '2026-12-19', 4); put(A, 'sheet_open', '2026-12-21', 6);
  DB.before065 = true; const { body: d } = await get('tokA'), lines = box.csv(d).trim().split('\r\n');
  ok(lines[0] === 'Date (UTC),NPI,Listing,Profile views,Call clicks,Directions clicks,Booking link clicks' && lines.length === 7, 'CSV: a header, then both listings for the 3 days counted, zeros included');
  ok(lines[1] === `2026-12-19,${A},"'=Alpha, ""Clinic""",0,4,0,`, 'CSV: quoted, a name a spreadsheet would run is made text, and booking clicks not counted yet are empty, not 0');
  DB.before065 = false; put(A, 'booking_link_open', '2026-12-20', 2); DB.listing_booked.push({ npi: A, day: '2026-12-21', n: 3 });
  const { body: d2 } = await get('tokA'), l2 = box.csv(d2).trim().split('\r\n').filter(l => l.includes(A));
  ok(box.csv(d2).startsWith('Date (UTC),NPI,Listing,Profile views,Call clicks,Directions clicks,Booking link clicks,Booked (counted by the practice)\r\n') &&
    l2[0].endsWith(',0,4,0,,') && l2[1].endsWith(',0,0,0,2,') && l2[2].endsWith(',6,0,0,0,3'), 'CSV: both booking columns, each empty before its first day');
  ok(!/book(ed|ings)/i.test(box.labels.find(l => l[0] === 'booking_link_open')[1]), 'a click is never labelled a booking');
  const demo = vm.runInNewContext(part + cell + '; [demoLeads(), leadsCsv(demoLeads())]', { Date: RealDate, listingName: () => 'Demo' });
  ok(demo[0].demo && demo[0].booked.can_edit === false && ['sheet_open', 'call_tap', 'directions_open', 'booking_link_open', 'booked'].every(k => demo[0].daily.reduce((s, r) => s + r[k], 0) === demo[0].totals.d30[k] && demo[0].totals.d30[k] > 0) && demo[1].split('\r\n').length === 32, 'the demo: invented, read only, and its days add up to its totals'); }
{ const ctl = portal.slice(portal.indexOf('function bookedControl(d)'), portal.indexOf('function paintLeads('));
  ok(/Counted by your practice\. Don\\'t enter patient details\./.test(ctl) && !/h\('(input|textarea)'|contenteditable/.test(ctl), 'the booked box says whose count it is and has no text box');
  ok(/if \(!b \|\| !b\.ready \|\| !\(b\.can_edit \|\| d\.demo\)/.test(ctl), 'and is hidden before 065 and for the admin');
  ok(/body: \{ npi: forNpi, action: action \} \}/.test(ctl), 'the page sends only the listing and the press'); }
ok(/does not prove that a call connected/.test(portal) && /Some visitors are not counted/.test(portal), 'the card says what the counts cannot show');

// ---- the migration ---------------------------------------------------------
{ const mig = read('supabase/migrations/064_listing_events.sql'), sql = mig.replace(/--.*$/gm, '');
  ok(/enable row level security/.test(sql) && /revoke all on public\.listing_events from anon, authenticated/.test(sql) && !/create policy/i.test(sql), '064: RLS on, no policies, no public grants');
  ok(/revoke all on function public\.listing_events_add\(date, jsonb\) from public, anon, authenticated/.test(sql), '064: only the service role may add counts');
  const Track = require('../v2/assets/track.js'); const mig65 = read('supabase/migrations/065_booking_counts.sql'), sql65 = mig65.replace(/--.*$/gm, '');
  ok(sql65.includes("event in ('" + Track.LISTING_EVENTS.join("', '") + "')"), '065: the table takes exactly the events the page names');
  ok(/enable row level security/.test(sql65) && /revoke all on public\.listing_booked from public, anon, authenticated/.test(sql65) && !/create policy/i.test(sql65) && !/to (anon|authenticated)/.test(sql65) && /revoke all on function public\.listing_booked_step\(text, date, integer\) from public, anon, authenticated/.test(sql65), '065: RLS on, no policies, no public or signed-in access');
  ok(sql65.match(/listing_booked \(([\s\S]*?)\n\);/)[1].trim().split('\n').map(l => l.trim().split(/\s+/)[0]).join() === 'npi,day,n,primary' && /n between 0 and 50/.test(sql65), '065: only an NPI, a day and a count from 0 to 50');
  ok(/drop constraint if exists listing_events_event_check/.test(sql65) && /create table if not exists/.test(sql65) && /create or replace function/.test(sql65) && !/drop table|truncate|delete from/i.test(sql65), '065: safe to run twice, removes no counts');
  ok(/065_booking_counts\.sql/.test(read('.github/workflows/apply-migration.yml')), '065 can be chosen in the apply-migration job');
  ok(!/\b(user_id|ip|session|zip|timestamptz|created_at)\b/i.test(sql), '064: no column for a person or a time of day');
  ok(/064_listing_events\.sql/.test(read('.github/workflows/apply-migration.yml')), '064 can be chosen in the apply-migration job'); }

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
