/* dashboard-key.js: the map key (2026-12-27, the owner's request).
   Always open on a wide screen, floating on the map: who is shown, one checkbox
   and count for each provider group, and what the ZIPs are colored by. The groups
   are painted by dashboard-v3.js into #opt-groups and the colors by
   dashboard-where.js from #zip-shade; both boxes are moved here, not copied. */
(function () {
  'use strict';
  var host = document.getElementById('map-container'), groups = document.getElementById('opt-groups'), shade = document.getElementById('zip-shade');
  if (!host || !groups || !shade) return;
  var h = window.ppDash.el, wide = window.matchMedia('(min-width: 1000px)');
  var all = h('button', { type: 'button' }), one = h('button', { type: 'button' });
  var who = h('div', { class: 'mk-who', role: 'group', 'aria-label': 'Which providers to show' }, all, one), plain = h('p', { class: 'mk-all' });
  var body = h('div', { class: 'mk-body', id: 'mk-body' },
    who, plain,
    groups,
    h('label', { class: 'mk-shade' }, 'Color ZIPs by', shade));
  var head = h('button', { type: 'button', class: 'mk-head', 'aria-controls': 'mk-body', onclick: function () { open(box.classList.contains('shut')); } }, h('span', {}, 'Map key'));
  var box = h('section', { id: 'map-key', 'aria-label': 'Map key' }, head, body);
  host.appendChild(box);
  Array.prototype.forEach.call(document.querySelectorAll('#filter-rail .opt'), function (o) { if (o.querySelector('.opt-h[for="zip-shade"]')) o.remove(); });
  Array.prototype.forEach.call(document.querySelectorAll('#opt-more h4'), function (t) { if (t.textContent === 'Provider groups') t.remove(); });
  function open(on) { box.classList.toggle('shut', !on); head.setAttribute('aria-expanded', String(on)); }
  open(wide.matches);
  wide.addEventListener('change', function () { open(wide.matches); });

  function specialty() { var s = document.getElementById('specialty-select'); return s ? s.value : ''; }
  function paint() {
    // Counted by renderMap, with the circle and every other filter the map has.
    var n = window.ppKeyTotals || { all: 0, picked: 0 }, s = specialty(), picked = !!s || !!specialtyCodeSet || selectedTaxonomies.size < taxonomies.size;
    box.hidden = !bigArea && !Object.keys(groupedData).length;
    // A switch only when there is something to switch to; otherwise the count, as words.
    who.hidden = !picked; plain.hidden = picked;
    // Part of the area is missing: the same "at least" the note beside the map says.
    var some = typeof partLoaded !== 'undefined' && partLoaded;
    box.classList.toggle('some', some);
    function count(b, name, k) { b.textContent = name + ' '; b.appendChild(h('span', {}, (some ? 'At least ' : '') + k.toLocaleString())); }
    count(all, 'Everyone', n.all); count(plain, 'Everyone', n.all);
    var t = window.ppSpecialty.types();
    count(one, t ? t.name : s ? s.replace(/ \/.*| \(.*/, '') : 'Chosen types', n.picked);
    all.setAttribute('aria-pressed', String(!!window.ppEveryone || !picked)); one.setAttribute('aria-pressed', String(!window.ppEveryone && picked));
  }
  function show(everyone) { window.ppEveryone = everyone; renderMap(); window.ppSpecialty.remember(); }
  all.addEventListener('click', function () { show(true); });
  one.addEventListener('click', function () { show(false); });
  // Picking a specialty or an exact type is asking to see it.
  document.addEventListener('change', function (e) { if (e.target.id === 'specialty-select' || /tax-chk/.test(e.target.className) || e.target.id === 'chk-all') window.ppEveryone = false; }, true);
  var counts = window.onGroupingCounts;
  window.onGroupingCounts = function () { counts.apply(null, arguments); paint(); };
  paint();

  // The words can be put away, for the map alone.
  var hide = h('button', { type: 'button', id: 'words-toggle', 'aria-expanded': 'true', 'aria-label': 'Hide the panel', onclick: function () { showWords(document.body.classList.contains('map-only')); } });
  document.getElementById('app-body-v2').appendChild(hide);
})();
