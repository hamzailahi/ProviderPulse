// Which population count the site uses, for the pages and the functions alike
// (2026-12-23; docs/dashboard-rework.md section 5, step 4).
//
//   residents-v1   all residents (census_acs_zcta.pop_total), compared with the
//                  state averages stored under the same version name
//   ''             the older count: people the insurance question covers
//                  (demographics_raw "Total Population") and the older averages
//
// TO GO BACK: set VERSION to '' and publish. Nothing in the database changes.
//
// Naming a version is not enough to use it. scripts/build-market-benchmarks.mjs
// writes that version's averages and one marker row in a single request, and
// until the marker is there everything keeps the older count with the older
// averages. So a new count can never be compared with an old average.
//
// The insurance-question count stays the base of the insured and uninsured rates
// in both cases: `INSURED_BASE` carries it beside the population.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Population = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var VERSION = 'residents-v1';

  var TOTAL = 'Total Population', INSURED_BASE = 'Insured Rate Base';
  var api = { VERSION: VERSION, TOTAL: TOTAL, INSURED_BASE: INSURED_BASE };

  // The averages live in market_benchmarks, kind 'state_density': 'TN' for the
  // older ones, 'residents-v1:TN' for this version, 'residents-v1' for its marker.
  api.markerPath = function () { return 'market_benchmarks?kind=eq.state_density&key=eq.' + encodeURIComponent(api.VERSION) + '&select=data&limit=1'; };
  api.averageKey = function (state, live) { return (live ? api.VERSION + ':' : '') + String(state || '').toUpperCase(); };
  api.isLive = function (rows) { var d = Array.isArray(rows) && rows[0] && rows[0].data; return !!(api.VERSION && d && d.complete === true); };
  // A count of people, or null. The Census lists some ZIPs with nobody in them;
  // that is no population data, never a population of zero.
  api.people = function (v) { var n = v == null || v === '' ? 0 : Number(v); return isFinite(n) && n > 0 ? n : null; };

  // One row per ZIP from the two Census tables. `acs` is null when that table did
  // not load: the population is then left out (undefined), never the older count.
  api.merge = function (dem, acs, live) {
    var by = {}, pad = function (z) { return ('00000' + String(z == null ? '' : z).trim()).slice(-5); };
    (dem || []).forEach(function (r) {
      var z = pad(r.zip), had = by[z];
      if (!had || (Number(r[TOTAL]) || 0) > (Number(had[TOTAL]) || 0)) by[z] = r;    // listed in two states: the row with people
    });
    var out = {};
    Object.keys(by).forEach(function (z) {
      var r = Object.assign({}, by[z]); r[INSURED_BASE] = r[TOTAL];
      if (live) { if (acs) r[TOTAL] = null; else delete r[TOTAL]; }
      out[z] = r;
    });
    if (live && acs) acs.forEach(function (a) {
      var z = pad(a.zip), n = api.people(a.pop_total);
      if (!out[z] && n) out[z] = { zip: z, state: a.state || null };
      if (out[z]) out[z][TOTAL] = n;
    });
    return Object.keys(out).map(function (z) { return out[z]; });
  };

  // For pages: get(path) resolves to rows, or null when the read failed.
  // Whether this version is in use, kept once known. null: could not be read.
  var known = null;
  api.live = function (get) {
    if (!api.VERSION) return Promise.resolve(false);
    if (known) return known;
    var p = known = get(api.markerPath()).then(function (rows) { return rows || get(api.markerPath()); })
      .then(function (rows) { if (!rows) known = null; return rows ? api.isLive(rows) : null; });
    return p;
  };
  // demographics_raw rows for up to 100 ZIP spellings, with the population in use.
  // Null when they did not load.
  api.rows = function (zips, get) {
    var list = zips.join(','), padded = zips.map(function (z) { return ('00000' + z).slice(-5); }).filter(function (z, i, a) { return a.indexOf(z) === i; });
    var again = function (path) { return get(path).then(function (r) { return r || get(path); }); };
    return Promise.all([again('demographics_raw?zip=in.(' + list + ')&select=*'), api.live(get)]).then(function (x) {
      if (!x[0]) return null;
      if (x[1] === false) return api.merge(x[0], null, false);
      if (x[1] === null) return api.merge(x[0], null, true);
      return again('census_acs_zcta?zip=in.(' + padded.join(',') + ')&select=zip,state,pop_total').then(function (a) { return api.merge(x[0], a, true); });
    });
  };
  return api;
});
