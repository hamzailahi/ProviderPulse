// map-results.js: which color a ZIP gets on the market dashboard's map, and how
// the list of nearby ZIPs is ordered and worded (2026-12-23, step 8 of
// docs/dashboard-rework.md). Pure and shared with the tests. It changes no score
// and no label: the words are always MarketModel.labelFor, and the opening
// colors follow MarketModel.openings, never the score.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./market-model.js'));
  else root.MapResults = factory(root.MarketModel);
})(typeof self !== 'undefined' ? self : this, function (M) {
  'use strict';
  // Checked for color blindness as a set (the grey is the background answer).
  // "word" is what the key says; the exact label is always given in words too.
  var GROUPS = [
    { key: 'open', word: 'Opening', color: '#2F4DEB', opacity: 0.68 },
    { key: 'maybe', word: 'Possible opening, not tested', color: '#93A5FF', opacity: 0.7 },
    { key: 'few', word: 'Few clinicians, less need', color: '#E08A00', opacity: 0.5 },
    { key: 'not', word: 'Not an opening', color: '#8A979D', opacity: 0.4 },
    { key: 'nodata', word: 'Not enough data', color: '#FFFFFF', opacity: 0.15 }
  ];
  var BY = {}; GROUPS.forEach(function (g, i) { g.rank = i; BY[g.key] = g; });

  // row: { specialty, archetype, clinicians, score }, stored or live; null when
  // the ZIP was never scored. "None listed nearby" is not an opening.
  function groupOf(row) {
    if (!row || !row.archetype || row.archetype === 'insufficient' || row.score == null) return 'nodata';
    var o = M.openings([row])[0];
    if (o) return o.tested ? 'open' : 'maybe';
    return row.archetype === 'latent' ? 'few' : 'not';
  }
  function isOpening(g) { return g === 'open' || g === 'maybe'; }
  function wordsFor(row) { return row && row.archetype ? M.labelFor(row.archetype, row.specialty) : M.LABELS.insufficient; }

  var num = function (v) { return typeof v === 'number' && isFinite(v) ? v : null; };
  // A live answer from market-score.js in the same shape as a stored row.
  function fromLive(d, spec) {
    var m = d && d.available && d.model && d.model.specialties;
    var h = m && m.filter(function (x) { return x.specialty === spec; })[0];
    if (!h) return null;
    var e = h.evidence || {}, a = e.access || {}, c = e.competition || {}, p = e.pay || {}, s = h.scores || {};
    return { zip: d.zip, state: d.state, specialty: spec, live: true, score: h.score, archetype: h.archetype, clinicians: h.clinicians, access: num((h.factors || {}).access),
      patient_need: num(s.patient_need), viability: num(s.viability), access_per_1k: num(a.per_1k), national_per_1k: num(a.national_per_1k), access_basis: a.basis,
      nearest_competitor_mi: num(c.nearest_miles), pay_yield_pct: num(p.yield_pct) };
  }

  // One plain reason, from figures the row holds. Nothing is guessed.
  function reasonFor(row) {
    if (!row) return 'Not scored: fewer than 1,000 adults, or no figures.';
    var rate = num(row.access_per_1k) == null ? '' : row.access_per_1k + ' per 1,000 adults' + (num(row.national_per_1k) == null ? '' : ', US ' + row.national_per_1k);
    var tail = rate ? ': ' + rate + '.' : '.';
    switch (row.archetype) {
      case 'prime': return 'High need and few clinicians' + tail;
      case 'safety_net': return 'High need and few clinicians, but coverage pays less' + tail;
      case 'latent': return 'Few clinicians, but need is not high' + tail;
      case 'unserved': return 'None listed in the area covered. People may already travel for this care.';
      case 'crowded_premium': case 'saturated': return 'Plenty of clinicians already' + tail;
      case 'balanced': return num(row.access) != null && row.access >= 60 ? 'Few clinicians, but need is not clearly high' + tail : rate ? 'Clinicians are not clearly short' + tail : 'Need and supply are not clearly out of step.';
      default: return 'Too many of the figures this needs are missing.';
    }
  }

  // The nearby list. rows: stored rows with mi; live: zip -> live row, 'loading'
  // or 'failed'. A stored opening nobody has checked is never named as one: its
  // state is 'todo', 'loading' or 'failed' until the live answer is in.
  function nearby(rows, live, home) {
    return rows.filter(function (r) { return r.zip !== home; }).map(function (r) {
      var l = live[r.zip], got = l && typeof l === 'object' ? l : null;
      if (got) return { zip: r.zip, mi: r.mi, row: got, group: groupOf(got), state: 'live' };
      var g = groupOf(r);
      return { zip: r.zip, mi: r.mi, row: r, group: g, state: isOpening(g) ? (l === 'loading' || l === 'failed' ? l : 'todo') : 'stored' };
    }).sort(function (a, b) {
      var ra = rank(a), rb = rank(b);
      return ra - rb || (ra < 2 ? (b.row.score || 0) - (a.row.score || 0) : a.mi - b.mi) || (a.zip < b.zip ? -1 : 1);
    });
  }
  // The ZIPs of a whole city, best first, as they were on the day of the saved run.
  function best(rows, live) {
    return rows.map(function (r) {
      var l = live && live[r.zip], got = l && typeof l === 'object' ? l : null, row = got || r;
      return { zip: r.zip, mi: null, row: row, group: groupOf(row), state: got ? 'live' : 'saved' };
    }).sort(function (a, b) { return BY[a.group].rank - BY[b.group].rank || (b.row.score || 0) - (a.row.score || 0) || (a.zip < b.zip ? -1 : 1); });
  }
  function bestSummary(list, spec, place, ran, zips) {
    var name = M.lowerName(spec), tested = !!M.EVIDENCE[spec], open = list.filter(function (x) { return isOpening(x.group); }).length, none = zips - list.length;
    return (open ? open.toLocaleString() + ' of the ' + list.length.toLocaleString() + ' ZIPs scored in ' + place + (open === 1 ? ' was ' : ' were ') + (tested ? (open === 1 ? 'an opening' : 'openings') : (open === 1 ? 'a possible opening, not tested,' : 'possible openings, not tested,')) + ' for ' + name
      : 'None of the ' + list.length.toLocaleString() + ' ZIPs scored in ' + place + ' was an opening for ' + name) + ' on ' + ran + '.' +
      (none > 0 ? ' ' + none.toLocaleString() + ' more ' + (none === 1 ? 'has' : 'have') + ' no saved result, most with under 1,000 adults.' : '');
  }

  // Confirmed openings, then the ones still to check, then the rest.
  function rank(x) { return x.state === 'live' || x.state === 'stored' ? (isOpening(x.group) ? 0 : 2 + BY[x.group].rank) : 1; }
  function unchecked(x) { return x.state === 'todo' || x.state === 'loading' || x.state === 'failed'; }

  // The sentence above the list.
  function summary(list, spec, miles, runWords) {
    var open = list.filter(function (x) { return !unchecked(x) && isOpening(x.group); }).length, wait = list.filter(unchecked);
    var name = M.lowerName(spec), tested = !!M.EVIDENCE[spec], what = function (n) { return tested ? (n === 1 ? 'an opening' : 'openings') : (n === 1 ? 'a possible opening, not tested' : 'possible openings, not tested'); };
    var s = open ? open + ' nearby ZIP' + (open === 1 ? ' is ' : 's are ') + what(open) + ' for ' + name + '.' : '';
    if (!wait.length) return open ? s : 'No ZIP within ' + miles + ' miles is an opening for ' + name + '.';
    var busy = wait.filter(function (x) { return x.state === 'loading'; }).length, n = wait.length;
    return (s ? s + ' ' : '') + (busy ? 'Checking ' + busy + (open ? ' more now. ' : ' now. ') : open ? '' : 'None confirmed yet. ') +
      n + (n === 1 ? ' ZIP was' : ' ZIPs were') + ' marked as ' + (n === 1 ? 'an opening' : 'openings') + ' in the ' + runWords + (n === 1 ? ' and is' : ' and are') + ' not confirmed.';
  }

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  // '2026-12-14', '2026-12-15' -> 'December 14 and 15, 2026'
  function runDates(rows) {
    var d = rows.map(function (r) { return r.run_date; }).filter(function (x) { return /^\d{4}-\d{2}-\d{2}/.test(x || ''); }).sort();
    if (!d.length) return '';
    var a = d[0].slice(0, 10).split('-').map(Number), b = d[d.length - 1].slice(0, 10).split('-').map(Number);
    var one = function (x) { return MONTHS[x[1] - 1] + ' ' + x[2]; };
    if (a.join() === b.join()) return one(a) + ', ' + a[0];
    if (a[0] !== b[0]) return one(a) + ', ' + a[0] + ' to ' + one(b) + ', ' + b[0];
    return a[1] === b[1] ? one(a) + (b[2] - a[2] === 1 ? ' and ' : ' to ') + b[2] + ', ' + a[0] : one(a) + ' to ' + one(b) + ', ' + a[0];
  }

  return { GROUPS: GROUPS, BY: BY, groupOf: groupOf, isOpening: isOpening, wordsFor: wordsFor, fromLive: fromLive, reasonFor: reasonFor, nearby: nearby, best: best, bestSummary: bestSummary, unchecked: unchecked, summary: summary, runDates: runDates };
});
