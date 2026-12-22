// The AI navigator's three suggestions: claiming a listing changes neither who
// they are nor their order (2026-12-22), and a combined board name is not the
// specialty. Runs the real handler; invented listings, no network.
//
// node scripts/test-claimed-relevance.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
Object.assign(process.env, { SUPABASE_URL: 'http://db', SUPABASE_ANON_KEY: 'a', SUPABASE_SERVICE_ROLE_KEY: 's', ANTHROPIC_API_KEY: 'k' });
const { handler, practisesSearched } = require('../v2/netlify/functions/patient-match.js');

let pass = 0, fail = 0;
const check = (l, c, d) => { if (c) { pass++; console.log(`  PASS  ${l}`); } else { fail++; console.log(`  FAIL  ${l}${d ? '\n        ' + d : ''}`); } };

console.log('1. Claimed or not, the same three in the same order');
const rec = (n, zip = '38017', desc = 'Family Medicine') => ({ number: n, enumeration_type: 'NPI-2', basic: { organization_name: 'INVENTED ' + n.slice(-2) }, taxonomies: [{ desc, primary: true }],
  addresses: [{ address_purpose: 'LOCATION', address_1: '1 TEST RD', city: 'TESTVILLE', state: 'TN', postal_code: zip, telephone_number: '9015550100' }] });
const NEAR = ['1500000001', '1500000002', '1500000003', '1500000004', '1500000005'], ABSENT = '1500000099';
let asked = [], prompt = '';
async function ask(claimed, { registry = NEAR.map(n => rec(n)), text = 'I need a family doctor', payer = 'Aetna' } = {}) {
  asked = [];
  globalThis.fetch = async (url, o = {}) => {
    const u = decodeURIComponent(String(url)), J = b => ({ ok: true, status: 200, json: async () => b, text: async () => JSON.stringify(b) }); asked.push(u);
    if (/auth\/v1\/user/.test(u)) return J({ id: 'patient-1' });
    if (/patient_profiles/.test(u)) return J([{ id: 'patient-1', zip: '38017', insurance_payer: payer, conditions: [] }]);
    if (/npiregistry/.test(u)) return J({ results: registry });
    if (/provider_profiles.*zip=eq/.test(u)) return J(claimed.map(n => ({ npi: n, org_name: 'Claimed', taxonomy_desc: 'Family Medicine', zip: '38017' })));
    if (/provider_profiles.*npi=in/.test(u)) return J(claimed.filter(n => u.includes(n)).map(n => ({ id: 'id-' + n, npi: n, accepting_new_patients: true, telehealth: true })));
    if (/provider_insurance/.test(u)) return J(claimed.map(n => ({ provider_id: 'id-' + n, payer_name: 'Aetna' })));
    if (/api\.anthropic/.test(u)) { prompt = JSON.parse(o.body).system; return J({ content: [{ type: 'text', text: 'ok' }] }); }
    return J([]);
  };
  const r = await handler({ httpMethod: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify({ messages: [{ role: 'user', content: text }], zip: '38017' }) });
  const d = JSON.parse(r.body); if (r.statusCode !== 200) throw new Error(r.statusCode + ' ' + r.body);
  return d.providers;
}
const ids = list => list.map(p => p.npi).join();
const base = ids(await ask([]));
check('three suggestions, nearest ZIP first', base === NEAR.slice(0, 3).join(), base);
for (const [what, who] of [['the first', [NEAR[0]]], ['the third, which takes the plan', [NEAR[2]]], ['the fifth', [NEAR[4]]], ['all five', NEAR], ['one the registry search did not return', [ABSENT]]])
  { const got = ids(await ask(who)); check('claimed: ' + what, got === base, got); }
check('claimed listings are not looked up by ZIP', !asked.some(u => /provider_profiles.*zip=eq/.test(u)));
{ const p = await ask([NEAR[1]]); check('a suggested listing still says what the practice told us', p[1].registered === true && p[1].takes_your_insurance === true && !p[0].registered && p[1].accepting_new_patients === true);
  check('the reply is told not to favour it', /Do not call any provider better/.test(prompt) && /in the exact order given/.test(prompt)); }
{ const far = [rec('1500000011', '38125'), rec('1500000012', '38125'), rec('1500000013')]; const a = ids(await ask([], { registry: far })), b = ids(await ask(['1500000012'], { registry: far })); check('the nearest ZIP leads, claimed or not', a === b && a.startsWith('1500000013'), a + ' / ' + b); }
{ const got = await ask([ABSENT], { registry: [] }); check('nothing found stays nothing found', got.length === 0); }

console.log('\nN. NPPES results: a combined board name is not the specialty (live check, 2026-10-11)');
const tax = (...descs) => ({ taxonomies: descs.map((desc, i) => ({ desc, primary: i === 0 })) });
check('neurologist dropped from a Psychiatry search', !practisesSearched(tax('Psychiatry & Neurology, Neurology'), 'Psychiatry'));
check('child neurologist dropped from a Psychiatry search', !practisesSearched(tax('Psychiatry & Neurology, Neurology with Special Qualifications in Child Neurology'), 'Psychiatry'));
check('psychiatrist kept for Psychiatry', practisesSearched(tax('Psychiatry & Neurology, Psychiatry'), 'Psychiatry'));
check('child psychiatrist kept for Psychiatry', practisesSearched(tax('Psychiatry & Neurology, Child & Adolescent Psychiatry'), 'Psychiatry'));
check('neurologist who also lists psychiatry kept', practisesSearched(tax('Psychiatry & Neurology, Neurology', 'Psychiatry & Neurology, Psychiatry'), 'Psychiatry'));
check('psychiatrist dropped from a Neurology search', !practisesSearched(tax('Psychiatry & Neurology, Psychiatry'), 'Neurology'));
check('neurologist kept for Neurology', practisesSearched(tax('Psychiatry & Neurology, Neurology'), 'Neurology'));
check('board named in full still matches (Allergy & Immunology, Allergy)', practisesSearched(tax('Allergy & Immunology, Allergy'), 'Allergy & Immunology'));
check('OB-GYN subspecialty kept', practisesSearched(tax('Obstetrics & Gynecology, Gynecologic Oncology'), 'Obstetrics & Gynecology'));
check('Hematology & Oncology as a specialization kept', practisesSearched(tax('Internal Medicine, Hematology & Oncology'), 'Hematology & Oncology'));
check('ordinary match kept', practisesSearched(tax('Internal Medicine, Cardiovascular Disease'), 'Cardiovascular Disease'));
check('no taxonomy text kept (unclear, not wrong)', practisesSearched(tax(null), 'Podiatrist'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
