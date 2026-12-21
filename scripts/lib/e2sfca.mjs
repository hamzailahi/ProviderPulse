// Enhanced two-step floating catchment area (E2SFCA) access, the user's
// choice (2026-11-17) from the scarcity literature they supplied:
//   Luo, W. & Qi, Y. (2009). An enhanced two-step floating catchment area
//     (E2SFCA) method for measuring spatial accessibility to primary care
//     physicians. Health & Place 15(4), 1100-1107.
//   Dai, D. (2010). Black residential segregation, disparities in spatial
//     access to health care facilities, and late-stage breast cancer
//     diagnosis in metropolitan Detroit. Health & Place 16(5), 1038-1052
//     (the Gaussian weight used here).
//   Wang, F. (2012). Measurement, optimization, and impact of health care
//     accessibility: a methodological review. Annals of the AAG 102(5).
//
// Step 1, per supply location j: R_j = S_j / sum_k P_k G(d_kj)
// Step 2, per population location i: A_i = sum_j R_j G(d_ij)
// G(d) = (exp(-0.5 (d/d0)^2) - exp(-0.5)) / (1 - exp(-0.5)) for d <= d0, else 0
// (1 at d = 0, 0 at the catchment edge d0, a smooth decline between).
//
// Supply and demand are both placed at ZIP (ZCTA) centres: supply is the
// specialty's listings grouped by their ZIP, demand is the ZIP's adults.
// d is drive time in minutes. A_i is clinicians per adult; x1000 gives the
// same "per 1,000 adults" unit as the current model's crude ratio, so the
// same access mapping (100 - per1k / national * 50) applies.

// Catchment edge d0 in drive minutes, per scored specialty. Reviewable
// assumptions, not data: everyday and frequent care is sought close to home,
// specialist and rare care farther (Luo & Qi used 30 minutes for primary
// care; the literature's specialist and oncology catchments run 60 to 120).
export const DEFAULT_MINUTES = 60;
export const CATCHMENT_MINUTES = {
  'Primary care / family doctor': 30,
  'Pediatrics (children)': 30,
  'Dental': 30,
  'Pharmacy': 30,
  'Urgent care & emergency': 30,
  'Mental health & counseling': 30,
  'Chiropractic': 30,
  'Physical & occupational therapy': 30,
  'Eye care': 30,
  'Home health & in-home care': 30,
  'Behavior therapy (ABA)': 30,
  'Speech & language therapy': 30,
  'Care coordination & community health': 30,
  'Nutrition & dietitian': 30,
  'Acupuncture, massage & naturopathy': 30,
  'Kidney / nephrology': 60,          // dialysis is frequent, but nephrologists are few
  'Cancer care / oncology': 90,
  'Genetics & genetic counseling': 90,
  'Infectious disease': 90,
  'Plastic & reconstructive surgery': 90
};
export const catchmentFor = label => CATCHMENT_MINUTES[label] || DEFAULT_MINUTES;

export function gaussian(d, d0) {
  if (typeof d !== 'number' || !Number.isFinite(d) || d < 0 || !(d0 > 0) || d > d0) return 0;
  const e = Math.exp(-0.5);
  return (Math.exp(-0.5 * (d / d0) ** 2) - e) / (1 - e);
}

/**
 * zips: [{zip, adults}] (demand points, also the only supply points)
 * supply: Map zip -> count of the specialty's listings there
 * minutes(a, b): drive minutes from ZIP a to ZIP b, or null when unroutable
 *   (or unknown; never treated as near)
 * d0: catchment edge in minutes
 * Returns Map zip -> access (listings per adult; null when the ZIP has no
 * routable neighbours at all, which is unknown, not zero).
 */
export function e2sfca(zips, supply, minutes, d0) {
  const ratio = new Map();
  for (const j of zips) {
    const s = supply.get(j.zip) || 0;
    if (!s) continue;
    let demand = 0;
    for (const k of zips) {
      const t = minutes(k.zip, j.zip);
      if (t == null) continue;
      demand += (k.adults || 0) * gaussian(t, d0);
    }
    ratio.set(j.zip, demand > 0 ? s / demand : null);
  }
  const out = new Map();
  for (const i of zips) {
    let a = 0, reachable = false;
    for (const [jz, r] of ratio) {
      const t = minutes(i.zip, jz);
      if (t == null) continue;
      reachable = true;
      if (r != null) a += r * gaussian(t, d0);
    }
    // Reaching no supply ZIP at all (no road link to any) is unknown.
    out.set(i.zip, reachable || !ratio.size ? a : null);
  }
  return out;
}

/**
 * Multi-mode E2SFCA (2026-11-19, the user's choice): Mao, L. & Nekorchuk, D.
 * (2013). Measuring spatial accessibility to healthcare for populations with
 * multiple transportation modes. Health & Place 24, 120-127.
 * Each ZIP's adults are split into groups by travel mode (here: households
 * with a car, and without one); every group competes for the same supply in
 * step 1, each over its own travel times, and a ZIP's access is the
 * group-weighted sum of each group's step-2 access.
 *
 * modes: [{ minutes(a, b), share(zip) -> 0..1 }], shares summing to 1 per ZIP.
 * Returns Map zip -> { total, byMode: [..] } (null total when no mode reaches
 * any supply ZIP, which is unknown, not zero).
 */
export function e2sfcaMulti(zips, supply, modes, d0) {
  const ratio = new Map();
  for (const j of zips) {
    const s = supply.get(j.zip) || 0;
    if (!s) continue;
    let demand = 0;
    for (const k of zips) for (const m of modes) {
      const t = m.minutes(k.zip, j.zip);
      if (t == null) continue;
      demand += (k.adults || 0) * m.share(k.zip) * gaussian(t, d0);
    }
    ratio.set(j.zip, demand > 0 ? s / demand : null);
  }
  const out = new Map();
  for (const i of zips) {
    let total = 0, anyReach = false;
    const byMode = modes.map(m => {
      let a = 0, reach = false;
      for (const [jz, r] of ratio) {
        const t = m.minutes(i.zip, jz);
        if (t == null) continue;
        reach = true;
        if (r != null) a += r * gaussian(t, d0);
      }
      if (reach) anyReach = true;
      return reach || !ratio.size ? a : null;
    });
    modes.forEach((m, k) => { if (byMode[k] != null) total += m.share(i.zip) * byMode[k]; });
    out.set(i.zip, { total: anyReach || !ratio.size ? total : null, byMode });
  }
  return out;
}

// The current model's access, approximated for comparison: listings per adult
// in every ZIP whose centre is within 10 straight-line miles (at least the 10
// nearest out to 25 miles, at most 60 ZIPs). Same units as e2sfca().
export function crudeRatio(zips, supply, miles) {
  const out = new Map();
  for (const i of zips) {
    const near = zips.map(k => ({ k, m: miles(i.zip, k.zip) })).filter(x => x.m != null).sort((a, b) => a.m - b.m);
    let pick = near.filter(x => x.m <= 10);
    if (pick.length < 10) pick = near.filter(x => x.m <= 25).slice(0, 10);
    pick = pick.slice(0, 60);
    let s = 0, p = 0;
    for (const x of pick) { s += supply.get(x.k.zip) || 0; p += x.k.adults || 0; }
    out.set(i.zip, p > 0 ? s / p : null);
  }
  return out;
}

// The current model's mapping from a per-1,000 rate to the 0-100 access factor.
export function accessFactor(per1k, nationalPer1k) {
  if (per1k == null || !(nationalPer1k > 0)) return null;
  if (per1k === 0) return 100;
  return Math.max(0, Math.min(100, Math.round(100 - (per1k / nationalPer1k) * 50)));
}

export function milesBetween(a, b) {
  const R = 3958.8, r = Math.PI / 180;
  const x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
}

// Spearman rank correlation, for the report.
export function spearman(xs, ys) {
  const n = xs.length;
  if (n < 3) return null;
  const rank = v => { const o = v.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]); const r = new Array(n);
    for (let i = 0; i < n;) { let j = i; while (j + 1 < n && o[j + 1][0] === o[i][0]) j++; const m = (i + j) / 2 + 1; for (let k = i; k <= j; k++) r[o[k][1]] = m; i = j + 1; } return r; };
  const a = rank(xs), b = rank(ys), ma = (n + 1) / 2;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) { num += (a[i] - ma) * (b[i] - ma); da += (a[i] - ma) ** 2; db += (b[i] - ma) ** 2; }
  return da && db ? num / Math.sqrt(da * db) : null;
}

// ---- Two cut-offs, urban and rural (dry run, 2026-12-17, the user's go-ahead
// after an evidence brief on observed travel). Medicare claims show rural
// patients travel 1.5 to 2.5 times as far as urban ones (WWAMI RHRC 2021;
// Onega et al., J Rural Health, PMC10801702, for cancer care), so a single
// cut-off understates rural reach. [urban, rural] minutes per scored
// specialty, and whether the pair rests on observed travel ('evidence') or is
// a stated assumption ('assumption'). Rural means the ZIP's main county is
// Micro, Rural or CEAC in CMS's network adequacy file. Live only for
// ADOPTED_TIERS (below); the rest is the dry run's proposal.
export const TIER_MINUTES = {
  'Primary care / family doctor': [30, 60, 'evidence'],
  'Pediatrics (children)': [30, 60, 'assumption'],
  "Women's health / OB-GYN": [30, 60, 'assumption'],
  'Mental health & counseling': [45, 90, 'evidence'],
  'Dental': [30, 60, 'assumption'],
  'Eye care': [30, 60, 'assumption'],
  'Chiropractic': [30, 60, 'assumption'],
  'Physical & occupational therapy': [30, 60, 'assumption'],
  'Orthopedics & sports injury': [60, 90, 'evidence'],
  'Heart / cardiology': [60, 90, 'evidence'],
  'Skin / dermatology': [60, 90, 'assumption'],
  'Allergy & immunology': [60, 90, 'assumption'],
  'Lung, breathing & sleep': [60, 90, 'assumption'],
  'Digestive / gastroenterology': [60, 90, 'assumption'],
  'Kidney / nephrology': [60, 90, 'assumption'],
  'Diabetes & hormones': [60, 90, 'assumption'],
  'Cancer care / oncology': [90, 180, 'evidence'],
  'Arthritis / rheumatology': [60, 90, 'evidence'],
  'Brain & nerves / neurology': [60, 90, 'evidence'],
  'Ear, nose & throat': [60, 90, 'assumption'],
  'Urology': [60, 90, 'assumption'],
  'Foot & ankle / podiatry': [60, 90, 'assumption'],
  'Pain management': [60, 90, 'assumption'],
  'Plastic & reconstructive surgery': [90, 120, 'assumption'],
  'Speech & language therapy': [30, 60, 'assumption'],
  'Nutrition & dietitian': [30, 60, 'assumption'],
  'Acupuncture, massage & naturopathy': [30, 60, 'assumption'],
  'Urgent care & emergency': [30, 60, 'assumption'],
  'Imaging & lab': [30, 60, 'assumption'],
  'Pharmacy': [30, 60, 'assumption'],
  'Nursing & assisted living': [60, 90, 'assumption'],
  'Medical equipment & supplies': [60, 90, 'assumption'],
  'Hearing & audiology': [30, 60, 'assumption'],
  'Behavior therapy (ABA)': [30, 60, 'assumption'],
  'Care coordination & community health': [30, 60, 'assumption'],
  'General surgery': [60, 90, 'assumption'],
  'Infectious disease': [90, 120, 'assumption'],
  'Genetics & genetic counseling': [90, 120, 'assumption']
};
// The clinician travels to the patient: a catchment around the agency's
// office is the wrong measure, so these keep today's single cut-off until a
// service-area method replaces it.
export const SERVICE_AREA = new Set(['Home health & in-home care', 'Hospice & palliative care']);
// Adopted 2026-12-21 (the user's go-ahead after the Tennessee, Montana and New
// Jersey dry runs): only the specialties whose pair rests on observed travel,
// oncology excepted (its 180-minute rural edge outruns the routed region).
// The tiered_apply mode stores these with their two cut-offs and every other
// specialty with today's single cut-off. Mirrored as TRAVEL_TIERS in
// v2/assets/market-model.js (tested).
export const ADOPTED_TIERS = new Set(['Primary care / family doctor', 'Mental health & counseling', 'Orthopedics & sports injury',
  'Heart / cardiology', 'Arthritis / rheumatology', 'Brain & nerves / neurology']);
export function liveEdges(label) {
  if (ADOPTED_TIERS.has(label)) { const [u, r] = TIER_MINUTES[label]; return [u, r]; }
  const d = catchmentFor(label); return [d, d];
}
export const RURAL_DESIGNATIONS = new Set(['Micro', 'Rural', 'CEAC']);
export function tierFor(label) {
  if (SERVICE_AREA.has(label)) { const d = catchmentFor(label); return [d, d, 'service_area']; }
  return TIER_MINUTES[label] || [DEFAULT_MINUTES, 90, 'assumption'];
}

/**
 * Multi-mode E2SFCA over typed arrays, with a catchment edge per population
 * point (a variable-catchment E2SFCA keyed to where people live): a ZIP's
 * adults count toward a practice only within their own edge, and its access
 * sums practices within that same edge. With every edge equal it matches
 * e2sfcaMulti exactly (tested).
 *
 * n: number of ZIPs; adults, supply, d0: Float64Array(n) by ZIP index;
 * modes: [{ T: Float32Array(n*n) minutes (NaN unroutable), share: Float64Array(n) }]
 * Returns Float64Array(n) access per adult, NaN when unknown (no mode reaches
 * any supply ZIP).
 */
export function e2sfcaVar(n, adults, supply, d0, modes) {
  const sup = [];
  for (let j = 0; j < n; j++) if (supply[j] > 0) sup.push(j);
  const R = new Float64Array(n).fill(NaN);
  for (const j of sup) {
    let dem = 0;
    for (const m of modes) for (let k = 0; k < n; k++) {
      const a = adults[k] * m.share[k]; if (!(a > 0)) continue;
      const t = m.T[k * n + j]; if (!(t >= 0)) continue;
      dem += a * gaussian(t, d0[k]);
    }
    if (dem > 0) R[j] = supply[j] / dem;
  }
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let total = 0, any = false;
    for (const m of modes) {
      let a = 0, reach = false;
      for (const j of sup) {
        const t = m.T[i * n + j]; if (!(t >= 0)) continue;
        reach = true;
        if (R[j] === R[j]) a += R[j] * gaussian(t, d0[i]);
      }
      if (reach) { any = true; total += m.share[i] * a; }
    }
    out[i] = any || !sup.length ? total : NaN;
  }
  return out;
}
