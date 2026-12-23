/* map-fit.js: the part of the dashboard map that no panel covers (2026-12-23).
 *
 * The panel, Filters, the map key and the Ask bar float over the map, so a
 * zoom that used the whole map could put the only result behind the panel.
 * free() cuts each box off the side that leaves the most room; padding() turns
 * what is left into the padding Leaflet's fitBounds takes.
 * Dual-exported: window.MapFit in the browser, module.exports under Node.
 */
(function (root) {
  'use strict';
  var MIN_W = 140, MIN_H = 120;   // a smaller strip than this is no use to fit into
  function area(a) { return Math.max(0, a.r - a.l) * Math.max(0, a.b - a.t); }

  // boxes: [{ l, t, r, b }] in map pixels. Returns the clear rectangle.
  function free(w, h, boxes) {
    var a = { l: 0, t: 0, r: w, b: h };
    (boxes || []).slice().sort(function (x, y) { return area(y) - area(x); }).forEach(function (x) {
      if (x.l >= a.r || x.r <= a.l || x.t >= a.b || x.b <= a.t) return;
      var best = null;
      [{ l: x.r, t: a.t, r: a.r, b: a.b }, { l: a.l, t: a.t, r: x.l, b: a.b },
        { l: a.l, t: x.b, r: a.r, b: a.b }, { l: a.l, t: a.t, r: a.r, b: x.t }].forEach(function (c) {
        if (c.r - c.l >= MIN_W && c.b - c.t >= MIN_H && (!best || area(c) > area(best))) best = c;
      });
      if (best) a = best;         // nothing usable left: leave this box out
    });
    return a;
  }

  // size: the map's { x, y }; a: what free() returned.
  function padding(size, a) {
    var px = Math.min(30, (a.r - a.l) * 0.15), py = Math.min(30, (a.b - a.t) * 0.15);
    return { paddingTopLeft: [Math.round(a.l + px), Math.round(a.t + py)], paddingBottomRight: [Math.round(size.x - a.r + px), Math.round(size.y - a.b + py)] };
  }

  var api = { free: free, padding: padding };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MapFit = api;
})(typeof window !== 'undefined' ? window : this);
