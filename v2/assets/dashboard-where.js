/* dashboard-where.js: the market dashboard's map colors, its one-line key, the
   nearby ZIP list and the comparison (2026-12-23, step 8 of
   docs/dashboard-rework.md). Loads after dashboard-v3.js, which hands over the
   score on screen through window.ppDash. The rules for colors, order and wording
   are in map-results.js. Nothing here writes data or changes a score.

   Two kinds of result, never mixed up: "stored" ones come from the monthly run
   (zip_market_scores) and carry its date; "live" ones come from market-score.js
   now. A live one always wins, in the list and on the map. */
(function () {
'use strict';
var D = window.ppDash, R = window.MapResults;
if (!D || !R) return;
var el = D.el;
function $(id) { return document.getElementById(id); }
function pad(z) { return String(z).padStart(5, '0'); }
function signal(ms) { return AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined; }
function sbGet(path) {
  return fetch(SUPABASE_URL + '/rest/v1/' + path, { headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY }, signal: signal(9000) })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
}
function milesBetween(a, b, c, d) {
  var r = Math.PI / 180, x = Math.sin((c - a) * r / 2), y = Math.sin((d - b) * r / 2);
  return 2 * 3958.8 * Math.asin(Math.sqrt(x * x + Math.cos(a * r) * Math.cos(c * r) * y * y));
}
function spec() { var n = D.now(); return n.h ? n.h.specialty : null; }

/* ---------- live answers: one per ZIP, all specialties at once -------------- */
var live = {}, asked = {}, busy = 0, queue = [];     // zip -> answer; zip -> 'loading' | 'failed'
function keep(d) { if (d && d !== 'loading' && d.available && d.model && Array.isArray(d.model.specialties)) live[d.zip] = d; }
function score(zip) {
  if (live[zip] || asked[zip] === 'loading') return;
  asked[zip] = 'loading'; queue.push(zip); pump();
}
// Two at a time: each one makes the server read a whole area.
function pump() {
  while (busy < 2 && queue.length) (function (zip) {
    busy++;
    var s = spec(), npi = D.npi();
    fetch('/.netlify/functions/market-score?zip=' + zip + (s ? '&specialty=' + encodeURIComponent(s) : '') + (npi ? '&npi=' + npi : ''), { signal: signal(24000) })
      .then(function (r) { return r.json(); })
      .then(function (d) { keep(d); if (live[zip]) delete asked[zip]; else asked[zip] = 'failed'; }, function () { asked[zip] = 'failed'; })
      .then(function () { busy--; D.repaint(); refresh(); updatePopup(); pump(); });
  })(queue.shift());
}
function liveRow(zip, s) { return live[zip] ? R.fromLive(live[zip], s) : null; }
function rowOf(zip) { var s = spec(); return s ? liveRow(zip, s) || (store.spec === s && store.rows[zip]) || null : null; }

/* ---------- place names: the city most of a ZIP's listings give -------------- */
var names = {}, nameBusy = {};
function nameOf(zip) { return names[zip] || ''; }
// A name already asked for (by the hover) is waited for, not skipped: a quick click
// opened a card that never got its place name.
function wantNames(zips) {
  return Promise.all(zips.filter(function (z) { return names[z] === undefined; }).map(function (z) {
    return nameBusy[z] || (nameBusy[z] = sbGet('clinics?zip=in.(' + z + ',' + parseInt(z, 10) + ')&select=city&limit=20').then(function (rows) {
      var n = {}, best = '';
      rows.forEach(function (r) { var c = String(r.city || '').trim().toLowerCase(); if (!c) return; n[c] = (n[c] || 0) + 1; if (!best || n[c] > n[best]) best = c; });
      names[z] = best ? D.titleWord(best) : '';
    }, function () { /* no name shown; asked again next time */ }).then(function () { delete nameBusy[z]; }));
  }));
}

/* ---------- stored results for the part of the map in view -------------------- */
var store = { spec: null, rows: {}, boxes: [], state: '', cut: false };    // state: '' | loading | failed | wide
var COLS = 'zip,state,lat,lng,score,archetype,patient_need,viability,access,access_per_1k,national_per_1k,access_basis,clinicians,nearest_competitor_mi,pay_yield_pct,run_date';
function near(s, b) {
  return sbGet('zip_market_scores?specialty=eq.' + encodeURIComponent(s) + '&lat=gte.' + b.s.toFixed(4) + '&lat=lte.' + b.n.toFixed(4) + '&lng=gte.' + b.w.toFixed(4) + '&lng=lte.' + b.e.toFixed(4) +
    '&select=' + COLS + '&order=zip&limit=1000').then(function (rows) { rows.forEach(function (x) { x.specialty = s; x.zip = pad(x.zip); }); return rows; });
}
function view(p) { var b = map.getBounds().pad(p || 0); return { s: b.getSouth(), n: b.getNorth(), w: b.getWest(), e: b.getEast() }; }
function inside(a, b) { return a.s >= b.s && a.n <= b.n && a.w >= b.w && a.e <= b.e; }
function loadView() {
  var s = spec();
  if (store.spec !== s) store = { spec: s, rows: {}, boxes: [], state: '', cut: false };
  if (!s || !mapShowing() || store.state === 'failed') return;
  var v = view();
  if (v.n - v.s > 4 || v.e - v.w > 6) { store.state = 'wide'; return; }
  if (store.state === 'loading') return;
  if (store.boxes.some(function (b) { return inside(v, b); })) { store.state = ''; return; }
  var me = store, box = view(0.4);
  me.state = 'loading';
  near(s, box).then(function (rows) {
    if (store !== me) return;
    rows.forEach(function (x) { me.rows[x.zip] = x; });
    me.boxes.push(box); me.state = ''; me.cut = rows.length >= 1000;
    outlineStates(rows);
  }, function () { if (store === me) me.state = 'failed'; }).then(function () { if (store === me) refresh(); });
}
// A ZIP across a state line needs that state's outlines to be colored.
function outlineStates(rows) {
  var v = view(), seen = {};
  rows.forEach(function (x) { if (x.lat >= v.s && x.lat <= v.n && x.lng >= v.w && x.lng <= v.e) seen[x.state] = 1; });
  Object.keys(seen).forEach(function (st) { if (STATE_FILES[st] && !loadedStates.has(st) && zipGeoJSONLayer) loadState(st); });
}

/* ---------- what the ZIPs are colored by ------------------------------------- */
var N = function (v) { var n = Number(v); return isFinite(n) ? n : 0; };
var pct = function (v) { return v.toFixed(1) + '%'; };
var MODES = {
  result: { label: 'Result' },
  p65: { label: 'Residents 65 and over', fmt: pct, of: function (r) {
    var t = (r.age_male || []).map(function (v, i) { return N(v) + N((r.age_female || [])[i]); }), sum = function (a) { return a.reduce(function (x, y) { return x + y; }, 0); };
    return sum(t) ? sum(t.slice(13)) / sum(t) * 100 : null; } },
  unins: { label: 'Uninsured', fmt: pct, of: function (r) { return r.ins_universe != null && r.ins_uninsured != null && N(r.ins_universe) > 0 ? N(r.ins_uninsured) / N(r.ins_universe) * 100 : null; } },
  // Fixed dollar bands (2026-11-24, the user's choice): the same color means the
  // same income in every city.
  income: { label: 'Household income', fmt: function (v) { return v >= 250000 ? '$250k or more' : '$' + Math.round(v / 1000) + 'k'; },
    breaks: [50000, 75000, 100000, 150000, 200000, 250000], bands: ['Under $50k', '$50k', '$75k', '$100k', '$150k', '$200k', '$250k or more'],
    of: function (r) { return r.median_hh_income != null ? Math.min(N(r.median_hh_income), 250001) : null; } },
  // The Census's top income band is $200,000 or more (income_bands[15]).
  rich: { label: 'Households earning $200k or more', fmt: pct, breaks: [5, 10, 20, 30, 40], bands: ['Under 5%', '5%', '10%', '20%', '30%', '40% or more'],
    of: function (r) { var b = r.income_bands || []; if (b.length !== 16) return null; var t = b.reduce(function (a, x) { return a + N(x); }, 0); return t ? N(b[15]) / t * 100 : null; } },
  density: { label: 'Listings per 10,000 residents', fmt: function (v) { return v.toFixed(v < 10 ? 1 : 0); }, of: null },
  none: { label: 'No color' }
};
// Light to dark, one hue.
var PAL5 = ['#E9EDFF', '#CAD3FF', '#A3B3FF', '#6F85F5', '#1D2F9E'], PAL7 = ['#F2F4FF', '#D5DCFF', '#B4C1FF', '#8A9DFA', '#5C74F2', '#3650DE', '#182887'];
function palette(n) { return n > 5 ? PAL7.slice(7 - n) : PAL5.slice(5 - n); }

// Each place has its own color. A choice in Map options holds until another
// place is opened, or another part of Area facts.
var picked = null, section = 'result';
// No color until one is asked for (2026-12-27): the providers come first. Where
// compares ZIPs, so it starts with their results.
function auto() { return curPlace === 'where' ? 'result' : curPlace === 'facts' && section !== 'result' ? section : 'none'; }
function mode() { return picked || auto(); }
// Area facts: the part being read, where a color for it exists.
var PARTS = [['dm-pyr', 'p65'], ['dm-cov-card', 'unins'], ['dm-inc', 'income'], ['dm-econ', 'income'], ['dm-zip-card', 'result']];
function readSection() {
  var was = section, box = $('place-facts');
  section = 'result';
  if (lastFacts === 'demographics' && $('acs-body') && !$('acs-detail').hidden) {
    var r = box.getBoundingClientRect(), line = r.top + r.height * 0.45;
    PARTS.forEach(function (p) {
      var c = $(p[0]); c = c && (c.closest('.dm-card') || c);
      if (c && c.offsetParent && !c.closest('details:not([open])') && c.getBoundingClientRect().top <= line) section = p[1];
    });
  }
  if (section !== was) { refresh(); }
}
var scrollT = null;
$('place-facts').addEventListener('scroll', function () { if (scrollT) return; scrollT = setTimeout(function () { scrollT = null; if (curPlace === 'facts') readSection(); }, 150); }, { passive: true });

// Opening a fold brings its cards into view without a scroll. toggle does not bubble.
$('place-facts').addEventListener('toggle', function () { if (curPlace === 'facts') readSection(); }, true);

var figures = { mode: '', values: {}, cuts: [], bands: [], note: '', seq: 0 };
function loadFigures(m) {
  var M = MODES[m], mine = ++figures.seq, zips = zipsInView(), need = zips.filter(function (z) { return !acsRowCache.has(z); }), jobs = [], failed = 0;
  if (figures.mode !== m) { figures.mode = m; figures.values = {}; figures.cuts = []; figures.bands = []; }
  if (!zips.length) return;
  if (need.length) figures.note = 'Loading…';
  for (var i = 0; i < need.length; i += 100) jobs.push(need.slice(i, i + 100));
  Promise.all(jobs.map(function (g) {
    return sbGet('census_acs_zcta?zip=in.(' + g.join(',') + ')&select=*').then(function (list) {
      var got = {}; list.forEach(function (x) { got[pad(x.zip)] = x; });
      g.forEach(function (z) { acsRowCache.set(z, got[z] || null); });
    }, function () { failed += g.length; });
  })).then(function () {
    if (mine !== figures.seq) return;
    var per = {}, vals = {};
    if (m === 'density') currentlyVisiblePractices.forEach(function (p) { var z = pad(String(p['ZIP Code'] || '').trim().split('-')[0]); per[z] = (per[z] || 0) + 1; });
    if (m === 'density' && bigTally) Object.keys(bigTally.per).forEach(function (z) { per[z] = bigTally.per[z]; });
    zips.forEach(function (z) {
      var r = acsRowCache.get(z); if (!r) return;
      // Listings are loaded only for the searched and added ZIPs, so density is shown only there.
      var v = m === 'density' ? (isLoaded(z) && N(r.pop_total) >= 200 ? (per[z] || 0) / N(r.pop_total) * 10000 : null) : M.of(r);
      if (v != null && isFinite(v)) vals[z] = v;
    });
    var a = Object.keys(vals).map(function (z) { return vals[z]; }).sort(function (x, y) { return x - y; }), cuts = [], bands;
    figures.values = vals; figures.note = failed ? 'Some Census figures did not load.' : '';
    if (!a.length) { figures.cuts = []; figures.bands = []; figures.note = failed ? 'Census figures did not load.' : 'No ZIP here has this figure.'; }
    else if (M.breaks) { cuts = M.breaks.map(function (c) { return c - 1e-9; }); bands = M.bands; }
    else {
      for (var i = 1; i < 5; i++) { var c = a[Math.floor(a.length * i / 5)]; if (c > a[0] && c < a[a.length - 1] && (!cuts.length || c > cuts[cuts.length - 1])) cuts.push(c); }
      var edge = [a[0]].concat(cuts, [a[a.length - 1]]);
      bands = edge.length === 2 && edge[0] === edge[1] ? [M.fmt(edge[0])] : edge.slice(1).map(function (hi, k) { return M.fmt(edge[k]) + ' to ' + M.fmt(hi); });
    }
    if (a.length) { figures.cuts = cuts; figures.bands = bands; }
    restyle(); drawKey();
  });
}
function bandOf(v) { var i = 0; while (i < figures.cuts.length && v > figures.cuts[i]) i++; return i; }
function isLoaded(z) { return zipsWithClinics.has(z) || zipsWithClinics.has(String(Number(z))) || neighborZipSet.has(z); }
function eachZip(fn) { if (zipGeoJSONLayer) zipGeoJSONLayer.eachLayer(function (l) { fn(pad(l.feature.properties.ZCTA5CE10), l); }); }
function zipsInView() {
  var b = map.getBounds(), out = [];
  eachZip(function (z, l) { if (out.length < 800 && b.intersects(l.getBounds()) && !strayAreaZips.has(z)) out.push(z); });
  return out;
}
// The group a ZIP is colored in, or null when its result has not loaded.
function groupAt(z) {
  if (!spec()) return null;
  var r = rowOf(z);
  if (r) return R.groupOf(r);
  var l = layers()[z];
  if (!l) return null;
  var c = l.getBounds().getCenter();
  return store.boxes.some(function (b) { return c.lat >= b.s && c.lat <= b.n && c.lng >= b.w && c.lng <= b.e; }) && !store.cut ? 'nodata' : null;
}
window.ppZipShade = function (z) {
  var m = mode();
  if (m === 'none') return null;
  if (m === 'result') {
    var g = R.BY[groupAt(z)];
    return g ? { fillColor: g.color, fillOpacity: g.opacity, color: g.key === 'nodata' ? '#8A979D' : '#FFFFFF', weight: g.key === 'nodata' ? 0.7 : 1, dashArray: g.key === 'nodata' ? '3 3' : null } : null;
  }
  return figures.mode === m && figures.values[z] != null && figures.bands.length ? { fillColor: palette(figures.bands.length)[bandOf(figures.values[z])], fillOpacity: 0.6 } : null;
};
function restyle() { restyleZips(); }

/* ---------- drawing it all, a moment after anything changed ------------------- */
var refreshT = null;
function refresh() { clearTimeout(refreshT); refreshT = setTimeout(draw, 60); }
function draw() {
  var m = mode(), sel = $('zip-shade');
  if (sel.value !== m) sel.value = m;
  $('map').classList.toggle('quiet', m !== 'none' && !(m === 'result' && !spec()));
  loadView();   // the tip on a ZIP names its result whatever the color
  if (m !== 'result' && m !== 'none' && mapShowing()) loadFigures(m);
  restyle(); outlineHome(); drawKey();
}
map.on('moveend', refresh);

// The searched ZIP: a dark line on a white one, above every color.
map.createPane('home').style.zIndex = 450; map.getPane('home').style.pointerEvents = 'none';
map.createPane('hot').style.zIndex = 440; map.getPane('hot').style.pointerEvents = 'none';
var homeLine = null, homeKey = '', index = { n: -1, map: {} };
function layers() {
  var n = zipGeoJSONLayer ? zipGeoJSONLayer.getLayers().length : 0;
  if (index.n !== n) { index = { n: n, map: {} }; eachZip(function (z, l) { index.map[z] = l; }); }
  return index.map;
}
function outlineHome() {
  var zip = D.now().zip, l = zip && layers()[zip], key = l ? zip + '|' + L.stamp(l) : '';
  if (key === homeKey) return;
  homeKey = key;
  if (homeLine) { map.removeLayer(homeLine); homeLine = null; }
  if (l) homeLine = L.layerGroup([[7, '#FFFFFF'], [3.5, '#14232A']].map(function (x) {
    return L.geoJSON(l.feature, { pane: 'home', interactive: false, style: { color: x[1], weight: x[0], fill: false, className: 'home-line' } });
  })).addTo(map);
}
window.ppOutlines = function () { index.n = -1; homeKey = '?'; drawHot(); refresh(); };

function drawKey() {
  var box = $('map-legend'), m = mode(), s = spec(), items = [], note = '', retry = null, head = '';
  if (m === 'none') { head = bigTally ? 'A circle adds up the ZIPs under it. Its ring has the colors of their provider groups.' : 'Each dot is an address, in the color of its provider group.'; }
  else if (m === 'result') {
    if (!s) head = D.now().loading ? 'Loading the results…' : 'Choose a place and a specialty to color ZIPs by result.';
    else {
      var used = {}, rows = [];
      zipsInView().forEach(function (z) { var g = groupAt(z), r = store.rows[z]; if (g) used[g] = 1; if (r && !live[z]) rows.push(r); });
      R.GROUPS.forEach(function (g) { if (used[g.key]) items.push([tint(g.color, g.opacity), g.word, g.key === 'nodata']); });
      head = s;
      var when = R.runDates(rows);
      if (store.state === 'failed') { note = 'The results did not load.'; retry = function () { store.state = ''; refresh(); }; }
      else if (store.state === 'wide') note = 'Zoom in to color more ZIPs.';
      else if (store.state === 'loading') note = 'Loading…';
      else note = when ? 'Results run ' + when + (live[D.now().zip] ? '. ' + D.now().zip + ' is scored now.' : '.') : '';
      if (store.cut) note += ' Zoom in to see every ZIP.';
    }
  } else {
    var M = MODES[m], n = figures.bands.length, seen = {};
    head = M.label;
    if (figures.mode === m) {
      zipsInView().forEach(function (z) { if (figures.values[z] != null) seen[bandOf(figures.values[z])] = 1; });
      figures.bands.forEach(function (b, i) { if (seen[i]) items.push([tint(palette(n)[i], 0.6), b]); });
      note = figures.note || (m === 'density' ? 'Counts the listings on the map now.' : 'Census, 5-year figures.');
      if (/did not load/.test(note)) retry = function () { refresh(); };
    }
  }
  while (box.firstChild) box.removeChild(box.firstChild);
  if (head) box.appendChild(el('b', {}, head));
  items.forEach(function (x) { var sw = el('i', { class: 'lg-sw' + (x[2] ? ' none' : ''), 'aria-hidden': 'true' }); sw.style.background = x[0]; box.appendChild(el('span', { class: 'lg-item' }, sw, x[1])); });
  if (note) box.appendChild(el('span', { class: 'lg-when' }, note));
  if (retry) box.appendChild(el('button', { type: 'button', class: 'rp-link', onclick: retry }, 'Try again'));
}

/* ---------- a ZIP in words: pointer, tap, and the card it opens --------------- */
function runOf(row) { return 'the ' + R.runDates([row]).replace(/, \d{4}$/, '') + ' run'; }
function zipWords(z) {
  var s = spec(), r = rowOf(z), m = mode(), out = z + (nameOf(z) ? ' ' + nameOf(z) : '');
  if (s) out += ': ' + (r ? R.wordsFor(r) + (r.live ? '' : ' (' + runOf(r) + ')') : groupAt(z) === 'nodata' ? 'Not enough data' : 'result not loaded');
  if (m !== 'result' && m !== 'none' && figures.mode === m && figures.values[z] != null) out += '. ' + MODES[m].label + ': ' + MODES[m].fmt(figures.values[z]);
  return out;
}
var tip = null, tipZip = null;
// A tap sends a pretend hover first. Changing the page then can cost the click, so
// a finger only highlights once its tap has opened the card.
var finger = false;
['pointerdown', 'pointermove'].forEach(function (t) { document.addEventListener(t, function (e) { finger = e.pointerType === 'touch'; }, true); });
window.ppZipHot = function (zip, layer) {
  if (finger) return;
  heat(zip);
  tipZip = zip;
  if (tip) { map.removeLayer(tip); tip = null; }
  if (!zip || L.Browser.mobile || !D.now().zip) return;
  tip = L.tooltip({ direction: 'top', opacity: 1, className: 'zip-tip' }).setLatLng(layer.getBounds().getCenter()).setContent(el('span', {}, zipWords(zip))).addTo(map);
  var mine = tip;
  if (!nameOf(zip)) wantNames([zip]).then(function () { if (tipZip === zip && tip === mine) mine.setContent(el('span', {}, zipWords(zip))); });
};
// The highlight is its own line on top, and the mouse passes through it. It must
// never move or replace the ZIP's own shape: until 2026-12-23 it brought the shape
// to the front, and a press at that moment lost its click.
var hotLine = null;
function drawHot() {
  if (hotLine) { map.removeLayer(hotLine); hotLine = null; }
  var l = hotZip && layers()[hotZip];
  if (l) hotLine = L.geoJSON(l.feature, { pane: 'hot', interactive: false, style: { color: '#14232A', weight: 2.5, fill: false, className: 'hot-line' } }).addTo(map);
}
function heat(zip) {
  if (hotZip === zip) return;
  hotZip = zip;
  drawHot();
  document.querySelectorAll('.nb-row').forEach(function (r) { r.classList.toggle('hot', r.dataset.zip === zip); });
}

var popup = null, popZip = null;
window.ppZipClick = function (zip, at) {
  if (finger) heat(zip);
  popZip = zip;
  wantNames([zip]).then(function () { if (popZip === zip) updatePopup(); });
  var r = rowOf(zip);
  if (r && !r.live && R.isOpening(R.groupOf(r))) score(zip);
  popup = L.popup({ className: 'zip-pop', maxWidth: 260 }).setLatLng(at).setContent(popupBody(zip)).openOn(map);
};
map.on('popupclose', function (e) { if (e.popup === popup) { popup = null; popZip = null; } });
function updatePopup() { if (popup && popZip) popup.setContent(popupBody(popZip)); }
function popupBody(zip) {
  var s = spec(), r = rowOf(zip), g = s ? groupAt(zip) : null, home = D.now().zip === zip, how = '';
  if (r) how = r.live ? 'Scored now.' : 'From ' + runOf(r) + (asked[zip] === 'loading' ? '. Checking it now…' : asked[zip] === 'failed' ? '. It could not be checked now.' : '.');
  return el('div', { class: 'zp' },
    el('b', { class: 'zp-h' }, zip + (nameOf(zip) ? ' ' + nameOf(zip) : '')),
    s ? el('p', {}, s + ': ', el('b', {}, r ? R.wordsFor(r) : g === 'nodata' ? 'Not enough data' : 'result not loaded')) : el('p', {}, 'Choose a specialty to see its result.'),
    r ? el('p', { class: 'wi-note' }, R.reasonFor(r) + ' ' + how) : null,
    el('div', { class: 'zp-go' },
      home && curPlace === 'answer' ? el('p', { class: 'wi-note' }, 'This is the ZIP the answer is about.')
        : el('button', { type: 'button', class: 'ins-btn', onclick: function () { seeAnswer(zip); } }, 'See this ZIP’s answer'),
      s && curPlace === 'where' ? el('button', { type: 'button', class: 'ins-btn quiet', onclick: function () { if (picks.indexOf(zip) < 0) pick(zip); map.closePopup(); } }, picks.indexOf(zip) < 0 ? 'Compare' : 'Chosen to compare') : null));
}
// Already on the map (a city search, an added ring): narrow to it. Otherwise load it.
function seeAnswer(zip) {
  map.closePopup();
  if (D.now().zip !== zip) {
    if (isLoaded(zip)) { lockZip(zip); if (D.now().zip !== zip) D.scoreZip(zip); }
    else omniSearch(zip);
  }
  switchTab('insights');
}

/* ---------- nearby ZIPs, beside the map in Where ------------------------------- */
var near0 = null, radius = 25, shown = 10, allow = 6, openRows = {}, more1 = {}, picks = [], lastKey = '';
function loadNearby(zip, s) {
  var key = zip + '|' + s + '|' + radius;
  if (near0 && near0.key === key) return;            // an error waits for Try again
  if (lastKey.split('|').slice(0, 2).join('|') !== zip + '|' + s) { shown = 10; openRows = {}; }
  lastKey = key; allow = 6;
  var me = near0 = { key: key, status: 'loading', rows: [] };
  sbGet('zip_market_scores?zip=eq.' + zip + '&select=lat,lng&limit=1')
    .then(function (r) { return r[0] || sbGet('zip_geo?zip=eq.' + zip + '&select=lat,lon&limit=1').then(function (g) { return g[0] ? { lat: g[0].lat, lng: g[0].lon } : null; }); })
    .then(function (c) {
      if (!c) return [];
      me.at = c;
      var a = radius / 69, o = radius / (69 * Math.cos(c.lat * Math.PI / 180));
      return near(s, { s: c.lat - a, n: c.lat + a, w: c.lng - o, e: c.lng + o }).then(function (rows) {
        me.cut = rows.length >= 1000;
        return rows.map(function (x) { x.mi = milesBetween(c.lat, c.lng, x.lat, x.lng); return x; }).filter(function (x) { return x.mi <= radius; });
      });
    })
    .then(function (rows) { if (near0 !== me) return; me.status = 'ok'; me.rows = rows; me.fresh = true; D.repaint(); }, function () { if (near0 === me) { me.status = 'error'; D.repaint(); } });
}
function oneMore(zip, s) {
  var k = zip + '|' + s, me = more1[k] = { status: 'loading' };
  D.repaint();
  fetch('/.netlify/functions/market-score?zip=' + zip + '&specialty=' + encodeURIComponent(s) + '&add=1', { signal: signal(24000) }).then(function (r) { return r.json(); }).then(function (d) {
    var x = d && d.model && d.model.scenario;
    if (x) { me.status = 'ok'; me.text = x.before.score + ' to ' + x.after.score; } else me.status = 'failed';
  }, function () { me.status = 'failed'; }).then(D.repaint);
}
// Swatches are as light as the ZIPs they stand for.
function tint(c, o) { var n = parseInt(c.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + o + ')'; }
function swatch(g) { var i = el('i', { class: 'lg-sw' + (g === 'nodata' ? ' none' : ''), 'aria-hidden': 'true' }); i.style.background = tint(R.BY[g].color, R.BY[g].opacity); return i; }
function facts(r, s) {
  var k = r.zip + '|' + s, m = more1[k], of = function (v, t) { return v == null ? 'not known' : v + (t || ''); };
  return [['Score', of(r.score, ' of 100')], ['Patients need care here', of(r.patient_need, ' of 100')], ['A practice can make it here', of(r.viability, ' of 100')],
    ['Clinicians per 1,000 adults', of(r.access_per_1k, r.national_per_1k != null ? ', US ' + r.national_per_1k : '') + (r.access_basis === 'e2sfca' && r.access_per_1k != null ? ' (by drive time)' : '')],
    ['Nearest one now', r.nearest_competitor_mi == null ? 'none nearby' : r.nearest_competitor_mi + (r.nearest_competitor_mi === 1 ? ' mile' : ' miles')],
    ['What coverage pays', r.pay_yield_pct == null ? 'not known' : 'higher than ' + Math.round(r.pay_yield_pct) + '% of ZIPs in the state'],
    ['Score with 1 more clinician', !m ? el('button', { type: 'button', class: 'rp-link', 'aria-label': 'Work out the score for ' + r.zip + ' with 1 more clinician', onclick: function () { oneMore(r.zip, s); } }, 'Work it out') : m.status === 'loading' ? 'Scoring…' : m.status === 'failed' ? 'could not be scored' : m.text]];
}
function rowEl(x, s) {
  var r = x.row, z = x.zip, open = !!openRows[z], id = 'nb-' + z, wait = R.unchecked(x), result, why;
  if (wait) {
    // A stored opening nobody has checked: say so, and do not name it as one.
    result = x.state === 'loading' ? 'Checking now…' : x.state === 'failed' ? 'Could not be checked' : 'Not checked yet';
    why = 'Stood out in ' + runOf(r) + '. ';
  } else { result = R.wordsFor(r); why = R.reasonFor(r); }
  var li = el('li', { class: 'nb-row' + (hotZip === z ? ' hot' : ''), 'data-zip': z },
    el('div', { class: 'nb-top' },
      el('button', { type: 'button', class: 'nb-zip', 'aria-label': 'See the answer for ' + z + ' ' + nameOf(z), onclick: function () { seeAnswer(z); } }, el('b', {}, z), nameOf(z) ? ' ' + nameOf(z) : ''),
      el('span', { class: 'nb-mi' }, x.mi == null ? (r.score == null ? '' : 'Score ' + r.score) : x.mi.toFixed(x.mi < 10 ? 1 : 0) + ' miles')),
    el('p', { class: 'nb-res' }, wait ? null : swatch(x.group), el('b', {}, result)),
    el('p', { class: 'nb-why' }, why, x.state === 'failed' || x.state === 'todo' ? el('button', { type: 'button', class: 'rp-link', 'aria-label': 'Check ' + z + ' now', onclick: function () { delete asked[z]; score(z); D.repaint(); } }, 'Check it now') : null),
    el('div', { class: 'nb-ctl' },
      el('button', { type: 'button', class: 'rp-link', 'aria-expanded': String(open), 'aria-controls': id, 'aria-label': 'Details for ' + z, onclick: function () { openRows[z] = !open; D.repaint(); } }, open ? 'Hide details' : 'Details'),
      compareBox(z)),
    open ? el('dl', { class: 'nb-facts', id: id }, facts(r, s).map(function (f) { return el('div', {}, el('dt', {}, f[0]), el('dd', {}, f[1])); }),
      el('div', { class: 'nb-src' }, r.live ? 'Scored now.' : 'From ' + runOf(r) + '. Opening its answer scores it now.')) : null);
  li.addEventListener('mouseenter', function () { heat(z); }); li.addEventListener('mouseleave', function () { heat(null); });
  li.addEventListener('focusin', function () { heat(z); }); li.addEventListener('focusout', function () { heat(null); });
  return li;
}
function compareBox(z) {
  return el('label', { class: 'nb-cmp' }, el('input', { type: 'checkbox', 'aria-label': 'Compare ' + z, checked: picks.indexOf(z) >= 0, onchange: function () { pick(z); } }), 'Compare');
}
// At most two. A third takes the place of the first.
function pick(z) {
  var i = picks.indexOf(z);
  if (i >= 0) picks.splice(i, 1); else { picks.push(z); if (picks.length > 2) picks.shift(); }
  picks.forEach(function (p) { if (asked[p] === 'failed') delete asked[p]; score(p); });
  wantNames(picks).then(D.repaint);
  D.repaint();
}
function paint(p) {
  var n = D.now(), d = n.d, h = n.h, card = function () { return el('div', { class: 'ins-card' }, Array.prototype.slice.call(arguments)); };
  if (!d) {
    p.appendChild(card(el('p', { style: 'margin:0' }, n.loading ? 'Loading nearby ZIPs…' : n.search.state === 'failed' ? 'This place did not load. ' + n.search.msg : n.search.state === 'none' ? (/is not a US state/.test(n.search.msg) ? n.search.msg : 'No listings found for ' + n.search.q + '.')
      : n.scored ? 'Nearby ZIPs are ranked once this ZIP has a score. See Answer for why it has none.' : 'Choose a place to see the ZIPs near it.')));
    return;
  }
  keep(d);
  var here = nameOf(d.zip) || D.cityOf(d.zip), s = h && h.specialty, mine = h && R.fromLive(d, s);
  p.appendChild(el('div', { class: 'ins-card wh-now' },
    el('div', {}, el('div', { class: 'ins-eyebrow' }, d.zip + (here ? ' ' + here : '') + (d.state ? ', ' + d.state : '')),
      el('p', { class: 'nb-res' }, h ? swatch(R.groupOf(mine)) : null, el('b', {}, h ? R.wordsFor(mine) : 'No specialty chosen'), h ? ' for ' + MarketModel.lowerName(s) : '')),
    el('div', { class: 'wh-act' }, el('button', { type: 'button', class: 'ins-btn', onclick: function () { switchTab('insights'); } }, 'See the answer'), h ? compareBox(d.zip) : null)));
  if (!h) { p.appendChild(card(el('p', { style: 'margin:0' }, 'Choose a specialty to see how the ZIPs nearby compare. '), el('div', { class: 'ins-actions' }, el('button', { type: 'button', class: 'ins-btn', onclick: D.chooseSpec }, 'Choose a specialty')))); return; }
  if (picks.length) p.appendChild(compareCard(s));
  p.appendChild(nearbyCard(d, s));
  if (!picks.length) p.appendChild(compareCard(s));
}
/* The whole city, county or state that was searched (2026-12-28), from the saved monthly run. */
var whole = false, area0 = null;
function loadWhole(w, s) {
  var key = s + '|' + w.name + '|' + w.zips.join();
  if (area0 && area0.key === key) return;
  var me = area0 = { key: key, status: 'loading', rows: [] }, groups = [];
  shown = 10; openRows = {};
  for (var i = 0; i < w.zips.length; i += 100) groups.push(w.zips.slice(i, i + 100));
  ListingCounts.run(groups, function (g) {
    return sbGet('zip_market_scores?specialty=eq.' + encodeURIComponent(s) + '&zip=in.(' + g.join(',') + ')&select=' + COLS + '&order=zip&limit=1000').then(function (rows) { rows.forEach(function (x) { x.specialty = s; x.zip = pad(x.zip); me.rows.push(x); }); });
  }).then(function () { if (area0 !== me) return; me.status = 'ok'; me.fresh = true; D.repaint(); }, function () { if (area0 === me) { me.status = 'error'; D.repaint(); } });
}
function wholeCard(w, s, sel) {
  loadWhole(w, s);
  var a = area0, card = el('div', { class: 'ins-card nb whole' }, el('div', { class: 'nb-head' }, el('h2', { tabindex: '-1', id: 'nb-whole' }, 'Best ZIPs in ' + w.name), sel));
  var note = function (t, b) { card.appendChild(el('p', { class: 'nb-sum', role: 'status' }, t, b)); return card; };
  if (a.status === 'loading') return note('Loading the saved results for ' + w.name + '…');
  if (a.status === 'error') return note('The saved results did not load. ', el('button', { type: 'button', class: 'rp-link', onclick: function () { area0 = null; D.repaint(); } }, 'Try again'));
  if (!a.rows.length) return note('No saved results for ' + w.name + ' yet. They are run once a month for every ZIP with at least 1,000 adults.');
  var state = {}; a.rows.forEach(function (r) { state[r.zip] = liveRow(r.zip, s); });
  var list = R.best(a.rows, state), top = list.slice(0, shown), ran = R.runDates(a.rows);
  note(R.bestSummary(R.best(a.rows), s, w.name, ran, w.zips.length));
  card.appendChild(el('ol', { class: 'nb-list' }, top.map(function (x) { return rowEl(x, s); })));
  if (list.length > shown) card.appendChild(el('button', { type: 'button', class: 'ins-btn quiet', onclick: function () { shown += 10; D.repaint(); } }, 'Show ' + Math.min(10, list.length - shown) + ' more of ' + list.length.toLocaleString()));
  card.appendChild(el('p', { class: 'wi-note' }, 'Openings first, then the highest score. Saved results from ' + ran + '. Each covers one ZIP and the ZIPs around it, so neighbors share much of their score. Open a ZIP to score it again now.'));
  var need = top.map(function (x) { return x.zip; }).filter(function (z) { return names[z] === undefined && !nameBusy[z]; });
  if (need.length) wantNames(need).then(D.repaint);
  if (a.fresh && curPlace === 'where') { a.fresh = false; setTimeout(function () { var f = lastFit; if (!f || asFitted(f)) fitMap(top.map(function (x) { var r = a.rows.filter(function (y) { return y.zip === x.zip; })[0]; return [r.lat, r.lng]; }), { maxZoom: 12 }); }, 0); }
  return card;
}
function nearbyCard(d, s) {
  var wide = D.wide();
  if (!wide) whole = false;
  if (!whole) loadNearby(d.zip, s);
  var w = near0, sel = el('select', { 'aria-label': 'How far to look', id: 'nb-miles', class: 'ins-spec' }, [10, 25, 50].map(function (m) { return el('option', { value: String(m) }, 'Within ' + m + ' miles'); }));
  if (wide) sel.appendChild(el('option', { value: 'all' }, 'All of ' + wide.name));
  sel.value = whole ? 'all' : String(radius);
  sel.addEventListener('change', function () { whole = sel.value === 'all'; shown = 10; if (whole) { D.repaint(); return; } radius = +sel.value; near0 = null; D.repaint(); });
  if (whole) return wholeCard(wide, s, sel);
  var card = el('div', { class: 'ins-card nb' }, el('div', { class: 'nb-head' }, el('h2', {}, 'Nearby ZIPs'), sel));
  var note = function (t, b) { card.appendChild(el('p', { class: 'nb-sum', role: 'status' }, t, b)); return card; };
  if (w.status === 'loading') return note('Loading nearby ZIPs…');
  if (w.status === 'error') return note('The nearby ZIPs did not load. ', el('button', { type: 'button', class: 'rp-link', onclick: function () { near0 = null; D.repaint(); } }, 'Try again'));
  if (!w.rows.length) return note('Results are not stored for this area yet. They are run once a month for every ZIP with at least 1,000 adults.');
  var state = {}, list;
  var build = function () { w.rows.forEach(function (r) { state[r.zip] = liveRow(r.zip, s) || asked[r.zip] || null; }); return R.nearby(w.rows, state, d.zip); };
  list = build();
  // Check stored openings now, a few at a time, before naming any of them.
  if (curPlace === 'where') {
    var tried = w.rows.filter(function (r) { return r.zip !== d.zip && R.isOpening(R.groupOf(r)) && (live[r.zip] || asked[r.zip]); }).length;
    list.filter(function (x) { return x.state === 'todo'; }).slice(0, Math.max(0, allow - tried)).forEach(function (x) { score(x.zip); });
    list = build();
  }
  var run = R.runDates(w.rows), todo = list.filter(function (x) { return x.state === 'todo'; }).length, top = list.slice(0, shown);
  note(R.summary(list, s, radius, run.replace(/, \d{4}$/, '') + ' run'));
  if (todo && busy + queue.length === 0) card.appendChild(el('button', { type: 'button', class: 'ins-btn quiet', onclick: function () { allow += 6; D.repaint(); } }, 'Check ' + Math.min(6, todo) + ' more now'));
  card.appendChild(el('ol', { class: 'nb-list' }, top.map(function (x) { return rowEl(x, s); })));
  if (list.length > shown) card.appendChild(el('button', { type: 'button', class: 'ins-btn quiet', onclick: function () { shown += 10; D.repaint(); } }, 'Show ' + Math.min(10, list.length - shown) + ' more of ' + list.length));
  card.appendChild(el('p', { class: 'wi-note' }, 'Openings first, then the nearest. Results run ' + run + ', for ZIPs with at least 1,000 adults' + (w.cut ? '; this area has more than fit in one list' : '') + '. A ZIP is scored again now before it is called an opening here. One that became an opening since that run is not caught until you open it.'));
  var need = top.map(function (x) { return x.zip; }).concat(d.zip).filter(function (z) { return names[z] === undefined && !nameBusy[z]; });
  if (need.length) wantNames(need).then(D.repaint);
  if (w.fresh && curPlace === 'where') { w.fresh = false; setTimeout(function () { frame(top, w.at); }, 0); }
  return card;
}
// Show the listed ZIPs on the map, unless the reader has moved it.
function frame(top, at) {
  var f = lastFit;
  if (!at || (f && !asFitted(f))) return;
  fitMap(top.map(function (x) { var r = near0.rows.filter(function (y) { return y.zip === x.zip; })[0]; return [r.lat, r.lng]; }).concat([[at.lat - 0.05, at.lng - 0.06], [at.lat + 0.05, at.lng + 0.06]]), { maxZoom: 11 });
}

/* ---------- two ZIPs side by side ----------------------------------------------- */
function compareCard(s) {
  var input = el('input', { class: 'rp-input', id: 'cmp-zip', inputmode: 'numeric', maxlength: '5', placeholder: 'Any ZIP', 'aria-label': 'Add a ZIP to compare' });
  var add = el('button', { type: 'button', class: 'ins-btn quiet', onclick: function () { var z = input.value.trim(); if (!/^\d{5}$/.test(z) || picks.indexOf(z) >= 0) { input.focus(); return; } input.value = ''; pick(z); } }, 'Add');
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter') add.click(); });
  var card = el('div', { class: 'ins-card cmp', id: 'cmp' }, el('h2', {}, 'Compare two ZIPs')), field = el('div', { class: 'wi-btns' }, input, add);
  if (picks.length < 2) {
    card.appendChild(el('p', { class: 'nb-sum', role: 'status' }, picks.length ? picks[0] + ' is chosen. Pick one more: tick Compare in the list, click a ZIP on the map, or type it.' : 'Tick Compare on two ZIPs in the list, click them on the map, or type them.'));
    card.appendChild(field);
  }
  if (!picks.length) return card;
  if (picks.length === 2) {
    var L2 = picks.map(function (z) { return liveRow(z, s); }), bad = picks.filter(function (z, i) { return !L2[i] && asked[z] !== 'loading'; });
    if (bad.length) card.appendChild(el('p', { class: 'nb-sum', role: 'status' }, bad.join(' and ') + ' could not be scored. ', el('button', { type: 'button', class: 'rp-link', onclick: function () { bad.forEach(function (z) { delete asked[z]; score(z); }); D.repaint(); } }, 'Try again')));
    else if (!L2[0] || !L2[1]) card.appendChild(el('p', { class: 'nb-sum', role: 'status' }, 'Scoring ' + picks.join(' and ') + '. This can take up to 20 seconds…'));
    else {
      var full = picks.map(function (z) { return live[z]; }), h = full.map(function (d) { return d.model.specialties.filter(function (x) { return x.specialty === s; })[0]; });
      var F = L2.map(function (r) { return facts(r, s).slice(0, 6); }), cover = function (d) { var c = d.catchment; return c ? (c.zip_count > 1 ? c.zip_count + ' ZIPs within ' + c.furthest_miles + ' miles' : 'this ZIP alone') : 'not known'; };
      var rows = [['Result', L2.map(function (r) { return R.wordsFor(r); })], ['Why', L2.map(R.reasonFor)]]
        .concat(F[0].map(function (f, i) { return [f[0], [f[1], F[1][i][1]]]; }))
        .concat([['Clinicians listed', L2.map(function (r) { return r.clinicians == null ? 'not known' : r.clinicians.toLocaleString(); })], ['How complete the data is', h.map(function (x) { return x.confidence; })], ['Area covered', full.map(cover)]]);
      card.appendChild(el('table', { class: 'ins-ptable cmp-t' }, el('caption', { class: 'sr-only' }, s + ' in ' + picks.join(' and ')),
        el('thead', {}, el('tr', {}, el('td', {}), picks.map(function (z) { return el('th', { scope: 'col' }, z, nameOf(z) ? el('span', {}, nameOf(z)) : null); }))),
        el('tbody', {}, rows.map(function (r) { return el('tr', {}, el('th', { scope: 'row' }, r[0]), r[1].map(function (v) { return el('td', {}, v == null ? 'not known' : v); })); }))));
      card.appendChild(el('p', { class: 'wi-note' }, 'Both scored now for ' + MarketModel.lowerName(s) + ', each over its own area.'));
    }
  }
  card.appendChild(el('div', { class: 'wi-btns' }, picks.map(function (z) { return el('button', { type: 'button', class: 'rp-link', 'aria-label': 'Remove ' + z + ' from the comparison', onclick: function () { pick(z); } }, 'Remove ' + z); })));
  return card;
}

/* ---------- Map options: color and circle ------------------------------------------ */
Object.keys(MODES).forEach(function (k) { $('zip-shade').appendChild(el('option', { value: k }, MODES[k].label)); });
$('zip-shade').addEventListener('change', function () { picked = this.value; refresh(); });

var own = false;                     // the circle's center: a point the reader chose, or the ZIP
function circleMiles() { var v = $('circle-size').value; return v === 'custom' ? parseFloat($('radiusInput').value) : v ? +v : 0; }
function homePoint() { var z = D.now().zip, l = z && layers()[z]; return l ? l.getBounds().getCenter() : near0 && near0.at && near0.key.indexOf(z + '|') === 0 ? L.latLng(near0.at.lat, near0.at.lng) : null; }
function applyCircle() {
  var m = circleMiles();
  $('circle-custom').hidden = $('circle-size').value !== 'custom';
  if (!$('circle-size').value) { own = false; if (searchCircle) clearCircle(); circleWords(); return; }
  if (!(m > 0)) { circleWords(); return; }
  var c = own && circleCenter ? circleCenter : homePoint();
  if (c) drawCircle(c, Math.min(m, 200)); else circleWords('Search a ZIP first, or choose a center on the map.');
}
function circleWords(t) {
  var z = D.now().zip;
  $('circle-where').textContent = t || (isPlacingCircle ? 'Click the map where the center should be. By keyboard: move the map with the arrow keys, then press Enter to use its middle.'
    : searchCircle ? 'Centered on ' + (own ? (areaInfo && areaInfo.ring ? 'the middle of your search' : 'the point you chose') : z) + '. Only listings already loaded are kept.' : z ? 'Around ' + z + ' unless you choose another center.' : 'Search a place first.');
  $('circleHomeBtn').hidden = !(searchCircle && own && z); $('circleHomeBtn').textContent = 'Center it on ' + z;
}
// A search drew the circle: the control shows its size.
window.ppRingDrawn = function (miles) {
  var s = $('circle-size'), v = String(miles);
  own = true;
  if (Array.prototype.some.call(s.options, function (o) { return o.value === v; })) s.value = v; else { s.value = 'custom'; $('radiusInput').value = v; }
  $('circle-custom').hidden = s.value !== 'custom';
  circleWords();
};
window.ppCircleChanged = function () {
  if (!searchCircle && !isPlacingCircle) { $('circle-size').value = ''; $('circle-custom').hidden = true; own = false; }
  circleWords();
};
$('circle-size').addEventListener('change', function () { applyCircle(); if (this.value === 'custom') $('radiusInput').focus(); });
$('radiusInput').addEventListener('change', applyCircle);
$('drawRadiusBtn').addEventListener('click', function () {
  if (isPlacingCircle) { showPlacing(false); circleWords(); return; }
  if (!(circleMiles() > 0)) $('circle-size').value = '5';
  $('circle-custom').hidden = $('circle-size').value !== 'custom';
  circleRadiusMiles = Math.min(circleMiles(), 200); own = true;
  showPlacing(true); circleWords();
  $('map').focus({ preventScroll: true });
});
$('circleHomeBtn').addEventListener('click', function () { own = false; applyCircle(); $('circle-size').focus(); });
$('map').addEventListener('keydown', function (e) { if (e.key === 'Escape' && isPlacingCircle) { showPlacing(false); own = !!searchCircle && own; circleWords(); $('drawRadiusBtn').focus(); } });

$('tax-dropdown-btn').addEventListener('click', function () { this.setAttribute('aria-expanded', String($('tax-dropdown-list').classList.contains('open'))); });

/* ---------- hand-over ---------------------------------------------------------------- */
window.ppKeepHome = function () { var p = homePoint(); if (!p) return; var q = map.latLngToContainerPoint(p), a = freeMapArea(); if (q.x < a.l || q.x > a.r || q.y < a.t || q.y > a.b) centerMap(p, map.getZoom()); };
var lastSpec = null, lastHome = null;
window.ppWhere = {
  paint: paint, nameOf: nameOf,
  // "See the best ZIPs in Queens" on the Answer opens the list on the whole place.
  whole: function (on) { whole = on; shown = 10; if (area0) area0.fresh = true; },
  changed: function () {
    var n = D.now(), s = n.h ? n.h.specialty : null;
    if (n.d) keep(n.d);
    if (s !== lastSpec || n.zip !== lastHome) { if (n.zip !== lastHome) { picks = []; picked = null; } lastSpec = s; lastHome = n.zip; circleWords(); updatePopup(); refresh(); }
    else if (n.d && !drawnLive[n.zip + s]) { drawnLive[n.zip + s] = 1; refresh(); }
  },
  placeOpened: function (name) { if (map.closePopup) map.closePopup(); if (name === 'facts') readSection(); if (name === 'where') D.repaint(); refresh(); }
};
var drawnLive = {};
// The listings on the map changed (a search, a filter): the density color counts them.
var groupsDone = window.onGroupingCounts;
window.onGroupingCounts = function () { if (groupsDone) groupsDone.apply(this, arguments); if (mode() === 'density') refresh(); };
var baseTab = window.switchTab;
window.switchTab = function () { var r = baseTab.apply(this, arguments); if (curPlace === 'facts') readSection(); return r; };
D.repaint(); circleWords(); refresh();
// A phone shows one place at a time: with nothing searched yet, start on the map (2026-12-27).
if (!location.hash && !WIDE_MAP.matches) switchTab('where', true);
})();
