/* outlines.js: a state's ZIP outlines, read away from the page (2026-12-27).
 *
 * Texas is 22 MB to download, 80 MB unpacked and 3.5 million points. Reading and
 * drawing it in one go froze the dashboard for ten seconds or more. This file runs
 * as a background worker: it downloads, unpacks and thins the outlines there, and
 * hands them over in small parts, the ones nearest the search first. The page adds
 * a part at a time and stays usable in between (dashboard-core.js, loadState).
 * Triple use: a worker, window.Outlines in the browser, module.exports under Node.
 */
(function (root) {
  'use strict';
  var OFF = 0.0001;    // degrees, about 10 meters: under 2 pixels at street level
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
  function read(url) { return fetch(url).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }); }

  var api = { thin: thin, thinFeature: thinFeature, parts: parts, read: read };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  if (typeof importScripts !== 'function') { root.Outlines = api; return; }
  root.onmessage = function (e) {
    read(e.data.url).then(function (data) {
      // Thinned part by part, so the nearest reach the map before the rest are done.
      parts(data.features || [], e.data.near).forEach(function (p) { root.postMessage({ part: p.map(thinFeature) }); });
      root.postMessage({ done: true });
    }).catch(function (err) { root.postMessage({ error: String((err && err.message) || err) }); });
  };
})(typeof self !== 'undefined' ? self : this);
