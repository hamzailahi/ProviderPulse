// track.js
// Public. Privacy-safe product counters (2026-12-15, UX plan 3.1, the user's
// go-ahead). The browser (assets/track.js) sends counts of named events; this
// adds them to product_events (migration 063): one row per day, page, kind and
// name. Only names on the fixed list in assets/track.js are accepted, so no
// caller can write text. Nothing about the caller is stored: no user, no
// session, no IP. The address is used only in memory to cap how much one
// caller can add per warm instance, and is never written or logged.
//
// Per listing (2026-12-22, migrations 064 and 065): sheet_open, call_tap,
// directions_open and booking_link_open may carry the listing's NPI. Those are also added to
// listing_events, one row per NPI, event and day, but only for a listing that
// is claimed and cleared, checked here. The two counts are separate: a problem
// with the listing one never loses the site one, and before 064 is applied it
// is simply skipped. booking_link_open goes in a call of its own: until 065 is
// applied the table refuses it, and a refused row takes its whole batch along.
//
// POST {events: [{page, kind, name, n, npi?}]} -> 204 | 400 | 429 | 503
//   sendBeacon posts text/plain, so the body is parsed whatever its type.
//
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

const Track = require('../../assets/track.js');

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json'
};
const PER_HOUR = 600;                 // counted events from one caller per warm instance

const seen = new Map();               // caller -> [[time, n]]
function throttled(caller, n, now) {
  if (seen.size > 5000) for (const [k, v] of seen) if (!v.some(([t]) => now - t < 3600000)) seen.delete(k);
  const list = (seen.get(caller) || []).filter(([t]) => now - t < 3600000);
  const used = list.reduce((s, [, k]) => s + k, 0);
  if (used + n > PER_HOUR) { seen.set(caller, list); return true; }
  list.push([now, n]);
  seen.set(caller, list);
  return false;
}

// Valid events only, merged by name, counts capped. Anything off the list
// makes the whole send invalid rather than being silently dropped, so a bug
// in a page shows up as a 400 in the network panel.
function clean(body) {
  const events = body && Array.isArray(body.events) ? body.events : null;
  if (!events || !events.length || events.length > Track.MAX_ITEMS) return null;
  const merged = {};
  for (const e of events) {
    if (!e || typeof e !== 'object') return null;
    const page = String(e.page || ''), kind = String(e.kind || ''), name = String(e.name || '');
    if (!Track.allowed(page, kind, name)) return null;
    const n = Math.floor(Number(e.n));
    if (!Number.isFinite(n) || n < 1) return null;
    const k = page + '|' + kind + '|' + name;
    merged[k] = Math.min(Track.MAX_N, (merged[k] || 0) + n);
  }
  return Object.keys(merged).map(k => { const [page, kind, name] = k.split('|'); return { page, kind, name, n: merged[k] }; });
}

// The events that name a listing, merged by listing and event. null if any NPI
// is malformed or on an event that may not carry one (the send is then a 400).
function cleanListings(body) {
  const merged = {};
  for (const e of body.events) {
    if (e.npi === undefined) continue;
    if (typeof e.npi !== 'string' || !Track.forListing(e.page, e.kind, e.name, e.npi)) return null;
    const k = e.npi + '|' + e.name;
    merged[k] = Math.min(Track.MAX_N, (merged[k] || 0) + Math.floor(Number(e.n)));
  }
  return Object.keys(merged).map(k => { const [npi, name] = k.split('|'); return { npi, event: name, n: merged[k] }; });
}

const svc = env => ({
  apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json'
});
const addRows = (env, rpc, day, rows) => fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${rpc}`, {
  method: 'POST', headers: svc(env), body: JSON.stringify({ p_day: day, p_rows: rows }), signal: AbortSignal.timeout(4000)
});

// Which of these NPIs are claimed, cleared listings: an account's own NPI or
// one it added. A failed lookup throws; it never counts as claimed.
async function clearedNpis(env, npis) {
  const found = await Promise.all(['provider_profiles', 'provider_npis'].map(async table => {
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${table}?npi=in.(${npis.join(',')})&review_status=eq.clear&select=npi`,
      { headers: svc(env), signal: AbortSignal.timeout(4000) });
    if (res.status === 404 && table === 'provider_npis') return [];   // before 044
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }));
  return new Set([].concat(...found).map(r => String(r.npi).trim()));
}
// One batch to listing_events. true, or false when it was lost. Never throws,
// so one batch failing cannot hide what happened to the other.
async function sendListings(env, day, rows, isBooking) {
  try {
    const res = await addRows(env, 'listing_events_add', day, rows);
    if (res.ok || res.status === 404) return true;   // 404: 064 not applied yet
    // 23514, a check violation: 065 not applied yet, so booking clicks are not
    // kept per listing. Any other refusal is a real failure.
    if (isBooking && res.status === 400 && (await res.json().catch(() => ({}))).code === '23514') return true;
    console.error('[track] listing add failed: HTTP ' + res.status);
  } catch (e) { console.error('[track] listing add failed: ' + (e.name || 'error')); }
  return false;
}
// true, or false when the counts were lost. Never throws.
async function addListings(env, day, rows) {
  if (!rows.length) return true;
  try {
    const clear = await clearedNpis(env, [...new Set(rows.map(r => r.npi))]);
    const keep = rows.filter(r => clear.has(r.npi));
    if (!keep.length) return true;
    const booking = r => r.event === 'booking_link_open';
    const sends = [[keep.filter(r => !booking(r)), false], [keep.filter(booking), true]].filter(([part]) => part.length);
    const done = await Promise.all(sends.map(([part, isBooking]) => sendListings(env, day, part, isBooking)));
    return done.every(Boolean);
  } catch (e) { console.error('[track] listing add failed: ' + (e.name || 'error')); }
  return false;
}

const reply = (status, body) => ({ statusCode: status, headers: CORS, body: body ? JSON.stringify(body) : '' });

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: CORS, body: '' };
  if (event.httpMethod !== 'POST') return reply(405, { error: 'POST only' });
  if (String(event.body || '').length > 8000) return reply(400, { error: 'Too large' });

  let body;
  try { body = JSON.parse(event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : (event.body || '{}')); }
  catch { return reply(400, { error: 'Invalid JSON' }); }
  const rows = clean(body);
  const listingRows = rows && cleanListings(body);
  if (!listingRows) return reply(400, { error: 'Unknown or malformed events' });

  const env = process.env;
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return reply(503, { error: 'Not available' });

  const h = event.headers || {};
  const caller = String(h['x-nf-client-connection-ip'] || h['x-forwarded-for'] || 'unknown').split(',')[0].trim();
  const total = rows.reduce((s, r) => s + r.n, 0);
  if (throttled(caller, total, Date.now())) return reply(429, { error: 'Too many' });

  const day = new Date().toISOString().slice(0, 10);
  const addSite = async () => {
    try {
      const res = await addRows(env, 'product_events_add', day, rows);
      if (res.ok) return true;
      console.error('[track] add failed: HTTP ' + res.status);
    } catch (e) { console.error('[track] add failed: ' + (e.name || 'error')); }
    return false;
  };
  const done = await Promise.all([addSite(), addListings(env, day, listingRows)]);
  return done.every(Boolean) ? reply(204) : reply(503, { error: 'Not available' });
};

exports._clean = clean;
