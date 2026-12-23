// Rows for zip_market_scores (migration 061, UX plan 1.3) from one
// market-score.js response. Pure, tested by scripts/test-zip-scores.mjs.
// outcome: 'ok' (rows to store), 'unscorable' (the model said it cannot score
// this ZIP: drop its old rows) or 'failed' (try again next run: keep old rows).
const num = v => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const int = v => (num(v) == null ? null : Math.round(Number(v)));

export function rowsFrom(zip, res, meta = {}) {
  let d = null;
  try { d = typeof res.body === 'string' ? JSON.parse(res.body) : res.body; } catch (e) { d = null; }
  if (!res || res.statusCode !== 200 || !d) return { outcome: 'failed', reason: 'HTTP ' + (res && res.statusCode) };
  const c = d.catchment || {};
  if (c.listings_failed) return { outcome: 'failed', reason: 'listings did not load' };
  const M = d.model;
  // market-score refuses a ZIP with no population before it builds a model
  // ("No population data", "No demographic data"): the live card cannot score
  // it either, so it is unscorable, not a failure to retry (2026-12-15: 987
  // ZIPs, e.g. 40517 and 42103, whose demographics_raw population is null).
  if (!M && d.available === false && /no (population|demographic|state) data/i.test(d.reason || '')) return { outcome: 'unscorable', reason: d.reason };
  if (!M) return { outcome: 'failed', reason: (d.reason || 'no model') + (d.detail ? ' (' + d.detail + ')' : '') };
  if (M.available === false || !Array.isArray(M.specialties)) {
    // A directory or data outage is worth a retry; a ZIP with no data is not.
    return /did not answer|try again/i.test(M.reason || '') ? { outcome: 'failed', reason: M.reason } : { outcome: 'unscorable', reason: M.reason || 'not scored' };
  }
  const rows = M.specialties.map(s => {
    const ev = s.evidence || {}, a = ev.access || {}, comp = ev.competition || {}, pay = ev.pay || {}, sc = s.scores || {}, f = s.factors || {};
    return {
      // The state the score was ranked in, never the ZIP list's own column.
      zip, specialty: s.specialty, state: d.state || meta.state || null,
      lat: num(meta.lat), lng: num(meta.lng), adults: int(meta.adults),
      score: int(s.score), archetype: s.archetype || null, archetype_name: s.archetype_name || null, confidence: s.confidence || null,
      patient_need: int(sc.patient_need), viability: int(sc.viability), access: int(f.access),
      access_per_1k: num(a.per_1k), national_per_1k: num(a.national_per_1k), access_basis: a.basis || null,
      clinicians: num(s.clinicians), nearest_competitor_mi: num(comp.nearest_miles),
      pay_yield_pct: int(pay.yield_pct), catchment_zips: int(c.zip_count), catchment_miles: num(c.furthest_miles),
      run_date: meta.runDate
    };
  });
  return { outcome: 'ok', rows };
}

export const COLUMNS = ['zip', 'specialty', 'state', 'lat', 'lng', 'adults', 'score', 'archetype', 'archetype_name', 'confidence',
  'patient_need', 'viability', 'access', 'access_per_1k', 'national_per_1k', 'access_basis', 'clinicians', 'nearest_competitor_mi',
  'pay_yield_pct', 'catchment_zips', 'catchment_miles', 'run_date'];

export function csvLine(row) {
  return COLUMNS.map(k => {
    const v = row[k];
    if (v == null) return '';
    const s = String(v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }).join(',');
}
