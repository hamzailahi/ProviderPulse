// listing-confirm.js
// "These details are still right" in the portal (2026-12-23, migration 067): a
// practice says the details patients see for one listing are current, and that
// day's date is kept and shown on the listing. A listing is the account's own
// NPI, an added NPI, or one of its locations; each is confirmed on its own.
//
// GET         -> {ready, can_confirm, max_age_days, dates: {listing id: {on, due}}}
//                ready is false before 067 is applied: the portal shows nothing.
// POST {id}   -> {id, on, due} confirms one listing, today
//   400 a malformed body (only `id` is accepted, so a date sent by a browser is
//   refused, not ignored), 401 signed out, 403 a viewer, or not this account's
//   own approved listing, 503 a failed lookup or 067 not applied yet.
//
// Being on a staff list opens nothing here: an account confirms what it owns.
//
// Env: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, VIEWER_EMAILS

const { getUser, isViewer } = require('./lib/auth.js');
const { audit } = require('./lib/npi-verify.js');

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store'
};
const reply = (status, body) => ({ statusCode: status, headers: CORS, body: JSON.stringify(body) });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_AGE_DAYS = 90;
const NOT_READY = 'Confirming details is not switched on yet.';

// The date on the US west coast: patients read it, so it is never tomorrow's
// anywhere in the country's 48 joined states.
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const due = on => (Date.parse(today()) - Date.parse(on)) / 86400000 > MAX_AGE_DAYS;

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: CORS, body: '' };
  if (event.httpMethod !== 'GET' && event.httpMethod !== 'POST') return reply(405, { error: 'GET or POST only' });
  const env = process.env;
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return reply(503, { error: 'Not configured' });

  const user = await getUser(env, event);
  if (!user) return reply(401, { error: 'Sign in again.' });
  const viewer = isViewer(env, user), account = encodeURIComponent(user.id);
  const H = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' };
  const rest = (path, init = {}) => fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { ...H, ...(init.headers || {}) }, signal: AbortSignal.timeout(6000) });

  if (event.httpMethod === 'GET') {
    try {
      const r = await rest(`listing_confirmations?account_id=eq.${account}&select=listing_id,confirmed_on&limit=1000`);
      if (r.status === 404) return reply(200, { ready: false });
      if (!r.ok) throw new Error('load HTTP ' + r.status);
      const dates = {};
      for (const c of await r.json()) dates[c.listing_id] = { on: c.confirmed_on, due: due(c.confirmed_on) };
      return reply(200, { ready: true, can_confirm: !viewer, max_age_days: MAX_AGE_DAYS, dates });
    } catch (e) {
      console.error('[listing-confirm] ' + (e.message || e.name || 'error'));
      return reply(503, { error: 'Your confirmed dates did not load. Try again.' });
    }
  }

  if (viewer) return reply(403, { error: 'This account is read only.' });
  let body;
  try { body = JSON.parse(event.body || ''); } catch { return reply(400, { error: 'Invalid JSON' }); }
  if (!body || typeof body !== 'object' || Object.keys(body).join() !== 'id' || typeof body.id !== 'string' || !UUID.test(body.id)) {
    return reply(400, { error: 'Send only the listing to confirm.' });
  }
  const id = body.id.toLowerCase();

  try {
    const one = async (path) => {
      const r = await rest(path);
      if (r.status === 404 && !path.startsWith('provider_profiles')) return null;   // before 006 or 044
      if (!r.ok) throw new Error('lookup HTTP ' + r.status);
      return (await r.json())[0] || null;
    };
    // The account's own approved listing; its locations are published with it.
    const [own, added, place] = await Promise.all([
      one(`provider_profiles?id=eq.${account}&review_status=eq.clear&select=id,npi&limit=1`),
      one(`provider_npis?id=eq.${id}&account_id=eq.${account}&review_status=eq.clear&select=id,npi&limit=1`),
      one(`provider_locations?id=eq.${id}&provider_id=eq.${account}&select=id&limit=1`)
    ]);
    const npi = own && (String(own.id).toLowerCase() === id || place) ? own.npi : added ? added.npi : null;
    if (!npi) return reply(403, { error: 'That is not a live listing on your account.' });

    const on = today();
    const r = await rest('listing_confirmations?on_conflict=listing_id', {
      method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ listing_id: id, account_id: user.id, npi: String(npi).trim(), confirmed_on: on })
    });
    if (r.status === 404) return reply(503, { error: NOT_READY });
    if (!r.ok) throw new Error('save HTTP ' + r.status);
    await audit(env, { actor: user.id, actor_role: 'provider', action: 'listing_confirmed', target: String(npi).trim(), detail: { listing: id } });
    return reply(200, { id, on, due: false });
  } catch (e) {
    console.error('[listing-confirm] ' + (e.message || e.name || 'error'));
    return reply(503, { error: 'That did not save. Try again.' });
  }
};
