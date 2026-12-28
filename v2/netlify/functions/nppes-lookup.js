// nppes-lookup.js
// Public. One NPI's record from the federal registry, for the listing page (a phone we
// have not stored) and the dashboard's popup.
//
// It answers with the fields below and no others (2026-12-28). It used to pass on the
// registry's whole answer, mailing address included, which is often a home. The street
// and phone now go out only as lib/shown-address.js allows; docs/SECURITY.md has the rule.
const { classesOf } = require('./lib/shown-address');

const BASIC = ['name', 'first_name', 'last_name', 'organization_name', 'credential', 'gender', 'status', 'sole_proprietor',
  'authorized_official_first_name', 'authorized_official_last_name', 'authorized_official_credential', 'authorized_official_title_or_position'];
const reply = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

exports.handler = async function(event) {
  if (event.httpMethod !== 'GET') return { statusCode: 405, body: 'Method not allowed' };
  const npi = event.queryStringParameters?.npi;
  // Strict 10 digits: this value goes into the NPPES query string, so anything else
  // (e.g. "1&limit=200&state=TX") made this an open NPPES search.
  if (!npi || !/^\d{10}$/.test(npi)) return reply(400, { error: 'Valid 10-digit NPI required' });

  let data;
  try {
    const r = await fetch(`https://npiregistry.cms.hhs.gov/api/?version=2.1&number=${npi}&limit=1`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return reply(502, { error: 'The registry did not answer' });
    data = await r.json();
  } catch (e) { return reply(502, { error: 'The registry did not answer' }); }
  const rec = data && Array.isArray(data.results) ? data.results[0] : null;
  if (!rec) return reply(200, { result_count: 0, results: [] });

  const loc = (rec.addresses || []).find(a => a.address_purpose === 'LOCATION');
  const addresses = [];
  if (loc) {
    const [cls] = await classesOf(process.env, [{ npi, address: loc.address_1, address2: loc.address_2, zip: loc.postal_code }]);
    const a = { address_purpose: 'LOCATION', city: loc.city || '', state: loc.state || '', postal_code: String(loc.postal_code || '').slice(0, 5) };
    if (cls === 'workplace') Object.assign(a, { address_1: loc.address_1 || '', address_2: loc.address_2 || '' });
    if (cls !== 'home') Object.assign(a, { telephone_number: loc.telephone_number || '', fax_number: loc.fax_number || '' });
    addresses.push(a);
  }
  const basic = {};
  for (const k of BASIC) if (rec.basic && rec.basic[k]) basic[k] = rec.basic[k];
  return reply(200, { result_count: 1, results: [{ number: npi, enumeration_type: rec.enumeration_type, last_updated: (rec.basic || {}).last_updated || null, basic,
    taxonomies: (rec.taxonomies || []).map(t => ({ code: t.code, desc: t.desc, primary: t.primary })), addresses }] });
};
