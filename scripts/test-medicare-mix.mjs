// Medicare in market-score: the ZIP's count is the Census figure for the ZIP
// and can never exceed its population; the Medicare Advantage share is a county
// (or state) figure and says so. Until 2026-12-22 a county count times HUD's
// res_ratio was shown as the ZIP's: 153,684 beneficiaries among 56,456 people.
//
// node scripts/test-medicare-mix.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

let pass = 0, fail = 0;
const check = (l, c, d) => { if (c) { pass++; console.log(`  PASS  ${l}`); } else { fail++; console.log(`  FAIL  ${l}${d ? '\n        ' + d : ''}`); } };

process.env.SUPABASE_URL = 'https://db.test'; process.env.SUPABASE_ANON_KEY = 'anon'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
const { handler, countyMedicareMix, zipMedicareCount } = require('../v2/netlify/functions/market-score.js');

// Real figures for 38017, read 2026-12-22.
const SHELBY = { fips: '47157', state: 'TN', county: 'Shelby County', total_benes: 168074, original_medicare_benes: 87031, ma_and_other_benes: 81043, data_month: 'July', data_year: 2026 };
const FAYETTE = { fips: '47047', state: 'TN', county: 'Fayette County', total_benes: 11581, original_medicare_benes: 7062, ma_and_other_benes: 4519, data_month: 'July', data_year: 2026 };
const XW = [{ id: 1, fips: '47157', res_ratio: 0.9080473419625539 }, { id: 2, fips: '47047', res_ratio: 0.09195265803744607 }];
const ACS = { zip: '38017', state: 'TN', acs_year: 2024, pop_total: 56826, ins_universe: 56456, ins_uninsured: 3490, ins_medicare: 9331 };

let db;
globalThis.fetch = async url => {
  const u = decodeURIComponent(String(url));
  const J = r => ({ ok: true, status: 200, json: async () => r });
  if (/[?&](npi|zip|fips|id)=gt\./.test(u)) return J([]);
  if (u.includes('demographics_raw')) return J([{ zip: '38017', state: 'TN', 'Total Population': 56456, 'Insured Population': 52966 }]);
  if (u.includes('census_acs_zcta?zip=eq.')) return db.acs === 'fail' ? { ok: false, status: 500, json: async () => ({}), text: async () => '' } : J(db.acs);
  if (u.includes('zip_county_crosswalk')) return J(db.xw);
  if (u.includes('medicare_county_enrollment')) return J([SHELBY, FAYETTE]);
  return J([]);
};
const score = async over => {
  db = { acs: [ACS], xw: XW, ...over };
  return JSON.parse((await handler({ httpMethod: 'GET', queryStringParameters: { zip: '38017' }, headers: {} })).body);
};

console.log('1. A ZIP\'s count cannot exceed its population');
let d = await score();
check('the count is the Census figure for the ZIP, with its years', d.medicare.zip_beneficiaries === 9331 && d.medicare.zip_beneficiaries_period === '2020 to 2024', JSON.stringify(d.medicare));
check('the count is at most the population', d.metrics.population === 56456 && d.medicare.zip_beneficiaries <= d.metrics.population);
check('no other count is returned beside a county share', Object.entries(d.medicare).every(([k, v]) => typeof v !== 'number' || v <= d.metrics.population) && !('total_beneficiaries' in d.medicare), JSON.stringify(d.medicare));
d = await score({ acs: [{ ...ACS, ins_medicare: 153684 }] });
check('a count above the population is left out, not trimmed', d.available && d.medicare.zip_beneficiaries === null && d.medicare.zip_beneficiaries_status === 'none', JSON.stringify(d.medicare));
d = await score({ acs: 'fail' });
check('a failed Census read says failed and keeps the county share', d.available && d.medicare.zip_beneficiaries === null && d.medicare.zip_beneficiaries_status === 'failed' && d.medicare.available, JSON.stringify(d.medicare));
check('a missing count is unknown, not zero', zipMedicareCount({ ins_medicare: null }, 200, 100).zip_beneficiaries === null && zipMedicareCount(null, 200, 100).zip_beneficiaries === null);
check('a true zero stays zero', zipMedicareCount({ ins_medicare: 0, acs_year: 2024 }, 200, 100).zip_beneficiaries === 0);
check('no population means no count', zipMedicareCount({ ins_medicare: 5 }, 200, 0).zip_beneficiaries === null);

console.log('\n2. The Medicare Advantage share is a county figure');
d = await score();
check('level and place name the counties, most homes first', d.medicare.level === 'county' && d.medicare.area === 'Shelby County and Fayette County, TN', JSON.stringify(d.medicare));
check('counties count by the ZIP\'s homes, not their own size', d.medicare.medicare_advantage_pct === 47.4 && d.medicare.original_medicare_pct === 52.6, JSON.stringify(d.medicare));
const by = (...rows) => Object.fromEntries(rows.map(r => [r.fips, r]));
let m = countyMedicareMix(XW, by(SHELBY, { ...FAYETTE, ma_and_other_benes: null }));
check('a county with a suppressed count is left out and the rest re-weighted', m.counties === 1 && m.medicare_advantage_pct === 48.2 && m.area === 'Shelby County, TN', JSON.stringify(m));
m = countyMedicareMix([XW[0], { fips: '47047', res_ratio: 0.0004 }], by(SHELBY, FAYETTE));
check('a county with under 1% of the homes is not named', m.area === 'Shelby County, TN', m.area);
m = countyMedicareMix(XW, by(SHELBY, { ...FAYETTE, state: 'MS' }));
check('counties in two states each carry their state', m.area === 'Shelby County, TN and Fayette County, MS', m.area);
check('no usable county gives nothing', countyMedicareMix(XW, {}) === null && countyMedicareMix([{ fips: '47157', res_ratio: 0 }], by(SHELBY)) === null);
d = await score({ xw: [] });
check('without a crosswalk row the share is the state\'s, named', d.medicare.level === 'state' && d.medicare.area === 'Tennessee' && d.medicare.zip_beneficiaries === 9331, JSON.stringify(d.medicare));

console.log('\n3. Pages');
const src = f => readFileSync(new URL('../v2/' + f, import.meta.url), 'utf8');
for (const f of ['assets/dashboard-v3.js', 'assets/dashboard-ai.js', 'register-provider.html', 'netlify/functions/market-assistant.js']) {
  const s = src(f);
  check(`${f} names the place and never reads the old ZIP level`, /medicare\.area|med\.area/.test(s) && !/medicare\.level === 'zip'/.test(s) && !/medicare\.total_beneficiaries/.test(s));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
