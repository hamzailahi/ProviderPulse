// The ACS detail import: variable checks, row shaping, and the importer end to
// end against a fake Census and a fake Supabase (no network).
//
// node scripts/test-acs.mjs
import { writeFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
import { VARIABLES, EXPECTED_LABELS, INCOME_LABELS, AGE_LABELS, toRow, rowProblems, num, pickInsuranceVars, insuranceVarIds } from './lib/acs.mjs';

let pass = 0, fail = 0;
const check = (l, c, d) => { if (c) { pass++; console.log(`  PASS  ${l}`); } else { fail++; console.log(`  FAIL  ${l}${d ? '\n        ' + d : ''}`); } };

console.log('1. Values');
check('suppression sentinels are unknown, not zero', num('-666666666') === null && num('-555555555') === null && num(null) === null && num('') === null);
check('real numbers pass, including zero', num('0') === 0 && num('1234') === 1234);

console.log('\n2. Variables');
check('103 variables, none repeated', VARIABLES.length === 103 && new Set(VARIABLES).size === 103);
check('every expected-label variable is one we request', Object.keys(EXPECTED_LABELS).every(k => VARIABLES.includes(k)));
check('16 income bands, 18 age bands', INCOME_LABELS.length === 16 && AGE_LABELS.length === 18);

// A synthetic ZCTA whose bands add up.
function fakeRecord(zip, scale = 1) {
  const r = {};
  VARIABLES.forEach(v => { r[v] = 0; });
  for (let i = 2; i <= 17; i++) r[`B19001_${String(i).padStart(3, '0')}E`] = (i - 1) * scale;      // 1..16
  r.B19001_001E = 136 * scale;
  for (let i = 3; i <= 25; i++) { r[`B01001_${String(i).padStart(3, '0')}E`] = scale; r[`B01001_${String(i + 24).padStart(3, '0')}E`] = 2 * scale; }
  r.B01001_001E = 69 * scale;                                                                       // 23 male + 46 female
  r.B19013_001E = 71234; r.B17001_001E = 1000; r.B17001_002E = 90;
  r.B03002_001E = 500; r.B03002_003E = 300; r.B03002_004E = 100; r.B03002_006E = 50; r.B03002_012E = 40;
  r.B15003_001E = 400; r.B15003_017E = 100; r.B15003_018E = 20; r.B15003_022E = 80; r.B15003_023E = 30; r.B15003_024E = 10; r.B15003_025E = 5;
  return r;
}

console.log('\n3. Row shaping');
const row = toRow('38017', fakeRecord('38017'), 2024, 'TN');
check('income bands in order, sixteen of them', row.income_bands.length === 16 && row.income_bands[0] === 1 && row.income_bands[15] === 16);
check('age bands fold the single-year groups', row.age_male.length === 18 && row.age_male[3] === 2 && row.age_male[4] === 3 && row.age_male[12] === 2 && row.age_female[4] === 6);
check('male and female are read from their own variables', row.age_male[0] === 1 && row.age_female[0] === 2);
check('bands add up to the totals', rowProblems(row).length === 0, rowProblems(row).join('; '));
check('a band that does not add up is reported', rowProblems({ ...row, households: 999 }).length === 1);
check('median, poverty and race carry through', row.median_hh_income === 71234 && row.poverty_below === 90 && row.race.white === 300 && row.race.hispanic === 40);
check('education groups combine the right levels', row.education.high_school === 120 && row.education.graduate === 45 && row.education.bachelor === 80 && row.education.universe === 400);
const supp = fakeRecord('38017'); supp.B19013_001E = '-666666666'; supp.B01001_010E = '-555555555';
const sr = toRow('38017', supp, 2024, 'TN');
check('a suppressed median is null', sr.median_hh_income === null);
check('a suppressed age cell makes its band unknown, not smaller', sr.age_male[4] === null && sr.age_male[3] === 2);
check('an unknown band is not reported as a mismatch', rowProblems(sr).length === 0);
check('ZIPs are zero-padded', toRow('501', fakeRecord('501'), 2024, null).zip === '00501');

console.log('\n3b. Insurance coverage');
const L = {
  B27001_001E: 'Estimate!!Total:', B27001_005E: 'Estimate!!Total:!!Male:!!Under 6 years:!!No health insurance coverage', B27001_008E: 'Estimate!!Total:!!Male:!!6 to 18 years:!!No health insurance coverage',
  B27001_004E: 'Estimate!!Total:!!Male:!!Under 6 years:!!With health insurance coverage', B27001_005M: 'Margin of Error!!Total:!!Male:!!Under 6 years:!!No health insurance coverage',
  B27006_004E: 'Estimate!!Total:!!Male:!!Under 19 years:!!With Medicare coverage', B27006_005E: 'Estimate!!Total:!!Male:!!Under 19 years:!!No Medicare coverage', B27006_007E: 'Estimate!!Total:!!Male:!!19 to 64 years:!!With Medicare coverage',
  B27007_004E: 'Estimate!!Total:!!Male:!!Under 19 years:!!With Medicaid/means-tested public coverage', B27007_005E: 'Estimate!!Total:!!Male:!!Under 19 years:!!No Medicaid/means-tested public coverage'
};
const picks = pickInsuranceVars(L);
check('cells are found by label, "with" not "no", estimates not margins', picks && picks.uninsured.join() === 'B27001_005E,B27001_008E' && picks.medicare.join() === 'B27006_004E,B27006_007E' && picks.medicaid.join() === 'B27007_004E', JSON.stringify(picks));
check('no matching cells at all is "unavailable", not a guess', pickInsuranceVars({ B27001_005E: 'Estimate!!x!!Something else' }) === null);
const partial = pickInsuranceVars({ B27001_001E: 'Estimate!!Total:', B27001_005E: L.B27001_005E }, { uninsured: 'B27001' });
check('a missing Medicare table leaves Medicare unknown but keeps the uninsured', partial && partial.uninsured.length === 1 && partial.medicare.length === 0 && toRow('38017', Object.assign(fakeRecord('x'), { B27001_001E: 100, B27001_005E: 7 }), 2024, 'TN', partial).ins_uninsured === 7 && toRow('38017', fakeRecord('x'), 2024, 'TN', partial).ins_medicare === null);
const cpk = pickInsuranceVars({ C27006_001E: 'Estimate!!Total:', C27006_004E: 'Estimate!!Total:!!Male:!!Under 19 years:!!With Medicare coverage' }, { medicare: 'C27006' });
check('collapsed C tables are read the same way', cpk && cpk.medicare.join() === 'C27006_004E' && cpk.universe === 'C27006_001E');
check('the variables to request include the universe', insuranceVarIds(picks).includes('B27001_001E') && insuranceVarIds(picks).length === 6 && insuranceVarIds(null).length === 0);
const irec = Object.assign(fakeRecord('x'), { B27001_001E: 1000, B27001_005E: 30, B27001_008E: 20, B27006_004E: 100, B27006_007E: 150, B27007_004E: 200 });
const irow = toRow('38017', irec, 2024, 'TN', picks);
check('counts are summed across the sex and age cells', irow.ins_universe === 1000 && irow.ins_uninsured === 50 && irow.ins_medicare === 250 && irow.ins_medicaid === 200, JSON.stringify([irow.ins_universe, irow.ins_uninsured, irow.ins_medicare, irow.ins_medicaid]));
check('without picks the columns are null, never 0', toRow('38017', irec, 2024, 'TN', null).ins_uninsured === null);
check('a suppressed cell makes the total unknown', toRow('38017', Object.assign({}, irec, { B27001_008E: '-666666666' }), 2024, 'TN', picks).ins_uninsured === null);
check('a count above its universe is dropped as wrong cells', toRow('38017', Object.assign({}, irec, { B27006_004E: 5000 }), 2024, 'TN', picks).ins_medicare === null);

console.log('\n4. The importer, against a fake Census and Supabase');
const dir = mkdtempSync(join(tmpdir(), 'acs-'));
const out = join(dir, 'written.json');
const fakeZips = ['38017', '38138', '00501'];
const preload = join(dir, 'preload.mjs');
writeFileSync(preload, `
import { writeFileSync } from 'node:fs';
const labels = ${JSON.stringify(EXPECTED_LABELS)};
const vars = ${JSON.stringify(VARIABLES)};
const zips = ${JSON.stringify(fakeZips)};
const rec = Object.assign(${JSON.stringify(fakeRecord('x'))}, { B27001_001E: 1000, B27001_005E: 30, C27006_004E: 100, B27007_004E: 200,
  B18101_001E: 900, B18101_004E: 90, B27004_001E: 900, B27004_004E: 500, C27005_001E: 900, C27005_004E: 80, B27008_001E: 900, B27008_004E: 20, B09021_022E: 120, B09021_023E: 30 });
const J = (b, ok = true, status = 200) => ({ ok, status, json: async () => b, text: async () => JSON.stringify(b) });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes('/groups/')) {
    const g = u.match(/groups\\/(\\w+)\\.json/)[1];
    const v = {};
    Object.entries(labels).filter(([k]) => k.startsWith(g)).forEach(([k, f]) => { v[k] = { label: process.env.BAD_LABEL === k ? 'Estimate!!Total:!!Something else' : 'Estimate!!Total:!!' + f }; });
    if (g === 'B27001') Object.assign(v, { B27001_001E: { label: 'Estimate!!Total:' }, B27001_005E: { label: 'Estimate!!Total:!!Male:!!Under 6 years:!!No health insurance coverage' } });
    if (g === 'B27006') return J({}, false, 404);
    if (g === 'B18101') Object.assign(v, { B18101_001E: { label: 'Estimate!!Total:' }, B18101_004E: { label: 'Estimate!!Total:!!Male:!!Under 5 years:!!With a disability' }, B18101_005E: { label: 'Estimate!!Total:!!Male:!!Under 5 years:!!No disability' } });
    if (g === 'B27004') Object.assign(v, { B27004_001E: { label: 'Estimate!!Total:' }, B27004_004E: { label: 'Estimate!!Total:!!Male:!!Under 19 years:!!With employer-based health insurance' } });
    if (g === 'B27005') return J({}, false, 404);
    if (g === 'C27005') Object.assign(v, { C27005_001E: { label: 'Estimate!!Total:' }, C27005_004E: { label: 'Estimate!!Total:!!Male:!!Under 19 years:!!With direct-purchase health insurance' } });
    if (g === 'B27008') Object.assign(v, { B27008_001E: { label: 'Estimate!!Total:' }, B27008_004E: { label: 'Estimate!!Total:!!Male:!!Under 19 years:!!With TRICARE/military health coverage' } });
    if (g === 'B27009' || g === 'C27009') return J({}, false, 404);
    if (g === 'B09021') Object.assign(v, { B09021_001E: { label: 'Estimate!!Total:' }, B09021_022E: { label: 'Estimate!!Total:!!65 years and over:' }, B09021_023E: { label: 'Estimate!!Total:!!65 years and over:!!Lives alone' } });
    if (g === 'C27006') v.C27006_004E = { label: 'Estimate!!Total:!!Male:!!Under 19 years:!!With Medicare coverage' };
    if (g === 'B27007') v.B27007_004E = { label: process.env.NO_INS ? 'Something else' : 'Estimate!!Total:!!Male:!!Under 19 years:!!With Medicaid/means-tested public coverage' };
    return J({ variables: v });
  }
  if (u.includes('api.census.gov') && u.includes('?get=')) {
    if (u.includes('key=') && process.env.BAD_KEY) return { ok: true, status: 200, text: async () => '<html><body>Invalid Key</body></html>' };
    const want = decodeURIComponent(u.split('get=')[1].split('&')[0]).split(',');
    if (want.length === 1 && want[0] === 'B01003_001E') return u.includes('/2019/') ? J([['B01003_001E', 'zip code tabulation area'], ['50', '38017'], ['-666666666', '38138']]) : J({}, false, 404);
    return J([want.concat(['zip code tabulation area'])].concat(zips.map(z => want.map(k => String(rec[k])).concat([z]))));
  }
  if (u.includes('demographics_raw')) return J(u.includes('id=gt.') ? [] : [{ id: 1, zip: '38017', state: 'TN' }, { id: 2, zip: '38138', state: 'VT' }, { id: 3, zip: '99999', state: 'zz' }]);
  if (u.includes('census_acs_zcta')) { writeFileSync(${JSON.stringify(out)}, init.body); return J([]); }
  throw new Error('unexpected fetch ' + u);
};
`);
const runImporter = (extraEnv = {}, args = []) => spawnSync(process.execPath, ['--import', preload, 'scripts/import-census-acs.mjs', ...args], {
  env: { ...process.env, SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'svc', MIN_ZCTAS: '3', ACS_YEAR: '2024', ...extraEnv }, encoding: 'utf8'
});
let p = runImporter();
const written = (() => { try { return JSON.parse(readFileSync(out, 'utf8')); } catch (e) { return null; } })();
check('a clean run succeeds and writes', p.status === 0 && /written/.test(p.stdout) && Array.isArray(written), p.stdout + p.stderr);
check('a 404 on B27006 falls back to C27006', /B27006 not available/.test(p.stdout) && /medicare 1 from C27006/.test(p.stdout), p.stdout);
check('insurance counts are written', written && written[0].ins_universe === 1000 && written[0].ins_uninsured === 30 && written[0].ins_medicare === 100 && written[0].ins_medicaid === 200, JSON.stringify(written && written[0].ins_uninsured));
const w0 = written && written.find(r => r.zip === '38017'), w1 = written && written.find(r => r.zip === '38138');
check('signals are written with their universes', w0 && w0.signals.disability.n === 90 && w0.signals.disability.of === 900 && w0.signals.employer.n === 500 && w0.signals.tricare.n === 20, JSON.stringify(w0 && w0.signals));
check('a 404 on B27005 falls back to C27005 for individual-purchase cover', w0 && w0.signals.direct.n === 80 && /signals: B27005 not available/.test(p.stdout));
check('seniors living alone use people 65+ in households as the universe', w0 && w0.signals.seniors_alone.n === 30 && w0.signals.seniors_alone.of === 120);
check('a figure with no table is unknown, not zero', w0 && w0.signals.va.n === null && w0.signals.va.of === null);
check('growth baseline comes from five years earlier; a suppressed one is unknown', w0 && w0.pop_prior === 50 && w0.pop_prior_year === 2019 && w1 && w1.pop_prior === null && w1.pop_prior_year === null);
check('every ZCTA is written once', written && written.length === 3 && new Set(written.map(r => r.zip)).size === 3);
check('state comes from the shared rule, not from the state demographics_raw files the ZIP under', written && written.find(r => r.zip === '38138').state === 'TN' && written.find(r => r.zip === '00501').state === 'NY', JSON.stringify(written && written.map(r => [r.zip, r.state])));
check('the Census label check ran', /variable labels verified/.test(p.stdout));
p = runImporter({ NO_INS: '1' });
check('one unmatched figure is logged and the rest still imports', p.status === 0 && /medicaid 0 from B27007/.test(p.stdout) && /written/.test(p.stdout), p.stdout + p.stderr);
p = runImporter({ BAD_KEY: '1', CENSUS_API_KEY: 'nope' });
check('an invalid Census key (HTML reply) is reported and retried without the key', p.status === 0 && /Invalid Key/.test(p.stdout) && /retrying without it/.test(p.stdout), p.stdout + p.stderr);
p = runImporter({ BAD_LABEL: 'B19001_017E' });
check('a renumbered table stops the import before anything is written', p.status !== 0 && /labels changed/.test(p.stderr), p.stderr.slice(0, 300));
p = runImporter({ MIN_ZCTAS: '30000' });
check('too few ZCTAs stops the import', p.status !== 0 && /floor/.test(p.stderr), p.stderr.slice(0, 300));

console.log('\n5. The market model uses the richer income when it can');
process.env.SUPABASE_URL = 'https://db.test'; process.env.SUPABASE_ANON_KEY = 'anon'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
const home = { zip: '38017', lat: 35.04, lon: -89.66, pop_18plus: 30000 };
const dem = { zip: '38017', state: 'TN', 'Total Population': 40000, 'Insured Population': 37000 };
// 40 TN ZIPs: 38017 is the wealthiest, lowest-poverty one.
const bands = (hi) => [5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 10, 10, hi, hi, hi, hi].concat([]).slice(0, 16);   // 16 bands
const acsRow = (zip, median, hi, pov) => ({ zip, households: bands(hi).reduce((a, x) => a + x, 0), median_hh_income: median, poverty_universe: 1000, poverty_below: pov, income_bands: bands(hi) });
let acsRows = [acsRow('38017', 140000, 30, 20)].concat(Array.from({ length: 39 }, (_, i) => acsRow('37' + String(100 + i), 40000 + i * 1000, 3 + (i % 5), 100 + i * 3)));
globalThis.fetch = async (url) => {
  const u = decodeURIComponent(String(url));
  const J = rows => ({ ok: true, status: 200, json: async () => rows });
  if (/[?&](npi|zip|fips|id)=gt\./.test(u)) return J([]);
  if (u.includes('cdc_places?zip=eq.')) return J([home]);
  if (u.includes('cdc_places?measureid=eq.DENTAL&lat=gte')) return J([home]);
  if (u.includes('cdc_places?zip=in.(')) return J([{ zip: '38017', measureid: 'CHD', value: 8.5, pop_18plus: 30000, data_year: 2023 }]);
  if (u.includes('demographics_raw?zip=eq') || u.includes('demographics_raw?zip=gte')) return J([dem]);
  if (u.includes('census_acs_zcta')) { if (acsRows === 'throw') throw new Error('boom'); return J(acsRows); }
  return J([]);
};
const { handler } = require('../v2/netlify/functions/market-score.js');
const payOf = async () => {
  const d = JSON.parse((await handler({ httpMethod: 'GET', queryStringParameters: { zip: '38017' }, headers: {} })).body);
  return d.model.specialties[0].evidence.pay;
};
let pay = await payOf();
check('income is ranked from ACS detail, and says so', pay && pay.income_basis === 'acs', JSON.stringify(pay));
check('the detail carries the raw figures and the three percentiles', pay.income_detail && pay.income_detail.median_income === 140000
  && pay.income_detail.share_100k > 0 && pay.income_detail.poverty_rate === 2 && pay.income_detail.median_pct >= 95 && pay.income_detail.low_poverty_pct >= 95, JSON.stringify(pay.income_detail));
check('a rich, low-poverty ZIP lands at the top of the income rank', pay.income_pct >= 95, String(pay.income_pct));
acsRows = acsRows.slice(0, 10);
pay = await payOf();
check('too few ZIPs in the state to rank: back to the coarse measure', pay.income_basis !== 'acs' && !pay.income_detail);
acsRows = acsRows.slice(1).concat([]);
acsRows = Array.from({ length: 40 }, (_, i) => acsRow('37' + String(100 + i), 50000, 5, 100));
pay = await payOf();
check('this ZIP missing from ACS: back to the coarse measure', pay.income_basis !== 'acs');
acsRows = 'throw';
pay = await payOf();
check('a failed or missing ACS read never breaks the score', pay && pay.income_basis !== 'acs');

{
  const { pickSignalVars } = await import('./lib/acs.mjs');
  const labels = { B25044_001E: 'Estimate!!Total:', B25044_002E: 'Estimate!!Total:!!Owner occupied:', B25044_003E: 'Estimate!!Total:!!Owner occupied:!!No vehicle available',
    B25044_004E: 'Estimate!!Total:!!Owner occupied:!!1 vehicle available', B25044_009E: 'Estimate!!Total:!!Renter occupied:', B25044_010E: 'Estimate!!Total:!!Renter occupied:!!No vehicle available' };
  const sv = pickSignalVars(labels, { no_vehicle: 'B25044' });
  check('households with no vehicle add owners and renters over all households', sv && sv.no_vehicle && sv.no_vehicle.cells.join() === 'B25044_003E,B25044_010E' && sv.no_vehicle.universe.join() === 'B25044_001E', JSON.stringify(sv));
}
{
  const { ageBandOf, pickAgeBands, ageFields } = await import('./lib/acs.mjs');
  check('age bands from Census labels', ageBandOf('Estimate!!Total:!!Under 19 years:!!No health insurance coverage') === 'u19' && ageBandOf('Estimate!!Total:!!Male:!!6 to 18 years:') === 'u19'
    && ageBandOf('Estimate!!Total:!!19 to 64 years:!!With Medicare coverage') === 'a19_64' && ageBandOf('Estimate!!Total:!!65 years and over:') === 'a65' && ageBandOf('Estimate!!Total:!!Male:!!75 years and over:') === 'a65' && ageBandOf('Estimate!!Total:') === null);
  const L = { C27001_001E: 'Estimate!!Total:', C27001_002E: 'Estimate!!Total:!!Under 19 years:', C27001_004E: 'Estimate!!Total:!!Under 19 years:!!No health insurance coverage',
    C27001_005E: 'Estimate!!Total:!!19 to 64 years:', C27001_007E: 'Estimate!!Total:!!19 to 64 years:!!No health insurance coverage',
    C27001_008E: 'Estimate!!Total:!!65 years and over:', C27001_010E: 'Estimate!!Total:!!65 years and over:!!No health insurance coverage',
    C27006_004E: 'Estimate!!Total:!!19 to 64 years:!!With Medicare coverage', C27006_007E: 'Estimate!!Total:!!65 years and over:!!With Medicare coverage',
    C27004_003E: 'Estimate!!Total:!!Under 19 years:!!With employer-based health insurance', C27004_006E: 'Estimate!!Total:!!19 to 64 years:!!With employer-based health insurance', C27004_009E: 'Estimate!!Total:!!65 years and over:!!With employer-based health insurance' };
  const ab = pickAgeBands(L, { uninsured: ['C27001_004E', 'C27001_007E', 'C27001_010E'], medicare: ['C27006_004E', 'C27006_007E'], medicaid: [] }, { employer: { cells: ['C27004_003E', 'C27004_006E', 'C27004_009E'] } });
  check('coverage cells kept by age band, universe from the age subtotals', ab && ab.universe.u19.join() === 'C27001_002E' && ab.keys.medicare.a65.join() === 'C27006_007E' && !ab.keys.medicare.u19 && ab.keys.employer.a19_64.join() === 'C27004_006E', JSON.stringify(ab));
  const f = ageFields({ C27001_002E: 100, C27001_004E: 5, C27001_005E: 300, C27001_007E: 30, C27001_008E: 80, C27001_010E: 1, C27006_004E: 10, C27006_007E: 78, C27004_003E: 60, C27004_006E: 200, C27004_009E: 400 }, ab);
  check('per band counts; a count above its band is unknown, a band with no cell is null', f.u19.pop === 100 && f.u19.uninsured === 5 && f.u19.medicare === null && f.a65.medicare === 78 && f.a65.employer === null && f.a19_64.employer === 200, JSON.stringify(f));
  check('no age subtotals means no age split', pickAgeBands({ C27001_004E: L.C27001_004E }, { uninsured: ['C27001_004E'] }, null) === null);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
