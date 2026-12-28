/* listing-counts.js: how many listings each ZIP has, by specialty code (2026-12-28).
 *
 * listing_counts_zip (migration 053) is rebuilt every Thursday from the two main
 * tables: k (zip|code|src), n listings, lat and lng their middle. Second offices are
 * not in it. The dashboard reads it for an area with more listings than the map can
 * hold, and to ask for listings in pieces that each fit one answer.
 *
 * load() gives null when any part did not arrive: half a count is worse than none.
 * Dual-exported: window.ListingCounts in the browser, module.exports under Node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./map-fit.js'));
  else root.ListingCounts = factory(root.MapFit);
})(typeof self !== 'undefined' ? self : this, function (MapFit) {
  'use strict';
  var PAGE = 1000, AT_ONCE = 6;

  function run(jobs, each) {
    var next = 0;
    return Promise.all(Array.from({ length: AT_ONCE }, async function () { while (next < jobs.length) await each(jobs[next++]); }));
  }

  // filters: PostgREST filters on the zip column that share no ZIP between them.
  // page(path) -> { rows, total } or null. progress(rows so far, rows in all).
  async function load(filters, page, progress) {
    var rows = [], failed = false, more = [], total = 0;
    async function read(filter, from) {
      for (var i = 0; i < 2 && !failed; i++) {
        var r = await page('listing_counts_zip?' + filter + '&select=zip,taxonomy_code,src,n,lat,lng,built_at&order=k&limit=' + PAGE + '&offset=' + from);
        if (r && Array.isArray(r.rows)) { r.rows.forEach(function (x) { rows.push(x); }); if (progress) progress(rows.length, total); return r; }
      }
      failed = true;
      return null;
    }
    await run(filters, async function (f) {
      var r = await read(f, 0);
      if (!r) return;
      var n = r.total == null ? null : r.total;
      if (n === null) { for (var got = r, at = PAGE; got && got.rows.length === PAGE; at += PAGE) got = await read(f, at); return; }
      total += n;
      for (var from = PAGE; from < n; from += PAGE) more.push([f, from]);
    });
    if (!failed) await run(more, function (j) { return read(j[0], j[1]); });
    return failed ? null : model(rows);
  }
  function zipFilters(zips, size) {
    var out = [];
    for (var i = 0; i < zips.length; i += size || 20) out.push('zip=in.(' + zips.slice(i, i + (size || 20)).join(',') + ')');
    return out;
  }
  // A state by the first three digits of its ZIPs; the caller drops ZIPs that are not its own.
  function rangeFilters(ranges) {
    var out = [];
    ranges.forEach(function (r) { for (var p = +r[0].slice(0, 3), end = r[1] ? +r[1].slice(0, 3) : 1000; p < end; p++) out.push('zip=gte.' + ('00' + p).slice(-3) + '00&zip=lte.' + ('00' + p).slice(-3) + '99'); });
    return out;
  }

  // { zips: { zip: { n, c: {code: n}, i: {code: n}, at: [lat, lng] or null } }, n, asOf }
  function model(rows) {
    var zips = {}, where = {}, n = 0, asOf = '';
    rows.forEach(function (r) {
      var z = zips[r.zip] || (zips[r.zip] = { n: 0, c: {}, i: {}, at: null }), k = Number(r.n) || 0;
      z[r.src][r.taxonomy_code] = k; z.n += k; n += k;
      if (r.built_at && r.built_at > asOf) asOf = r.built_at;
      if (r.lat != null && r.lng != null && isFinite(Number(r.lat)) && isFinite(Number(r.lng))) (where[r.zip] = where[r.zip] || []).push([Number(r.lat), Number(r.lng), k]);
    });
    // The middle listing, not the average: one bad address does not move the circle.
    Object.keys(where).forEach(function (z) { zips[z].at = [mid(where[z], 0), mid(where[z], 1)]; });
    // A few ZIPs hold one or two listings plotted in another state. ZIPs that share their first
    // three digits are neighbors, so one far from the rest of them has no known place.
    var areas = {};
    Object.keys(where).forEach(function (z) { (areas[z.slice(0, 3)] = areas[z.slice(0, 3)] || []).push(z); });
    Object.keys(areas).forEach(function (a) {
      var middle = MapFit.middle(areas[a].map(function (z) { return zips[z].at; }));
      areas[a].forEach(function (z) { if (!MapFit.near(middle, zips[z].at)) zips[z].at = null; });
    });
    return { zips: zips, n: n, asOf: asOf };
  }
  function mid(list, i) {
    var s = list.slice().sort(function (a, b) { return a[i] - b[i]; }), half = s.reduce(function (t, x) { return t + x[2]; }, 0) / 2, run = 0;
    for (var j = 0; j < s.length; j++) { run += s[j][2]; if (run >= half) return s[j][i]; }
    return s[s.length - 1][i];
  }
  // Two areas that share no ZIP, as one.
  function join(a, b) {
    var out = { zips: Object.assign({}, a.zips), n: 0, asOf: a.asOf < b.asOf ? a.asOf : b.asOf };
    Object.keys(b.zips).forEach(function (z) { if (!out.zips[z]) out.zips[z] = b.zips[z]; });
    Object.keys(out.zips).forEach(function (z) { out.n += out.zips[z].n; });
    return out;
  }
  // ZIPs the table has no row for: no known count and no known place. They may hold a second
  // office, or a listing added since Thursday, so they stay in the area and are asked for.
  function fill(counts, zips) {
    zips.forEach(function (z) { if (!counts.zips[z]) counts.zips[z] = { n: 0, c: {}, i: {}, at: null }; });
    return counts;
  }
  // Listings of these codes (a Set; null for every code) in one ZIP, c and i.
  function of(zip, codes, src) {
    var by = zip && zip[src], t = 0;
    if (by) for (var k in by) if (!codes || codes.has(k)) t += by[k];
    return t;
  }

  // Requests for the listings themselves, each expected to fit one page. A ZIP too big for
  // that is asked for on its own and paged. Returns [{ zips, pages }].
  function parts(counts, zips, codes, src) {
    var out = [], open = null, room = 0;
    zips.forEach(function (z) {
      var n = of(counts.zips[z], codes, src);
      if (!n && codes) n = 0.2;                // may have gained one since Thursday
      var want = Math.ceil(n * 1.05);
      if (want > 900) { out.push({ zips: [z], pages: Math.floor(want / PAGE) + 1 }); return; }
      if (!open || want > room || open.zips.length >= 60) { out.push(open = { zips: [], pages: 1 }); room = 900; }
      open.zips.push(z); room -= want;
    });
    return out;
  }
  return { load: load, model: model, join: join, fill: fill, of: of, parts: parts, run: run, zipFilters: zipFilters, rangeFilters: rangeFilters, PAGE: PAGE };
});
