// listing-leads.js
// Leads ProviderPulse sent to claimed listings (2026-12-22, for the physician
// pilot): the read side of listing_events (migration 064), which track.js
// writes. Four counts per listing and UTC day: profile views, call clicks,
// directions clicks and booking link clicks (a click, never a booking). Callback
// requests are not included. Beside them, what the practice itself recorded:
// patients who booked (listing_booked, 065, written by booked-count.js).
//
// Whose listings is decided here, never from the request: a practice account
// gets its own cleared listings (provider_profiles, provider_npis), the admin
// (ADMIN_EMAILS) every cleared claimed listing, everyone else 403.
//
// GET [?npi=] -> {available, scope: 'own'|'all', since, periods, totals,
//                 listings: [{npi, name, since, d7, d30}], daily: [...],
//                 booking: {ready, since}, booked: {ready, since, day, today, max, can_edit}}
//   ?npi= narrows to one listing; one that is not the caller's is 403.
//   Periods are whole UTC days ending yesterday, so a part day is never set
//   against a full one. A previous period that counting does not fully cover
//   is null, never 0.
//   booking_link_open is null wherever booking clicks were not counted yet;
//   booking.ready and booked.ready are false until 065 is applied. `booked` in
//   the totals, listings and daily rows is what practices recorded.
//   available: false = the table is not there yet. A failed read is 503.
//
// Env: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, ADMIN_EMAILS

const { getUser, isAdmin, isViewer, accountRole } = require('./lib/auth.js');
const Track = require('../../assets/track.js');

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store'
};
const reply = (status, body) => ({ statusCode: status, headers: CORS, body: JSON.stringify(body) });

const EVENTS = Track.LISTING_EVENTS;
const BOOKING = 'booking_link_open';
const MAX_BOOKED = 50;    // a day, as in booked-count.js and 065
const PAGE = 1000;        // PostgREST never returns more in one answer
const MAX_PAGES = 200;

const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const zero = () => EVENTS.reduce((o, e) => { o[e] = 0; return o; }, { booked: 0 });

// The current and previous 7 and 30 days, ending yesterday.
function periodsFor(today) {
  const to = addDays(today, -1);
  const make = n => ({ from: addDays(to, 1 - n), to, prev_from: addDays(to, 1 - 2 * n), prev_to: addDays(to, -n) });
  return { d7: make(7), d30: make(30) };
}

// listings: [{npi, name, created}]; rows: [{npi, event, day, n}]; first: the
// first day anything was counted, or null. extra: {firstBooking: the first day a
// booking click was counted, or null; bookedRows: [{npi, day, n}], or null
// before 065; firstBooked; canEdit}. Exported for the tests.
function summarise(listings, rows, first, today, scope, extra = {}) {
  const periods = periodsFor(today);
  const later = (a, b) => (!a || !b ? a || b || null : a > b ? a : b);
  const byNpi = new Map(listings.map(l => [l.npi, { npi: l.npi, name: l.name, since: first ? later(first, l.created) : null, d7: zero(), d30: zero() }]));
  const sums = { d7: zero(), d7_prev: zero(), d30: zero(), d30_prev: zero() };
  const daily = new Map(), todays = {};
  const claimed = new Map(listings.map(l => [l.npi, l.created]));
  const bookedRows = (extra.bookedRows || []).map(r => ({ npi: r.npi, day: r.day, n: r.n, event: 'booked' }));
  for (const r of rows.concat(bookedRows)) {
    const l = byNpi.get(String(r.npi).trim());
    // Counts from before this account claimed the NPI belong to someone else.
    const from = l && (r.event === 'booked' ? claimed.get(l.npi) : l.since);
    if (!l || !(r.event === 'booked' || EVENTS.includes(r.event)) || (from && r.day < from)) continue;
    const n = Number(r.n) || 0;
    if (r.day === today) { if (r.event === 'booked') todays[l.npi] = n; continue; }
    for (const k of ['d7', 'd30']) {
      const p = periods[k];
      if (r.day >= p.from && r.day <= p.to) { l[k][r.event] += n; sums[k][r.event] += n; }
      else if (r.day >= p.prev_from && r.day <= p.prev_to) sums[k + '_prev'][r.event] += n;
    }
    if (r.day >= periods.d30.from && r.day <= periods.d30.to) {
      const key = l.npi + '|' + r.day;
      if (!daily.has(key)) daily.set(key, { npi: l.npi, day: r.day, ...zero() });
      daily.get(key)[r.event] += n;
    }
  }
  const out = [...byNpi.values()];
  const since = out.map(l => l.since).filter(Boolean).sort()[0] || null;
  // The day counting began is a part day, so a period is covered only after it.
  for (const p of Object.values(periods)) {
    p.complete = !!since && since < p.from;
    p.prev_complete = !!since && since < p.prev_from;
  }
  // Booking clicks (065) and booked counts start later than the rest, so each
  // has its own first day. Not counted yet is null, never 0.
  const started = day => (day ? later(day, listings.map(l => l.created).filter(Boolean).sort()[0]) : null);
  const booking = { ready: !!extra.bookedRows, since: started(extra.firstBooking) };
  const booked = { ready: !!extra.bookedRows, since: started(extra.firstBooked), day: today, today: todays, max: MAX_BOOKED, can_edit: !!extra.canEdit };
  const prev = k => {
    if (!periods[k].prev_complete) return null;
    const covered = b => !!b.since && b.since < periods[k].prev_from;
    return { ...sums[k + '_prev'], [BOOKING]: covered(booking) ? sums[k + '_prev'][BOOKING] : null, booked: covered(booked) ? sums[k + '_prev'].booked : null };
  };
  const known = (o, to) => ({ ...o, [BOOKING]: booking.since && booking.since <= to ? o[BOOKING] : null, booked: booked.ready ? o.booked : null });
  const both = l => ({ ...l, d7: known(l.d7, periods.d7.to), d30: known(l.d30, periods.d30.to) });
  return {
    available: true, scope, since, periods, booking, booked,
    totals: { d7: known(sums.d7, periods.d7.to), d7_prev: prev('d7'), d30: known(sums.d30, periods.d30.to), d30_prev: prev('d30') },
    listings: out.map(both),
    daily: [...daily.values()].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.npi < b.npi ? -1 : 1)).map(r => known(r, r.day))
  };
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: CORS, body: '' };
  if (event.httpMethod !== 'GET') return reply(405, { error: 'GET only' });
  const env = process.env;
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return reply(503, { error: 'Not configured' });

  const user = await getUser(env, event);
  if (!user) return reply(401, { error: 'Sign in again.' });
  const all = isAdmin(env, user);
  if (!all) {
    const role = await accountRole(env, user);
    if (role === null) return reply(503, { error: 'Could not check your account. Try again.' });
    if (role !== 'provider') return reply(403, { error: 'Only a practice account can see its leads.' });
  }
  const only = String((event.queryStringParameters || {}).npi || '').trim();
  if (only && !/^\d{10}$/.test(only)) return reply(400, { error: 'npi must be 10 digits' });

  const headers = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` };
  // Every row, or a throw: a short answer must never read as fewer leads.
  const readAll = async path => {
    const rows = [];
    for (let i = 0; i < MAX_PAGES; i++) {
      const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}&limit=${PAGE}&offset=${i * PAGE}`, { headers, signal: AbortSignal.timeout(6000) });
      if (!res.ok) { const e = new Error('HTTP ' + res.status); e.status = res.status; throw e; }
      const batch = await res.json();
      if (!Array.isArray(batch)) throw new Error('not a list');
      rows.push(...batch);
      if (batch.length < PAGE) return rows;
    }
    throw new Error('too many rows');
  };
  const missing = e => { if (e.status === 404) return null; throw e; };

  try {
    const id = encodeURIComponent(user.id);
    const cols = 'npi,org_name,first_name,last_name,created_at&review_status=eq.clear&npi=not.is.null&order=npi';
    const [own, added] = await Promise.all([
      readAll(`provider_profiles?select=${cols}${all ? '' : '&id=eq.' + id}`),
      readAll(`provider_npis?select=${cols}${all ? '' : '&account_id=eq.' + id}`).catch(missing)   // null before 044
    ]);
    let listings = own.concat(added || []).map(r => ({
      npi: String(r.npi).trim(),
      name: r.org_name || [r.first_name, r.last_name].filter(Boolean).join(' ') || 'NPI ' + String(r.npi).trim(),
      created: r.created_at ? String(r.created_at).slice(0, 10) : null
    }));
    if (only) {
      listings = listings.filter(l => l.npi === only);
      if (!listings.length) return all ? reply(404, { error: 'No live claimed listing has that NPI.' }) : reply(403, { error: 'That listing is not on your account.' });
    }

    const today = new Date().toISOString().slice(0, 10);
    const scope = all ? 'all' : 'own';
    const from = periodsFor(today).d30.prev_from;
    // The first day in a table; undefined when the table is not there yet.
    const firstDay = async q => {
      const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${q}&order=day.asc&limit=1`, { headers, signal: AbortSignal.timeout(6000) });
      if (res.status === 404) return undefined;
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const found = await res.json();
      return found[0] ? found[0].day : null;
    };
    const filter = all && !only ? '' : `&npi=in.(${listings.map(l => l.npi).join(',')})`;
    const [first, firstBooking, firstBooked] = await Promise.all([
      firstDay('listing_events?select=day'), firstDay(`listing_events?select=day&event=eq.${BOOKING}`),
      firstDay(`listing_booked?select=day${listings.length ? filter : ''}`)
    ]);
    if (first === undefined) return reply(200, { available: false, scope });
    const rows = first && listings.length
      ? await readAll(`listing_events?select=npi,event,day,n&day=gte.${from}&day=lt.${today}${filter}&order=npi,day,event`) : [];
    // Today's row is read too: the button's count and its undo are for today.
    const bookedRows = firstBooked === undefined ? null : firstBooked && listings.length
      ? await readAll(`listing_booked?select=npi,day,n&day=gte.${from}${filter}&order=npi,day`) : [];
    return reply(200, summarise(listings, rows, first, today, scope,
      { firstBooking, firstBooked: (listings.length && firstBooked) || null, bookedRows, canEdit: !all && !isViewer(env, user) }));
  } catch (e) {
    console.error('[listing-leads] read failed: ' + (e.message || e.name || 'error'));
    return reply(503, { error: 'Your leads did not load. Try again.' });
  }
};

exports._summarise = summarise;
exports._periodsFor = periodsFor;
