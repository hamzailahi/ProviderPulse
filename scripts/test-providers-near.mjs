// Tests for v2/netlify/functions/lib/providers-near.js, the market assistant's
// find_providers tool (rewritten 2026-10-22): it asks for the specialty's
// NUCC codes inside a location box instead of every listing in the area,
// lists organizations and individual clinicians separately, covers a radius
// or the map's ZIPs, and never reads a failed or capped lookup as "none".
//
// node scripts/test-providers-near.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { findProviders } = require('../v2/netlify/functions/lib/providers-near.js');
const TaxonomyMap = require('../v2/assets/taxonomy-map.js');

let pass = 0, fail = 0;
const check = (l, c, d) => { if (c) { pass++; console.log(`  PASS  ${l}`); } else { fail++; console.log(`  FAIL  ${l}${d ? '\n        ' + d : ''}`); } };
const env = { SUPABASE_URL: 'https://db.test', SUPABASE_ANON_KEY: 'anon' };
const GI = '207RG0100X', ENDO = '261QE0800X', FP = '207Q00000X';

function fakeDb(handlers) {
  const urls = [];
  const f = async (url) => {
    const u = decodeURIComponent(String(url)); urls.push(u);
    for (const [re, body] of handlers) if (re.test(u)) {
      if (body === 500) return { ok: false, status: 500, json: async () => ({ code: '57014' }) };
      return { ok: true, status: 200, json: async () => (typeof body === 'function' ? body(u) : body) };
    }
    return { ok: true, status: 200, json: async () => [] };
  };
  f.urls = urls;
  return f;
}
const centre = [/cdc_places\?zip=eq\./, [{ zip: '76117', lat: 32.80, lon: -97.27 }]];
const mapCentres = [/cdc_places\?measureid=eq\.DENTAL&zip=in/, [{ zip: '76117', lat: 32.80, lon: -97.27 }, { zip: '76180', lat: 32.86, lon: -97.22 }, { zip: '76104', lat: 32.73, lon: -97.32 }]];
const L = (npi, name, code, zip, lat, lon) => ({ npi, name, address: '1 SAMPLE ST', city: 'FORT WORTH', zip, primary_taxonomy: 'x', taxonomy_code: code, latitude: lat, longitude: lon });
const ORGS = [L('1', 'FORT WORTH ENDOSCOPY CENTERS', ENDO, '76104', 32.73, -97.32), L('2', 'TARRANT GASTROENTEROLOGY', GI, '76104', 32.731, -97.321), L('3', 'FAR GI', GI, '75201', 32.78, -96.80)];
const PEOPLE = [L('10', 'DR NEAR', GI, '76180', 32.86, -97.22), L('11', 'DR CITY', GI, '76104', 32.73, -97.32), L('12', 'DR FAMILY', FP, '76117', 32.80, -97.27)];
const page = rows => u => (u.includes('offset=0') ? rows : []);

// 1. Radius: the query names the codes and a box; rows are kept by distance
{
  const f = fakeDb([centre, [/\/clinics\?/, page(ORGS)], [/\/provider_individuals\?/, page(PEOPLE)]]);
  const r = await findProviders({ zip: '76117', specialty: 'Digestive / gastroenterology', radius_miles: 10 }, { fetch: f, env });
  const q = f.urls.find(u => u.includes('/provider_individuals?'));
  check('the query asks for the specialty\'s codes only', TaxonomyMap.codesFor('Digestive / gastroenterology').every(c => q.includes(c)) && /taxonomy_code=in\./.test(q));
  check('the query is a location box in a stable order, never every listing in the ZIPs', /latitude=gte\..*longitude=lte\./.test(q) && /order=latitude,longitude,npi/.test(q) && !/zip=in/.test(q));
  check('individual clinicians are found, not only organizations', r.individuals === 2 && r.nearest_individuals[0].name === 'DR NEAR');
  check('surgery centers carrying the specialty\'s codes count as organizations', r.nearest_organizations.some(o => /ENDOSCOPY/.test(o.name)) && r.organizations === 2);
  check('a listing outside the radius is left out (Dallas)', !r.nearest_organizations.some(o => o.name === 'FAR GI'));
  check('a listing with another specialty\'s code is left out', !r.nearest_individuals.some(o => o.name === 'DR FAMILY'));
  check('each listing names its specialty from the NUCC code', /Gastroenterology/.test(r.nearest_individuals[0].taxonomy));
  check('counts per ZIP', r.by_zip.find(z => z.zip === '76104').listings === 3);
  check('a complete lookup says so', r.incomplete === false && r.count_is_floor === false);
}

// 2. The map's ZIPs instead of a radius
{
  const f = fakeDb([centre, mapCentres, [/\/clinics\?/, page(ORGS)], [/\/provider_individuals\?/, page(PEOPLE)]]);
  const r = await findProviders({ zip: '76117', specialty: 'Digestive / gastroenterology', radius_miles: 5 }, { fetch: f, env, zips: ['76117', '76180', '76104'] });
  check('map area: listings in the map\'s ZIPs count whatever the radius', r.area.map_zips === 3 && r.total === 4, JSON.stringify(r.by_zip));
  check('map area: a ZIP not on the map is left out', !r.nearest_organizations.some(o => o.zip === '75201'));
  check('map area: every map ZIP is listed, a ZIP with no listing reads 0', r.by_zip.length === 3 && r.by_zip.find(z => z.zip === '76117').listings === 0 && r.zips_without_listings.join() === '76117', JSON.stringify(r.by_zip));
  const q = f.urls.find(u => u.includes('/clinics?'));
  const lat = Number(q.match(/latitude=gte\.([\d.-]+)/)[1]);
  check('map area: the box reaches the southernmost map ZIP (76104) and past it', lat < 32.73);
}

// 3. Failures are never "none"
{
  const r = await findProviders({ zip: '76117', specialty: 'Digestive / gastroenterology', radius_miles: 25 }, { fetch: fakeDb([centre, [/\/clinics\?/, 500], [/\/provider_individuals\?/, 500]]), env });
  check('both tables failing is an error, not zero providers', !!r.error && r.total === undefined);
  const r2 = await findProviders({ zip: '76117', specialty: 'Digestive / gastroenterology', radius_miles: 25 }, { fetch: fakeDb([centre, [/\/clinics\?/, page(ORGS)], [/\/provider_individuals\?/, 500]]), env });
  { const rf = await findProviders({ zip: '76117', specialty: 'Digestive / gastroenterology', radius_miles: 5 }, { fetch: fakeDb([centre, mapCentres, [/\/clinics\?/, 500], [/\/provider_individuals\?/, page(PEOPLE)]]), env, zips: ['76117', '76180'] });
    check('an incomplete map lookup never reads a ZIP as 0', rf.by_zip.find(z => z.zip === '76117').listings === null && /unknown/.test(rf.zips_without_listings)); }
  check('one table failing: the result is incomplete and its counts are floors', r2.incomplete === true && r2.count_is_floor === true && /floors/.test(r2.incomplete_reason) && r2.organizations === 2);
  let n = 0;
  const full = Array.from({ length: 1000 }, (_, i) => L(String(100 + i), 'GI ' + i, GI, '76117', 32.80, -97.27));
  const r3 = await findProviders({ zip: '76117', specialty: 'Digestive / gastroenterology', radius_miles: 10 }, { fetch: fakeDb([centre, [/\/provider_individuals\?/, () => (++n <= 10 ? full : [])]]), env });
  check('more listings than ten pages hold: marked as floors', r3.incomplete === true && /more listings than one lookup holds/.test(r3.incomplete_reason));
  const r4 = await findProviders({ zip: '76117', specialty: null, radius_miles: 10 }, { fetch: fakeDb([[/cdc_places/, 500]]), env });
  check('a failed location lookup is an error', /did not answer/.test(r4.error || ''));
  const r5 = await findProviders({ zip: '7611', specialty: null, radius_miles: 10 }, { fetch: fakeDb([]), env });
  check('a malformed ZIP is refused', !!r5.error);
}

// A failed table is unknown, not zero; one failed page is retried (a
// 78-ZIP report lost every organization to one failed request, 2026-10-22)
{
  const r = await findProviders({ zip: '76117', specialty: 'Digestive / gastroenterology', radius_miles: 25 }, { fetch: fakeDb([centre, [/\/clinics\?/, 500], [/\/provider_individuals\?/, page(PEOPLE)]]), env });
  check('organizations failed: the count is unknown (null), not 0', r.organizations === null && r.lookups.organizations === 'failed' && r.individuals === 2);
  check('the reason names the organization lookup', /organization lookup .* unknown, not zero/.test(r.incomplete_reason));
  let tries = 0;
  const flaky = async (url) => {
    const u = decodeURIComponent(String(url));
    if (/cdc_places/.test(u)) return { ok: true, status: 200, json: async () => centre[1] };
    if (/\/clinics\?/.test(u) && ++tries === 1) return { ok: false, status: 500, json: async () => ({ code: '57014' }) };
    if (/\/clinics\?/.test(u)) return { ok: true, status: 200, json: async () => (u.includes('offset=0') ? ORGS : []) };
    return { ok: true, status: 200, json: async () => (u.includes('offset=0') && /individuals/.test(u) ? PEOPLE : []) };
  };
  const r2 = await findProviders({ zip: '76117', specialty: 'Digestive / gastroenterology', radius_miles: 10 }, { fetch: flaky, env });
  check('a page that fails once is retried and the organizations come back', r2.organizations === 2 && r2.lookups.organizations === 'complete' && r2.incomplete === false);
}

// 7. Contact lists (2026-11-16): phone and fax formatted, a 100-mile radius, the full list for the CSV
{
  const P = [Object.assign(L('20', 'DR FAX', GI, '38018', 35.10, -89.77), { phone: '9015550100', fax: '901-555-0199', address: '1 MAIN ST', state: 'TN' }),
    Object.assign(L('21', 'DR FAR', GI, '38655', 34.37, -89.52), { phone: null, fax: null })];
  const f = fakeDb([[/cdc_places\?zip=eq\./, [{ zip: '38018', lat: 35.10, lon: -89.77 }]], [/\/provider_individuals\?/, page(P)]]);
  const r = await findProviders({ zip: '38018', specialty: 'Digestive / gastroenterology', radius_miles: 100 }, { fetch: f, env });
  check('a 100-mile radius is honoured', r.area.radius_miles === 100 && r.individuals === 2, JSON.stringify(r.area));
  check('phone and fax are formatted for the model', r.nearest_individuals[0].phone === '(901) 555-0100' && r.nearest_individuals[0].fax === '(901) 555-0199');
  check('with_fax counts listings carrying a fax', r.with_fax.individuals === 1);
  check('the full list carries NPI and address for the CSV', r._list.length === 2 && r._list[0].npi === '20' && r._list[0].address === '1 MAIN ST');
  check('the query selects phone and fax', f.urls.some(u => /select=[^&]*phone,fax/.test(u)));
  const V = [Object.assign(L('30', 'DR VIA', GI, '38018', 35.10, -89.77), { fax: null, org_fax: '5072840000', org_fax_name: 'MAYO CLINIC' }),
    Object.assign(L('31', 'DR OWN', GI, '38018', 35.10, -89.77), { fax: '9015550199', org_fax: '5072840000', org_fax_name: 'MAYO CLINIC' })];
  const r2 = await findProviders({ zip: '38018', specialty: 'Digestive / gastroenterology', radius_miles: 10 }, { fetch: fakeDb([[/cdc_places\?zip=eq\./, [{ zip: '38018', lat: 35.10, lon: -89.77 }]], [/\/provider_individuals\?/, page(V)]]), env });
  const via = r2.nearest_individuals.find(h => h.name === 'DR VIA'), own = r2.nearest_individuals.find(h => h.name === 'DR OWN');
  check('no own fax: the organization fax comes back separately, named, never as their own', via.fax === null && via.fax_via_org === '(507) 284-0000' && via.fax_via_org_name === 'MAYO CLINIC');
  check('an own fax wins and no organization fax is shown', own.fax === '(901) 555-0199' && own.fax_via_org === null);
  check('with_fax counts organization faxes apart', r2.with_fax.individuals === 1 && r2.with_fax.individuals_via_organization === 1);
}

// 8. Distances start where the residents live, as the market score's do, with
// the middle of the ZIP's shape as the fallback (38017, 2026-12-22: 1.9 miles
// in one sentence of a report, 3.8 in the next)
{
  const ONC = '207RH0003X', shape = [/cdc_places\?zip=eq\./, [{ zip: '38017', lat: 35.0669534, lon: -89.6540781 }]], people = [/zip_pop_centres/, [{ zip: '38017', lat: 35.057675, lon: -89.684901 }]];
  const rows = [L('40', 'DR ONC', ONC, '38017', 35.0503, -89.7178)], db = extra => fakeDb([...extra, [/\/provider_individuals\?/, page(rows)]]);
  const run = f => findProviders({ zip: '38017', specialty: 'Cancer care / oncology', radius_miles: 10 }, { fetch: f, env });
  const MM = require('../v2/assets/market-model.js');
  const a = await run(db([people, shape])), b = await run(db([[/zip_pop_centres/, []], shape])), c = await run(db([[/zip_pop_centres/, 500], shape]));
  check('distance starts at the population centre, the score\'s own point', a.nearest_individuals[0].miles === 1.9 && /residents live/.test(a.distance_from), JSON.stringify(a.nearest_individuals));
  const mi = (x1, y1, x2, y2) => { const r = Math.PI / 180, h = Math.sin((x2 - x1) * r / 2) ** 2 + Math.cos(x1 * r) * Math.cos(x2 * r) * Math.sin((y2 - y1) * r / 2) ** 2; return 2 * 3958.8 * Math.asin(Math.sqrt(h)); };
  const scored = MM.score({ specialties: [['Cancer care / oncology', 'oncology']], rows, codesFor: l => TaxonomyMap.codesFor(l), taxMatches: () => false, milesBetween: mi, center: { lat: 35.057675, lng: -89.684901 }, adults: 1000, places: {}, demo: {}, pay: {}, shortage: {}, benchmarks: null });
  check('the market model gives the same nearest distance from that point', scored.specialties[0].evidence.competition.nearest_miles === a.nearest_individuals[0].miles, JSON.stringify(scored.specialties[0].evidence.competition));
  check('no population centre: the shape\'s middle, and it says so', b.nearest_individuals[0].miles > 3 && /middle of the ZIP's shape/.test(b.distance_from));
  check('a failed centre lookup falls back without calling the listings incomplete', c.nearest_individuals[0].miles === b.nearest_individuals[0].miles && c.incomplete === false);
  check('a ZIP only the population table places is still found', (await run(db([people]))).individuals === 1);
  check('neither place: a failure is a failure, an absence an absence', /did not answer/.test((await run(db([[/zip_pop_centres/, 500]]))).error) && /No location data/.test((await run(db([]))).error));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
