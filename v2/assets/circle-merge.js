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
  // Circles drawn at the middle of their addresses can still lie over each other: 23 covered part
  // of 80 in Manhattan (2026-12-28). list: [{ x, y, r }]. Returns how far to move each, { dx, dy },
  // so none touch. The smaller of two moves more, and one with room does not move.
  function apart(list) {
    var p = list.map(function (c) { return { x: c.x, y: c.y, r: c.r }; });
    for (var round = 0, moved = true; moved && round < 300; round++) {
      moved = false;
      for (var i = 0; i < p.length; i++) for (var j = i + 1; j < p.length; j++) {
        var a = p[i], b = p[j], dx = b.x - a.x, dy = b.y - a.y, need = a.r + b.r + GAP, d = Math.sqrt(dx * dx + dy * dy);
        if (d >= need - 0.01) continue;
        if (!d) { dx = 0; dy = 1; }
        var push = (need - d + 0.05) / (d || 1), share = b.r * b.r / (a.r * a.r + b.r * b.r);
        a.x -= dx * push * share; a.y -= dy * push * share; b.x += dx * push * (1 - share); b.y += dy * push * (1 - share);
        moved = true;
      }
    }
    return p.map(function (c, i) { return { dx: Math.round((c.x - list[i].x) * 10) / 10, dy: Math.round((c.y - list[i].y) * 10) / 10 }; });
  }
  return { merge: merge, apart: apart, words: words, radius: radius, MIN: MIN };
});
