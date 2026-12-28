'use strict';
// May this street address be published? (2026-12-28; docs/SECURITY.md, migration 072)
//
// The database holds the rule: address_class() answers workplace, unknown or home,
// and its triggers blank the directory's own rows. This file is for addresses that
// never pass through those tables: a live NPPES answer, and what a practice typed
// in the portal. Ask before any of them leaves a function.
//   workplace  publish it
//   unknown    no street, pin, directions or distance; the phone stays
//   home       the same, and no phone or fax
// No answer from the database counts as home: a failed check must not publish one.

const HIDDEN_TEXT = 'Exact address not shown';
const headers = env => ({ apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' });
const BATCH = 400;

// places: [{npi, address, address2, zip}] -> one class each, in order.
async function classesOf(env, places, doFetch) {
  const out = places.map(() => 'home');
  if (!places.length || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return out;
  const parts = [];
  for (let i = 0; i < places.length; i += BATCH) parts.push(i);
  await Promise.all(parts.map(async from => {
    try {
      const r = await (doFetch || fetch)(`${env.SUPABASE_URL}/rest/v1/rpc/address_classes`, { method: 'POST', headers: headers(env), signal: AbortSignal.timeout(6000),
        body: JSON.stringify({ p: places.slice(from, from + BATCH).map(p => ({ npi: String(p.npi || ''), address: p.address || '', address2: p.address2 || '', zip: String(p.zip || '') })) }) });
      if (!r.ok) return;
      const rows = await r.json();
      if (Array.isArray(rows)) for (const x of rows) if (['workplace', 'unknown', 'home'].includes(x.class) && from + x.i < out.length) out[from + x.i] = x.class;
    } catch (e) { /* stays home */ }
  }));
  return out;
}

// The middle of each ZIP, where a hidden listing is placed. {} when it cannot be read.
async function zipPoints(env, zips, doFetch) {
  const want = [...new Set(zips.map(z => String(z || '').slice(0, 5)).filter(z => /^\d{5}$/.test(z)))], at = {};
  if (!want.length) return at;
  try {
    const r = await (doFetch || fetch)(`${env.SUPABASE_URL}/rest/v1/zip_geo?zip=in.(${want.slice(0, 300).join(',')})&select=zip,lat,lon&limit=1000`, { headers: headers(env), signal: AbortSignal.timeout(5000) });
    if (r.ok) for (const x of await r.json()) if (x.lat != null && x.lon != null) at[x.zip] = { lat: +x.lat, lng: +x.lon };
  } catch (e) { /* no point: the listing has no place on the map */ }
  return at;
}

module.exports = { classesOf, zipPoints, HIDDEN_TEXT };
