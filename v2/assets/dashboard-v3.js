/* ---------- Load progress over the map (UX plan 0.10, 2026-12-14) ----------
   Loaders write their progress to #dbStatus ("Loaded 4,200 providers...").
   That line is 10px under the search box, so a long city or state load looked
   frozen. This mirrors it onto the map with the elapsed time while it ends in
   "..." (the same rule live-dashboard-audit uses for "still working"), and
   after 10 seconds says that big areas take longer. No loader changes. */
(function () {
  function init() {
    var st = document.getElementById('dbStatus');
    var host = document.getElementById('map-notes') || document.getElementById('map-container');
    if (!st || !host || document.getElementById('load-progress')) return;
    var box = document.createElement('div');
    box.id = 'load-progress'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); box.hidden = true;
    var line = document.createElement('div'), hint = document.createElement('div');
    hint.style.cssText = 'font-size:12px;color:#4D5D64;margin-top:2px';
    box.appendChild(line); box.appendChild(hint);
    host.insertBefore(box, host.firstChild);
    var started = 0, timer = null;
    function paint() {
      var text = (st.textContent || '').trim();
      var busy = /(\.\.\.|…)$/.test(text);
      if (!busy) { box.hidden = true; started = 0; if (timer) { clearInterval(timer); timer = null; } return; }
      if (!started) started = Date.now();
      if (!timer) timer = setInterval(paint, 1000);
      var secs = Math.round((Date.now() - started) / 1000);
      line.textContent = text.replace(/(\.\.\.|…)$/, '') + (secs >= 2 ? ' · ' + secs + 's' : '');
      hint.textContent = secs >= 10 ? 'Large areas can take up to a minute. Searching a single ZIP is faster.' : '';
      hint.hidden = !hint.textContent;
      box.hidden = false;
    }
    new MutationObserver(paint).observe(st, { childList: true, characterData: true, subtree: true });
    paint();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

/* ============================================================================
   dashboard-v3.js: the market dashboard's insight layer (index.html, served
   at /dashboard, the provider portal's Market tab).

   Loaded after index.html's main script and built on its globals (map,
   taxonomies, selectedTaxonomies, groupedData, zipDemographics, renderMap,
   switchTab, applyNavigatorTaxonomyFilter, authHeaders ...).
   It adds, rather than rewrites:

     - One dashboard (the My market / Explore switch was merged 2026-10-20).
       A provider's dashboard opens on their own ZIP and specialty, any area
       can be searched from it, and every finding is read against them
       wherever they look; "My market" beside the search goes back home.
       Accounts with no provider listing (STAFF_EMAILS, for client demos)
       get the same dashboard without the personal parts.
     - The Answer place (2026-12-23, docs/dashboard-rework.md): the result in
       plain words, three reasons, how sure we are, and closed folds for the
       rest. The words come from answer-words.js. Where, Area facts, and Ask
       and reports hold everything else; dashboard-ui.js opens the four places.
     - A readable map: a legend for the specialty-group colours, map options
       that open on demand, and zoom controls clear of both.

   Values from the API are placed with textContent, never innerHTML.
   ============================================================================ */
(function () {
'use strict';

function el(tag, attrs) {
  var n = document.createElement(tag), k, v;
  attrs = attrs || {};
  for (k in attrs) {
    v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  (function add(list) {
    list.forEach(function (c) {
      if (c == null || c === false) return;
      if (Array.isArray(c)) return add(c);
      n.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
    });
  })(Array.prototype.slice.call(arguments, 2));
  return n;
}
function $(id) { return document.getElementById(id); }

// Same word-boundary rule as everywhere else in the product.
function taxNorm(s) { return String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim(); }
function taxMatches(stored, terms) {
  var nt = ' ' + taxNorm(stored);
  for (var i = 0; i < terms.length; i++) if (nt.indexOf(' ' + taxNorm(terms[i])) !== -1) return true;
  return false;
}
// The model's notes say "catchment"; the screen says what it is.
function plain(t) { return String(t == null ? '' : t).replace(/\bcatchment( area)?\b/gi, 'area covered'); }
function fmtN(n) { return n == null ? '--' : Number(n).toLocaleString(); }

/* ---------- session ------------------------------------------------------- */
var session = null;
try { session = JSON.parse(sessionStorage.getItem('pp.session.v1') || localStorage.getItem('pp.session.v1') || 'null'); } catch (e) {}
var isProviderAcct = !!(session && session.role === 'provider');
try { localStorage.removeItem('pp.dash.mode'); } catch (e) {}   // the retired mode switch's memory
var profile = null;           // provider_profiles row, once loaded (providers only)
var mySpec = null;            // {label, terms}
// True while a provider's profile is loading and the dashboard is about to
// open on their ZIP; the Answer and the map cover say so.
var homePending = isProviderAcct;
function homeZip() { var z = String((profile && profile.zip) || ''); return /^\d{5}$/.test(z) ? z : null; }
function homeHash() { return '#zip=' + homeZip() + (mySpec ? '&tax=' + encodeURIComponent(mySpec.terms.join(',')) : ''); }

function specFor(desc) {
  desc = String(desc || '').trim();
  if (!desc) return null;
  var head = desc.split(',')[0].trim(), tail = (desc.split(',')[1] || '').trim();
  var probes = [desc, head, tail ? tail + ' ' + head : ''].filter(Boolean);
  for (var i = 0; i < SPECIALTIES.length; i++) {
    var terms = SPECIALTIES[i][1].split(',');
    for (var j = 0; j < probes.length; j++) if (taxMatches(probes[j], terms)) return { label: SPECIALTIES[i][0], terms: terms };
  }
  return { label: desc, terms: [head] };
}

(function signOut() {
  var b = $('sign-out');
  if (!b) return;
  b.addEventListener('click', function () {
    b.disabled = true;
    // The stored session, refreshed if it is about to expire: the one read when the page
    // opened may be out of date. This browser is signed out even if the server is slow.
    var server = authHeaders().then(function (h) { return h.Authorization ? fetch('/.netlify/functions/auth-logout', { method: 'POST', headers: h, keepalive: true }) : null; }).catch(function () {});
    Promise.race([server, new Promise(function (r) { setTimeout(r, 5000); })]).then(function () {
      ['pp.session.v1', 'pp.patient.v1'].forEach(function (k) { [sessionStorage, localStorage].forEach(function (s) { try { s.removeItem(k); } catch (e) {} }); });
      location.replace('/signin');
    });
  });
})();

/* ---------- 1. back to my market ------------------------------------------ */
var homeBtn = null;
(function homeButton() {
  var form = $('ctx-form');
  // Staff demo accounts have no portal to go back to.
  if (!isProviderAcct) { var b = $('back-portal'); if (b) b.hidden = true; return; }
  if (!form) return;
  // Hidden until the profile names a ZIP. Setting the hash adds a history
  // entry, so Back returns to the area searched before. Already home, the
  // hash is cleared without an event first so the click still reloads it.
  homeBtn = el('button', { type: 'button', id: 'home-switch', hidden: '', title: 'Your ZIP and specialty', onclick: function () {
    if (!homeZip()) return;
    var i = $('addressInput'); if (i) i.value = homeZip();
    var sel = $('specialty-select');
    if (sel) sel.value = mySpec && Array.prototype.some.call(sel.options, function (o) { return o.value === mySpec.label; }) ? mySpec.label : '';
    focusSpec = null;
    if (location.hash.replace(/&place=[a-z]+/, '') === homeHash()) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    }
    location.hash = homeHash();
  } }, 'My market');
  form.querySelector('.ctx-fields').appendChild(homeBtn);
})();

/* ---------- 2. map options, and the one specialty picker ------------------- */
(function filters() {
  var rail = $('filter-rail'), mapBox = $('map-container');
  if (!rail || !mapBox) return;
  // The panel opens beside the map, or under it on a narrow one, and the map
  // shrinks to make room. So it never covers a ZIP and cannot run off the screen.
  function setOpen(open) {
    resizeMapKeepingView(function () { $('map-dock').classList.toggle('opts', open); rail.classList.toggle('open', open); });
    toggle.setAttribute('aria-expanded', String(open));
    toggle.classList.toggle('on', open);
    if (window.ppKeepHome) window.ppKeepHome();
  }
  var toggle = el('button', { type: 'button', id: 'filters-toggle', 'aria-expanded': 'false', 'aria-controls': 'filter-rail', onclick: function () { setOpen(!rail.classList.contains('open')); } }, 'Map options');
  rail.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); toggle.focus(); } });
  rail.insertBefore(el('button', { type: 'button', class: 'opt-close', 'aria-label': 'Close map options', onclick: function () { setOpen(false); toggle.focus(); } }, '×'), rail.firstChild);
  mapBox.insertBefore(toggle, mapBox.firstChild);
  // `map` is a script-level `let` in index.html, so it is not on window.
  if (typeof map !== 'undefined' && map.zoomControl) map.zoomControl.setPosition('bottomright');

  // Specialty picker: 33 plain-language specialties instead of hundreds of
  // NPPES codes. It drives the same selectedTaxonomies the raw list does.
  // It sits beside the place, above all four places, and is the only one.
  var sel = el('select', { id: 'specialty-select' },
    el('option', { value: '' }, 'All specialties'),
    SPECIALTIES.map(function (s) { return el('option', { value: s[0] }, s[0]); }));
  sel.addEventListener('change', function () { applySpecialty(sel.value); });
  $('ctx-spec').appendChild(sel);

  // The load status ("Loaded 216 clinics") becomes a small notice at the top of
  // the map: visible where the result appears, without crowding the top bar.
  var status = $('dbStatus');
  if (status) { status.setAttribute('role', 'status'); status.classList.add('omni-status'); ($('map-notes') || mapBox).appendChild(status); }
})();

// Every new search rebuilds the map with every taxonomy selected, which left
// the specialty picker naming one specialty over a map showing all of them.
// Re-apply the picker after each load, so a provider's own specialty (or any
// specialty chosen) follows them from area to area. Neighbor rings do not go
// through processData and keep their selection as before.
// Anonymous product counters (UX plan 3.1, assets/track.js): names only.
function track(kind, name) { try { if (window.Track) window.Track[kind]('dashboard', name); } catch (e) { /* never breaks the dashboard */ } }
(function countUse() {
  if (window.Track) window.Track.view('dashboard');
  var baseTab = window.switchTab;
  if (typeof baseTab !== 'function') return;
  var TAB_STEP = { insights: 'insights_open', procedures: 'procedures_open' };
  window.switchTab = function (tab) {
    if (TAB_STEP[tab]) track('step', TAB_STEP[tab]);
    return baseTab.apply(this, arguments);
  };
})();
(function keepSpecialty() {
  var base = window.processData;
  if (typeof base !== 'function') return;
  window.processData = function () {
    track('step', 'search_run');
    searchDone();
    // Nothing asked for is everyone (2026-12-28): the last search's types stayed, "29 of 401 selected".
    if (!types && !($('specialty-select') || {}).value) specialtyCodeSet = null;
    var r = base.apply(this, arguments);
    Promise.resolve(r).then(function () {
      var sel = $('specialty-select');
      if (types) applyTypes(); else if (sel && sel.value) applySpecialty(sel.value, true);
      rememberArea(true);
      // An area with no population row never reaches renderVerdict, which left the
      // last area's score on screen, or none (72327, 2026-12-23). One ZIP is scored
      // anyway: the server reads its own figures and says when it cannot.
      if (!scoredThis) {
        var one = /^\d{5}$/.test(loadedQ) ? loadedQ : zipsWithClinics.size === 1 ? [...zipsWithClinics][0] : null;
        anchorNote = '';
        if (one && one === lastZip && lastScore) { areaHome = { zip: one, note: '' }; paintInsights(); } else if (one) scoreZip(one); else { lastScore = null; lastZip = null; paintInsights(); }
      }
    });
    return r;
  };
})();

// The address follows the search (2026-10-20): after each search, and when
// the specialty changes, the hash becomes #q=<what was searched>&spec=<label>,
// which index.html's deep-link handler reopens. A new area is a new history
// entry, so Back returns to the previous one (its hashchange re-runs the
// search, which then finds the hash already right); a specialty change
// replaces the entry. replaceState / pushState fire no hashchange, so writing
// never triggers a search. After a search, a #zip= link for the same ZIP is
// left alone: it already reopens this area, with the navigator's pins and a
// provider's home specialty.
function rememberArea(afterSearch) {
  var inp = $('dbSearchInput'), sel = $('specialty-select');
  var q = inp ? String(inp.value || '').trim() : '';
  if (!q || q.length > 200) return;
  var h = location.hash || '';
  var cur = /^#(q|zip)=/.test(h) ? new URLSearchParams(h.slice(1)) : null;
  if (afterSearch && h.indexOf('#zip=') === 0 && cur.get('zip') === q) return;
  var p = new URLSearchParams();
  p.set('q', q);
  if (sel && sel.value) p.set('spec', sel.value);
  if (types) p.set('type', types.codes.join(','));
  if ((types || sel && sel.value) && !window.ppEveryone) p.set('only', '1');
  if (curPlace && curPlace !== 'answer') p.set('place', curPlace);
  var next = '#' + p.toString();
  if (next === h) return;
  var sameArea = cur && (cur.get('q') === q || cur.get('zip') === q);
  try { history[sameArea ? 'replaceState' : 'pushState'](null, '', location.pathname + location.search + next); } catch (e) {}
}

// The link also carries the place that is open (&place=where), so a reload or a
// shared link comes back to it. Answer is the default and is left out, except on
// a link that would open Where by itself. The rest of the link is not rewritten.
window.ppPlaceOpened = function (name) {
  var h = location.hash || '';
  if (/^#(q|zip)=/.test(h)) {
    var bare = h.replace(/&place=[a-z]*/, ''), next = name === 'answer' && linkPlace(bare) === 'answer' ? bare : bare + '&place=' + name;
    if (next !== h) try { history.replaceState(null, '', location.pathname + location.search + next); } catch (e) {}
  }
  if (window.ppWhere) window.ppWhere.placeOpened(name);
};

// One specialty for the whole page (2026-12-23). The picker, the answer, the
// ranked list, Reports, Ask AI and a link's #spec= all set it through here, and
// all read it back, so none can name a different one. Until then a pick in the
// right panel set focusSpec alone and left Filters, the map and the link behind.
var specListeners = [];
function onSpecialty(fn) { specListeners.push(fn); }
onSpecialty(function () { if (typeof procForSpecialty === 'function') procForSpecialty(sharedSpec()); });
function tellSpecialty() { specListeners.forEach(function (f) { try { f(); } catch (e) { console.error('specialty listener', e); } }); }
// What somebody picked, or null.
function chosenSpec() { var sel = $('specialty-select'); return focusSpec || (sel && sel.value) || null; }
// What the page is showing: the pick, else the practice's own specialty. Null when
// nobody chose one: no page may then name a specialty by itself (2026-12-28).
function sharedSpec() {
  var c = chosenSpec();
  if (c) return c;
  var M = lastScore && lastScore.model && lastScore.model.specialties && lastScore.model.specialties.length ? lastScore.model : null;
  var h = M && pickHeadline(M);
  return (h && h.specialty) || (mySpec && mySpec.label) || null;
}
function hasOption(sel, v) { return !!sel && Array.prototype.some.call(sel.options, function (o) { return o.value === v; }); }
// For the deep links in dashboard-ui.js, which run outside this file's scope.
window.ppSpecialty = {
  chosen: chosenSpec,
  // Set before a search, which then applies it; an unknown name means All.
  preset: function (label, codes) {
    var sel = $('specialty-select');
    types = codes && codes.length ? { codes: codes, name: AskBox.nameOf(codes) } : null;
    label = hasOption(sel, label) ? label : '';
    if (sel) sel.value = label;
    focusSpec = label || null;
  },
  apply: function (label) { types = null; applySpecialty(label, true); },     // quiet: an old link keeps its own address
  // The exact types a typed search asked for ("kids dentists"): { codes, name }, or null.
  types: function () { return types; },
  // What a typed search asked for, on the place already loaded.
  set: function (label, codes) {
    this.preset(label, codes);
    window.ppEveryone = !label && !types;
    if (types) applyTypes(); else applySpecialty(label, true);
    tellSpecialty();
    if (loadedQ) rememberArea(false);
  },
  // A #zip= link stays: it carries the care navigator's picks.
  remember: function () { if (loadedQ && location.hash.indexOf('#zip=') !== 0) rememberArea(false); },
  forTerms: function (terms) {
    var key = function (a) { return a.map(function (t) { return t.trim().toLowerCase(); }).sort().join('|'); }, want = key(terms);
    var s = SPECIALTIES.filter(function (x) { return key(x[1].split(',')) === want; })[0];
    return s ? s[0] : '';
  },
  medicaidNames: function (label) { return medicaidNamesFor(label); }
};

// Narrower than a specialty: the map shows these codes alone, and the answer is the specialty's.
var types = null;
function applyTypes() {
  applyNavigatorTaxonomyFilter([types.name], types.codes, typeWords(types.name));
  paintInsights();
}
function typeWords(n) { return MarketModel.lowerName(n); }
document.addEventListener('change', function (e) {
  if (!types || !(/tax-chk/.test(e.target.className) || e.target.id === 'chk-all')) return;
  types = null; setTimeout(function () { rememberArea(false); }, 0);
}, true);

function applySpecialty(label, quiet) {
  label = label || '';
  if (!quiet) types = null;
  focusSpec = label || null;       // the Answer follows the picker
  if (!quiet) window.ppEveryone = !label;   // a person asked for it, wherever they did, so the map shows it
  var sel = $('specialty-select');
  if (sel && sel.value !== label) sel.value = label;
  if (!quiet && typeof taxonomies !== 'undefined' && taxonomies.size) rememberArea(false);
  if (typeof taxonomies !== 'undefined' && taxonomies.size) filterMap(label);
  paintInsights();
  tellSpecialty();
}
function filterMap(label) {
  if (!label) {
    specialtyCodeSet = null;
    selectedTaxonomies = new Set(taxonomies);
    document.querySelectorAll('.tax-chk').forEach(function (c) { c.checked = true; });
    var all = $('chk-all'); if (all) all.checked = true;
    if (typeof updateDropdownLabel === 'function') updateDropdownLabel();
    if (typeof updateLegend === 'function') updateLegend();
    renderMap();
    if ($('dbStatus')) sayCount('every', partLoaded);
    return;
  }
  var s = null;
  for (var i = 0; i < SPECIALTIES.length; i++) if (SPECIALTIES[i][0] === label) s = SPECIALTIES[i];
  var terms = s ? s[1].split(',') : [label];
  // By NUCC code (the reviewed table); a label that is not a specialty matches by name.
  applyNavigatorTaxonomyFilter(terms, window.TaxonomyMap ? TaxonomyMap.codesFor(label) : [], s ? MarketModel.lowerName(label) : 'matching');
}

function extraPinWords(n) {
  return (n === 1 ? '1 extra pin is' : n.toLocaleString() + ' extra pins are') + ' on the map now: an extra office of a claimed practice, or a provider the care navigator suggested. ' +
    (n === 1 ? 'It is' : 'They are') + ' not counted in the note on the map or in the numbered circles.';
}

/* ---------- 3. legend ----------------------------------------------------- */
// Map options, More options: the official groupings (window.MAP_GROUPINGS, built
// in dashboard-map.js from assets/taxonomy-map.js), individuals first, each with a
// checkbox and the number of listings in view, and what the symbols mean.
// renderMap calls onGroupingCounts; unchecking calls setGroupingVisible.
(function groupsAndSymbols() {
  var groups = $('opt-groups'), symbols = $('opt-symbols');
  if (!groups || !symbols) return;
  symbols.appendChild(el('details', { class: 'lg-symbols' },
      el('summary', null, 'What the symbols mean'),
      el('div', { class: 'lg-row' }, el('i', { class: 'lg-line home' }), 'The ZIP the answer is about'),
      el('div', { class: 'lg-row' }, el('i', { class: 'lg-cluster' }, '12'), 'How many addresses are close together, not how many listings: one address can have several. Click to zoom in'),
      el('div', { class: 'lg-row' }, el('i', { class: 'lg-dot', style: 'background:#42545C' }), 'One address, or the middle of a ZIP for listings whose exact address is not shown. Grey while ZIPs have a color, otherwise the color of its provider group'),
      el('div', { class: 'lg-row', title: 'The practice claimed this listing and its NPI was checked against the federal NPPES registry.' }, el('i', { class: 'lg-dot ring' }), 'Verified by ProviderPulse (claimed by the practice)'),
      el('div', { class: 'lg-row' }, el('i', { class: 'lg-dot', style: 'background:#fff;box-shadow:0 0 0 2.5px #f0883e' }), 'Suggested by the care navigator'),
      // drawLocationPins (dashboard-ui.js): addresses a claimed practice gave us,
      // drawn for every specialty. The hollow ring had no entry until 2026-12-23.
      el('div', { class: 'lg-row' }, el('i', { class: 'lg-pin' }), 'Claimed practice, extra address checked by ProviderPulse (shown for every specialty)'),
      el('div', { class: 'lg-row' }, el('i', { class: 'lg-pin open' }), 'Claimed practice, at an address it gave us that the federal registry has not confirmed (shown for every specialty)'),
      el('div', { class: 'lg-row', id: 'lg-extra', hidden: '' }),
      el('div', { class: 'lg-row' }, el('i', { class: 'lg-line ring' }), 'A ZIP you added'),
      el('div', { class: 'lg-row' }, el('i', { class: 'lg-line circle' }), 'Your circle, and the ZIPs it touches'),
      el('div', { class: 'lg-row' }, el('i', { class: 'lg-line county' }), 'County line')));

  // Claimed practices' extra offices and the navigator's picks are on the map but not
  // among the listings counted (addExtraPin in dashboard-ui.js), so say so.
  window.onExtraPins = function (n) {
    var row = $('lg-extra'); if (!row) return;
    row.hidden = !n;
    row.textContent = n ? extraPinWords(n) : '';
  };

  // Each section lists its largest groupings first and shows the top LG_TOP;
  // the rest sit behind "Show N more" (remembered per section while the page
  // is open). An unchecked grouping always shows, so it can be checked again.
  // Everyday names; the registry's own name is in the tooltip.
  var PLAIN_GROUP = {
    'Allopathic & Osteopathic Physicians': 'Physicians', 'Behavioral Health & Social Service Providers': 'Mental health and social work', 'Chiropractic Providers': 'Chiropractors',
    'Dental Providers': 'Dental', 'Dietary & Nutritional Service Providers': 'Dietitians', 'Emergency Medical Service Providers': 'Emergency crews', 'Eye and Vision Services Providers': 'Eye care',
    'Nursing Service Providers': 'Nurses', 'Nursing Service Related Providers': 'Aides and home support', 'Other Service Providers': 'Other services', 'Pharmacy Service Providers': 'Pharmacists',
    'Physician Assistants & Advanced Practice Nursing Providers': 'PAs and nurse practitioners', 'Podiatric Medicine & Surgery Service Providers': 'Podiatrists',
    'Respiratory, Developmental, Rehabilitative and Restorative Service Providers': 'Physical therapy and rehab', 'Speech, Language and Hearing Service Providers': 'Speech and hearing',
    'Technologists, Technicians & Other Technical Service Providers': 'Technicians', 'Ambulatory Health Care Facilities': 'Clinics and centers', 'Nursing & Custodial Care Facilities': 'Nursing homes',
    'Suppliers': 'Pharmacies and suppliers', 'Transportation Services': 'Transport', 'Agencies': 'Home health and agencies', 'Residential Treatment Facilities': 'Residential treatment'
  };
  // The same groups when the listing is an organization: a cardiology group practice carries a doctor's code.
  var PLAIN_ORG = {
    'Allopathic & Osteopathic Physicians': 'Physician practices', 'Behavioral Health & Social Service Providers': 'Mental health practices', 'Chiropractic Providers': 'Chiropractic practices', 'Dental Providers': 'Dental practices',
    'Dietary & Nutritional Service Providers': 'Nutrition practices', 'Emergency Medical Service Providers': 'Emergency services', 'Eye and Vision Services Providers': 'Eye care practices', 'Nursing Service Providers': 'Nursing services',
    'Nursing Service Related Providers': 'Aide and home support services', 'Pharmacy Service Providers': 'Pharmacist practices', 'Physician Assistants & Advanced Practice Nursing Providers': 'PA and nurse practitioner practices',
    'Podiatric Medicine & Surgery Service Providers': 'Podiatry practices', 'Respiratory, Developmental, Rehabilitative and Restorative Service Providers': 'Physical therapy and rehab practices',
    'Speech, Language and Hearing Service Providers': 'Speech and hearing practices', 'Technologists, Technicians & Other Technical Service Providers': 'Technical services'
  };
  function groupName(g) { return !g.individual && PLAIN_ORG[g.grouping] || PLAIN_GROUP[g.grouping] || g.grouping; }
  var LG_TOP = 5, expanded = {}, last = null;
  function section(title, list, counts, hidden) {
    var shown = list.filter(function (g) { return counts[g.key] || hidden.has(g.key); })
      .sort(function (a, b) { return (counts[b.key] || 0) - (counts[a.key] || 0); });
    if (!shown.length) return null;
    var extra = shown.length - LG_TOP, open = expanded[title];
    var visible = open || extra <= 1 ? shown : shown.filter(function (g, i) { return i < LG_TOP || hidden.has(g.key); });
    var more = extra > 1 ? el('button', { type: 'button', class: 'lg-more', 'aria-expanded': open ? 'true' : 'false', onclick: function () {
      expanded[title] = !open; if (last) window.onGroupingCounts.apply(null, last);
    } }, open ? 'Show fewer' : 'Show ' + (shown.length - visible.length) + ' more') : null;
    return el('div', { class: 'lg-sec' },
      el('div', { class: 'lg-sub' }, title),
      visible.map(function (g) {
        var id = 'lg-g-' + GROUPING_IDS(g.key);
        return el('label', { class: 'lg-row lg-check', for: id },
          el('input', { type: 'checkbox', id: id, checked: !hidden.has(g.key), onchange: function () {
            if (typeof window.setGroupingVisible === 'function') window.setGroupingVisible(g.key, this.checked);
          } }),
          el('i', { class: 'lg-dot' + (g.individual ? '' : ' org'), style: 'background:' + g.color }),
          el('span', { class: 'lg-name', title: 'Registry group: ' + g.grouping }, groupName(g)),
          el('span', { class: 'lg-count' }, (counts[g.key] || 0).toLocaleString()));
      }), more);
  }
  var ids = {}, nextId = 0;
  function GROUPING_IDS(key) { if (!(key in ids)) ids[key] = String(nextId++); return ids[key]; }

  window.onGroupingCounts = function (counts, unknown, hidden) {
    last = [counts, unknown, hidden];
    var all = window.MAP_GROUPINGS || [];
    while (groups.firstChild) groups.removeChild(groups.firstChild);
    var ind = section('Individuals', all.filter(function (g) { return g.individual; }), counts, hidden);
    var org = section('Organizations', all.filter(function (g) { return !g.individual; }), counts, hidden);
    if (ind) groups.appendChild(ind);
    if (org) groups.appendChild(org);
    if (!ind && !org) groups.appendChild(el('div', { class: 'lg-row lg-muted' }, 'Search an area to see its provider groups'));
    if (unknown > 0) {
      groups.appendChild(el('div', { class: 'lg-warn', role: 'status' },
        unknown.toLocaleString() + (unknown === 1 ? ' listing' : ' listings') + ' hidden: unknown specialty code'));
    }
    groups.appendChild(el('div', { class: 'lg-src' }, 'Groups are the federal registry\'s own. A person or an organization is what the NPI was issued to.'));
  };
  window.onGroupingCounts({}, 0, new Set());
})();

/* ---------- 4. the map before a search ------------------------------------ */
// Painted again once a provider's profile has loaded: if it gives no ZIP to
// open (or the profile is missing), the prompt replaces "Loading". Also while a
// search runs: the answer can be on screen before the map is, so the map says that
// it is still loading, or why it is empty (2026-12-26).
// The first sentence, and what to do. "St. Louis" is not the end of one.
function asked() { var m = /^(.*?\.) ((?:Add|Check|Search) .*)$/.exec(search.msg); return m ? [m[1], m[2]] : [search.msg, '']; }
function paintWelcome() {
  var w = $('welcome-overlay');
  if (!w) return;
  while (w.firstChild) w.removeChild(w.firstChild);
  var t = search && search.state === 'loading' ? ['Loading the map…', 'Finding the providers listed in ' + search.q + '.']
    : search && search.state === 'none' && ASKS.test(search.msg) ? asked()
    : search && search.state === 'none' ? ['Nothing to show on the map', 'We found no listings for ' + search.q + '.']
    : search && search.state === 'failed' ? ['The map did not load', 'We could not load the listings for ' + search.q + '. Try the search again.']
    : homePending ? ['Loading your market…', 'We are opening your practice ZIP.']
    : ['Choose a place to see its map', 'Search a ZIP, city, state or address above. The map shows every provider listed there.'];
  w.appendChild(el('h2', {}, t[0]));
  w.appendChild(el('p', {}, t[1]));
}
paintWelcome();

/* ---------- 5. the answer -------------------------------------------------- */
var insightsPanel = $('insights-panel'), lastScore = null, lastZip = null, anchorNote = '';
var dates = null;     // data-dates.json, for "source and date" on every figure; false when it did not load
if (window.DataDates) DataDates.load().then(function (d) { dates = (d && d.sources) || false; paintInsights(); }, function () { dates = false; paintInsights(); });

// Search progress and trouble. Loaders write only to #dbStatus, over the map, so
// a search that failed looked like nothing on any other place (2026-12-23).
// Answers that ask for a different search. They are not failures, and trying again never helps.
var ASKS = /is not a US state|^There are \d+ places called|^We can\u2019t search/;
var search = { q: '', state: '', msg: '' }, loadedQ = '', formOpen = false, typing = false, scoredThis = false;     // state: '' | loading | failed | none
function searchDone() { var box = $('addressInput'); if (box && search.q && document.activeElement !== box) box.value = search.q; scoredThis = false; areaHome = null; search.state = ''; loadedQ = search.q || loadedQ; formOpen = typing && document.activeElement === box; }   // never folds under someone typing
(function watchSearch() {
  var btn = $('dbSearchBtn'), st = $('dbStatus');
  if (!btn || !st) return;
  btn.addEventListener('click', function () {
    var q = String($('dbSearchInput').value || '').trim();
    if (!q) return;
    search = { q: q, state: 'loading', msg: '' };
    formOpen = false; homePending = false; showWords(true); paintWelcome();
    // A ZIP is scored at once. Until 2026-12-23 the answer waited for the map's
    // listings to load first, which it does not use.
    if (/^\d{5}$/.test(q)) { anchorNote = ''; scoreZip(q); } else paintInsights();
  });
  new MutationObserver(function () {
    if (search.state !== 'loading') return;
    var t = (st.textContent || '').trim(), line = $('an-load');
    if (/(\.\.\.|…)$/.test(t)) { if (line) line.textContent = t; return; }
    if (!t || /^(Loaded|Partly loaded)/.test(t)) return;
    search.msg = t; search.state = /^(No providers found|Enter )/.test(t) || ASKS.test(t) ? 'none' : 'failed';
    formOpen = true;
    paintWelcome();
    paintInsights();
  }).observe(st, { childList: true, characterData: true, subtree: true });
})();

// renderDashboard() calls renderVerdict(zip) whenever the panel's area
// changes. For a single ZIP that is the ZIP; for a city or county it is not a
// real ZIP at all, so anchor the score on the most populous ZIP loaded and
// say so, rather than showing no verdict (which is what happened before).
window.renderVerdict = function (zip) {
  zip = String(zip || '');
  // Drawing a circle or adding neighbors never changes which ZIP is answered.
  var grown = (typeof searchCircle !== 'undefined' && searchCircle) || (typeof neighborZipSet !== 'undefined' && neighborZipSet.size);
  if (!lockedZip && grown && areaHome) { scoredThis = true; anchorNote = areaHome.note; if (areaHome.zip === lastZip && lastScore) paintInsights(); else scoreZip(areaHome.zip); return; }
  if (!lockedZip && /^\d{5}$/.test(loadedQ)) zip = loadedQ;       // the ZIP that was searched, whatever else came with it
  anchorNote = '';
  scoredThis = true;
  homePending = false;              // an area has loaded, home or not
  var demo = (typeof zipDemographics !== 'undefined' && zipDemographics) || {};
  var have = function (z) { return demo[z] || demo[String(parseInt(z, 10))]; };
  if (zip !== loadedQ && !(lockedZip && zip === String(lockedZip).padStart(5, '0')) && (!/^\d{5}$/.test(zip) || zip === '00000' || !have(zip))) {
    // A city search also picks up stray rows filed under the same city name
    // elsewhere ("Memphis" brought in a listing in 37066, Gallatin, which then
    // outranked every Memphis ZIP), so only ZIPs holding at least 1% of the
    // loaded listings compete; with none, every ZIP does.
    var per = {}, total = 0;
    if (bigArea) bigArea.zips.forEach(function (z) { per[z] = bigArea.counts.zips[z].n; total += per[z]; });
    var gd = (!bigArea && typeof groupedData !== 'undefined' && groupedData) || {};
    Object.keys(gd).forEach(function (a) {
      (gd[a].practices || []).forEach(function (r) {
        var z = String(r['ZIP Code'] || r['Zipcode'] || '').trim().split('-')[0].padStart(5, '0');
        per[z] = (per[z] || 0) + 1; total++;
      });
    });
    var unread = false;
    var pick = function (minShare) {
      var b = null, bPop = 0;     // a ZIP with no population is never the most populous
      Object.keys(demo).forEach(function (z) {
        var key = String(z).padStart(5, '0');
        if ((per[key] || 0) < total * minShare) return;
        var pop = Number((demo[z] || {})['Total Population']) || 0;
        if (demo[z] && demo[z]['Total Population'] === undefined) unread = true;
        if (pop > bPop) { bPop = pop; b = key; }
      });
      return b;
    };
    // A circle is answered on the ZIP at its center.
    var home = areaInfo && areaInfo.home && have(areaInfo.home) ? areaInfo.home : null;
    var best = home || pick(0.01) || pick(0);
    if (!best) { lastScore = null; lastZip = null; paintInsights(); return; }
    if (best !== loadedQ) anchorNote = 'Scored on ' + best + ', the most populous ZIP in this area. For another one, click it on the map or pick it under Where.';
    if (home) anchorNote = 'Scored on ' + home + ', the ZIP at the center of your circle.';
    else if (unread) anchorNote = 'Scored on ' + best + '. Some population figures did not load, so a larger ZIP may have been missed. Search again, or click a ZIP on the map.';
    zip = best;
  }
  if (!lockedZip) areaHome = { zip: zip, note: anchorNote };
  if (zip === lastZip && lastScore) { paintInsights(); return; }
  scoreZip(zip);
};
var areaHome = null;     // the ZIP this area is answered on, before any circle, ring or single ZIP
function scoreZip(zip) {
  lastZip = zip; lastScore = 'loading';
  paintInsights();
  var q = '?zip=' + encodeURIComponent(zip) +
    (profile && /^\d{10}$/.test(String(profile.npi || '')) ? '&npi=' + profile.npi : '') +
    (mySpec ? '&specialty=' + encodeURIComponent(mySpec.label) : '');
  focusSpec = null; showAllSpecs = false; scen = null;
  fetch('/.netlify/functions/market-score' + q)
    .then(function (r) { return r.json(); })
    .then(function (d) { if (lastZip === zip) { lastScore = d; paintInsights(); tellSpecialty(); } })
    .catch(function () { if (lastZip === zip) { lastScore = { available: false, reason: 'Scoring is unavailable right now' }; paintInsights(); tellSpecialty(); } });
}

// Listings arrived after the area was opened: what counts them is painted again.
window.ppListingsChanged = function () { procCardCache.key = ''; paintInsights(); };
function visibleCount() { return (typeof currentlyVisiblePractices !== 'undefined' && currentlyVisiblePractices) ? currentlyVisiblePractices.length : 0; }

// Listings of a specialty on the map, whatever the map's own switches hide.
function mapListings(label) {
  if (typeof groupedData === 'undefined' || !window.TaxonomyMap || !label) return null;
  if (bigArea) return bigCount(bigArea, new Set(TaxonomyMap.codesFor(label)));     // shown by counts: every ZIP's
  var codes = {}, n = 0;
  TaxonomyMap.codesFor(label).forEach(function (c) { codes[c] = true; });
  Object.keys(groupedData).forEach(function (k) {
    (groupedData[k].practices || []).forEach(function (p) {
      var e = codes[p['Taxonomy Code']] && TaxonomyMap.get(p['Taxonomy Code']);
      if (e && e.showOnMap && p._src !== 'secondary') n++;
    });
  });
  return n;
}
// The map and the score count different areas, so each number names its own.
function countsLine(d, h) {
  var n = search.state ? null : mapListings(h.specialty), e = (h.evidence && h.evidence.access) || {};
  if (n == null || h.clinicians == null) return null;
  var part = partLoaded ? 'at least ' : '';
  return 'On the map: ' + part + fmtN(n) + (n === 1 ? ' listing' : ' listings') + ' at addresses ' + inPlace() +
    '. Behind the score: ' + (d.catchment && d.catchment.truncated ? 'at least ' : '') + fmtN(h.clinicians) + (h.clinicians === 1 ? ' listing' : ' listings') + ' in ' + catchWords(d) +
    (e.basis === 'e2sfca' ? '. Its rate per 1,000 adults covers a wider area, about ' + e.catchment_minutes + ' minutes by car.' : '.');
}

// Providers loaded on the map whose NUCC code is in the specialty, for "where you stand".
function competitors(label) {
  var out = { total: 0, verified: 0 };
  if (typeof groupedData === 'undefined' || !window.TaxonomyMap || !label) return out;
  // Shown by counts: the listings are here only once this specialty is chosen.
  if (bigArea && !bigHas(new Set(TaxonomyMap.codesFor(label)))) return { total: bigCount(bigArea, new Set(TaxonomyMap.codesFor(label))), verified: null };
  var codes = {};
  TaxonomyMap.codesFor(label).forEach(function (c) { codes[c] = true; });
  var seen = {};
  Object.keys(groupedData).forEach(function (k) {
    (groupedData[k].practices || []).forEach(function (p) {
      var npi = String(p['NPI'] || '');
      if (!npi || seen[npi] || (profile && npi === String(profile.npi))) return;
      if (!codes[p['Taxonomy Code']]) return;
      seen[npi] = true; out.total++;
      if (typeof registeredProviders !== 'undefined' && registeredProviders[npi] && p._src !== 'secondary') out.verified++;
    });
  });
  return out;
}

function tone(v) { return v === 'good' ? 'good' : v === 'bad' ? 'bad' : 'neutral'; }

// The new words for a scored specialty; the model's own names stay as they are
// stored (market-model.js, LABELS).
function labelOf(x) { return MarketModel.labelFor(x.archetype, x.specialty); }
// Every figure's source and date. A date that did not load says so.
var SOURCE_NAMES = { cdc_places: 'CDC PLACES health estimates', census_acs: 'Census American Community Survey', nppes: 'Federal provider registry (NPPES)',
  drive_time: 'ProviderPulse drive times', benchmarks: 'ProviderPulse US rates', sahie: 'Census SAHIE', medicare_enrollment: 'CMS Medicare enrollment' };
function sourceLine(keys) {
  if (!keys || !keys.length) return '';
  return (keys.length > 1 ? 'Sources: ' : 'Source: ') + keys.map(function (k) {
    var s = dates && dates[k];
    return SOURCE_NAMES[k] + (s ? ' (' + (s.as_of ? s.as_of + ', ' : '') + 'updated ' + DataDates.fmtDate(s.updated) + ')' : dates === null ? '' : ' (date did not load)');
  }).join('; ') + '.';
}
// Clear and redraw a panel without losing the reader's place: the scroll, what
// was typed, and the control the keyboard was on.
function redraw(host, draw) {
  if (!host) return;
  var a = document.activeElement, was = null, scroller = host.closest('.place'), top = scroller ? scroller.scrollTop : 0;
  var name = function (n) { return n.tagName + '|' + (n.getAttribute('aria-label') || (n.tagName === 'INPUT' ? n.placeholder : n.textContent)); };
  if (a && a !== document.body && host.contains(a)) was = { id: a.id, name: name(a), value: a.tagName === 'INPUT' ? a.value : null };
  while (host.firstChild) host.removeChild(host.firstChild);
  draw(host);
  if (was) {
    var to = was.id ? $(was.id) : Array.prototype.filter.call(host.querySelectorAll('button,select,input,summary,a'), function (n) { return name(n) === was.name; })[0];
    if (to) { if (was.value != null && !to.value) to.value = was.value; to.focus({ preventScroll: true }); }
  }
  if (scroller) scroller.scrollTop = top;
}
var openFolds = {};
function fold(key, title, body) {
  var d = el('details', { class: 'an-fold' }, el('summary', {}, title), el('div', { class: 'an-body' }, body));
  if (openFolds[key]) d.open = true;
  d.addEventListener('toggle', function () { openFolds[key] = d.open; });
  return d;
}
// A small "i" button holding a secondary explanation. It opens on hover, keyboard
// focus or a tap; Escape or a tap elsewhere closes it.
var tipId = 0;
function tip(about, text) {
  var id = 'pp-tip-' + (++tipId), box = el('span', { class: 'pp-pop', role: 'tooltip', id: id }, text);
  var b = el('button', { type: 'button', class: 'pp-i', 'aria-label': 'About ' + about, 'aria-describedby': id }, el('i', { 'aria-hidden': 'true' }, 'i'));
  var wrap = el('span', { class: 'pp-tip' }, b, box), set = function (on) {
    wrap.classList.toggle('on', on);
    if (!on) return;
    // Keep it inside the column it belongs to, whatever the divider leaves.
    box.style.marginLeft = box.style.maxWidth = '';
    var host = (wrap.closest('.place') || document.body).getBoundingClientRect();
    if (host.width - 24 < box.offsetWidth) box.style.maxWidth = host.width - 24 + 'px';
    var r = box.getBoundingClientRect(), over = r.right - (host.right - 12), under = host.left + 12 - r.left;
    if (over > 0) box.style.marginLeft = -over + 'px'; else if (under > 0) box.style.marginLeft = under + 'px';
  };
  b.addEventListener('focus', function () { set(true); }); b.addEventListener('blur', function () { set(false); });
  b.addEventListener('click', function () { b.focus(); set(true); });
  wrap.addEventListener('mouseenter', function () { set(true); }); wrap.addEventListener('mouseleave', function () { if (document.activeElement !== b) set(false); });
  b.addEventListener('keydown', function (e) { if (e.key === 'Escape' && wrap.classList.contains('on')) { e.stopPropagation(); set(false); } });
  return wrap;
}
function modelOf(d) { return d && d !== 'loading' && d.available && d.model && d.model.specialties && d.model.specialties.length ? d.model : null; }

/* The line every place shares: "Heart / cardiology in Collierville, TN 38017". */
function cityOf(zip) {
  var n = {}, best = '', gd = (typeof groupedData !== 'undefined' && groupedData) || {};
  Object.keys(gd).forEach(function (a) {
    (gd[a].practices || []).forEach(function (r) {
      if (String(r['ZIP Code'] || '').trim().slice(0, 5) !== zip || !r.City) return;
      var c = String(r.City).trim().toLowerCase(); n[c] = (n[c] || 0) + 1;
      if (!best || n[c] > n[best]) best = c;
    });
  });
  return best ? titleWord(best) : '';
}
function placeWords() {
  if (search.state && !early()) return search.q;
  if (!lastZip) return loadedQ;
  if (anchorNote && loadedQ) return loadedQ + ' (scored on ZIP ' + lastZip + ')';
  if (Places.knownAs(lastZip)) return Places.nameZip(lastZip, Places.knownAs(lastZip));
  var c = search.state ? '' : cityOf(lastZip) || (window.ppWhere && window.ppWhere.nameOf(lastZip)) || '', st = (lastScore && lastScore.state) || '';
  return (c ? c + (st ? ', ' + st + ' ' : ' ') : 'ZIP ') + lastZip + (!c && st ? ', ' + st : '');
}
// The folded line sits in the top bar when there is room between the places and the
// account links, and in its own row under the bar when there is not.
// "Room" is room for all of it: a cut line hid the ZIP (2026-12-27).
function fitCtxLine() {
  var bar = $('topbar-v2'), nav = $('places'), cl = document.body.classList;
  if (!bar || !nav || !cl.contains('ctx-folded')) return;
  var last = nav.lastElementChild.getBoundingClientRect().right, edge = bar.getBoundingClientRect().right - 20;
  Array.prototype.forEach.call(bar.querySelectorAll('#back-portal, .right > *'), function (e) { var b = e.getBoundingClientRect(); if (b.width && b.left < edge) edge = b.left - 16; });
  var room = Math.floor(edge - last - 24);
  cl.add('ctx-inbar');            // measured on one line; in its own row it may wrap
  var words = document.createRange(); words.selectNodeContents($('ctx-text'));
  var need = Math.ceil(words.getBoundingClientRect().width) + 14 + $('ctx-change').offsetWidth;
  cl.toggle('ctx-inbar', window.innerWidth >= 1000 && room >= need);
  document.body.style.setProperty('--ctx-right', Math.round(window.innerWidth - edge) + 'px');
  document.body.style.setProperty('--ctx-room', room + 'px');
}
window.addEventListener('resize', fitCtxLine);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitCtxLine);
// "in Queens", and "within 5 miles of Upper East Side" as it is.
function inWords(place) { return (/^within /i.test(place || placeWords()) ? ' ' : ' in ') + (place || ''); }

/* A search bigger than the area scored (2026-12-28). "Already crowded" for New York City was
   one ZIP in Queens and the 21 around it, and read as the whole city. The headline names the
   scored place, and the city's own ZIPs are one press away. Null for a ZIP, a list of ZIPs, a
   circle, or a place the score covers whole. */
function widerSearch(d) {
  if (!d || !d.catchment || !d.catchment.zips || lockedZip || search.state || !loadedQ || !areaHome || areaHome.zip !== d.zip || neighborZipSet.size) return null;
  // "within 5 miles of Upper East Side" is a search of a neighborhood. Around a ZIP or an
  // address the score is for that spot, and says so.
  var ring = areaInfo && areaInfo.ring;
  if (/\d/.test(ring ? Places.within(loadedQ) && Places.within(loadedQ).of : loadedQ)) return null;
  if (searchCircle && !(ring && circleRadiusMiles === ring.miles)) return null;
  var in1 = {}; d.catchment.zips.forEach(function (z) { in1[zip5(z)] = 1; });
  var zips = bigArea ? bigArea.zips : areaInfo ? areaInfo.zips : [];
  if (!zips.length) {
    // A city found by its mailing name: a ZIP with under 2% of its listings is a stray.
    var per = {}, total = 0;
    Object.keys(groupedData).forEach(function (a) { groupedData[a].practices.forEach(function (r) { var z = zip5(r['ZIP Code']); per[z] = (per[z] || 0) + 1; total++; }); });
    zips = Object.keys(per).filter(function (z) { return per[z] >= total * 0.02 && !strayAreaZips.has(z); });
  }
  if (ring) zips = zips.filter(function (z) { var c = areaInfo.at && areaInfo.at[z]; return c && Places.milesApart(ring.at, c) <= ring.miles; });
  if (zips.every(function (z) { return in1[z]; })) return null;
  var st = Places.stateCode(loadedQ);
  if (ring) return { name: 'your circle', zips: zips };
  return { name: st ? Places.proper(st) : areaInfo && !areaInfo.state ? areaInfo.name : loadedQ, zips: zips };
}
var scoredNames = {};        // ZIP: its organizations' rows ({ city }), once they have loaded
function scoredPlace(zip) {
  if (scoredNames[zip] === undefined) {
    scoredNames[zip] = null;
    readRows('clinics?zip=in.(' + zip + (zip[0] === '0' ? ',' + zip.replace(/^0+/, '') : '') + ')&select=city&limit=1000')
      .then(function (r) { if (!r || !r.rows) { delete scoredNames[zip]; return; } scoredNames[zip] = r.rows; paintInsights(); }, function () { delete scoredNames[zip]; });
  }
  return Places.nameZip(zip, Places.zipName(zip, scoredNames[zip], BigCities.ZIPS));
}
function headAround(head, place) {
  var t = head.replace(/\.$/, '');
  if (/^None listed nearby/.test(t)) return 'None listed around ' + place;
  if (/^Not enough data/.test(t)) return t + ' around ' + place;
  if (/^It looks like an opening,/.test(t)) return t.replace('an opening,', 'an opening around ' + place + ',');
  return t + (/,/.test(t) && !/^Yes/.test(t) ? ',' : '') + ' around ' + place;
}
function wideNote(wide) {
  return el('div', { class: 'an-wide' }, el('p', {}, 'This is not all of ' + wide.name + '. The rest of it can differ.'),
    el('button', { type: 'button', class: 'an-btn', onclick: function () { window.ppWhere.whole(true); switchTab('where'); } }, 'See the best ZIPs in ' + wide.name.replace(/, [A-Z]{2}$/, '')));
}

function paintCtx() {
  var none = !lastScore && !lastZip && !loadedQ && !search.state && !homePending;
  document.body.classList.toggle('no-area', none);
  var line = $('ctx-line'), form = $('ctx-form'), text = $('ctx-text'), ch = $('ctx-change');
  if (!line || !form) return;
  // After a search it folds to one line in the top bar, so the map gets the room (2026-12-27).
  var folded = !none && !formOpen && !!loadedQ && !search.state;
  var was = document.body.classList.contains('ctx-folded'), held = form.contains(document.activeElement);
  document.body.classList.toggle('ctx-folded', folded);
  line.hidden = !folded;
  form.hidden = folded;
  if (folded && held) ch.focus({ preventScroll: true });
  if (was !== folded && typeof refitMap === 'function') setTimeout(refitMap, 60);
  ch.setAttribute('aria-expanded', String(!folded));
  $('ctx-close').hidden = !(formOpen && loadedQ && !search.state);
  $('addressGoBtn').textContent = 'Search';
  while (text.firstChild) text.removeChild(text.firstChild);
  if (homePending && !loadedQ) text.appendChild(document.createTextNode('Opening your market'));
  else if (!none) [el('b', {}, sharedSpec() || 'All specialties'), inWords(''), el('b', {}, placeWords())].forEach(function (x) { text.appendChild(x instanceof Node ? x : document.createTextNode(x)); });
  if (folded) fitCtxLine();
}
window.ppCtx = {
  open: function (still) {
    formOpen = true; paintCtx();
    if (still) return;        // dashboard-ask.js puts the reader where the answer is needed
    var i = $('addressInput'); if (loadedQ && !search.state) i.value = loadedQ;
    i.focus(); i.select();
  },
  close: function () { formOpen = typing = false; paintCtx(); }
};
(function ctxForm() {
  var form = $('ctx-form');
  if (!form) return;
  $('ctx-text').addEventListener('click', function () { window.ppCtx.open(); });
  $('ctx-change').addEventListener('click', function () { window.ppCtx.open(); });
  $('ctx-close').addEventListener('click', function () { window.ppCtx.close(); });
  $('addressInput').addEventListener('input', function () { typing = true; });
  form.addEventListener('keydown', function (e) { if (e.key === 'Escape' && formOpen) { window.ppCtx.close(); $('ctx-change').focus(); } });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (window.ppAsk && window.ppAsk.submit()) return;
    var q = Places.proper($('addressInput').value, COUNTY_NAMES);
    if (!q) { $('addressInput').focus(); return; }
    typing = false;
    // Same place: the specialty has already been applied, so there is nothing to load.
    if (q === loadedQ && !search.state) { window.ppCtx.close(); $('ctx-change').focus(); return; }
    if (!loadedQ) openPlace('answer');
    $('addressInput').value = q;
    omniSearch(q);
    if (search.state === 'loading') $('addressGoBtn').focus();   // puts a phone's keyboard away; it moves to Change when the form folds
  });
})();

/* Everything drawn from the current score: the answer, the cards beside the map
   and Area facts' supply and care. Called whenever any part of it changes. */
function paintInsights() {
  paintCtx();
  redraw(insightsPanel, function (p) { p.appendChild(el('div', { id: 'an-none', role: 'status' })); paintAnswer(p); });
  redraw($('where-cards'), function (p) { if (window.ppWhere) window.ppWhere.paint(p); });
  redraw($('proc-card'), function (p) { p.appendChild(procCard(modelOf(lastScore))); });
  redraw($('care-cards'), paintCare);
  redraw($('shortage-ref'), paintShortage);
  redraw($('care-more'), function (p) { var f = modelOf(lastScore) && facilitiesCard(lastScore); if (f) p.appendChild(f); });
  if (window.ppWhere) window.ppWhere.changed();
  paintMapNotes();
}
function say(t) { var n = $('an-live'); if (n && n.textContent !== t) n.textContent = t; }
function failBox(title, text, again) {
  say(title + ' ' + text);
  return el('div', { class: 'an-fail' }, el('h2', { id: 'an-head', tabindex: '-1' }, title), el('p', {}, text),
    el('button', { type: 'button', class: 'an-btn main', onclick: again }, 'Try again'));
}
// The searched ZIP's score is in before its listings are (or without them).
function early() { return !!search.state && lastZip === search.q && !!modelOf(lastScore); }
function paintAnswer(p) {
  var d = lastScore;
  if (early()) {
    if (search.state !== 'loading') p.appendChild(el('p', { class: 'an-part', role: 'status' }, search.state === 'none' ? 'No listings were found in ZIP ' + search.q + ', so the map is empty. The answer below counts the ZIPs around it too. '
      : 'The listings for the map did not load, so the map is not up to date. The answer below does not need them. ', search.state === 'failed' ? el('button', { type: 'button', class: 'an-link', onclick: function () { omniSearch(search.q); } }, 'Try again') : null));
    paintModel(p, d, modelOf(d));
    return;
  }
  if (search.state === 'failed') { p.appendChild(failBox('The answer did not load.', 'We could not load ' + search.q + ', so we are not showing a score. ' + search.msg, function () { omniSearch(search.q); })); return; }
  if (search.state === 'none' && ASKS.test(search.msg)) {
    say(search.msg);
    p.appendChild(el('div', { class: 'an-plain' }, el('h2', { id: 'an-head', tabindex: '-1' }, asked()[0]), el('p', {}, asked()[1])));
    return;
  }
  if (search.state === 'none') {
    say('Nothing found for ' + search.q);
    p.appendChild(el('div', { class: 'an-plain' }, el('h2', { id: 'an-head', tabindex: '-1' }, 'We found no listings for “' + search.q + '”.'), el('p', {}, 'Check the spelling, or search by ZIP. Nothing listed is not the same as nobody there.')));
    return;
  }
  if (search.state === 'loading' || homePending || d === 'loading') {
    say('Loading the answer');
    p.appendChild(el('div', { class: 'an-plain' }, el('h2', { id: 'an-head', tabindex: '-1' }, 'Working out the answer…'),
      el('p', {}, el('span', { class: 'ins-spin' }), ' ', el('span', { id: 'an-load' }, d === 'loading' && !search.state ? 'Scoring ZIP ' + lastZip + '…' : homePending && !search.state ? 'Opening your practice ZIP…' : 'Loading ' + search.q + '…')),
      el('p', { class: 'an-small' }, /^\d{5}$/.test(search.q || lastZip || '') ? 'A ZIP usually takes a few seconds.' : 'A city is scored on its largest ZIP, which we know once its listings have loaded. A large city or a whole state can take up to a minute.')));
    return;
  }
  if (!d && !loadedQ) { paintFirst(p); return; }
  if (!d) { p.appendChild(el('div', { class: 'an-plain' }, el('h2', { id: 'an-head', tabindex: '-1' }, 'No answer for this place.'), el('p', {}, 'No population figures loaded for ' + loadedQ + ', so there is nothing to score. The map still shows its listings.'))); return; }
  var M = modelOf(d);
  if (!M) {
    var why = d.available ? (d.model && d.model.reason) || '' : d.reason || '';
    if (AnswerWords.notScorable(why)) {
      say('No answer for ' + lastZip);
      p.appendChild(el('div', { class: 'an-plain' }, el('h2', { id: 'an-head', tabindex: '-1' }, 'No answer for ZIP ' + lastZip + '.'), el('p', {}, why.replace(/\.?$/, '.') + ' Try a ZIP nearby.')));
    } else {
      p.appendChild(failBox('The answer did not load.', 'One of the figures it needs could not be read, so we are not showing a score. A missing figure is never counted as zero or average.', function () { scoreZip(lastZip); }));
    }
    return;
  }
  paintModel(p, d, M);
}
// Nothing chosen yet. The question and the two boxes are the form above.
function paintFirst(p) {
  p.appendChild(el('div', { class: 'an-first' },
    el('p', { class: 'an-try' }, 'Try ', ['Collierville, TN', 'Austin, TX', '10001', 'Boise, ID'].map(function (q) {
      return el('button', { type: 'button', class: 'an-link', onclick: function () { $('addressInput').value = q; omniSearch(q); } }, q);
    })),
    el('div', { class: 'an-what' }, [['answer', 'Answer', 'Is it worth it for your specialty, and how sure we are.'], ['where', 'Where', 'The map, and nearby ZIPs side by side.'],
      ['facts', 'Area facts', 'People, insurance, health and procedures.'], ['ask', 'Ask and reports', 'Ask a question or write a report.']].map(function (x) {
      return el('p', {}, el('b', {}, x[1]), x[2]);
    }))));
}

// What dashboard-where.js needs from here: the map's colors, the nearby list and
// the comparison all follow the same score and specialty as the answer.
window.ppDash = {
  el: el, redraw: redraw, plain: plain, chooseSpec: chooseSpec, askSpec: function (d) { return askSpec(d, modelOf(d), 'where'); }, titleWord: titleWord, scoreZip: scoreZip, cityOf: cityOf, onSpecialty: onSpecialty,
  repaint: function () { paintInsights(); },
  wide: function () { return lastScore && lastScore !== 'loading' ? widerSearch(lastScore) : null; }, loaded: function () { return search.state ? '' : loadedQ; }, homeNow: function () { homePending = false; },
  npi: function () { return profile && /^\d{10}$/.test(String(profile.npi || '')) ? profile.npi : ''; },
  // zip is the ZIP on screen even while it loads; d and h only once it is scored.
  now: function () {
    var d = lastScore, busy = search.state && !early(), M = !busy && modelOf(d);
    return { zip: lastZip, d: M ? d : null, h: M ? pickHeadline(M) : null, loading: search.state === 'loading' && !early() || d === 'loading' || homePending, search: search, reason: d && d !== 'loading' ? d.reason : '', scored: !!d };
  }
};
function chooseSpec() { window.ppCtx.open(); $('specialty-select').focus(); }

/* Area facts, "Supply and care": figures about the whole area, not one
   specialty. Each names the area it covers. */
function paintCare(p) {
  var d = lastScore;
  if ((search.state && !early()) || !d || d === 'loading' || !d.available) {
    p.appendChild(el('div', { class: 'ins-card' }, el('p', { style: 'margin:0' }, search.state === 'loading' || d === 'loading' ? 'Loading…'
      : search.state === 'failed' || (d && !AnswerWords.notScorable(d.reason)) ? 'These figures did not load.' : d ? d.reason || 'No figures for this ZIP.' : 'Choose a place to see its figures.')));
    return;
  }
  var m = d.metrics || {}, F = [], C = [], zip = 'ZIP ' + d.zip, keys = [], counted = '';
  var use = function () { Array.prototype.forEach.call(arguments, function (k) { if (keys.indexOf(k) < 0) keys.push(k); }); };
  // A count that did not load says so. Only a count that did can be zero.
  if (m.listings_status && m.listings_status !== 'ok') {
    use('nppes');
    F.push(['neutral', 'Providers listed in ' + zip, 'The count could not load, so it is not shown or compared. Try again in a moment.']);
  } else if (m.providers_per_1k != null) {
    var r = m.benchmark_per_1k ? m.providers_per_1k / m.benchmark_per_1k : null, st = m.benchmark_state || d.state || 'state';
    use('nppes', 'census_acs');
    if (m.listings_counted_on) counted = ' Listings in ' + zip + ' were counted on ' + DataDates.fmtDate(m.listings_counted_on) + '.';
    F.push([r == null ? 'neutral' : r < 0.9 ? 'good' : r > 1.1 ? 'bad' : 'neutral', 'Providers listed in ' + zip,
      m.providers_per_1k.toFixed(1) + ' listings per 1,000 residents, ' +
      (r == null ? 'not compared: the ' + st + ' average has not been built yet. ' : (r < 0.9 ? Math.round((1 - r) * 100) + '% below' : r > 1.1 ? Math.round((r - 1) * 100) + '% above' : 'in line with') + ' the ' + st + ' average of ' + m.benchmark_per_1k + '. ') +
      fmtN(m.organizations) + ' organizations and ' + fmtN(m.individual_physicians) + ' individual clinicians.']);
  }
  if (m.insured_rate != null && m.state_insured_rate != null) {
    var dpts = (m.insured_rate - m.state_insured_rate) * 100;
    use('census_acs');
    C.push([dpts > 1 ? 'good' : dpts < -1 ? 'bad' : 'neutral', 'Insurance in ' + zip,
      (m.insured_rate * 100).toFixed(1) + '% insured, ' + (dpts >= 0 ? '+' : '') + dpts.toFixed(1) + ' points vs the ' + d.state + ' median. ' +
      (m.insurance_base > 0 && m.insured_population != null ? fmtN(Math.max(0, m.insurance_base - m.insured_population)) + ' residents uninsured.' : '')]);
  }
  // Two sources, two places: the count is this ZIP's (Census survey), the
  // Medicare Advantage share is its county's or state's (CMS).
  if (d.medicare) {
    var med = d.medicare;
    if (med.zip_beneficiaries != null) { use('census_acs'); C.push(['neutral', 'People with Medicare in ' + zip, 'About ' + fmtN(med.zip_beneficiaries) + ' residents (Census estimate' + (med.zip_beneficiaries_period ? ', ' + med.zip_beneficiaries_period : '') + ').']); }
    else if (med.zip_beneficiaries_status === 'failed') C.push(['neutral', 'People with Medicare in ' + zip, 'The number of residents with Medicare could not be loaded.']);
    if (med.available) { use('medicare_enrollment'); C.push(['neutral', 'Medicare Advantage in ' + med.area, med.medicare_advantage_pct + '% of Medicare beneficiaries there are on Medicare Advantage (' +
      (med.level === 'county' ? 'whole county' : 'whole state') + ', ' + med.as_of + '). A high share means network contracts matter.']); }
  }
  if (d.sahie && d.sahie.available) {
    var s = d.sahie;
    use('sahie');
    C.push(['neutral', 'Uninsured under 65 in ' + (s.county || 'this county'),
      s.uninsured_pct.toFixed(1) + '%' + (s.moe != null ? ' (\u00b1' + s.moe.toFixed(1) + ')' : '') + ' of the whole county' +
      (s.uninsured != null ? ', about ' + fmtN(s.uninsured) + ' people' : '') + '. Census SAHIE ' + s.year +
      ', a model-based estimate steadier than survey data for small areas' + (s.share_of_zip && s.share_of_zip < 100 ? '; ' + s.share_of_zip + '% of this ZIP\u2019s homes are in this county' : '') + '.']);
  }
  // Supply first. Insurance leads the People tab, so its comparisons fold away here.
  var list = function (rows) { return el('ul', { class: 'ins-findings' }, rows.map(function (f) { return el('li', {}, el('b', {}, f[1]), el('p', {}, f[2])); })); };
  p.appendChild(el('div', { class: 'ins-card' }, F.length ? list(F) : null,
    C.length ? fold('coverage', 'Insurance and Medicare compared', list(C)) : null,
    el('p', { class: 'ins-src' }, sourceLine(keys) + counted)));
}

/* One federal shortage score (2026-12-23). It used to appear three times: the
   state median, the county's in the score details, and the county's under Health. */
function paintShortage(p) {
  var d = lastScore, M = modelOf(d), h = M && (pickHeadline(M) || M.specialties.filter(function (x) { return /^Primary care/.test(x.specialty); })[0]);
  var e = h && h.evidence && h.evidence.hpsa_reference, m = (d && d.metrics) || {};
  var t = e && e.basis === 'county' ? e.hpsa + ' of 25 for ' + e.discipline + ' care, in the county around ZIP ' + d.zip + '.'
    : e ? 'State median ' + e.hpsa + ' of 25 for ' + e.discipline + ' care. No county figure was found for ZIP ' + d.zip + '.'
    : m.hpsa_score != null ? 'State median ' + Math.round(m.hpsa_score) + ' of 25. No county figure was found for ZIP ' + d.zip + '.' : null;
  p.appendChild(el('p', {}, t ? el('b', {}, t) : 'No shortage score is loaded for this area.'));
  p.appendChild(el('p', { class: 'ins-help' }, 'Higher means a more severe shortage, which can bring bonus Medicare payments and loan repayment. It is not part of our score. Source: HRSA.'));
}
window.ppCountyLoaded = function (label) {
  var host = $('map-notes'), old = $('county-note');
  if (old) old.remove();
  if (host) host.appendChild(el('button', { type: 'button', id: 'county-note', onclick: function () { this.remove(); switchTab('care'); } }, label + ' selected. See its shortage scores'));
};

/* ---------- 5a. Procedures and reimbursement (2026-10-20) -------------------
   What the headline specialty's clinicians on the map bill traditional
   Medicare (codes, services, average payment) and, where it has rows, what
   Medicaid pays that specialty here. It reuses the Procedures tab's per-area
   loads (procLoad in index.html), so it costs no extra request when that tab
   has already loaded, and computes once per area and specialty.
   Medicare: a clinician counts when their own NUCC code is in the specialty
   (TaxonomyMap.codesFor), matched to Medicare rows by NPI, the same
   definition as the map and the model. Medicaid rows carry only the CMS
   specialty name, so a name counts when every code carrying it belongs to the
   specialty ("Nurse Practitioner" spans several, so it never counts). */
var procCardCache = { key: '', data: null, pending: '' };
var PROC_CARD_MAX_ZIPS = 100;     // above this, only data the Procedures tab already loaded
function clip(t, n) { t = String(t || ''); return t.length > n ? t.slice(0, n - 1).replace(/[\s,;]+\S*$/, '') + '\u2026' : t; }
function money(v) { return v >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'M' : v >= 1e4 ? '$' + Math.round(v / 1000) + 'k' : '$' + Math.round(v).toLocaleString(); }
function medicaidNamesFor(label) {
  var all = {}, inLabel = {};
  window.TaxonomyMap.codes().forEach(function (code) {
    var e = window.TaxonomyMap.get(code);
    if (!e || !e.showOnMap) return;
    var name = e.cmsSpecialty || e.classification;
    if (!name) return;
    all[name] = (all[name] || 0) + 1;
    if (e.patientSpecialties.indexOf(label) !== -1) inLabel[name] = (inLabel[name] || 0) + 1;
  });
  return Object.keys(inLabel).filter(function (n) { return inLabel[n] === all[n]; });
}
function procSummary(label, med, mcd) {
  var out = { label: label, medicare: null, medicaid: null };
  // A large area read from the ZIP summary (migration 046) has no clinician
  // rows to match by NPI: say so rather than "did not load".
  if (med && !med.error && med.summary && !med.flat) out.medicare = { summaryOnly: true };
  else if (med && !med.error && bigArea && !bigHas(new Set(window.TaxonomyMap.codesFor(label)))) out.medicare = { summaryOnly: true, unloaded: true };
  // A load that failed outright is "did not load", never "nobody billed".
  if (!out.medicare && med && !med.error && med.flat && !(med.failedBatches && !med.flat.length)) {
    var codes = {}; window.TaxonomyMap.codesFor(label).forEach(function (c) { codes[c] = 1; });
    var npis = {};
    var gd = (typeof groupedData !== 'undefined' && groupedData) || {};
    Object.keys(gd).forEach(function (a) { (gd[a].practices || []).forEach(function (r) { if (codes[r['Taxonomy Code']] && r['NPI']) npis[String(r['NPI'])] = 1; }); });
    var by = {}, who = {}, services = 0, paid = 0;
    med.flat.forEach(function (r) {
      if (!npis[r[0]]) return;
      var c = by[r[1]] || (by[r[1]] = { code: r[1], desc: r[2], patients: 0, services: 0, paid: 0, npis: {} });
      c.patients += r[3]; c.services += r[4]; c.paid += r[6] * r[4]; c.npis[r[0]] = 1;
      who[r[0]] = 1; services += r[4]; paid += r[6] * r[4];
    });
    var list = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.patients - a.patients; });
    out.medicare = { clinicians: Object.keys(who).length, onMap: Object.keys(npis).length, codes: list.length, services: services, paid: paid,
      top: list.slice(0, 5), partial: !!(med.partial || med.flatPartial) };
  }
  if (mcd && !mcd.error && mcd.groups) {
    var names = medicaidNamesFor(label), claims = 0, mpaid = 0, mby = {};
    names.forEach(function (n) {
      (mcd.groups[n] || []).forEach(function (r) {
        claims += r.claims || 0; mpaid += r.paid || 0;
        var c = mby[r.code] || (mby[r.code] = { code: r.code, desc: r.description, claims: 0, paid: 0 });
        c.claims += r.claims || 0; c.paid += r.paid || 0;
      });
    });
    var ml = Object.keys(mby).map(function (k) { return mby[k]; }).sort(function (a, b) { return b.claims - a.claims; });
    out.medicaid = { names: names, claims: claims, paid: mpaid, top: ml.slice(0, 3), top5: ml.slice(0, 5) };
  }
  return out;
}
function procCard(M) {
  var sel = $('specialty-select');
  var head = M && pickHeadline(M);   // the verdict card's pick, so the two agree
  var label = (head && head.specialty) || focusSpec || (sel && sel.value) || (mySpec && mySpec.label) || null;
  var card = el('div', { class: 'ins-card', id: 'ins-proc' }, el('div', { class: 'ins-eyebrow' }, 'Procedures and reimbursement' + (label ? ': ' + label : '')));
  var canLoad = typeof procLoad === 'function' && typeof procZips !== 'undefined';
  if (!label || !canLoad || !window.TaxonomyMap) {
    card.appendChild(el('p', {}, label ? 'Procedure data loads with the map. Search an area first.' : 'Pick a specialty to see what it bills Medicare and Medicaid here.'));
    return card;
  }
  if (!procZips.length) { card.appendChild(el('p', {}, 'Procedure data loads with the map. Search an area first.')); return card; }
  var key = procKey() + '|' + label;
  if (procCardCache.key === key && procCardCache.data) { drawProc(card, procCardCache.data); return card; }
  var have = procCache.key === procKey() ? procCache.data : {};
  if (procZips.length > PROC_CARD_MAX_ZIPS && !(have.medicare && have.medicare.value)) {
    card.appendChild(el('p', {}, 'This area covers ' + procZips.length.toLocaleString() + ' ZIPs. Load its billing data below, or search a city or ZIP.'));
    return card;
  }
  card.appendChild(el('p', { class: 'ins-src' }, el('span', { class: 'ins-spin' }), ' Reading Medicare and Medicaid billing for this area…'));
  if (procCardCache.pending !== key) {
    procCardCache.pending = key;
    var big = procZips.length > PROC_CARD_MAX_ZIPS;
    Promise.all([procLoad('medicare'), big ? Promise.resolve(null) : procLoad('medicaid')]).then(function (res) {
      if (procCardCache.pending !== key) return;              // a newer area or specialty won
      procCardCache = { key: key, data: Object.assign(procSummary(label, res[0], res[1]), { medicaidSkipped: big }), pending: '', error: res[0] && res[0].error };
      if ($('ins-proc')) paintInsights();
    });
  }
  return card;
}
// Children's care: Medicaid leads, with the reason, and Medicare is one line.
function drawProcMedicaidFirst(card, s) {
  var d = s.medicaid, m = s.medicare, lower = MarketModel.lowerName(s.label);
  card.appendChild(el('p', { class: 'ins-help' }, MEDICAID_FIRST_WHY));
  if (!d) {
    card.appendChild(el('p', {}, s.medicaidSkipped ? 'This area is large. The list below loads its Medicaid billing.' : 'Medicaid billing did not load for this area.'));
    if (!s.medicaidSkipped) card.appendChild(el('div', { class: 'ins-actions' }, el('button', { type: 'button', class: 'ins-btn', onclick: function () {
      procCardCache = { key: '', data: null, pending: '' }; paintInsights();
    } }, 'Try again')));
  } else if (!(d.claims > 0)) {
    card.appendChild(el('p', {}, 'No Medicaid billing by ' + lower + ' providers is published for these ZIPs. HHS withholds any provider, code and month with fewer than 12 patients, so small practices may not appear.'));
  } else {
    card.appendChild(el('p', {}, el('b', {}, 'Medicaid: '), el('b', {}, fmtN(Math.round(d.claims))), ' claim lines and ', el('b', {}, money(d.paid)), ' paid here.'));
    card.appendChild(el('div', { class: 'fac-wrap' }, el('table', { class: 'ins-ptable ins-ptable--fit' },
      el('caption', { class: 'sr-only' }, 'Top Medicaid codes: claim lines and total paid'),
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Code'), el('th', { scope: 'col' }, 'Procedure'), el('th', { scope: 'col', class: 'n' }, 'Claims'), el('th', { scope: 'col', class: 'n' }, 'Paid'))),
      el('tbody', {}, d.top5.map(function (c) {
        return el('tr', {}, el('td', { class: 'ins-code' }, c.code), el('td', {}, c.desc ? clip(c.desc, 72) : 'No public description'),
          el('td', { class: 'n' }, fmtN(Math.round(c.claims))), el('td', { class: 'n' }, money(c.paid)));
      })))));
  }
  card.appendChild(el('p', {}, el('b', {}, 'Medicare: '), !m ? 'did not load for this area.'
    : m.unloaded ? 'choose ' + s.label + ' as the specialty to see what its listings billed.' : m.summaryOnly ? 'too large an area to match to these listings.'
    : !m.clinicians ? 'none of the ' + fmtN(m.onMap) + ' ' + lower + ' listings on the map billed it for 11 or more patients in 2024.'
    : fmtN(m.clinicians) + ' of the ' + fmtN(m.onMap) + ' ' + lower + ' listings on the map billed it in 2024, ' + fmtN(Math.round(m.services)) + ' services in all' + (m.partial ? ' at least' : '') + '.'));
  card.appendChild(el('p', { class: 'ins-src' }, 'HHS Medicaid Provider Spending 2024 (provider-months under 12 patients withheld, so counts are floors) and CMS Medicare Physician & Other Practitioners 2024 (traditional Medicare only).'));
  card.appendChild(el('div', { class: 'ins-actions' },
    el('button', { type: 'button', class: 'ins-btn', onclick: function () {
      switchTab('ai');
      if (window.PPAssistant) window.PPAssistant.ask('What do ' + lower + ' clinicians here bill Medicaid, and what does it pay? Add Medicare only as a short note.');
    } }, 'Ask AI about these')));
}
function drawProc(card, s) {
  var m = s.medicare, lower = MarketModel.lowerName(s.label);
  var kids = typeof MEDICAID_FIRST !== 'undefined' && MEDICAID_FIRST.indexOf(s.label) !== -1;
  if (kids) { drawProcMedicaidFirst(card, s); return; }
  if (m && m.unloaded) { card.appendChild(el('p', {}, 'The map has counts for this area and not the ' + lower + ' listings themselves. Choose ' + s.label + ' as the specialty to see what they billed Medicare.')); return; }
  if (m && m.summaryOnly) {
    card.appendChild(el('p', {}, 'This area is large, so Medicare billing is read as totals per ZIP, which do not say which clinician billed. ' +
      'The list below has every code by Medicare specialty; search a city or ZIP to see what the ' + lower + ' listings on the map billed.'));
    return;
  }
  if (!m) {
    card.appendChild(el('p', {}, 'Medicare billing data did not load for this area.'));
    card.appendChild(el('div', { class: 'ins-actions' }, el('button', { type: 'button', class: 'ins-btn', onclick: function () {
      procCardCache = { key: '', data: null, pending: '' }; paintInsights();
    } }, 'Try again')));
    return;
  }
  if (!m.clinicians) {
    card.appendChild(el('p', {}, 'None of the ' + fmtN(m.onMap) + ' ' + lower + ' listings on the map billed traditional Medicare for any code in 2024. ' +
      'CMS leaves out codes a clinician billed for fewer than 11 Medicare patients, and specialties that treat few people over 65 rarely appear.'));
  } else {
    card.appendChild(el('p', {}, el('b', {}, fmtN(m.clinicians)), ' of the ' + fmtN(m.onMap) + ' ' + lower + ' listings on the map billed traditional Medicare in 2024: ',
      el('b', {}, fmtN(Math.round(m.services))), ' services across ', el('b', {}, fmtN(m.codes)), ' codes, and Medicare paid about ', el('b', {}, money(m.paid)), '.'));
    var topMax = Math.max.apply(null, m.top.map(function (c) { return c.patients || 0; }).concat([1]));
    card.appendChild(el('div', { class: 'fac-wrap' }, el('table', { class: 'ins-ptable' },
      el('caption', { class: 'sr-only' }, 'Top codes: Medicare patients and average Medicare payment'),
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Code'), el('th', { scope: 'col' }, 'Procedure'), el('th', { scope: 'col' }, 'Patients'), el('th', { scope: 'col', class: 'n' }, 'Avg paid'))),
      el('tbody', {}, m.top.map(function (c) {
        var w = el('span', { class: 'ins-pbar' }); w.style.width = Math.max(4, Math.round((c.patients || 0) / topMax * 96)) + 'px';
        return el('tr', {}, el('td', { class: 'ins-code' }, c.code), el('td', {}, clip(c.desc, 72)),
          el('td', {}, el('span', { class: 'ins-pcell' }, w, el('span', { class: 'n' }, fmtN(Math.round(c.patients))))),
          el('td', { class: 'n' }, c.services ? '$' + Math.round(c.paid / c.services).toLocaleString() : '--'));
      })))));
  }
  var d = s.medicaid;
  if (d && d.claims > 0) {
    card.appendChild(el('p', {}, 'Medicaid: ', el('b', {}, fmtN(Math.round(d.claims))), ' claim lines and ', el('b', {}, money(d.paid)), ' paid here' +
      (d.top.length ? '; most often ' + d.top.map(function (c) { return c.code + (c.desc ? ' ' + clip(c.desc, 44) : '') + ' (' + fmtN(Math.round(c.claims)) + ')'; }).join(', ') : '') + '.'));
  }
  card.appendChild(el('p', { class: 'ins-src' }, 'CMS Medicare Physician & Other Practitioners 2024 (traditional Medicare only; codes under 11 patients left out) and HHS Medicaid Provider Spending 2024 (provider-months under 12 patients withheld, so Medicaid counts are floors). ' +
    'Patients are summed across clinicians.' + (m && m.partial ? ' Some ZIP batches did not load, so totals are incomplete.' : '') +
    (typeof partLoaded !== 'undefined' && partLoaded ? ' The map holds only part of this area’s listings, so these are floors.' : '')));
  card.appendChild(el('div', { class: 'ins-actions' },
    el('button', { type: 'button', class: 'ins-btn', onclick: function () {
      switchTab('ai');
      if (window.PPAssistant) window.PPAssistant.ask('What do ' + lower + ' clinicians here bill Medicare and Medicaid, and what do they get paid?');
    } }, 'Ask AI about these')));
}

/* ---------- 5a'. Places patients go (2026-10-25) --------------------------
   market-score's model.facilities: organizations per care type (pharmacies,
   urgent cares, hospitals, labs, home and senior care, low-cost clinics, ...)
   in the same catchment, per 10,000 adults, against the national rate. A
   supply reading only. No national rate means no verdict; a capped load is a
   floor with no verdict. */
var FAC_WORDS = { none: ['None here', 'good'], thin: ['Thin', 'good'], below: ['Below US', 'warm'], typical: ['Typical', 'neutral'], above: ['Above US', 'cool'] };
function facilitiesCard(d) {
  var f = d && d.model && d.model.facilities;
  if (!f || !f.length) return null;
  var gaps = f.filter(function (x) { return x.verdict === 'none' || x.verdict === 'thin'; });
  return el('div', { class: 'ins-card' },
    el('div', { class: 'ins-eyebrow' }, 'Places patients go in ' + catchWords(d)),
    el('p', {}, gaps.length
      ? 'Thin or missing here: ' + gaps.map(function (x) { return x.type.toLowerCase(); }).join(', ') + '. Patients here travel further for these.'
      : 'Every kind of place is at least half the national rate here.'),
    facBar(f),
    fold('places', 'All ' + f.length + ' kinds of place', el('div', { class: 'fac-wrap' }, el('table', { class: 'fac-table' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Kind of place'), el('th', {}, 'Sites'), el('th', {}, 'Per 10k adults'), el('th', {}, 'US'), el('th', {}, ''), el('th', {}, 'Nearest'))),
      el('tbody', {}, f.map(function (x) {
        var w = FAC_WORDS[x.verdict];
        return el('tr', {},
          el('td', {}, x.type),
          el('td', { class: 'n' }, (x.floor ? '≥' : '') + fmtN(x.sites)),
          el('td', { class: 'n' }, x.per_10k_adults == null ? '--' : String(x.per_10k_adults)),
          el('td', { class: 'n' }, x.national_per_10k == null ? '--' : String(x.national_per_10k)),
          el('td', {}, w ? el('span', { class: 'fac-chip ' + w[1] }, w[0]) : el('span', { class: 'fac-chip muted' }, x.floor ? 'At least' : 'No US rate')),
          el('td', { class: 'n' }, x.nearest_miles == null ? '--' : x.nearest_miles + ' mi'));
      }))))),
    el('p', { class: 'ins-src' }, 'Organizations listed in NPPES by their own specialty code, against all US listings per 10,000 adults. A listing is not opening hours: call before relying on one.'));
}

// How many kinds of place fall in each verdict, as one stacked bar.
function facBar(f) {
  var ORDER = [['none', 'None here', '#D9E3E5'], ['thin', 'Thin', '#CAD3FF'], ['below', 'Below US', '#A3B3FF'], ['typical', 'Typical', '#6F85F5'], ['above', 'Above US', '#1D2F9E']];
  var n = {}, tot = 0; f.forEach(function (x) { if (x.verdict) { n[x.verdict] = (n[x.verdict] || 0) + 1; tot++; } });
  if (!tot) return null;
  var parts = ORDER.filter(function (o) { return n[o[0]]; });
  var bar = el('div', { class: 'fac-bar', role: 'img', 'aria-label': 'Of ' + tot + ' kinds of place: ' + parts.map(function (o) { return n[o[0]] + ' ' + o[1].toLowerCase(); }).join(', ') });
  parts.forEach(function (o) { var sp = el('span'); sp.style.flex = String(n[o[0]]); sp.style.background = o[2]; bar.appendChild(sp); });
  return el('div', { class: 'fac-sum' }, bar, el('div', { class: 'fac-key', 'aria-hidden': 'true' }, parts.map(function (o) {
    var sw = el('span', { class: 'fac-sw' }); sw.style.background = o[2];
    return el('span', {}, sw, o[1] + ' ', el('b', {}, String(n[o[0]])));
  }), el('span', { class: 'ins-help' }, 'of ' + tot + ' kinds of place')));
}

// What the market model counted: every ZIP within 10 miles (at least the 10
// nearest, out to 25), described by its real reach; "within 25 miles" was
// wrong for the old 10-nearest catchment in a city (2026-10-22).
// Plain-language meanings for the model's words (UX plan 0.2, 2026-12-14).
// Shown under "Sources and definitions"; the result lines reuse the model's own labels and
// strategy text so they never disagree.
var GLOSSARY = [
  ['Opportunity score', 'A 0 to 100 summary of how promising this area is for the specialty: higher means more unmet need, harder-to-reach care and patients who can pay. It is a ranking aid, not a forecast of revenue.'],
  ['Patients need care here', 'How much care people here are likely to need (from CDC health measures and age) combined with how hard that care is to reach.'],
  ['A practice can make it here', 'How well the local insurance mix and incomes support a practice: commercial insurance pays more than Medicare, Medicare more than Medicaid.'],
  ['Need', 'Local rates of the conditions this specialty treats (CDC PLACES), compared with ZIPs across the US, and for some specialties the share of residents in an age group, compared with other ZIPs in the same state. Pediatrics, women\'s health, dermatology and behavior therapy rest on age alone.'],
  ['Access', 'Clinicians of this specialty per 1,000 adults who can reach them, counting real drive times (and walking for households without a car) where we have them, against the national rate. Higher access score means scarcer care.'],
  ['Pay', 'The insurance mix and household income here, ranked against other ZIPs in the same state.'],
  ['Area covered', 'The ZIPs whose residents are counted for this area: every ZIP within about 10 miles, widened in rural areas.'],
  ['Confidence', 'How much of the score rests on local data rather than fallbacks. Low confidence means read the score as a rough guide.'],
  ['HPSA', 'A federal Health Professional Shortage Area designation. Shown for comparison only; it is not part of the score.'],
  ['Competitors (not scored)', 'How close the nearest practice of the same specialty is. Shown as a fact; it is not part of the score.']
];
function glossaryBody() {
  var L = MarketModel.LABELS, arch = MarketModel.ARCHETYPES;
  var row = function (a, b) { return el('p', {}, el('b', {}, a + ': '), b); };
  return [GLOSSARY.map(function (g) { return row(g[0], g[1]); }), el('h3', {}, 'The results'),
    Object.keys(arch).map(function (k) { return row(L[k] + (k === 'crowded_premium' ? ' (patients can pay)' : k === 'saturated' ? ' (weaker coverage)' : ''), plain(arch[k].strategy)); }),
    row(MarketModel.UNTESTED_LABEL, 'Need is high and clinicians are few, but there is no hospital data to check this specialty\'s scores against.')];
}

// The openings line when no specialty is chosen. MarketModel.openings holds the rule
// that /providers uses too: need is high and supply is thin, and the back-test
// did not go against the specialty. Never the top score alone (2026-12-22).
function openingFinding(specs, where) {
  if (!window.MarketModel || !MarketModel.openings) return ['neutral', 'Biggest opening', 'The list of openings could not be loaded.'];
  var open = MarketModel.openings(specs);
  if (!open.length) {
    return specs.some(function (x) { return x.archetype !== 'insufficient'; })
      ? ['neutral', 'No strong openings', 'No specialty qualifies in ' + where + '. We name one only when modelled need is high and supply is thin, and leave out those whose scores did not hold up against hospital data.']
      : ['neutral', 'Biggest opening', 'Not enough data to name an opening in ' + where + '.'];
  }
  var note = function (x) { return x.tested ? '' : ' (score not yet tested against hospital data)'; };
  var next = open.slice(1, 3).map(function (x) { return x.specialty + ' at ' + x.score + note(x); });
  return [open[0].score >= 70 ? 'good' : 'neutral', 'Biggest opening',
    open[0].specialty + ' scores ' + open[0].score + ', ' + MarketModel.labelFor(open[0].archetype, open[0].specialty).toLowerCase() + (open[0].archetype === 'prime' && !open[0].tested ? '' : note(open[0])) + ', in ' + where +
    (next.length ? '. Next ' + (next.length > 1 ? 'are ' : 'is ') + next.join(' and ') : '') + '.'];
}

function catchWords(d) {
  var c = d && d.catchment;
  if (!c) return 'the area';
  var n = Math.max(0, (c.zip_count || 1) - 1);
  return n ? 'this ZIP and its ' + n + ' nearest (within ' + c.furthest_miles + ' mi)' : 'this ZIP alone';
}

/* ---------- 5b. Market model: archetype, factors, ranked specialties ------ */
var focusSpec = null, showAllSpecs = false;
var ARCH_TONE = { prime: 'good', unserved: 'good', safety_net: 'warm', latent: 'warm', balanced: 'neutral',
  crowded_premium: 'cool', saturated: 'bad', insufficient: 'muted' };
var FACTORS = [
  ['need', 'Health need', 'How common the conditions this specialty treats are here (compared with US ZIPs) and how many residents are in the ages it serves (compared with ZIPs in the state)'],
  ['access', 'Access gap', 'Higher when there are fewer clinicians per adult than nationally'],
  ['pay', 'Ability to pay', 'What local coverage typically pays (commercial, Medicare, Medicaid, uninsured) and household income, ranked within the state']
];
// Competition is shown as a fact, not scored (2026-11-19: the back-test found
// new clinicians set up near competitors, not away from them).
function ordinal(v) {
  var n = Math.round(v), t = n % 100, u = n % 10;
  return n + (t >= 11 && t <= 13 ? 'th' : u === 1 ? 'st' : u === 2 ? 'nd' : u === 3 ? 'rd' : 'th');
}
function concLine(c) {
  const lvl = c.level === 'high' ? 'highly concentrated' : c.level === 'moderate' ? 'moderately concentrated' : 'not concentrated';
  return lvl + ' (HHI ' + c.hhi.toLocaleString() + ', ' + c.clinicians.toLocaleString() + ' Medicare clinicians in ' + c.groups.toLocaleString() + ' groups, ' + c.area + ')' +
    (c.top_group && c.top_share != null ? '. Largest group: ' + c.top_group + ', ' + c.top_share + '%' : '');
}
// where: what the listing count covers, in words (catchWords).
function evidenceLine(k, e, where) {
  where = where || 'the area scored';
  if (!e) return 'No data for this area';
  if (k === 'need') {
    // Each figure names what it is ranked against: US ZIPs for a health
    // measure, the state's ZIPs for an age share.
    var vs = function (x) { return MarketModel.needVs(x); };
    var top = (e.parts || []).slice().sort(function (a, b) { return b.percentile - a.percentile; }).slice(0, 3);
    if (!top.length) return '';
    var same = top.every(function (x) { return vs(x) === vs(top[0]); });
    return top.map(function (x) { return (x.label || x.measure) + ' ' + ordinal(x.percentile) + (same ? '' : ' of ' + vs(x)); }).join(' · ') +
      (same ? ' (percentile' + (top.length > 1 ? 's' : '') + ' among ' + vs(top[0]) + ')' : ' (percentiles)');   // inverted labels already say "missed"
  }
  if (k === 'access' && e.basis === 'e2sfca') return 'Drive-time access: ' + e.per_1k + ' per 1,000 adults within about ' + e.catchment_minutes + ' minutes (distance-weighted, shared with every community that drives there) vs ' + e.national_per_1k + ' nationally · ' + fmtN(e.clinicians) + ' listed in ' + where + (e.cutoff_basis === 'observed_travel' ? ' · cut-off longer in rural counties, from how far patients there are observed to travel (not outcome-tested)' : '');
  if (k === 'access' && !e.clinicians) return 'None listed in ' + where + (e.national_per_1k ? ' (' + e.national_per_1k + ' per 1,000 nationally)' : '');
  if (k === 'access') return fmtN(e.clinicians) + ' listed in ' + where + (e.per_1k != null ? ', ' + e.per_1k + ' per 1,000 adults' : '') +
    (e.national_per_1k ? ' vs ' + e.national_per_1k + ' nationally' : ' (no national rate to compare with)');
  if (k === 'pay') {
    var det = e.income_detail, mx = e.payer_mix;
    if (e.basis === 'payer_yield' && mx) {
      return 'Payer yield ' + ordinal(e.yield_pct) + ' in state · coverage ' + mx.commercial_pct + '% commercial, ' + mx.medicare_pct + '% Medicare, ' + mx.medicaid_pct + '% Medicaid, ' + mx.uninsured_pct + '% uninsured' +
        (det && det.median_income != null ? ' · median household income ' + (det.median_income > 250000 ? '$250,000+' : '$' + fmtN(det.median_income)) : '') + ' (coverage types overlap)';
    }
    if (e.income_basis === 'acs' && det) {
      return 'Insured ' + ordinal(e.insured_pct) + (det.median_income != null ? ' · median household income ' + (det.median_income > 250000 ? '$250,000+' : '$' + fmtN(det.median_income)) + ' (' + ordinal(det.median_pct) + ')' : '') +
        (det.share_100k != null ? ' · ' + det.share_100k + '% of households at $100k+ (' + ordinal(det.share_100k_pct) + ')' : '') +
        (det.poverty_rate != null ? ' · ' + det.poverty_rate + '% in poverty' : '') + ', percentiles in state';
    }
    return 'Insured ' + ordinal(e.insured_pct) + (e.income_pct != null ? ' · $75k+ households ' + ordinal(e.income_pct) : '') + ' percentile in state';
  }
  if (k === 'shortage') return 'HPSA ' + e.hpsa + ' of ~25, ' + e.discipline + ' care, ' + (e.basis === 'county' ? 'this county' : 'state median');
  if (k === 'competition') return e.nearest_miles == null ? 'None listed in ' + where : 'Nearest ' + e.nearest_miles + ' mi away';
  return '';
}
// The specialty the verdict and procedures cards open on. The map's filter (or
// a pick in the card) outranks the practice's own specialty, and both show
// their real score and label. With neither, null: the page asks (2026-12-28,
// the owner's request; "houston" used to open on the first opening's score).
function pickHeadline(M) {
  var by = {}; M.specialties.forEach(function (x) { by[x.specialty] = x; });
  var sel = $('specialty-select');
  var chosen = focusSpec || (sel && sel.value) || null;
  var own = mySpec && mySpec.label;
  if (chosen && by[chosen]) return by[chosen];
  return (own && by[own]) || null;
}
// A pick we list but do not score (the map can show it; the verdict cannot).
function unscoredNote(M, h) {
  var c = chosenSpec();
  if (!c || M.specialties.some(function (x) { return x.specialty === c; })) return null;
  return c + ' is on the map but has no score' + (h ? ', so this shows ' + h.specialty + ' instead.' : '.');
}
// A pick made inside the answer: share it, then go up to the new answer.
function pickInPanel(label) {
  applySpecialty(label);
  var there = curPlace === 'where', t = there ? $('wh-head') : $('an-head');
  if (t) t.focus({ preventScroll: true });
  if (!there) $('place-answer').scrollTop = 0;
}
function rankSpecs(M) {
  return M.specialties.slice().sort(function (a, b) {
    var ia = a.archetype === 'insufficient' || a.score == null, ib = b.archetype === 'insufficient' || b.score == null;
    return ia !== ib ? (ia ? 1 : -1) : (b.score || 0) - (a.score || 0);
  });
}

// The three reasons. One explanation opens at a time, across the full width under
// them (or straight under its own reason where they stack), so opening one never
// stretches the other two.
function whyRow(reasons) {
  var row = el('div', { class: 'an-why' }), items = [];
  var show = function (key) {
    openFolds.why = key;
    items.forEach(function (x) { var on = x.key === key; x.btn.setAttribute('aria-expanded', String(on)); x.body.hidden = !on; });
  };
  reasons.forEach(function (r) {
    var m = MARKS[r.mark], id = 'an-why-' + r.key;
    var btn = el('button', { type: 'button', class: 'an-reason m-' + r.mark, 'aria-controls': id, onclick: function () { show(openFolds.why === r.key ? null : r.key); } },
      el('i', { 'aria-hidden': 'true' }, m[0]), el('span', {}, el('b', {}, el('span', { class: 'sr-only' }, m[1]), r.title), el('span', { class: 'an-short' }, r.short)));
    var body = el('div', { class: 'an-body an-whybody', id: id }, r.full.map(function (t) { return el('p', {}, t); }), r.sources.length ? el('p', { class: 'ins-src' }, sourceLine(r.sources)) : null);
    items.push({ key: r.key, btn: btn, body: body });
    row.appendChild(btn); row.appendChild(body);
  });
  show(openFolds.why || null);
  return row;
}
var MARKS = { up: ['✓', 'Helps: '], down: ['−', 'Hurts: '], flat: ['•', 'Neutral: '], unknown: ['?', 'Not measured: '] };
function paintModel(p, d, M) {
  var h = pickHeadline(M);
  if (!h) { paintChoose(p, d, M); return; }
  var a = AnswerWords.build(d, h), notes = [unscoredNote(M, h), widerSearch(d) ? '' : anchorNote].filter(Boolean);
  var wide = widerSearch(d), head = wide ? headAround(a.head, scoredPlace(d.zip)) : a.head;
  say(h.specialty + inWords(placeWords()) + ': ' + head);
  p.appendChild(el('article', { class: 'ins-model an t-' + a.tone, 'data-zip': d.zip, 'data-spec': h.specialty, 'aria-labelledby': 'an-head' },
    el('div', { class: 'an-top' },
      el('div', { class: 'an-res' }, el('h2', { id: 'an-head', tabindex: '-1' }, head), wide ? wideNote(wide) : null, el('p', { class: 'an-sub' }, a.sub),
        notes.map(function (n) { return el('p', { class: 'an-small ins-auto' }, n); }), el('p', { class: 'an-small ins-auto', id: 'an-fewer' }, fewerNote(h))),
      el('div', { class: 'an-score' }, el('p', { class: 'an-num' }, el('b', {}, a.score == null ? '--' : String(a.score)), el('span', {}, 'of 100'), tip('the score', a.scoreLine)))),
    whyRow(a.reasons),
    (function () {
      var s = el('details', { class: 'an-sure' }, el('summary', {}, el('span', { class: 'an-sureh' }, 'How sure are we?'),
          el('span', {}, el('b', {}, 'Local data: ' + a.sure.data[0]), ', ' + a.sure.data[1]), el('span', {}, el('b', {}, 'Track record: ' + a.sure.record[0]), ', ' + a.sure.record[1])),
        el('div', { class: 'an-body' }, el('p', {}, a.sure.track), a.sure.notes.map(function (n) { return el('p', {}, plain(n)); }),
          el('p', { class: 'an-small' }, 'Model ' + M.version + ', scored ' + new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) + '. A score is a guide to where to look, not proof of demand.')));
      if (openFolds.sure) s.open = true;
      s.addEventListener('toggle', function () { openFolds.sure = s.open; });
      return s;
    })(),
    el('p', { class: 'an-small an-area' }, a.area)));

  p.appendChild(el('div', { class: 'an-next' },
    el('button', { type: 'button', class: 'an-btn main', onclick: function () { switchTab('where'); } }, 'See nearby ZIPs'),
    el('button', { type: 'button', class: 'an-btn', onclick: function () {
      switchTab('ai');
      if (window.PPAssistant) window.PPAssistant.ask('Walk me through this market: what drives the score, and what would you do here?');
    } }, 'Ask why')));
  p.appendChild(el('div', { class: 'an-folds' },
    fold('score', 'How the score is built', scoreBody(d, M, h)),
    fold('others', 'Other specialties here', rankBody(d, M, h)),
    fold('whatif', 'What if more clinicians opened here?', whatIfCard(d, h)),
    profile ? fold('mine', 'Where my practice stands', standBody(d)) : null,
    fold('sources', 'Sources and definitions', [sourcesBody(d), el('h3', {}, 'What these words mean'), glossaryBody()])));
}

// Nobody chose a specialty (2026-12-28, the owner's request): ask, and offer the five
// strongest openings as buttons. No score leads. The answer and Where both draw this.
function askSpec(d, M, where) {
  var id = 'ask-spec-' + where, sel = el('select', { id: id, class: 'ins-spec' }, el('option', { value: '' }, 'Choose a specialty'),
    M.specialties.map(function (x) { return x.specialty; }).sort().map(function (s) { return el('option', { value: s }, s); }));
  sel.addEventListener('change', function () { if (sel.value) pickInPanel(sel.value); });
  var around = catchWords(d).replace('this ZIP', 'ZIP ' + d.zip), five = MarketModel.openings(M.specialties).slice(0, 5);
  return el('div', { class: 'an-ask' },
    el('label', { class: 'sr-only', for: id }, 'What kind of care?'), sel,
    five.length ? [el('h3', {}, five.length === 1 ? 'The only opening here' : five.length < 5 ? 'The only ' + ['two', 'three', 'four'][five.length - 2] + ' openings here' : 'The five strongest openings here'),
      el('div', { class: 'an-five' }, five.map(function (x) {
        return el('button', { type: 'button', class: 'an-btn', onclick: function () { pickInPanel(x.specialty); } }, el('span', {}, x.specialty), el('small', {}, MarketModel.labelFor(x.archetype, x.specialty)));
      })),
      el('p', { class: 'an-small' }, 'Counted across ' + around + '. Need is high and few are listed.')] : el('p', { class: 'an-small' }, openingFinding(M.specialties, around)[2]));
}
function paintChoose(p, d, M) {
  var wide = widerSearch(d);
  say('What kind of care? Choose a specialty to see its answer for ' + placeWords() + '.');
  p.appendChild(el('article', { class: 'ins-model an t-flat', 'data-zip': d.zip, 'data-spec': '', 'aria-labelledby': 'an-head' },
    el('div', { class: 'an-res' }, el('h2', { id: 'an-head', tabindex: '-1' }, 'What kind of care?'),
      wide ? el('p', { class: 'an-sub' }, 'The openings below are around ' + scoredPlace(d.zip) + ', not all of ' + wide.name + '.') : null,
      [unscoredNote(M, null), wide ? '' : anchorNote].filter(Boolean).map(function (n) { return el('p', { class: 'an-small ins-auto' }, n); }),
      askSpec(d, M, 'answer'))));
  p.appendChild(el('div', { class: 'an-folds' }, fold('others', 'Every specialty here, by score', rankBody(d, M, null)),
    profile ? fold('mine', 'Where my practice stands', standBody(d)) : null,
    fold('sources', 'Sources and definitions', [sourcesBody(d), el('h3', {}, 'What these words mean'), glossaryBody()])));
}
// The map can show fewer kinds of listing than the score counts: "pediatricians" shows the
// physicians, and the score counts everyone listed in pediatrics. One sentence, or ''.
function fewerNote(h) {
  var f = h && mapFewer(TaxonomyMap.codesFor(h.specialty));
  if (!f) return '';
  return (f === 'types' && types ? 'The map shows only ' + typeWords(types.name) : 'The map leaves some types out') + '; the score counts everyone in ' + MarketModel.lowerName(h.specialty).replace(/ \(.*\)$/, '') + '.';
}
// One ZIP was searched and nobody of the kind asked for is listed in it: offer the same
// search within 10 miles (2026-12-28). Never when some of its listings failed to load.
function noneInZip() {
  var none = search.state === 'none', zip = none ? search.q : loadedQ, label = chosenSpec(), zero;
  if (!/^\d{5}$/.test(zip || '') || (search.state && !none) || homePending) return null;
  if (none) { if (search.msg !== 'No providers found') return null; }
  else {
    var codes = types ? types.codes : label ? TaxonomyMap.codesFor(label) : [];
    if (partLoaded || !codes.length || !zipsWithClinics.size) return null;
    zero = new Set(codes);
    for (var a in groupedData) if (groupedData[a].practices.some(function (r) { return zip5(r['ZIP Code']) === zip && zero.has(r['Taxonomy Code']); })) return null;
  }
  var w = types ? typeWords(types.name) : label ? MarketModel.lowerName(label) : '';
  return { zip: zip, words: !w ? 'No listings were found in ZIP ' + zip + '.' : isJob(w) ? 'No ' + w + ' are listed in ZIP ' + zip + '.' : 'No ' + w + ' listings were found in ZIP ' + zip + '.' };
}
function widen(zip) { return el('button', { type: 'button', class: 'an-btn', onclick: function () { omniSearch('within ' + AskBox.NEAR_MILES + ' miles of ' + zip); } }, 'Search within ' + AskBox.NEAR_MILES + ' miles'); }
// What depends on the map's listings: drawn after each redraw of the map and of the answer.
function paintMapNotes() {
  var n = $('an-fewer'), M = n && modelOf(lastScore), t = M ? fewerNote(pickHeadline(M)) : '', none = noneInZip(), box = $('an-none'), host = $('map-notes'), old = $('map-none');
  if (n && n.textContent !== t) n.textContent = t;
  if (box && box.dataset.for !== (none ? none.words : '')) {
    box.dataset.for = none ? none.words : '';
    box.textContent = '';
    if (none) box.append(el('p', {}, none.words), widen(none.zip));
  }
  if (old && (!none || old.dataset.zip !== none.zip)) old.remove();
  if (none && host && !$('map-none')) { var b = widen(none.zip); b.id = 'map-none'; b.dataset.zip = none.zip; host.appendChild(b); }
}
(function () {
  var base = window.onGroupingCounts;
  window.onGroupingCounts = function () { base.apply(this, arguments); paintMapNotes(); };
})();

// Every input, its weight and the evidence behind it.
function scoreBody(d, M, h) {
  var W = h.weights || M.weights || {};   // per specialty since 2026-11-20
  return [
    h.scores ? el('p', {}, 'Patients need care here: ', el('b', {}, h.scores.patient_need == null ? 'n/a' : String(h.scores.patient_need)), '. A practice can make it here: ', el('b', {}, h.scores.viability == null ? 'n/a' : String(h.scores.viability)), '. Both are out of 100.') : null,
    el('div', { class: 'ins-factors' }, FACTORS.map(function (f) {
      var v = h.factors[f[0]], missing = v == null;
      return el('div', { class: 'ins-factor' + (missing ? ' missing' : ''), title: f[2] },
        el('div', { class: 'ins-fhead' },
          el('b', {}, f[1]),
          el('span', { class: 'ins-fw' }, W[f[0]] ? Math.round(W[f[0]] * 100) + '% weight' : 'shown, not counted'),
          el('span', { class: 'ins-fv' }, missing ? 'n/a' : String(v))),
        el('div', { class: 'ins-bar' }, el('i', { style: 'width:' + (missing ? 0 : v) + '%' })),
        el('div', { class: 'ins-fev' }, evidenceLine(f[0], h.evidence[f[0]], catchWords(d))));
    })),
    h.evidence.competition ? el('p', {}, 'Competitors, not scored: ' + evidenceLine('competition', h.evidence.competition)) : null,
    h.evidence.concentration ? el('p', {}, 'Market concentration, not scored: ' + concLine(h.evidence.concentration)) : null,
    countsLine(d, h) ? el('p', { class: 'ins-counts' }, countsLine(d, h)) : null,
    el('p', { class: 'ins-src' }, 'The federal shortage score is not counted. It is in Area facts, under Supply and care. ' + sourceLine(['cdc_places', 'census_acs', 'nppes', 'drive_time', 'benchmarks']))];
}

// Every specialty here: the openings, then those with nobody listed, then all.
function rankBody(d, M, h) {
  var ranked = rankSpecs(M), shown = showAllSpecs ? ranked : ranked.slice(0, 8), open = MarketModel.openings(M.specialties);
  var unserved = M.specialties.filter(function (x) { return x.clinicians === 0; }).map(function (x) { return x.specialty; });
  var row = function (x) {
    return el('li', {}, el('button', { type: 'button', class: h && x.specialty === h.specialty ? 'on' : '', onclick: function () { pickInPanel(x.specialty); } },
      el('span', { class: 'ins-rname' }, x.specialty),
      el('span', { class: 'ins-achip t-' + (ARCH_TONE[x.archetype] || 'neutral') }, labelOf(x)),
      el('b', {}, x.score == null ? '--' : String(x.score))));
  };
  return [
    el('p', {}, 'For ' + catchWords(d).replace('this ZIP', 'ZIP ' + d.zip) + '.'),
    el('h3', {}, 'Openings'),
    open.length ? el('ol', { class: 'ins-rank' }, open.map(row)) : el('p', {}, openingFinding(M.specialties, catchWords(d))[2]),
    unserved.length ? el('p', {}, el('b', {}, 'None listed nearby: '), unserved.join(', ') + '. That alone is not an opening.') : null,
    el('h3', {}, 'All ' + ranked.length + ', by score'),
    el('ol', { class: 'ins-rank' }, shown.map(row)),
    ranked.length > 8 ? el('button', { type: 'button', class: 'ins-more', onclick: function () { showAllSpecs = !showAllSpecs; paintInsights(); } },
      showAllSpecs ? 'Show top 8' : 'Show all ' + ranked.length) : null,
    el('p', { class: 'ins-src' }, 'Model ' + M.version + '. ' + (M.benchmarks === 'specialty'
      ? 'Benchmarked against national rates per specialty.' : 'National per-specialty rates did not load, so supply is left out of the score.'))];
}

// The provider's own specialty, in whatever area is on screen.
function standBody(d) {
  var myLabel = mySpec && mySpec.label, comp = competitors(myLabel);
  var g = ((d.model && d.model.specialties) || []).filter(function (x) { return x.specialty === myLabel; })[0], out = [];
  if (g) {
    var acc = (g.evidence && g.evidence.access) || {};
    out.push(el('p', {}, el('b', {}, myLabel + ' in ZIP ' + d.zip + ': ' + labelOf(g) + ', ' + (g.score == null ? 'no score' : g.score + ' of 100') + '.')));
    out.push(el('p', {}, fmtN(g.clinicians) + ' ' + MarketModel.lowerName(myLabel) + ' listings in ' + catchWords(d) + ' serve about ' + fmtN(d.catchment && d.catchment.adults_18plus) + ' adults.' +
      (acc.per_1k != null && acc.national_per_1k != null
        ? ' That is ' + Number(acc.per_1k).toFixed(2) + ' per 1,000 adults' + (acc.basis === 'e2sfca' ? ' within about ' + acc.catchment_minutes + ' minutes by car' : '') + ', against ' + Number(acc.national_per_1k).toFixed(2) + ' nationally.' : '')));
  } else out.push(el('p', {}, myLabel ? myLabel + ' is searchable but not scored as a market.' : 'Your specialty could not be matched to one we score.'));
  out.push(el('p', {}, 'On the map right now, ' + inPlace() + ': ', el('b', {}, fmtN(comp.total)), ' others in your specialty' + (comp.verified === null ? '. Choose it as the specialty to see how many are verified.' : ', '),
    comp.verified === null ? null : el('b', {}, fmtN(comp.verified)), comp.verified === null ? null : ' verified on ProviderPulse.' + (comp.total && !comp.verified ? ' Being verified with insurance and hours listed sets you apart.' : '')));
  out.push(el('div', { class: 'ins-actions' },
    el('a', { class: 'ins-btn', href: '/portal#/competition' }, 'See competitors'),
    el('a', { class: 'ins-btn', href: '/portal#/listing' }, 'Improve your listing')));
  out.push(el('p', { class: 'ins-src' }, sourceLine(['nppes', 'census_acs'])));
  return out;
}
function sourcesBody(d) {
  return [el('ul', { class: 'an-list' }, ['cdc_places', 'census_acs', 'nppes', 'drive_time', 'benchmarks', 'medicare_enrollment', 'sahie'].map(function (k) {
    return el('li', {}, sourceLine([k]).replace(/^Source: /, ''));
  })), el('p', { class: 'ins-src' }, 'Read for this score: ' + (d.sources || []).join(' · '))];
}

/* "What if?": re-score this ZIP and specialty with N more clinicians. Supply
   only; the server's assumptions text is shown with every result. */
var scen = null;   // { zip, spec, n, status: 'loading'|'ok'|'error', data }
function runScenario(zip, spec, n) {
  scen = { zip: zip, spec: spec, n: n, status: 'loading' };
  paintInsights();
  var me = scen;
  var q = '?zip=' + encodeURIComponent(zip) + '&specialty=' + encodeURIComponent(spec) + '&add=' + n +
    (profile && /^\d{10}$/.test(String(profile.npi || '')) ? '&npi=' + profile.npi : '');
  fetch('/.netlify/functions/market-score' + q)
    .then(function (r) { return r.json(); })
    .then(function (d) {
      if (scen !== me) return;
      var sc = d && d.model && d.model.scenario;
      me.status = sc ? 'ok' : 'error'; me.data = sc; paintInsights();
    })
    .catch(function () { if (scen === me) { me.status = 'error'; paintInsights(); } });
}
function whatIfCard(d, h) {
  var mine = scen && scen.zip === d.zip && scen.spec === h.specialty ? scen : null;
  var row = function (label, before, after) {
    return el('div', { class: 'wi-row' }, el('span', {}, label), el('b', {}, String(before == null ? 'n/a' : before)),
      el('i', { 'aria-hidden': 'true' }, '→'), el('b', {}, String(after == null ? 'n/a' : after)));
  };
  var out = el('div', { class: 'wi' },
    el('p', { class: 'wi-ask' }, 'How would ' + MarketModel.lowerName(h.specialty) + ' in ZIP ' + d.zip + ' score if more opened here?'),
    el('div', { class: 'wi-btns' }, [1, 2, 3].map(function (n) {
      return el('button', { type: 'button', class: 'wi-btn' + (mine && mine.n === n ? ' on' : ''),
        onclick: function () { runScenario(d.zip, h.specialty, n); } }, n === 1 ? '1 more' : n + ' more');
    })));
  if (mine && mine.status === 'loading') out.appendChild(el('p', { class: 'wi-note' }, 'Re-scoring…'));
  if (mine && mine.status === 'error') out.appendChild(el('p', { class: 'wi-note' }, 'The scenario could not be scored for this ZIP and specialty.'));
  if (mine && mine.status === 'ok' && mine.data) {
    var sc = mine.data, b = sc.before, a = sc.after;
    out.appendChild(el('div', { class: 'wi-grid' },
      el('div', { class: 'wi-head' }, el('span', {}, ''), el('b', {}, 'Now'), el('i', {}), el('b', {}, 'With ' + sc.added)),
      row('Score', b.score, a.score),
      row('Result', b.archetype, a.archetype),
      row('Clinicians nearby', b.clinicians, a.clinicians),
      row('Per 1,000 adults', b.listings_per_1k_adults, a.listings_per_1k_adults),
      row('Room from competitors', b.factors.competition, a.factors.competition),
      row('Access gap', b.factors.access, a.factors.access)));
    out.appendChild(el('p', { class: 'wi-note' }, plain(sc.assumptions)));
  }
  return out;
}

function titleWord(s) { return String(s || '').toLowerCase().replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); }); }

/* ---------- 6. a provider's dashboard opens on their own area ------------- */
// Open the link's place now: opening Answer first would drop it from the link.
switchTab({ answer: 'insights', where: 'where', facts: 'demographics', ask: 'ai' }[linkPlace(location.hash || '')], true);
paintInsights();
if (isProviderAcct) {
  fetch('/.netlify/functions/profile', { headers: authHeadersSync() })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      profile = d && d.role === 'provider' ? d.profile : null;
      if (profile) mySpec = specFor(profile.taxonomy_desc);
      var zip = homeZip();
      if (homeBtn && zip) homeBtn.hidden = false;
      // A deep link (#zip=..., #goto=...) wins over home; with neither, the
      // search welcome takes over from "Loading your market".
      // Opening home keeps "Loading your market" up until the map covers it.
      var openingHome = !location.hash && zip;
      if (openingHome) {
        var i = $('addressInput'); if (i && !typing) i.value = zip;
        location.hash = homeHash();
      } else {
        homePending = false;
        paintWelcome();
      }
      paintInsights();
      // Only when opening home: a reopened link (#q=...&spec=...) keeps its own specialty.
      if (!profile || !openingHome) return;
      if (mySpec) window.ppSpecialty.preset(mySpec.label);
    })
    .catch(function () { homePending = false; paintWelcome(); paintInsights(); });
}

/* ---------- 7. Ask AI: the market assistant ---------------------------------
   Replaces the old single-shot chat (which only saw clinics loaded in the
   browser and sent its own system prompt). Talks to market-assistant.js,
   which runs in steps: a response with done:false is continued until done.
   The API conversation (`api`) is stored and echoed exactly as the server
   returned it; `ui` is what we draw. Model output is rendered by building DOM
   nodes from a small markdown subset, never through innerHTML. */
(function assistant() {
  var panel = $('ai-panel');
  if (!panel) return;
  var KEY = 'pp.dash.chat.v1';
  var chat = { api: [], ui: [] };
  try { var saved = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (saved && Array.isArray(saved.api)) chat = saved; } catch (e) {}
  // A reload mid-answer leaves nothing running; don't draw a spinner for it.
  chat.ui.forEach(function (m) {
    if (m.pending) { m.pending = false; if (!m.text) { m.text = 'Interrupted. Ask again to continue.'; m.error = true; } }
  });
  var busy = false;

  while (panel.firstChild) panel.removeChild(panel.firstChild);
  var list = el('div', { class: 'as-list', id: 'ai-messages', role: 'log', 'aria-live': 'polite' });
  var input = el('textarea', { id: 'ai-input', class: 'as-input', rows: '1', placeholder: 'Your question', 'aria-label': 'Your question' });
  var send = el('button', { type: 'button', class: 'as-send', onclick: function () { ask(input.value); } }, 'Ask');
  panel.appendChild(el('div', { class: 'as-head' },
    el('div', {}, el('b', {}, 'Ask a question'), tip('the answers', 'Answers use the same data as the rest of this dashboard: the market model, federal provider listings, Medicare and Medicaid billing, Census and CDC data. Every figure is checked against that data before you see it. Treat answers as a starting point, not advice.'), el('span', { class: 'as-sub', id: 'as-sub' })),
    el('button', { type: 'button', class: 'as-new', id: 'as-new', onclick: function () { if (busy) return; chat = { api: [], ui: [] }; save(); draw(); } }, 'New chat')));
  panel.appendChild(list);
  panel.appendChild(el('div', { class: 'as-compose' }, input, send));
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(input.value); } });
  input.addEventListener('input', function () { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 140) + 'px'; });

  var listeners = [];
  function save() {
    try { sessionStorage.setItem(KEY, JSON.stringify(chat)); } catch (e) {}
    listeners.forEach(function (f) { try { f(); } catch (e) {} });
  }

  function currentSpec() { return sharedSpec(); }
  onSpecialty(function () { if (chat.ui.length) updateSub(); else draw(); });
  function context() {
    var a = $('addressInput');
    // 'mine' tells the assistant this is the provider's own area, which is
    // true only while their home ZIP is the one scored.
    var home = homeZip() && lastZip === homeZip();
    return { mode: home ? 'mine' : 'explore', zip: lastZip || null, specialty: currentSpec(), place: a ? a.value : '', area_zips: mapZips() };
  }
  // Every ZIP loaded on the map, for the assistant's get_area_profile: the
  // search's ZIPs plus every neighbor ring. Not procZips: clicking one ZIP to
  // see its numbers narrows procZips to that ZIP, and a Haltom City report
  // then covered 8 ZIPs while the map held dozens (2026-10-22).
  function mapZips() {
    var set = {};
    var add = function (x) { var v = String(x || '').split('-')[0].trim().padStart(5, '0'); if (/^\d{5}$/.test(v) && v !== '00000') set[v] = 1; };
    try { if (typeof zipsWithClinics !== 'undefined' && zipsWithClinics) zipsWithClinics.forEach(add); } catch (e) {}
    try { if (typeof neighborSeedZip !== 'undefined' && neighborSeedZip) add(neighborSeedZip); } catch (e) {}
    try { if (typeof neighborZipSet !== 'undefined' && neighborZipSet) neighborZipSet.forEach(add); } catch (e) {}
    if (!Object.keys(set).length) {
      try { if (typeof procZips !== 'undefined' && procZips) procZips.forEach(add); } catch (e) {}
      try { if (typeof zipDemographics !== 'undefined' && zipDemographics) Object.keys(zipDemographics).forEach(add); } catch (e) {}
    }
    try { if (typeof strayAreaZips !== 'undefined' && strayAreaZips) strayAreaZips.forEach(function (x) { delete set[x]; }); } catch (e) {}
    return Object.keys(set).slice(0, 300);
  }

  function suggestions() {
    var z = lastZip, spl = MarketModel.lowerName(currentSpec());
    if (!z) return ['Which specialties are underserved around 38017?', 'Compare 38017 and 38138 for dermatology', 'How many cardiologists are in Tennessee?'];
    if (!currentSpec()) return ['Which specialties have the biggest opening around ' + z + '?', 'What does the primary care market look like in ' + z + '?', 'Compare ' + z + ' with the ZIPs near it for mental health', 'Who lives around ' + z + ', and how are they insured?'];
    var arch = null;
    if (lastScore && lastScore.model && lastScore.model.specialties) {
      var hit = lastScore.model.specialties.filter(function (x) { return x.specialty === currentSpec(); })[0];
      if (hit) arch = labelOf(hit);
    }
    return [
      arch ? 'Why is ' + spl + ' "' + arch + '" in ' + z + '?' : 'What does the ' + spl + ' market look like in ' + z + '?',
      'Which specialties have the biggest opening around ' + z + '?',
      'Show me ' + spl + ' providers within 10 miles of ' + z,
      'Write a one-pager on opening a ' + spl + ' practice near ' + z
    ];
  }

  // ---- drawing --------------------------------------------------------------
  function updateSub() {
    var sub = $('as-sub');
    // The line above the places already names the place and specialty.
    if (sub) sub.textContent = lastZip ? '' : 'Choose a place first for answers about it.';
  }
  function draw() {
    while (list.firstChild) list.removeChild(list.firstChild);
    updateSub();
    // Before the first question the box comes first, with examples under it. After
    // that it sits below the conversation, as in any chat.
    panel.classList.toggle('fresh', !chat.ui.length);
    $('as-new').hidden = !chat.ui.length;
    if (!chat.ui.length) {
      list.appendChild(el('div', { class: 'as-empty' },
        el('p', {}, 'Examples'),
        el('div', { class: 'as-chips' }, suggestions().map(function (q) {
          return el('button', { type: 'button', class: 'as-chip', onclick: function () { ask(q); } }, q);
        }))));
      return;
    }
    chat.ui.forEach(function (m) { list.appendChild(bubble(m)); });
    list.scrollTop = list.scrollHeight;
  }

  function bubble(m) {
    if (m.role === 'divider') return el('div', { class: 'as-divider', role: 'separator' }, m.text);
    if (m.role === 'user') return el('div', { class: 'as-msg user' }, m.text);
    var box = el('div', { class: 'as-msg bot' + (m.error ? ' err' : '') });
    if (m.steps && m.steps.length) {
      box.appendChild(el('ul', { class: 'as-steps' }, m.steps.map(function (s, i) {
        var live = m.pending && i === m.steps.length - 1;
        return el('li', { class: live ? 'live' : '' }, el('i', { 'aria-hidden': 'true' }, live ? '' : '✓'), s);
      })));
    }
    if (m.pending) box.appendChild(el('div', { class: 'as-typing' }, el('span'), el('span'), el('span')));
    if (m.text) box.appendChild(renderMarkdown(m.text));
    var v = m.verification;
    if (v && m.text && !m.error) {
      if (v.unverified && v.unverified.length) {
        box.appendChild(el('div', { class: 'as-check warn' }, 'Could not trace to the data: ' + v.unverified.join(', ') + '. Treat these as unverified.'));
      } else if (v.checked > 0) {
        box.appendChild(el('div', { class: 'as-check ok' }, v.checked + (v.checked === 1 ? ' figure' : ' figures') + ' checked against the data'));
      }
    }
    if (m.figures && m.text && !m.error) box.appendChild(figuresFold(m));
    (m.corrected || []).forEach(function (t) { box.appendChild(el('div', { class: 'as-action' }, t)); });
    (m.actions || []).forEach(function (a) {
      if (a.type === 'provider_list') { box.appendChild(listCard(a)); return; }
      box.appendChild(el('div', { class: 'as-action' }, 'Map moved to: ' + [a.zip, a.specialty].filter(Boolean).join(' · ')));
    });
    (m.docs || []).forEach(function (d) { box.appendChild(docCard(d)); });
    if (m.error && m.retry) box.appendChild(el('button', { type: 'button', class: 'as-retry', onclick: m.retry }, 'Try again'));
    return box;
  }

  // The rest of the figures behind a short answer (2026-12-27): built and checked by
  // the server from the score already loaded. Closed until opened; a redraw keeps it.
  var figsOpen = typeof WeakSet === 'function' ? new WeakSet() : null;
  function figuresFold(m) {
    var f = m.figures, body = el('div', { class: 'as-figs-body' }, el('p', { class: 'as-figs-for' }, f.specialty + ' in ' + f.zip));
    (f.groups || []).forEach(function (g) {
      body.appendChild(el('h4', {}, g.title));
      body.appendChild(el('dl', {}, g.rows.map(function (r) { return el('div', {}, el('dt', {}, r[0]), el('dd', {}, r[1])); })));
    });
    if (f.left_out) body.appendChild(el('p', { class: 'as-check warn' }, f.left_out + (f.left_out === 1 ? ' figure is' : ' figures are') + ' left out: not traced to the data.'));
    body.appendChild(el('p', { class: 'ins-src' }, sourceLine(f.sources)));
    if (f.checked) body.appendChild(el('p', { class: 'as-check ok' }, f.checked + (f.checked === 1 ? ' figure' : ' figures') + ' here checked against the data'));
    var d = el('details', { class: 'as-figs' }, el('summary', {}, 'Show the figures'), body);
    if (figsOpen) {
      d.open = figsOpen.has(m);
      d.addEventListener('toggle', function () { figsOpen[d.open ? 'add' : 'delete'](m); });
    }
    return d;
  }

  // Markdown subset: headings, bullets, numbered lists, tables, bold, code.
  function inline(text, parent) {
    String(text).split(/(\*\*[^*]+\*\*|`[^`]+`)/g).forEach(function (part) {
      if (!part) return;
      if (/^\*\*[^*]+\*\*$/.test(part)) parent.appendChild(el('strong', {}, part.slice(2, -2)));
      else if (/^`[^`]+`$/.test(part)) parent.appendChild(el('code', {}, part.slice(1, -1)));
      else parent.appendChild(document.createTextNode(part));
    });
    return parent;
  }
  function renderMarkdown(md) {
    var root = el('div', { class: 'as-md' });
    var lines = String(md).replace(/\r/g, '').split('\n');
    var i = 0;
    while (i < lines.length) {
      var ln = lines[i];
      if (!ln.trim()) { i++; continue; }
      var h = ln.match(/^(#{1,4})\s+(.*)$/);
      if (h) { root.appendChild(inline(h[2], el(h[1].length <= 2 ? 'h4' : 'h5'))); i++; continue; }
      if (/^\s*\|/.test(ln)) {
        var rows = [];
        while (i < lines.length && /^\s*\|/.test(lines[i])) { rows.push(lines[i]); i++; }
        var table = el('table');
        var head = true;
        rows.forEach(function (r) {
          if (/^\s*\|[\s:\-|]+\|\s*$/.test(r)) { head = false; return; }
          var cells = r.trim().replace(/^\||\|$/g, '').split('|');
          table.appendChild(el('tr', {}, cells.map(function (c) { return inline(c.trim(), el(head ? 'th' : 'td')); })));
          if (head && rows.length === 1) head = false;
        });
        root.appendChild(el('div', { class: 'as-table' }, table));
        continue;
      }
      if (/^\s*([-*]|\d+[.)])\s+/.test(ln)) {
        var ordered = /^\s*\d/.test(ln);
        var listEl = el(ordered ? 'ol' : 'ul');
        while (i < lines.length && /^\s*([-*]|\d+[.)])\s+/.test(lines[i])) {
          listEl.appendChild(inline(lines[i].replace(/^\s*([-*]|\d+[.)])\s+/, ''), el('li')));
          i++;
        }
        root.appendChild(listEl);
        continue;
      }
      var para = [];
      while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|\s*\||\s*([-*]|\d+[.)])\s+)/.test(lines[i])) { para.push(lines[i].trim()); i++; }
      root.appendChild(inline(para.join(' '), el('p')));
    }
    return root;
  }

  // find_providers' full list (name, NPI, address, phone, fax), as a CSV.
  function listCard(a) {
    var rows = a.rows || [];
    var cols = ['name', 'type', 'taxonomy', 'npi', 'address', 'city', 'state', 'zip', 'phone', 'fax', 'fax_via_org', 'fax_via_org_name', 'miles'];
    var cell = function (v) { v = v == null ? '' : String(v); if (/^[=+\-@]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var withFax = rows.filter(function (r) { return r.fax || r.fax_via_org; }).length;
    return el('div', { class: 'as-doc' },
      el('div', { class: 'as-doc-head' }, el('span', { class: 'as-doc-kind' }, 'Provider list'), el('b', {}, a.title || 'Providers')),
      el('div', { class: 'as-check' }, rows.length + ' listings, ' + withFax + ' with a fax number' + (a.incomplete ? '. The lookup was incomplete, so this list is a floor.' : '.')),
      el('div', { class: 'as-doc-actions' }, el('button', { type: 'button', class: 'as-doc-btn', onclick: function () {
        var csv = cols.join(',') + '\n' + rows.map(function (r) { return cols.map(function (c) { return cell(r[c]); }).join(','); }).join('\n');
        var link = el('a', { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), download: (a.title || 'providers').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') + '.csv' });
        document.body.appendChild(link); link.click(); link.remove();
      } }, 'Download CSV')));
  }

  var KIND = { market_memo: 'Market memo', expansion_one_pager: 'Expansion one-pager', client_pitch: 'Client pitch' };
  // Saved reports (UX plan 1.5, 2026-12-14, the user's choice: this browser
  // only). Title, kind, body, the area it covered and when it was saved, in
  // localStorage; nothing is stored on our side. At most SAVED_MAX; a full
  // browser store says so instead of dropping the report silently.
  var SAVED_KEY = 'pp.dash.savedReports', SAVED_MAX = 30;
  function savedReports() {
    try { var v = JSON.parse(localStorage.getItem(SAVED_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  function writeSaved(list) {
    try { localStorage.setItem(SAVED_KEY, JSON.stringify(list)); return true; } catch (e) { return false; }
  }
  function isSaved(d) { return savedReports().some(function (s) { return s.id === d.id && s.body === d.body; }); }
  function saveReport(d) {
    var n = mapZips().length;
    var area = (lastZip ? (n > 1 ? n + ' ZIPs around ' + lastZip : 'ZIP ' + lastZip) : '') + (currentSpec() ? ' · ' + currentSpec() : '');
    var list = savedReports().filter(function (s) { return s.id !== d.id; });
    list.unshift({ id: d.id || ('r' + Date.now()), kind: d.kind, title: d.title, body: d.body, area: area, saved: new Date().toISOString(),
      corrected: d.corrected || undefined, unverified: d.unverified && d.unverified.length ? d.unverified : undefined });
    if (list.length > SAVED_MAX) list = list.slice(0, SAVED_MAX);
    var ok = writeSaved(list);
    listeners.forEach(function (f) { try { f(); } catch (e) {} });
    return ok;
  }
  function removeSaved(id) {
    writeSaved(savedReports().filter(function (s) { return s.id !== id; }));
    listeners.forEach(function (f) { try { f(); } catch (e) {} });
  }
  function docCard(d, opts) {
    opts = opts || {};
    var body = renderMarkdown(d.body);
    var card = el('div', { class: 'as-doc collapsed' },
      el('div', { class: 'as-doc-head' }, el('span', { class: 'as-doc-kind' }, KIND[d.kind] || 'Document'), el('b', {}, d.title)),
      d.unverified && d.unverified.length ? el('div', { class: 'as-check warn' }, 'Could not trace to the data: ' + d.unverified.join(', ') + '. Check these before sharing.') : null,
      d.corrected ? el('div', { class: 'as-check' }, 'Corrected in ' + d.corrected + (d.corrected === 1 ? ' place' : ' places') + ' after it was written. Copies you already sent or downloaded are not updated.') : null,
      d.more ? el('div', { class: 'as-check' }, 'Part ' + d.part + ' written; the rest is on its way.') : null,
      body);
    var toggle = el('button', { type: 'button', class: 'as-doc-btn', onclick: function () {
      card.classList.toggle('collapsed'); toggle.textContent = card.classList.contains('collapsed') ? 'Expand' : 'Collapse';
    } }, 'Expand');
    card.appendChild(el('div', { class: 'as-doc-actions' },
      toggle,
      el('button', { type: 'button', class: 'as-doc-btn', onclick: function (e) {
        var b = e.currentTarget;
        (navigator.clipboard ? navigator.clipboard.writeText(d.body) : Promise.reject()).then(function () { b.textContent = 'Copied'; }, function () { b.textContent = 'Copy failed'; });
      } }, 'Copy'),
      el('button', { type: 'button', class: 'as-doc-btn', onclick: function () {
        var a = el('a', { href: URL.createObjectURL(new Blob([d.body], { type: 'text/markdown' })), download: (d.title || 'memo').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') + '.md' });
        document.body.appendChild(a); a.click(); a.remove();
      } }, 'Download'),
      el('button', { type: 'button', class: 'as-doc-btn', onclick: function () { printDoc(d); } }, 'Print / PDF'),
      opts.saved
        ? el('button', { type: 'button', class: 'as-doc-btn', onclick: function () { if (window.confirm('Remove "' + d.title + '" from saved reports?')) removeSaved(d.id); } }, 'Remove')
        : d.more ? null : el('button', { type: 'button', class: 'as-doc-btn', onclick: function (e) {
          var b = e.currentTarget;
          b.textContent = saveReport(d) ? 'Saved' : 'Not saved: browser storage is full';
        } }, isSaved(d) ? 'Saved' : 'Save')));
    if (opts.saved) card.insertBefore(el('div', { class: 'as-check' }, 'Saved ' + new Date(d.saved).toLocaleDateString() + (d.area ? ' · ' + d.area : '')), card.children[1] || null);
    return card;
  }
  // The rendered node is text-only DOM, so serializing it is safe.
  function printDoc(d) {
    var w = window.open('', '_blank');
    if (!w) return;
    var holder = el('div', {}, el('h1', {}, d.title), renderMarkdown(d.body),
      el('p', { class: 'src' }, 'Prepared with ProviderPulse · ' + new Date().toLocaleDateString()));
    w.document.write('<!doctype html><meta charset="utf-8"><title></title><style>' +
      'body{font:14px/1.55 -apple-system,Segoe UI,Roboto,sans-serif;color:#0f172a;max-width:720px;margin:40px auto;padding:0 24px}' +
      'h1{font-size:24px;letter-spacing:-.02em}h4{font-size:16px;margin:20px 0 6px}h5{font-size:14px;margin:16px 0 4px}' +
      'table{border-collapse:collapse;width:100%;margin:10px 0}td,th{border:1px solid #e2e8f0;padding:6px 8px;text-align:left;font-size:13px}' +
      '.src{color:#64748b;font-size:12px;margin-top:28px}</style>' + holder.innerHTML);
    w.document.title = d.title;
    w.document.close();
    setTimeout(function () { w.focus(); w.print(); }, 250);
  }

  // ---- the stepped request loop ---------------------------------------------
  async function post(body) {
    var h = typeof authHeaders === 'function' ? await authHeaders() : authHeadersSync();
    // A random per-chat id, sent only so the server's logs can group one chat's
    // steps. It is not an account id and is reset by New chat.
    if (!chat.cid) chat.cid = 'c' + Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
    body.cid = chat.cid;
    var r = await fetch('/.netlify/functions/market-assistant', {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, h),
      body: JSON.stringify(body)
    });
    var d = {};
    try { d = await r.json(); } catch (e) {}
    if (!r.ok) throw new Error(d.error || 'The assistant is unavailable right now.');
    return d;
  }

  function applyActions(actions) {
    (actions || []).forEach(function (a) {
      if (a.type !== 'update_map') return;
      var terms = null;
      if (a.specialty) {
        var s = SPECIALTIES.filter(function (x) { return x[0] === a.specialty; })[0];
        if (s) terms = s[1].split(',');
      }
      if (a.zip) {
        var i = $('addressInput'); if (i) i.value = a.zip;
        location.hash = '#zip=' + a.zip + (terms ? '&tax=' + encodeURIComponent(terms.join(',')) : '') + '&place=ask';   // stay with the conversation
        if (a.specialty) setTimeout(function () { applySpecialty(a.specialty); }, 0);
      } else if (a.specialty) {
        applySpecialty(a.specialty);
      }
    });
  }

  // A long report arrives in parts sharing one id (part 2 and 3 continue
  // part 1); they join into one document, wherever part 1 landed.
  // A correction carries the whole corrected document and replaces the text
  // wherever it is shown, a saved copy in this browser included.
  function addDoc(slot, x) {
    var prev = null;
    if (x.part > 1 || x.corrected) {
      [slot].concat(chat.ui.slice().reverse()).some(function (m) {
        prev = (m.docs || []).filter(function (d) { return d.id === x.id; })[0] || null;
        return !!prev;
      });
    }
    if (x.corrected) {
      var list = savedReports(), hit = false;
      list.forEach(function (s) { if (s.id === x.id) { s.body = x.body; s.unverified = x.unverified; s.corrected = x.corrected; hit = true; } });
      var kept = !hit || writeSaved(list);
      (slot.corrected = slot.corrected || []).push('Document corrected: ' + x.title + (kept ? '' : '. The saved copy could not be updated; save it again.'));
      if (prev) { prev.body = x.body; prev.unverified = x.unverified; prev.corrected = x.corrected; return; }
    }
    if (!prev) { slot.docs.push(x); return; }
    prev.body = prev.body.replace(/\s+$/, '') + '\n\n' + x.body;
    prev.part = x.part; prev.more = x.more;
    if (x.unverified && x.unverified.length) prev.unverified = (prev.unverified || []).concat(x.unverified);
  }

  async function run(first) {
    var slot = { role: 'assistant', pending: true, steps: [], actions: [], docs: [] };
    chat.ui.push(slot); draw();
    // Button to progress (2026-12-17): the Ask button is the bar while the
    // answer runs. A report takes about seven steps and a minute or two; a
    // question two or three steps. Each finished step raises the bar.
    var report = !!(first && first.fresh_report);
    var bar = window.ProgressButton ? ProgressButton.start(send, { label: report ? 'Writing report' : 'Working', expectMs: report ? 90000 : 25000 }) : null;
    var expectHops = report ? 7 : 3;
    busy = true; send.disabled = true;
    var body = first, resumable = false;
    try {
      // 12 steps: a three-part report needs about seven (lookups, each
      // part in its own model call, the closing reply).
      for (var hop = 0; hop < 12; hop++) {
        var d = await post(body);
        chat.api = d.messages || chat.api;
        resumable = !d.done;
        (d.steps || []).forEach(function (s) { slot.steps.push(s.label); });
        (d.actions || []).forEach(function (a) { slot.actions.push(a); });
        (d.deliverables || []).forEach(function (x) { addDoc(slot, x); });
        applyActions(d.actions);
        if (bar) bar.set((hop + 1) / (expectHops + 1));
        save(); draw();
        if (d.done) { slot.text = d.reply || ''; slot.verification = d.verification || null; slot.figures = d.figures || null; break; }
        body = { continue: true, messages: chat.api, npi: profile && profile.npi };
      }
      if (!slot.text && !slot.docs.length) slot.text = 'That took longer than expected. Ask again to pick it up.';
    } catch (e) {
      slot.error = true;
      slot.text = e.message;
      // Resume from whatever the server last confirmed: mid-answer, continue;
      // before any step landed, ask the same question again.
      var resume = resumable;
      slot.retry = function () {
        if (busy) return;
        chat.ui.splice(chat.ui.indexOf(slot), 1);
        run(resume ? { continue: true, messages: chat.api, npi: profile && profile.npi } : first);
      };
    }
    slot.pending = false;
    busy = false;
    if (bar) bar.done(!slot.error); else send.disabled = false;
    save(); draw();
    input.focus();
  }

  // `shown` is what the chat bubble says when the prompt itself is long
  // (the Reports tab sends a full brief but shows a one-line request).
  // opts.fresh (the Reports tab, 2026-10-22): the request goes out with no
  // earlier conversation. A report written into a long chat inherited its
  // old tool calls; one repeated an earlier chat's batched code lookups and
  // its stale "the list exceeded the query length" note. The messages above
  // stay on screen behind a divider; they are just not sent.
  function ask(q, shown, opts) {
    q = String(q || '').trim();
    if (!q || busy) return false;
    track('step', opts && opts.fresh ? 'report_written' : 'ask_sent');
    input.value = ''; input.style.height = 'auto';
    if (opts && opts.fresh && chat.api.length) {
      chat.api = []; chat.cid = null;
      chat.ui.push({ role: 'divider', text: 'New report: a fresh conversation. The messages above are not sent with it.' });
    }
    chat.ui.push({ role: 'user', text: shown || q });
    var first = { question: q, messages: chat.api, context: context(), npi: profile && profile.npi };
    // Sets the bar's pace only: not enumerable, so JSON.stringify never sends it.
    if (opts && opts.fresh) Object.defineProperty(first, 'fresh_report', { value: true, enumerable: false });
    run(first);
    return true;
  }

  // Redraw the empty state's suggestions when the market changes.
  var origVerdict = window.renderVerdict;
  window.renderVerdict = function (z) { origVerdict(z); if (!chat.ui.length) draw(); else updateSub(); };
  draw();
  window.PPAssistant = {
    ask: ask,
    isBusy: function () { return busy; },
    currentSpec: currentSpec,
    areaZips: mapZips,
    documents: function () {
      var out = [];
      chat.ui.forEach(function (m) { (m.docs || []).forEach(function (d) { out.unshift(d); }); });
      return out;
    },
    docCard: docCard,
    saved: savedReports,
    onChange: function (f) { listeners.push(f); }
  };
})();

/* ---------- 8. Reports: a builder on top of the assistant -------------------
   One engine, two doors. The Reports tab gathers a brief (document type,
   specialty, comparison ZIPs, audience, focus), hands it to the assistant,
   and keeps a library of every document written this session. */
(function reports() {
  var panel = $('reports-panel');
  var A = window.PPAssistant;
  if (!panel || !A) return;
  while (panel.firstChild) panel.removeChild(panel.firstChild);

  var TYPES = [
    ['market_memo', 'Market memo', 'A one-page read on the market: the score, what drives it, and the risks.'],
    ['expansion_one_pager', 'Expansion one-pager', 'Should we open here? The case, the competition and the numbers behind it.'],
    ['client_pitch', 'Client pitch', 'A summary for a prospective client, framed around their practice.']
  ];
  var kind = 'market_memo';

  // The user's canvas (2026-11-03): types as radio cards, a focus box with a
  // hint and a counter, codes in their own box, the area in a strip.
  var typeRow = el('fieldset', { class: 'rp-types' }, el('legend', { class: 'rp-label' }, 'Report type'));
  function drawTypes() {
    Array.prototype.slice.call(typeRow.querySelectorAll('label')).forEach(function (n) { typeRow.removeChild(n); });
    TYPES.forEach(function (t) {
      var input = el('input', { type: 'radio', name: 'rp-type', value: t[0] });
      input.checked = kind === t[0];
      input.addEventListener('change', function () { kind = t[0]; forWho.hidden = kind !== 'client_pitch'; });
      typeRow.appendChild(el('label', { class: 'rp-type' }, input, el('span', { class: 'rp-tt' }, el('b', {}, t[1]), el('span', {}, t[2]))));
    });
  }
  // Reports are written by the market assistant, which scores these.
  var spec = el('select', { class: 'rp-input', id: 'rp-spec' }, el('option', { value: '' }, 'Choose a specialty'),
    (window.SCORED_SPECIALTIES || SPECIALTIES).map(function (s) { return el('option', { value: s[0] }, s[0]); }));
  var specNote = el('p', { class: 'pp-help', id: 'rp-spec-note', role: 'status' });
  var compare = el('input', { class: 'rp-input', id: 'rp-compare', placeholder: 'e.g. 38138, 38139', inputmode: 'numeric' });
  var who = el('input', { class: 'rp-input', id: 'rp-who', placeholder: 'e.g. Dr. Rivera, Midsouth Dermatology' });
  var forWho = el('div', { class: 'rp-field', hidden: true }, el('label', { class: 'rp-label', for: 'rp-who' }, 'Prepared for'), who);
  // 2,000 characters, counted as you type (2026-10-22: a 400-character cut
  // silently dropped half a request, including its code list).
  var FOCUS_MAX = 2000;
  var focus = el('textarea', { class: 'rp-input rp-ta', id: 'rp-focus', rows: '3', maxlength: String(FOCUS_MAX), 'aria-describedby': 'rp-focus-count',
    placeholder: 'e.g. Is there room for a second location here? I care most about Medicare volume and who already does these procedures.' });
  var focusCount = el('p', { class: 'rp-count', id: 'rp-focus-count' });   // appears near the limit
  focus.addEventListener('input', function () {
    var n = focus.value.length;
    focusCount.textContent = n < FOCUS_MAX * 0.75 ? '' : n.toLocaleString() + ' / ' + FOCUS_MAX.toLocaleString() + (n >= FOCUS_MAX ? ' (limit reached)' : '');
    focusCount.classList.toggle('rp-near', n >= FOCUS_MAX * 0.9);
  });
  var codes = el('textarea', { class: 'rp-input rp-ta rp-codes', id: 'rp-codes', rows: '2', placeholder: '11102, 17311, 99213', 'aria-describedby': 'rp-codes-note' });
  var codesNote = el('p', { class: 'pp-help', id: 'rp-codes-note', role: 'status' }, 'Paste procedure codes and the report reads every one of them for the map\'s ZIPs.');
  function codeList() { var v = codes.value.trim(); if (!v) return null; var l = window.CodeList ? CodeList.parse(v) : null; return l && l.codes ? l : null; }
  codes.addEventListener('input', function () {
    var l = codeList(), v = codes.value.trim();
    codesNote.classList.toggle('rp-near', !!v && !(l && l.isList) && !(l && l.codes && l.codes.length === 1));
    if (!v) codesNote.textContent = 'Paste procedure codes and the report reads every one of them for the map\'s ZIPs.';
    else if (l && l.codes && l.codes.length) codesNote.textContent = l.codes.length + ' code' + (l.codes.length === 1 ? '' : 's') + ': ' + l.codes.slice(0, 12).join(', ') + (l.codes.length > 12 ? ', and ' + (l.codes.length - 12) + ' more' : '');
    else codesNote.textContent = 'No codes found. Use 5-character codes like 11102 or G0121, separated by commas or spaces.';
  });
  var market = el('p', { class: 'rp-areatext' });
  var areaLink = el('button', { type: 'button', class: 'rp-link', onclick: function () { window.ppCtx.open(); } }, 'Change');
  var note = el('p', { class: 'rp-note', role: 'status' });
  var go = el('button', { type: 'button', class: 'rp-go', onclick: generate }, 'Write the report');
  var library = el('div', { class: 'rp-library' });
  var savedLib = el('div', { class: 'rp-library' }), savedCard, docsCard;   // each card shows once it holds something

  panel.appendChild(el('div', { class: 'rp-wrap dm' },
    el('article', { class: 'dm-card rp-card', 'aria-labelledby': 'rp-build' },
      el('div', { class: 'rp-title' }, el('h3', { class: 'dm-h', id: 'rp-build' }, 'Write a report'),
        tip('reports', 'Written by the market assistant from the data on this dashboard. Every figure is checked against it before you see it.')),
      typeRow, forWho,
      el('div', { class: 'rp-field' }, el('label', { class: 'rp-label', for: 'rp-focus' }, 'What should it focus on? ', el('span', { class: 'rp-opt' }, '(optional)')), focus, focusCount),
      el('div', { class: 'rp-field' }, el('label', { class: 'rp-label', for: 'rp-spec' }, 'Specialty'), spec, specNote), go, note,
      el('details', { class: 'rp-more' }, el('summary', {}, 'More choices'),
      el('div', { class: 'rp-field' }, el('label', { class: 'rp-label', for: 'rp-codes' }, 'Codes to include ', el('span', { class: 'rp-opt' }, '(optional)')), codes, codesNote),
      el('div', { class: 'rp-field' }, el('label', { class: 'rp-label', for: 'rp-compare' }, 'Compare with ', el('span', { class: 'rp-opt' }, '(optional ZIPs)')), compare),
      el('div', { class: 'rp-area' }, pinIcon(), market, areaLink))),
    savedCard = el('article', { class: 'dm-card' }, el('h3', { class: 'dm-h' }, 'Saved reports'),
      el('p', { class: 'pp-help' }, 'Kept in this browser only, so they stay after you sign out but do not follow you to another device. Print / PDF makes a copy to keep or share.'), savedLib),
    docsCard = el('article', { class: 'dm-card' }, el('h3', { class: 'dm-h' }, 'Written this session'), library)));
  drawTypes();
  function pinIcon() {
    var NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('width', '20'); svg.setAttribute('height', '20'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', '#1D2F9E'); svg.setAttribute('stroke-width', '2'); svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round');
    var p1 = document.createElementNS(NS, 'path'); p1.setAttribute('d', 'M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z');
    var c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', '12'); c.setAttribute('cy', '9'); c.setAttribute('r', '2.5');
    svg.appendChild(p1); svg.appendChild(c); return svg;
  }

  function refresh() {
    var z = lastZip;
    while (market.firstChild) market.removeChild(market.firstChild);
    // The report covers every ZIP on the map; the opportunity score is
    // anchored on one ZIP (2026-10-22: the old label said "within 25 miles").
    var n = A.areaZips ? A.areaZips().length : 0;
    if (z) market.appendChild(el('b', {}, 'Area: '));
    market.appendChild(document.createTextNode(!z ? 'Search a ZIP, city or state first; the report is written about the market on the map.'
      : '' + (n > 1 ? n + ' ZIPs on the map' : 'ZIP ' + z + (n === 1 ? ' (the nearest ZIPs are added so the area has at least 8)' : '')) + (n > 1 ? ' · opportunity score anchored on ZIP ' + z : '')));
    // A report is about one specialty, and never one that nobody chose (2026-12-28).
    var now = sharedSpec(), can = !!now && hasOption(spec, now);
    spec.value = can ? now : '';
    specNote.textContent = can || !z ? '' : now ? now + ' is on the map but has no score, so a report cannot cover it. Choose another specialty.' : 'Choose a specialty first. The report is written for one.';
    go.disabled = !z || !spec.value || A.isBusy();
    while (library.firstChild) library.removeChild(library.firstChild);
    var docs = A.documents();
    docsCard.hidden = !docs.length;
    docs.forEach(function (d) { library.appendChild(A.docCard(d)); });
    while (savedLib.firstChild) savedLib.removeChild(savedLib.firstChild);
    var saved = A.saved ? A.saved() : [];
    savedCard.hidden = !saved.length;
    saved.forEach(function (d) { savedLib.appendChild(A.docCard(d, { saved: true })); });
  }
  spec.addEventListener('change', function () { applySpecialty(spec.value); });
  onSpecialty(refresh);

  function generate() {
    var z = lastZip;
    if (!z || !spec.value) return;
    if (A.isBusy()) { note.textContent = 'The assistant is finishing another answer. Try again in a moment.'; return; }
    var label = TYPES.filter(function (t) { return t[0] === kind; })[0][1];
    var others = (compare.value.match(/\b\d{5}\b/g) || []).filter(function (x) { return x !== z; }).slice(0, 3);
    var brief = 'Write a ' + label.toLowerCase() + ' about opening or growing a ' + spec.value + ' practice around ZIP ' + z + '.';
    if (others.length) brief += ' Compare it with ZIP' + (others.length > 1 ? 's ' : ' ') + others.join(', ') + '.';
    if (kind === 'client_pitch' && who.value.trim()) brief += ' It is prepared for ' + who.value.trim().slice(0, 120) + '.';
    var cl = codeList(), focusText = focus.value.trim();
    if (cl && cl.codes.length) focusText = (focusText ? focusText + ' ' : '') + 'Procedure codes to include: ' + cl.codes.join(', ') + '.';
    if (focusText) brief += ' Make sure it answers: ' + focusText.slice(0, FOCUS_MAX + 1200) +
      ' (If that lists procedure codes, call get_procedures with all of them as one query, specialty null and use_map_area true, for medicare_clinicians and medicaid, and show every code in a table, naming the codes with no rows.)';
    // The same openings rule as the site and Ask AI (2026-12-22).
    brief += ' For anything the report says about openings or opportunities, use only the openings list from get_market_insights for ZIP ' + z +
      '. In the summary say whether ' + spec.value + ' is on that list. If it is not, say so with its label and back-test result and do not call it an opening; if the list is empty, say no specialty qualifies; and say when a score is not yet tested against hospital data.';
    // Volumes and payments come from get_procedures; without this the reports
    // said procedure data did not exist (2026-10-20). Across the map's ZIPs,
    // not "within 10 miles" (2026-10-22).
    brief += ' Include a "Procedures and reimbursement" section: get_procedures with use_map_area true across the ZIPs on the map, the specialty\'s top codes from Medicare clinicians' +
      ' (patients, services, average Medicare payment, quoting the clinician fee apart from the organization fee, labelled by who billed it: surgery centers for scopes, labs for pathology), plus Medicaid where the specialty does much Medicaid work.' +
      ' If the Focus lists procedure codes, read them in one get_procedures call per source with the whole list, and check which codes are missing against the result\'s code_list before saying so.';
    if (typeof MEDICAID_FIRST !== 'undefined' && MEDICAID_FIRST.indexOf(spec.value) !== -1) {
      brief += ' For this specialty lead that section with Medicaid, say why (traditional Medicare mostly covers people 65 and older, Medicaid and CHIP cover many children), and keep Medicare to a short note after it.';
    }
    // Competitors across the map, organizations and clinicians (2026-10-22).
    brief += ' Include a "Competition" section from find_providers with use_map_area true: the main practices and surgery centers and the individual clinicians, with counts per ZIP.';
    // Medicare-eligible ages and the Health tab's Medicare data (2026-10-22).
    brief += ' Include a "Medicare population" section from get_area_profile: the Medicare-eligible age bands (60-64 turning 65, then 65-69 up to 85 and over) and the county Medicare enrollment (traditional vs Medicare Advantage) and utilization, saying the county figures are county-wide.';
    // The area around the ZIP, not just the ZIP: every ZIP on the map, at
    // least 8 (2026-10-20, the user's choice).
    brief += ' Include an "Area profile" section from get_area_profile (area "map" if ZIP ' + z + ' is on the map, else "nearest"): the area\'s people, income and insurance as totals, then a compact row per ZIP, naming the neighbors that stand out.';
    // Health survey data gets its own section (2026-10-20, the user's choice:
    // key measures, local figures only, no national comparison).
    brief += ' Include a "Health of the area" section from the profile\'s health.key_measures (the CDC PLACES survey): each measure as the share of adults and the estimated number of adults, the specialty\'s own measures first, then one sentence on what they mean for this practice.';
    // About 1,200 words in two or three parts (2026-10-20): one model call
    // cannot write that much inside the function time limit.
    brief += ' Make it a full report of about 1,200 words, written in two or three parts with create_deliverable (continues and more_parts).';
    brief += '\nGather the numbers with your tools first, then deliver it with create_deliverable (kind "' + kind + '").';
    var shown = label + ': ' + spec.value + ' around ' + z + (others.length ? ' vs ' + others.join(', ') : '') + (focusText ? '. ' + focusText : '');
    note.textContent = '';
    switchTab('ai');
    A.ask(brief, shown, { fresh: true });
  }

  A.onChange(refresh);
  var prev = window.renderVerdict;
  window.renderVerdict = function (zv) { prev(zv); refresh(); };
  refresh();
})();

/* ---- Health tab (2026-11-03, the user's canvas "Market") ------------------
   CDC PLACES from our own cdc_places table, every ZIP on the map, each
   measure weighted by the ZIP's adults (the newest year per ZIP and
   measure); the US figure is the median ZIP from market_benchmarks (kind
   measure), so only measures the market model uses carry one. Then the
   county Medicare card: utilization (Original Medicare) and enrollment for
   the counties holding the map's residents (HUD crosswalk), with a picker.
   No invented comparisons: a figure we do not hold is left out. A failed
   lookup says so and offers Try again; it is never cached. */
(function healthTab() {
  var panel = $('health-panel');
  if (!panel) return;
  var SB = window.SUPABASE_URL || (typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : null);
  var KEY = window.SUPABASE_KEY || (typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : null);
  var CHRONIC = ['DIABETES', 'OBESITY', 'BPHIGH', 'DEPRESSION', 'CHD', 'COPD'];
  var SUB = { DIABETES: 'Diagnosed', OBESITY: 'BMI 30 or higher', BPHIGH: 'Diagnosed', DEPRESSION: 'Ever diagnosed', CHD: 'Diagnosed',
    COPD: 'Diagnosed', CSMOKING: 'Adults who smoke now', CHECKUP: 'Saw a doctor for a checkup in the past year', HIGHCHOL: 'Diagnosed, among those screened',
    ARTHRITIS: 'Diagnosed', CASTHMA: 'Current asthma', STROKE: 'Ever had one', CANCER: 'Excluding skin cancer', TEETHLOST: 'Aged 65+, all teeth lost',
    DENTAL: 'Saw a dentist in the past year', VISION: 'Vision disability', HEARING: 'Hearing disability', MOBILITY: 'Mobility disability',
    COGNITION: 'Cognitive disability', SELFCARE: 'Self-care disability', INDEPLIVE: 'Independent living disability', MHLTH: '14+ poor mental health days a month',
    PHLTH: '14+ poor physical health days a month', LPA: 'No leisure-time activity', SLEEP: 'Under 7 hours a night', BINGE: 'Binge drinking',
    COLON_SCREEN: 'Screened, ages 45 to 75', ACCESS2: 'No health insurance, ages 18 to 64', FOODINSECU: 'In the past 12 months', LACKTRPT: 'In the past 12 months',
    LONELINESS: 'Often or always', EMOTIONSPT: 'Lacks social and emotional support', KIDNEY: 'Chronic kidney disease' };
  var state = { key: '', zips: [], loading: false, failed: 0, groups: 0, meas: null, adults: 0, zipsWith: 0, counties: [], county: null, countyCache: {} };
  var bench = null;   // { id: p50 } once loaded; {} if it failed (no tick, said so)

  var root = el('div', { id: 'hl-root', class: 'dm' });
  panel.insertBefore(root, panel.firstChild);
  // The old Medicare card is superseded by the county card here; the full
  // PLACES list (CDC's own API) stays below, collapsed.
  var oldCms = $('cmsMetrics'); if (oldCms && oldCms.parentNode) oldCms.parentNode.classList.add('v3-hidden');
  var oldPlaces = $('placesMetrics');
  if (oldPlaces && oldPlaces.parentNode) {
    var card = oldPlaces.parentNode, h = card.querySelector('h4');
    var det = el('details', { class: 'hl-all' }, el('summary', {}, 'Every CDC PLACES measure'));
    card.parentNode.insertBefore(det, card); det.appendChild(card);
    if (h) h.textContent = 'All measures (CDC PLACES, ZIP average)';
  }

  function get(path, ms) {
    return fetch(SB + '/rest/v1/' + path, { headers: { apikey: KEY, Accept: 'application/json' }, signal: AbortSignal.timeout(ms || 8000) })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) { if (!Array.isArray(j)) throw new Error('not a list'); return j; });
  }
  // Groups of 10 ZIPs, offset pages, four groups in flight. A failed group
  // is counted, never read as "no data".
  function loadPlaces(zips) {
    var groups = [], out = [], failed = 0;
    for (var i = 0; i < zips.length; i += 10) groups.push(zips.slice(i, i + 10));
    function one(g) {
      function page(off) {
        return get('cdc_places?zip=in.(' + g.join(',') + ')&select=zip,measureid,short_text,measure,categoryid,value,pop_18plus,data_year' +
          '&order=zip,measureid,data_year&limit=1000&offset=' + off, 8000).then(function (rows) {
          out = out.concat(rows);
          if (rows.length === 1000 && off < 4000) return page(off + 1000);
        });
      }
      return page(0).catch(function () { failed++; });
    }
    var idx = 0;
    function worker() { if (idx >= groups.length) return Promise.resolve(); var g = groups[idx++]; return one(g).then(worker); }
    return Promise.all([worker(), worker(), worker(), worker()]).then(function () { return { rows: out, failed: failed, groups: groups.length }; });
  }
  function loadBench() {
    if (bench) return Promise.resolve(bench);
    return get('market_benchmarks?kind=eq.measure&select=key,data', 6000).then(function (rows) {
      bench = {}; rows.forEach(function (r) { if (r.data && r.data.p50 != null) bench[r.key] = Number(r.data.p50); });
      return bench;
    }).catch(function () { return {}; });   // not cached: the next area asks again
  }
  function summarize(rows) {
    var newest = {}, adultsByZip = {};
    rows.forEach(function (r) {
      var k = r.zip + '|' + r.measureid, cur = newest[k];
      if (!cur || String(r.data_year || '') >= String(cur.data_year || '')) newest[k] = r;
      if (r.pop_18plus != null) adultsByZip[r.zip] = Number(r.pop_18plus) || 0;
    });
    var meas = {};
    Object.keys(newest).forEach(function (k) {
      var r = newest[k], v = Number(r.value), a = Number(r.pop_18plus) || 0;
      if (r.value == null || !isFinite(v) || a <= 0) return;
      var m = meas[r.measureid] || (meas[r.measureid] = { id: r.measureid, name: r.short_text || r.measure || r.measureid, w: 0, adults: 0, est: 0, zips: 0, year: r.data_year });
      m.w += v * a; m.adults += a; m.est += v / 100 * a; m.zips++;
    });
    Object.keys(meas).forEach(function (k) { meas[k].value = meas[k].w / meas[k].adults; });
    var adults = 0; Object.keys(adultsByZip).forEach(function (z) { adults += adultsByZip[z]; });
    return { meas: meas, adults: adults, zips: Object.keys(adultsByZip).length };
  }

  function spec() { return sharedSpec(); }
  function round100(n) { return n >= 1000 ? Math.round(n / 100) * 100 : Math.round(n); }

  function rowEl(m) {
    var us = bench && bench[m.id] != null ? bench[m.id] : null;
    var d = us != null ? m.value - us : null;
    var sub = SUB[m.id] || '';
    var li = el('li', { class: 'hl-row' },
      el('span', { class: 'sr-only' }, m.name + ': ' + m.value.toFixed(1) + '% of adults here' + (us != null ? ', US median ZIP ' + us.toFixed(1) + '%' : '') + ', about ' + round100(m.est).toLocaleString() + ' adults'),
      el('span', { class: 'hl-name', 'aria-hidden': 'true' }, m.name, sub ? el('span', {}, sub) : null));
    var track = el('span', { class: 'hl-track', 'aria-hidden': 'true' });
    var fill = el('span', { class: 'hl-fill' }); fill.style.width = Math.min(100, m.value / m.max * 100).toFixed(1) + '%'; track.appendChild(fill);
    if (us != null) { var t = el('span', { class: 'hl-tick' }); t.style.left = Math.min(100, us / m.max * 100).toFixed(1) + '%'; track.appendChild(t); }
    li.appendChild(track);
    li.appendChild(el('span', { class: 'hl-rate', 'aria-hidden': 'true' }, m.value.toFixed(1) + '%',
      el('span', {}, d == null ? 'no US figure' : (d >= 0 ? '+' : '−') + Math.abs(d).toFixed(1) + ' vs. US')));
    li.appendChild(el('span', { class: 'hl-count', 'aria-hidden': 'true' }, '≈ ' + round100(m.est).toLocaleString()));
    return li;
  }
  function group(id, title, note, list) {
    var art = el('article', { class: 'dm-card hl-card', 'aria-labelledby': id },
      el('div', {}, el('h4', { class: 'dm-h', id: id }, title), note ? el('p', { class: 'pp-help' }, note) : null));
    if (!list.length) return art;
    var max = 0; list.forEach(function (m) { var us = bench && bench[m.id]; max = Math.max(max, m.value, us || 0); });
    max = Math.min(100, Math.max(10, Math.ceil(max * 1.1 / 10) * 10));
    list.forEach(function (m) { m.max = max; });
    art.appendChild(el('div', { class: 'hl-row hl-head', 'aria-hidden': 'true' }, el('span', {}, 'Measure'), el('span', {}, 'Here vs. US median ZIP'), el('span', { class: 'hl-r' }, 'Here'), el('span', { class: 'hl-r' }, 'Est. adults')));
    art.appendChild(el('ul', { class: 'hl-list' }, list.map(rowEl)));
    art.appendChild(el('div', { class: 'hl-row hl-axisrow', 'aria-hidden': 'true' }, el('span'),
      el('span', { class: 'hl-axis' }, [0, .5, 1].map(function (f) { return el('span', {}, Math.round(max * f) + '%'); })), el('span'), el('span')));
    return art;
  }

  function paint() {
    while (root.firstChild) root.removeChild(root.firstChild);
    var head = el('div', { class: 'dm-head' }, el('h3', { class: 'dm-h' }, 'Health in the area'),
      el('p', { class: 'pp-help' }, state.zips.length ? 'Adults 18+ across ' + (state.zipsWith || state.zips.length) + ' ZIP' + ((state.zipsWith || state.zips.length) === 1 ? '' : 's') + ', weighted by adult population' : 'Search an area to see its health measures'));
    root.appendChild(head);
    if (!state.zips.length) return;
    if (state.loading) { root.appendChild(el('div', { class: 'dm-card' }, el('p', { class: 'pp-help' }, 'Reading CDC PLACES for these ZIPs…'))); return; }
    if (!state.meas || !Object.keys(state.meas).length) {
      var c = el('div', { class: 'dm-card' });
      if (state.failed) {
        c.appendChild(el('p', {}, 'Health measures for these ZIPs did not load. This is a failed lookup, not an area with no data.'));
        c.appendChild(el('button', { type: 'button', class: 'dm-btn', onclick: function () { state.key = ''; load(state.zips); } }, 'Try again'));
      } else c.appendChild(el('p', { class: 'pp-help' }, 'CDC PLACES has no estimates for these ZIPs (it does not cover Puerto Rico or the territories).'));
      root.appendChild(c);
    } else {
      root.appendChild(el('div', { class: 'hl-key', 'aria-hidden': 'true' },
        el('span', {}, el('span', { class: 'hl-swfill' }), 'Rate here'), el('span', {}, el('span', { class: 'hl-swtick' }), 'US median ZIP')));
      if (state.failed) root.appendChild(el('p', { class: 'hl-warn' }, state.failed + ' of ' + state.groups + ' ZIP groups did not load, so these rates leave some ZIPs out. ',
        el('button', { type: 'button', class: 'dm-btn dm-btn--quiet', onclick: function () { state.key = ''; load(state.zips); } }, 'Try again')));
      var sp = spec(), prof = sp && window.MarketModel && MarketModel.PROFILES[sp];
      var ids = prof ? prof.m.map(function (x) { return x[0]; }) : [];
      var lead = ids.map(function (id) { return state.meas[id]; }).filter(Boolean);
      var missing = ids.filter(function (id) { return !state.meas[id]; });
      if (sp) {
        var note = !ids.length ? 'CDC PLACES has no measure tied to ' + MarketModel.lowerName(sp) + ', so the market model scores its need on age alone, or not at all.'
          : 'The measures the market model uses for this specialty\'s need.' + (missing.length ? ' Not published for these ZIPs: ' + missing.join(', ') + '.' : '');
        // With no measure to show, the note is one line, not a box of its own.
        root.appendChild(lead.length ? group('hl-lead', 'Most relevant to ' + MarketModel.lowerName(sp), note, lead) : el('p', { class: 'pp-help' }, note));
      } else root.appendChild(el('p', { class: 'pp-help' }, 'Pick a specialty to see the measures that matter for it.'));
      var chronic = CHRONIC.filter(function (id) { return ids.indexOf(id) < 0; }).map(function (id) { return state.meas[id]; }).filter(Boolean);
      if (chronic.length) root.appendChild(group('hl-chronic', 'Chronic conditions', '', chronic));
    }
    root.appendChild(countyCard());
    var yr = state.meas && Object.keys(state.meas).length ? state.meas[Object.keys(state.meas)[0]].year : null;
    root.appendChild(el('details', { class: 'facts-more' }, el('summary', {}, 'Sources'), el('p', { class: 'pp-help dm-note' }, 'CDC PLACES' + (yr ? ' (' + yr + ' estimates)' : '') + ', model-based rates for adults, weighted here by each ZIP\'s adults; the US figure is the median across US ZIPs (ZCTAs), not a national rate, and only the measures the market model uses carry one. CMS Medicare Geographic Variation (Original Medicare only) and CMS Medicare enrollment, by county.')));
  }

  // ---- county Medicare card
  // A name before the county's own rows arrive: index.html's county list
  // and the state from the FIPS prefix.
  function countyGuess(fips) {
    var n = null, st = null;
    try { n = COUNTY_NAMES[fips]; } catch (e) {}
    try { Object.keys(STATE_FIPS).forEach(function (k) { if (STATE_FIPS[k] === String(fips).slice(0, 2)) st = k; }); } catch (e) {}
    return n ? n + (st ? ', ' + st : '') : null;
  }
  function countyLabel(c) { return c.name || (c.short ? c.short.replace(/, (\w\w)$/, ' County, $1') : 'County ' + c.fips); }
  function countyCard() {
    var art = el('article', { class: 'dm-card', 'aria-labelledby': 'hl-county' });
    if (!state.counties.length) {
      art.appendChild(el('h4', { class: 'dm-h', id: 'hl-county' }, 'Medicare use'));
      art.appendChild(el('p', { class: 'pp-help' }, state.countyFailed ? 'The county lookup did not load. Click a county on the map to load its Medicare figures.' : 'Click a county on the map to load its Medicare figures.'));
      return art;
    }
    var c = state.county || state.counties[0], d = state.countyCache[c.fips];
    var top = el('div', { class: 'hl-ctop' },
      el('div', { class: 'hl-ctitle' }, el('span', { class: 'hl-badge' }, 'County-wide'),
        el('h4', { class: 'dm-h', id: 'hl-county' }, 'Medicare use, ' + countyLabel(c)),
        el('p', { class: 'pp-help' }, (c.zips ? 'Home county of ' + c.zips + ' of ' + state.zipsTotal + ' ZIPs on the map. ' : '') + 'Covers the whole county, not just the ZIPs on the map.')));
    if (state.counties.length > 1) {
      top.appendChild(el('div', { class: 'hl-seg', role: 'group', 'aria-label': 'County' }, state.counties.slice(0, 6).map(function (o) {
        return el('button', { type: 'button', 'aria-pressed': o.fips === c.fips ? 'true' : 'false', onclick: function () { pickCounty(o.fips); } }, o.short || countyLabel(o));
      })));
    }
    art.appendChild(top);
    if (!d || d.loading) { art.appendChild(el('p', { class: 'pp-help' }, 'Loading Medicare figures…')); return art; }
    if (d.failed) {
      art.appendChild(el('p', {}, 'Medicare figures for this county did not load.'));
      art.appendChild(el('button', { type: 'button', class: 'dm-btn', onclick: function () { delete state.countyCache[c.fips]; pickCounty(c.fips); } }, 'Try again'));
      return art;
    }
    var u = d.util, e = d.enroll, N = function (v) { return v == null ? null : Number(v); };
    var stats = [];
    if (u) {
      var rr = N(u.readmission_rate); if (rr != null && rr <= 1) rr *= 100;
      if (u.er_visits_per_1000 != null) stats.push(['ER visits per 1,000', Math.round(N(u.er_visits_per_1000)).toLocaleString(), 'Original Medicare, ' + u.year]);
      if (u.ip_stays_per_1000 != null) stats.push(['Inpatient stays per 1,000', Math.round(N(u.ip_stays_per_1000)).toLocaleString(), 'Original Medicare, ' + u.year]);
      if (rr != null) stats.push(['Readmission rate', rr.toFixed(1) + '%', 'Of inpatient stays']);
      if (u.per_capita_payment != null) stats.push(['Medicare paid per person', '$' + Math.round(N(u.per_capita_payment)).toLocaleString(), 'Original Medicare, ' + u.year]);
    }
    if (e && e.total_benes != null) stats.push(['People on Medicare', N(e.total_benes).toLocaleString(), e.data_month + ' ' + e.data_year]);
    if (stats.length) art.appendChild(el('div', { class: 'hl-stats' }, stats.map(function (s) { return el('div', { class: 'dm-tile' }, el('p', { class: 'pp-help' }, s[0]), el('p', { class: 'dm-big' }, s[1]), el('p', { class: 'dm-sub' }, s[2])); })));
    else art.appendChild(el('p', { class: 'pp-help' }, 'CMS publishes no utilization row for this county.'));
    if (e && N(e.total_benes) > 0 && e.ma_and_other_benes != null) {
      var ma = N(e.ma_and_other_benes) / N(e.total_benes) * 100, ffs = 100 - ma;
      var bar = el('div', { class: 'hl-mabar', role: 'img', 'aria-label': ma.toFixed(0) + '% in Medicare Advantage and other plans, ' + ffs.toFixed(0) + '% in Original Medicare' });
      var a = el('span', { class: 'hl-ma' }); a.style.width = ma.toFixed(1) + '%'; bar.appendChild(a); bar.appendChild(el('span', { class: 'hl-ffs' }));
      art.appendChild(el('div', { class: 'hl-mablock' },
        el('div', { class: 'dm-split' }, el('span', { class: 'dm-strong' }, 'Medicare Advantage share'), el('span', { class: 'dm-strong dm-num' }, ma.toFixed(0) + '%')),
        bar,
        el('div', { class: 'hl-key', 'aria-hidden': 'true' }, el('span', {}, el('span', { class: 'dm-sw', style: 'background:#3730A3' }), 'Medicare Advantage and other'), el('span', {}, el('span', { class: 'dm-sw', style: 'background:#C9D1F2' }), 'Original Medicare')),
        u ? el('p', { class: 'pp-help' }, 'The utilization figures above cover Original Medicare only, so they describe the ' + ffs.toFixed(0) + '% not in Medicare Advantage.') : null));
    }
    return art;
  }
  function pickCounty(fips, label) {
    var c = state.counties.filter(function (x) { return x.fips === fips; })[0];
    if (!c) { c = { fips: fips, name: label || null, zips: 0, short: countyGuess(fips) }; state.counties.unshift(c); }
    else if (label && !c.name) c.name = label;
    state.county = c;
    var cached = state.countyCache[fips];
    if (!cached) {
      state.countyCache[fips] = { loading: true };
      Promise.all([
        get('cms_county_utilization?fips=eq.' + fips + '&select=fips,county_name,year,total_beneficiaries,er_visits_per_1000,ip_stays_per_1000,readmission_rate,per_capita_payment,er_visits,ip_stays,readmissions,dialysis_users,snf_users,home_health_users,hospice_users&order=year.desc&limit=1', 6000),
        get('medicare_county_enrollment?fips=eq.' + fips + '&select=fips,state,county,data_year,data_month,total_benes,original_medicare_benes,ma_and_other_benes&limit=1', 6000)
      ]).then(function (res) {
        var u = res[0][0] || null, e = res[1][0] || null;
        state.countyCache[fips] = { util: u, enroll: e };
        if (e && !c.name) c.name = e.county + (/county|parish|borough/i.test(e.county) ? '' : ' County') + ', ' + e.state;
        if (e) c.short = e.county.replace(/ (County|Parish|Borough|Census Area|Municipality)$/i, '') + ', ' + e.state;
        if (u) window.cmsDataCache = { county: u.county_name, total_beneficiaries: u.total_beneficiaries, er_visits: u.er_visits, er_visits_per_1000: u.er_visits_per_1000,
          ip_stays: u.ip_stays, readmissions: u.readmissions, readmission_rate: u.readmission_rate, dialysis_users: u.dialysis_users, snf_users: u.snf_users,
          home_health_users: u.home_health_users, hospice_users: u.hospice_users, per_capita_payment: u.per_capita_payment };
        if (state.county === c) paint();
      }).catch(function () { state.countyCache[fips] = { failed: true }; if (state.county === c) paint(); });
    }
    paint();
  }
  // The counties holding the map's residents: each ZIP's adults split by the
  // HUD residential ratio; 1% or more of the area's residents; most first.
  function loadCounties(zips, adultsByZip) {
    var groups = []; for (var i = 0; i < zips.length; i += 100) groups.push(zips.slice(i, i + 100));
    return Promise.all(groups.map(function (g) { return get('zip_county_crosswalk?zip=in.(' + g.join(',') + ')&select=zip,fips,res_ratio&limit=1000', 6000); }))
      .then(function (parts) {
        var rows = [].concat.apply([], parts), w = {}, home = {}, best = {}, tot = 0;
        rows.forEach(function (x) {
          var r = Number(x.res_ratio) || 0, a = (adultsByZip[x.zip] != null ? adultsByZip[x.zip] : 1) * r;   // no adult count (PLACES failed): weigh ZIPs alike
          w[x.fips] = (w[x.fips] || 0) + a; tot += a;
          if (!best[x.zip] || r > best[x.zip].r) best[x.zip] = { fips: x.fips, r: r };
        });
        Object.keys(best).forEach(function (z) { home[best[z].fips] = (home[best[z].fips] || 0) + 1; });
        state.zipsTotal = zips.length;
        state.counties = Object.keys(w).filter(function (f) { return tot && w[f] / tot >= 0.01; })
          .sort(function (a, b) { return w[b] - w[a]; })
          .map(function (f) { return { fips: f, zips: home[f] || 0, name: null, short: countyGuess(f) }; });
        state.countyFailed = false;
      }).catch(function () { state.counties = []; state.countyFailed = true; });
  }

  function load(zips) {
    zips = (zips || []).map(function (z) { return String(z).split('-')[0].trim().padStart(5, '0'); })
      .filter(function (z, i, a) { return /^\d{5}$/.test(z) && z !== '00000' && a.indexOf(z) === i; }).slice(0, 300);
    var key = zips.slice().sort().join(',');
    if (key === state.key && !state.loading) { paint(); return; }
    state.key = key; state.zips = zips; state.loading = !!zips.length; state.meas = null; state.failed = 0;
    paint();
    if (!zips.length) return;
    var mine = key;
    Promise.all([loadPlaces(zips), loadBench()]).then(function (res) {
      if (state.key !== mine) return;                   // a newer area won
      var p = res[0], sum = summarize(p.rows);
      state.failed = p.failed; state.groups = p.groups; state.meas = sum.meas; state.zipsWith = sum.zips;
      if (p.failed) state.key = '';                     // never keep a partial load
      var adultsByZip = {}; p.rows.forEach(function (r) { if (r.pop_18plus != null) adultsByZip[r.zip] = Number(r.pop_18plus) || 0; });
      var keepCounty = state.county && state.county.fips;
      return loadCounties(zips, adultsByZip).then(function () {
        if (state.key !== mine && state.key !== '') return;
        state.loading = false;
        var still = keepCounty && state.counties.filter(function (c) { return c.fips === keepCounty; })[0];
        if (state.counties.length) pickCounty(still ? keepCounty : state.counties[0].fips);
        else { state.county = null; paint(); }
      });
    }).catch(function () { state.loading = false; state.failed = 1; state.key = ''; paint(); });
  }

  window.ppHealth = { load: load, pickCounty: pickCounty, repaint: function () { if (!state.loading) paint(); } };
  paint();
  // The lead group follows the specialty filter, like the answer.
  onSpecialty(window.ppHealth.repaint);
  var baseSwitch = window.switchTab;
  window.switchTab = function (tab) { baseSwitch.apply(this, arguments); if (tab === 'health') window.ppHealth.repaint(); };
})();

/* ---- Rings after a city search (2026-11-04) -------------------------------
   A new search starts with no rings (they used to survive into the next
   search), and a city or multi-ZIP search shows "+ Add neighbors", which
   grows from every searched ZIP (index.html's ringBaseZips). */
(function ringsAfterSearch() {
  var prev = window.processData;
  if (typeof prev !== 'function') return;
  window.processData = function () {
    try { neighborZipSet.clear(); neighborSeedZip = null; ringBaseZips = null; pickedZip = null; } catch (e) {}
    var r = prev.apply(this, arguments);
    try {
      var nb = $('neighborsBtn'), n = zipsWithClinics.size;
      if (nb && !lockedZip && n >= 1 && n <= RING_BASE_MAX) { nb.textContent = 'Add neighboring ZIPs'; nb.style.display = 'inline-block'; }
    } catch (e) {}
    return r;
  };
})();

function authHeadersSync() {
  return session && session.access_token ? { Authorization: 'Bearer ' + session.access_token } : {};
}

})();

// Find a provider by name (2026-11-19, the user's ask): a button on the map
// (moved from the search bar 2026-12-23) opens a lookup by name or NPI anywhere in the directory (shared
// with the portal, name-lookup.js). "Show on map" flies to the listing and
// drops a marker; "Load ... market" searches its ZIP like the main box.
(function () {
  function init() {
    var host = document.getElementById('map-container');
    if (!host || !window.NameLookup || document.getElementById('nl-toggle')) return;
    var btn = document.createElement('button');
    btn.id = 'nl-toggle'; btn.type = 'button'; btn.className = 'control-btn';
    btn.textContent = 'Find a provider';
    btn.setAttribute('aria-expanded', 'false');
    host.appendChild(btn);
    var panel = document.createElement('div');
    panel.id = 'nl-panel'; panel.hidden = true;
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Find a provider by name');
    var hd = document.createElement('h2'); hd.textContent = 'Find a doctor or clinic by name or NPI';
    var x = document.createElement('button'); x.type = 'button'; x.className = 'nl-close'; x.setAttribute('aria-label', 'Close'); x.textContent = '×';
    x.addEventListener('click', function () { panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); btn.focus(); });
    panel.insertBefore(hd, panel.firstChild); panel.insertBefore(x, panel.firstChild);
    panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') x.click(); });
    document.body.appendChild(panel);
    var pin = null;
    var ui = NameLookup.mount(panel, {
      url: SUPABASE_URL, key: SUPABASE_KEY,
      onShow: function (r) {
        if (typeof map === 'undefined' || !map || typeof L === 'undefined') return;
        var ll = [+r.latitude, +r.longitude];
        if (pin) { try { map.removeLayer(pin); } catch (e) {} }
        var label = document.createElement('div');
        var b = document.createElement('b'); b.textContent = (r.name || '').toString();
        var t = document.createElement('div'); t.textContent = [r.address, r.city, r.state].filter(Boolean).join(', ');
        label.appendChild(b); label.appendChild(t);
        if (typeof hideWelcome === 'function') hideWelcome();
        pin = L.marker(ll).addTo(map).bindPopup(label).openPopup();
        centerMap(ll, 16);
        panel.hidden = true; btn.setAttribute('aria-expanded', 'false');
      },
      onArea: function (zip) {
        var box = document.getElementById('addressInput');
        if (box) box.value = zip;
        if (typeof omniSearch === 'function') omniSearch(zip);
        panel.hidden = true; btn.setAttribute('aria-expanded', 'false');
      }
    });
    btn.addEventListener('click', function () {
      panel.hidden = !panel.hidden;
      btn.setAttribute('aria-expanded', panel.hidden ? 'false' : 'true');
      if (!panel.hidden) ui.input.focus();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
