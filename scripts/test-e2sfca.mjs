// node scripts/test-e2sfca.mjs: the E2SFCA access measure (scripts/lib/e2sfca.mjs).
import { gaussian, e2sfca, e2sfcaMulti, e2sfcaVar, tierFor, TIER_MINUTES, SERVICE_AREA, crudeRatio, accessFactor, catchmentFor, spearman } from './lib/e2sfca.mjs';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
let pass = 0, fail = 0;
const check = (l, c, d) => { if (c) { pass++; console.log('  PASS  ' + l); } else { fail++; console.log('  FAIL  ' + l + (d ? '\n        ' + d : '')); } };
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

check('weight is 1 at zero distance', near(gaussian(0, 30), 1));
check('weight is 0 at and past the catchment edge', gaussian(30, 30) < 1e-12 && gaussian(31, 30) === 0);
check('weight falls smoothly with distance', gaussian(10, 30) > gaussian(20, 30) && gaussian(20, 30) > 0);
check('unknown distance weighs nothing', gaussian(null, 30) === 0 && gaussian(NaN, 30) === 0);

// One isolated ZIP: access is supply over its own adults.
{
  const z = [{ zip: 'A', adults: 1000 }];
  const a = e2sfca(z, new Map([['A', 5]]), () => 0, 30);
  check('an isolated ZIP gets supply / adults', near(a.get('A'), 5 / 1000));
}
// Two ZIPs 10 minutes apart sharing one ZIP's clinicians.
{
  const z = [{ zip: 'A', adults: 1000 }, { zip: 'B', adults: 1000 }];
  const t = (x, y) => (x === y ? 0 : 10);
  const a = e2sfca(z, new Map([['A', 10]]), t, 30);
  check('the ZIP with the clinicians has better access than its neighbour', a.get('A') > a.get('B') && a.get('B') > 0);
  // Supply is conserved: sum of A_i * P_i equals total supply (a known E2SFCA property).
  const total = a.get('A') * 1000 + a.get('B') * 1000;
  check('E2SFCA conserves total supply across the population', near(total, 10, 1e-6), String(total));
  const far = e2sfca(z, new Map([['A', 10]]), (x, y) => (x === y ? 0 : 45), 30);
  check('a neighbour past the catchment gets nothing', far.get('B') === 0 && near(far.get('A'), 10 / 1000));
}
// Unroutable ZIP: unknown, never zero.
{
  const z = [{ zip: 'A', adults: 1000 }, { zip: 'I', adults: 500 }];
  const t = (x, y) => (x === y ? 0 : null);
  const a = e2sfca(z, new Map([['A', 3]]), (x, y) => (x === 'I' ? null : t(x, y)), 30);
  check('a ZIP with no road link to any supply is unknown (null), not zero', a.get('I') === null);
}
// Crude ratio: the 10-mile rule.
{
  const z = Array.from({ length: 12 }, (_, i) => ({ zip: 'Z' + i, adults: 100 }));
  const miles = (a, b) => Math.abs(+a.slice(1) - +b.slice(1)) * 3;   // 3 miles apart in a line
  const c = crudeRatio(z, new Map([['Z0', 12]]), miles);
  // Only 4 ZIPs within 10 miles, so it takes the nearest out to 25 miles: 9 here (0 to 24 miles).
  check('crude ratio widens to the nearest ZIPs within 25 miles when 10 miles holds too few', near(c.get('Z0'), 12 / 900), String(c.get('Z0')));
}
check('access factor: none is 100, national rate is 50, double is 0', accessFactor(0, 1) === 100 && accessFactor(1, 1) === 50 && accessFactor(2, 1) === 0);
check('access factor: unknown stays unknown', accessFactor(null, 1) === null && accessFactor(1, null) === null);
check('primary care has a 30-minute catchment, oncology 90, others 60', catchmentFor('Primary care / family doctor') === 30 && catchmentFor('Cancer care / oncology') === 90 && catchmentFor('Urology') === 60);
check('spearman: identical order is 1, reversed is -1', near(spearman([1, 2, 3, 4], [10, 20, 30, 40]), 1) && near(spearman([1, 2, 3, 4], [4, 3, 2, 1]), -1));

{
  // Multi-mode (Mao & Nekorchuk 2013): car and no-car groups.
  const z = [{ zip: 'A', adults: 1000 }, { zip: 'B', adults: 1000 }];
  const car = (x, y) => (x === y ? 2 : 10), walkFar = (x, y) => (x === y ? 5 : null);
  const sup = new Map([['A', 4]]);
  const one = e2sfca(z, sup, car, 30);
  const allCar = e2sfcaMulti(z, sup, [{ minutes: car, share: () => 1 }, { minutes: walkFar, share: () => 0 }], 30);
  check('multi-mode with everyone in a car equals plain E2SFCA', near(allCar.get('A').total, one.get('A')) && near(allCar.get('B').total, one.get('B')));
  const split = e2sfcaMulti(z, sup, [{ minutes: car, share: zp => (zp === 'B' ? 0.6 : 1) }, { minutes: walkFar, share: zp => (zp === 'B' ? 0.4 : 0) }], 30);
  check('people without a car in a ZIP with no supply they can walk to lower its access', split.get('B').total < one.get('B') && !split.get('B').byMode[1]);
  const sumSupply = ['A', 'B'].reduce((t, k) => t + z.find(q => q.zip === k).adults * split.get(k).total, 0);
  check('supply is still shared out in full across both groups', near(sumSupply, 4, 1e-6), String(sumSupply));
  const slow = e2sfcaMulti(z, sup, [{ minutes: car, share: () => 0.5 }, { minutes: (x, y) => car(x, y) * 2.5, share: () => 0.5 }], 30);
  check('a slower no-car mode gives less access than everyone driving', slow.get('B').total < one.get('B'));
}

// ---- two cut-offs (2026-12-17)
{
  // A 12-ZIP line, 8 minutes apart, uneven adults and supply, half the people without a car.
  const n = 12, z = Array.from({ length: n }, (_, i) => ({ zip: 'Z' + i, adults: 500 + 97 * i }));
  const sup = new Map([['Z0', 3], ['Z5', 1], ['Z9', 4]]);
  const car = (a, b) => (a === b ? 3 : 8 * Math.abs(+a.slice(1) - +b.slice(1)));
  const walk = (a, b) => car(a, b) * 4;
  const share = zz => (+zz.slice(1) % 3) / 4;
  const ref = e2sfcaMulti(z, sup, [{ minutes: car, share: zz => 1 - share(zz) }, { minutes: walk, share }], 30);
  const T = new Float32Array(n * n), W = new Float32Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { T[i * n + j] = car('Z' + i, 'Z' + j); W[i * n + j] = walk('Z' + i, 'Z' + j); }
  const ad = Float64Array.from(z, x => x.adults), sp = Float64Array.from(z, x => sup.get(x.zip) || 0);
  const ns = Float64Array.from(z, x => share(x.zip)), cs = Float64Array.from(ns, s => 1 - s);
  const fast = e2sfcaVar(n, ad, sp, new Float64Array(n).fill(30), [{ T, share: cs }, { T: W, share: ns }]);
  check('one cut-off everywhere: the fast version matches multi-mode E2SFCA exactly', z.every((x, i) => Math.abs(fast[i] - ref.get(x.zip).total) < 1e-12));
  // Rural ZIPs (Z6..Z11) on a 60-minute edge reach supply the 30-minute edge misses.
  const tier = e2sfcaVar(n, ad, sp, Float64Array.from(z, (_, i) => (i >= 6 ? 60 : 30)), [{ T, share: cs }, { T: W, share: ns }]);
  check('a longer rural edge reaches supply the short one misses', tier[7] > fast[7]);
  let totalS = 0, totalA = 0;
  for (let i = 0; i < n; i++) totalA += tier[i] * ad[i];
  for (const v of sp) totalS += v;
  check('supply is still shared out in full with two edges', Math.abs(totalA - totalS) < 1e-9);
  const iso = e2sfcaVar(2, Float64Array.of(10, 10), Float64Array.of(1, 0), Float64Array.of(30, 30), [{ T: Float32Array.of(3, NaN, NaN, 3), share: Float64Array.of(1, 1) }]);
  check('a ZIP with no road to any supply is unknown, never zero', Number.isNaN(iso[1]) && iso[0] > 0);
  check('every scored specialty has an urban and a rural edge, rural never shorter', Object.values(TIER_MINUTES).every(([u, r]) => r >= u && u >= 20));
  check('home health and hospice keep today\'s single cut-off', [...SERVICE_AREA].every(l => { const [u, r, b] = tierFor(l); return b === 'service_area' && u === r && u === catchmentFor(l); }));
  check('primary care moves to 30 urban / 60 rural, oncology to 90 / 180', tierFor('Primary care / family doctor').slice(0, 2).join() === '30,60' && tierFor('Cancer care / oncology').slice(0, 2).join() === '90,180');
}
// ---- the tiers report end to end on a small made-up region
{
  const { runTiers } = await import('./access-tiers.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'tiers-'));
  // 40 ZIPs across 40 counties of state 47, a 0.1-degree grid; odd counties Rural, even Metro.
  const zips = Array.from({ length: 40 }, (_, i) => ({ zip: String(37000 + i), lat: 35 + (i % 8) * 0.1, lon: -86 - Math.floor(i / 8) * 0.1, adults: 1000 + 50 * i }));
  const N = zips.length, idx = new Map(zips.map((z, i) => [z.zip, i]));
  const T = new Float32Array(N * N), W = new Float32Array(N * N);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const m = i === j ? 3 : 1.5 * Math.hypot((zips[i].lat - zips[j].lat) * 69, (zips[i].lon - zips[j].lon) * 57); T[i * N + j] = m; W[i * N + j] = m * 4; }
  // County names are words (normalising drops digits): Ab, Ac, ... per ZIP.
  const cname = i => 'Cty' + 'abcdefghij'[Math.floor(i / 10)] + 'abcdefghij'[i % 10];
  const f = (name, rows) => { const p = join(dir, name); writeFileSync(p, rows.join('\n') + '\n'); return p; };
  const files = {
    zipfips: f('zipfips.csv', ['zip,fips,county,state', ...zips.map((z, i) => `${z.zip},47${String(i + 1).padStart(3, '0')},${cname(i)},TN`)]),
    td: f('td.csv', ['ssacd,state,county,designation,code,specialty,max_minutes,max_miles', ...zips.map((z, i) => `0,TN,${cname(i)},${i % 2 ? 'Rural' : 'Metro'},S03,Primary Care,30,20`)]),
    stays: f('stays.csv', ['fips,rate', ...zips.map((z, i) => `47${String(i + 1).padStart(3, '0')},${2000 + 37 * ((i * 7) % 40)}`)]),
    acsctl: f('acsctl.csv', ['zip,median_hh_income,age_male,age_female', ...zips.map((z, i) => `${z.zip},${40000 + 900 * ((i * 13) % 40)},"[${Array(18).fill(10 + (i % 5)).join(',')}]","[${Array.from({ length: 18 }, (_, k) => (k >= 13 ? 5 + (i % 7) : 11)).join(',')}]"`)]),
    hospitals: f('hospitals.csv', ['zip', '37003', '37030']),
    'tiers-report': join(dir, 'out.md')
  };
  const pc = TaxonomyMapCodes('Primary care / family doctor');
  const byCode = new Map([[pc, new Map([['37000', 5], ['37017', 2], ['37033', 6]])]]);
  const bench = new Map([['Primary care / family doctor', 1.0]]);
  const arg = k => files[k];
  const res = runTiers({ zips, focus: zips, idx, T, W, noCar: new Map(zips.map((z, i) => [z.zip, (i % 4) / 10])), byCode, bench, unreliable: new Set(), arg, label: 'Testland', bbox: [-87, 34.5, -85.5, 36] });
  const md = readFileSync(files['tiers-report'], 'utf8');
  check('the tiers report writes both parts', /## A\. What two cut-offs change/.test(md) && /## B\. Primary care against county preventable/.test(md));
  check('the back-test grid covers today and the proposal', res.B.some(b => b.u === 30 && b.r === 30) && res.B.some(b => b.u === 30 && b.r === 60));
  check('40 counties are scored with controls', res.B[0].all.n === 40 && res.B[0].all.prho != null);
  check('only the tiers folder is named in the report, never the committed state reports', !/access-e2sfca\/[a-z-]+-dry-run\.md/.test(md));
  const pcRow = res.A.find(a => a.lab === 'Primary care / family doctor');
  check('primary care rows report rural and urban change separately', pcRow.ruralN === 20 && pcRow.urbanN === 20);

  // tiered_apply: the live rows, six specialties on two cut-offs, the rest on one.
  const { tieredLoad } = await import('./access-tiers.mjs');
  const { ADOPTED_TIERS, liveEdges } = await import('./lib/e2sfca.mjs');
  const dc = TaxonomyMapCodes('Dental');
  byCode.set(dc, new Map([['37005', 4], ['37020', 3]]));
  bench.set('Dental', 0.6);
  files['tiered-load'] = join(dir, 'load.csv'); files['tiered-report'] = join(dir, 'applied.md');
  tieredLoad({ zips, focus: zips, idx, T, W, noCar: new Map(zips.map((z, i) => [z.zip, (i % 4) / 10])), byCode, bench, arg, label: 'Testland' });
  const rowsL = readFileSync(files['tiered-load'], 'utf8').trim().split('\n').slice(1).map(l => { const m = l.match(/^(\d{5}),"(.*)",([\d.]+),(\d+)$/); return m && { zip: m[1], lab: m[2], per: +m[3], edge: +m[4] }; });
  check('every load row parses', rowsL.every(Boolean));
  const pcRows = rowsL.filter(r => r.lab === 'Primary care / family doctor');
  check('primary care stores 30 minutes in urban ZIPs and 60 in rural ones', pcRows.length === 40 && pcRows.every(r => r.edge === (+r.zip % 2 ? 60 : 30)));
  const dRows = rowsL.filter(r => r.lab === 'Dental');
  check('a specialty outside the six keeps its single cut-off everywhere', dRows.length === 40 && dRows.every(r => r.edge === catchmentFor('Dental')));
  const ns = Float64Array.from(zips, (z, i) => (i % 4) / 10), cs2 = Float64Array.from(ns, v => 1 - v);
  const dSup = new Float64Array(N); dSup[5] = 4; dSup[20] = 3;
  const dSingle = e2sfcaVar(N, Float64Array.from(zips, z => z.adults), dSup, new Float64Array(N).fill(catchmentFor('Dental')), [{ T, share: cs2 }, { T: W, share: ns }]);
  check('the single-cut-off rows equal today\'s method', dRows.every(r => Math.abs(r.per - dSingle[idx.get(r.zip)] * 1000) < 1e-3));
  const ap = readFileSync(files['tiered-report'], 'utf8');
  check('the applied report names the six and never the committed state reports', /observed travel, not outcome-tested/.test(ap) && !/access-e2sfca\/[a-z-]+-dry-run\.md/.test(ap));
  check('six adopted specialties, oncology not among them', ADOPTED_TIERS.size === 6 && !ADOPTED_TIERS.has('Cancer care / oncology') && [...ADOPTED_TIERS].every(l => TIER_MINUTES[l][2] === 'evidence'));
  const MM = createRequire(import.meta.url)('../v2/assets/market-model.js');
  check('the model\'s TRAVEL_TIERS mirror the adopted cut-offs', Object.keys(MM.TRAVEL_TIERS).length === 6 && [...ADOPTED_TIERS].every(l => JSON.stringify(MM.TRAVEL_TIERS[l]) === JSON.stringify(liveEdges(l))));
}
function TaxonomyMapCodes(label) { return createRequire(import.meta.url)('../v2/assets/taxonomy-map.js').codesFor(label)[0]; }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
