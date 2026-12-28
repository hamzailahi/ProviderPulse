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

  // The middle of a city's pins and how far out still counts as the city: four times
  // the distance that holds nine pins in ten, and never under 50 miles. A pin beyond
  // that is almost always a listing plotted in the wrong place (two Houston listings sit
  // in the Northeast, which zoomed the map out to the whole country, 2026-12-27).
  function miles(a, b) {
    var r = Math.PI / 180, x = Math.pow(Math.sin((b[0] - a[0]) * r / 2), 2) + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.pow(Math.sin((b[1] - a[1]) * r / 2), 2);
    return 7917.6 * Math.asin(Math.min(1, Math.sqrt(x)));
  }
  function middle(pts) {
    if (!pts.length) return null;
    var mid = function (i) { var v = pts.map(function (p) { return p[i]; }).sort(function (a, b) { return a - b; }); return v[v.length >> 1]; };
    var at = [mid(0), mid(1)], d = pts.map(function (p) { return miles(at, p); }).sort(function (a, b) { return a - b; });
    return { at: at, miles: Math.max(50, 4 * d[Math.floor((d.length - 1) * 0.9)]) };
  }
  function near(area, p) { return miles(area.at, p) <= area.miles; }

  // The points holding this share of the listings, the ones nearest their middle first.
  // list: [{ at, n }]. Null when there is nothing to leave out.
  function bulk(list, share) {
    if (list.length < 4) return null;
    var total = list.reduce(function (t, x) { return t + x.n; }, 0), half = function (i) {
      var s = list.slice().sort(function (a, b) { return a.at[i] - b.at[i]; }), run = 0;
      for (var k = 0; k < s.length; k++) { run += s[k].n; if (run >= total / 2) return s[k].at[i]; }
      return s[s.length - 1].at[i];
    }, mid = [half(0), half(1)], run = 0;
    return list.slice().sort(function (a, b) { return miles(mid, a.at) - miles(mid, b.at); }).filter(function (x) { var keep = run < total * share; run += x.n; return keep; }).map(function (x) { return x.at; });
  }

  var api = { bulk: bulk, free: free, padding: padding, middle: middle, near: near };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MapFit = api;
})(typeof window !== 'undefined' ? window : this);
