// Two-tier catchment dry run and the primary-care back-test (2026-12-17, the
// user's go-ahead after an evidence brief on observed travel). Called by
// scripts/access-dry-run.mjs in tiers mode, after the drive and walking
// matrices are built. Read only: it writes one report under
// supabase/reference/access-tiers/ and never the committed state reports
// (supabase/reference/access-e2sfca/*-dry-run.md), which the CMS comment's
// figure sheet hashes.
//
// Part A: per scored specialty, today's single cut-off against an urban and a
//   rural cut-off (TIER_MINUTES in scripts/lib/e2sfca.mjs), both computed on
//   the same widened region with the same car and walking groups, so any
//   difference is the cut-off alone.
// Part B: county preventable hospital stays (County Health Rankings) judge
//   primary care only, the one specialty that outcome measures. A grid of
//   single and two-tier cut-offs is compared on raw and partial Spearman
//   (controls: county adults, income, share 65+, drive minutes to the nearest
//   hospital), and the choice is made on one half of the counties and
//   checked on the other.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { e2sfcaVar, accessFactor, catchmentFor, tierFor, liveEdges, ADOPTED_TIERS, TIER_MINUTES, SERVICE_AREA, RURAL_DESIGNATIONS, spearman, milesBetween } from './lib/e2sfca.mjs';
import { ciSpearman, pSpearman, partialSpearman, half } from './lib/stats.mjs';
const require = createRequire(import.meta.url);
const TaxonomyMap = require('../v2/assets/taxonomy-map.js');
const { SCORED } = require('../v2/assets/specialties.js');

const qcsv = p => readFileSync(p, 'utf8').trim().split('\n').slice(1).map(l => { const o = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { o.push(cur); cur = ''; } else cur += ch; } o.push(cur); return o; });
const normCounty = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\(formerly[^)]*\)/i, '').toLowerCase().replace(/\b(county|parish|borough|census area|municipality|city and borough)\b/g, '').replace(/^st\.? /, 'saint ').replace(/[^a-z]/g, '');
const PRIMARY = 'Primary care / family doctor';

// County type per ZIP from CMS's own file: the ZIP's main county (HUD, most
// homes) matched by state and name, as the travel-burden check does.
export function designations(tdPath, zipfips, aliasPath) {
  const des = new Map();
  for (const [, st, county, d] of qcsv(tdPath)) { const k = `${st}|${normCounty(county)}`; if (!des.has(k)) des.set(k, d); }
  const alias = new Map();
  if (aliasPath) for (const [st, county, hsd] of qcsv(aliasPath)) alias.set(`${st}|${normCounty(county)}`, hsd);
  const out = new Map();
  for (const [zip, z] of zipfips) {
    const name = alias.get(`${z.state}|${normCounty(z.county)}`) || z.county;
    const d = des.get(`${z.state}|${normCounty(name)}`);
    if (d) out.set(zip, d);
  }
  return out;
}

export function runTiers(ctx) {
  const { zips, focus, idx, T, W, noCar, byCode, bench, unreliable, arg, label, bbox } = ctx;
  const N = zips.length;
  const zipfips = new Map(qcsv(arg('zipfips')).map(([zip, fips, county, state]) => [zip, { fips, county, state }]));
  const des = designations(arg('td'), zipfips, arg('aliases'));
  const rural = new Uint8Array(N), known = new Uint8Array(N);
  zips.forEach((z, i) => { const d = des.get(z.zip); if (d) { known[i] = 1; rural[i] = RURAL_DESIGNATIONS.has(d) ? 1 : 0; } });
  const adults = Float64Array.from(zips, z => z.adults || 0);
  const noShare = Float64Array.from(zips, z => noCar.get(z.zip) ?? 0);
  const carShare = Float64Array.from(noShare, s => 1 - s);
  const modes = W ? [{ T, share: carShare }, { T: W, share: noShare }] : [{ T, share: Float64Array.from(zips, () => 1) }];
  const fIdx = focus.map(z => idx.get(z.zip));
  const unknownDes = fIdx.filter(i => !known[i]).length;
  // A ZIP whose county type is unknown keeps the urban (shorter) edge: the
  // change is never larger than the evidence supports.
  const edges = (u, r) => Float64Array.from(zips, (_, i) => (known[i] && rural[i] ? r : u));
  const supplyFor = lab => {
    const s = new Float64Array(N);
    for (const c of TaxonomyMap.codesFor(lab)) for (const [z, n] of byCode.get(c) || []) { const i = idx.get(z); if (i != null) s[i] += n; }
    return s;
  };
  // Region-edge check: a focus ZIP whose catchment reaches a ZIP within 15
  // miles of the box edge may be cut short by the region (supply beyond it
  // is missing).
  const [minlon, minlat, maxlon, maxlat] = bbox;
  const nearEdge = zips.map((z, i) => i).filter(i => {
    const z = zips[i], d = Math.min(
      milesBetween(z, { lat: z.lat, lon: minlon }), milesBetween(z, { lat: z.lat, lon: maxlon }),
      milesBetween(z, { lat: minlat, lon: z.lon }), milesBetween(z, { lat: maxlat, lon: z.lon }));
    return d <= 15;
  });
  const edgeMin = Float64Array.from(zips, (_, i) => { let m = Infinity; for (const j of nearEdge) { const t = T[i * N + j]; if (t >= 0 && t < m) m = t; } return m; });

  // ---- Part A
  const A = [];
  for (const [lab] of SCORED) {
    const supply = supplyFor(lab), rate = bench.get(lab) || null;
    const d0 = catchmentFor(lab), [u, r, basis] = tierFor(lab);
    const before = e2sfcaVar(N, adults, supply, edges(d0, d0), modes);
    const after = basis === 'service_area' ? before : e2sfcaVar(N, adults, supply, edges(u, r), modes);
    const fa = (v) => accessFactor(v === v ? v * 1000 : null, rate);
    const pairs = [], urbanD = [], ruralD = []; let moved = 0, truncated = 0, better = 0, worse = 0;
    for (const i of fIdx) {
      if (unreliable.has(zips[i].zip)) continue;
      const a = fa(before[i]), b = fa(after[i]);
      if (a == null || b == null) continue;
      pairs.push([a, b]);
      if (Math.abs(b - a) >= 15) moved++;
      if (b < a) better++; else if (b > a) worse++;
      (known[i] && rural[i] ? ruralD : urbanD).push(b - a);
      const edge = known[i] && rural[i] ? r : u;
      if (edgeMin[i] <= edge) truncated++;
    }
    const mean = v => (v.length ? v.reduce((x, y) => x + y, 0) / v.length : null);
    A.push({ lab, d0, u, r, basis, rate, n: pairs.length, rho: spearman(pairs.map(p => p[0]), pairs.map(p => p[1])), moved, better, worse,
      urbanMean: mean(urbanD), ruralMean: mean(ruralD), urbanN: urbanD.length, ruralN: ruralD.length, truncated });
  }

  // ---- Part B: primary care against county preventable stays
  const stays = new Map(qcsv(arg('stays')).map(([fips, rate]) => [fips, +rate]).filter(([, v]) => Number.isFinite(v)));
  const ctl = new Map();
  for (const [zip, inc, am, af] of qcsv(arg('acsctl'))) {
    let s65 = null;
    try { const a = JSON.parse(am || 'null'), b = JSON.parse(af || 'null'); if (Array.isArray(a) && Array.isArray(b)) {
      const t = [...a, ...b].reduce((x, y) => x + (Number(y) || 0), 0), o = [...a.slice(13), ...b.slice(13)].reduce((x, y) => x + (Number(y) || 0), 0); s65 = t > 0 ? o / t : null; } } catch { s65 = null; }
    ctl.set(zip, { inc: inc === '' ? null : +inc, s65 });
  }
  const hospIdx = [...new Set(qcsv(arg('hospitals')).map(([z]) => z))].map(z => idx.get(z)).filter(i => i != null);
  const hospMin = Float64Array.from(zips, (_, i) => { let m = Infinity; for (const j of hospIdx) { const t = T[i * N + j]; if (t >= 0 && t < m) m = t; } return m; });
  const stateFips = (focus.map(z => zipfips.get(z.zip)).find(Boolean) || {}).fips?.slice(0, 2);
  const psupply = supplyFor(PRIMARY), prate = bench.get(PRIMARY) || null;
  const GRID = [[20, 20], [30, 30], [45, 45], [60, 60], [90, 90], [20, 45], [30, 45], [30, 60], [30, 90], [45, 90]];
  const county = (vals) => {
    const by = new Map();
    for (const i of fIdx) {
      const z = zips[i], f = zipfips.get(z.zip); if (!f || f.fips.slice(0, 2) !== stateFips || !(z.adults > 0)) continue;
      const v = vals[i]; if (!(v === v)) continue;
      const c = by.get(f.fips) || { fips: f.fips, acc: 0, ad: 0, inc: 0, iw: 0, s65: 0, ow: 0, hm: 0, hw: 0 };
      c.acc += v * 1000 * z.adults; c.ad += z.adults;
      const k = ctl.get(z.zip);
      if (k && k.inc != null) { c.inc += k.inc * z.adults; c.iw += z.adults; }
      if (k && k.s65 != null) { c.s65 += k.s65 * z.adults; c.ow += z.adults; }
      if (Number.isFinite(hospMin[i])) { c.hm += hospMin[i] * z.adults; c.hw += z.adults; }
      by.set(f.fips, c);
    }
    return [...by.values()].filter(c => stays.has(c.fips) && c.iw && c.ow && c.hw)
      .map(c => ({ fips: c.fips, acc: c.acc / c.ad, y: stays.get(c.fips), lad: Math.log(c.ad), inc: c.inc / c.iw, s65: c.s65 / c.ow, hm: c.hm / c.hw }));
  };
  const stat = cs => {
    if (cs.length < 30) return { n: cs.length, rho: null, prho: null };
    const rho = spearman(cs.map(c => c.acc), cs.map(c => c.y));
    const ctrl = [cs.map(c => c.lad), cs.map(c => c.inc), cs.map(c => c.s65), cs.map(c => c.hm)];
    return { n: cs.length, rho, ci: ciSpearman(rho, cs.length), p: pSpearman(rho, cs.length), prho: partialSpearman(cs.map(c => c.acc), cs.map(c => c.y), ctrl) };
  };
  const B = GRID.map(([u, r]) => {
    const cs = county(e2sfcaVar(N, adults, psupply, edges(u, r), modes));
    const hA = cs.filter(c => half(c.fips) === 'A'), hB = cs.filter(c => half(c.fips) === 'B');
    const sA = hA.length >= 3 ? spearman(hA.map(c => c.acc), hA.map(c => c.y)) : null;
    const sB = hB.length >= 3 ? spearman(hB.map(c => c.acc), hB.map(c => c.y)) : null;
    return { u, r, all: stat(cs), sA, sB, nA: hA.length, nB: hB.length };
  });
  // More access should mean fewer preventable stays: the best cut-off has the
  // most negative rho. Chosen on half A, read on half B.
  const valid = B.filter(b => b.sA != null);
  const pick = valid.length ? valid.reduce((x, y) => (y.sA < x.sA ? y : x)) : null;
  const cur = B.find(b => b.u === 30 && b.r === 30), prop = B.find(b => b.u === 30 && b.r === 60);

  // ---- report
  const r2 = v => (v == null || !Number.isFinite(v) ? 'n/a' : v.toFixed(2));
  const r1 = v => (v == null || !Number.isFinite(v) ? 'n/a' : (v > 0 ? '+' : '') + v.toFixed(1));
  const edgeName = (u, r) => (u === r ? `${u} (one cut-off)` : `${u} urban / ${r} rural`);
  const focusRural = fIdx.filter(i => known[i] && rural[i]).length;
  const lines = [
    `# Two-tier catchments and the primary-care back-test: ${label}`, '',
    `Run ${new Date().toISOString().slice(0, 10)} by scripts/access-tiers.mjs (tiers mode of access-dry-run.yml). Dry run: nothing in the database or on the site changed, and the committed state reports in supabase/reference/access-e2sfca/ were not touched.`, '',
    'Why: an evidence brief (2026-12-17) found that rural Medicare patients travel 1.5 to 2.5 times as far as urban ones at the median, and further in the tail, so one cut-off for everyone understates rural reach. This run measures what an urban and a rural cut-off would change, and tests primary care, the only specialty county preventable stays speak to, against a grid of cut-offs.', '',
    '## Region and method', '',
    `- ZIPs in the region: ${N.toLocaleString()} (box ${bbox.join(', ')}, wider than the live run's ~60-mile strip so the longer rural catchments are not cut off at the edge); in ${label}: ${focus.length.toLocaleString()}`,
    `- County type: CMS's 2026 network adequacy file, by each ZIP's main county (HUD, most homes). Rural = Micro, Rural or CEAC. ${label} ZIPs rural: ${focusRural} of ${focus.length}; county type unknown (kept on the urban cut-off): ${unknownDes}`,
    '- Both measures use the same car and walking groups (multi-mode E2SFCA, Gaussian decay) on the same region, so a difference is the cut-off alone. "Before" is today\'s single cut-off computed on this wider region, so it can differ slightly from the stored figure.',
    `- Rank agreement leaves out ZIPs with implausible routing (${unreliable.size}).`, '',
    '## A. What two cut-offs change, by specialty', '',
    'Access factor: 100 = no supply, 50 = the national rate, 0 = twice it or more. A negative change is better access. "Cut short" counts ZIPs whose catchment reaches within 15 miles of the region edge, where supply beyond the box is missing.', '',
    '| Specialty | Today (min) | Proposed urban / rural (min) | Basis | Rank agreement | ZIPs moved 15+ | Better / worse | Mean change, urban ZIPs | Mean change, rural ZIPs | Cut short by the region |',
    '|---|---|---|---|---|---|---|---|---|---|',
    ...A.map(a => `| ${a.lab} | ${a.d0} | ${a.basis === 'service_area' ? 'unchanged (service area method pending)' : `${a.u} / ${a.r}`} | ${a.basis === 'evidence' ? 'observed travel' : a.basis === 'service_area' ? 'clinician travels to patient' : 'assumption'} | ${r2(a.rho)} | ${a.moved} of ${a.n} | ${a.better} / ${a.worse} | ${r1(a.urbanMean)} (${a.urbanN}) | ${r1(a.ruralMean)} (${a.ruralN}) | ${a.truncated} |`),
    '',
    '"Observed travel" rows rest on claims-based travel studies (primary care, mental health, cardiology and orthopedics by diagnosis proxy, neurology, rheumatology, oncology); every other pair is a stated assumption, kept in step with CMS\'s Medicare Advantage limits for the same specialty. Home health and hospice are not rescored: the clinician travels to the patient, so a catchment around the office is the wrong measure, and a service-area method needs CMS\'s agency ZIP data first.', '',
    '## B. Primary care against county preventable hospital stays', '',
    `Unit: ${label} counties (adult-weighted mean of their ZIPs' primary care access, per 1,000 adults) against County Health Rankings' preventable hospital stays per 100,000 Medicare enrollees. More access should mean fewer stays, so a **negative** rho is the expected direction. Partial rho controls (on ranks) for county adults (log), adult-weighted median household income, share aged 65+ and drive minutes to the nearest Medicare hospital. Counties are split in two by a hash of the FIPS code: the cut-off is chosen on half A and read on half B.`, '',
    '| Cut-off (min) | Counties | Rho | 95% CI | p | Partial rho | Half A rho (n) | Half B rho (n) |', '|---|---|---|---|---|---|---|---|',
    ...B.map(b => `| ${edgeName(b.u, b.r)}${b === cur ? ' (today)' : ''}${b === prop ? ' (proposed)' : ''} | ${b.all.n} | ${r2(b.all.rho)} | ${b.all.ci ? r2(b.all.ci[0]) + ' to ' + r2(b.all.ci[1]) : 'n/a'} | ${b.all.p == null ? 'n/a' : b.all.p.toFixed(3)} | ${r2(b.all.prho)} | ${r2(b.sA)} (${b.nA}) | ${r2(b.sB)} (${b.nB}) |`),
    '',
    pick ? `Chosen on half A: **${edgeName(pick.u, pick.r)}** (half A rho ${r2(pick.sA)}); on the held-out half B it reads ${r2(pick.sB)}. Today's single 30 minutes reads ${r2(cur && cur.sB)} on half B, the proposed 30 / 60 reads ${r2(prop && prop.sB)}.` : 'Too few counties to choose on half A.', '',
    `With about ${B[0].all.n} counties, a difference in rho under about 0.2 is within noise; read the table for direction, not ranking.`, '',
    '## Reading this', '',
    '- Part A shows how far the scores would move; Part B shows whether the change tracks a hospital outcome better. Only primary care can be judged that way here.',
    '- Every other specialty would show "not outcome-tested" rather than a weight set from a primary-care outcome.',
    '- Nothing here changes the live score. Adopting the cut-offs is a separate decision, made after this table is reviewed.', ''
  ];
  writeFileSync(arg('tiers-report'), lines.join('\n'));
  console.log('tiers report written: ' + arg('tiers-report'));
  return { A, B, pick };
}

// ---- tiered_apply (2026-12-21, the user's go-ahead): the rows the live
// access table gets, ADOPTED_TIERS with an urban and a rural cut-off, every
// other specialty with today's single one, on the same car and walking groups.
// catchment_minutes is each ZIP's own edge. Like apply, every focus ZIP is
// stored: one with no road link to any supply is scored on its own listings
// over its own adults. Writes the load CSV and a report under access-tiers/,
// never the committed access-e2sfca/ reports.
export function tieredLoad(ctx) {
  const { zips, focus, idx, T, W, noCar, byCode, bench, arg, label } = ctx;
  const N = zips.length;
  const zipfips = new Map(qcsv(arg('zipfips')).map(([zip, fips, county, state]) => [zip, { fips, county, state }]));
  const des = designations(arg('td'), zipfips, arg('aliases'));
  const rural = new Uint8Array(N), known = new Uint8Array(N);
  zips.forEach((z, i) => { const d = des.get(z.zip); if (d) { known[i] = 1; rural[i] = RURAL_DESIGNATIONS.has(d) ? 1 : 0; } });
  const adults = Float64Array.from(zips, z => z.adults || 0);
  const noShare = Float64Array.from(zips, z => noCar.get(z.zip) ?? 0);
  const modes = W ? [{ T, share: Float64Array.from(noShare, s => 1 - s) }, { T: W, share: noShare }] : [{ T, share: Float64Array.from(zips, () => 1) }];
  const fIdx = focus.map(z => idx.get(z.zip));
  const isRural = i => known[i] === 1 && rural[i] === 1;
  const load = [], summary = [];
  for (const [lab] of SCORED) {
    const s = new Float64Array(N);
    for (const c of TaxonomyMap.codesFor(lab)) for (const [z, n] of byCode.get(c) || []) { const i = idx.get(z); if (i != null) s[i] += n; }
    const [u, r] = liveEdges(lab), d0 = catchmentFor(lab), rate = bench.get(lab) || null;
    const edge = Float64Array.from(zips, (_, i) => (isRural(i) ? r : u));
    const after = e2sfcaVar(N, adults, s, edge, modes);
    const before = ADOPTED_TIERS.has(lab) ? e2sfcaVar(N, adults, s, Float64Array.from(zips, () => d0), modes) : after;
    const dU = [], dR = []; let stored = 0;
    for (const i of fIdx) {
      const a = after[i] === after[i] ? after[i] : (adults[i] > 0 ? s[i] / adults[i] : null);
      if (a == null) continue;
      load.push([zips[i].zip, '"' + lab.replace(/"/g, '""') + '"', (a * 1000).toFixed(4), edge[i]].join(','));
      stored++;
      const fa = accessFactor(after[i] === after[i] ? after[i] * 1000 : null, rate), fb = accessFactor(before[i] === before[i] ? before[i] * 1000 : null, rate);
      if (fa != null && fb != null) (isRural(i) ? dR : dU).push(fa - fb);
    }
    const mean = v => (v.length ? v.reduce((x, y) => x + y, 0) / v.length : null);
    summary.push({ lab, u, r, d0, tiered: ADOPTED_TIERS.has(lab), stored, urban: mean(dU), ruralM: mean(dR), nU: dU.length, nR: dR.length });
  }
  writeFileSync(arg('tiered-load'), 'zip,specialty,per_1k,catchment_minutes\n' + load.join('\n') + '\n');
  const ruralFocus = fIdx.filter(isRural).length, unknown = fIdx.filter(i => !known[i]).length;
  const f1 = v => (v == null ? 'n/a' : (v > 0 ? '+' : '') + v.toFixed(1));
  const lines = [`# Urban and rural cut-offs applied: ${label}`, '',
    `Run ${new Date().toISOString().slice(0, 10)} by scripts/access-tiers.mjs (tiered_apply mode of access-dry-run.yml). The committed state reports in supabase/reference/access-e2sfca/ were not touched.`, '',
    '## Region', '',
    `- ZIPs in the region: ${N.toLocaleString()}; in ${label}: ${focus.length.toLocaleString()}, of them rural (main county Micro, Rural or CEAC in CMS's 2026 network adequacy file): ${ruralFocus.toLocaleString()}; county type unknown (kept on the urban cut-off): ${unknown}`,
    `- Rows prepared for access_e2sfca (ZIP x specialty): ${load.length.toLocaleString()}`, '',
    '## Cut-offs stored', '',
    'Access factor change against today\'s single cut-off on the same region (negative = better access). Only the six travel-backed specialties change.', '',
    '| Specialty | Cut-off (min) | Basis | ZIPs stored | Mean change, urban ZIPs | Mean change, rural ZIPs |', '|---|---|---|---|---|---|',
    ...summary.map(x => `| ${x.lab} | ${x.tiered ? x.u + ' urban / ' + x.r + ' rural' : x.d0} | ${x.tiered ? 'observed travel, not outcome-tested' : 'single cut-off (unchanged)'} | ${x.stored} | ${x.tiered ? f1(x.urban) + ' (' + x.nU + ')' : '0'} | ${x.tiered ? f1(x.ruralM) + ' (' + x.nR + ')' : '0'} |`)];
  writeFileSync(arg('tiered-report'), lines.join('\n') + '\n');
  return { rows: load.length };
}
