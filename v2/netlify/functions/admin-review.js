// admin-review.js
// The OIG exclusion review queue: providers flagged because their name and state
// match an entry on the LEIE, which is suggestive but not proof (last+first+state
// collides for 1,120 real combinations, so blocking would lock out legitimate
// providers). A flagged listing is hidden from patients until a human decides.
//
// Auth is ADMIN_PASSWORD, matching the convention the v1 admin functions already
// use. This is a shared secret, not a user account — keep the endpoint off the
// public nav and rotate the password if it is ever pasted anywhere.
//
// GET  ?password=...            -> the pending queue, with matching LEIE records;
//                                  NPIs added to an account (044) carry kind
//                                  'added' and the account that asked
// POST {password, npi, action}  -> action: 'clear' | 'block'
// POST {password, npis, action:'clear'} -> bulk approve, at most 50; each row
//                                  is re-read and one with an OIG name match
//                                  is refused (its evidence must be opened)
// POST {password, request_id, action: 'approve_name' | 'reject_name'} -> a new
//                                  public name (kind 'name', migration 068). The
//                                  listing itself is never touched but for its name
// POST {password, mark_id, action: 'keep_hidden' | 'show_again'} -> a "This is my
//                                  home address" mark (kind 'home', migration 072)
// Rows come oldest first, each with reason_codes (assets/review-codes.js,
// shared with the portal's banner) and waiting_since.
//
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ADMIN_PASSWORD

const ReviewCodes = require('../../assets/review-codes.js');
const { waitingNames, decideName, forgetName } = require('./lib/name-review.js');
const BULK_MAX = 50;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json'
};

// Length-independent comparison so a wrong guess cannot be timed
function safeEqual(a, b) {
  a = String(a || ''); b = String(b || '');
  if (!b) return false;
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    diff |= a.charCodeAt(i % (a.length || 1)) ^ b.charCodeAt(i % (b.length || 1));
  }
  return diff === 0;
}

async function audit(env, row) {
  try {
    await fetch(`${env.SUPABASE_URL}/rest/v1/audit_log`, {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(row)
    });
  } catch (e) { /* never block on audit */ }
}

// Listings a visitor said show a home (home-address.js). The street is never sent
// here: the listing's name, specialty and town are enough to look it up. A table
// that is not there yet (before 072) means none.
async function waitingHomes(env, svc) {
  const get = async (path) => {
    const r = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { headers: svc, signal: AbortSignal.timeout(6000) });
    if (r.status === 404 && path.startsWith('address_marks')) return [];
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  };
  const marks = await get('address_marks?status=eq.open&select=id,npi,hid,why,created_at&order=created_at&limit=200');
  if (!marks.length) return [];
  const list = [...new Set(marks.map(m => m.npi))].join(',');
  const rows = (await Promise.all(['provider_individuals', 'clinics'].map(t => get(`${t}?npi=in.(${list})&select=npi,name,primary_taxonomy,city,state,zip`)))).flat();
  return marks.map(m => {
    const r = rows.find(x => x.npi === m.npi) || {};
    return { kind: 'home', mark_id: m.id, npi: m.npi, name: r.name || null, specialty: r.primary_taxonomy || null, city: r.city, state: r.state, zip: r.zip,
      hidden: m.hid, why: m.why, waiting_since: m.created_at, reason_codes: [] };
  });
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: CORS, body: '' };

  const env = process.env;
  const ip = event.headers['x-nf-client-connection-ip'] || event.headers['x-forwarded-for'] || '';
  if (!env.ADMIN_PASSWORD && !env.ADMIN_EMAILS) {
    return { statusCode: 503, headers: CORS, body: JSON.stringify({ error: 'Admin review is not configured' }) };
  }

  const q = event.queryStringParameters || {};
  let body = {};
  if (event.httpMethod === 'POST') {
    try { body = JSON.parse(event.body || '{}'); }
    catch { return { statusCode: 400, headers: CORS, body: JSON.stringify({ error: 'Invalid JSON' }) }; }
  }
  const supplied = event.httpMethod === 'POST' ? body.password : q.password;
  // The shared password, or the signed-in admin account (ADMIN_EMAILS,
  // lib/auth.js isAdmin; 2026-10-25). The session is checked with Supabase,
  // never taken from anything the browser says about itself.
  let byAccount = false;
  if (!(env.ADMIN_PASSWORD && supplied && safeEqual(supplied, env.ADMIN_PASSWORD))) {
    const { getUser, isAdmin } = require('./lib/auth');
    const user = await getUser(env, event);
    byAccount = !!user && isAdmin(env, user);
  }
  if (!byAccount && !(env.ADMIN_PASSWORD && supplied && safeEqual(supplied, env.ADMIN_PASSWORD))) {
    await audit(env, { action: 'admin_review_bad_password', ip });
    return { statusCode: 401, headers: CORS, body: JSON.stringify({ error: 'Not authorised' }) };
  }

  const svc = {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    'Content-Type': 'application/json'
  };

  // ------------------------------------------------------------------ GET ---
  if (event.httpMethod === 'GET') {
    const res = await fetch(
      `${env.SUPABASE_URL}/rest/v1/provider_profiles?review_status=eq.pending` +
      `&select=npi,first_name,last_name,org_name,entity_type,city,state,zip,review_reason,npi_verified,created_at`,
      { headers: svc }
    );
    if (!res.ok) {
      return { statusCode: 200, headers: CORS, body: JSON.stringify({ pending: [], unavailable: true }) };
    }
    const rows = await res.json();
    const pending = Array.isArray(rows) ? rows.map(r => ({ ...r, kind: 'account' })) : [];

    // NPIs added to an account (migration 044) wait here when the registry's
    // name is not the account's, or on an OIG name match. The reviewer sees
    // which account asked for it. A missing table means none.
    const added = await fetch(
      `${env.SUPABASE_URL}/rest/v1/provider_npis?review_status=eq.pending` +
      `&select=npi,first_name,last_name,org_name,entity_type,city,state,zip,review_reason,account_id,created_at`,
      { headers: svc, signal: AbortSignal.timeout(6000) }).catch(() => null);
    const addedRows = added && added.ok ? await added.json().catch(() => []) : [];
    if (Array.isArray(addedRows) && addedRows.length) {
      const ids = [...new Set(addedRows.map(r => r.account_id))];
      const acc = await fetch(`${env.SUPABASE_URL}/rest/v1/provider_profiles?id=in.(${ids.map(i => `"${i}"`).join(',')})&select=id,npi,org_name,first_name,last_name`,
        { headers: svc, signal: AbortSignal.timeout(6000) }).catch(() => null);
      const accRows = acc && acc.ok ? await acc.json().catch(() => []) : [];
      const byId = {};
      (Array.isArray(accRows) ? accRows : []).forEach(a => { byId[a.id] = a; });
      for (const r of addedRows) {
        const a = byId[r.account_id] || {};
        const { account_id, ...pub } = r;
        pending.push({ ...pub, kind: 'added', npi_verified: true,
          account: { npi: a.npi || null, name: a.org_name || [a.first_name, a.last_name].filter(Boolean).join(' ') || null,
            person: [a.first_name, a.last_name].filter(Boolean).join(' ') || null } });
      }
    }

    // Attach the actual LEIE records that triggered each flag. Without them a
    // reviewer is being asked to make a decision with no evidence in front of
    // them, which is how rubber-stamping starts.
    for (const p of pending) {
      p.matches = [];
      try {
        const isOrg = p.entity_type === 2;
        const filter = isOrg
          ? `business_name=eq.${encodeURIComponent(String(p.org_name || '').toUpperCase())}`
          : `last_name=eq.${encodeURIComponent(String(p.last_name || '').toUpperCase())}` +
            `&first_name=eq.${encodeURIComponent(String(p.first_name || '').toUpperCase())}`;
        const m = await fetch(
          `${env.SUPABASE_URL}/rest/v1/leie_exclusions?${filter}&state=eq.${encodeURIComponent(p.state || '')}` +
          `&select=npi,last_name,first_name,business_name,general,specialty,city,state,excl_type,excl_date&limit=10`,
          { headers: svc, signal: AbortSignal.timeout(5000) }
        );
        if (m.ok) p.matches = await m.json();
      } catch { /* evidence is best-effort; the flag still shows */ }
    }

    for (const p of pending) {
      p.reason_codes = ReviewCodes.codes(p.review_reason);
      p.waiting_since = p.created_at || null;
      delete p.created_at;
    }
    // New public names wait in the same queue. A failed read is said, never "none".
    let names_failed = false;
    try { pending.push(...await waitingNames(env)); } catch { names_failed = true; }
    let homes_failed = false;
    try { pending.push(...await waitingHomes(env, svc)); } catch { homes_failed = true; }
    // Oldest first: the longest wait is the next decision. No date sorts last.
    pending.sort((a, b) => (a.waiting_since ? Date.parse(a.waiting_since) : Infinity) - (b.waiting_since ? Date.parse(b.waiting_since) : Infinity));
    return { statusCode: 200, headers: CORS, body: JSON.stringify({ pending, names_failed, homes_failed, reason_labels: ReviewCodes.LABELS }) };
  }

  // ----------------------------------------------------------------- POST ---
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: CORS, body: JSON.stringify({ error: 'GET or POST only' }) };
  }

  const action = String(body.action || '').trim();
  if (action === 'approve_name' || action === 'reject_name') {
    const request = String(body.request_id || '');
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(request)) {
      return { statusCode: 400, headers: CORS, body: JSON.stringify({ error: 'Valid request required' }) };
    }
    const r = await decideName(env, request, action === 'approve_name');
    if (r.statusCode === 200) await audit(env, { actor_role: 'admin', action: 'provider_name_' + (action === 'approve_name' ? 'approved' : 'rejected'), target: String(r.body.npi).trim(), ip, detail: { listing: r.listing } });
    return { statusCode: r.statusCode, headers: CORS, body: JSON.stringify(r.body) };
  }
  if (action === 'keep_hidden' || action === 'show_again') {
    const id = Number(body.mark_id);
    if (!Number.isInteger(id) || id < 1) return { statusCode: 400, headers: CORS, body: JSON.stringify({ error: 'Valid mark required' }) };
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/address_review`, { method: 'POST', headers: svc,
      body: JSON.stringify({ p_id: id, p_action: action === 'keep_hidden' ? 'keep' : 'undo' }), signal: AbortSignal.timeout(8000) }).catch(() => null);
    const out = res && res.ok ? await res.json().catch(() => null) : null;
    if (!out) return { statusCode: 503, headers: CORS, body: JSON.stringify({ error: 'That did not save. Try again.' }) };
    if (!out.found) return { statusCode: 409, headers: CORS, body: JSON.stringify({ error: 'Already decided.' }) };
    await audit(env, { actor_role: 'admin', action: action === 'keep_hidden' ? 'home_address_kept' : 'home_address_undone', target: String(out.npi), ip });
    return { statusCode: 200, headers: CORS, body: JSON.stringify({ ok: true }) };
  }
  if (action !== 'clear' && action !== 'block') {
    return { statusCode: 400, headers: CORS, body: JSON.stringify({ error: "action must be 'clear' or 'block'" }) };
  }

  // Bulk approve (UX plan 3.2). Only 'clear', only rows still pending, and
  // never a row with an OIG name match: those are decided one at a time.
  if (Array.isArray(body.npis)) {
    if (action !== 'clear') return { statusCode: 400, headers: CORS, body: JSON.stringify({ error: 'Only approval can be done in bulk' }) };
    const npis = [...new Set(body.npis.map(n => String(n || '').trim()))];
    if (!npis.length || npis.length > BULK_MAX || npis.some(n => !/^\d{10}$/.test(n))) {
      return { statusCode: 400, headers: CORS, body: JSON.stringify({ error: `1 to ${BULK_MAX} valid NPIs required` }) };
    }
    const list = npis.join(',');
    const reads = await Promise.all(['provider_profiles', 'provider_npis'].map(t =>
      fetch(`${env.SUPABASE_URL}/rest/v1/${t}?npi=in.(${list})&review_status=eq.pending&select=npi,review_reason`,
        { headers: svc, signal: AbortSignal.timeout(6000) }).then(r => r.ok ? r.json() : null).catch(() => null)));
    if (reads.some(r => !Array.isArray(r))) {
      return { statusCode: 503, headers: CORS, body: JSON.stringify({ error: 'Could not re-read the queue. Nothing was changed.' }) };
    }
    const reasonOf = {};
    reads.flat().forEach(r => { reasonOf[r.npi] = r.review_reason; });
    const results = [];
    for (const n of npis) {
      if (!(n in reasonOf)) { results.push({ npi: n, ok: false, error: 'Not pending' }); continue; }
      if (!ReviewCodes.bulkOk(reasonOf[n])) { results.push({ npi: n, ok: false, error: 'OIG name match: decide on its own' }); continue; }
      const r = await decide(n, 'clear', null);
      results.push({ npi: n, ok: r.statusCode === 200, ...(r.statusCode === 200 ? {} : { error: r.body.error }) });
    }
    return { statusCode: 200, headers: CORS, body: JSON.stringify({ ok: results.every(r => r.ok), results }) };
  }

  const one = await decide(String(body.npi || '').trim(), action, body.note);
  return { statusCode: one.statusCode, headers: CORS, body: JSON.stringify(one.body) };

  async function decide(npi, action, note) {
  if (!/^\d{10}$/.test(npi)) return { statusCode: 400, body: { error: 'Valid NPI required' } };

  const patch = action === 'clear'
    ? { review_status: 'clear', review_reason: null }
    // providers-public and patient-match publish only review_status='clear',
    // so 'blocked' stays hidden, and it is distinguishable from never-reviewed.
    : { review_status: 'blocked', review_reason: String(note || 'Confirmed OIG exclusion').slice(0, 300) };

  // An account's own NPI, else one added to an account (migration 044).
  let kind = 'account';
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/provider_profiles?npi=eq.${npi}`, {
    method: 'PATCH', headers: { ...svc, Prefer: 'return=representation' }, body: JSON.stringify(patch)
  });
  if (!res.ok) return { statusCode: 500, body: { error: 'Update failed' } };
  let changed = await res.json().catch(() => []);
  let removed = false;
  if (!Array.isArray(changed) || !changed.length) {
    kind = 'added';
    // Rejecting an added NPI takes it off the account instead of leaving a
    // blocked row there: a blocked row would keep the NPI claimed (one owner
    // per NPI, migration 044), so the real practice could never register it.
    // Its insurance rows go with it (on delete cascade). The reason is kept in
    // audit_log; adding it again runs every check afresh.
    const res2 = action === 'block'
      ? await fetch(`${env.SUPABASE_URL}/rest/v1/provider_npis?npi=eq.${npi}`, {
          method: 'DELETE', headers: { ...svc, Prefer: 'return=representation' } })
      : await fetch(`${env.SUPABASE_URL}/rest/v1/provider_npis?npi=eq.${npi}`, {
          method: 'PATCH', headers: { ...svc, Prefer: 'return=representation' }, body: JSON.stringify(patch) });
    changed = res2.ok ? await res2.json().catch(() => []) : [];
    removed = action === 'block' && Array.isArray(changed) && changed.length > 0;
    if (removed && changed[0].id) await forgetName(env, changed[0].id);
  }
  if (!Array.isArray(changed) || !changed.length) {
    return { statusCode: 404, body: { error: 'No provider with that NPI' } };
  }

  const reason = action === 'block'
    ? String(note || (kind === 'added' ? 'Not the account holder\'s NPI' : 'Confirmed OIG exclusion')).slice(0, 300) : null;
  await audit(env, { actor_role: 'admin', action: removed ? 'provider_npi_rejected_removed' : 'provider_review_' + action, target: npi, ip,
    detail: { kind, ...(reason ? { reason } : {}), ...(removed ? { account: changed[0].account_id } : {}) } });
  return { statusCode: 200, body: { ok: true, npi, action, removed } };
  }
};
