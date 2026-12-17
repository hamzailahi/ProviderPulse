/* "Data as of" panel (UX plan 0.7, 2026-12-14).

   One list of the public sources behind ProviderPulse, each with the date we
   last loaded it and, where the job knows it, the publisher's own release
   (NPPES week, CMS release, ACS year ...). The dates live in /data-dates.json,
   written only by the scheduled import jobs (scripts/data-dates-commit.sh),
   never by hand, so they cannot drift from what was actually loaded.

   Placement: any element with [data-dates-link] gets a "Data as of" button;
   a page with none gets a small footer at the end of <body>, unless
   <body data-dates="inline"> says its own script places the links. Anything with
   [data-dates-open] opens the panel on click (for links built later by page
   scripts). Text goes in with textContent only.

   Dual export: window.DataDates in the browser, module.exports under Node. */
(function () {
  'use strict';

  // [key, label, what it is used for, publisher]. Keys match KEYS in
  // scripts/data-dates.mjs (tested).
  var SOURCES = [
    ['nppes', 'Provider registry (NPPES)', 'Names, addresses, phones and specialties of every listing', 'CMS, weekly'],
    ['medicare_addresses', 'Medicare practice addresses', 'Where clinicians who moved are shown', 'CMS Doctors and Clinicians, monthly'],
    ['medicare_activity', 'Medicare billing activity', 'Whether a clinician billed Medicare recently', 'CMS, yearly release'],
    ['medicare_enrollment', 'Medicare enrollment by county', 'Medicare population in market reports', 'CMS, monthly'],
    ['medicare_advantage', 'Medicare Advantage plans', 'Plan names in insurance pickers', 'CMS, monthly'],
    ['leie', 'Exclusion list (OIG LEIE)', 'Screening of provider sign-ups', 'HHS OIG, monthly'],
    ['census_acs', 'Census demographics (ACS)', 'Population, age, income and insurance by ZIP', 'Census Bureau, yearly'],
    ['sahie', 'Uninsured estimates (SAHIE)', 'County uninsured rate under 65', 'Census Bureau, yearly'],
    ['cdc_places', 'Health measures (CDC PLACES)', 'Rates of conditions and preventive care by ZIP', 'CDC, yearly'],
    ['zip_county', 'ZIP to county crosswalk', 'Which county a ZIP belongs to', 'HUD, quarterly'],
    ['drive_time', 'Drive-time access', 'Clinicians reachable by road per 1,000 adults', 'ProviderPulse, from OpenStreetMap roads'],
    ['benchmarks', 'National benchmarks', 'The US rates market scores compare against', 'ProviderPulse, quarterly']
  ];

  var URL_ = '/data-dates.json';
  var cache = null;

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (attrs[k] == null) return;
      if (k === 'class') n.className = attrs[k]; else n.setAttribute(k, attrs[k]);
    });
    [].concat(kids == null ? [] : kids).forEach(function (c) {
      if (c == null) return;
      n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return n;
  }

  // "2026-12-10" -> "Dec 10, 2026"; anything else is returned as is.
  function fmtDate(d) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || ''));
    if (!m) return String(d || '');
    var mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1];
    return mon + ' ' + (+m[3]) + ', ' + m[1];
  }

  // Rows for the panel: every known source, in order, with its dates or null.
  function rows(doc) {
    var src = (doc && doc.sources) || {};
    return SOURCES.map(function (s) {
      var v = src[s[0]];
      return { key: s[0], label: s[1], what: s[2], publisher: s[3],
        updated: v && v.updated ? v.updated : null, as_of: v && v.as_of ? v.as_of : null };
    });
  }

  function load() {
    if (cache) return cache;
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = ctl ? setTimeout(function () { ctl.abort(); }, 6000) : null;
    var p = fetch(URL_, { cache: 'no-cache', signal: ctl ? ctl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (d) { if (!d || typeof d.sources !== 'object') throw new Error('bad file'); return d; });
    p.then(function () { clearTimeout(t); }, function () { clearTimeout(t); cache = null; });
    cache = p;
    return p;
  }

  var dlg = null;
  function open() {
    if (!dlg) {
      dlg = el('dialog', { class: 'pp-dates', 'aria-labelledby': 'pp-dates-h' });
      dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
      document.body.appendChild(dlg);
    }
    while (dlg.firstChild) dlg.removeChild(dlg.firstChild);
    var close = el('button', { type: 'button', class: 'pp-dates-x', 'aria-label': 'Close' }, '×');
    close.addEventListener('click', function () { dlg.close(); });
    var body = el('div', { class: 'pp-dates-body' }, el('p', { class: 'pp-dates-note' }, 'Loading…'));
    dlg.appendChild(el('div', { class: 'pp-dates-head' }, [el('h2', { id: 'pp-dates-h' }, 'Data as of'), close]));
    dlg.appendChild(body);
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    load().then(function (doc) { paint(body, doc); }, function () {
      while (body.firstChild) body.removeChild(body.firstChild);
      body.appendChild(el('p', { class: 'pp-dates-note' }, 'Could not load the data dates. Try again in a moment.'));
    });
  }

  function paint(body, doc) {
    while (body.firstChild) body.removeChild(body.firstChild);
    body.appendChild(el('p', { class: 'pp-dates-note' },
      'ProviderPulse is built from public data. "Updated" is when we last loaded a new release of each source; publishers release on their own schedules.'));
    var list = el('ul', { class: 'pp-dates-list' });
    rows(doc).forEach(function (r) {
      var when = r.updated ? 'Updated ' + fmtDate(r.updated) : 'Date not recorded yet';
      list.appendChild(el('li', {}, [
        el('div', { class: 'pp-dates-row' }, [el('strong', {}, r.label), el('span', { class: 'pp-dates-when' }, when)]),
        r.as_of ? el('div', { class: 'pp-dates-asof' }, 'Release: ' + r.as_of) : null,
        el('div', { class: 'pp-dates-what' }, r.what + ' · ' + r.publisher)
      ]));
    });
    body.appendChild(list);
  }

  function button(cls) {
    var b = el('button', { type: 'button', class: cls || 'pp-dates-link', 'data-dates-open': '' }, 'Data as of');
    return b;
  }

  // Admin only (2026-12-17, the user's choice): the link shows only for a
  // session the server marked as admin (auth-login / auth-refresh `admin`).
  // Everyone else gets no button, no footer, and the links page scripts
  // build ([data-dates-open]) are hidden. This is a display choice, not
  // protection: /data-dates.json holds dates only and stays public.
  function adminSession() {
    var s = null;
    try { s = JSON.parse(sessionStorage.getItem('pp.session.v1') || localStorage.getItem('pp.session.v1') || 'null'); } catch (e) { s = null; }
    return !!(s && s.admin && s.access_token);
  }
  function hideAll() {
    var st = document.createElement('style');
    st.textContent = '[data-dates-open],[data-dates-link],.pp-dates-narrow{display:none!important}';
    document.head.appendChild(st);
  }

  function mount() {
    if (!adminSession()) { hideAll(); return; }
    var slots = document.querySelectorAll('[data-dates-link]');
    if (slots.length) {
      [].forEach.call(slots, function (s) { if (!s.firstChild) s.appendChild(button()); });
    } else if (document.body.getAttribute('data-dates') !== 'inline' && !document.querySelector('.pp-dates-foot')) {
      document.body.appendChild(el('footer', { class: 'pp-dates-foot' }, [
        el('span', {}, 'ProviderPulse uses public CMS, Census, CDC and HHS data. '), button()]));
    }
    document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest && e.target.closest('[data-dates-open]');
      if (t) { e.preventDefault(); open(); }
    });
  }

  var api = { SOURCES: SOURCES, rows: rows, fmtDate: fmtDate, load: load, open: open, adminSession: adminSession };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  window.DataDates = api;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
