// track.js (2026-12-15, UX plan 3.1, the user's go-ahead): privacy-safe product
// counters. The browser counts what happened on a page (a view, a step, an
// error) and sends only counts of names from the fixed list below. No user id,
// no session, no ZIP, no search text, no URL; the server (netlify/functions/
// track.js) refuses any name not on this list, adds the counts to one row per
// day, page, kind and name, and never stores or logs the caller's address.
// Browsers that send Do Not Track or Global Privacy Control send nothing.
//
// Four app steps (LISTING_EVENTS) may also name the claimed listing they were
// for, by NPI (2026-12-22): the server adds those to listing_events as well,
// once it has checked the listing is claimed and cleared.
//
// Browser: Track.view('app'), Track.step('app', 'search_run'),
// Track.step('app', 'call_tap', npi), Track.error('app', 'search_failed'). Node: require() gives the list and
// allowed() for the function and the tests.
(function (root) {
  var EVENTS = {
    app:       { step: ['search_run', 'sheet_open', 'call_tap', 'callback_sent', 'directions_open', 'booking_sent', 'booking_link_open', 'lang_spanish', 'guided_start', 'guided_done'],
                 error: ['search_failed', 'search_partial'] },
    home:      { step: ['search_run', 'kind_open'], error: [] },
    portal:    { step: ['market_open', 'competition_open', 'selfcheck_run', 'listing_saved', 'callbacks_open'],
                 error: ['load_failed', 'market_failed'] },
    dashboard: { step: ['search_run', 'insights_open', 'procedures_open', 'ask_sent', 'report_written'],
                 error: ['load_partial'] },
    auth:      { step: ['signin_done', 'signup_done'], error: ['signin_failed', 'signup_failed'] },
    register:  { step: ['join_click'], error: [] },
    admin:     { step: [], error: [] },
    status:    { step: [], error: [] },
    notfound:  { step: [], error: [] }
  };
  var LISTING_EVENTS = ['sheet_open', 'call_tap', 'directions_open', 'booking_link_open'];
  var MAX_N = 50;      // one name's count in one send
  var MAX_ITEMS = 30;  // names in one send

  function allowed(page, kind, name) {
    var p = Object.prototype.hasOwnProperty.call(EVENTS, page) ? EVENTS[page] : null;
    if (!p) return false;
    if (kind === 'view') return name === 'page';
    if (kind !== 'step' && kind !== 'error') return false;
    return p[kind].indexOf(name) >= 0;
  }

  // Whether an event may carry this NPI.
  function forListing(page, kind, name, npi) {
    return page === 'app' && kind === 'step' && LISTING_EVENTS.indexOf(name) >= 0 && /^\d{10}$/.test(String(npi));
  }

  var api = { EVENTS: EVENTS, LISTING_EVENTS: LISTING_EVENTS, forListing: forListing, MAX_N: MAX_N, MAX_ITEMS: MAX_ITEMS, allowed: allowed };

  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  // ---- browser side -------------------------------------------------------
  var nav = root.navigator || {};
  var off = nav.doNotTrack === '1' || root.doNotTrack === '1' || nav.globalPrivacyControl === true;
  var queue = {}, timer = null, viewed = {};
  var URL_ = '/.netlify/functions/track';

  function add(page, kind, name, npi) {
    if (off || !allowed(page, kind, name)) return;
    var k = page + '|' + kind + '|' + name + (npi && forListing(page, kind, name, npi) ? '|' + npi : '');
    queue[k] = Math.min(MAX_N, (queue[k] || 0) + 1);
    if (!timer) timer = setTimeout(flush, 15000);
  }
  function flush() {
    if (timer) { clearTimeout(timer); timer = null; }
    var keys = Object.keys(queue);
    if (!keys.length) return;
    var events = keys.slice(0, MAX_ITEMS).map(function (k) {
      var p = k.split('|'), e = { page: p[0], kind: p[1], name: p[2], n: queue[k] };
      if (p[3]) e.npi = p[3];
      return e;
    });
    keys.slice(0, MAX_ITEMS).forEach(function (k) { delete queue[k]; });
    var body = JSON.stringify({ events: events });
    try {
      if (nav.sendBeacon && nav.sendBeacon(URL_, body)) { if (Object.keys(queue).length) timer = setTimeout(flush, 1000); return; }
    } catch (e) { /* fall through */ }
    try { fetch(URL_, { method: 'POST', body: body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(function () {}); }
    catch (e) { /* counting never breaks a page */ }
  }
  if (root.addEventListener) {
    root.addEventListener('pagehide', flush);
    if (root.document) root.document.addEventListener('visibilitychange', function () {
      if (root.document.visibilityState === 'hidden') flush();
    });
  }

  api.view = function (page) { if (viewed[page]) return; viewed[page] = true; add(page, 'view', 'page'); };
  api.step = function (page, name, npi) { add(page, 'step', name, npi); };
  api.error = function (page, name) { add(page, 'error', name); };
  api.flush = flush;
  root.Track = api;
})(typeof window !== 'undefined' ? window : this);
