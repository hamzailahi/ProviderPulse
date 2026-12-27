// market-score.js
// The "verdict" behind the dashboard's opportunity score: is this ZIP a good
// place to open or expand, benchmarked against its own state.
//
// ── Everything here is computed from data we actually hold ──────────────────
// The design brief also called for a patient-demand trend ("searches up +34%
// YoY"). We do not log searches and have no historical data, so that component
// is deliberately ABSENT rather than estimated. Do not add it until a real
// searches table exists and has accrued history — a fabricated demand figure
// shown to a provider deciding where to invest is indefensible.
//
// Score = 57% under-supply + 43% payer mix (HPSA shortage retired 2026-11-19; reported as components.hpsa_reference).
// Each sub-score is 0-100 and the weights are declared in WEIGHTS below so the
// formula can be audited rather than reverse-engineered.
//
// ── Supply counts BOTH organisations and individual physicians ──────────────
// Until 2026-08-19 the supply figure came from `clinics` alone -- NPI-2
// organisations only. Individual physicians (NPI-1, `provider_individuals`)
// routinely outnumber them (confirmed live: 544 vs. 217 for ZIP 38017), so
// every score computed before this date understated real capacity by roughly
// that ratio. Both tables are now queried and merged at every level (ZIP,
// catchment); `metrics.organizations`/`individual_physicians` keep the split
// visible instead of collapsing it into one opaque total. This does NOT
// include clinic_secondary_locations -- those rows are additional sites for
// an NPI already counted once via its primary listing, and adding them would
// double the same providers rather than finding new ones.
//
// `medicare` is a separate field holding two different things (2026-12-22):
//   - `zip_beneficiaries`: residents of THIS ZIP with Medicare, the Census
//     ACS 5-year estimate (census_acs_zcta.ins_medicare). `zip_beneficiaries_status`
//     is 'ok', 'none' (no usable figure) or 'failed' (the read failed).
//   - `medicare_advantage_pct` / `original_medicare_pct`: a COUNTY figure
//     (`level: 'county'`, named in `area`), from CMS monthly enrollment
//     (migration 019) averaged over the ZIP's counties by HUD's share of the
//     ZIP's homes in each (migration 020). With no crosswalk row it is the
//     state's (`level: 'state'`).
// Never multiply a county COUNT by res_ratio: that ratio is the share of the
// ZIP in the county, not of the county in the ZIP, so the result is nearly the
// whole county (until 2026-12-22 ZIP 38017, population 56,456, read 153,684).
// `available: false` means no Medicare Advantage share; the ZIP count can
// still be there.
//
// Env: SUPABASE_URL, SUPABASE_ANON_KEY

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Content-Type': 'application/json'
};

// The HPSA shortage term (0.30) was retired 2026-11-19 (circular: HPSA is a
// population-to-provider ratio); it is still returned as components.hpsa_reference.
const WEIGHTS = { supply: 0.57, payer: 0.43 };

// Shared with the map so "provider" means the same thing in both places.
// CDC PLACES -> per-taxonomy need, and the national supply rate. See that file
// for what the prevalence figures are and, more importantly, what they are not.
// The explainable per-specialty opportunity model (archetype, score,
// confidence, reasons). See that file's header for the five factors.
const MarketModel = require('../../assets/market-model.js');
const SPECIALTIES = require('../../assets/specialties.js').SCORED;
// Specialty membership is by NUCC code, from the reviewed table.
const TaxonomyMap = require('../../assets/taxonomy-map.js');

// The one rule for which state a ZIP is in, shared by every page and job.
const ZipState = require('../../assets/zip-state.js');
// Which population count is in use, and the version of the averages that go with it.
const Population = require('../../assets/population.js');
// Whole-state and national figures, kept between requests (2026-12-26).
const { reuse, settled } = require('./lib/reuse.js');

// Every NUCC code of a person's discipline, and every code of a place.
const PERSON_CODES = [], PLACE_CODES = [];
TaxonomyMap.codes().forEach(code => { (TaxonomyMap.get(code).individual ? PERSON_CODES : PLACE_CODES).push(code); });

// Census columns the model reads for age mix and income (demographics_raw).
const AGE_INCOME_COLS = [
  'Total: Under 6 years', 'Total: 6 to 18 years', 'Total: 19 to 25 years', 'Total: 26 to 34 years',
  'Total: 35 to 44 years', 'Total: 65 to 74 years', 'Total: 75 years and older',
  'Total: HH Income Pop', 'Total: $75,000 to $99,999', 'Total: $100,000 and over'
];
const qcol = c => '%22' + encodeURIComponent(c) + '%22';
const DEM_EXTRA = AGE_INCOME_COLS.map(qcol).join(',');

// Shares the model ranks within the state. null when the row lacks the data.
function demoShares(r) {
  const n = k => Number(r && r[k]) || 0;
  const pop = n('Total Population'), hh = n('Total: HH Income Pop');
  if (!pop) return null;
  return {
    insured: n('Insured Population') / pop,
    over65: (n('Total: 65 to 74 years') + n('Total: 75 years and older')) / pop,
    under18: (n('Total: Under 6 years') + n('Total: 6 to 18 years')) / pop,
    age19to44: (n('Total: 19 to 25 years') + n('Total: 26 to 34 years') + n('Total: 35 to 44 years')) / pop,
    income75: hh ? (n('Total: $75,000 to $99,999') + n('Total: $100,000 and over')) / hh : null
  };
}

// Residents of the ZIP with Medicare: the Census ACS 5-year estimate, read
// straight from the ZIP's own row. A count above the ZIP's population is wrong
// whatever its cause, so it is left out, never trimmed to fit.
function zipMedicareCount(acs, status, pop) {
  const none = s => ({ zip_beneficiaries: null, zip_beneficiaries_status: s });
  if (status !== 200) return none('failed');
  if (!acs || acs.ins_medicare == null) return none('none');
  const n = Number(acs.ins_medicare);
  if (!isFinite(n) || n < 0 || !(pop > 0) || n > pop) return none('none');
  const y = Number(acs.acs_year) || null;
  return { zip_beneficiaries: n, zip_beneficiaries_status: 'ok', zip_beneficiaries_period: y ? `${y - 4} to ${y}` : null };
}

// Medicare Advantage share across the ZIP's counties: each county's own share,
// averaged by the part of the ZIP's homes in it (res_ratio). A county with a
// suppressed count is left out and the rest re-weighted. Shares only, no
// count: res_ratio cannot turn a county total into a ZIP total. Null when no
// county has usable figures.
function countyMedicareMix(crosswalk, byFips) {
  const used = [];
  for (const cw of crosswalk) {
    const r = byFips[cw.fips], w = Number(cw.res_ratio);
    if (!r || !(w > 0) || !(r.total_benes > 0)) continue;
    if (typeof r.original_medicare_benes !== 'number' || typeof r.ma_and_other_benes !== 'number') continue;
    used.push({ r, w });
  }
  if (!used.length) return null;
  used.sort((a, b) => b.w - a.w);
  const wsum = used.reduce((s, x) => s + x.w, 0);
  const pct = k => Math.round(used.reduce((s, x) => s + x.w * x.r[k] / x.r.total_benes, 0) / wsum * 1000) / 10;
  // Name the counties that hold at least 1% of the ZIP's homes, largest first.
  const named = used.filter((x, i) => i === 0 || x.w >= 0.01).map(x => x.r);
  const oneState = named.every(r => r.state === named[0].state);
  const names = named.map(r => (r.county || 'an unnamed county') + (oneState || !r.state ? '' : `, ${r.state}`));
  const area = (names.length > 1 ? names.slice(0, -1).join(oneState ? ', ' : '; ') + ' and ' + names[names.length - 1] : names[0])
    + (oneState && named[0].state ? `, ${named[0].state}` : '');
  return {
    available: true,
    level: 'county',
    area,
    original_medicare_pct: pct('original_medicare_benes'),
    medicare_advantage_pct: pct('ma_and_other_benes'),
    counties: used.length,
    as_of: `${used[0].r.data_month} ${used[0].r.data_year}`
  };
}

// Finer income detail (census_acs_zcta, migration 023, ACS 5-year). Used for the
// income half of the ability-to-pay factor when this ZIP and enough of its
// state have it; otherwise the coarser demographics_raw share above is used and
// the evidence says so. ACS top-codes ZIP household income at $200,000 or more.
// Age shares from the ACS's 18 five-year bands (Under 5 ... 85+), male plus
// female: under 18 takes three fifths of 15 to 19, 19 to 44 the other two
// fifths' last one plus 20 to 44. Null when a band is missing.
function acsAgeShares(r) {
  if (!r || !Array.isArray(r.age_male) || !Array.isArray(r.age_female) || r.age_male.length !== 18 || r.age_female.length !== 18) return null;
  const b = r.age_male.map((m, i) => (m == null || r.age_female[i] == null ? NaN : Number(m) + Number(r.age_female[i])));
  if (b.some(x => !isFinite(x))) return null;
  const total = b.reduce((s, x) => s + x, 0);
  if (!total) return null;
  const sum = (i, j) => b.slice(i, j + 1).reduce((s, x) => s + x, 0);
  return { under18: (sum(0, 2) + 0.6 * b[3]) / total, age19to44: (0.2 * b[3] + sum(4, 8)) / total, over65: sum(13, 17) / total };
}

// Which demographics row to score from (2026-12-15). A row with a population
// wins; with several, the one filed under the ZIP's own state, else the
// largest. With none, a stand-in from the ACS row (population and insured share
// only; the age and income bands stay unknown, so need leans on PLACES). No row
// and no ACS population: nothing, and the caller refuses to score.
// `state` is ZipState's answer (2026-12-23), never the row's: 122 populated
// ZIPs are filed under another state and were ranked against it.
function pickDemRow(rows, acs, state) {
  rows = Array.isArray(rows) ? rows : [];
  state = state || null;
  const popOf = r => Number(r && r['Total Population']) || 0;
  const withPop = rows.filter(r => popOf(r) > 0);
  if (withPop.length) {
    const same = state ? withPop.filter(r => r.state === state) : [];
    const best = (same.length ? same : withPop).slice().sort((a, b) => popOf(b) - popOf(a))[0];
    return { dem: { ...best, state }, basis: 'census' };
  }
  const apop = Number(acs && acs.pop_total) || 0;
  if (apop > 0) {
    const u = Number(acs.ins_universe) || 0, un = acs.ins_uninsured == null ? null : Number(acs.ins_uninsured);
    const insured = u > 0 && un != null ? Math.round(apop * (1 - un / u)) : null;
    return { dem: { zip: (rows[0] || {}).zip, state, 'Total Population': apop, 'Insured Population': insured }, basis: 'acs' };
  }
  return { dem: rows[0] ? { ...rows[0], state } : null, basis: rows[0] ? 'census' : null };
}
// Each ZIP once: 290 have a second row under another state.
function onePerZip(rows, state) {
  const by = new Map();
  for (const r of rows) { if (!by.has(r.zip)) by.set(r.zip, []); by.get(r.zip).push(r); }
  return [...by.values()].map(l => (l.length === 1 ? l[0] : pickDemRow(l, null, state).dem));
}
// Three counts out of `signals`, not the whole of it: a state's rows shrink by more than half.
const ACS_COLS = 'zip,households,median_hh_income,poverty_universe,poverty_below,income_bands,ins_universe,ins_uninsured,ins_medicare,ins_medicaid,refreshed_at,' +
  'employer_n:signals->employer->n,direct_n:signals->direct->n,tricare_n:signals->tricare->n';
// The same data, whatever order the columns came in.
const sameRow = (a, b) => { const k = Object.keys(a); return k.length === Object.keys(b).length && k.every(x => JSON.stringify(a[x]) === JSON.stringify(b[x])); };
function acsShares(r) {
  if (!r) return null;
  const hh = Number(r.households) || 0;
  const bands = Array.isArray(r.income_bands) ? r.income_bands : null;
  const high = bands && hh && bands.slice(12).every(x => x !== null && x !== undefined)
    ? bands.slice(12).reduce((a, x) => a + Number(x), 0) / hh : null;            // bands 12..15 are $100k and over
  const pu = Number(r.poverty_universe) || 0;
  const med = r.median_hh_income === null || r.median_hh_income === undefined ? null : Number(r.median_hh_income);
  return {
    median: med !== null && isFinite(med) && med > 0 ? med : null,
    high100: high,
    poverty: pu && r.poverty_below !== null && r.poverty_below !== undefined ? Number(r.poverty_below) / pu : null
  };
}
const ACS_MIN_SAMPLE = 30;      // ZIPs in the state needed before a within-state rank means anything

// hpsa_designations.county stores names with the suffix stripped; CMS county
// names may carry it. Normalise both sides the same way before comparing. The
// match is reported (basis 'county' vs 'state'), never assumed.
const countyKey = s => String(s || '').toLowerCase()
  .replace(/\b(city and borough|census area|municipality|borough|parish|county|city)\b/g, ' ')
  .replace(/\bst\.?\s/g, 'saint ').replace(/[^a-z]/g, '');

// ---------------------------------------------------------------------------
// THE CATCHMENT, AND WHY THE PER-GROUP SCORE IS NOT A ZIP-LEVEL SCORE
//
// A single ZIP cannot carry a per-taxonomy supply verdict. Across the 23,430
// ZIPs in both clinics and PLACES, the share with ZERO listings in a group runs
// surgical 64.2%, dental 41.9%, primary 38.0%, behavioral 34.7%, specialty
// 27.6%. Most ZIPs are small; one practice already puts a ZIP above the 38th
// percentile for primary care.
//
// A ZIP with no dentist is not infinitely underserved -- its residents drive to
// the next ZIP. So the per-group verdict is computed over a CATCHMENT: the ZIP
// plus its nearest neighbours by ZCTA centroid.
//
// This means the per-group answer describes an AREA, not the ZIP. "The 25-mile
// area around 38017" and "38017" are different claims and will sometimes
// disagree. The response labels every group block with the catchment it used so
// a UI cannot present one as the other.
//
// CATCHMENT_MAX_MILES is a judgment call, not a derived figure -- a defensible
// commute for routine care, with no drive-time data behind it. ZCTA centroids
// also only approximate adjacency: a large rural ZCTA's centre can sit far from
// where its people actually live. Both are reasons to treat the radius as a
// tunable, and to refuse rather than stretch it: past the ceiling a group with
// no listings reports `unserved`, because widening until a number appears would
// quietly make rural areas look served.
// ---------------------------------------------------------------------------
//
// Every ZIP whose centre is within CATCHMENT_CORE_MILES (2026-10-22, the
// user's choice). Until then it was the 10 nearest ZIPs, which in a city span
// only a few miles: around Haltom City (76117) they reached 4.8 miles and left
// out the Fort Worth medical district (62 GI listings, 6 miles away), so a
// report read 9 GI clinicians as thin supply. A sparse area with fewer than
// CATCHMENT_MIN_NEIGHBORS ZIPs that close takes its 10 nearest out to
// CATCHMENT_MAX_MILES, as before; a dense core stops at the nearest
// CATCHMENT_MAX_ZIPS.
const CATCHMENT_CORE_MILES = 10;
const CATCHMENT_MIN_NEIGHBORS = 10;
const CATCHMENT_MAX_MILES = 25;
const CATCHMENT_MAX_ZIPS = 60;
// Also stop once the nearest ZIPs hold this many adults (always keeping the 10
// nearest): 60 ZIPs around Manhattan's 10001 held 1.9M adults and 58,000
// listings, took 19.5s live and failed, against a 20s function limit. Haltom
// City's 36 ZIPs hold about 783,000.
const CATCHMENT_MAX_ADULTS = 1000000;
// A 10-mile city catchment holds tens of thousands of listings, loaded in
// ZIP groups in parallel. Hitting the cap is reported, never silently absorbed.
const CATCHMENT_MAX_CLINIC_ROWS = 60000;
const CATCHMENT_ZIP_GROUP = 4;
const CATCHMENT_PARALLEL = 8;
// listing_counts_zip: about 700 rows for five dense ZIPs, so one page each, all at once.
const COUNTS_ZIP_GROUP = 5;
// The ZIP's own listings, when counted live. The largest, Michigan's 48334, holds about
// 37,600; the old cap of 6,000 a table cut 10016 short and called it a count.
const LOCAL_MAX_ROWS = 60000;
// From this many listings a ZIP's own count comes from listing_counts_zip, counted each
// week, not from the listings themselves (2026-12-27): opening 77030's 20,400 from disk
// took over 12 seconds. 367 ZIPs of 35,827. Two missed weekly runs and it is not used.
const STORED_FROM = 3000;
const STORED_MAX_DAYS = 15;
// A stored count can be a few days behind. It is used only where the supply part of the
// score is at its floor with this much to spare, so a small difference cannot move it.
const STORED_MARGIN = 1.1;

// DENTAL is published for all 32,520 ZCTAs; the 2023 measures cover 29,983. Any
// measure carries the same centroid and denominator, so pick the widest one or
// ~2,500 ZIPs lose their catchment for no reason.
const GEO_MEASURE = 'DENTAL';

// Great-circle distance in miles. Haversine rather than the equirectangular
// approximation patient.js uses: at a 25-mile radius the flat-earth error is
// small, but it grows with latitude and Alaska is in this dataset.
const milesBetween = (lat1, lon1, lat2, lon2) => {
  const R = 3958.8, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
};

// hpsa_designations stores FULL state names ("Tennessee") while clinics and
// demographics_raw use two-letter codes. Querying it with "TN" silently returns
// nothing, which quietly neutralised the shortage component of every score.
const STATE_NAMES = {
  AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',
  CT:'Connecticut',DE:'Delaware',DC:'District of Columbia',FL:'Florida',GA:'Georgia',
  HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',
  LA:'Louisiana',ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',
  MS:'Mississippi',MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',
  NJ:'New Jersey',NM:'New Mexico',NY:'New York',NC:'North Carolina',ND:'North Dakota',
  OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',PR:'Puerto Rico',RI:'Rhode Island',
  SC:'South Carolina',SD:'South Dakota',TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',
  VA:'Virginia',WA:'Washington',WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming'
};

const median = (xs) => {
  const a = xs.filter(n => typeof n === 'number' && isFinite(n)).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
// "2026-12-24" as "Dec 24, 2026".
const dayWords = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
// A clinician's code ('I'), a place's ('O'), or neither for a missing or unknown one.
const sectionOf = c => (c && TaxonomyMap.has(c) ? (TaxonomyMap.get(c).individual ? 'I' : 'O') : null);
// A run of ZIPs [from, to) as pieces of 20 first-three-digit groups, about 700 ZIPs each.
const splitRange = run => {
  const out = [], lo = Number(run[0]), hi = run[1] == null ? 100000 : Number(run[1]);
  for (let a = lo; a < hi; a += 2000) out.push([String(a).padStart(5, '0'), a + 2000 < hi ? String(a + 2000).padStart(5, '0') : run[1]]);
  return out;
};
const taxNorm = s => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: CORS, body: '' };
  if (event.httpMethod !== 'GET') return { statusCode: 405, headers: CORS, body: JSON.stringify({ error: 'GET only' }) };

  const env = process.env;
  const zip = String((event.queryStringParameters || {}).zip || '').trim();
  // Site-weighted clinicians are the default since 2026-11-23 (step 10, the
  // user's go-ahead), once every state's drive-time figures and the national
  // benchmarks were rebuilt weighted; ?weighted=0 reproduces the plain counts.
  const weighted = String((event.queryStringParameters || {}).weighted || '') !== '0';
  if (!/^\d{5}$/.test(zip)) return { statusCode: 400, headers: CORS, body: JSON.stringify({ error: 'A 5-digit zip is required' }) };

  const anon = { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}` };
  const get = (path, ms) => fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { headers: anon, signal: AbortSignal.timeout(ms || 6000) })
    .then(r => (r.ok ? r.json() : []))
    .catch(() => []);

  // ---------------------------------------------------------------------------
  // PostgREST CAPS EVERY RESPONSE AT 1000 ROWS, WHATEVER `limit` SAYS.
  //
  // This function used to ask for limit=5000 on clinics, limit=1000 on the
  // state's demographics and limit=200 on HPSA, and treat each reply as
  // complete. It never was, and a truncated reply is byte-for-byte
  // indistinguishable from a complete one -- no error, no warning, just a
  // shorter array. Measured on live data:
  //
  //   clinics in ZIP 77036          1,626 rows -> 1,000 seen (supply 38% low,
  //                                 so the ZIP scored as more underserved)
  //   demographics_raw for TX       1,746 rows -> 1,000 seen
  //   hpsa_designations for CA      4,031 rows ->   200 seen (5%)
  //
  // The medians were the worse half of it: none of those queries carried an
  // ORDER BY, so the subset was arbitrary AND unstable between calls. The state
  // insured rate and the HPSA score are 60% of the total weight, and both were
  // being computed from a non-deterministic sample.
  //
  // pagedGet walks with keyset pagination on an ordered key rather than OFFSET:
  // deep offsets make Postgres walk and discard every preceding row, which is
  // what made the one-off benchmark scan time out with a 500.
  //
  // The key may repeat (2026-12-23). cdc_places has 33 rows a ZIP and is walked on
  // `zip`, so a page could end partway through one and `zip=gt.` then skipped the
  // rest of it: 33 or more ZIPs in an area lost some of one ZIP's measures. A
  // full page now drops its last key value and the next page reads it whole.
  //
  // `cap` bounds the walk so a pathological ZIP cannot spend the whole 26s
  // budget. Hitting it is reported as `truncated`, never swallowed -- the whole
  // point of this change is that a partial answer says so.
  // ---------------------------------------------------------------------------
  // strict: a failed page is retried once, then reported as `failed` instead
  // of read as the end of the data (`get` turns a failure into []).
  // The last failure's status and database code only, for the response.
  // `why` belongs to one read: many run at once.
  const getStrict = async (path, ms, why = {}) => {
    for (let i = 0; i < 2; i++) {
      try {
        const r = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { headers: anon, signal: AbortSignal.timeout(ms || 6000) });
        if (r.ok) { const b = await r.json(); if (Array.isArray(b)) return b; why.error = 'not a list'; }
        else { let code = ''; try { code = (await r.json()).code || ''; } catch (e) {} why.error = 'HTTP ' + r.status + (code ? ' ' + code : ''); }
      } catch (e) { why.error = e && e.name === 'TimeoutError' ? 'timed out' : 'network error'; }
    }
    return null;
  };
  const pagedGet = async (path, key, { cap = 6000, ms = 8000, strict = false } = {}) => {
    const rows = [], why = {};
    let cursor = null;
    while (rows.length < cap) {
      const seek = cursor === null ? '' : `&${key}=gt.${encodeURIComponent(cursor)}`;
      const batch = strict ? await getStrict(`${path}${seek}&order=${key}&limit=1000`, ms, why) : await get(`${path}${seek}&order=${key}&limit=1000`, ms);
      if (batch === null) return { rows, truncated: false, failed: true, error: why.error };
      if (batch.length < 1000) { rows.push(...batch); return { rows, truncated: false }; }
      const last = batch[batch.length - 1][key];
      let keep = batch.length;
      while (keep && batch[keep - 1][key] === last) keep--;
      // One value filling a whole page cannot be walked past. Stop rather than
      // loop, and say so.
      const next = keep ? batch[keep - 1][key] : null;
      if (next == null || next === cursor) { rows.push(...batch); return { rows, truncated: true }; }
      rows.push(...batch.slice(0, keep));
      cursor = next;
    }
    return { rows, truncated: true };
  };

  // The ZIP's own listings in one table: how many, how many are people and how
  // many are places. A thousand or fewer are read and counted here. More are
  // counted by the database: 77030 holds about 20,400, read until 2026-12-26 as 20
  // pages one after another. Any count that does not come back is read the long way.
  const tally = rows => ({ n: rows.length, people: rows.filter(r => sectionOf(r.taxonomy_code) === 'I').length, places: rows.filter(r => sectionOf(r.taxonomy_code) === 'O').length });
  const exactCount = async (path, ms) => {
    try {
      const r = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { headers: { ...anon, Prefer: 'count=exact' }, signal: AbortSignal.timeout(ms) });
      if (!r.ok) return null;
      const m = /\/(\d+)$/.exec((r.headers && r.headers.get && r.headers.get('content-range')) || '');
      return { rows: await r.json(), total: m ? Number(m[1]) : null };
    } catch (e) { return null; }
  };
  // The ZIP's stored count, or null whenever it cannot stand for the whole count: a small
  // ZIP, a read that failed or was cut short, one table missing, an odd row, too old.
  const storedCount = (async () => {
    const got = await exactCount(`listing_counts_zip?zip=eq.${zip}&select=taxonomy_code,src,n,built_at&order=k&limit=1000`, 2500);
    const rows = got && got.rows;
    if (!Array.isArray(rows) || !rows.length || rows.length >= 1000 || (got.total != null && got.total !== rows.length)) return null;
    if (!rows.every(r => (r.src === 'c' || r.src === 'i') && Number.isInteger(r.n) && r.n > 0)) return null;
    const sum = (src, section) => rows.reduce((a, r) => a + (r.src === src && (!section || sectionOf(r.taxonomy_code) === section) ? r.n : 0), 0);
    const of = src => ({ n: sum(src), people: sum(src, 'I'), places: sum(src, 'O') });
    const clinics = of('c'), people = of('i');
    if (!clinics.n || !people.n || clinics.n + people.n < STORED_FROM) return null;
    const oldest = Math.min(...rows.map(r => Date.parse(r.built_at)));
    if (!(Date.now() - oldest < STORED_MAX_DAYS * 86400000)) return null;
    return { clinics, provider_individuals: people, asOf: new Date(oldest).toISOString().slice(0, 10) };
  })().catch(() => null);
  const listingsIn = async table => {
    const stored = await storedCount;
    return stored ? { ...stored[table], stored: stored.asOf } : liveListings(table);
  };
  const liveListings = async table => {
    const base = `${table}?zip=in.(${zipForms})`;
    const first = await exactCount(`${base}&select=npi,taxonomy_code&order=npi&limit=1000`, 8000);
    if (first && Array.isArray(first.rows) && first.rows.length < 1000) return tally(first.rows);
    if (first && Array.isArray(first.rows) && first.total != null) {
      const [people, places] = await Promise.all([PERSON_CODES, PLACE_CODES].map(codes =>
        exactCount(`${base}&taxonomy_code=in.(${codes.join(',')})&select=npi&limit=1`, 8000)));
      if (people && places && people.total != null && places.total != null) return { n: first.total, people: people.total, places: places.total };
    }
    const page = await pagedGet(`${base}&select=npi,taxonomy_code`, 'npi', { cap: LOCAL_MAX_ROWS, strict: true });
    return page.failed ? { failed: true } : page.truncated ? { partial: true } : tally(page.rows);
  };

  // Both spellings go in one `in` list, each once (2026-12-23). Asked as
  // or=(zip.eq.10016,zip.eq.10016), the same ZIP twice for any ZIP without a
  // leading zero, Postgres walked the whole npi index and hit the 3-second
  // limit in dense ZIPs (77030, 10016); as a list it uses the zip index: 0.2s.
  const stripped = String(parseInt(zip, 10));
  const zipForms = [...new Set([zip, stripped])].join(',');

  // Every ZIP of the state by the shared rule, not by the stored column. The
  // state's ZIP range is cut into pieces of about 900 ZIPs, read together.
  const stateRows = async (state, table, select, opts) => {
    const runs = ZipState.ranges(state).flatMap(splitRange);
    const parts = await Promise.all((runs.length ? runs.map(ZipState.rangeFilter) : [`state=eq.${encodeURIComponent(state)}`])
      .map(f => pagedGet(`${table}?${f}&select=${select}`, 'zip', { strict: true, ...opts })));
    if (parts.some(p => p.failed)) return { rows: [], failed: true };
    const rows = parts.flatMap(p => p.rows);
    return { rows: runs.length ? rows.filter(r => ZipState.stateOf(r.zip) === state) : rows, truncated: parts.some(p => p.truncated) };
  };
  // Kept between requests only when whole; what failed or was cut short is handed
  // back through `short` and read again next time.
  const shared = async (key, rule) => {
    let short = null;
    const value = await reuse(key, { ...rule, read: async () => {
      const page = await rule.read();
      if (!page.failed && !page.truncated) return page;
      short = page;
      return null;
    } });
    // A request that shared someone else's failed read asks for itself.
    return value || short || rule.read();
  };

  // ---------------------------------------------------------------------------
  // EVERY READ THAT NEEDS ONLY THE ZIP STARTS NOW, TOGETHER (2026-12-26)
  //
  // They used to run one after another, about 20 deep. `started` below holds them;
  // each is awaited where its figure is used, so what is done with a failed or
  // empty answer has not changed. None of them can throw: they answer [] or null.
  // ---------------------------------------------------------------------------
  const q = event.queryStringParameters || {};
  const selfNpiQ = /^\d{10}$/.test(String(q.npi || '')) ? String(q.npi) : '';
  const demCols = 'zip,state,%22Total%20Population%22,%22Insured%20Population%22';
  const demRead = (async () => await getStrict(`demographics_raw?zip=eq.${zip}&select=${demCols},${DEM_EXTRA}&limit=5`)
    || getStrict(`demographics_raw?zip=eq.${zip}&select=${demCols}&limit=5`))();
  const acsRead = (async () => {
    let status = 0, row = null;
    for (let attempt = 0; attempt < 2 && status !== 200; attempt++) {
      try {
        const r = await fetch(`${env.SUPABASE_URL}/rest/v1/census_acs_zcta?zip=eq.${zip}&select=state,acs_year,pop_total,ins_universe,ins_uninsured,ins_medicare,refreshed_at&limit=1`, { headers: anon, signal: AbortSignal.timeout(5000) });
        status = r.status;
        if (r.ok) { const j = await r.json(); row = Array.isArray(j) ? j[0] || null : null; }
      } catch (_) { status = -1; }
    }
    return { status, row };
  })();
  // What a whole state needs. Its state is known from the ZIP for all but a few.
  const stateReads = {};
  const startState = state => stateReads[state] || (stateReads[state] = {
    dem: shared('dem|' + state, {
      read: () => stateRows(state, 'demographics_raw', `${demCols},${DEM_EXTRA}`),
      // Kept while this ZIP's own rows, read fresh, are the ones it holds.
      current: async page => {
        const now = await demRead, was = page.rows.filter(r => String(r.zip).padStart(5, '0') === zip);
        return !!now && !!now.length && was.length === now.length && now.every(a => was.some(b => sameRow(a, b)));
      }
    }),
    acs: shared('acs|' + state, {
      read: () => stateRows(state, 'census_acs_zcta', ACS_COLS),
      settled: page => settled(page.rows, 'refreshed_at'),
      current: async page => {
        const now = await acsRead, was = page.rows.find(r => String(r.zip).padStart(5, '0') === zip);
        return !!(now.status === 200 && now.row && was) && !!was.refreshed_at && now.row.refreshed_at === was.refreshed_at;
      }
    }),
    // Was limit=200 against a table holding 4,031 rows for California and 2,460
    // for Texas, with no ORDER BY -- so the median came from an arbitrary 5% of the
    // state. Paged on `id` because hpsa_score is not unique and a non-unique
    // cursor skips rows.
    hpsa: shared('hpsa|' + state, {
      read: () => pagedGet(`hpsa_designations?state=eq.${encodeURIComponent(STATE_NAMES[String(state || '').toUpperCase()] || state)}&select=id,hpsa_score,hpsa_type,discipline,county,created_at`,
        'id', { cap: 8000, strict: true }).then(async p => Object.assign(p, { newest: await hpsaNewest })),
      settled: page => !!page.newest && settled(page.newest, 'created_at') && settled(page.rows, 'created_at'),
      current: async page => { const now = await hpsaNewest; return !!now && JSON.stringify(now) === JSON.stringify(page.newest); }
    })
  });
  const hpsaNewest = getStrict('hpsa_designations?select=id,created_at&order=id.desc&limit=1', 4000);
  const benchNewest = getStrict('market_benchmarks?select=refreshed_at&order=refreshed_at.desc&limit=1', 4000);
  const early = ZipState.stateOf(zip);
  const started = {
    // Which population is in use: all residents once that version's averages are
    // stored, else the older count with the older averages (assets/population.js).
    marker: Population.VERSION ? getStrict(Population.markerPath(), 4000) : [],
    // zip_geo (migration 054) = PLACES centres plus Census Gazetteer centres
    // for ZIPs PLACES lacks (Puerto Rico). Before 054 exists, PLACES alone.
    home: get(`zip_geo?zip=eq.${zip}&select=zip,lat,lon,pop_18plus,source&limit=1`, 5000),
    // Population-weighted centres (migration 059, 2026-11-23): where each
    // ZIP's residents live. The shape's middle can sit hundreds of miles off
    // (Anchorage 99503's PLACES centre was in western Alaska), so distances
    // use these where present and the old centre otherwise. A failed or
    // missing table leaves the old centres (get() returns []).
    popHome: get(`zip_pop_centres?zip=eq.${zip}&select=zip,lat,lon&limit=1`, 5000),
    clinics: listingsIn('clinics'),
    people: listingsIn('provider_individuals'),
    // zip_county_crosswalk (migration 020): which county(ies) this ZIP
    // falls in, weighted by HUD's residential-address ratio. A handful of
    // rows per ZIP at most, so a small cap is plenty.
    crosswalk: pagedGet(`zip_county_crosswalk?or=(zip.eq.${zip},zip.eq.${stripped})&select=fips,res_ratio`, 'id', { cap: 50 }),
    // National benchmarks (scripts/build-market-benchmarks.mjs). Absent
    // until that job has run; the model then falls back and says so.
    bench: reuse('benchmarks', {
      read: async () => { const newest = await benchNewest, rows = await getStrict('market_benchmarks?select=kind,key,data&limit=500', 4000); return rows && rows.length && newest ? { rows, newest } : null; },
      settled: b => settled(b.newest, 'refreshed_at'),
      current: async b => { const now = await benchNewest; return !!now && JSON.stringify(now) === JSON.stringify(b.newest); }
    }).then(b => (b ? b.rows : get('market_benchmarks?select=kind,key,data&limit=500', 4000))),
    // Drive-time access for this ZIP where a state run has stored it (049).
    // A failed or empty read keeps the 10-mile ratio; evidence says which.
    e2: get(`access_e2sfca?zip=eq.${zip}&select=specialty,per_1k,catchment_minutes&limit=100`, 4000),
    concentration: get(`market_concentration?zip3=eq.${zip.slice(0, 3)}&select=specialty,clinicians,groups,hhi,top_group,top_share,release_date`, 4000),
    // ?npi= is the viewer: their own listing leaves its ZIP's total.
    own: !selfNpiQ ? [] : Promise.all([
      get(`clinics?npi=eq.${selfNpiQ}&select=zip,taxonomy_code&limit=1`, 4000).then(r => (r || []).map(x => ({ ...x, src: 'c', w: 1 }))),
      get(`${weighted ? 'provider_individuals_weighted' : 'provider_individuals'}?npi=eq.${selfNpiQ}&select=zip,taxonomy_code${weighted ? ',w' : ''}&limit=1`, 4000)
        .then(r => (r || []).map(x => ({ ...x, src: 'i' })))
    ]).then(x => x.flat())
  };
  if (early) startState(early);

  // The catchment and what is counted in it: the longest chain of reads, each step
  // needing the one before, so it runs beside everything else. Started once the
  // ZIP is known to be scorable.
  let catchmentRead = null;
  const startCatchment = () => catchmentRead || (catchmentRead = ((async () => {
        let [home, popHome] = await Promise.all([started.home, started.popHome]);
        const geoView = Array.isArray(home) && home.length > 0;
        if (!geoView) home = await get(
          `cdc_places?zip=eq.${zip}&measureid=eq.${GEO_MEASURE}&select=zip,lat,lon,pop_18plus&limit=1`, 5000);
        const popCentres = Array.isArray(popHome) && popHome.length > 0;
        const origin = home[0] && popCentres ? { ...home[0], lat: popHome[0].lat, lon: popHome[0].lon } : home[0];
        const noPlaces = !!(origin && origin.source && origin.source !== 'cdc_places');
        if (!origin || origin.lat === null || origin.lon === null) return { origin: null };
        const oLat = Number(origin.lat), oLon = Number(origin.lon);
        // Bounding box first so Postgres can use the lat/lon index, then an
        // exact haversine filter -- a box is a square and a radius is a circle.
        const dLat = CATCHMENT_MAX_MILES / 69;
        const dLon = CATCHMENT_MAX_MILES / Math.max(1, 69 * Math.cos(oLat * Math.PI / 180));
        // Both boxes at once.
        const boxRead = pagedGet(
          (geoView ? 'zip_geo?source=neq.none' : `cdc_places?measureid=eq.${GEO_MEASURE}`) +
          `&lat=gte.${(oLat - dLat).toFixed(4)}&lat=lte.${(oLat + dLat).toFixed(4)}` +
          `&lon=gte.${(oLon - dLon).toFixed(4)}&lon=lte.${(oLon + dLon).toFixed(4)}` +
          `&select=zip,lat,lon,pop_18plus`, 'zip', { cap: 4000, ms: 7000, strict: true });
        const boxQ = `&lat=gte.${(oLat - dLat).toFixed(4)}&lat=lte.${(oLat + dLat).toFixed(4)}` +
          `&lon=gte.${(oLon - dLon).toFixed(4)}&lon=lte.${(oLon + dLon).toFixed(4)}`;
        const popRead = popCentres ? pagedGet(`zip_pop_centres?select=zip,lat,lon${boxQ}`, 'zip', { cap: 4000, ms: 7000, strict: true }) : null;
        const boxPage = await boxRead;
        let geoRows = boxPage.rows;
        if (popCentres) {
          const popBox = await popRead;
          if (!popBox.failed) {
            const pop = new Map(boxPage.rows.map(r => [r.zip, r.pop_18plus]));
            const miss = popBox.rows.map(r => r.zip).filter(z => !pop.has(z));
            const asks = [];
            for (let i = 0; i < miss.length; i += 100) {
              asks.push(get(`${geoView ? 'zip_geo?source=neq.none' : `cdc_places?measureid=eq.${GEO_MEASURE}`}&zip=in.(${miss.slice(i, i + 100).join(',')})&select=zip,pop_18plus`, 5000));
            }
            (await Promise.all(asks)).forEach(g => (Array.isArray(g) ? g : []).forEach(r => pop.set(r.zip, r.pop_18plus)));
            // Every zip_geo ZIP has a population centre (the 2026-11-23 load
            // found none without), so the population box replaces the old one;
            // a ZIP whose residents sit outside it is not really that close.
            // ZIPs with no adults figure are left out, as before.
            geoRows = popBox.rows.filter(r => pop.has(r.zip))
              .map(r => ({ zip: r.zip, lat: r.lat, lon: r.lon, pop_18plus: pop.get(r.zip) }));
          }
        }

        const inRange = geoRows
          .map(r => ({
            zip: r.zip,
            pop: Number(r.pop_18plus) || 0,
            miles: milesBetween(oLat, oLon, Number(r.lat), Number(r.lon))
          }))
          .filter(r => r.zip !== zip && r.miles <= CATCHMENT_MAX_MILES)
          .sort((a, b) => a.miles - b.miles);
        let near = inRange.filter(r => r.miles <= CATCHMENT_CORE_MILES);
        if (near.length < CATCHMENT_MIN_NEIGHBORS) near = inRange.slice(0, CATCHMENT_MIN_NEIGHBORS);
        near = near.slice(0, CATCHMENT_MAX_ZIPS - 1);
        let adultsSoFar = Number(origin.pop_18plus) || 0;
        near = near.filter((r, i) => { const keep = i < CATCHMENT_MIN_NEIGHBORS || adultsSoFar < CATCHMENT_MAX_ADULTS; if (keep) adultsSoFar += r.pop; return keep; });

        const members = [{ zip, pop: Number(origin.pop_18plus) || 0, miles: 0 }, ...near];
        const memberZips = members.map(m => m.zip);
        const catchmentAdults = members.reduce((s, m) => s + m.pop, 0);

        // clinics.zip is not consistently padded, which is why the single-ZIP
        // query above already asks for both forms. Same problem across a list.
        const variantsOf = zs => [...new Set(zs.flatMap(z => [z, String(parseInt(z, 10))]))];
        // Listings in ZIP groups, several at a time: one keyset walk over a
        // 10-mile city catchment would take longer than the function may run.
        const loadListings = async table => {
          const groups = [];
          for (let i = 0; i < memberZips.length; i += CATCHMENT_ZIP_GROUP) groups.push(memberZips.slice(i, i + CATCHMENT_ZIP_GROUP));
          const out = { rows: [], truncated: false, failed: false, error: null };
          for (let i = 0; i < groups.length; i += CATCHMENT_PARALLEL) {
            // Weighted (the default since 2026-11-23; ?weighted=0 turns it off):
            // clinicians come from the view carrying each one's site weight
            // (migration 052).
            const src = table === 'provider_individuals' && weighted ? 'provider_individuals_weighted' : table;
            const one = g => pagedGet(`${src}?zip=in.(${variantsOf(g).join(',')})&select=npi,primary_taxonomy,taxonomy_code,latitude,longitude${src !== table ? ',w' : ''}`,
              'npi', { cap: CATCHMENT_MAX_CLINIC_ROWS, ms: 8000, strict: true });
            // A dense group can hit the 3s statement timeout (57014; four
            // Manhattan ZIPs, 2026-10-22): load its ZIPs one at a time instead.
            const parts = await Promise.all(groups.slice(i, i + CATCHMENT_PARALLEL).map(async g => {
              const r = await one(g);
              if (!r.failed || g.length === 1) return r;
              const each = await Promise.all(g.map(z => one([z])));
              return { rows: each.flatMap(x => x.rows), truncated: each.some(x => x.truncated), failed: each.some(x => x.failed), error: (each.find(x => x.failed) || {}).error };
            }));
            parts.forEach(p => { out.rows.push(...p.rows); if (p.truncated) out.truncated = true; if (p.failed) { out.failed = true; out.error = p.error; } });
            if (out.rows.length >= CATCHMENT_MAX_CLINIC_ROWS) { out.truncated = true; break; }
          }
          return out;
        };

        // ZIP totals first (listing_counts_zip, migration 053, 2026-11-19): one
        // row per ZIP, code and table, so a dense city catchment is a few
        // thousand rows and never capped. Each row stands for n listings at
        // their middle point. An empty or failed read falls back to the rows.
        const loadCounts = async () => {
          const groups = [];
          for (let i = 0; i < memberZips.length; i += COUNTS_ZIP_GROUP) groups.push(memberZips.slice(i, i + COUNTS_ZIP_GROUP));
          const parts = await Promise.all(groups.map(g => pagedGet(`listing_counts_zip?zip=in.(${g.join(',')})&select=k,zip,taxonomy_code,src,n,w,sites,lat,lng`,
            'k', { cap: 60000, ms: 8000, strict: true })));
          if (parts.some(p => p.failed || p.truncated)) return null;
          // In the order one read of 20 ZIPs at a time gives (k starts with the ZIP),
          // so sums and ties come out the same however the reads are cut.
          const at = new Map(memberZips.map((z, i) => [z, Math.floor(i / 20)]));
          const byZip = new Map();
          parts.forEach(p => p.rows.forEach(r => { if (!byZip.has(r.zip)) byZip.set(r.zip, []); byZip.get(r.zip).push(r); }));
          const all = [...byZip.keys()].sort((a, b) => at.get(a) - at.get(b) || (a < b ? -1 : a > b ? 1 : 0)).flatMap(z => byZip.get(z));
          if (!all.length) return null;
          // ?npi= is the viewer: take their own listing out of its ZIP total.
          if (selfNpiQ) {
            const own = await started.own;
            own.forEach(o => {
              const z = String(o.zip || '').replace(/\D.*$/, '').slice(0, 5).padStart(5, '0');
              const row = all.find(r => r.zip === z && r.src === o.src && r.taxonomy_code === (o.taxonomy_code || ''));
              if (row) { row.n -= 1; row.w -= Number(o.w) || 1; row.sites = Math.max(0, row.sites - 1); }
            });
          }
          const pick = src => all.filter(r => r.src === src && r.n > 0).map(r => ({
            npi: 'zip:' + r.k, taxonomy_code: r.taxonomy_code || null, latitude: r.lat, longitude: r.lng,
            n: r.n, w: weighted ? Math.max(0, Number(r.w)) : r.n, sites: r.sites
          }));
          return [{ rows: pick('c'), truncated: false, failed: false }, { rows: pick('i'), truncated: false, failed: false }];
        };
        const placesRead = pagedGet(`cdc_places?zip=in.(${memberZips.join(',')})` +
            `&measureid=in.(${MarketModel.measureIds().join(',')})` +
            `&select=zip,measureid,value,pop_18plus,data_year`, 'zip', { cap: 4000, ms: 7000, strict: true });
        const counted = await loadCounts().catch(() => null);
        const [clinicPage, individualPage, placesPage] = await Promise.all([
          counted ? counted[0] : loadListings('clinics'),
          counted ? counted[1] : loadListings('provider_individuals'),
          placesRead
        ]);

        return { origin, popCentres, noPlaces, members, memberZips, catchmentAdults, boxPage, counted, clinicPage, individualPage, placesPage };
  })()).catch(() => ({ broke: true })));

  try {
    // 1. This ZIP's demographics
    // The age/income columns only feed the model; if they ever fail to
    // resolve, retry without them rather than lose the whole score.
    //
    // Every row for the ZIP, not just the first (2026-12-15): some ZIPs have a
    // second row filed under another state with no population (07869: NC
    // empty, NJ 25,946), and `limit=1` could pick the empty one.
    const unavailable = detail => ({ statusCode: 200, headers: CORS, body: JSON.stringify({ zip, available: false, reason: 'Scoring is unavailable right now', detail }) });
    const demRows = await demRead;
    if (!demRows) return unavailable('demographics_read');
    // The ACS row is the fallback for a ZIP whose older Census row has no
    // population (987 ZIPs with 1,000+ adults, e.g. 40517, 42103; found by
    // the ZIP scoring job). Optional: a failed read means no fallback.
    // A failed read is not an absent row (2026-12-15: the scoring job, six
    // ZIPs at a time, had this read fail and the ZIP was refused as having
    // no population). It is read strictly, once retried, and a failure that
    // matters answers "unavailable", which the job retries.
    const { status: acsStatus, row: acsMe } = await acsRead;
    // The ZIP's state: its main county's, by the shared rule. Our own tables'
    // states only settle a ZIP the county file does not cover.
    const pick = pickDemRow(demRows, acsMe, ZipState.stateOf(zip, demRows.map(r => r.state).concat(acsMe ? acsMe.state : [])));
    const dem = pick.dem;
    const demHasPop = demRows.some(r => (Number(r && r['Total Population']) || 0) > 0);
    const marker = await started.marker;
    if (!marker) return unavailable('population_version_read');
    const byResidents = Population.isLive(marker);
    if ((byResidents || !demHasPop) && acsStatus !== 200) {
      return unavailable('acs_read_' + acsStatus);
    }
    if (!dem) {
      return { statusCode: 200, headers: CORS, body: JSON.stringify({ zip, available: false, reason: 'No population data for this ZIP, so it cannot be scored' }) };
    }
    const state = dem.state;
    // People the insurance question covers: the base of the insured rate, always.
    const insBase = Number(dem['Total Population']) || 0;
    const pop = byResidents ? Population.people(acsMe && acsMe.pop_total) || 0 : insBase;
    // A missing insured count is unknown, never zero insured.
    const insured = dem['Insured Population'] == null ? null : (Number(dem['Insured Population']) || 0);
    const insuredRate = insBase && insured != null ? insured / insBase : null;
    const populationBasis = pick.basis;

    // 2,069 of 27,927 ZIPs have a demographics row but a NULL population — PO-box
    // and non-residential ZIPs, mostly. Every component of the score is per-capita
    // or population-derived, so without it the sub-scores all fall back to their
    // neutral 50 and the endpoint used to answer "54 · BALANCED MARKET" with an
    // empty finding. A confident verdict backed by nothing is worse than no
    // verdict, so refuse to score instead.
    if (!pop) {
      return {
        statusCode: 200,
        headers: CORS,
        body: JSON.stringify({
          zip, state, available: false,
          reason: 'No population data for this ZIP, so it cannot be scored'
        })
      };
    }
    // Pay and age rank within a state, so without one there is nothing to rank in.
    if (!state) {
      return { statusCode: 200, headers: CORS, body: JSON.stringify({ zip, state: null, available: false, reason: 'No state data for this ZIP, so it cannot be scored' }) };
    }

    // 2. Providers here, and the state's ZIP-level demographics for the benchmark
    //
    // `clinics` is organisations only (NPI-2). Until 2026-08-19 this was the
    // ONLY supply source, which undercounted real capacity by 2-10x wherever
    // individual physicians (NPI-1, `provider_individuals`) outnumber the
    // organisations they might practise at -- confirmed live for ZIP 38017:
    // 217 clinics vs. 544 individuals. NPI-1 and NPI-2 are disjoint number
    // spaces (see "NPI-1 vs NPI-2" in CLAUDE.md), so concatenating the two
    // row sets is safe -- no NPI can appear in both.
    //
    // Counted strictly: a failed or cut-off read is a count we do not have, never 0.
    // The ACS detail is optional: a missing table or a failed read means "no ACS
    // detail", never an error, and never a rank among the part that did load.
    startCatchment();
    const whole = startState(state);
    let [clinicCount, peopleCount, stateDemPage, acsPage] = await Promise.all([started.clinics, started.people, whole.dem, whole.acs]);
    if (stateDemPage.failed) return unavailable('state_read');
    const stateDem = onePerZip(stateDemPage.rows, state);
    // The state's listings per 1,000 residents (what it is: see "Density benchmark" below).
    const stateBenchRows = await get(
      `market_benchmarks?kind=eq.state_density&key=eq.${encodeURIComponent(Population.averageKey(state, byResidents))}&select=data&limit=1`, 4000);
    const sb = Array.isArray(stateBenchRows) && stateBenchRows[0] && stateBenchRows[0].data;
    const benchDensity = sb && Number(sb.per_1k) > 0 ? Number(sb.per_1k) : null;
    // supply = 100 - (rate / state rate) * 50, so it is 0 from twice the state's rate.
    if (clinicCount.stored && pop && benchDensity !== null && ((clinicCount.n + peopleCount.n) / pop) * 1000 < 2 * STORED_MARGIN * benchDensity) {
      [clinicCount, peopleCount] = await Promise.all([liveListings('clinics'), liveListings('provider_individuals')]);
    }
    const orgsKnown = clinicCount.n != null, peopleKnown = peopleCount.n != null;
    const counted = orgsKnown && peopleKnown;
    // Count ALL listings, both sources. A clinic, hospital or surgical center
    // is somewhere care is delivered and doctors practise out of, so it is
    // real capacity — excluding it understates the market, and so does
    // excluding the individual physicians who outnumber those organisations
    // in most ZIPs. The org/individual split is reported below so the total
    // is checkable rather than a single opaque number.
    // A count that did not load is null all the way out: a zero says "none here".
    const listings = counted ? clinicCount.n + peopleCount.n : null;
    const organizations = orgsKnown ? clinicCount.n : null;
    const individuals = peopleKnown ? peopleCount.n : null;
    // A clinician is a listing whose NUCC code sits in the official Individual
    // section (a person's discipline), whichever table it came from; a missing
    // or unknown code counts as neither clinician nor facility (sectionOf).
    const clinicians = counted ? clinicCount.people + peopleCount.people : null;
    const facilities = counted ? clinicCount.places + peopleCount.places : null;
    const providers = listings;
    const per1k = pop && counted ? (listings / pop) * 1000 : null;

    // 3. State medians. Only ZIPs with a real population count toward density,
    //    or empty rural ZIPs would drag the benchmark to zero.
    const rates = [], densities = [];
    for (const r of stateDem) {
      const p = Number(r['Total Population']) || 0;
      const i = Number(r['Insured Population']) || 0;
      if (p > 0) rates.push(i / p);
    }
    const stateRate = median(rates);

    // Density benchmark: this state's listings per 1,000 residents, precomputed
    // by scripts/build-market-benchmarks.mjs from the SAME tables and the SAME
    // counting rule used locally (every clinics + provider_individuals row over
    // Census population), so the comparison is like for like. It replaces a
    // hard-coded national 5.8 that was built from organizations alone while the
    // local count included individual clinicians, which overstated supply.
    //
    // Unknown is never average: until the builder has run (or for a state it
    // skipped) there is no benchmark, the supply term is left out, and the
    // remaining terms are re-weighted. The payload says so.
    // Read above, before the counts are settled.

    // 4. Designated shortage: HPSA is county-level, so match on state and take
    //    the strongest primary-care designation available.
    const stateName = STATE_NAMES[String(state || '').toUpperCase()] || state;
    const [hpsaPage, crosswalkPage] = await Promise.all([whole.hpsa, started.crosswalk]);

    // Medicare Advantage share of the ZIP's county or counties (see the header
    // comment and countyMedicareMix). Falls back to the state-level aggregate
    // below when the crosswalk has no rows for this ZIP (not yet imported, or a
    // territory outside the 50 states + DC it covers) or when none of the
    // matched counties have usable data.
    let medicareMix = { available: false, reason: 'No Medicare enrollment data imported yet for this state' };
    let sahieRead = null;
    const countyNames = [];   // this ZIP's county(ies), for the local HPSA match
    if (crosswalkPage.rows.length) {
      const fipsList = [...new Set(crosswalkPage.rows.map(r => r.fips))];
      const main = crosswalkPage.rows.slice().sort((a, b) => (Number(b.res_ratio) || 0) - (Number(a.res_ratio) || 0))[0];
      sahieRead = get(`sahie_county?fips=eq.${encodeURIComponent(main.fips)}&select=fips,county,year,uninsured_pct,uninsured_pct_moe,uninsured,under65&limit=1`, 4000);
      const zipCountyPage = await pagedGet(
        `medicare_county_enrollment?fips=in.(${fipsList.join(',')})&select=fips,state,county,total_benes,original_medicare_benes,ma_and_other_benes,data_month,data_year`,
        'fips', { cap: 50 });
      const byFips = {};
      zipCountyPage.rows.forEach(r => { byFips[r.fips] = r; if (r.county) countyNames.push(r.county); });
      medicareMix = countyMedicareMix(crosswalkPage.rows, byFips) || medicareMix;
    }

    // State-level fallback. Summed counts, not an average of per-county
    // percentages, so a large county isn't weighted the same as a tiny one.
    // null fields (CMS privacy suppression, see import-medicare-enrollment.mjs)
    // are skipped rather than treated as zero.
    // Read only when it is needed.
    const medicarePage = medicareMix.available ? { rows: [] } : await pagedGet(
      `medicare_county_enrollment?state=eq.${encodeURIComponent(state)}&select=fips,total_benes,original_medicare_benes,ma_and_other_benes,data_month,data_year`,
      'fips', { cap: 500, ms: 5000 });
    if (!medicareMix.available && medicarePage.rows.length) {
      let total = 0, original = 0, ma = 0;
      for (const r of medicarePage.rows) {
        if (typeof r.total_benes === 'number') total += r.total_benes;
        if (typeof r.original_medicare_benes === 'number') original += r.original_medicare_benes;
        if (typeof r.ma_and_other_benes === 'number') ma += r.ma_and_other_benes;
      }
      const first = medicarePage.rows[0];
      medicareMix = total > 0 ? {
        available: true,
        level: 'state',
        area: stateName,
        total_beneficiaries: total,
        original_medicare_pct: Math.round((original / total) * 1000) / 10,
        medicare_advantage_pct: Math.round((ma / total) * 1000) / 10,
        counties: medicarePage.rows.length,
        as_of: `${first.data_month} ${first.data_year}`
      } : { available: false, reason: 'Medicare enrollment data for this state has no usable counts' };
    }
    Object.assign(medicareMix, zipMedicareCount(acsMe, acsStatus, pop));

    // Census SAHIE (migration 027): the county holding most of this ZIP's
    // residents, under-65 uninsured rate. Optional: missing table or row means
    // no figure, never a guessed one.
    let sahie = { available: false };
    if (crosswalkPage.rows.length) {
      const main = crosswalkPage.rows.slice().sort((a, b) => (Number(b.res_ratio) || 0) - (Number(a.res_ratio) || 0))[0];
      const sr = await sahieRead;
      const r = Array.isArray(sr) && sr[0];
      if (r && r.uninsured_pct != null) {
        sahie = { available: true, fips: r.fips, county: r.county, year: r.year, uninsured_pct: Number(r.uninsured_pct),
          moe: r.uninsured_pct_moe == null ? null : Number(r.uninsured_pct_moe), uninsured: r.uninsured, under65: r.under65,
          share_of_zip: Math.round((Number(main.res_ratio) || 0) * 100) };
      }
    }

    const hpsaRows = hpsaPage.rows;
    const primary = hpsaRows.filter(h => /primary/i.test(h.discipline || ''));
    const hpsaScore = median((primary.length ? primary : hpsaRows).map(h => Number(h.hpsa_score)).filter(n => isFinite(n)));

    // ---- sub-scores, each 0-100 ------------------------------------------
    // Under-supply: fewer providers per capita than the benchmark scores higher.
    const supply = (per1k === null || benchDensity === null) ? null
      : clamp(100 - (per1k / benchDensity) * 50, 0, 100);
    // Payer mix: a higher insured rate than the state median scores higher.
    const payer = (insuredRate === null || stateRate === null) ? 50
      : clamp(50 + (insuredRate - stateRate) * 400, 0, 100);
    // Shortage: HPSA runs roughly 0-25; higher means more underserved.
    const shortage = hpsaScore === null ? null : clamp((hpsaScore / 25) * 100, 0, 100);

    // Weighted mean over the terms we have. Without a benchmark the supply term
    // (40%) drops out and payer carries the whole score.
    const terms = [[supply, WEIGHTS.supply], [payer, WEIGHTS.payer]].filter(t => t[0] !== null);
    const wsum = terms.reduce((a, t) => a + t[1], 0);
    const score = Math.round(terms.reduce((a, t) => a + t[0] * t[1], 0) / wsum);

    const label = score >= 70 ? 'UNDERSERVED MARKET'
      : score >= 50 ? 'BALANCED MARKET'
      : 'WELL SERVED';

    // Plain-language finding, built only from figures we just computed
    const parts = [];
    if (!counted) parts.push('the count of providers listed in this ZIP could not load');
    if (per1k !== null && providers) {
      // One framing only. Quoting both "1 per N residents" and "x thinner than
      // average" in the same line reads as a contradiction, because a small N
      // sounds dense while the ratio says sparse.
      if (benchDensity === null) {
        parts.push(`${per1k.toFixed(1)} providers per 1,000 residents (no ${state || 'state'} benchmark built yet, so not compared)`);
      } else {
        const ratio = per1k / benchDensity;
        const rel = ratio < 0.9 ? `${(1 / ratio).toFixed(1)}× fewer than the ${state} average`
          : ratio > 1.1 ? `${ratio.toFixed(1)}× more than the ${state} average`
          : `in line with the ${state} average`;
        parts.push(`${per1k.toFixed(1)} providers per 1,000 residents, ${rel}`);
      }
    }
    if (insuredRate !== null && stateRate !== null) {
      const d = (insuredRate - stateRate) * 100;
      parts.push(`insured rate ${d >= 0 ? '+' : ''}${d.toFixed(1)} pts vs the ${state} median`);
    }

    // =======================================================================
    // PER-TAXONOMY VERDICT, over a catchment rather than this ZIP alone
    // =======================================================================
    // Everything above stays exactly as it was: register-provider.html and the
    // dashboard read `score`, `label`, `finding`, `components` and `metrics`,
    // and this block only ADDS `catchment` and `model`. A consumer that
    // ignores them is unaffected. (The six-group `groups` breakdown was
    // retired 2026-10-11: the per-specialty model replaces it.)
    let catchment = null, model = null;

    try {
      const { origin, popCentres, noPlaces, members, memberZips, catchmentAdults, boxPage, counted, clinicPage, individualPage, placesPage, broke } = await startCatchment();
      if (broke) throw new Error('catchment');
      if (!origin) {
        // Puerto Rico is the expected case: PLACES publishes 32,520 ZCTAs and
        // not one begins with "00", while PR ZIPs are a real share of clinics.
        // Refusing is the point -- a neutral midpoint would rate every Puerto
        // Rican ZIP as average need, which is a fabricated finding.
        model = { available: false, reason: 'No ZIP centre is on file for this ZIP, so its catchment cannot be drawn' };
      } else {
        const oLat = Number(origin.lat), oLon = Number(origin.lon);
        catchment = {
          zips: memberZips,
          zip_count: memberZips.length,
          adults_18plus: catchmentAdults,
          radius_miles: CATCHMENT_MAX_MILES,
          core_miles: CATCHMENT_CORE_MILES,
          min_neighbors: CATCHMENT_MIN_NEIGHBORS,
          max_zips: CATCHMENT_MAX_ZIPS,
          max_adults: CATCHMENT_MAX_ADULTS,
          listings_failed: !!(clinicPage.failed || individualPage.failed),
          listings_error: clinicPage.failed || individualPage.failed ? clinicPage.error || individualPage.error || null : undefined,
          furthest_miles: members.length > 1 ? Number(members[members.length - 1].miles.toFixed(1)) : 0,
          counts_basis: counted ? 'zip_totals' : 'listings',
          clinic_rows: clinicPage.rows.length,
          individual_rows: individualPage.rows.length,
          truncated: clinicPage.truncated || individualPage.truncated || placesPage.truncated || boxPage.truncated,
          basis: popCentres ? 'distance between population-weighted ZIP centres; approximates adjacency, not drive time' : 'ZCTA centroid distance; approximates adjacency, not drive time'
        };

        // ---- per-specialty opportunity model (assets/market-model.js) ------
        // Isolated: a failure here drops `model` and nothing else. A listing
        // load that failed even after a retry would undercount competitors and
        // inflate every score, so the model refuses instead.
        if (catchment.listings_failed) {
          model = { available: false, reason: 'The provider directory did not answer for part of this area, so competitors cannot be counted. Try again in a moment.' };
        } else if (placesPage.failed || boxPage.failed) {
          // Part of the measures, or of the area, is not the whole of it.
          model = { available: false, reason: placesPage.failed ? 'The health measures did not answer for part of this area, so need cannot be scored. Try again in a moment.'
            : 'The list of nearby ZIPs did not answer, so the area cannot be drawn. Try again in a moment.' };
        } else try {
          // Catchment prevalence per measure, population-weighted across ZIPs.
          const places = {}, pw = {};
          for (const r of placesPage.rows) {
            const pop = Number((members.find(m => m.zip === r.zip) || {}).pop) || 0;
            const v = Number(r.value);
            if (!pop || !isFinite(v)) continue;
            places[r.measureid] = (places[r.measureid] || 0) + v * pop;
            pw[r.measureid] = (pw[r.measureid] || 0) + pop;
          }
          Object.keys(places).forEach(k => { places[k] = places[k] / pw[k]; });

          // Age mix and payers, ranked against every ZIP in the state.
          const sample = stateDem.map(demoShares).filter(Boolean);
          // An ACS stand-in has no age bands: its age mix is unknown (never
          // "no seniors"), and only its insured share is ranked.
          const mine = populationBasis === 'acs' ? { insured: insuredRate } : (demoShares(dem) || {});
          const rank = k => MarketModel.rankIn(sample.map(x => x[k]).filter(v => v != null && isFinite(v)), mine[k]);
          let demo = { over65: rank('over65'), under18: rank('under18'), age19to44: rank('age19to44') };
          // An ACS stand-in ranks its age mix from the ACS's own five-year
          // bands against the same state's ACS ZIPs, so the comparison stays
          // like for like (2026-12-15: Kentucky ZIPs with no older Census
          // population also miss most PLACES measures, so without this their
          // need factor was empty). A failed read leaves the age mix unknown.
          if (populationBasis === 'acs') {
            demo = { over65: null, under18: null, age19to44: null };
            try {
              const ageRows = await stateRows(state, 'census_acs_zcta', 'zip,age_male,age_female', { ms: 6000 });
              const me = (ageRows.rows || []).find(r => String(r.zip).padStart(5, '0') === zip);
              const mineA = acsAgeShares(me);
              const sampleA = (ageRows.rows || []).map(acsAgeShares).filter(Boolean);
              if (mineA && sampleA.length >= ACS_MIN_SAMPLE) {
                const ar = k => MarketModel.rankIn(sampleA.map(x => x[k]), mineA[k]);
                demo = { over65: ar('over65'), under18: ar('under18'), age19to44: ar('age19to44') };
              }
            } catch (_) { /* unknown age mix */ }
          }
          const pay = { insuredPct: rank('insured'), incomePct: rank('income75'), incomeBasis: 'census75' };
          // Richer income, when this ZIP and enough of its state have ACS detail:
          // median household income (50%), share of households at $100k+ (25%)
          // and low poverty (25%), each ranked within the state. Any part that
          // is unknown is left out and the rest renormalised.
          const acsRows = Array.isArray(acsPage && acsPage.rows) ? acsPage.rows : [];
          const myAcs = acsShares(acsRows.find(r => String(r.zip).padStart(5, '0') === zip));
          if (myAcs && acsRows.length >= ACS_MIN_SAMPLE) {
            const acsSample = acsRows.map(acsShares).filter(Boolean);
            const arank = k => (myAcs[k] == null ? null : MarketModel.rankIn(acsSample.map(x => x[k]).filter(v => v != null && isFinite(v)), myAcs[k]));
            const parts = [[arank('median'), 0.5], [arank('high100'), 0.25], [arank('poverty') == null ? null : 100 - arank('poverty'), 0.25]]
              .filter(x => x[0] != null && isFinite(x[0]));
            const w = parts.reduce((a, x) => a + x[1], 0);
            if (w > 0) {
              pay.incomePct = parts.reduce((a, x) => a + x[0] * x[1], 0) / w;
              pay.incomeBasis = 'acs';
              pay.incomeDetail = {
                median_income: myAcs.median, median_pct: arank('median') == null ? null : Math.round(arank('median')),
                share_100k: myAcs.high100 == null ? null : Math.round(myAcs.high100 * 1000) / 10,
                share_100k_pct: arank('high100') == null ? null : Math.round(arank('high100')),
                poverty_rate: myAcs.poverty == null ? null : Math.round(myAcs.poverty * 1000) / 10,
                low_poverty_pct: arank('poverty') == null ? null : Math.round(100 - arank('poverty'))
              };
            }
          }

          // Payer yield (2026-11-20): replaces the insured rate in the pay factor
          // when this ZIP and 30+ ZIPs in its state have coverage counts.
          const coverage = r => {
            if (!r) return null;
            const u = Number(r.ins_universe), n = k => (r[k + '_n'] == null ? null : Number(r[k + '_n']));
            return {
              insured: u > 0 && r.ins_uninsured != null ? 1 - Number(r.ins_uninsured) / u : null,
              medicare: r.ins_medicare == null ? null : Number(r.ins_medicare), medicaid: r.ins_medicaid == null ? null : Number(r.ins_medicaid),
              employer: n('employer'), direct: n('direct'), tricare: n('tricare')
            };
          };
          const myCov = coverage(acsRows.find(r => String(r.zip).padStart(5, '0') === zip));
          const myYield = MarketModel.payerYield(myCov);
          if (myYield != null) {
            const ys = acsRows.map(r => MarketModel.payerYield(coverage(r))).filter(v => v != null && isFinite(v));
            if (ys.length >= ACS_MIN_SAMPLE) { pay.yieldPct = MarketModel.rankIn(ys, myYield); pay.payerMix = MarketModel.payerMix(myCov); }
          }

          // Federal shortage for this ZIP's own county when it can be matched,
          // else the state median, and the response says which.
          const keys = new Set(countyNames.map(countyKey).filter(Boolean));
          const shortage = {};
          [['primary', /primary/i], ['dental', /dental/i], ['mental', /mental/i]].forEach(([k, rx]) => {
            const disc = hpsaRows.filter(h => rx.test(h.discipline || ''));
            const local = keys.size ? disc.filter(h => keys.has(countyKey(h.county))) : [];
            const matchedAny = keys.size && hpsaRows.some(h => keys.has(countyKey(h.county)));
            if (local.length) shortage[k] = { score: Math.max(...local.map(h => Number(h.hpsa_score) || 0)), basis: 'county' };
            else if (matchedAny) shortage[k] = { score: 0, basis: 'county' };   // county found, no designation for this discipline
            else {
              const med = median(disc.map(h => Number(h.hpsa_score)).filter(n => isFinite(n)));
              if (med !== null) shortage[k] = { score: med, basis: 'state' };
            }
          });

          const [bmRows, e2Rows] = await Promise.all([started.bench, started.e2]);
          const benchmarks = { measures: {}, specialties: {} }, careRates = {};
          (Array.isArray(bmRows) ? bmRows : []).forEach(r => {
            if (r.kind === 'measure') benchmarks.measures[r.key] = r.data;
            // Like for like: weighted local counts against the weighted national
            // rate (stored beside the plain one by the benchmark job).
            if (r.kind === 'specialty') benchmarks.specialties[r.key] = weighted && r.data && r.data.rate_per_1k_weighted != null
              ? Object.assign({}, r.data, { rate_per_1k: r.data.rate_per_1k_weighted }) : r.data;
            if (r.kind === 'care_type' && r.data && r.data.rate_per_10k != null) careRates[r.key] = r.data.rate_per_10k;
          });

          const accessE2sfca = {};
          (Array.isArray(e2Rows) ? e2Rows : []).forEach(r => { if (r && r.per_1k != null) accessE2sfca[r.specialty] = r; });

          const baseInput = {
            specialties: SPECIALTIES,
            // ?npi= is the viewing provider: their own listing is not a competitor.
            rows: clinicPage.rows.concat(individualPage.rows).filter(r => counted || !selfNpiQ || String(r.npi) !== selfNpiQ),
            codesFor: label => TaxonomyMap.codesFor(label),
            taxMatches: (stored, terms) => terms.some(t => (' ' + taxNorm(stored)).includes(' ' + taxNorm(t))),
            milesBetween, center: { lat: oLat, lng: oLon }, adults: catchmentAdults,
            places, demo, pay, shortage,
            benchmarks: Object.keys(benchmarks.measures).length || Object.keys(benchmarks.specialties).length ? benchmarks : null,
            catchmentTruncated: catchment.truncated, radiusMiles: catchment.furthest_miles || CATCHMENT_MAX_MILES,
            accessE2sfca
          };
          const scored = MarketModel.score(baseInput);
          if (noPlaces) scored.specialties.forEach(x => {
            x.caveats = (x.caveats || []).concat('CDC PLACES publishes no health measures for this ZIP (Puerto Rico is not covered), so need rests on the age mix alone, or is left out, and the score is re-weighted over the other factors.');
          });
          const want = String((event.queryStringParameters || {}).specialty || '');
          model = {
            version: scored.version, weights: scored.weights,
            benchmarks: scored.specialties.some(x => x.evidence.access && (x.evidence.access.basis === 'specialty' || x.evidence.access.basis === 'e2sfca')) ? 'specialty' : 'none',
            headline: scored.specialties.some(x => x.specialty === want) ? want : 'Primary care / family doctor',
            specialties: scored.specialties
          };

          // Market concentration (migration 057, 2026-11-20): HHI by Medicare
          // billing group in this ZIP's ZIP3. A fact, never scored; a missing
          // table, row or failed read means no line.
          try {
            const mc = await started.concentration;
            const byS = new Map((Array.isArray(mc) ? mc : []).map(r => [r.specialty, r]));
            scored.specialties.forEach(x => {
              const r = byS.get(x.specialty); if (!r) return;
              x.evidence.concentration = { area: 'ZIP3 ' + zip.slice(0, 3), clinicians: r.clinicians, groups: r.groups, hhi: r.hhi,
                level: r.hhi > 1800 ? 'high' : r.hhi >= 1000 ? 'moderate' : 'low', top_group: r.top_group,
                top_share: r.top_share == null ? null : Math.round(Number(r.top_share) * 100), as_of: r.release_date, scored: false };
            });
          } catch (_) { /* no figure */ }

          // Places patients go (2026-10-25): organizations per care type in the
          // same catchment against the national rate (benchmark kind care_type).
          // A supply reading with no opportunity score; no national rate, no verdict.
          try {
            model.facilities = MarketModel.facilities({
              rows: clinicPage.rows.concat(individualPage.rows),
              codesByType: MarketModel.facilityCodes(TaxonomyMap), rates: careRates,
              adults: catchmentAdults, center: { lat: oLat, lng: oLon }, milesBetween, truncated: catchment.truncated
            });
          } catch (e) { model.facilities = null; }

          // "What if I open here?" (?add=N&specialty=...). Re-scores the same
          // catchment with N extra listings of that specialty at the centre of
          // the ZIP. Everything else is held fixed, so the difference is the
          // effect of supply alone. ?npi= already removed the viewer's own
          // listing, so "before" is the market without them and "after" is
          // the market with them. It says nothing about payers, size or
          // capacity: the new listings are plain, identical, unpaid-for points.
          const addN = Math.max(0, Math.min(5, parseInt((event.queryStringParameters || {}).add, 10) || 0));
          const specRow = SPECIALTIES.find(x => x[0] === want);
          if (addN && specRow) {
            // A scenario listing carries one of the specialty's codes, preferring a
            // code that belongs to no other specialty, so only this one gains supply.
            const codes = TaxonomyMap.codesFor(want);
            const code = codes.find(c => TaxonomyMap.get(c).patientSpecialties.length === 1) || codes[0];
            const term = specRow[1].split(',')[0].trim();
            const fake = Array.from({ length: addN }, () => ({ npi: 'scenario', primary_taxonomy: term, taxonomy_code: code, latitude: oLat, longitude: oLon }));
            const afterAll = MarketModel.score(Object.assign({}, baseInput, { rows: baseInput.rows.concat(fake) }));
            const pick = x => x && ({
              score: x.score, scores: x.scores, archetype: MarketModel.labelFor(x.archetype, want), confidence: x.confidence, clinicians: x.clinicians, factors: x.factors,
              listings_per_1k_adults: x.evidence.access ? x.evidence.access.per_1k : null,
              nearest_competitor_miles: x.evidence.competition ? x.evidence.competition.nearest_miles : null
            });
            const b0 = scored.specialties.find(x => x.specialty === want), a0 = afterAll.specialties.find(x => x.specialty === want);
            if (b0 && a0) {
              model.scenario = {
                specialty: want, added: addN, at: zip,
                before: pick(b0), after: pick(a0),
                score_change: b0.score != null && a0.score != null ? a0.score - b0.score : null,
                assumptions: 'Adds ' + addN + ' ' + want.toLowerCase() + ' listing' + (addN > 1 ? 's' : '') +
                  ' at the centre of ZIP ' + zip + ' and re-scores the same catchment. Need and payers are unchanged. ' +
                  'Real results also depend on payer mix, practice size, hours and how patients choose, which this does not model.'
              };
            }
          }
        } catch (e) {
          model = null;
        }
      }
    } catch (e) {
      // The ZIP-level verdict is the product; the per-specialty model is an
      // addition. A failure here must not take the whole response down.
      model = { available: false, reason: 'Per-specialty breakdown is unavailable right now' };
    }

    return {
      statusCode: 200,
      // A count that did not load is asked for again, not kept for 15 minutes.
      headers: { ...CORS, 'Cache-Control': counted ? 'public, max-age=900' : 'no-store' },
      body: JSON.stringify({
        zip, state, available: true, score, label,
        finding: parts.join(' · '),
        components: {
          supply: supply === null ? null : Math.round(supply),
          payer: Math.round(payer),
          hpsa_reference: shortage === null ? null : Math.round(shortage),
          weights: WEIGHTS
        },
        metrics: {
          population: pop,
          // The version in use ('' is the older count), and the base the insured
          // rate is taken from. The two counts differ, so never subtract one from the other.
          population_version: byResidents ? Population.VERSION : '',
          insurance_base: insBase,
          // 'census' (demographics_raw) or 'acs' (census_acs_zcta, when the
          // older row has no population; its age mix is then unknown).
          population_basis: populationBasis,
          insured_population: insured,
          insured_rate: insuredRate,
          state_insured_rate: stateRate,
          providers: listings,
          clinicians: clinicians,
          total_listings: listings,
          facilities: facilities,
          // Added 2026-08-19: the total above used to mean "clinics only".
          // These two are what it's actually made of now, so the total is
          // checkable instead of a single opaque number.
          organizations: organizations,
          individual_physicians: individuals,
          // 'failed' or 'partial': the counts above that did not load are null,
          // and supply is left out of the score.
          listings_status: counted ? 'ok' : clinicCount.failed || peopleCount.failed ? 'failed' : 'partial',
          // The day a stored count was made, for every page that shows it; null for a live one.
          listings_counted_on: counted ? clinicCount.stored || null : null,
          providers_per_1k: per1k,
          // This state's density (see the benchmark note above), or null when
          // it has not been built. `benchmark_scope` says what it is a
          // benchmark OF, so no consumer has to guess it is national.
          benchmark_per_1k: benchDensity !== null ? Math.round(benchDensity * 10) / 10 : null,
          benchmark_scope: 'state',
          benchmark_state: state || null,
          hpsa_score: hpsaScore
        },
        // Residents with Medicare in this ZIP (Census) and the Medicare
        // Advantage share of its county or counties (medicare.level ===
        // 'county'), else of the state ('state') -- see the header comment. hpsa_score above is still a
        // state median; the crosswalk does not have a verified join to
        // hpsa_designations yet. Refuses (rather than guessing) when neither
        // table has usable rows for this ZIP/state, which is expected until
        // the importers have run.
        medicare: medicareMix,
        sahie,
        // The CATCHMENT the model scores, not this ZIP.
        catchment,
        // Per-specialty archetype / score / confidence (assets/market-model.js).
        // `headline` is ?specialty= when given, else primary care.
        model,
        // Named so the UI can cite them, and so a missing one is visible
        sources: [
          'NPPES via clinics and provider_individuals' + (counted && clinicCount.stored ? ', listings in this ZIP counted ' + dayWords(clinicCount.stored) : ''), 'US Census / demographics_raw', 'HRSA HPSA',
          'CDC PLACES (modelled small-area prevalence, not survey responses)',
          medicareMix.level === 'county'
            ? 'CMS Medicare Monthly Enrollment (county-level, via HUD ZIP-county crosswalk)'
            : 'CMS Medicare Monthly Enrollment (state-level)'
        ],
        omitted: ['patient demand trend — not tracked; no search history exists']
      })
    };
  } catch (e) {
    return { statusCode: 200, headers: CORS, body: JSON.stringify({ zip, available: false, reason: 'Scoring is unavailable right now' }) };
  }
};
exports.pickDemRow = pickDemRow;
exports.countyMedicareMix = countyMedicareMix;
exports.zipMedicareCount = zipMedicareCount;
exports.acsAgeShares = acsAgeShares;
exports.onePerZip = onePerZip;
