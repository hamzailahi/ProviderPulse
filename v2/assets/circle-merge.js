/* circle-merge.js: the dashboard's circles for a big city (2026-12-28). Where the circles
 * of two ZIPs would touch at this zoom they become one, with both counts, so every circle
 * has room for its number. Pure: points in pixels in, circles out.
 * Dual-exported: window.CircleMerge in the browser, module.exports under Node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CircleMerge = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var MIN = 18, MAX = 33, GAP = 2;       // radius in pixels: the smallest still holds "9.9k"
  function words(n) {
    if (n < 1000) return String(n);
    if (n < 10000) return (Math.floor(n / 100) / 10) + 'k';
    return n < 1000000 ? Math.floor(n / 1000) + 'k' : (Math.floor(n / 100000) / 10) + 'M';
  }
  function radius(n, total) { return Math.min(MAX, MIN + 34 * Math.sqrt(n / (total || 1))); }
  function join(a, b) {
    var n = a.n + b.n, colors = {};
    [a, b].forEach(function (c) { Object.keys(c.colors).forEach(function (k) { colors[k] = (colors[k] || 0) + c.colors[k]; }); });
    return { x: (a.x * a.n + b.x * b.n) / n, y: (a.y * a.n + b.y * b.n) / n, n: n, colors: colors, zips: a.zips.concat(b.zips), pts: a.pts.concat(b.pts) };
  }
  // list: [{ x, y, n, colors, zips, pts }]. No two circles that come back touch, and the
  // counts add up to what went in.
  function merge(list) {
    var total = list.reduce(function (t, c) { return t + c.n; }, 0), out = list.slice();
    // A state has two thousand ZIPs: those in one small square are together at once.
    if (out.length > 400) {
      var cell = {};
      out.forEach(function (c) { var k = Math.floor(c.x / MIN) + '|' + Math.floor(c.y / MIN); cell[k] = cell[k] ? join(cell[k], c) : c; });
      out = Object.keys(cell).map(function (k) { return cell[k]; });
    }
    out = out.map(function (c) { return Object.assign({}, c, { r: radius(c.n, total) }); }).sort(function (a, b) { return b.n - a.n; });
    for (var again = true; again;) {
      again = false;
      for (var i = 0; i < out.length; i++) for (var j = out.length - 1; j > i; j--) {
        var dx = out[i].x - out[j].x, dy = out[i].y - out[j].y, need = out[i].r + out[j].r + GAP;
        if (dx * dx + dy * dy >= need * need) continue;
        var c = join(out[i], out[j]); c.r = radius(c.n, total);
        out[i] = c; out.splice(j, 1); again = true;
      }
    }
    return out.sort(function (a, b) { return b.n - a.n; });
  }
  return { merge: merge, words: words, radius: radius, MIN: MIN };
});
