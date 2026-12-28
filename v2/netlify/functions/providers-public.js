// providers-public.js
// Public, read-only lookup of REGISTERED providers by NPI, used to enrich the map
// and the care navigator with details only the provider can supply: whether they
// are accepting new patients, offer telehealth, and which payers they take.
//
// provider_profiles is RLS self-only, so this runs under the service role. That
// makes the allowlist below the security boundary: every field returned here is
// published to anyone, and NOTHING that identifies the account (id, email) or is
// patient data may be added to it. Providers opt into this by registering.
//
// Env vars: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ENHANCED_LISTINGS
//   ENHANCED_LISTINGS (2026-12-22, a trial): comma-separated NPIs whose claimed,
//   verified, cleared listing the patient app draws larger. Empty means nobody.
//   It adds `enhanced: true` to those listings and changes nothing else, order
//   included; a listing without it carries no such field.

const Enhanced = require('../../assets/enhanced-listing.js');
const { classesOf, zipPoints } = require('./lib/shown-address');

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json'
};

// Safe to publish. `id` is deliberately absent: it is the auth user id.
// taxonomy_code is the NUCC code NPPES gave at sign-up, public in the registry.
// address_line, phone and a location's coordinates are read here but published only
// through hideHomes below: a street needs evidence of a workplace (migration 072).
const PUBLIC_COLUMNS = 'npi,npi_verified,accepting_new_patients,telehealth,bio,org_name,first_name,last_name,address_line,city,state,zip,phone,taxonomy_code,taxonomy_desc,office_hours,hours_note,booking_mode,booking_url';
// Availability columns arrive with migration 005. Until it runs, selecting them
// 400s and would take the whole endpoint down with it — including the verified
// badge, which already works. Fall back to the columns that definitely exist.
const BASE_COLUMNS = 'npi,npi_verified,accepting_new_patients,telehealth,bio,org_name,first_name,last_name,city,state,zip,phone,taxonomy_desc';
// Locations arrive with migration 006; absent until it runs.
// `id` finds the location's confirmed date and is stripped before publishing.
const LOCATION_COLUMNS = 'id,provider_id,npi,label,address_line,city,state,zip,latitude,longitude,verified,is_primary,phone,accepting_new_patients,telehealth,office_hours,hours_note';

const MAX_NPIS = 80;

// NPIs added to an account (provider_npis, migration 044): each is its own
// listing with the same published fields as PUBLIC_COLUMNS, and only once its
// review_status is 'clear'. `id` and `account_id` are never selected.
const ADDED_COLUMNS = 'npi,accepting_new_patients,telehealth,bio,org_name,first_name,last_name,address_line,city,state,zip,phone,taxonomy_code,taxonomy_desc,office_hours,hours_note,booking_mode,booking_url';

// PostgREST caps every response at 1000 rows regardless of `limit`, and a
// truncated reply is byte-for-byte indistinguishable from a complete one. The
// `?all=1` path asked for `limit=500` with no loop at all, so once registered
// providers passed 500 the map would silently stop drawing some of their pins
// — the exact bug already found and fixed in market-score.js and patient.js.
// There is only one registered provider today, so this was latent rather than
// observed, but it is the same class of bug and the fix is the same shape:
// walk with a keyset cursor rather than trust a single page.
const ALL_PAGE_CAP = 20000;
async function pagedAll(url, key, headers) {
  const rows = [];
  let cursor = '';
  while (rows.length < ALL_PAGE_CAP) {
    const seek = cursor === '' ? '' : `&${key}=gt.${encodeURIComponent(cursor)}`;
    const res = await fetch(`${url}${seek}&order=${key}&limit=1000`,
      { headers, signal: AbortSignal.timeout(6000) });
    if (!res.ok) return { rows, ok: rows.length > 0, truncated: false, status: res.status };
    const batch = await res.json();
    if (!Array.isArray(batch) || !batch.length) return { rows, ok: true, truncated: false };
    if (batch.length < 1000) { rows.push(...batch); return { rows, ok: true, truncated: false }; }
    // The key can repeat (one NPI on two accounts), so a full page drops its last
    // value and the next page reads it whole, as market-score's pagedGet does.
    const last = batch[batch.length - 1][key];
    let keep = batch.length;
    while (keep && batch[keep - 1][key] === last) keep--;
    const next = keep ? batch[keep - 1][key] : null;
    if (next == null || next === cursor) { rows.push(...batch); return { rows, ok: true, truncated: true }; }
    rows.push(...batch.slice(0, keep));
    cursor = next;
  }
  return { rows, ok: true, truncated: true };
}

// The day each listing's practice last confirmed its details (migration 067), as
// {listing id: date}. Its own query: before 067, or when it fails, listings are
// published as always without a date, and the review filter is never touched.
async function loadConfirmed(env, svc, npis) {
  const base = `${env.SUPABASE_URL}/rest/v1/listing_confirmations?select=listing_id,confirmed_on`;
  let rows;
  if (npis) {
    const r = await fetch(`${base}&npi=in.(${npis.join(',')})&limit=1000`, { headers: svc, signal: AbortSignal.timeout(6000) });
    rows = r.ok ? await r.json() : [];
  } else rows = (await pagedAll(base, 'listing_id', svc)).rows;
  const by = {};
  for (const c of (Array.isArray(rows) ? rows : [])) by[c.listing_id] = c.confirmed_on;
  return by;
}

// Cleared added NPIs (all, or the ones asked for) with their payer names.
async function loadAdded(env, svc, npis) {
  if (npis && !npis.length) return [];
  const base = `${env.SUPABASE_URL}/rest/v1/provider_npis?review_status=eq.clear`;
  let rows;
  if (npis) {
    const r = await fetch(`${base}&npi=in.(${npis.join(',')})&select=id,${ADDED_COLUMNS}`, { headers: svc, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return [];
    rows = await r.json();
  } else {
    const page = await pagedAll(`${base}&select=id,${ADDED_COLUMNS}`, 'npi', svc);
    if (!page.ok) return [];
    rows = page.rows;
  }
  if (!Array.isArray(rows) || !rows.length) return [];
  const byId = {};
  rows.forEach(r => { byId[r.id] = r; r.payers = []; });
  const ids = Object.keys(byId);
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    for (let offset = 0; offset < ALL_PAGE_CAP; offset += 1000) {
      const res = await fetch(`${env.SUPABASE_URL}/rest/v1/provider_npi_insurance?npi_id=in.(${chunk.join(',')})&select=npi_id,payer_name` +
        `&order=npi_id,payer_name&limit=1000&offset=${offset}`, { headers: svc, signal: AbortSignal.timeout(6000) });
      if (!res.ok) break;
      const batch = await res.json();
      if (!Array.isArray(batch) || !batch.length) break;
      batch.forEach(b => { if (byId[b.npi_id] && b.payer_name) byId[b.npi_id].payers.push(b.payer_name); });
      if (batch.length < 1000) break;
    }
  }
  // `id` is only for the confirmed date below; the handler never publishes it.
  return rows;
}

// Takes the street, pin and (at a home) phone off every address with no evidence of
// a workplace. The practice confirms one in the portal. A hidden place keeps its city
// and ZIP, and the middle of that ZIP so area searches still find it.
async function hideHomes(env, providers) {
  const spots = [];
  for (const p of Object.values(providers)) {
    spots.push({ npi: p.npi, address: p.address_line, zip: p.zip, on: p });
    for (const l of p.locations) spots.push({ npi: p.npi, address: l.address_line, zip: l.zip, on: l });
  }
  const cls = await classesOf(env, spots);
  const at = await zipPoints(env, spots.filter((s, i) => cls[i] !== 'workplace' && 'latitude' in s.on).map(s => s.zip));
  spots.forEach((s, i) => {
    if (cls[i] === 'workplace') return;
    s.on.address_line = null; s.on.address_hidden = true;
    if ('latitude' in s.on) {
      const c = s.on.latitude != null && at[String(s.zip || '').slice(0, 5)];
      s.on.latitude = c ? c.lat : null; s.on.longitude = c ? c.lng : null;
    }
    if (cls[i] === 'home') s.on.phone = null;
  });
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: CORS, body: '' };

  const env = process.env;
  let raw = '';
  if (event.httpMethod === 'GET') {
    raw = (event.queryStringParameters || {}).npis || '';
  } else if (event.httpMethod === 'POST') {
    try { raw = String((JSON.parse(event.body || '{}')).npis || ''); }
    catch { return { statusCode: 400, headers: CORS, body: JSON.stringify({ error: 'Invalid JSON' }) }; }
  } else {
    return { statusCode: 405, headers: CORS, body: JSON.stringify({ error: 'GET or POST only' }) };
  }

  // Registered providers are far rarer than clinics on the map, so the map asks for
  // all of them once and joins locally rather than batching NPI lists per search.
  const wantAll = event.httpMethod === 'GET' && (event.queryStringParameters || {}).all === '1';

  const npis = [...new Set(String(raw).split(',').map(s => s.trim()).filter(s => /^\d{10}$/.test(s)))].slice(0, MAX_NPIS);
  if (!npis.length && !wantAll) return { statusCode: 200, headers: CORS, body: JSON.stringify({ providers: {} }) };

  const svc = {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`
  };
  // The npi=in.(...) path is bounded by MAX_NPIS (80) and can never truncate.
  // `?all=1` has no such bound — it is exactly the case pagedAll exists for.
  const filter = wantAll ? 'npi=not.is.null' : `npi=in.(${npis.join(',')})`;
  const inList = `(${npis.join(',')})`;

  // Only listings that passed exclusion screening are published: 'pending' is
  // awaiting review and 'blocked' is a confirmed OIG exclusion. This used to be
  // not.eq.pending, which let 'blocked' through -- the one state that must
  // never reach a patient. If the review column does not exist yet (migration
  // 004 not run) the query 400s, and only THAT falls back to the unfiltered
  // form: before the migration there is nothing flagged to hide. A timeout or
  // 5xx must not, or a flaky request would publish flagged listings.
  const REVIEW_FILTER = 'review_status=eq.clear';

  let truncated = false;
  // False once a fallback drops the review filter: then nothing here is known
  // to be cleared, so nothing is enhanced.
  let cleared = true;

  try {
    let rows;
    if (wantAll) {
      let page = await pagedAll(
        `${env.SUPABASE_URL}/rest/v1/provider_profiles?${filter}&${REVIEW_FILTER}&select=${PUBLIC_COLUMNS}`,
        'npi', svc);
      if (!page.ok && page.status === 400) {
        cleared = false;
        page = await pagedAll(
          `${env.SUPABASE_URL}/rest/v1/provider_profiles?${filter}&select=${PUBLIC_COLUMNS}`, 'npi', svc);
      }
      // Neither worked: retry without the availability columns, in case
      // migration 005 has not been applied yet.
      if (!page.ok && page.status === 400) {
        page = await pagedAll(
          `${env.SUPABASE_URL}/rest/v1/provider_profiles?${filter}&select=${BASE_COLUMNS}`, 'npi', svc);
      }
      if (!page.ok) throw new Error('profile lookup failed');
      rows = page.rows;
      truncated = page.truncated;
    } else {
      let profRes = await fetch(
        `${env.SUPABASE_URL}/rest/v1/provider_profiles?${filter}&${REVIEW_FILTER}&select=${PUBLIC_COLUMNS}`,
        { headers: svc, signal: AbortSignal.timeout(6000) }
      );
      if (profRes.status === 400) {
        cleared = false;
        profRes = await fetch(
          `${env.SUPABASE_URL}/rest/v1/provider_profiles?${filter}&select=${PUBLIC_COLUMNS}`,
          { headers: svc, signal: AbortSignal.timeout(6000) }
        );
      }
      // Neither worked: retry without the availability columns, in case migration
      // 005 has not been applied yet.
      if (profRes.status === 400) {
        profRes = await fetch(
          `${env.SUPABASE_URL}/rest/v1/provider_profiles?${filter}&select=${BASE_COLUMNS}`,
          { headers: svc, signal: AbortSignal.timeout(6000) }
        );
      }
      if (!profRes.ok) throw new Error('profile lookup failed');
      rows = await profRes.json();
    }
    if (!Array.isArray(rows)) rows = [];

    // Added NPIs, with their own insurance. Additive: a missing table (044 not
    // applied) or a failed read leaves the account listings standing.
    const [added, confirmed] = await Promise.all([
      loadAdded(env, svc, wantAll ? null : npis).catch(() => []),
      loadConfirmed(env, svc, wantAll ? null : npis).catch(() => ({}))]);
    if (!rows.length && !added.length) {
      return { statusCode: 200, headers: CORS, body: JSON.stringify({ providers: {} }) };
    }

    // Insurance is keyed by provider id, which we must not expose, so resolve it
    // through a second query and fold the payer names into the NPI-keyed result.
    // Same truncation risk as the profile fetch above when wantAll, so it gets
    // the same paged treatment rather than a bare limit=500.
    let idRows;
    if (wantAll) {
      const idPage = await pagedAll(`${env.SUPABASE_URL}/rest/v1/provider_profiles?npi=not.is.null&select=id,npi`, 'npi', svc);
      idRows = idPage.rows;
      truncated = truncated || idPage.truncated;
    } else {
      const idRes = await fetch(
        `${env.SUPABASE_URL}/rest/v1/provider_profiles?npi=in.${inList}&select=id,npi`,
        { headers: svc, signal: AbortSignal.timeout(6000) }
      );
      idRows = idRes.ok ? await idRes.json() : [];
    }
    const npiById = {}, confirmedOn = {};   // confirmedOn: the account's own listing, by NPI
    for (const r of (Array.isArray(idRows) ? idRows : [])) { npiById[r.id] = r.npi; confirmedOn[r.npi] = confirmed[r.id] || null; }

    // provider_insurance and provider_locations are both fetched with an
    // `in.(...)` over provider ids and no `limit`. Two separate ceilings apply
    // once the id list is long enough (which `?all=1` makes possible): the
    // PostgREST 1000-row response cap (max 50 payers/provider means 20
    // providers alone can produce 1000 insurance rows), and the URL-length
    // limit of putting thousands of UUIDs in one query string. Chunking the
    // `in.()` list AND paging each chunk's response handles both.
    //
    // Paged by OFFSET within a chunk, not by pagedAll's keyset: provider_id is
    // not unique in these tables (one provider has many payers), so a
    // `provider_id=gt.<last>` cursor skipped every remaining row of whichever
    // provider straddled a 1000-row page boundary. A chunk is at most
    // 100 providers x 50 payers, so the offsets stay small. `order` adds a
    // tiebreaker after provider_id so OFFSET pages are stable.
    const ID_BATCH = 100;
    async function fetchByProviderIds(table, selectCols, order) {
      const out = [];
      for (let i = 0; i < ids.length; i += ID_BATCH) {
        const chunk = ids.slice(i, i + ID_BATCH);
        const inClause = `(${chunk.map(x => `"${x}"`).join(',')})`;
        for (let offset = 0; offset < ALL_PAGE_CAP; offset += 1000) {
          const res = await fetch(
            `${env.SUPABASE_URL}/rest/v1/${table}?provider_id=in.${inClause}&select=${selectCols}` +
            `&order=${order}&limit=1000&offset=${offset}`,
            { headers: svc, signal: AbortSignal.timeout(6000) });
          if (!res.ok) break;
          const batch = await res.json();
          if (!Array.isArray(batch) || !batch.length) break;
          out.push(...batch);
          if (batch.length < 1000) break;
        }
      }
      return out;
    }

    const payersByNpi = {};
    const ids = Object.keys(npiById);
    if (ids.length) {
      const insRows = await fetchByProviderIds('provider_insurance', 'provider_id,payer_name', 'provider_id,payer_name');
      for (const row of insRows) {
        const npi = npiById[row.provider_id];
        if (!npi || !row.payer_name) continue;
        (payersByNpi[npi] = payersByNpi[npi] || []).push(row.payer_name);
      }
    }

    // Practice locations (migration 006). A provider can list more than one
    // site, and only the one tied to the registered NPI is NPPES-verified --
    // `verified` per location is what lets the map ring them differently.
    // Missing table means the migration has not run: publish none rather than
    // failing the whole overlay, which still carries the verified badge.
    const locsByNpi = {};
    if (ids.length) {
      try {
        const locRows = await fetchByProviderIds('provider_locations', LOCATION_COLUMNS, 'provider_id,address_line,label');
        for (const row of locRows) {
          const npi = npiById[row.provider_id];
          if (!npi) continue;
          const { provider_id, id, ...pub } = row;   // never publish the auth user id
          if (confirmed[id]) pub.confirmed_on = confirmed[id];
          (locsByNpi[npi] = locsByNpi[npi] || []).push(pub);
        }
      } catch (e) { /* locations are additive; the overlay stands without them */ }
    }

    const providers = {};
    for (const r of rows) {
      providers[r.npi] = {
        npi: r.npi,
        registered: true,
        verified: !!r.npi_verified,
        accepting_new_patients: r.accepting_new_patients,
        telehealth: r.telehealth,
        org_name: r.org_name || null,
        name: r.org_name || [r.first_name, r.last_name].filter(Boolean).join(' ') || null,
        city: r.city || null,
        state: r.state || null,
        zip: r.zip || null,
        phone: r.phone || null,
        specialty: r.taxonomy_desc || null, taxonomy_code: r.taxonomy_code || null,
        address_line: r.address_line || null,
        bio: r.bio || null,
        locations: locsByNpi[r.npi] || [],
        office_hours: r.office_hours || null,
        hours_note: r.hours_note || null,
        booking_mode: r.booking_mode || 'phone',
        booking_url: Enhanced.httpsUrl(r.booking_url),
        payers: payersByNpi[r.npi] || []
      };
      if (confirmedOn[r.npi]) providers[r.npi].confirmed_on = confirmedOn[r.npi];
    }

    for (const a of added) {
      if (providers[a.npi]) continue;
      providers[a.npi] = {
        npi: a.npi, registered: true, verified: true,
        accepting_new_patients: a.accepting_new_patients, telehealth: a.telehealth,
        org_name: a.org_name || null,
        name: a.org_name || [a.first_name, a.last_name].filter(Boolean).join(' ') || null,
        city: a.city || null, state: a.state || null, zip: a.zip || null, phone: a.phone || null,
        specialty: a.taxonomy_desc || null, taxonomy_code: a.taxonomy_code || null, address_line: a.address_line || null, bio: a.bio || null,
        locations: [], office_hours: a.office_hours || null, hours_note: a.hours_note || null,
        booking_mode: a.booking_mode || 'phone', booking_url: Enhanced.httpsUrl(a.booking_url),
        payers: a.payers || []
      };
      if (confirmed[a.id]) providers[a.npi].confirmed_on = confirmed[a.id];
    }

    await hideHomes(env, providers);

    // Added NPIs are read with review_status=eq.clear and no fallback, so they
    // are cleared either way.
    const own = new Set(rows.map(r => r.npi));
    for (const npi of Enhanced.parseNpis(env.ENHANCED_LISTINGS)) {
      const p = Object.prototype.hasOwnProperty.call(providers, npi) ? providers[npi] : null;
      if (p && p.verified && (cleared || !own.has(npi))) p.enhanced = true;
    }

    return {
      statusCode: 200,
      headers: { ...CORS, 'Cache-Control': 'public, max-age=120' },
      body: JSON.stringify({ providers })
    };
  } catch (e) {
    // The map must still render if this enrichment is unavailable
    return { statusCode: 200, headers: CORS, body: JSON.stringify({ providers: {}, degraded: true }) };
  }
};
