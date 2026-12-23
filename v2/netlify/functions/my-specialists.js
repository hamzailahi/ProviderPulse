// my-specialists.js
// "My specialists": the listings a practice saved in the referral finder
// (2026-12-23, migration 069). An account and an NPI, nothing else: no note,
// search, reason or date, so nothing about a patient can be written here.
//
// GET           -> {ready, can_save, npis: [...]}   the caller's own list
//                  ready is false before 069 is applied: the portal hides the list.
// POST {npi}    -> {npi, saved: true}
// DELETE {npi}  -> {npi, saved: false}
//   400 anything but one valid NPI (an account sent by a browser is refused, not
//   ignored), 401 signed out, 403 a viewer or an account with no listing, 409 the
//   list is full, 503 a failed lookup or 069 not applied yet.
//
// Every read and write carries the caller's own account id, taken from the session.
// The admin gets no way in: only the account sees its list, and nothing here is
// logged. No search order reads it.
//
// Env: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, VIEWER_EMAILS

const { getUser, isViewer, hasProviderProfile } = require('./lib/auth.js');
const { validNpi } = require('./lib/npi-verify.js');

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store'
};
const reply = (status, body) => ({ statusCode: status, headers: CORS, body: JSON.stringify(body) });
const MAX_SAVED = 200;

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: CORS, body: '' };
  const method = event.httpMethod;
  if (!['GET', 'POST', 'DELETE'].includes(method)) return reply(405, { error: 'GET, POST or DELETE only' });
  const env = process.env;
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return reply(503, { error: 'Not configured' });

  const user = await getUser(env, event);
  if (!user) return reply(401, { error: 'Sign in again.' });
  const own = `account_id=eq.${encodeURIComponent(user.id)}`;
  const H = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' };
  const rest = (query, init = {}) => fetch(`${env.SUPABASE_URL}/rest/v1/saved_specialists?${query}`, { ...init, headers: { ...H, ...(init.headers || {}) }, signal: AbortSignal.timeout(6000) });
  const canSave = !isViewer(env, user) && await hasProviderProfile(env, user);

  if (method !== 'GET' && !canSave) return reply(403, { error: isViewer(env, user) ? 'This account is read only.' : 'Only a practice with a listing can save specialists.' });
  let npi;
  if (method !== 'GET') {
    let body;
    try { body = JSON.parse(event.body || ''); } catch { return reply(400, { error: 'Invalid JSON' }); }
    if (!body || typeof body !== 'object' || Object.keys(body).join() !== 'npi' || typeof body.npi !== 'string' || !validNpi(body.npi)) return reply(400, { error: 'Send only the NPI to save or remove.' });
    npi = body.npi;
  }
  try {
    if (method === 'DELETE') {
      const r = await rest(`${own}&npi=eq.${npi}`, { method: 'DELETE' });
      if (!r.ok) throw new Error('remove HTTP ' + r.status);
      return reply(200, { npi, saved: false });
    }
    const r = await rest(`${own}&select=npi&order=npi&limit=${MAX_SAVED + 1}`);
    if (r.status === 404) return method === 'GET' ? reply(200, { ready: false }) : reply(503, { error: 'Saving specialists is not switched on yet.' });
    if (!r.ok) throw new Error('load HTTP ' + r.status);
    const npis = (await r.json()).map(x => String(x.npi).trim());
    if (method === 'GET') return reply(200, { ready: true, can_save: canSave, npis });
    if (!npis.includes(npi)) {
      if (npis.length >= MAX_SAVED) return reply(409, { error: `Your list holds ${MAX_SAVED} specialists. Remove one first.` });
      const w = await rest('on_conflict=account_id,npi', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify({ account_id: user.id, npi }) });
      if (!w.ok) throw new Error('save HTTP ' + w.status);
    }
    return reply(200, { npi, saved: true });
  } catch (e) {
    console.error('[my-specialists] ' + (e.message || e.name || 'error'));
    return reply(503, { error: method === 'GET' ? 'Your saved specialists did not load. Try again.' : 'That did not save. Try again.' });
  }
};
