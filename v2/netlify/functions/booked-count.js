// booked-count.js
// "+1 booked" in the portal (2026-12-22, migration 065): a practice counts a
// patient who said they found it on ProviderPulse, or takes the last one back.
// Stored: the NPI, the UTC day and a count. Nothing about the patient, the time
// or who pressed it, so the body may hold only npi and action: anything else
// is refused, not dropped.
//
// POST {npi, action: 'add'|'undo'} -> {npi, day, n} today's new count
//   400 a malformed body, 401 signed out, 403 not this account's own cleared
//   listing (the admin and viewers may never change a count), 409 today is
//   already at 50, or at 0, 503 a failed lookup or 065 not applied yet.
//
// Env: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY,
//      ADMIN_EMAILS, VIEWER_EMAILS

const { getUser, isAdmin, isViewer } = require('./lib/auth.js');

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store'
};
const reply = (status, body) => ({ statusCode: status, headers: CORS, body: JSON.stringify(body) });
const STEP = { add: 1, undo: -1 };
const MAX_DAY = 50;   // the same limit as the table's check in 065

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: CORS, body: '' };
  if (event.httpMethod !== 'POST') return reply(405, { error: 'POST only' });
  const env = process.env;
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return reply(503, { error: 'Not configured' });

  const user = await getUser(env, event);
  if (!user) return reply(401, { error: 'Sign in again.' });
  if (isAdmin(env, user) || isViewer(env, user)) return reply(403, { error: 'Only the practice can change this count.' });

  let body;
  try { body = JSON.parse(event.body || ''); } catch { return reply(400, { error: 'Invalid JSON' }); }
  const ok = body && typeof body === 'object' && Object.keys(body).sort().join() === 'action,npi' &&
    typeof body.npi === 'string' && /^\d{10}$/.test(body.npi) && Object.prototype.hasOwnProperty.call(STEP, body.action);
  if (!ok) return reply(400, { error: 'Send only npi and action (add or undo).' });

  const H = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' };
  const rest = (path, init = {}) => fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: H, signal: AbortSignal.timeout(6000) });
  try {
    const id = encodeURIComponent(user.id);
    const owns = await Promise.all([['provider_profiles', 'id'], ['provider_npis', 'account_id']].map(async ([table, col]) => {
      const r = await rest(`${table}?select=npi&${col}=eq.${id}&npi=eq.${body.npi}&review_status=eq.clear&limit=1`);
      if (r.status === 404 && table === 'provider_npis') return false;   // before 044
      if (!r.ok) throw new Error('lookup HTTP ' + r.status);
      return (await r.json()).length > 0;
    }));
    if (!owns.some(Boolean)) return reply(403, { error: 'That is not a live listing on your account.' });

    const day = new Date().toISOString().slice(0, 10);
    const res = await rest('rpc/listing_booked_step', { method: 'POST', body: JSON.stringify({ p_npi: body.npi, p_day: day, p_step: STEP[body.action] }) });
    if (res.status === 404) return reply(503, { error: 'Booked counts are not switched on yet.' });
    if (!res.ok) throw new Error('step HTTP ' + res.status);
    const n = await res.json();
    if (n === null) return reply(409, { error: body.action === 'add' ? `${MAX_DAY} is the most you can count in one day.` : 'Nothing to undo today.' });
    if (!Number.isInteger(n)) throw new Error('no count returned');
    return reply(200, { npi: body.npi, day, n });
  } catch (e) {
    console.error('[booked-count] failed: ' + (e.message || e.name || 'error'));
    return reply(503, { error: 'That did not save. Try again.' });
  }
};
