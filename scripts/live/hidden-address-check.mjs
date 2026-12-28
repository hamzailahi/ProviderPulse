// Can a visitor find an address we hide? (2026-12-28, migration 072)
//
// Read only, with the public key the pages use. Three questions:
//  1. Are the private tables and functions closed?
//  2. Does any row marked hidden still carry a street, or a pin that is not its ZIP's
//     middle, or (a home) a phone?
//  3. For a sample of hidden listings, take the real street and phone from the federal
//     registry, which is public, and look for them in every answer the site gives:
//     tables, functions, and searches BY that street and phone.
// Prints counts, never a name, NPI, street or phone. Exit 1 on any leak, 2 when
// something could not be read: a failed read never counts as clean.
//
// node scripts/live/hidden-address-check.mjs [site]    before 072 it says so and stops

const SITE = process.argv[2] || 'https://providerpulse-v2.netlify.app';
const KEY = process.env.PUBLIC_KEY || 'sb_publishable_20jR_VjWJuUyj2_oiaHeZg_8VWHlJbQ';
const REST = (process.env.REST_URL || 'https://khkmdultmrggpfvkbfzj.supabase.co') + '/rest/v1/';
const NPPES = process.env.NPPES_URL || 'https://npiregistry.cms.hhs.gov/api/';
const SAMPLE = 24;
const PRIVATE = ['listing_private', 'workplace_addresses', 'home_addresses', 'address_choices', 'address_marks', 'address_rule', 'listing_counts_exact', 'cms_provider_cache'];
// Arguments that name no real listing, so even an open function would change nothing.
const NOBODY = '0000000000';
const FNS = { address_classes: { p: [] }, address_recheck: { npis: [] }, offices_recheck: { p_npi: NOBODY }, listing_keys: { p_npi: NOBODY },
  address_mark_home: { p_npi: NOBODY, p_source: 'visitor' }, address_confirm_work: { p_npi: NOBODY, p_source: 'provider', p_places: [] }, address_review: { p_id: -1, p_action: 'keep' } };
const H = { apikey: KEY, Authorization: 'Bearer ' + KEY };

let leaks = 0, unread = 0;
const say = (good, text) => { console.log(`- ${good ? 'ok' : '**LEAK**'}: ${text}`); if (!good) leaks++; };
async function read(url, opt = {}) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { ...opt, signal: AbortSignal.timeout(20000) });
      if (r.status < 500 && r.status !== 429) return { status: r.status, text: await r.text() };
    } catch { /* again */ }
    await new Promise(k => setTimeout(k, 1500 * (i + 1)));
  }
  unread++;
  return { status: 0, text: '' };
}
const table = async (q, opt) => { const r = await read(REST + q, { ...opt, headers: { ...H, ...(opt || {}).headers } }); let rows = null; try { rows = JSON.parse(r.text); } catch { /* not JSON */ } return { ...r, rows: Array.isArray(rows) ? rows : null }; };
const flat = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const digits = s => String(s || '').replace(/\D/g, '');

const first = await table('clinics?address_hidden=is.true&select=npi&limit=1');
if (first.status === 400) { console.log('Migration 072 is not applied: nothing is hidden yet.'); process.exit(0); }
console.log('## Hidden address check\n');

// 1. closed doors
// 401 or 403 is closed. 404 is a wrong name, which proves nothing.
const shut = (r, bad) => { if (r.status === 404) unread++; else if (r.status && ![401, 403].includes(r.status)) bad(); };
const open = [];
for (const t of PRIVATE) { const r = await table(t + '?select=*&limit=1'); shut(r, () => open.push(t)); }
say(!open.length, open.length ? 'a visitor can read ' + open.join(', ') : `${PRIVATE.length} private tables are closed`);
const run = [];
for (const f of Object.keys(FNS)) { const r = await read(REST + 'rpc/' + f, { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify(FNS[f]) }); shut(r, () => run.push(f)); }
say(!run.length, run.length ? 'a visitor can run ' + run.join(', ') : `${Object.keys(FNS).length} private functions are closed`);

// 2. rows marked hidden
const hidden = [];
for (const [t, extra] of [['clinics', ''], ['provider_individuals', 'nppes_address,nppes_latitude,'], ['clinic_secondary_locations', '']]) {
  const npi = t === 'clinic_secondary_locations' ? 'npi:parent_npi' : 'npi';
  const bad = await table(`${t}?address_hidden=is.true&address=not.is.null&select=id:${t === 'provider_individuals' ? 'npi' : 'id'}&limit=1`);
  if (!bad.rows) { unread++; console.log(`- could not read ${t}`); continue; }
  say(!bad.rows.length, `${t}: no hidden row carries a street`);
  // Whole ZIPs, so the sample is not the first page of the table.
  const rows = [];
  for (const zip of ['38017', '11201', '77005', '90011', '60614', '33139']) {
    const r = await table(`${t}?address_hidden=is.true&zip=like.${zip}*&select=${npi},zip,address,latitude,longitude${t === 'clinic_secondary_locations' ? '' : ',phone'}${extra ? ',' + extra.slice(0, -1) : ''}&limit=200`);
    if (r.rows) rows.push(...r.rows); else unread++;
  }
  const zips = [...new Set(rows.map(r => String(r.zip).slice(0, 5)))];
  const geo = zips.length ? await table(`zip_geo?zip=in.(${zips.join(',')})&select=zip,lat,lon`) : { rows: [] };
  if (!geo.rows) { unread++; continue; }
  const mid = Object.fromEntries(geo.rows.map(g => [g.zip, g]));
  const off = rows.filter(r => r.latitude != null && !(mid[String(r.zip).slice(0, 5)] && Math.abs(r.latitude - mid[String(r.zip).slice(0, 5)].lat) < 0.0002 && Math.abs(r.longitude - mid[String(r.zip).slice(0, 5)].lon) < 0.0002));
  say(!off.length, `${t}: ${rows.length} hidden rows in 6 ZIPs, ${off.length} with a pin of their own`);
  if (t !== 'clinic_secondary_locations') for (let i = 0; i < rows.length; i += Math.max(1, Math.floor(rows.length / (SAMPLE / 2)))) hidden.push({ ...rows[i], t });
}

// 3. the same listings, from outside
let checked = 0, streetHits = 0, phoneHits = 0, byStreet = 0, byPhone = 0;
for (const h of hidden.slice(0, SAMPLE)) {
  const reg = await read(`${NPPES}?version=2.1&number=${h.npi}`);
  let a; try { a = JSON.parse(reg.text).results[0].addresses.find(x => x.address_purpose === 'LOCATION'); } catch { /* none */ }
  const street = flat(a && a.address_1), phone = digits(a && a.telephone_number);
  if (street.length < 6) continue;
  checked++;
  const npi = String(h.npi), answers = await Promise.all([
    table(`${h.t}?npi=eq.${npi}&select=*`), table(`clinic_secondary_locations?parent_npi=eq.${npi}&select=*`), table(`clinician_medicare_sites?npi=eq.${npi}&select=*`),
    table(`cms_procedures_full?npi=eq.${npi}&select=*&limit=5`), table(`provider_profiles?npi=eq.${npi}&select=*`),
    read(`${SITE}/.netlify/functions/nppes-lookup?npi=${npi}`), read(`${SITE}/.netlify/functions/cms-provider?npi=${npi}`), read(`${SITE}/.netlify/functions/providers-public?npis=${npi}`)
  ]);
  if (answers.some(x => new RegExp('(^| )' + street.replace(/ /g, ' ') + '( |$)').test(flat(x.text)))) streetHits++;
  // Not nppes-lookup: a phone our copy lacks may be a new one at an address that is only unknown.
  if (!h.phone && phone.length === 10 && answers.filter((x, i) => i !== 5).some(x => digits(x.text.replace(/[^\d()\-. "]/g, '|').replace(/[()\-. ]/g, '')).includes(phone))) phoneHits++;
  const s = await table(`${h.t}?zip=like.${String(h.zip).slice(0, 5)}*&address=ilike.${encodeURIComponent('*' + a.address_1.trim() + '*')}&npi=eq.${npi}&select=npi`);
  if (!s.rows) unread++; else if (s.rows.length) byStreet++;
  if (!h.phone && phone) { const p = await table(`${h.t}?npi=eq.${npi}&phone=not.is.null&select=npi`); if (!p.rows) unread++; else if (p.rows.length) byPhone++; }
}
if (!checked && hidden.length) { unread++; console.log('- the federal registry gave no address to look for'); }
say(!streetHits, `${checked} hidden listings looked up everywhere: ${streetHits} show their street`);
say(!phoneHits, `${phoneHits} show a hidden phone`);
say(!byStreet && !byPhone, `searching by the real street or phone finds ${byStreet + byPhone}`);
console.log(`\n${leaks ? leaks + ' leak(s).' : 'No leak found.'}${unread ? ` ${unread} reads failed, so this is not a clean result.` : ''}`);
process.exit(leaks ? 1 : unread ? 2 : 0);
