// address-choice.js
// The portal's "Is this address a workplace?" (2026-12-28, migration 072). A practice
// says each address it publishes is where it works, which shows the street and pin
// again, or that it is a home, which hides them with the phone and fax.
//
// GET                    -> {ready, can_change, states: {listing id: 'shown' | 'hidden' | 'home'}}
//                           ready is false before 072 is applied: the portal shows nothing.
// POST {id, choice}      -> {id, state}   choice: 'workplace' | 'home'
//   400 malformed, 401 signed out, 403 a viewer or not this account's own approved
//   listing, 503 a failed lookup or 072 not applied yet.
//
// A listing is the account's own NPI, an added NPI, or one of its locations. "home"
// hides every ordinary address of that NPI, because the registry often repeats a
// home under several; "workplace" speaks for one address only.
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
const STATE = { workplace: 'shown', unknown: 'hidden', home: 'home' };

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: CORS, body: '' };
  if (event.httpMethod !== 'GET' && event.httpMethod !== 'POST') return reply(405, { error: 'GET or POST only' });
  const env = process.env;
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return reply(503, { error: 'Not configured' });
  const user = await getUser(env, event);
  if (!user) return reply(401, { error: 'Sign in again.' });
  const viewer = isViewer(env, user), account = encodeURIComponent(user.id);
  const H = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' };
  const rest = (path, init = {}) => fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: H, signal: AbortSignal.timeout(8000) });
  const rpc = (name, args) => rest('rpc/' + name, { method: 'POST', body: JSON.stringify(args) });

  let body = null;
  if (event.httpMethod === 'POST') {
    if (viewer) return reply(403, { error: 'This account is read only.' });
    try { body = JSON.parse(event.body || ''); } catch { return reply(400, { error: 'Invalid JSON' }); }
    if (!body || typeof body !== 'object' || typeof body.id !== 'string' || !UUID.test(body.id) || !['workplace', 'home'].includes(body.choice)) {
      return reply(400, { error: 'Send the listing and whether it is a workplace or a home.' });
    }
  }

  try {
    const rows = async (path, optional) => {
      const r = await rest(path);
      if (r.status === 404 && optional) return [];
      if (!r.ok) throw new Error('lookup HTTP ' + r.status);
      return r.json();
    };
    const [own, added, places] = await Promise.all([
      rows(`provider_profiles?id=eq.${account}&review_status=eq.clear&select=id,npi,address_line,zip&limit=1`),
      rows(`provider_npis?account_id=eq.${account}&review_status=eq.clear&select=id,npi,address_line,zip&limit=200`, true),
      rows(`provider_locations?provider_id=eq.${account}&select=id,address_line,zip&limit=200`, true)
    ]);
    // A location is published with the account's own listing, so it needs that approved.
    const all = [...own, ...added, ...(own[0] ? places.map(l => ({ ...l, npi: own[0].npi })) : [])].filter(l => l.address_line)
      .map(l => ({ id: String(l.id).toLowerCase(), npi: String(l.npi).trim(), address: l.address_line, zip: String(l.zip || '') }));

    if (!body) {
      if (!all.length) return reply(200, { ready: true, can_change: !viewer, states: {} });
      const r = await rpc('address_classes', { p: all.map(({ npi, address, zip }) => ({ npi, address, zip })) });
      if (r.status === 404) return reply(200, { ready: false });
      if (!r.ok) throw new Error('classes HTTP ' + r.status);
      const states = {};
      for (const c of await r.json()) if (all[c.i]) states[all[c.i].id] = STATE[c.class] || 'hidden';
      return reply(200, { ready: true, can_change: !viewer, states });
    }

    const it = all.find(l => l.id === body.id.toLowerCase());
    if (!it) return reply(403, { error: 'That is not a live address on your account.' });
    const p_places = [{ address: it.address, zip: it.zip }];
    const r = body.choice === 'home' ? await rpc('address_mark_home', { p_npi: it.npi, p_source: 'provider', p_places })
      : await rpc('address_confirm_work', { p_npi: it.npi, p_source: 'provider', p_places });
    if (r.status === 404) return reply(503, { error: 'This is not switched on yet.' });
    if (!r.ok) throw new Error('save HTTP ' + r.status);
    const d = await r.json();
    if (body.choice === 'workplace' && !d.confirmed) return reply(400, { error: 'Add the street and ZIP code first.' });
    await audit(env, { actor: user.id, actor_role: 'provider', action: body.choice === 'home' ? 'address_marked_home' : 'address_confirmed_workplace', target: it.npi, detail: { listing: it.id } });
    return reply(200, { id: it.id, state: body.choice === 'home' ? 'home' : 'shown' });
  } catch (e) {
    console.error('[address-choice] ' + (e.name === 'Error' ? e.message : e.name || 'error'));
    return reply(503, { error: 'That did not save. Try again.' });
  }
};
