/* outlines.js: ZIP outlines in small files (2026-12-28).
 *
 * One state used to be one file: Texas is 22 MB to download, 80 MB unpacked, and a Houston
 * search waited for all of it. assets/outlines/ holds one small file for each first three
 * digits of a ZIP (about 40 KB), and index.json the box each file covers, so a search loads
 * the files its own ZIPs and the map's view need. scripts/build-outlines.mjs writes them.
 * dashboard-core.js (loadOutlines) draws them a part at a time.
 * Dual-exported: window.Outlines in the browser, module.exports under Node.
 */
(function (root) {
  'use strict';
  var OFF = 0.0002;    // degrees, about 20 meters: a pixel or two at the closest zooms people use
  var PART = 80;       // outlines handed over at a time

  // A closed line without the points that change its shape by less than OFF.
  function thin(ring, off) {
    var n = ring.length, keep = new Uint8Array(n), todo, i, e2 = (off || OFF) * (off || OFF);
    if (n < 5) return ring;
    // A ring starts and ends at one point, so split it at the point farthest away.
    var far = 0, most = -1;
    for (i = 1; i < n - 1; i++) { var ax = ring[i][0] - ring[0][0], ay = ring[i][1] - ring[0][1], d = ax * ax + ay * ay; if (d > most) { most = d; far = i; } }
    keep[0] = keep[n - 1] = keep[far] = 1;
    todo = [[0, far], [far, n - 1]];
    while (todo.length) {
      var s = todo.pop(), a = ring[s[0]], b = ring[s[1]], dx = b[0] - a[0], dy = b[1] - a[1], len = dx * dx + dy * dy, max = e2, at = -1;
      for (i = s[0] + 1; i < s[1]; i++) {
        var t = len ? ((ring[i][0] - a[0]) * dx + (ring[i][1] - a[1]) * dy) / len : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        var x = ring[i][0] - a[0] - t * dx, y = ring[i][1] - a[1] - t * dy, q = x * x + y * y;
        if (q > max) { max = q; at = i; }
      }
      if (at > 0) { keep[at] = 1; todo.push([s[0], at], [at, s[1]]); }
    }
    var out = ring.filter(function (p, k) { return keep[k]; });
    return out.length > 3 ? out : ring;      // never thinned away to nothing
  }
  function thinFeature(f) {
    var g = f.geometry || {}, rings = function (p) { return p.map(function (r) { return thin(r); }); };
    var c = g.type === 'Polygon' ? rings(g.coordinates) : g.type === 'MultiPolygon' ? g.coordinates.map(rings) : g.coordinates;
    return { type: 'Feature', properties: { ZCTA5CE10: f.properties.ZCTA5CE10, INTPTLAT10: f.properties.INTPTLAT10, INTPTLON10: f.properties.INTPTLON10 }, geometry: { type: g.type, coordinates: c } };
  }
  // Nearest to near ([lat, lng]) first, in parts. One with no center goes last.
  function parts(features, near, size) {
    var k = near ? Math.cos(near[0] * Math.PI / 180) : 1;
    var list = features.map(function (f) {
      var a = parseFloat(f.properties.INTPTLAT10), b = parseFloat(f.properties.INTPTLON10);
      return { f: f, d: near && isFinite(a) && isFinite(b) ? Math.pow(a - near[0], 2) + Math.pow((b - near[1]) * k, 2) : Infinity };
    });
    list.sort(function (x, y) { return x.d === y.d ? 0 : x.d - y.d; });
    var out = [];
    for (var i = 0; i < list.length; i += size || PART) out.push(list.slice(i, i + (size || PART)).map(function (x) { return x.f; }));
    return out;
  }
  // A line as a short text: each point is the step from the last one, in 1/100,000 of a degree.
  function text(ring) {
    var out = '', x = 0, y = 0;
    var put = function (v) { v = v < 0 ? ~(v << 1) : v << 1; while (v >= 32) { out += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } out += String.fromCharCode(v + 63); };
    ring.forEach(function (p) { var a = Math.round(p[0] * 1e5), b = Math.round(p[1] * 1e5); put(a - x); put(b - y); x = a; y = b; });
    return out;
  }
  function line(t) {
    var out = [], i = 0, x = 0, y = 0;
    var next = function () { var v = 0, s = 0, c; do { c = t.charCodeAt(i++) - 63; v |= (c & 31) << s; s += 5; } while (c >= 32); return v & 1 ? ~(v >> 1) : v >> 1; };
    while (i < t.length) { x += next(); y += next(); out.push([x / 1e5, y / 1e5]); }
    return out;
  }
  // One ZIP in assets/outlines/<first three digits>.json: [ZIP, lat, lng, [[line, hole, ...], ...]].
  function pack(f) {
    var g = f.geometry, p = f.properties;
    return [p.ZCTA5CE10, parseFloat(p.INTPTLAT10) || 0, parseFloat(p.INTPTLON10) || 0, (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map(function (poly) { return poly.map(text); })];
  }
  function unpack(a) {
    var polys = a[3].map(function (poly) { return poly.map(line); });
    return { type: 'Feature', properties: { ZCTA5CE10: a[0], INTPTLAT10: String(a[1] || ''), INTPTLON10: String(a[2] || '') }, geometry: polys.length === 1 ? { type: 'Polygon', coordinates: polys[0] } : { type: 'MultiPolygon', coordinates: polys } };
  }
  // The files a search needs: those of its own ZIPs, and those whose box meets the map's view.
  // index: { '770': [west, south, east, north] }. view: the same four numbers, or null.
  // The nearest file to near ([lat, lng]) comes first.
  function wanted(index, zips, view, near) {
    var pick = {};
    (zips || []).forEach(function (z) { var p = ('00000' + z).slice(-5).slice(0, 3); if (index[p]) pick[p] = 1; });
    if (view) Object.keys(index).forEach(function (p) { var b = index[p]; if (b[0] <= view[2] && b[2] >= view[0] && b[1] <= view[3] && b[3] >= view[1]) pick[p] = 1; });
    var away = function (p) {
      if (!near) return 0;
      var b = index[p], x = Math.max(b[0] - near[1], 0, near[1] - b[2]) * Math.cos(near[0] * Math.PI / 180), y = Math.max(b[1] - near[0], 0, near[0] - b[3]);
      return x * x + y * y;
    };
    return Object.keys(pick).sort(function (a, b) { return away(a) - away(b) || (a < b ? -1 : 1); });
  }
  // One retry: a download can be cut off part way.
  function read(url, tries) {
    return fetch(url).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .catch(function (e) { if (tries === 0) throw e; return new Promise(function (go) { setTimeout(go, 1200); }).then(function () { return read(url, 0); }); });
  }

  var api = { thin: thin, thinFeature: thinFeature, parts: parts, read: read, line: line, pack: pack, unpack: unpack, wanted: wanted };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Outlines = api;
})(typeof self !== 'undefined' ? self : this);
