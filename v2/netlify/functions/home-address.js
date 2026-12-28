// home-address.js
// Public, no sign-in. "This is my home address" on a listing (2026-12-28, migration
// 072): the street, pin, phone and fax are hidden at once, on every page and through
// every refresh, and the request waits in admin-review for the owner.
//
// Nobody is asked who they are, so the limits are what stop misuse: PER_HOUR
// requests from one caller to a warm instance, DAILY_CAP hides a day in all
// (counted in the database, so no number of callers gets past it), and an address
// that is a hospital or another strong workplace, or that its practice confirmed,
// is only queued. Every hide can be undone with one tap.
//
// What is stored is the NPI and the time. No name, account or IP; the caller's
// address is used only in memory and is never written or logged.
//
// POST {npi} -> {ok, hidden} | 400 | 404 | 429 | 503 (database down, or before 072)
//
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store'
};
const PER_HOUR = 5, DAILY_CAP = 200;
const recent = new Map();            // caller -> [times]
function throttled(caller, now) {
  for (const [k, t] of recent) if (now - t[t.length - 1] > 3600000) recent.delete(k);
  const times = (recent.get(caller) || []).filter(t => now - t < 3600000);
  if (times.length >= PER_HOUR) return true;
  times.push(now); recent.set(caller, times);
  return false;
}
const reply = (status, body) => ({ statusCode: status, headers: CORS, body: JSON.stringify(body) });

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: CORS, body: '' };
  if (event.httpMethod !== 'POST') return reply(405, { error: 'POST only' });
  let body;
  try { body = JSON.parse(event.body || '{}') || {}; } catch { return reply(400, { error: 'Invalid JSON' }); }
  const npi = String(body.npi || '').trim();
  if (!/^\d{10}$/.test(npi)) return reply(400, { error: 'npi must be 10 digits' });

  const env = process.env;
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return reply(503, { error: 'This is not available right now' });
  const h = event.headers || {};
  const caller = String(h['x-nf-client-connection-ip'] || h['x-forwarded-for'] || 'unknown').split(',')[0].trim();
  if (throttled(caller, Date.now())) return reply(429, { error: 'You have sent several requests. Please try again in an hour.' });

  try {
    const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/address_mark_home`, {
      method: 'POST',
      headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_npi: npi, p_source: 'visitor', p_cap: DAILY_CAP }),
      signal: AbortSignal.timeout(8000)
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const d = await r.json();
    if (!d || !d.found) return reply(404, { error: 'No listing with that NPI' });
    return reply(200, { ok: true, hidden: d.hidden === true });
  } catch (e) {
    console.error('[home-address] ' + (e.name === 'Error' ? e.message : e.name || 'error'));
    return reply(503, { error: 'That did not save. Please try again.' });
  }
};
