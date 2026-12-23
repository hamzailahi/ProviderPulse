// ZIP market scores (UX plan 1.3, migration 061): which market-score answers
// become rows, which drop a ZIP and which keep its old rows; the CSV the
// loader reads; and the dashboard wiring.
import { readFileSync } from 'node:fs';
import { rowsFrom, csvLine, COLUMNS } from './lib/zip-scores.mjs';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.error('FAIL', m); } };
const meta = { state: 'TN', lat: '35.04', lng: '-89.66', adults: '40000', runDate: '2026-12-16' };
const spec = (s, extra = {}) => ({ specialty: s, score: 61.6, archetype: 'balanced', archetype_name: 'Balanced', confidence: 'high', scores: { patient_need: 55, viability: 70 },
  factors: { access: 40 }, clinicians: 12.6, evidence: { access: { per_1k: 0.5, national_per_1k: 0.6, basis: 'e2sfca' }, competition: { nearest_miles: null }, pay: { yield_pct: 77 } }, ...extra });
const res = (body, code = 200) => ({ statusCode: code, body: JSON.stringify(body) });

let r = rowsFrom('38017', res({ catchment: { zip_count: 12, furthest_miles: 9.4 }, model: { specialties: [spec('A'), spec('B')] } }), meta);
ok(r.outcome === 'ok' && r.rows.length === 2, 'one row per scored specialty');
const a = r.rows[0];
ok(a.score === 62 && a.patient_need === 55 && a.viability === 70 && a.access === 40, 'scores rounded to whole numbers');
ok(a.access_per_1k === 0.5 && a.national_per_1k === 0.6 && a.access_basis === 'e2sfca' && a.clinicians === 12.6, 'access evidence kept as is');
ok(a.nearest_competitor_mi === null, 'no competitor stays null, never 0');
ok(a.lat === 35.04 && a.adults === 40000 && a.state === 'TN' && a.run_date === '2026-12-16' && a.catchment_zips === 12, 'meta and catchment carried');
ok(rowsFrom('1', res({}, 500), meta).outcome === 'failed', 'HTTP error keeps old rows');
ok(rowsFrom('1', { statusCode: 200, body: 'not json' }, meta).outcome === 'failed', 'bad body keeps old rows');
ok(rowsFrom('1', res({ catchment: { listings_failed: true }, model: { specialties: [spec('A')] } }), meta).outcome === 'failed', 'a failed listing load never stores a score');
ok(rowsFrom('1', res({ model: { available: false, reason: 'The provider directory did not answer for part of this area, so competitors cannot be counted. Try again in a moment.' } }), meta).outcome === 'failed', 'a directory outage is retried');
ok(rowsFrom('1', res({ model: { available: false, reason: 'CDC PLACES has no data here' } }), meta).outcome === 'unscorable', 'a ZIP the model cannot score drops its rows');
ok(rowsFrom('1', res({ available: false, reason: 'No population data for this ZIP, so it cannot be scored' }), meta).outcome === 'unscorable', 'no population: the live card cannot score it either, so it is dropped, not retried');
ok(rowsFrom('1', res({ available: false, reason: 'No demographic data for this ZIP' }), meta).outcome === 'unscorable', 'no demographics row: unscorable');
ok(rowsFrom('1', res({ available: false, reason: 'Scoring is unavailable right now' }), meta).outcome === 'failed', 'a scoring error with no model is a failure, retried');

const line = csvLine({ ...a, archetype_name: 'Odd, "quoted"' });
ok(line.split(',').length >= COLUMNS.length && line.includes('"Odd, ""quoted"""'), 'CSV quotes commas and quotes');
ok(csvLine({ zip: '38017' }).split(',').length === COLUMNS.length && csvLine({ zip: '38017' }).startsWith('38017,'), 'missing values are empty cells in column order');
const mig = readFileSync('supabase/migrations/061_zip_market_scores.sql', 'utf8');
ok(COLUMNS.every(c => new RegExp('\\n  ' + c + '\\s').test(mig)), 'every CSV column exists in the table, in order');
ok(/revoke insert, update, delete on public\.zip_market_scores from anon, authenticated/.test(mig) && /for select to anon, authenticated using \(true\)/.test(mig), 'public read, no public write');

const dash = readFileSync('v2/assets/dashboard-where.js', 'utf8');
const v3Src = readFileSync('v2/assets/dashboard-v3.js', 'utf8');
ok(/p\.appendChild\(nearbyCard\(d, s\)\);/.test(dash) && (dash.match(/p\.appendChild\(compareCard\(s\)\);/g) || []).length === 2, 'Where carries the nearby list and the comparison');
ok(/if \(near0 && near0\.key === key\) return;/.test(dash) && /store\.state === 'failed'\) return;/.test(dash), 'a failed ranking load waits for Try again, in the list and on the map (no repaint loop)');
ok(/SAVED_KEY = 'pp\.dash\.savedReports'/.test(v3Src) && /browser storage is full/.test(v3Src), 'saved reports live in this browser and say when storage is full');
ok(!/innerHTML/.test(dash.slice(dash.indexOf('function whereCard'), dash.indexOf('function titleWord'))), 'the new cards never use innerHTML');

// market-score's demographics row (2026-12-15): the populated row wins, the
// ACS row stands in when none has a population, and neither means refuse.
const { createRequire } = await import('node:module');
const { pickDemRow } = createRequire(import.meta.url)('../v2/netlify/functions/market-score.js');
let pk = pickDemRow([{ state: 'NC', 'Total Population': null }, { state: 'NJ', 'Total Population': 25946 }], { state: 'NJ', pop_total: 26000 }, 'NJ');
ok(pk.basis === 'census' && pk.dem.state === 'NJ', 'a second, empty row in another state is never picked');
pk = pickDemRow([{ state: 'TX', 'Total Population': 100 }, { state: 'OK', 'Total Population': 900 }], { state: 'OK' }, 'TX');
ok(pk.dem.state === 'TX' && pk.dem['Total Population'] === 100, 'with two populated rows, the one in the ZIP\'s own state wins, whatever the ACS row says');
pk = pickDemRow([{ state: 'VT', 'Total Population': 500 }], { state: 'VT' }, 'VA');
ok(pk.dem.state === 'VA' && pk.dem['Total Population'] === 500, 'a row filed under the wrong state keeps its figures and loses its state');
pk = pickDemRow([{ state: 'KY', 'Total Population': null }], { state: 'KY', pop_total: 31000, ins_universe: 30000, ins_uninsured: 1500 });
ok(pk.basis === 'acs' && pk.dem['Total Population'] === 31000 && pk.dem['Insured Population'] === 29450, 'no population: the ACS population and insured share stand in');
pk = pickDemRow([{ state: 'KY', 'Total Population': null }], { state: 'KY', pop_total: 31000, ins_universe: null, ins_uninsured: null });
ok(pk.basis === 'acs' && pk.dem['Insured Population'] === null, 'an unknown ACS insured share stays unknown, never zero');
pk = pickDemRow([{ state: 'CA', 'Total Population': 0 }], { state: 'CA', pop_total: 0 });
ok(!(Number(pk.dem['Total Population']) > 0), 'no population anywhere: still refused');
ok(pickDemRow([], null).dem === null, 'no rows at all: no demographics');
const { acsAgeShares } = createRequire(import.meta.url)('../v2/netlify/functions/market-score.js');
const flat = Array(18).fill(50);
const sh = acsAgeShares({ age_male: flat, age_female: flat });
ok(Math.abs(sh.under18 - 3.6 / 18) < 1e-9 && Math.abs(sh.over65 - 5 / 18) < 1e-9 && Math.abs(sh.age19to44 - 5.2 / 18) < 1e-9, 'ACS age shares from the five-year bands');
ok(acsAgeShares({ age_male: flat, age_female: flat.slice(0, 17) }) === null && acsAgeShares({ age_male: flat.map((x, i) => i === 4 ? null : x), age_female: flat }) === null, 'a missing band means no age mix, never a guess');
pk = pickDemRow([], { state: null, pop_total: 5000, ins_universe: 4000, ins_uninsured: 400 }, 'CO');
ok(pk.basis === 'acs' && pk.dem.state === 'CO', 'an ACS row with no state takes the shared rule\'s');
ok(pickDemRow([], { state: 'CO', pop_total: 5000 }, null).dem.state === null, 'no state by the rule: none is borrowed, and the ZIP is refused');
ok(rowsFrom('20317', res({ available: false, reason: 'No state data for this ZIP, so it cannot be scored' }), meta).outcome === 'unscorable', 'a ZIP with no known state is not retried for ever');
const ms = readFileSync('v2/netlify/functions/market-score.js', 'utf8');
ok(/if \(\(byResidents \|\| !demHasPop\) && acsStatus !== 200\)/.test(ms) && /unavailable\('acs_read_' \+ acsStatus\)/.test(ms), 'a failed ACS read is "unavailable" (retried), never "no population"');
ok(rowsFrom('1', res({ available: false, reason: 'Scoring is unavailable right now', detail: 'acs_read_503' }), meta).reason.includes('acs_read_503'), 'the job names the failed read');

ok(/populationBasis === 'acs' \? \{ insured: insuredRate \}/.test(ms), 'an ACS stand-in never ranks an age mix it does not have');
ok(/population_basis: populationBasis/.test(ms), 'the response says which population it used');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
