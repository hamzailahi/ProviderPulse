#!/usr/bin/env node
// Places as ZIPs, counts by ZIP, and the dashboard's view of an area too big to load whole.
//   node scripts/test-places.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { problems } from './build-big-cities.mjs';
const require = createRequire(import.meta.url);
const P = require('../v2/assets/places.js'), LC = require('../v2/assets/listing-counts.js'), Big = require('../v2/assets/big-cities.js');
const read = p => readFileSync(new URL('../v2/' + p, import.meta.url), 'utf8');
let pass = 0, fail = 0;
const ok = (c, what, got) => { if (c) pass++; else { fail++; console.log('FAIL ' + what + (got === undefined ? '' : ' ' + JSON.stringify(got))); } };
const core = read('assets/dashboard-core.js'), big = read('assets/dashboard-bigarea.js');
const COUNTIES = JSON.parse(core.match(/COUNTY_NAMES = (\{.*?\});/)[1]);

// ---- names ---------------------------------------------------------------------------
const fips = q => (P.fixed(q, COUNTIES) || {}).fips, five = '36061,36047,36081,36005,36085';
for (const q of ['New York, NY', 'New York City', 'New York City, NY', 'NYC', 'nyc', 'New York', 'New York, New York']) ok(String(fips(q)) === five, q + ' is all five boroughs', fips(q));
for (const [q, f] of [['Manhattan', '36061'], ['Manhattan, NY', '36061'], ['manhattan ny', '36061'], ['Brooklyn, New York', '36047'], ['Queens, NYC', '36081'], ['Queens, New York City', '36081'], ['The Bronx', '36005'], ['Bronx, NY', '36005'], ['Staten Island, NY', '36085'],
  ['Shelby County, TN', '47157'], ['Orleans Parish, LA', '22071'], ['St. Louis County, MO', '29189'], ['Baltimore County MD', '24005']]) ok(String(fips(q)) === f, q, fips(q));
for (const q of ['Manhattan, KS', 'Brooklyn, OH', 'Bronx, TX', 'Buffalo, NY', 'NY', 'Collierville, TN', 'Queens Village']) ok(P.fixed(q, COUNTIES) === null, q + ' is searched as a city, as before', P.fixed(q, COUNTIES));
ok(/^There are \d+ places called Shelby County\. Add the state/.test(P.fixed('Shelby County', COUNTIES).ask), 'a county name in several states asks which');
for (const [a, b] of [['Houston TX', 'Houston, TX'], ['Houston, Texas', 'Houston, TX'], ['Washington DC', 'Washington, DC'], ['Kansas City Missouri', 'Kansas City, MO'], ['Port Washington', 'Port Washington'], ['West Virginia', 'West Virginia'], ['New York', 'New York'], ['Fort Washington, MD', 'Fort Washington, MD'], ['Memphis', 'Memphis'], ['Vancouver, Washington', 'Vancouver, WA'], ['Boston, MA, USA', 'Boston, MA']]) ok(P.tidy(a) === b, a, P.tidy(a));

ok(/Connecticut by county/.test(P.fixed('Fairfield County, CT', COUNTIES).ask) && /Connecticut/.test(P.fixed('Litchfield County', COUNTIES).ask) && !/, CT\.$/.test(P.fixed('Fairfield County', COUNTIES).ask), 'a Connecticut county says so, and is never the example');
const v3 = read('assets/dashboard-v3.js'), ASKS = new RegExp(/var ASKS = \/(.*)\/;/.exec(v3)[1]);
ok(ASKS.test(P.fixed('St. Louis County', COUNTIES).ask) && ASKS.test(P.fixed('Fairfield County, CT', COUNTIES).ask) && ASKS.test('XX is not a US state.') && !ASKS.test('The ZIPs of Queens did not load. Try again.'), 'a question is not a failed load, and a failed load is not a question');
const askedOf = new Function('search', v3.slice(v3.indexOf('function asked()'), v3.indexOf('function paintWelcome()')) + 'return asked();');
ok(askedOf({ msg: P.fixed('St. Louis County', COUNTIES).ask })[0] === 'There are 2 places called St. Louis County.', 'and it is split after the name');

// ---- the big cities --------------------------------------------------------------------
ok(problems(Big).length === 0, 'the table is whole', problems(Big));
ok(problems({ AS_OF: '2026-01-01', ZIPS: { 'X, TX': '1 2' } }).length > 0, 'and a damaged one is noticed');
for (const q of ['Houston', 'houston, tx', 'Houston Texas', 'St. Louis, MO', 'Saint Louis', 'Washington, DC']) ok((P.fixed(q, COUNTIES) || {}).city, q + ' has its ZIPs');
ok(P.fixed('Houston, MS', COUNTIES) === null && P.fixed('Columbus, GA', COUNTIES) === null, 'its namesake in another state does not');
ok(P.fixed('Houston', COUNTIES).zips.includes('77030') && P.fixed('Los Angeles, CA', COUNTIES).zips.includes('90048'), 'the medical centers are in them');
ok(P.cityZips({ 77030: 90, 10001: 1, 77401: 5, 77005: 20 }, { 77030: 95, 10001: 900, 77401: 200, 77005: 60 }).join() === '77005,77030', 'a ZIP is a city\'s when one organization in ten there says so, never by one listing');

// ---- counties -----------------------------------------------------------------------------
const XW = [['10001', '36061', 1], ['10463', '36061', 0.104], ['10463', '36005', 0.896], ['10110', '36061', 0], ['11001', '36081', 0.2], ['11001', '36059', 0.8]].map(r => ({ zip: r[0], fips: r[1], res_ratio: r[2] }));
const db = rows => async path => { const f = /fips=eq\.(\d+)/.exec(path), z = /zip=in\.\(([\d,]+)\)/.exec(path); return rows && rows.filter(r => f ? r.fips === f[1] : z[1].split(',').includes(r.zip)); };
let r = await P.find('Manhattan, NY', { counties: COUNTIES, get: db(XW) });
ok(r.zips.join() === '10001,10110' && r.name === 'Manhattan', 'a ZIP is in the borough with most of its homes; one with no homes stays', r);
ok((await P.find('NYC', { counties: COUNTIES, get: db(XW) })).zips.join() === '10001,10110,10463', 'the boroughs together, each ZIP once');
r = await P.find('Manhattan, NY', { counties: COUNTIES, get: db(null) });
ok(r.failed === true && !r.zips, 'a crosswalk that did not load is a failure, not a place with no ZIPs');

// ---- neighborhoods ---------------------------------------------------------------------------
const F = (text, kind, ctx, o) => Object.assign({ text, relevance: 1, center: [-73.955, 40.775], place_type: ['place'], place_name: text + ', ' + ctx.join(', ') + ', United States', properties: { place_designation: kind, country_code: 'us' }, context: ctx.map((t, i) => ({ id: (i === ctx.length - 1 ? 'region.' : 'municipality.') + i, text: t })) }, o);
const ues = F('Upper East Side', 'suburb', ['Manhattan', 'New York']);
ok(P.neighborhoodOf('Upper East Side', [ues]).name === 'Upper East Side, Manhattan, New York' && P.neighborhoodOf('upper east side, NY', [ues]).at.join() === '40.775,-73.955', 'a neighborhood gives its center');
ok(P.neighborhoodOf('Midtown, Memphis', [F('Midtown', 'quarter', ['Memphis', 'Tennessee'])]) && !P.neighborhoodOf('Midtown, Dallas', [F('Midtown', 'quarter', ['Memphis', 'Tennessee'])]), 'every word typed must match');
ok(!P.neighborhoodOf('Collierville', [F('Collierville', 'town', ['Shelby', 'Tennessee'])]) && !P.neighborhoodOf('Hollywood', [F('Hollywood', 'city', ['Broward', 'Florida'])]), 'a town of its own is searched by name');
ok(!P.neighborhoodOf('Hollywood, FL', [F('Hollywood', 'suburb', ['Los Angeles', 'California'])]) && !P.neighborhoodOf('Harlem', [F('Harlem', 'suburb', ['Manhattan', 'New York'], { relevance: 0.6 })]) && !P.neighborhoodOf('x', null), 'not in another state, not a near miss, not a failure');
const C = [['10028', 0.14], ['10075', 0.18], ['10021', 0.47], ['10128', 0.49], ['10162', 0.5], ['10065', 0.87], ['10044', 0.91], ['10029', 1.4]].map(([zip, mi]) => ({ zip, lat: 40 + mi / 69.05, lng: -73 }));
ok(P.closeZips([40, -73], '10028', C).join() === '10028,10075,10021,10128,10162,10065', 'the ZIP that holds the point and five close neighbors', P.closeZips([40, -73], '10028', C));
ok(P.closeZips([40, -73], '38104', [['38104', 0.4], ['38112', 1.8], ['38105', 2.3], ['38114', 2.4], ['38103', 2.9], ['38016', 9]].map(([zip, mi]) => ({ zip, lat: 40 + mi / 69.05, lng: -73 }))).join() === '38104,38112,38105,38114', 'where ZIPs are bigger, the nearest three');
r = await P.find('Upper East Side', { counties: COUNTIES, geocode: async () => [ues], zipAt: async () => '10028', get: async () => C.map(c => ({ ...c, lat: c.lat + 0.775, lng: -73.955 })) });
const lost = await P.find('Upper East Side', { counties: COUNTIES, geocode: async () => [ues], zipAt: async () => '10028', get: async () => null });
ok(lost.failed === true && !lost.zips, 'neighbors that did not load are a failure, not one ZIP', lost);
ok(r.near && r.zips[0] === '10028' && r.zips.length === 6, 'end to end', r);
ok(await P.find('Collierville, TN', { counties: COUNTIES, geocode: async () => null }) === null, 'with no map service the city field is searched');

// ---- counts by ZIP -----------------------------------------------------------------------------
const rows = []; for (let i = 0; i < 2500; i++) rows.push({ zip: i < 1500 ? '10001' : '10002', taxonomy_code: 'T' + i, src: i % 2 ? 'c' : 'i', n: 2, lat: 40.7, lng: -74, built_at: '2026-12-24' });
const paged = drop => async path => { const at = +/offset=(\d+)/.exec(path)[1]; return at === drop ? null : { rows: rows.slice(at, at + 1000), total: at ? null : 2500 }; };
let c = await LC.load(['zip=in.(10001,10002)'], paged(-1));
ok(c.n === 5000 && c.zips['10001'].n === 3000 && LC.of(c.zips['10001'], new Set(['T1', 'T3', 'T2']), 'c') === 4, 'every page is read and added up', c && c.n);
ok(await LC.load(['zip=in.(10001,10002)'], paged(2000)) === null, 'one page that fails twice is no answer, never a smaller count');
c = LC.model([['38001', 35.1, -90], ['38002', 35.2, -90.1], ['38003', 35.15, -90], ['38004', 45, -120]].map(([zip, lat, lng]) => ({ zip, taxonomy_code: 'A', src: 'i', n: 3, lat, lng })));
ok(c.zips['38001'].at && c.zips['38004'].at === null && c.zips['38004'].n === 3, 'a ZIP plotted far from its neighbors is counted and not drawn');
const N = { zips: { a: { n: 0, c: {}, i: { X: 300 } }, b: { n: 0, c: {}, i: { X: 400 } }, c: { n: 0, c: {}, i: { X: 5000 } }, d: { n: 0, c: {}, i: { X: 400 } } } };
let q = LC.parts(N, ['a', 'b', 'c', 'd'], null, 'i');
ok(q.map(x => x.zips.join('') + x.pages).join() === 'ab1,c6,d1', 'each request is a piece that fits one answer; a full ZIP is paged on its own', q);
ok(LC.parts(N, ['a'], new Set(['Z']), 'i').length === 1, 'a ZIP with none on Thursday is still asked, for one added since');
ok(LC.rangeFilters([['37000', '37300']]).length === 3, 'a state is asked for by the first three digits');

c = LC.fill({ zips: { a: { n: 3 } } }, ['a', 'b']);
ok(c.zips.a.n === 3 && c.zips.b.at === null && LC.parts(c, ['b'], null, 'c')[0].zips[0] === 'b', 'a ZIP the table has no row for stays in the area and is asked for');

// ---- the dashboard -----------------------------------------------------------------------------
ok(/if \(!rows\.failed\.length\) \{ big\.codes = codes/.test(big) && /if \(rows\.failed\.length\) \{ big\.failedAt = Date\.now\(\); bigFailed\(\); renderMap\(\); return; \}/.test(big), 'listings that did not all load are never shown as the whole');
ok(/if \(!counts\) return false;/.test(big) && (big.match(/run !== searchRun|run === searchRun/g) || []).length >= 6, 'an earlier, slower search cannot replace a later one');
ok(!/innerHTML/.test(big), 'nothing is written as HTML');
const sh = big.slice(big.indexOf('        function zipsToShow()'), big.indexOf("        map.on('zoomend'"));
const show = (n, zoom) => { const z = {}; n.forEach((k, i) => { z['z' + i] = { n: k, at: [i, 0] }; }); return new Function('bigArea', 'map', 'VIEW_HOLD', 'VIEW_FEW', 'AREA_HOLD', sh + '; return zipsToShow();')({ zips: Object.keys(z), counts: { zips: z } }, { getBounds: () => ({ contains: () => true }), getCenter: () => [0, 0], distance: (a, b) => b[0], getZoom: () => zoom }, 12000, 3, 25000).join(); };
ok(show([5000, 6000], 11) === 'z0,z1' && show([5000, 6000, 9000, 9000], 12) === '' && show([5000, 6000, 9000, 9000], 15) === 'z0,z1' && show([21000, 9000, 1, 1], 15) === 'z0', 'zoomed in to a few ZIPs they load whole, the nearest first', [show([5000, 6000], 11), show([5000, 6000, 9000, 9000], 15)]);
const html = read('index.html'), at = f => html.indexOf('assets/' + f + '"');
ok(at('zip-state.js') < at('places.js') && at('big-cities.js') < at('places.js') && at('map-fit.js') < at('listing-counts.js') && at('dashboard-zips.js') < at('dashboard-bigarea.js'), 'the page loads them in order');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
