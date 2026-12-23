// lib/name-review.js
// A new public name waits for an admin (2026-12-23, migration 068). Used by
// profile.js (the account's own NPI), provider-npis.js (added NPIs) and
// admin-review.js. The current name stays on the listing until it is approved, so
// nothing that reads org_name has to know about any of this.
//
// Before 068 is applied the table answers 404: loadNames says ready:false and the
// callers save the name directly, as they always have.

'use strict';
const { randomUUID } = require('crypto');

const MAX_NAME = 120;
const TABLE = 'listing_name_changes';
const rest = (env, path, init = {}) => fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, {
  ...init,
  headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  signal: AbortSignal.timeout(6000)
});

const registryName = p => [p.first_name, p.last_name].filter(Boolean).join(' ');
const publicName = p => p.org_name || registryName(p) || null;
// What the practice is shown. An approved name is simply its name, so nothing.
const shown = (row, listing) => (row && (row.status === 'pending' || row.status === 'rejected')
  ? { status: row.status, name: row.proposed_name || registryName(listing) || null, since: row.requested_at } : null);

// The account's name requests by listing id. Throws when the read fails.
async function loadNames(env, accountId) {
  const r = await rest(env, `${TABLE}?account_id=eq.${encodeURIComponent(accountId)}&select=listing_id,proposed_name,status,request_id,requested_at&limit=1000`);
  if (r.status === 404) return { ready: false, by: {} };
  if (!r.ok) throw new Error('names HTTP ' + r.status);
  const by = {};
  for (const row of await r.json()) by[row.listing_id] = row;
  return { ready: true, by };
}

// Holds `typed` for `listing` ({id, npi, org_name, first_name, last_name,
// entity_type}, already checked to be the account's). Typing the current name
// again withdraws whatever was waiting.
//   {status: 200, change} | {status: 400 | 503, error}
async function holdName(env, accountId, listing, names, typed) {
  if (typed != null && typeof typed !== 'string') return { status: 400, error: 'That name is not valid.' };
  const name = String(typed || '').replace(/\s+/g, ' ').trim() || null;
  if (name && name.length > MAX_NAME) return { status: 400, error: `A name can be at most ${MAX_NAME} characters.` };
  if (!name && (!registryName(listing) || Number(listing.entity_type) === 2)) return { status: 400, error: 'Enter the name patients should see.' };
  const now = names.by[listing.id];
  const failed = { status: 503, error: 'The new name did not save. Try again.' };
  try {
    // The same words as patients see now, typed or left blank: nothing to review.
    if ((name || registryName(listing)) === publicName(listing)) {
      if (now && !(await rest(env, `${TABLE}?listing_id=eq.${listing.id}&account_id=eq.${encodeURIComponent(accountId)}`, { method: 'DELETE' })).ok) return failed;
      return { status: 200, change: null };
    }
    if (now && now.status === 'pending' && now.proposed_name === name) return { status: 200, change: shown(now, listing) };
    const row = { listing_id: listing.id, account_id: accountId, npi: String(listing.npi).trim(), proposed_name: name,
      status: 'pending', request_id: randomUUID(), requested_at: new Date().toISOString(), decided_at: null };
    const r = await rest(env, `${TABLE}?on_conflict=listing_id`, { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row) });
    return r.ok ? { status: 200, change: shown(row, listing) } : failed;
  } catch { return failed; }
}

// A removed listing takes its request with it. Best effort: a request with no
// listing is never shown to a reviewer and can never be approved.
async function forgetName(env, listingId) {
  try { await rest(env, `${TABLE}?listing_id=eq.${listingId}`, { method: 'DELETE' }); } catch { /* as above */ }
}

const OWN = 'id,npi,org_name,first_name,last_name,entity_type,city,state,zip,review_status';
// Every waiting name, for the admin page: [{npi, kind: 'name', request_id, ...}].
// [] before 068; throws when a read fails, so the page can say so.
async function waitingNames(env) {
  const r = await rest(env, `${TABLE}?status=eq.pending&select=listing_id,npi,proposed_name,request_id,requested_at&order=requested_at&limit=200`);
  if (r.status === 404) return [];
  if (!r.ok) throw new Error('names HTTP ' + r.status);
  const rows = await r.json();
  if (!rows.length) return [];
  const ids = rows.map(x => x.listing_id).join(',');
  const reads = await Promise.all([rest(env, `provider_profiles?id=in.(${ids})&select=${OWN}`), rest(env, `provider_npis?id=in.(${ids})&select=${OWN}`)]);
  if (!reads[0].ok || (!reads[1].ok && reads[1].status !== 404)) throw new Error('listings did not load');
  const at = {};
  for (const x of reads) for (const l of (x.ok ? await x.json() : [])) at[l.id] = l;
  return rows.filter(x => at[x.listing_id]).map(x => {
    const l = at[x.listing_id];
    return { npi: l.npi, kind: 'name', request_id: x.request_id, current_name: publicName(l), proposed_name: x.proposed_name || registryName(l),
      registry_person: registryName(l) || null, to_registry_name: !x.proposed_name, entity_type: l.entity_type, city: l.city, state: l.state, zip: l.zip,
      live: l.review_status === 'clear', waiting_since: x.requested_at, reason_codes: ['new_name'], matches: [] };
  });
}

// Approves or rejects one request by its request_id. The request is claimed first,
// so a name sent after the reviewer opened the page is never approved unseen.
async function decideName(env, requestId, approve) {
  const gone = { statusCode: 409, body: { error: 'This name was changed or decided since you opened the page. Reload to see the latest.' } };
  const failed = { statusCode: 503, body: { error: 'That did not save. Nothing was changed. Try again.' } };
  const claim = (from, set) => rest(env, `${TABLE}?request_id=eq.${requestId}&status=eq.${from}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(set) });
  let row;
  try {
    const r = await claim('pending', { status: approve ? 'approved' : 'rejected', decided_at: new Date().toISOString() });
    if (!r.ok) return failed;
    row = (await r.json())[0];
  } catch { return failed; }
  if (!row) return gone;
  const done = { statusCode: 200, body: { ok: true, npi: row.npi, action: approve ? 'approve_name' : 'reject_name' }, listing: row.listing_id };
  if (!approve) return done;
  let wrote = false, answered = true;
  for (const t of ['provider_profiles', 'provider_npis']) {
    if (wrote || !answered) break;
    try {
      const r = await rest(env, `${t}?id=eq.${row.listing_id}&npi=eq.${String(row.npi).trim()}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ org_name: row.proposed_name }) });
      if (r.ok) wrote = (await r.json()).length > 0; else if (r.status !== 404) answered = false;
    } catch { answered = false; }
  }
  if (wrote) return done;
  if (answered) return { statusCode: 404, body: { error: 'That listing is no longer on ProviderPulse.' } };
  // Put it back in the queue, so a failed write is never a silent approval.
  try { if ((await claim('approved', { status: 'pending', decided_at: null })).ok) return failed; } catch { /* below */ }
  return { statusCode: 503, body: { error: 'The name did not go live. Ask the practice to send it again.' } };
}

module.exports = { loadNames, holdName, forgetName, waitingNames, decideName, shown };
