// The market benchmark builder (scripts/build-market-benchmarks.mjs), end to
// end against a fake Supabase: a specialty's national rate counts listings by
// NUCC code through the reviewed table, never by name.
//
// node scripts/test-market-benchmarks.mjs
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
const ZipState = createRequire(import.meta.url)('../v2/assets/zip-state.js');

let pass = 0, fail = 0;
const check = (l, c, d) => { if (c) { pass++; console.log(`  PASS  ${l}`); } else { fail++; console.log(`  FAIL  ${l}${d ? '\n        ' + d : ''}`); } };

const L = (npi, code, state = 'TN', name = 'Cardiovascular Disease Physician') => ({ npi, taxonomy_code: code, primary_taxonomy: name, state });
const individuals = [
  L('1000000001', '207RC0000X'), L('1100000002', '207RC0000X'), L('1200000003', '207RC0000X'),
  // the name says cardiology; the code says dermatology, and the code counts
  L('1300000004', '207N00000X'), L('1400000005', '207N00000X', 'AR'),
  L('1500000006', null),                                   // no code: state density only
  L('1600000007', '363LF0000X', 'TN', 'Family Nurse Practitioner')
];
const clinics = [L('1700000008', '261QP2300X', 'TN', 'Primary Care Clinic/Center'),
  L('1710000009', '3336C0003X', 'TN', 'Community/Retail Pharmacy'), L('1720000010', '261QF0400X', 'TN', 'Federally Qualified Health Center (FQHC)')];

// All residents: one ZIP in every state, and one the Census counts nobody in.
const zipOf = st => { for (let z = Number(ZipState.ranges(st)[0][0]); ; z++) { const s = String(z).padStart(5, '0'); if (ZipState.stateOf(s) === st) return s; } };
const residents = ZipState.states().map(st => ({ zip: st === 'TN' ? '38017' : st === 'AR' ? '72201' : zipOf(st), state: st, pop_total: st === 'TN' ? 160000000 : st === 'AR' ? 110000000 : 1500000 })).concat({ zip: '72202', state: 'AR', pop_total: 0 });
// The resident averages need a listing in every state.
ZipState.states().forEach((st, i) => { if (st !== 'TN' && st !== 'AR') clinics.push(L('17300' + String(i).padStart(5, '0'), null, st)); });

const dir = mkdtempSync(join(tmpdir(), 'bench-'));
const preload = join(dir, 'preload.mjs');
writeFileSync(preload, `
const RES = ${JSON.stringify(residents)}, IND = ${JSON.stringify(individuals)}, ORG = ${JSON.stringify(clinics)};
const J = v => ({ ok: true, status: 200, json: async () => v, text: async () => JSON.stringify(v) });
globalThis.fetch = async (url, o = {}) => {
  const u = decodeURIComponent(String(url));
  if (o.method === 'POST') { console.log('POSTED ' + o.body); return J([]); }
  if (u.includes('cdc_places')) return J(u.includes('measureid=eq.DENTAL') && !u.includes('zip=gt.')
    ? [{ zip: '38017', value: 60, pop_18plus: 100000000 }, { zip: '72201', value: 60, pop_18plus: 100000000 }] : []);
  if (u.includes('clinician_weight')) return J(u.includes('npi=gt.') ? [] : [{ npi: '1000000001', w: 0.6 }]);
  if (u.includes('demographics_raw')) return J(u.includes('id=gt.') ? [] : [
    { zip: '38017', state: 'TN', 'Total Population': 200000000 }, { zip: '72201', state: 'AR', 'Total Population': 100000000 }]);
  if (u.includes('census_acs_zcta')) return J(u.includes('zip=gt.') ? [] : RES);
  const table = u.includes('provider_individuals') ? IND : u.includes('clinics') ? ORG : null;
  if (table) {
    if (!u.includes('select=npi,taxonomy_code,state')) throw new Error('builder must read taxonomy_code: ' + u);
    if (u.includes('npi=gt.')) return J([]);
    const lo = u.match(/npi=gte\\.(\\d+)/)[1], hi = u.match(/npi=lt\\.(\\d+)/)[1];
    return J(table.filter(r => r.npi.slice(0, 2) >= lo && r.npi.slice(0, 2) < hi));
  }
  throw new Error('unexpected fetch ' + u);
};
`);
const run = (pre, ...args) => spawnSync(process.execPath, ['--import', pre, 'scripts/build-market-benchmarks.mjs', ...args],
  { env: { ...process.env, SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'svc', MIN_LISTINGS: '5' }, encoding: 'utf8', timeout: 60000 });
const p = run(preload, '--dry-run');
const out = p.stdout + p.stderr;
const listings = label => { const m = out.match(new RegExp('  ' + label.replace(/[/()]/g, '\\$&') + ': (\\d+) listings')); return m ? Number(m[1]) : null; };

check('the builder runs in dry-run mode', p.status === 0 && /dry run, nothing written/.test(out), out.slice(-800));
check('cardiology counts its 3 coded listings, not the 6 that carry its name', listings('Heart / cardiology') === 3, String(listings('Heart / cardiology')));
check('the site-weighted rate counts a split clinician as 0.6', /Heart \/ cardiology: 3 listings, [\d.]+\/1k \(site-weighted 2\.6\)/.test(out), (out.match(/Heart \/ cardiology:.*/) || [''])[0]);
check('dermatology counts the listings whose code says dermatology', listings('Skin / dermatology') === 2);
check('primary care counts the family NP, the primary care clinic and the FQHC by code', listings('Primary care / family doctor') === 3);
check('nursing and physician assistant are searchable but not scored', listings('Nursing (RN, LPN)') === null && listings('Physician assistant') === null);
check('a category that is searchable but not scored gets no benchmark', listings('Other health services') === null && listings('Hospital-based clinicians') === null);
check('the uncoded listing is reported', /provider_individuals: 7 rows, 4 distinct taxonomy codes, 1 without one/.test(out), out.match(/provider_individuals:.*/) && out.match(/provider_individuals:.*/)[0]);
// Places patients go (2026-10-25): organizations per care type, clinicians never.
const sites = type => { const m = out.match(new RegExp('  ' + type.replace(/[/()&]/g, '\\$&') + ': (\\d+) sites')); return m ? Number(m[1]) : null; };
check('a retail pharmacy counts as a pharmacy site', sites('Pharmacies') === 1, String(sites('Pharmacies')));
check('an FQHC counts as a low-cost clinic', sites('Low-cost clinics') === 1, String(sites('Low-cost clinics')));
check('a type with no sites anywhere is printed with 0 and gets no row', sites('Urgent care') === 0);
check('state density still counts every listing, coded or not', /TN: 9 listings/.test(out) && /AR: 1 listings/.test(out), (out.match(/  (TN|AR): .*/g) || []).join(' | '));

// The versioned averages (2026-12-23): beside the old ones, in the same request.
check('the dry run prints both averages', /TN: 9 listings \/ 160,000,000 residents = 0\/1k \(older count: 0\)/.test(out), (out.match(/TN:.*/g) || []).join(' | '));
const posts = (run(preload).stdout.match(/^POSTED .*$/gm) || []).map(l => JSON.parse(l.slice(7)));
const dens = (posts[0] || []).filter(r => r.kind === 'state_density'), key = k => (dens.find(r => r.key === k) || {}).data;
check('everything is written in one request, marker included', posts.length === 1 && key('residents-v1') && key('residents-v1').complete === true && key('residents-v1').states === 52, JSON.stringify(key('residents-v1')));
check('the old average keeps its own row and its own count', key('TN').population === 200000000 && key('residents-v1:TN').population === 160000000 && key('TN').listings === key('residents-v1:TN').listings);
check('a ZIP with nobody counted adds no people and no ZIP', key('residents-v1:AR').population === 110000000 && key('residents-v1:AR').zips === 1);
const only = JSON.parse((run(preload, '--residents-only').stdout.match(/^POSTED (.*)$/m) || [])[1] || '[]');
check('--residents-only writes the 52 new averages and the marker, no other row', only.length === 53 && only.every(r => r.kind === 'state_density' && r.key.startsWith('residents-v1')), String(only.length));
const short = join(dir, 'short.mjs'); writeFileSync(short, readFileSync(preload, 'utf8').replace('? [] : RES)', '? [] : RES.filter(r => r.zip !== ' + JSON.stringify(residents[0].zip) + '))'));
const cut = run(short); check('a state with no resident average stops the write, old rows included', cut.status !== 0 && /only 51 of 52 states/.test(cut.stderr) && !/POSTED/.test(cut.stdout), cut.stderr.slice(0, 300));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
