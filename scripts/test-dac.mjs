// node scripts/test-dac.mjs: Doctors and Clinicians helpers (scripts/lib/dac.mjs).
import { readFileSync } from 'node:fs';
import { addRow, siteWeight, splitCsv, assignment, zip5 } from './lib/dac.mjs';
let pass = 0, fail = 0;
const check = (l, c) => { if (c) { pass++; console.log('  PASS  ' + l); } else { fail++; console.log('  FAIL  ' + l); } };
const hdr = ['NPI', 'Ind_PAC_ID', 'Grd_yr', 'Telehlth', 'org_pac_id', 'adr_ln_1', 'ZIP Code', 'adrs_id', 'pri_spec', 'ind_assgn'];
const col = {}; hdr.forEach((h, i) => { col[h.toLowerCase()] = i; });
const m = new Map();
addRow(m, col, splitCsv('1003000142,99,1999,,195,"1360 ARROWHEAD DR",435371728,A1,ANESTHESIOLOGY'));
addRow(m, col, splitCsv('1003000142,99,1999,Y,195,2600 NAVARRE AVE,436163207,A2,ANESTHESIOLOGY'));
addRow(m, col, splitCsv('1003000142,99,1999,,195,2600 NAVARRE AVE,436163207,A2,ANESTHESIOLOGY'));
const r = m.get('1003000142');
check('rows fold into one NPI with distinct sites', r.addrs.size === 2 && r.orgs.size === 1);
check('telehealth is true when any row says Y', r.tele === true);
check('graduation year kept', r.grad === 1999);
check('a bad NPI is skipped', addRow(m, col, splitCsv('12345,1,2000,,,,,,')) === false);
addRow(m, col, splitCsv('1111111111,1,2035,,,,,,X'));
check('an impossible graduation year is dropped', m.get('1111111111').grad === null);
check('weight: one site is a full clinician', siteWeight(1, 1) === 1);
check('weight: several sites keep 0.6 at the main site', siteWeight(2, 4) === 0.6 && siteWeight(4, 1) === 0.6);
check('weight: many sites still keep the main share', siteWeight(12, 0) === 0.6);
check('weight: not in the file uses NPPES alone', siteWeight(null, 2) === 0.6 && siteWeight(null, 0) === 1);
// Medicare's rates (ind_assgn, migration 066)
const as = (...v) => { const x = new Map(); v.forEach(a => addRow(x, col, splitCsv('1003000142,9,2000,,1,A,1,A1,X,' + a))); return assignment(x.get('1003000142')); };
check('rates: Y and M are kept', as('Y') === 'Y' && as('m', 'M') === 'M');
check('rates: a blank row does not hide a stated one', as('', 'Y') === 'Y');
check('rates: blank, contradictory or unlisted values are unknown', as('') === null && as('Y', 'M') === null && as('N') === null);
check('ZIPs are written as the weekly counts write them', zip5('2114') === '02114' && zip5('38017-1234') === '38017' && zip5('') === '');
const mig = readFileSync('supabase/migrations/066_medicare_assignment.sql', 'utf8').replace(/^--.*$/gm, ''), sh = readFileSync('scripts/dac-load.sh', 'utf8');
check('migration 066 only adds a nullable column, safe to repeat', /add column if not exists medicare_assignment text/.test(mig) && !/not null|drop|update |delete|truncate/i.test(mig));
check('an apply stops before any change when 066 is missing', sh.indexOf('Apply migration 066') > 0 && sh.indexOf('Apply migration 066') < sh.indexOf('truncate'));
check('the load never applies 066 itself', !/-f \S*066/.test(sh));

// What a load would do to market scores (lib/dac-scores.mjs)
{ const L = await import('./lib/dac-scores.mjs');
  const D = new Map([['38017,AAA', -4], ['38017,BBB', 0.4], ['99999,AAA', -96]]);
  const rows = [{ zip: '38017', taxonomy_code: 'AAA', src: 'i', n: 10, w: 9 }, { zip: '38017', taxonomy_code: 'AAA', src: 'c', n: 10, w: 10 }, { zip: '38018', taxonomy_code: 'AAA', src: 'i', n: 5, w: 5 }, { zip: '38017', taxonomy_code: 'BBB', src: 'i', n: 1, w: 1 }];
  const got = L.countsPatch(D)('listing_counts_zip', rows).map(r => r.w);
  check('counts: only clinicians in that ZIP and code change, within what they can weigh', JSON.stringify(got) === '[6,10,5,1]');
  check('counts: other tables are untouched', L.countsPatch(D)('cdc_places', rows) === rows);
  const bm = [{ kind: 'specialty', key: 'S', data: { adults: 1000, rate_per_1k: 5, rate_per_1k_weighted: 4 } }, { kind: 'specialty', key: 'T', data: { adults: 1000, rate_per_1k_weighted: 4 } }, { kind: 'measure', key: 'CHD', data: {} }];
  const rt = L.ratesPatch(D, k => k === 'S' ? ['AAA'] : ['ZZZ'])('market_benchmarks', bm);
  check('rates: the weighted national rate moves by the national change, the plain one never', rt[0].data.rate_per_1k_weighted === 0 || Math.abs(rt[0].data.rate_per_1k_weighted - (4 - 100)) < 1e-6 && rt[0].data.rate_per_1k === 5 && rt[1] === bm[1] && rt[2] === bm[2]);
  // A stand-in for market-score: score = the ZIP's total weight.
  let reads = 0, wrote = false; const real = globalThis.fetch;
  globalThis.fetch = L.install(async (u, o) => { reads++; if (o && o.method) wrote = true; return new Response(JSON.stringify(rows)); });
  const fake = basis => async ev => { const r = await (await fetch('https://x/rest/v1/listing_counts_zip?zip=' + ev.queryStringParameters.zip)).json(); return { statusCode: 200, body: JSON.stringify({ catchment: { counts_basis: basis }, model: { specialties: [{ specialty: 'S', score: r[0].w, archetype_name: r[0].w > 7 ? 'Balanced' : 'Thin' }] } }) }; };
  const s = await L.scoreZip(fake('zip_totals'), '38017', [L.countsPatch(D), L.countsPatch(new Map())]);
  check('scored before and after from one read', s[0][0].score === 9 && s[1][0].score === 6 && s[2][0].score === 9 && reads === 1);
  check('a ZIP not scored from the weekly counts is left out, never "no change"', await L.scoreZip(fake('listings'), '38017', [L.countsPatch(D)]) === null);
  const writer = async () => { try { await fetch('https://x/rest/v1/t', { method: 'POST' }); } catch { return { statusCode: 500, body: '' }; } return { statusCode: 200, body: '{}' }; };
  check('a write is refused', await L.scoreZip(writer, '38017', []) === null && !wrote);
  globalThis.fetch = real;
  const a = L.newTally(), b = L.newTally(); L.tally(a, '38017', s[0], s[1]); L.tally(b, '38017', s[0], s[2]);
  check('tally: how many, how far, which label', a.changed === 1 && a.up === 0 && a.by[3] === 1 && a.areas === 1 && a.most.d === -3 && b.changed === 0 && b.n === 1);
  const text = L.report({ counts: a, rates: b, checked: 1, failed: 2, zips: 50, minutes: 1 });
  check('report: a sample says it is one, and names ZIPs left out', /Checked 1 of the 50 scored ZIPs, picked at random/.test(text) && /estimated \| about 50/.test(text) && /2 more ZIPs could not be checked/.test(text) && /Nothing was written/.test(text) && /0\.0% of these scores take supply from stored drive-time figures/.test(text)); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
