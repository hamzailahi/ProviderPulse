// track.js
// Public. Privacy-safe product counters (2026-12-15, UX plan 3.1, the user's
// go-ahead). The browser (assets/track.js) sends counts of named events; this
// adds them to product_events (migration 063): one row per day, page, kind and
// name. Only names on the fixed list in assets/track.js are accepted, so no
// caller can write text. Nothing about the caller is stored: no user, no
// session, no IP. The address is used only in memory to cap how much one
// caller can add per warm instance, and is never written or logged.
//
// POST {events: [{page, kind, name, n}]} -> 204 | 400 | 429 | 503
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

const reply = (status, body) => ({ statusCode: status, headers: CORS, body: body ? JSON.stringify(body) : '' });

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: CORS, body: '' };
  if (event.httpMethod !== 'POST') return reply(405, { error: 'POST only' });
  if (String(event.body || '').length > 8000) return reply(400, { error: 'Too large' });

  let body;
  try { body = JSON.parse(event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : (event.body || '{}')); }
  catch { return reply(400, { error: 'Invalid JSON' }); }
  const rows = clean(body);
  if (!rows) return reply(400, { error: 'Unknown or malformed events' });

  const env = process.env;
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return reply(503, { error: 'Not available' });

  const h = event.headers || {};
  const caller = String(h['x-nf-client-connection-ip'] || h['x-forwarded-for'] || 'unknown').split(',')[0].trim();
  const total = rows.reduce((s, r) => s + r.n, 0);
  if (throttled(caller, total, Date.now())) return reply(429, { error: 'Too many' });

  const day = new Date().toISOString().slice(0, 10);
  try {
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/product_events_add`, {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ p_day: day, p_rows: rows }),
      signal: AbortSignal.timeout(4000)
    });
    if (!res.ok) {
      console.error('[track] add failed: HTTP ' + res.status);
      return reply(503, { error: 'Not available' });
    }
    return reply(204);
  } catch (e) {
    console.error('[track] add failed: ' + (e.name || 'error'));
    return reply(503, { error: 'Not available' });
  }
};

exports._clean = clean;
