// callback-request.js
// "Ask them to call you" (2026-12-14, UX plan item 0.1). Patient sign-up is
// closed until the BAAs are in place, so a guest who finds a claimed practice
// can ask it to call them back instead of booking. Only a name, a 10-digit
// phone number and a time of day are stored: no reason, no health details,
// no free text, so nothing here is PHI. Rows live in callback_requests
// (migration 060), service role only.
//
// New requests are off unless CALLBACK_REQUESTS_ENABLED is exactly 'true'
// (2026-12-22, the user's rule: no names or phone numbers until an attorney
// approves). Off, a POST is refused before its body is parsed and before any
// database call. Practices still read, update and close what they have.
//
// GET ?open=1 (public) -> {open: bool}, the setting alone, so the patient app
//   knows whether to offer the form; nothing is read
// POST (public) {npi, name, phone, best_time, website}
//   -> {ok: true} | 400 | 404 (not a cleared claimed listing) | 429 |
//      503 (with closed: true while new requests are off)
//   `website` is a honeypot: a filled one is answered ok and dropped.
// GET  (provider JWT) -> {requests: [...], open} for the caller's own listings
// PATCH (provider JWT) {id, status: 'called' | 'closed'} -> {ok: true} | 404
//
// The listing's owner is resolved here from the NPI (provider_profiles, then
// provider_npis, review_status = 'clear' only); the browser never names it.
// Requests older than RETAIN_DAYS are deleted when the owner next reads them.
//
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY,
//      CALLBACK_REQUESTS_ENABLED

const { getUser, accountRole } = require('./lib/auth');

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
  'Content-Type': 'application/json'
};
const TIMES = ['morning', 'afternoon', 'evening', 'any'];
const STATUSES = ['called', 'closed'];
const RETAIN_DAYS = 90;
const REPEAT_MS = 10 * 60 * 1000;   // the same listing from the same caller
const PER_HOUR = 5;                  // requests from one caller per warm instance
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const reply = (status, body) => ({ statusCode: status, headers: CORS, body: JSON.stringify(body) });

const isOpen = env => env.CALLBACK_REQUESTS_ENABLED === 'true';

const recent = new Map();
function throttled(caller, npi, now) {
  for (const [k, t] of recent) if (!Array.isArray(t) && now - t > REPEAT_MS) recent.delete(k);
  const key = caller + '|' + npi;
  if (recent.has(key)) return true;
  const times = (recent.get(caller) || []).filter(t => now - t < 3600000);
  if (times.length >= PER_HOUR) return true;
  times.push(now);
  recent.set(caller, times);
  recent.set(key, now);
  return false;
}

// A US number as 10 digits, or null. Accepts (901) 555-0100, 901.555.0100,
// +1 901 555 0100. Area code and exchange cannot start with 0 or 1.
function cleanPhone(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.length === 11 && d[0] === '1') d = d.slice(1);
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(d) ? d : null;
}
function cleanName(v) {
  const s = String(v || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
  return s.length >= 1 && s.length <= 80 ? s : null;
}

function svc(env) {
  return { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' };
}
async function getJson(url, env) {
  const res = await fetch(url, { headers: svc(env), signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

// The account that owns a cleared listing for this NPI, '' if none, or throws.
async function ownerOf(env, npi) {
  const base = env.SUPABASE_URL + '/rest/v1/';
  const own = await getJson(`${base}provider_profiles?npi=eq.${npi}&review_status=eq.clear&select=id&limit=1`, env);
  if (Array.isArray(own) && own[0] && own[0].id) return own[0].id;
  try {
    const added = await getJson(`${base}provider_npis?npi=eq.${npi}&review_status=eq.clear&select=account_id&limit=1`, env);
    if (Array.isArray(added) && added[0] && added[0].account_id) return added[0].account_id;
  } catch (e) {
    if (!/HTTP 404/.test(e.message)) throw e;   // provider_npis missing (before 044): no added listings
  }
  return '';
}

async function post(event, env) {
  let body;
  try { body = JSON.parse(event.body || '{}'); } catch { return reply(400, { error: 'Invalid JSON' }); }
  if (String(body.website || '').trim()) return reply(200, { ok: true });   // honeypot
  const npi = String(body.npi || '').trim();
  const name = cleanName(body.name);
  const phone = cleanPhone(body.phone);
  const bestTime = String(body.best_time || 'any');
  if (!/^\d{10}$/.test(npi)) return reply(400, { error: 'npi must be 10 digits' });
  if (!name) return reply(400, { error: 'Please enter your name.' });
  if (!phone) return reply(400, { error: 'Please enter a 10-digit US phone number.' });
  if (!TIMES.includes(bestTime)) return reply(400, { error: 'best_time must be one of ' + TIMES.join(', ') });

  const h = event.headers || {};
  const caller = String(h['x-nf-client-connection-ip'] || h['x-forwarded-for'] || 'unknown').split(',')[0].trim();
  if (throttled(caller, npi, Date.now())) return reply(429, { error: 'We already sent your request to this practice. Please wait for their call.' });

  try {
    const account = await ownerOf(env, npi);
    if (!account) return reply(404, { error: 'This practice does not take callback requests here. Please call them.' });
    const res = await fetch(env.SUPABASE_URL + '/rest/v1/callback_requests', {
      method: 'POST', headers: { ...svc(env), Prefer: 'return=minimal' },
      body: JSON.stringify({ account_id: account, npi, name, phone, best_time: bestTime }),
      signal: AbortSignal.timeout(5000)
    });
    if (!res.ok) { console.error('[callback-request] insert failed: HTTP ' + res.status); return reply(503, { error: 'Requests are not available right now. Please call the practice.' }); }
    return reply(200, { ok: true });
  } catch (e) {
    console.error('[callback-request] post failed: ' + (e.name || 'error'));
    return reply(503, { error: 'Requests are not available right now. Please call the practice.' });
  }
}

async function provider(event, env) {
  const user = await getUser(env, event);
  if (!user) return { error: reply(401, { error: 'Sign in again.' }) };
  const role = await accountRole(env, user);
  if (role === null) return { error: reply(503, { error: 'Could not check your account. Try again.' }) };
  if (role !== 'provider') return { error: reply(403, { error: 'Only a practice account can see callback requests.' }) };
  return { user };
}

async function get(event, env) {
  const { user, error } = await provider(event, env);
  if (error) return error;
  const base = env.SUPABASE_URL + '/rest/v1/callback_requests';
  const cutoff = new Date(Date.now() - RETAIN_DAYS * 86400000).toISOString();
  // Old requests go when their owner next looks; a failed delete never blocks the read.
  await fetch(`${base}?account_id=eq.${user.id}&created_at=lt.${cutoff}`, {
    method: 'DELETE', headers: { ...svc(env), Prefer: 'return=minimal' }, signal: AbortSignal.timeout(5000)
  }).catch(() => null);
  try {
    const rows = await getJson(`${base}?account_id=eq.${user.id}&select=id,npi,name,phone,best_time,status,created_at&order=created_at.desc&limit=200`, env);
    return reply(200, { requests: Array.isArray(rows) ? rows : [], retain_days: RETAIN_DAYS, open: isOpen(env) });
  } catch (e) {
    if (/HTTP 404/.test(e.message)) return reply(200, { requests: [], unavailable: true, open: isOpen(env) });
    return reply(503, { error: 'Could not load callback requests.' });
  }
}

async function patch(event, env) {
  const { user, error } = await provider(event, env);
  if (error) return error;
  let body;
  try { body = JSON.parse(event.body || '{}'); } catch { return reply(400, { error: 'Invalid JSON' }); }
  const id = String(body.id || '');
  const status = String(body.status || '');
  if (!UUID.test(id)) return reply(400, { error: 'id must be a UUID' });
  if (!STATUSES.includes(status)) return reply(400, { error: 'status must be called or closed' });
  try {
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/callback_requests?id=eq.${id}&account_id=eq.${user.id}`, {
      method: 'PATCH', headers: { ...svc(env), Prefer: 'return=representation' },
      body: JSON.stringify({ status, updated_at: new Date().toISOString() }), signal: AbortSignal.timeout(5000)
    });
    if (!res.ok) return reply(503, { error: 'Could not update the request.' });
    const rows = await res.json().catch(() => []);
    if (!Array.isArray(rows) || !rows.length) return reply(404, { error: 'Request not found.' });
    return reply(200, { ok: true });
  } catch {
    return reply(503, { error: 'Could not update the request.' });
  }
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: CORS, body: '' };
  const env = process.env;
  // Before anything else: while off, the name and number are never looked at.
  if (event.httpMethod === 'POST' && !isOpen(env)) {
    return reply(503, { error: 'Online callback requests are not available right now. Please call the practice.', closed: true });
  }
  if (event.httpMethod === 'GET' && (event.queryStringParameters || {}).open === '1') return reply(200, { open: isOpen(env) });
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return reply(503, { error: 'Requests are not available right now.' });
  if (event.httpMethod === 'POST') return post(event, env);
  if (event.httpMethod === 'GET') return get(event, env);
  if (event.httpMethod === 'PATCH') return patch(event, env);
  return reply(405, { error: 'GET, POST or PATCH' });
};

exports.cleanPhone = cleanPhone;
exports.cleanName = cleanName;
exports.TIMES = TIMES;
exports.RETAIN_DAYS = RETAIN_DAYS;
