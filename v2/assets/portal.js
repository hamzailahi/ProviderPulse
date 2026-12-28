/* ============================================================================
   portal.js — the provider portal (portal.html, served at /portal).

   One app with a sidebar: Overview, Appointments, My listing, Locations,
   Competition, and Market (the /dashboard analytics tool, which carries the
   same nav). Replaces the long single-column account form that used to live
   under the pitch on register-provider.html.

   RULE, same as patient.js: values from the API are placed with h() /
   textContent. innerHTML is only ever given string literals.
   ============================================================================ */
(function () {
'use strict';

var FN = '/.netlify/functions';
var SESSION_KEY = 'pp.session.v1';

/* ---------- DOM helper ---------------------------------------------------- */
function h(tag, attrs) {
  var el = document.createElement(tag), k, v;
  attrs = attrs || {};
  for (k in attrs) {
    v = attrs[k];
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;               // literals only
    else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'hidden' || k === 'selected') el[k] = !!v;
    else el.setAttribute(k, v);
  }
  (function add(list) {
    for (var i = 0; i < list.length; i++) {
      var kid = list[i];
      if (kid === null || kid === undefined || kid === false) continue;
      if (Array.isArray(kid)) { add(kid); continue; }
      el.appendChild(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
  })(Array.prototype.slice.call(arguments, 2));
  return el;
}
function $(id) { return document.getElementById(id); }
// Stroke icons from the design system (2026-10-30), drawn as SVG so the nav
// carries no emoji. Paths are literals; nothing from the API reaches them.
var ICONS = {
  overview: ['M3 3h7v7H3z', 'M14 3h7v7h-7z', 'M3 14h7v7H3z', 'M14 14h7v7h-7z'],
  appointments: ['M3 5h18v16H3z', 'M3 10h18', 'M8 3v4', 'M16 3v4'],
  preview: ['M3 4h7v16H3z', 'M14 4h7v16h-7z', 'M17 8h1', 'M17 12h1'],
  listing: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6'],
  locations: ['M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z', 'M12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z'],
  npis: ['M3 5h18v14H3z', 'M7 10h4', 'M7 14h7'],
  referrals: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M16 16l5 5', 'M11 8v6', 'M8 11h6'],
  competition: ['M4 20V10', 'M10 20V4', 'M16 20v-7', 'M22 20H2'],
  market: ['M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z', 'M9 4v14', 'M15 6v14'],
  check: ['M5 12l5 5 9-10']
};
function icon(name, size) {
  var NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', size || 20); svg.setAttribute('height', size || 20); svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round'); svg.setAttribute('aria-hidden', 'true');
  (ICONS[name] || []).forEach(function (d) { var path = document.createElementNS(NS, 'path'); path.setAttribute('d', d); svg.appendChild(path); });
  return svg;
}
function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }

/* ---------- session + API ------------------------------------------------- */
var store = null, session = null;
try {
  store = sessionStorage.getItem(SESSION_KEY) ? sessionStorage : (localStorage.getItem(SESSION_KEY) ? localStorage : sessionStorage);
  session = JSON.parse(store.getItem(SESSION_KEY) || 'null');
} catch (e) { session = null; }

function toSignIn() { location.replace('/signin?next=' + encodeURIComponent('/portal' + location.hash)); }

var refreshing = null;
function refresh() {
  if (!session || !session.refresh_token) return Promise.resolve(false);
  if (refreshing) return refreshing;
  refreshing = fetch(FN + '/auth-refresh', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: session.refresh_token })
  }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
    refreshing = null;
    if (!d || !d.access_token) return false;
    // Supabase rotates the refresh token: always store the new pair.
    session = { access_token: d.access_token, refresh_token: d.refresh_token, role: d.role || session.role,
                staff: !!d.staff, admin: !!d.admin, viewer: !!d.viewer,
                expiresAt: Date.now() + (d.expires_in || 3600) * 1000 };
    try { store.setItem(SESSION_KEY, JSON.stringify(session)); } catch (e) {}
    return true;
  }).catch(function () { refreshing = null; return false; });
  return refreshing;
}

// The admin's read-only demo listing (2026-10-25, the user's choice): an
// admin account (ADMIN_EMAILS) with no listing of its own sees this fictional
// practice so every view can be looked at. Nothing about it is stored. Writes
// stop here, before a request leaves the browser; the server would refuse
// them anyway (profile.js never creates a provider row).
var DEMO_PROFILE = { org_name: 'Demo Family Practice', first_name: '', last_name: '', npi: null, npi_verified: false,
  taxonomy_desc: 'Family Medicine', address_line: '1 Demo Way', city: 'Collierville', state: 'TN', zip: '38017',
  phone: '9015550100', accepting_new_patients: true, telehealth: true,
  bio: 'A fictional practice for looking around the portal. We see adults and children for checkups, sick visits and long-term conditions. A first visit takes about 40 minutes, and staff speak English and Spanish.',
  office_hours: { mon: { open: '08:00', close: '17:00' }, tue: { open: '08:00', close: '17:00' }, wed: { open: '08:00', close: '17:00' },
    thu: { open: '08:00', close: '19:00' }, fri: { open: '08:00', close: '12:00' } },
  hours_note: 'Closed 12 to 1 for lunch.',
  booking_mode: 'phone', booking_url: 'https://booking.example.com/demo-family-practice', review_status: 'clear' };
// Invented sites for the demo's listing preview only: they have no
// coordinates and are kept out of S.locations, so no map or search uses them.
function demoLocations() {
  var p = S.profile || {}, at = { city: p.city, state: p.state, zip: p.zip, verified: true };
  return [Object.assign({ label: 'Main office', address_line: '1 Demo Way' }, at), Object.assign({ label: 'East office', address_line: '200 Sample Street' }, at)];
}
var DEMO_BLOCKED = /^\/(listing-self-check)/;
// Demo profiles (2026-12-15, UX plan 3.4): the admin or a viewer can point the
// demo at any ZIP and specialty for a sales demo. The choice lives in this
// browser only (localStorage pp.portal.demo) and is still never sent to the
// server as a listing; a bad or missing value falls back to the default.
var DEMO_KEY = 'pp.portal.demo';
function readDemo() {
  try {
    var d = JSON.parse(localStorage.getItem(DEMO_KEY) || 'null');
    if (!d || !/^\d{5}$/.test(String(d.zip || ''))) return null;
    if (d.spec && !SPECIALTIES.some(function (s) { return s[0] === d.spec; })) d.spec = null;
    return d;
  } catch (e) { return null; }
}
function demoProfile() {
  var p = {}, k, d = readDemo();
  for (k in DEMO_PROFILE) p[k] = DEMO_PROFILE[k];
  if (d) {
    p.zip = d.zip; p.city = d.city || ''; p.state = d.state || ''; p.address_line = null;
    if (d.spec) p.taxonomy_desc = d.spec;
  }
  return p;
}
function demoSpecialty() {
  var d = readDemo();
  if (!d || !d.spec) return null;
  for (var i = 0; i < SPECIALTIES.length; i++) if (SPECIALTIES[i][0] === d.spec) return { label: SPECIALTIES[i][0], terms: SPECIALTIES[i][1].split(',') };
  return null;
}
// Where a ZIP is: city and state from its first directory listing. A ZIP with
// no listing, or a failed read, is refused rather than guessed.
function lookupZipPlace(zip) {
  return fetch(SB_URL + '/rest/v1/clinics?select=city,state&zip=eq.' + encodeURIComponent(zip) + '&limit=1',
    { headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY }, signal: AbortSignal.timeout(8000) })
    .then(function (r) { if (!r.ok) throw new Error('lookup ' + r.status); return r.json(); })
    .then(function (rows) { return rows && rows[0] ? { city: rows[0].city || '', state: rows[0].state || '' } : null; });
}
function demoPicker() {
  var d = readDemo() || {}, cur = mySpecialty();
  var zipIn = h('input', { value: d.zip || DEMO_PROFILE.zip, maxlength: '5', inputmode: 'numeric', 'aria-label': 'Demo ZIP code', class: 'demo-zip' });
  var specSel = h('select', { 'aria-label': 'Demo specialty' }, SPECIALTIES.map(function (s) { return h('option', { value: s[0], selected: s[0] === cur.label }, s[0]); }));
  var msg = h('span', { class: 'small', role: 'status' });
  var go = h('button', { class: 'btn small', type: 'submit' }, 'Show this demo');
  var reset = h('button', { class: 'btn ghost small', type: 'button', onclick: function () {
    try { localStorage.removeItem(DEMO_KEY); } catch (e) {}
    location.reload();
  } }, 'Reset');
  return h('form', { class: 'demo-pick', onsubmit: function (ev) {
    ev.preventDefault();
    var zip = zipIn.value.trim();
    if (!/^\d{5}$/.test(zip)) { msg.textContent = 'Enter a 5-digit ZIP.'; return; }
    msg.textContent = 'Looking up ' + zip + '...'; go.disabled = true;
    lookupZipPlace(zip).then(function (pl) {
      if (!pl) { msg.textContent = 'No listings in ' + zip + '. Try another ZIP.'; go.disabled = false; return; }
      try { localStorage.setItem(DEMO_KEY, JSON.stringify({ zip: zip, city: pl.city, state: pl.state, spec: specSel.value })); }
      catch (e) { msg.textContent = 'This browser will not save the choice.'; go.disabled = false; return; }
      location.reload();
    }).catch(function () { msg.textContent = 'Could not look up that ZIP right now. Try again.'; go.disabled = false; });
  } }, h('label', {}, 'ZIP ', zipIn), h('label', {}, 'Specialty ', specSel), go, reset, msg);
}
function api(path, opts) {
  opts = opts || {};
  if (S.demo && ((opts.method && opts.method !== 'GET') || DEMO_BLOCKED.test(path))) {
    var de = new Error('This is a read-only demo listing. Nothing is saved.'); de.status = 409; de.demo = true;
    return Promise.reject(de);
  }
  var pre = (session && session.expiresAt && session.expiresAt - 60000 < Date.now()) ? refresh() : Promise.resolve(true);
  return pre.then(function () {
    var headers = { 'Content-Type': 'application/json' };
    if (opts.auth !== false && session) headers.Authorization = 'Bearer ' + session.access_token;
    return fetch(FN + path, {
      method: opts.method || 'GET', headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      signal: AbortSignal.timeout ? AbortSignal.timeout(opts.timeout || 26000) : undefined
    });
  }).then(function (res) {
    return res.text().then(function (t) {
      var d = {}; try { d = t ? JSON.parse(t) : {}; } catch (e) { d = { error: t }; }
      if (res.status === 401 && opts.auth !== false) {
        if (!opts._retried) return refresh().then(function (ok) {
          if (!ok) { toSignIn(); throw new Error('Session expired'); }
          opts._retried = true; return api(path, opts);
        });
        toSignIn(); throw new Error('Session expired');
      }
      if (!res.ok) { var e = new Error(d.error || 'Request failed'); e.status = res.status; throw e; }
      return d;
    });
  });
}

// A destructive button that must be held (HoldConfirm, 2026-12-16); without
// the helper loaded it falls back to the old confirm dialog.
function holdBtn(cls, label, hint, run) {
  var b = h('button', { class: cls, type: 'button' }, label);
  if (window.HoldConfirm) HoldConfirm.wire(b, { hint: hint, onConfirm: run });
  else b.addEventListener('click', function () { if (window.confirm(hint)) run(); });
  return b;
}

function toast(text, isErr) {
  var t = $('toast');
  if (!t) { t = h('div', { id: 'toast', role: 'status', 'aria-live': 'polite' }); document.body.appendChild(t); }
  t.className = isErr ? 'err' : '';
  t.textContent = text;
  clearTimeout(t._h);
  t._h = setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 4000);
}

/* ---------- state --------------------------------------------------------- */
var S = {
  profile: null, insurance: [], appointments: null, locations: null, demo: false,
  demand: null, payers: null, comp: null, noListing: false,
  // NPIs added to the account (provider-npis, migration 044) and which listing
  // My listing is editing: null is the account's own.
  npis: null, npisEnabled: true, editing: null,
  // When each listing was last confirmed (listing-confirm, migration 067).
  confirm: null
};
// Named apart from directory.js's displayName(name) (a raw-string cleaner):
// both files load as plain scripts, so two globals of the same name collide
// and whichever loads last wins everywhere on the page. That bug once made
// every Competition-tab row read "Your practice" (it called the shared
// string cleaner, got this object-shaped function instead, and a plain
// string has no .org_name/.first_name/.last_name to read).
function listingName(p) {
  p = p || S.profile || {};
  return titleCase(p.org_name || [p.first_name, p.last_name].filter(Boolean).join(' ') || 'Your practice');
}
function newRequests() { return (S.appointments || []).filter(function (a) { return a.status === 'requested'; }); }
function upcoming() {
  var now = Date.now() - 3600e3;
  return (S.appointments || []).filter(function (a) {
    return a.status === 'confirmed' && (!a.requested_time || new Date(a.requested_time).getTime() >= now);
  });
}
function fmtWhen(iso) {
  if (!iso) return 'No time requested';
  var d = new Date(iso);
  return isNaN(d.getTime()) ? String(iso) : d.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}
function ago(iso) {
  var m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (!isFinite(m)) return '';
  if (m < 60) return m <= 1 ? 'just now' : m + ' min ago';
  if (m < 1440) return Math.round(m / 60) + ' h ago';
  return Math.round(m / 1440) + ' d ago';
}

// The provider's specialty as a SPECIALTIES entry, so Competition searches the
// same vocabulary the patient search uses. NPPES descriptions come in two
// orders ("Family Medicine", "Nurse Practitioner, Family"), so both the full
// string and its head are tried; a miss falls back to the description itself.
function mySpecialty() {
  if (S.demo) { var ds = demoSpecialty(); if (ds) return ds; }
  var desc = String((S.profile || {}).taxonomy_desc || '').trim();
  if (!desc) return { label: 'Primary care / family doctor', terms: SPECIALTIES[0][1].split(',') };
  var head = desc.split(',')[0].trim(), tail = (desc.split(',')[1] || '').trim();
  var probes = [desc, head, tail ? tail + ' ' + head : ''].filter(Boolean);
  for (var i = 0; i < SPECIALTIES.length; i++) {
    var terms = SPECIALTIES[i][1].split(',');
    for (var j = 0; j < probes.length; j++) if (taxMatches(probes[j], terms)) return { label: SPECIALTIES[i][0], terms: terms };
  }
  return { label: desc, terms: [head] };
}

/* ---------- shell --------------------------------------------------------- */
var NAV = [
  ['overview', 'Overview'],
  ['appointments', 'Appointments'],
  ['listing', 'My listing'],
  ['preview', 'Listing preview'],
  ['locations', 'Locations'],
  ['npis', 'My NPIs'],
  ['referrals', 'Find a referral'],
  ['competition', 'Competition'],
  ['market', 'Market']
];
function paintNav(active) {
  var nav = $('pnav');
  clear(nav);
  NAV.forEach(function (n) {
    var count = n[0] === 'appointments' ? newRequests().length + (S.callbacks || []).filter(function (c) { return c.status === 'new'; }).length : 0;
    var href = '#/' + n[0];
    nav.appendChild(h('a', { href: href, class: 'nav-item' + (active === n[0] ? ' on' : ''), 'aria-current': active === n[0] ? 'page' : null },
      h('span', { class: 'ni', 'aria-hidden': 'true' }, icon(n[0])), h('span', { class: 'nl' }, n[1]),
      count ? h('span', { class: 'nbadge', 'aria-label': count + ' new' }, String(count)) : null));
  });
  $('who').textContent = S.profile ? listingName() : '';
}

function route() {
  var r = (location.hash || '').replace(/^#\/?/, '').split('/')[0];
  return NAV.some(function (n) { return n[0] === r; }) ? r : 'overview';
}

var VIEWS = {};
var mapsToDrop = [];
// Anonymous product counters (UX plan 3.1, assets/track.js): names only.
function track(kind, name) { try { if (window.Track) window.Track[kind]('portal', name); } catch (e) { /* never breaks the portal */ } }
var ROUTE_STEP = { market: 'market_open', competition: 'competition_open', appointments: 'callbacks_open' };
var lastRoute = null;
function render() {
  mapsToDrop.forEach(function (m) { try { m.remove(); } catch (e) {} });
  mapsToDrop = [];
  var r = route();
  if (r !== lastRoute) { lastRoute = r; if (ROUTE_STEP[r] && !S.demo) track('step', ROUTE_STEP[r]); }
  paintNav(r);
  var main = $('pmain');
  clear(main);
  if (S.noListing) { main.appendChild(noListingEl()); return; }
  if (S.demo) main.appendChild(h('div', { class: 'banner warn demo-banner', role: 'note' },
    'Demo listing, read only. You are signed in as ' + (session && session.viewer ? 'a viewer' : 'the admin') + '; this fictional practice lets you look around. Nothing you change is saved. Pick any ZIP and specialty to demo:', demoPicker()));
  main.appendChild(VIEWS[r]());
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function noListingEl() {
  return h('section', { class: 'view' }, h('div', { class: 'card empty-card' },
    h('h1', {}, 'No provider listing on this account yet'),
    h('p', { class: 'muted' }, 'Listings are created when you register your NPI, which we verify against the federal NPPES registry.'),
    h('a', { class: 'btn primary', href: '/join' }, 'Register your NPI')));
}

function pageHead(title, sub, right) {
  return h('div', { class: 'phead' }, h('div', {}, h('h1', {}, title), sub ? h('p', { class: 'muted' }, sub) : null), right || null);
}

/* ---------- data loading -------------------------------------------------- */
function loadProfile() {
  return api('/profile').then(function (d) {
    if (d.role !== 'provider' || !d.profile) {
      if (session && (session.admin || session.viewer)) { S.demo = true; S.profile = demoProfile(); S.insurance = ['Medicare', 'TennCare', 'BlueCross BlueShield of Tennessee']; return; }
      S.noListing = true; return;
    }
    S.profile = d.profile; S.insurance = (d.insurance || []).map(function (i) { return i.payer_name; });
  }).catch(function (e) {
    if (session && (session.admin || session.viewer)) { S.demo = true; S.profile = demoProfile(); S.insurance = ['Medicare']; return; }
    if (e.status === 403) S.noListing = true; else throw e;
  });
}
function loadAppointments() {
  return api('/appointment-request').then(function (d) { S.appointments = d.appointments || []; })
    .catch(function () { S.appointments = S.appointments || []; });
}
// Callback requests (2026-12-14, UX plan 0.1): guests who can't book (patient
// sign-up is closed) leave a name, phone and time of day. A failed load keeps
// what we had and marks it, never shows "none" for a failure.
function loadCallbacks() {
  if (S.demo) { S.callbacks = []; return api('/callback-request?open=1').then(function (d) { S.callbacksOpen = d.open === true; }).catch(function () {}); }
  return api('/callback-request').then(function (d) { S.callbacks = d.requests || []; S.callbacksFailed = false; S.callbacksOpen = d.open === true; })
    .catch(function () { S.callbacks = S.callbacks || []; S.callbacksFailed = true; });
}
function fmtPhone10(d) { d = String(d || ''); return d.length === 10 ? '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6) : d; }
var CALL_TIME_LABEL = { any: 'any time', morning: 'mornings', afternoon: 'afternoons', evening: 'early evenings' };
function callbacksCard() {
  var all = S.callbacks || [];
  var open = all.filter(function (c) { return c.status !== 'closed'; });
  var card = h('div', { class: 'card', style: 'margin-bottom:16px' },
    h('div', { class: 'card-h' }, h('h2', {}, 'Callback requests' + (open.length ? ' (' + open.length + ')' : ''))),
    h('p', { class: 'muted small pad', style: 'padding-top:0' }, 'People who found you on ProviderPulse and asked you to call them. Only a name, number and time of day; requests are deleted after 90 days.'));
  // Off on the server (CALLBACK_REQUESTS_ENABLED): say why no new ones come.
  if (S.callbacksOpen === false) card.appendChild(h('p', { class: 'muted small pad', style: 'padding-top:0' }, 'New callback requests are turned off for now, so patients see your phone number instead. You can still work through the ones you have.'));
  if (S.callbacksFailed) card.appendChild(h('p', { class: 'muted pad' }, 'Could not load callback requests. Use Refresh to try again.'));
  else if (!open.length) card.appendChild(h('p', { class: 'muted pad' }, 'No callback requests waiting.'));
  var many = (S.npis || []).length > 0;
  open.forEach(function (c) {
    var acts = h('div', { class: 'row-acts' });
    if (c.status === 'new') acts.appendChild(h('button', { class: 'btn primary sm', type: 'button', onclick: function () { setCallback(c, 'called'); } }, 'Mark called'));
    acts.appendChild(h('button', { class: 'btn sm', type: 'button', onclick: function () { setCallback(c, 'closed'); } }, 'Close'));
    card.appendChild(h('div', { class: 'row pad', style: 'border-top:1px solid var(--pp-border, #e5e7eb)' },
      h('div', {},
        h('b', {}, c.name), ' · ', h('a', { href: 'tel:+1' + c.phone }, fmtPhone10(c.phone)),
        h('div', { class: 'muted', style: 'font-size:13px' },
          'Best ' + (CALL_TIME_LABEL[c.best_time] || 'any time') + ' · asked ' + fmtWhen(c.created_at) +
          (c.status === 'called' ? ' · marked called' : '') + (many ? ' · listing NPI ' + c.npi : ''))),
      acts));
  });
  return card;
}
function setCallback(c, status) {
  api('/callback-request', { method: 'PATCH', body: { id: c.id, status: status } }).then(function () {
    toast(status === 'closed' ? 'Request closed.' : 'Marked as called.');
    return loadCallbacks();
  }).then(render).catch(function (e) { toast(e.message || 'Could not update the request.', true); });
}

function loadLocations() {
  return api('/provider-locations').then(function (d) { S.locations = d.locations || []; })
    .catch(function () { S.locations = S.locations || []; });
}
function loadNpis() {
  return api('/provider-npis').then(function (d) {
    S.npis = d.npis || []; S.npisEnabled = d.enabled !== false;
    if (S.editing) S.editing = S.npis.filter(function (n) { return n.id === S.editing.id; })[0] || null;
  }).catch(function () { S.npis = S.npis || []; });
}
// {ready, can_confirm, dates: {listing id: {on, due}}}. ready is false before
// migration 067, and then nothing about confirming is shown.
function loadConfirm() {
  return api('/listing-confirm').then(function (d) { S.confirm = d; }).catch(function () { S.confirm = { failed: true }; });
}
// {ready, can_change, states: {listing id: shown | hidden | home}} (migration 072).
// ready is false before it is applied, and then nothing about it is shown.
function loadAddressStates() {
  return api('/address-choice').then(function (d) { S.addr = d; }).catch(function () { S.addr = { failed: true }; });
}
// What a practice confirms, one entry per listing patients can open: the account's
// own NPI, its other locations, each added NPI. A location in the same building as
// the listing's own address is that listing, not a second one.
function confirmUnits(added) {
  function unit(id, p, ins, kind, at) {
    return { id: id, kind: kind, p: p, name: listingName(p), ins: ins, at: at || p, hours: EnhancedListing.hoursAt(p, (at || p).address_line, (at || p).zip),
      phone: (at && at.phone) || p.phone, state: ((S.confirm || {}).dates || {})[id] || null };
  }
  if (added) return added.status === 'live' ? [unit(added.id, added, added.insurance || [], 'added')] : [];
  var p = S.profile || {}, locs = S.locations || [], home = EnhancedListing.siteKey(p.address_line, p.zip);
  if (p.review_status && p.review_status !== 'clear') return [];
  var own = Object.assign({}, p, { locations: locs });
  return [unit(p.id || 'demo', own, S.insurance || [], 'own', locs.filter(function (l) { return home && l.phone && EnhancedListing.siteKey(l.address_line, l.zip) === home; })
    .map(function (l) { return Object.assign({}, p, { phone: l.phone }); })[0])]
    .concat(locs.filter(function (l) { return l.id && l.address_line && EnhancedListing.siteKey(l.address_line, l.zip) !== home; })
      .map(function (l) { return unit(l.id, own, S.insurance || [], 'location', l); }));
}
function unitWhere(u) { return (u.at.label ? u.at.label + ', ' : '') + titleCase(u.at.address_line || ''); }

// Search counts stay hidden from practices until real patients are counted
// (2026-12-22, the user's choice): the server answers available:false, and
// every search tile, card and line is left out. The admin still sees them,
// marked, because demand-stats answers an admin's token with admin_only.
function searchesShown() { return !!(S.demand && (S.demand.available || (session && session.admin))); }
function adminSearchNote() { return S.demand && S.demand.admin_only ? 'Admin only: practices do not see this. These may be our own test searches.' : null; }
function loadDemand() {
  var zip = (S.profile || {}).zip;
  if (!/^\d{5}$/.test(String(zip || ''))) { S.demand = { available: false }; return Promise.resolve(); }
  return api('/demand-stats?zip=' + encodeURIComponent(zip), { auth: !!(session && session.admin) })
    .then(function (d) { S.demand = d; }).catch(function () { S.demand = { available: false }; });
}

/* ---------- listing strength ---------------------------------------------- */
// Each item is something the patient search actually uses. Items point at the
// section of My listing (or Locations) that fixes them.
function strength() { return listingStrength(S.profile || {}, S.insurance || [], S.locations || []); }
// Any listing: the account's own (with its practice locations) or an added
// NPI (locs null: placed at its registry address, so the pin item is left out).
function listingStrength(p, ins, locs) {
  var hours = p.office_hours && Object.keys(p.office_hours).length;
  var pinned = (locs || []).some(function (l) { return l.latitude && l.longitude; });
  var items = [
    ['Accepting new patients is set', p.accepting_new_patients === true || p.accepting_new_patients === false, 'Patients filter on this. Unset reads as unknown.', '#/listing/availability'],
    ['Insurance plans listed', ins.length > 0, 'Powers the "Takes my insurance" filter and badge.', '#/listing/insurance'],
    ['Office hours', !!hours, 'Shown on your card in search results.', '#/listing/hours'],
    ['Telehealth is set', p.telehealth === true || p.telehealth === false, 'Patients can filter for telehealth.', '#/listing/availability'],
    ['Phone number', !!p.phone, 'Lets patients call from your card.', '#/listing/about'],
    ['About your practice', String(p.bio || '').trim().length >= 40, 'A few sentences shown on your details page.', '#/listing/about'],
    ['Pinned on the map', pinned, 'Without a geocoded location you cannot appear in distance search.', '#/locations']
  ];
  if (locs === null) items.pop();
  var done = items.filter(function (i) { return i[1]; }).length;
  return { items: items, pct: Math.round(done / items.length * 100) };
}

// The three fields that change patient results most (UX plan 1.7): each is a
// search filter, and an unset one reads as unknown, so the listing drops out
// of that filtered search.
function keyFields(p, ins) {
  p = p || S.profile || {}; ins = ins || S.insurance || [];
  return [
    ['Accepting new patients', p.accepting_new_patients === true || p.accepting_new_patients === false, '#/listing/availability'],
    ['Insurance plans', ins.length > 0, '#/listing/insurance'],
    ['Telehealth', p.telehealth === true || p.telehealth === false, '#/listing/availability']
  ];
}
function keyMeter() {
  var k = keyFields(), done = k.filter(function (x) { return x[1]; }).length;
  return h('div', { class: 'key-meter' },
    h('p', { class: 'small', style: 'margin:0 0 6px' }, h('b', {}, 'Search filters: ' + done + ' of 3 set. '),
      done === 3 ? 'Patients who filter on these can find you.' : 'Patients who filter on an unset one do not see you.'),
    h('div', { class: 'chips' }, k.map(function (x) {
      return x[1] ? h('span', { class: 'chip ok' }, '✓ ' + x[0]) : h('a', { class: 'chip warn', href: x[2] }, 'Set ' + x[0].toLowerCase());
    })));
}

// Next steps (2026-10-30, the design system's Overview): four things that
// make a listing useful to patients, as a ring. The accuracy check has no
// stored result, so a run is remembered in this browser only (per NPI);
// clearing site data just shows the step again.
var CHECK_KEY = 'pp.portal.selfcheck';
function checkedOn() {
  try { var m = JSON.parse(localStorage.getItem(CHECK_KEY) || '{}'); return m[(S.profile || {}).npi || 'demo'] || null; } catch (e) { return null; }
}
function rememberCheck() {
  try { var m = JSON.parse(localStorage.getItem(CHECK_KEY) || '{}'); m[(S.profile || {}).npi || 'demo'] = new Date().toISOString().slice(0, 10);
    localStorage.setItem(CHECK_KEY, JSON.stringify(m)); } catch (e) {}
}
function nextStepsCard() {
  var st = strength();
  var steps = [
    ['Complete your listing', st.pct === 100, st.pct === 100 ? 'Every detail patients filter on is set.' : st.pct + '% done. Hours, phone and a short bio help most.', '#/listing', 'Finish listing'],
    ['Add insurance', S.insurance.length > 0, S.insurance.length ? S.insurance.length + ' plan' + (S.insurance.length === 1 ? '' : 's') + ' listed. Patients see these.' : 'Powers the "Takes my insurance" filter.', '#/listing/insurance', 'Add plans'],
    ['Run the accuracy check', !!checkedOn(), checkedOn() ? 'Last run ' + checkedOn() + '.' : 'Compares your listing to the NPPES registry and Medicare.', '#selfcheck', 'Run check'],
    ['See your market', seenMarket(), seenMarket() ? 'Seen. Open Market any time for the latest score.' : 'Your area\'s opportunity score for your specialty, in one card.', '#/market', 'See market']
  ];
  // Signing in needs a confirmed email, so that step is done for anyone here.
  steps.unshift(['Verify your email', true, 'Confirmed when you first signed in.', '', '']);
  var done = steps.filter(function (x) { return x[1]; }).length, first = true, N = steps.length;
  // The checklist stays until every step is done (UX plan 1.8), then goes away.
  if (done === N) return null;
  var C = 188.5, NS = 'http://www.w3.org/2000/svg';
  var ring = document.createElementNS(NS, 'svg');
  ring.setAttribute('width', 72); ring.setAttribute('height', 72); ring.setAttribute('viewBox', '0 0 72 72'); ring.setAttribute('aria-hidden', 'true');
  [['#FFFFFF', 0], ['#2F4DEB', C * (1 - done / N)]].forEach(function (c, i) {
    var el = document.createElementNS(NS, 'circle');
    el.setAttribute('cx', 36); el.setAttribute('cy', 36); el.setAttribute('r', 30); el.setAttribute('fill', 'none');
    el.setAttribute('stroke', c[0]); el.setAttribute('stroke-width', 8);
    if (i) { el.setAttribute('stroke-linecap', 'round'); el.setAttribute('stroke-dasharray', C); el.setAttribute('stroke-dashoffset', c[1].toFixed(1)); el.setAttribute('transform', 'rotate(-90 36 36)'); }
    ring.appendChild(el);
  });
  return h('section', { class: 'card next-steps', 'aria-labelledby': 'ns-h' },
    h('div', { class: 'ns-ring' }, h('div', { class: 'ring' }, ring, h('span', { class: 'ring-n' }, done + '/' + N)),
      h('div', {}, h('h2', { id: 'ns-h' }, 'Next steps'),
        h('p', { class: 'muted small' }, done + ' of ' + N + ' done. This list stays here until every step is done.'))),
    h('ol', { class: 'ns-list' }, steps.map(function (x) {
      var isNext = !x[1] && first; if (isNext) first = false;
      return h('li', { class: 'ns-step' + (isNext ? ' next' : '') + (x[1] ? ' done' : '') },
        h('span', { class: 'ns-dot', 'aria-hidden': 'true' }, x[1] ? icon('check', 14) : null),
        h('div', { class: 'ns-body' },
          h('b', {}, x[0], h('span', { class: 'sr-only' }, x[1] ? ' (done)' : ' (to do)')),
          h('span', { class: 'muted small' }, x[2]),
          x[1] ? null : h('a', { class: 'btn sm' + (isNext ? ' primary' : ''), href: x[3], onclick: x[3] === '#selfcheck' ? function (e) {
            e.preventDefault(); var b = document.querySelector('.selfcheck-run'); if (b) { b.scrollIntoView({ behavior: 'smooth', block: 'center' }); b.click(); }
          } : null }, x[4])));
    })));
}

/* ======================================================================== */
/*  OVERVIEW                                                                */
/* ======================================================================== */
// Why a listing is held, in plain words (UX plan 0.4). Registration holds a
// listing only for an OIG name and state match (auth-register-provider); an
// added NPI can also wait for the registry name check (provider-npis).
function reviewBanner(p) {
  if (p.review_status === 'blocked') return h('div', { class: 'banner warn' }, h('b', {}, 'Your listing is not shown to patients. '),
    'It did not pass our verification review. Your account and saved details are kept.');
  if (p.review_status !== 'pending') return null;
  // The same reason codes the review queue shows (assets/review-codes.js).
  var RC = window.ReviewCodes;
  var why = RC ? RC.codes(p.review_reason).map(function (c) { return RC.PROVIDER_TEXT[c]; })
    .filter(function (t, i, a) { return a.indexOf(t) === i; }).join(' ') + ' '
    : 'A person checks the details against the federal registry. ';
  return h('div', { class: 'banner warn' },
    h('b', {}, 'Your listing is in a short review before patients can see it. '),
    why,
    'There is nothing you need to send. Once it is cleared, your listing appears to patients automatically; you can finish setting it up now.');
}

// A listing confirmed over 90 days ago keeps its date; the practice is asked here,
// and only here, to look again. No email is sent.
function confirmReminder() {
  if (!S.confirm || !S.confirm.ready || !S.confirm.can_confirm || S.demo) return null;
  var late = [[null, confirmUnits(null)]].concat((S.npis || []).map(function (n) { return [n, confirmUnits(n)]; }))
    .map(function (x) { return [x[0], x[1].filter(function (u) { return u.state && u.state.due; })]; }).filter(function (x) { return x[1].length; });
  if (!late.length) return null;
  return h('div', { class: 'banner warn confirm-due' }, h('b', {}, 'Are these details still right? '), 'You confirmed them over ' + S.confirm.max_age_days + ' days ago, and patients see that date.',
    h('ul', {}, late.map(function (x) { return x[1].map(function (u) {
      return h('li', {}, u.name + (u.kind === 'location' ? ' (' + unitWhere(u) + ')' : '') + ', confirmed ' + EnhancedListing.longDate(u.state.on) + '. ',
        h('a', { href: '#/listing/confirm', onclick: function () { S.editing = x[0]; } }, 'Check these details'));
    }); })));
}

// Your listing as patients see it (UX plan 0.3): the same name, badges and
// main action the patient app's card shows (patient.js badgesFor and
// bookLabel), from the profile alone, with what is missing beside it.
function patientViewCard() {
  var p = S.profile || {};
  var live = p.review_status === 'clear' || !p.review_status;
  var badges = [];
  if (live) badges.push(trustBadge('claimed', 'verified'));
  badges.push((S.insurance || []).length ? h('span', { class: 'badge good' }, 'Takes ' + S.insurance.length + ' plan' + (S.insurance.length === 1 ? '' : 's') + ' (shown as "Takes your plan" to matching patients)')
    : h('span', { class: 'badge unknown' }, 'Insurance not confirmed'));
  if (p.accepting_new_patients === true) badges.push(h('span', { class: 'badge good' }, 'Accepting new patients'));
  else if (p.accepting_new_patients === false) badges.push(h('span', { class: 'badge unknown' }, 'Not taking new patients'));
  if (p.telehealth === true) badges.push(h('span', { class: 'badge tele' }, 'Telehealth'));
  var addr = [p.address_line, [p.city, p.state].filter(Boolean).join(', '), p.zip].filter(Boolean).join(' · ');
  var missing = strength().items.filter(function (i) { return !i[1]; }).slice(0, 3);
  return h('div', { class: 'card' },
    h('div', { class: 'card-h' }, h('h2', {}, 'How patients see you'), h('a', { href: '#/preview' }, 'Standard and enhanced →')),
    h('div', { class: 'pad' },
      live ? null : h('p', { class: 'muted small', style: 'margin-top:0' }, 'Not visible yet: patients see this once the review clears.'),
      h('div', { style: 'border:1px solid var(--pp-border, #e5e7eb);border-radius:8px;padding:12px' },
        h('b', {}, listingName()), p.taxonomy_desc ? h('span', { class: 'muted' }, ' · ' + p.taxonomy_desc) : null,
        addr ? h('div', { class: 'muted small' }, addr) : null,
        h('div', { class: 'badges' }, badges),
        h('div', { class: 'row-acts', style: 'margin-top:10px' },
          S.callbacksOpen === true ? h('span', { class: 'btn primary sm', 'aria-hidden': 'true' }, 'Ask them to call you') : null,
          p.phone ? h('span', { class: S.callbacksOpen === true ? 'btn sm' : 'btn primary sm', 'aria-hidden': 'true' }, S.callbacksOpen === true ? 'Call' : 'Call ' + fmtPhone10(p.phone)) : null)),
      missing.length ? h('div', { style: 'margin-top:10px' }, h('p', { class: 'small', style: 'margin:0 0 4px' }, h('b', {}, 'Would make your card stronger:')),
        h('ul', { class: 'small', style: 'margin:0;padding-left:18px' }, missing.map(function (i) { return h('li', {}, h('a', { href: i[3] }, i[0])); })))
        : h('p', { class: 'small', style: 'margin:10px 0 0' }, 'Your card shows everything patients filter on.')));
}

VIEWS.overview = function () {
  var p = S.profile || {};
  var st = strength();
  var news = newRequests(), ups = upcoming();
  var newCalls = (S.callbacks || []).filter(function (c) { return c.status === 'new'; }).length;
  var hour = new Date().getHours();
  var hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  var demandTotal = S.demand && S.demand.available ? S.demand.total_searches : null;
  var view = h('section', { class: 'view' },
    pageHead(hello + ', ' + listingName(), null,
      h('div', { class: 'chips' },
        p.npi_verified ? h('span', { class: 'chip ok' }, 'NPI verified') : null,
        p.review_status === 'pending' ? h('span', { class: 'chip warn' }, 'Listing under review') : null)),
    nextStepsCard(),
    reviewBanner(p),
    confirmReminder(),
    h('div', { class: 'stats' + (searchesShown() ? '' : ' three') },
      stat(String(news.length + newCalls), 'New requests', newCalls ? newCalls + ' to call back' : news.length ? 'Waiting on you' : 'All caught up', '#/appointments', news.length + newCalls ? 'hot' : ''),
      stat(String(ups.length), 'Upcoming visits', 'Confirmed', '#/appointments/upcoming'),
      stat(st.pct + '%', 'Listing strength', st.pct === 100 ? 'Complete' : (st.items.length - st.items.filter(function (i) { return i[1]; }).length) + ' to finish', '#/listing'),
      searchesShown() ? stat(demandTotal == null ? '—' : demandTotal.toLocaleString(), 'Patient searches', (S.demand.admin_only ? 'Admin only. ' : '') + 'In ' + (p.zip || 'your ZIP') + ', last ' + (S.demand.window_days || 90) + ' days', '#/competition') : null));

  view.appendChild(leadsCard());

  var grid = h('div', { class: 'grid2' });
  view.appendChild(grid);
  grid.appendChild(patientViewCard());

  // requests
  var reqCard = h('div', { class: 'card' },
    h('div', { class: 'card-h' }, h('h2', {}, 'New appointment requests'), h('a', { href: '#/appointments' }, 'View all →')));
  if (!news.length) reqCard.appendChild(h('p', { class: 'muted pad' }, 'No new requests. Once your listing is live, patients can ask you to call them, and signed-in patients can request a time.'));
  news.slice(0, 3).forEach(function (a) { reqCard.appendChild(apptRow(a, true)); });
  grid.appendChild(reqCard);

  // strength checklist
  var sCard = h('div', { class: 'card' },
    h('div', { class: 'card-h' }, h('h2', {}, 'Listing strength'), h('span', { class: 'pct' }, st.pct + '%')),
    h('div', { class: 'bar' }, h('i', { style: 'width:' + st.pct + '%' })),
    h('div', { class: 'pad', style: 'padding-bottom:0' }, keyMeter()),
    h('ul', { class: 'checklist' }, st.items.map(function (i) {
      return h('li', { class: i[1] ? 'done' : '' },
        h('span', { class: 'tick', 'aria-hidden': 'true' }, i[1] ? '✓' : ''),
        h('div', {}, h('b', {}, i[0]), h('div', { class: 'muted small' }, i[2])),
        i[1] ? null : h('a', { class: 'fix', href: i[3] }, 'Fix'));
    })));
  grid.appendChild(sCard);

  // area mini-map
  var mapEl = h('div', { class: 'minimap' });
  var areaNote = h('p', { class: 'muted small pad' }, 'Loading your area…');
  grid.appendChild(h('div', { class: 'card' },
    h('div', { class: 'card-h' }, h('h2', {}, 'Your area'), h('a', { href: '#/competition' }, 'Competition →')),
    mapEl, areaNote));
  loadCompetition(10).then(function (c) {
    if (!c) { areaNote.textContent = 'Add a practice ZIP in My listing to see your area.'; return; }
    var ver = c.list.filter(function (x) { return x.registered; }).length;
    if (c.failed && !c.list.length) { areaNote.textContent = 'Could not load your area just now. Reload to try again.'; return; }
    areaNote.textContent = c.list.length + ' other ' + c.spec.label.toLowerCase() + ' provider' + (c.list.length === 1 ? '' : 's') +
      ' within 10 mi · ' + ver + ' verified on ProviderPulse';
    drawCompMap(mapEl, c, { interactive: false });
  });

  if (searchesShown()) grid.appendChild(demandCard());
  view.appendChild(footprintCard());
  view.appendChild(selfCheckCard());
  return view;
};

// Listing accuracy self-check (2026-10-25, listing-self-check): the same
// engine a payer's directory audit uses, run on the provider's own NPI and
// listed address, with what to do about each finding. Run on request only:
// it calls NPPES and may geocode.
var VERDICT_WORDS = {
  likely_accurate: ['Looks current', 'ok'], likely_stale: ['May look out of date', 'warn'],
  likely_inactive: ['Looks inactive', 'bad'], unverifiable: ['Not enough to confirm it', 'warn'], excluded: ['Excluded', 'bad']
};
// The last result is kept in this browser (per NPI) and shown without a new
// call; the check runs by itself when there is none or it is over 30 days old
// (UX plan 0.6), once per visit, never in the demo.
var CHECK_RESULT_KEY = 'pp.portal.selfcheck.result';
var CHECK_MAX_AGE_DAYS = 30;
function savedCheck() {
  try { var m = JSON.parse(localStorage.getItem(CHECK_RESULT_KEY) || '{}'); return m[(S.profile || {}).npi || 'demo'] || null; } catch (e) { return null; }
}
function saveCheck(d) {
  try { var m = JSON.parse(localStorage.getItem(CHECK_RESULT_KEY) || '{}');
    m[(S.profile || {}).npi || 'demo'] = { on: new Date().toISOString().slice(0, 10), verdict: d.verdict, confidence: d.confidence,
      address_checked: d.address_checked || null, fixes: d.fixes || [], signals: d.signals || [] };
    localStorage.setItem(CHECK_RESULT_KEY, JSON.stringify(m)); } catch (e) {}
}
function checkIsStale(c) { return !c || !c.on || (Date.now() - new Date(c.on + 'T00:00:00Z').getTime()) > CHECK_MAX_AGE_DAYS * 86400000; }
function selfCheckCard() {
  var body = h('div', { class: 'pad' });
  function show(d, on) {
    clear(body);
    var v = VERDICT_WORDS[d.verdict] || [d.verdict, 'warn'];
    body.appendChild(h('div', { class: 'sc-head' }, h('span', { class: 'chip ' + v[1] }, v[0]),
      h('span', { class: 'muted small' }, 'Confidence ' + Math.round(d.confidence * 100) + '%' + (d.address_checked ? ' · address checked against Medicare ' + d.address_checked : '') + (on ? ' · checked ' + on : ''))));
    if (d.fixes && d.fixes.length) body.appendChild(h('div', {}, h('h3', { class: 'sc-h' }, 'What to fix'),
      h('ul', { class: 'sc-fixes' }, d.fixes.map(function (f) {
        return h('li', {}, f.text, f.link ? h('span', {}, ' ', h('a', { href: f.link, target: '_blank', rel: 'noopener' }, 'Update it at NPPES'),
          h('span', { class: 'muted small' }, ' (insurer directories copy NPPES, so this fixes them too)')) : null);
      }))));
    else body.appendChild(h('p', { class: 'small' }, 'Nothing for you to fix.'));
    body.appendChild(h('details', { class: 'sc-all' }, h('summary', {}, 'All findings'),
      h('ul', {}, (d.signals || []).map(function (s) {
        return h('li', { class: 'sc-' + s.direction }, h('b', {}, s.direction === 'positive' ? '✓ ' : s.direction === 'negative' ? '! ' : '· '), s.detail);
      }))));
    body.appendChild(h('button', { class: 'btn ghost', type: 'button', onclick: run }, 'Run again'));
  }
  function idle() {
    clear(body);
    body.appendChild(h('p', { class: 'muted small' }, 'See your listing the way a directory accuracy audit does: the federal registry, Medicare activity, your saved locations and patient reports, and what to fix.'));
    body.appendChild(h('button', { class: 'btn selfcheck-run', type: 'button', onclick: run }, 'Run the check'));
  }
  // Button to progress (2026-12-17): while the check runs, its button is the
  // bar; it fills to the end when the answer lands, then the results replace it.
  function run() {
    clear(body);
    body.appendChild(h('p', { class: 'muted small' }, 'Checking NPPES, Medicare and your locations. This takes up to 20 seconds.'));
    var barBtn = h('button', { class: 'btn selfcheck-run', type: 'button' }, 'Run the check');
    body.appendChild(barBtn);
    var bar = window.ProgressButton ? ProgressButton.start(barBtn, { label: 'Checking your listing', expectMs: 12000 }) : null;
    track('step', 'selfcheck_run');
    api('/listing-self-check', { timeout: 24000 }).then(function (d) {
      return (bar ? bar.done(true) : Promise.resolve()).then(function () { return d; });
    }).then(function (d) {
      clear(body);
      var first = !checkedOn(); rememberCheck(); saveCheck(d);
      if (first) { var ns = document.querySelector('.next-steps'); if (ns) ns.replaceWith(nextStepsCard()); }
      show(d, null);
    }).catch(function (e) {
      if (bar) bar.done(false);
      clear(body);
      body.appendChild(h('p', { class: 'muted small' }, (e && e.message) || 'The check did not finish.'));
      body.appendChild(h('button', { class: 'btn', type: 'button', onclick: run }, 'Try again'));
    });
  }
  var saved = savedCheck();
  if (saved) show(saved, saved.on); else idle();
  if (!S.demo && !S.autoChecked && checkIsStale(saved) && /^\d{10}$/.test(String((S.profile || {}).npi || ''))) { S.autoChecked = true; run(); }
  return h('div', { class: 'card fp' }, h('div', { class: 'card-h' }, h('h2', {}, 'Listing accuracy check')), body);
}

// My Medicare footprint (2026-10-25): the provider's own 2024 Medicare codes
// (cms_procedures_full by NPI, public) beside the same codes within 10 miles,
// with the doctor's fee and the facility's fee apart (ProcedureFinder.footprint).
var footprintCache = null;
function money(v) { return v == null ? '—' : '$' + (v >= 100 ? Math.round(v).toLocaleString() : v.toFixed(2)); }
function footprintCard() {
  var p = S.profile || {};
  var body = h('div', { class: 'pad' }, h('p', { class: 'muted small' }, 'Loading your Medicare claims…'));
  var card = h('div', { class: 'card fp' }, h('div', { class: 'card-h' }, h('h2', {}, 'Your Medicare footprint, 2024'),
    h('a', { href: '/dashboard' }, 'Market dashboard →')), body);
  if (!/^\d{10}$/.test(String(p.npi || ''))) { clear(body); body.appendChild(h('p', { class: 'muted small' }, 'Your NPI is not on this listing yet.')); return card; }
  var npi = String(p.npi);
  loadFootprint().then(function (d) { paintFootprint(body, d, npi); }, function () { paintFootprint(body, { failed: true }, npi); });
  return card;
}
// The provider's top Medicare codes beside the same codes within 10 miles.
// Shared by Overview's footprint card and Competition's "you vs them" line;
// cached unless any part failed.
function loadFootprint() {
  var npi = String((S.profile || {}).npi || '');
  if (!/^\d{10}$/.test(npi)) return Promise.resolve({ noNpi: true });
  var sel = 'npi,entity_code,hcpcs_cd,hcpcs_desc,tot_benes,tot_srvcs,avg_mdcr_pymt_amt';
  var job = footprintCache || tableQuery('cms_procedures_full', sel, 'npi=eq.' + npi + '&order=tot_srvcs.desc,hcpcs_cd,place_of_service,id').then(function (mine) {
    if (mine.failed && !mine.length) return { failed: true };
    var codes = ProcedureFinder.footprint(mine, [], npi, 8).map(function (c) { return c.code; });
    if (!codes.length) return { mine: mine, rows: [] };
    var locP = S.locations ? Promise.resolve() : loadLocations();
    return locP.then(myCenter).then(function (c) {
      if (!c) return { mine: mine, rows: ProcedureFinder.footprint(mine, [], npi, 8), areaFailed: true };
      return zipsNear(c, 10).then(function (zips) {
        if (!zips) return { mine: mine, rows: ProcedureFinder.footprint(mine, [], npi, 8), areaFailed: true };
        return inBatches(Object.keys(zips), 10, 4, function (g) {
          return tableQuery('cms_procedures_full', 'npi,entity_code,hcpcs_cd,tot_srvcs,avg_mdcr_pymt_amt',
            'zip=in.(' + g.join(',') + ')&hcpcs_cd=in.(' + codes.join(',') + ')&order=npi,hcpcs_cd,place_of_service,id');
        }).then(function (area) {
          return { mine: mine, rows: ProcedureFinder.footprint(mine, area, npi, 8), areaFailed: !!area.failed, zips: Object.keys(zips).length };
        });
      });
    });
  });
  footprintCache = job;
  job.then(function (d) { if (d.failed || d.areaFailed) footprintCache = null; }, function () { footprintCache = null; });
  return job;
}
// Your share of Medicare services for your top codes within 10 miles: your
// services over the larger of the area's total and yours, summed across codes.
function footprintShare(d) {
  if (!d || d.failed || d.areaFailed || !d.rows || !d.rows.length) return null;
  var mine = 0, all = 0;
  d.rows.forEach(function (r) { mine += r.services || 0; all += Math.max(r.area_services || 0, r.services || 0); });
  return all ? { share: mine / all, codes: d.rows.length } : null;
}
function paintFootprint(body, d, npi) {
    clear(body);
    if (d.failed) { body.appendChild(h('p', { class: 'muted small' }, 'Medicare\'s claims did not load just now. Reload to try again.')); return; }
    if (!d.rows.length) {
      body.appendChild(h('p', { class: 'muted small' }, 'No Medicare claims under NPI ' + npi + ' in CMS\'s 2024 file. That is common for new practices, ' +
        'organizations whose clinicians bill under their own NPIs, practices that see few Medicare patients, and codes with fewer than 11 patients, which CMS leaves out.'));
      return;
    }
    var area = !d.areaFailed;
    body.appendChild(h('div', { class: 'fp-wrap', tabindex: '0', role: 'region', 'aria-label': 'Medicare footprint table' }, h('table', { class: 'fp-table' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Code'), h('th', {}, 'You'), h('th', {}, 'Patients'), h('th', {}, 'You were paid'),
        h('th', {}, area ? 'Others nearby' : ''), h('th', {}, area ? 'Your share' : ''), h('th', {}, 'Doctor fee nearby'), h('th', {}, 'Facility fee nearby'))),
      h('tbody', {}, d.rows.map(function (r) {
        return h('tr', {},
          h('td', {}, h('b', {}, r.code), h('div', { class: 'muted small' }, r.description)),
          h('td', { class: 'n' }, r.services.toLocaleString()),
          h('td', { class: 'n' }, r.patients ? r.patients.toLocaleString() + '+' : '—'),
          h('td', { class: 'n' }, money(r.avg_paid)),
          h('td', { class: 'n' }, area ? r.area_billers.toLocaleString() : ''),
          h('td', { class: 'n' }, area && r.share != null ? Math.round(r.share * 100) + '%' : ''),
          h('td', { class: 'n' }, area ? money(r.doctor_fee) : '—'),
          h('td', { class: 'n' }, area ? money(r.facility_fee) : '—'));
      })))));
    body.appendChild(h('p', { class: 'muted small' },
      'Traditional Medicare only, CMS\'s 2024 file. Services are times billed; patients are the most seen on any one line, so a floor. ' +
      'Paid amounts are Medicare\'s average payment per service. "Nearby" is every ZIP whose centre is within 10 miles' +
      (d.zips ? ' (' + d.zips + ' ZIPs)' : '') + '; the doctor fee is what clinicians were paid, the facility fee what surgery centers, labs and imaging centers were paid for the same code.' +
      (d.areaFailed ? ' The nearby figures did not load, so only yours are shown.' : '')));
}

function stat(big, label, sub, href, cls) {
  return h('a', { class: 'stat ' + (cls || ''), href: href },
    h('div', { class: 'big' }, big), h('div', { class: 'lbl' }, label), h('div', { class: 'sub' }, sub));
}

// Leads from ProviderPulse (2026-12-22, listing-leads): what patients did on
// this account's claimed listings, or on every claimed listing for the admin.
// The server decides whose. Loaded by the card itself so a slow or failed read
// never holds up the page. A booking link click is never called a booking:
// patients who booked are only what the practice itself counts (065).
var LEAD_LABELS = [['sheet_open', 'Profile views'], ['call_tap', 'Call clicks'], ['directions_open', 'Directions clicks'], ['booking_link_open', 'Booking link clicks']];
var BOOKED_LABEL = ['booked', 'Booked (counted by the practice)'];
// The booked row appears only once its table is there (migration 065).
function leadLabels(d) { return d.booked && d.booked.ready ? LEAD_LABELS.concat([BOOKED_LABEL]) : LEAD_LABELS; }
function dayWords(d, year) {
  return new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: year ? 'numeric' : undefined, timeZone: 'UTC' });
}
function leadChange(now, prev) {
  if (prev == null) return 'No earlier period yet';
  if (now === prev) return 'Same as before (' + prev.toLocaleString() + ')';
  return (now > prev ? 'Up ' : 'Down ') + Math.abs(now - prev).toLocaleString() + ' from ' + prev.toLocaleString();
}
// One line per listing and day, zeros included, from the day counting began.
// A count that had not started yet is left empty, not zero.
function leadsCsv(d) {
  var labels = leadLabels(d), by = {};
  var rows = [['Date (UTC)', 'NPI', 'Listing'].concat(labels.map(function (l) { return l[1]; }))];
  function started(k, day) {
    var b = k === 'booking_link_open' ? d.booking : k === 'booked' ? d.booked : null;
    return !b || !!(b.since && day >= b.since);
  }
  d.daily.forEach(function (r) { by[r.npi + r.day] = r; });
  for (var t = Date.parse(d.periods.d30.from); t <= Date.parse(d.periods.d30.to); t += 86400000) {
    var day = new Date(t).toISOString().slice(0, 10);
    d.listings.forEach(function (l) {
      if (!l.since || day < l.since) return;
      var r = by[l.npi + day] || {};
      rows.push([day, l.npi, l.name].concat(labels.map(function (x) { return started(x[0], day) ? r[x[0]] || 0 : ''; })));
    });
  }
  return rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n';
}
// Invented counts for a viewer's demo listing. Built here and sent nowhere.
function demoLeads() {
  var DAY = 86400000, today = Date.parse(new Date().toISOString().slice(0, 10)), npi = '0000000000';
  function day(ago) { return new Date(today - ago * DAY).toISOString().slice(0, 10); }
  function sum(from, to) {
    var o = { sheet_open: 0, call_tap: 0, directions_open: 0, booking_link_open: 0, booked: 0 };
    for (var i = from; i <= to; i++) { var c = counts(i); for (var k in o) o[k] += c[k]; }
    return o;
  }
  function counts(i) {   // the same every time, a little lower the further back
    var v = 6 + (i * 5) % 4 - Math.floor(i / 20);
    return { sheet_open: v, call_tap: i % 3 ? 1 : 2, directions_open: i % 2, booking_link_open: i % 4 === 1 ? 2 : i % 2, booked: i % 5 === 2 ? 1 : 0 };
  }
  function period(n) { return { from: day(n), to: day(1), prev_from: day(2 * n), prev_to: day(n + 1), complete: true, prev_complete: true }; }
  var daily = [];
  for (var i = 30; i >= 1; i--) daily.push(Object.assign({ npi: npi, day: day(i) }, counts(i)));
  return { available: true, demo: true, scope: 'own', since: day(90), periods: { d7: period(7), d30: period(30) },
    booking: { ready: true, since: day(90) }, booked: { ready: true, since: day(90), day: day(0), today: { '0000000000': 1 }, max: 50, can_edit: false },
    totals: { d7: sum(1, 7), d7_prev: sum(8, 14), d30: sum(1, 30), d30_prev: sum(31, 60) },
    listings: [{ npi: npi, name: listingName(), since: day(90), d7: sum(1, 7), d30: sum(1, 30) }], daily: daily };
}
function leadsCard() {
  var body = h('div', { class: 'pad' }, h('p', { class: 'muted small' }, 'Loading your leads…'));
  var head = h('div', { class: 'card-h' }, h('h2', {}, 'Leads from ProviderPulse'));
  var card = h('div', { class: 'card leads' }, head, body);
  function show(d) { clear(body); paintLeads(head, body, d); }
  // A viewer's demo listing is fictional and has no leads to read.
  if (S.demo && !session.admin) show(demoLeads());
  else if (S.leads) show(S.leads);
  else api('/listing-leads', { timeout: 20000 }).then(function (d) { S.leads = d; show(d); })
    .catch(function () { clear(body); body.appendChild(h('p', { class: 'muted small' }, 'Your leads did not load. Reload to try again.')); });
  return card;
}
// "+1 booked" and its undo, for today. Only a press and which listing are sent:
// never add a text box here. Hidden until the server says the table is ready,
// and for the admin, whose view is read only. The demo shows it switched off.
function bookedControl(d) {
  var b = d.booked;
  if (!b || !b.ready || !(b.can_edit || d.demo) || !d.listings.length) return null;
  var busy = false, npi = d.listings[0].npi;
  var count = h('b', { class: 'booked-n' }), say = h('p', { class: 'small booked-say', role: 'status' });
  var add = h('button', { class: 'btn primary', type: 'button', onclick: function () { press('add'); } }, '+1 booked');
  var undo = h('button', { class: 'btn', type: 'button', onclick: function () { press('undo'); } }, 'Undo last');
  var pick = d.listings.length > 1 ? h('select', { onchange: function () { npi = pick.value; say.textContent = ''; paint(); } },
    d.listings.map(function (l) { return h('option', { value: l.npi }, l.name + ' (NPI ' + l.npi + ')'); })) : null;
  function paint() {
    var n = b.today[npi] || 0;
    count.textContent = n.toLocaleString();
    add.disabled = busy || !b.can_edit || n >= b.max;
    undo.disabled = busy || !b.can_edit || n < 1;
    if (pick) pick.disabled = busy;
  }
  function press(action) {
    if (busy) return;
    var forNpi = npi, from = document.activeElement;
    busy = true; say.textContent = ''; paint();
    api('/booked-count', { method: 'POST', body: { npi: forNpi, action: action } }).then(function (r) {
      if (r.day !== b.day) { b.day = r.day; b.today = {}; }   // the page was left open overnight
      b.today[forNpi] = r.n;
      say.textContent = (action === 'add' ? 'Added.' : 'Taken back.') + ' Today: ' + r.n + '.';
    }).catch(function (e) { say.textContent = e.status && e.message ? e.message : 'That did not save. Check today\'s count before trying again.'; })
      .then(function () { busy = false; paint(); if (from && !from.disabled && from.focus) from.focus(); });
  }
  paint();
  var next = new Date(Date.parse(b.day) + 86400000).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return h('div', { class: 'booked', role: 'group', 'aria-label': 'Patients who booked' },
    h('h3', {}, 'Did a patient book?'),
    h('p', { class: 'small' }, 'When a patient books and says they found you on ProviderPulse, press the button once.'),
    pick ? h('label', { class: 'booked-pick' }, 'Listing', pick) : null,
    h('div', { class: 'booked-row' }, add, undo, h('span', { class: 'booked-today' }, 'Today: ', count)),
    say,
    h('p', { class: 'small booked-rule' }, h('b', {}, 'Counted by your practice. Don\'t enter patient details.')),
    h('p', { class: 'muted small' }, d.demo ? 'The buttons are switched off in this demo.'
      : 'Today\'s count can be changed until ' + next + ', when a new day starts, and then joins the totals. At most ' + b.max + ' a day.'));
}
function paintLeads(head, body, d) {
  function say(t) { body.appendChild(h('p', { class: 'muted small' }, t)); }
  if (d.demo) body.appendChild(h('p', { class: 'small' }, h('b', {}, 'Invented numbers. '), 'A practice sees its own counts here.'));
  if (!d.available) return say('Lead counting is not switched on yet.');
  if (!d.listings.length) return say(d.scope === 'all' ? 'No claimed listing is live yet.' : 'Counting starts once your listing is live.');
  var control = bookedControl(d);
  if (!d.since || d.since > d.periods.d30.to) { say('Counting has started. The first totals appear the day after your first lead.'); if (control) body.appendChild(control); return; }
  var labels = leadLabels(d);
  head.appendChild(h('button', { class: 'btn sm', type: 'button', onclick: function () {
    downloadCsv(leadsCsv(d), 'providerpulse-leads-' + (d.demo ? 'demo-' : '') + d.periods.d30.from + '-to-' + d.periods.d30.to + '.csv');
  } }, 'Download CSV'));
  if (d.scope === 'all') say('Every live claimed listing (' + d.listings.length.toLocaleString() + ').');
  function cell(k, ev) {
    var n = d.totals[k][ev];
    if (n == null) return h('td', {}, h('span', { class: 'muted small' }, 'Not counted yet'));
    return h('td', {}, h('b', {}, n.toLocaleString()), h('span', { class: 'muted small' }, leadChange(n, (d.totals[k + '_prev'] || {})[ev])));
  }
  function th(label, p) { return h('th', { scope: 'col' }, label, h('span', { class: 'muted small' }, dayWords(p.from) + ' to ' + dayWords(p.to))); }
  body.appendChild(h('table', { class: 'leads-table' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, h('span', { class: 'sr-only' }, 'Lead type')), th('Last 7 days', d.periods.d7), th('Last 30 days', d.periods.d30))),
    h('tbody', {}, labels.map(function (l) { return h('tr', {}, h('th', { scope: 'row' }, l[1]), cell('d7', l[0]), cell('d30', l[0])); }))));
  if (control) body.appendChild(control);
  if (d.listings.length > 1) body.appendChild(h('details', { class: 'leads-by' }, h('summary', {}, 'By listing, last 30 days'),
    h('div', { class: 'leads-scroll', tabindex: '0', role: 'region', 'aria-label': 'Leads by listing' }, h('table', { class: 'leads-table' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Listing'), labels.map(function (l) { return h('th', { scope: 'col' }, l[1]); }))),
      h('tbody', {}, d.listings.map(function (l) {
        return h('tr', {}, h('th', { scope: 'row' }, l.name, h('span', { class: 'muted small' }, 'NPI ' + l.npi)),
          labels.map(function (x) { var n = l.d30[x[0]]; return h('td', {}, n == null ? h('span', { class: 'muted small' }, 'Not counted yet') : n.toLocaleString()); }));
      }))))));
  if (!d.periods.d30.complete) say('Counting began ' + dayWords(d.since, true) + ', so ' + (d.periods.d7.complete ? 'the 30-day totals cover' : 'these totals cover') + ' only the days since.');
  var bs = d.booking && d.booking.since;
  if (bs && bs > d.since && bs >= d.periods.d30.from && bs <= d.periods.d30.to) say('Booking link clicks are counted from ' + dayWords(bs, true) + '.');
  say('A booking link click means a patient opened your booking page, not that they booked. It is counted only where patients see a "Book online" button.');
  say('A click does not prove that a call connected or that anyone visited. Repeat clicks, and your own, count each time. Some visitors are not counted, such as those whose browser asks not to be tracked. Days follow UTC time and end yesterday.');
}

function demandCard() {
  var d = S.demand || {};
  var card = h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h2', {}, 'What patients search for near you')));
  var groups = (d.groups || []).filter(function (g) { return !g.suppressed; }).slice(0, 6);
  if (adminSearchNote()) card.appendChild(h('p', { class: 'muted small pad' }, adminSearchNote()));
  if (!d.available) { card.appendChild(h('p', { class: 'muted pad' }, 'Search counts did not load. Reload to try again.')); return card; }
  if (!groups.length) {
    card.appendChild(h('p', { class: 'muted pad' }, 'Not enough searches in ' + ((S.profile || {}).zip || 'your ZIP') +
      ' yet to show without identifying anyone. Counts appear once a specialty has at least ' + (d.min_group || 5) + ' searches.'));
    return card;
  }
  var max = Math.max.apply(null, groups.map(function (g) { return g.count; }));
  card.appendChild(h('div', { class: 'bars' }, groups.map(function (g) {
    return h('div', { class: 'brow' },
      h('span', { class: 'bl' }, g.taxonomy),
      h('span', { class: 'bt' }, h('i', { style: 'width:' + Math.max(4, Math.round(g.count / max * 100)) + '%' })),
      h('span', { class: 'bn' }, g.count.toLocaleString()));
  })));
  card.appendChild(h('p', { class: 'muted small pad' }, 'Last ' + (d.window_days || 90) + ' days in ' + d.zip +
    '. Small counts are hidden so no patient can be identified.'));
  return card;
}

// Searches for one specialty in the provider's ZIP (UX plan 1.2), from the
// same suppressed demand-stats answer: a count only when the group has at
// least min_group searches. ZIP only, never a sum of nearby ZIPs: two
// overlapping areas could be subtracted to expose a hidden count.
function specDemand(spec) {
  var d = S.demand || {};
  if (!d.available) return { state: 'none', zip: d.zip, days: 90 };
  var count = null, hidden = false;
  (d.groups || []).forEach(function (g) {
    var hit = taxMatches(g.taxonomy, spec.terms) || String(g.taxonomy).toLowerCase() === spec.label.toLowerCase();
    if (!hit) return;
    if (g.suppressed) hidden = true; else count = (count || 0) + g.count;
  });
  return { state: count != null ? 'count' : hidden ? 'hidden' : 'none', count: count, zip: d.zip, min: d.min_group || 5, days: d.window_days || 90 };
}
function specDemandLine(spec) {
  var s = specDemand(spec);
  if (s.state === 'count') return s.count.toLocaleString() + ' patient search' + (s.count === 1 ? '' : 'es') + ' for ' + spec.label.toLowerCase() + ' in ' + s.zip + ' in the last ' + s.days + ' days.';
  if (s.state === 'hidden') return 'Patients searched for ' + spec.label.toLowerCase() + ' in ' + s.zip + ' in the last ' + s.days + ' days, but fewer than ' + s.min + ' times, so the count is hidden to protect their privacy.';
  return 'No recorded searches for ' + spec.label.toLowerCase() + ' in ' + ((S.profile || {}).zip || 'your ZIP') + ' in the last ' + s.days + ' days. Only signed-in patient searches are counted, so this is a floor.';
}

/* ======================================================================== */
/*  MARKET (UX plan 1.1): one answer card, the full dashboard second        */
/* ======================================================================== */
var SEEN_MARKET_KEY = 'pp.portal.seenMarket';
function seenMarket() { try { return localStorage.getItem(SEEN_MARKET_KEY) === '1'; } catch (e) { return false; } }
var marketCache = {};
function loadMarket(zip, label) {
  var key = zip + '|' + label;
  if (marketCache[key]) return marketCache[key];
  var npi = String((S.profile || {}).npi || '');
  var q = '?zip=' + encodeURIComponent(zip) + '&specialty=' + encodeURIComponent(label) + (/^\d{10}$/.test(npi) ? '&npi=' + npi : '');
  // market-score has a 20s ceiling (netlify.toml); the client waits longer.
  var job = api('/market-score' + q, { auth: false, timeout: 24000 });
  marketCache[key] = job;
  job.then(function (d) { if (!d || !d.model || !d.model.specialties) delete marketCache[key]; }, function () { delete marketCache[key]; track('error', 'market_failed'); });
  return job;
}
VIEWS.market = function () {
  try { localStorage.setItem(SEEN_MARKET_KEY, '1'); } catch (e) {}
  var p = S.profile || {};
  var spec = mySpecialty();
  var scored = (window.SCORED_SPECIALTIES || []).some(function (s) { return s[0] === spec.label; });
  var zip = String(p.zip || '');
  var body = h('div', { class: 'card stack' }, h('p', { class: 'muted pad' }, 'Scoring your market. This can take up to 20 seconds…'));
  var full = h('a', { class: 'btn', href: '/dashboard' }, 'Open full dashboard');
  var view = h('section', { class: 'view' },
    pageHead('Market', 'How ' + (zip ? zip : 'your area') + ' looks for ' + (scored ? spec.label.toLowerCase() : 'your specialty') + ', from public data.', full),
    body,
    !(S.demand && S.demand.available) ? null : h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h2', {}, 'Patients searching for your specialty')),
      adminSearchNote() ? h('p', { class: 'muted small pad' }, adminSearchNote()) : null,
      h('p', { class: 'pad' }, specDemandLine(spec)),
      h('p', { class: 'muted small pad', style: 'padding-top:0' }, 'Groups under ' + ((S.demand || {}).min_group || 5) + ' searches are hidden so no patient can be identified. We record what was searched, never who searched.')));
  if (!/^\d{5}$/.test(zip)) { clear(body); body.appendChild(h('p', { class: 'muted pad' }, 'Add a practice ZIP in My listing to see your market.')); return view; }
  loadMarket(zip, scored ? spec.label : '').then(function (d) {
    clear(body);
    var M = d && d.model;
    if (!M || !M.specialties) {
      body.appendChild(h('p', { class: 'pad' }, (M && M.reason) || d.reason || 'We cannot score this ZIP from public data.'));
      return;
    }
    var x = M.specialties.filter(function (s) { return s.specialty === M.headline; })[0] || M.specialties[0];
    var conf = String(x.confidence || '');
    var comp = x.evidence && x.evidence.competition;
    var c = d.catchment || {};
    var area = c.zip_count > 1 ? 'this ZIP and ' + (c.zip_count - 1) + ' nearby (within ' + c.furthest_miles + ' mi)' : 'this ZIP';
    body.appendChild(h('div', { class: 'pad' },
      scored ? null : h('p', { class: 'muted small', style: 'margin-top:0' }, 'Your listed specialty is not one the model scores, so this shows ' + x.specialty.toLowerCase() + '. The full dashboard can score others.'),
      h('div', { class: 'mk-top' },
        h('div', {}, h('div', { class: 'mk-score' }, h('b', {}, x.score == null ? '--' : String(x.score)), h('span', {}, ' / 100')),
          h('div', { class: 'muted small' }, 'Opportunity score')),
        h('div', {}, h('span', { class: 'chip' }, MarketModel.labelFor(x.archetype, x.specialty)),
          h('p', { class: 'small', style: 'margin:6px 0 0' }, x.strategy || ''))),
      x.scores ? h('p', { class: 'small' }, 'Patients need care here: ', h('b', {}, x.scores.patient_need == null ? 'n/a' : String(x.scores.patient_need)),
        ' · A practice can make it here: ', h('b', {}, x.scores.viability == null ? 'n/a' : String(x.scores.viability))) : null,
      (x.reasons || []).length ? h('ol', { class: 'mk-reasons small' }, x.reasons.slice(0, 3).map(function (r) {
        return h('li', {}, h('span', { class: 'sr-only' }, r.direction === 'up' ? 'Raises the score: ' : 'Lowers the score: '), r.text);
      })) : null,
      comp ? h('p', { class: 'small' }, 'Competitors, not scored: ' + (comp.nearest_miles == null ? 'none of your specialty within the area.' : 'the nearest is ' + comp.nearest_miles + ' mi away.')) : null,
      window.MarketModel && MarketModel.evidenceText ? h('p', { class: 'muted small' }, MarketModel.evidenceText(x.specialty)) : null,
      h('p', { class: 'muted small' }, 'Scored over ' + area + '. ' + (conf ? conf.charAt(0).toUpperCase() + conf.slice(1) + ' confidence' : '') +
        ((x.caveats || []).length ? '; ' + x.caveats.length + ' data note' + (x.caveats.length === 1 ? '' : 's') + ' in the full dashboard.' : '.')),
      h('div', { class: 'row-acts' }, h('a', { class: 'btn primary sm', href: '/dashboard' }, 'Open full dashboard'),
        h('span', { class: 'muted small' }, 'Every factor, what-if scenarios, other ZIPs and specialties.'))));
  }, function (e) {
    clear(body);
    body.appendChild(h('p', { class: 'pad' }, 'The market score did not load (' + (e.status ? 'error ' + e.status : 'timed out') + '). Reload to try again, or open the full dashboard.'));
  });
  return view;
};

/* ======================================================================== */
/*  APPOINTMENTS                                                            */
/* ======================================================================== */
var APPT_LABEL = { requested: 'New request', confirmed: 'Confirmed', declined: 'Declined',
                   cancelled: 'Cancelled by patient', completed: 'Completed' };

VIEWS.appointments = function () {
  var tab = (location.hash.split('/')[2] || 'new');
  var all = S.appointments || [];
  var ups = upcoming();
  var lists = {
    'new': newRequests(),
    upcoming: ups.slice().sort(function (a, b) { return new Date(a.requested_time || 0) - new Date(b.requested_time || 0); }),
    past: all.filter(function (a) { return a.status !== 'requested' && ups.indexOf(a) === -1; })
  };
  var tabs = h('div', { class: 'tabs', role: 'tablist' }, [['new', 'New'], ['upcoming', 'Upcoming'], ['past', 'Past']].map(function (t) {
    return h('a', { href: '#/appointments/' + t[0], role: 'tab', class: 'tab' + (tab === t[0] ? ' on' : ''), 'aria-selected': tab === t[0] ? 'true' : 'false' },
      t[1], h('span', { class: 'tcount' }, String(lists[t[0]].length)));
  }));
  var list = h('div', { class: 'card flush' });
  var items = lists[tab] || [];
  if (!items.length) list.appendChild(h('p', { class: 'muted pad' },
    tab === 'new' ? 'No new requests right now.' : tab === 'upcoming' ? 'No confirmed visits coming up.' : 'Nothing here yet.'));
  items.forEach(function (a) { list.appendChild(apptRow(a, false)); });
  return h('section', { class: 'view' },
    pageHead('Appointments', 'Requests from patients who found you on ProviderPulse. Confirming unlocks a short pre-visit briefing.',
      h('button', { class: 'btn', type: 'button', onclick: function () { Promise.all([loadAppointments(), loadCallbacks()]).then(render); } }, '↻ Refresh')),
    callbacksCard(), tabs, list);
};

function apptRow(a, compact) {
  var brief = h('div', { class: 'brief', hidden: true });
  var resched = h('div', { class: 'resched', hidden: true });
  var acts = h('div', { class: 'row-acts' });
  if (a.status === 'requested') {
    acts.appendChild(h('button', { class: 'btn primary sm', type: 'button', onclick: function () { move(a, 'confirmed'); } },
      a.requested_time ? 'Confirm ' + fmtWhen(a.requested_time) : 'Confirm'));
    if (!compact) {
      acts.appendChild(h('button', { class: 'btn sm', type: 'button', onclick: function () { resched.hidden = !resched.hidden; } }, 'Confirm another time'));
      var when = h('input', { type: 'datetime-local', 'aria-label': 'New time' });
      resched.appendChild(when);
      resched.appendChild(h('button', { class: 'btn primary sm', type: 'button', onclick: function () {
        if (!when.value) { when.focus(); return; }
        move(a, 'confirmed', new Date(when.value).toISOString());
      } }, 'Confirm at this time'));
    }
    acts.appendChild(h('button', { class: 'btn sm danger', type: 'button', onclick: function () { move(a, 'declined'); } }, 'Decline'));
  } else if (a.status === 'confirmed') {
    acts.appendChild(h('button', { class: 'btn sm', type: 'button', onclick: function () { showBrief(a, brief); } }, 'Pre-visit briefing'));
    acts.appendChild(h('button', { class: 'btn sm', type: 'button', onclick: function () { move(a, 'completed'); } }, 'Mark completed'));
    acts.appendChild(h('button', { class: 'btn sm danger', type: 'button', onclick: function () { move(a, 'declined'); } }, 'Cancel visit'));
  } else if (a.status === 'completed') {
    acts.appendChild(h('button', { class: 'btn sm', type: 'button', onclick: function () { showBrief(a, brief); } }, 'Pre-visit briefing'));
  }
  return h('div', { class: 'appt' },
    h('div', { class: 'av', style: '--h:' + hueFor(a.id) }, initials(a.patient_name)),
    h('div', { class: 'appt-main' },
      h('div', { class: 'appt-top' }, h('b', {}, a.patient_name || 'Patient'),
        h('span', { class: 'status s-' + a.status }, APPT_LABEL[a.status] || a.status)),
      h('div', { class: 'muted small' }, fmtWhen(a.requested_time), a.created_at ? ' · requested ' + ago(a.created_at) : '',
        a.listing_name ? ' · for ' + titleCase(a.listing_name) + ' (NPI ' + a.npi + ')' : ''),
      a.reason ? h('div', { class: 'reason' }, a.reason) : null,
      acts, resched, brief));
}

function move(a, status, time) {
  var body = { id: a.id, status: status };
  if (time) body.requested_time = time;
  api('/appointment-request', { method: 'PATCH', body: body }).then(function () {
    toast(status === 'confirmed' ? 'Confirmed. The patient will see it in their appointments.' : status === 'completed' ? 'Marked completed.' : 'Updated.');
    return loadAppointments();
  }).then(render).catch(function (e) { toast(e.message, true); });
}

function showBrief(a, out) {
  out.hidden = false;
  clear(out);
  out.appendChild(h('span', { class: 'muted' }, 'Preparing the briefing…'));
  api('/appointment-briefing', { method: 'POST', body: { appointment_id: a.id } }).then(function (d) {
    var s = d.briefing && d.briefing.summary;
    clear(out);
    if (!s) { out.appendChild(h('span', { class: 'muted' }, 'The briefing is unavailable right now.')); return; }
    out.appendChild(h('div', { class: 'brief-h' }, 'Pre-visit briefing'));
    out.appendChild(h('p', {}, s.narrative));
    if (s.known_conditions && s.known_conditions.length) out.appendChild(h('div', { class: 'small' }, h('b', {}, 'Reported conditions: '), s.known_conditions.join(', ')));
    out.appendChild(h('div', { class: 'muted small' }, 'Organized from what the patient reported and approved. Not a diagnosis.'));
  }).catch(function (e) { clear(out); out.appendChild(h('span', { class: 'err' }, e.message)); });
}

/* ======================================================================== */
/*  MY LISTING                                                              */
/* ======================================================================== */
var DAYS = [['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday']];

VIEWS.listing = function () {
  // The account's own listing, or one of its added NPIs (2026-10-25): each
  // keeps its own details, so the same sections edit whichever is chosen.
  var added = S.editing;
  var p = added || S.profile || {};
  var myIns = added ? (added.insurance || []) : S.insurance;
  var preview = h('div', { class: 'preview' });
  function paintPreview() { clear(preview); preview.appendChild(previewCard(p, myIns)); }

  // Saves one section. The profile endpoint accepts any subset of fields, so a
  // save never touches fields from another section.
  function saver(btn, collect) {
    return function () {
      var body = collect();
      if (!body) return;
      btn.disabled = true;
      var req = added ? api('/provider-npis', { method: 'PUT', body: Object.assign({ id: added.id }, body) })
        : api('/profile', { method: 'PUT', body: body });
      req.then(function (d) {
        // A held name (migration 068) is not the listing's name yet.
        var held = d && d.name_change !== undefined;
        Object.keys(body).forEach(function (k) { if (k !== 'insurances' && !(held && k === 'org_name')) p[k] = body[k]; });
        if (held) { p.name_change = d.name_change; p.name_change_failed = false; paintNameWait(); }
        if (body.insurances) { myIns = body.insurances.slice(); if (added) added.insurance = myIns; else S.insurance = myIns; }
        track('step', 'listing_saved');
        btn.disabled = false; btn.textContent = held && d.name_change ? 'Sent for review' : 'Saved ✓';
        setTimeout(function () { btn.textContent = 'Save'; }, 1800);
        paintPreview(); paintConfirm(); paintNav('listing');
      }).catch(function (e) { btn.disabled = false; toast(e.message, true); });
    };
  }

  /* availability */
  function seg(name, value, labels) {
    var wrap = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': name });
    [[true, labels[0]], [false, labels[1]]].forEach(function (o) {
      wrap.appendChild(h('button', { type: 'button', role: 'radio', 'aria-checked': value === o[0] ? 'true' : 'false',
        class: value === o[0] ? 'on' : '', onclick: function () {
          value = o[0]; wrap.querySelectorAll('button').forEach(function (b) { b.className = ''; b.setAttribute('aria-checked', 'false'); });
          this.className = 'on'; this.setAttribute('aria-checked', 'true'); wrap._v = value;
        } }, o[1]));
    });
    wrap._v = value;
    return wrap;
  }
  var fAccept = seg('Accepting new patients', p.accepting_new_patients, ['Yes, accepting', 'Not right now']);
  var fTele = seg('Telehealth', p.telehealth, ['Offer telehealth', 'In person only']);
  var availSave = h('button', { class: 'btn primary', type: 'button' }, 'Save');
  availSave.onclick = saver(availSave, function () {
    var b = {};
    if (fAccept._v === true || fAccept._v === false) b.accepting_new_patients = fAccept._v;
    if (fTele._v === true || fTele._v === false) b.telehealth = fTele._v;
    if (!Object.keys(b).length) { toast('Choose an option first.', true); return null; }
    return b;
  });

  /* about */
  var fPhone = h('input', { value: p.phone || '', inputmode: 'tel', placeholder: '(901) 555-0100' });
  var regPhone = h('dd', {}, p.npi ? 'Loading…' : '—'), regFax = h('dd', {}, p.npi ? 'Loading…' : '—');
  var fBio = h('textarea', { maxlength: '600', rows: '4', placeholder: 'Who you see, what you focus on, languages spoken, what a first visit is like.' });
  fBio.value = p.bio || '';
  var bioCount = h('span', { class: 'muted small' }, (fBio.value.length) + ' / 600');
  fBio.addEventListener('input', function () { bioCount.textContent = fBio.value.length + ' / 600'; });
  var aboutSave = h('button', { class: 'btn primary', type: 'button' }, 'Save');
  var fBook = h('input', { type: 'url', value: p.booking_url || '', maxlength: '500', placeholder: 'https://', 'aria-label': 'Online booking link (optional)', autocapitalize: 'off', spellcheck: 'false' });
  aboutSave.onclick = saver(aboutSave, function () {
    var link = fBook.value.trim(), out = { phone: fPhone.value.trim(), bio: fBio.value.trim() };
    if (link && !EnhancedListing.httpsUrl(link)) { toast('A booking link must be a full web address that starts with https://', true); return null; }
    if (link !== (p.booking_url || '')) out.booking_url = link;   // only when it changed, so saving a phone number never depends on it
    return out;
  });

  /* address */
  var fAddr = h('input', { value: p.address_line || '', 'aria-label': 'Street address', autocomplete: 'address-line1' }), fCity = h('input', { value: p.city || '', 'aria-label': 'City', autocomplete: 'address-level2' });
  var fState = h('input', { value: p.state || '', maxlength: '2', 'aria-label': 'State', autocomplete: 'address-level1' }), fZip = h('input', { value: p.zip || '', maxlength: '5', inputmode: 'numeric', 'aria-label': 'ZIP code', autocomplete: 'postal-code' });
  var addrSave = h('button', { class: 'btn primary', type: 'button' }, 'Save');
  addrSave.onclick = saver(addrSave, function () {
    if (fZip.value.trim() && !/^\d{5}$/.test(fZip.value.trim())) { toast('ZIP must be 5 digits.', true); return null; }
    return { address_line: fAddr.value.trim(), city: fCity.value.trim(), state: fState.value.trim().toUpperCase(), zip: fZip.value.trim() };
  });

  /* hours */
  var hrs = (p.office_hours && typeof p.office_hours === 'object') ? p.office_hours : {};
  var rows = DAYS.map(function (d) {
    var v = hrs[d[0]] || {};
    var open = h('input', { type: 'time', value: v.open || '', 'aria-label': d[1] + ' opens' });
    var close = h('input', { type: 'time', value: v.close || '', 'aria-label': d[1] + ' closes' });
    var closed = h('input', { type: 'checkbox', checked: !v.open, 'aria-label': d[1] + ' closed' });
    function sync() { open.disabled = close.disabled = closed.checked; }
    closed.addEventListener('change', sync); sync();
    return { key: d[0], el: h('div', { class: 'hrow' }, h('span', { class: 'day' }, d[1]), open, h('span', { class: 'muted' }, 'to'), close,
      h('label', { class: 'closed' }, closed, ' Closed')), open: open, close: close, closed: closed };
  });
  var copyBtn = h('button', { class: 'btn sm', type: 'button', onclick: function () {
    var m = rows[0];
    rows.slice(1, 5).forEach(function (r) { r.open.value = m.open.value; r.close.value = m.close.value; r.closed.checked = m.closed.checked; r.open.disabled = r.close.disabled = m.closed.checked; });
  } }, 'Copy Monday to Tue–Fri');
  var fNote = h('input', { value: p.hours_note || '', placeholder: 'e.g. Closed 12–1 for lunch' });
  var hoursSave = h('button', { class: 'btn primary', type: 'button' }, 'Save');
  hoursSave.onclick = saver(hoursSave, function () {
    var out = {};
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (r.closed.checked) continue;
      if (!r.open.value || !r.close.value) { toast('Add both times for ' + DAYS[i][1] + ', or mark it closed.', true); return null; }
      out[r.key] = { open: r.open.value, close: r.close.value };
    }
    return { office_hours: Object.keys(out).length ? out : null, hours_note: fNote.value.trim() };
  });

  /* insurance */
  var chosen = myIns.slice();
  var chosenEl = h('div', { class: 'chosen' });
  var insSub = h('p', { class: 'muted small' });
  var optsEl = h('div', { class: 'opts' });
  var q = h('input', { type: 'search', placeholder: 'Search plans, e.g. Blue Cross, Medicaid, Aetna', 'aria-label': 'Search insurance plans' });
  var other = h('input', { placeholder: 'Plan not listed? Type it and press Add' });
  function paintIns() {
    insSub.textContent = chosen.length + ' plan' + (chosen.length === 1 ? '' : 's') + ' selected. Patients see "Takes your plan" when theirs matches exactly.';
    clear(chosenEl);
    if (!chosen.length) chosenEl.appendChild(h('span', { class: 'muted small' }, 'No plans selected yet.'));
    chosen.forEach(function (n) {
      chosenEl.appendChild(h('span', { class: 'pchip' }, n, h('button', { type: 'button', 'aria-label': 'Remove ' + n,
        onclick: function () { chosen.splice(chosen.indexOf(n), 1); paintIns(); } }, '×')));
    });
    clear(optsEl);
    var f = q.value.trim().toLowerCase();
    var list = (S.payers || []).filter(function (x) { return !f || x.name.toLowerCase().indexOf(f) !== -1; });
    if (!S.payers) optsEl.appendChild(h('span', { class: 'muted small' }, 'Loading plans…'));
    else if (!list.length) optsEl.appendChild(h('span', { class: 'muted small' }, 'No plans match. Add it below.'));
    list.forEach(function (x) {
      var on = chosen.indexOf(x.name) !== -1;
      optsEl.appendChild(h('button', { type: 'button', class: 'opt' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', onclick: function () {
        if (on) chosen.splice(chosen.indexOf(x.name), 1); else chosen.push(x.name);
        paintIns();
      } }, on ? '✓ ' : '+ ', x.name, x.local ? h('span', { class: 'loc' }, ' · ' + (p.state || 'local')) : null));
    });
  }
  q.addEventListener('input', paintIns);
  if (!S.payers) {
    api('/payers' + (/^\d{5}$/.test(String(p.zip || '')) ? '?zip=' + encodeURIComponent(p.zip) : ''), { auth: false })
      .then(function (d) { S.payers = d.payers || []; paintIns(); }).catch(function () { S.payers = []; paintIns(); });
  }
  paintIns();
  var insSave = h('button', { class: 'btn primary', type: 'button' }, 'Save');
  insSave.onclick = saver(insSave, function () { return { insurances: chosen.slice() }; });

  function section(id, title, sub, body, btn) {
    return h('div', { class: 'card sec', id: 'sec-' + id },
      h('div', { class: 'card-h' }, h('div', {}, h('h2', {}, title), sub ? (typeof sub === 'string' ? h('p', { class: 'muted small' }, sub) : sub) : null), btn),
      body);
  }

  /* these details are still right */
  // Jumps to a section of this page without redrawing it, so nothing typed is lost.
  function jump(id) {
    return function (e) {
      var t = $('sec-' + id); if (!t) return;
      e.preventDefault(); t.scrollIntoView({ block: 'start', behavior: 'smooth' }); t.classList.remove('flash'); void t.offsetWidth; t.classList.add('flash');
      var f = t.querySelector('input:not([disabled]), textarea, .seg button'); if (f) f.focus({ preventScroll: true });
    };
  }
  function foldNote(state) { return state ? ' · confirmed ' + EnhancedListing.longDate(state.on) : ' · not confirmed yet'; }
  function confirmUnit(u, told) {   // told: the folded heading's note, when there is one
    var none = h('span', { class: 'muted' }, 'Not listed'), at = u.at, saved = u.state;
    var acc = p.accepting_new_patients;
    function row(label, value, sec) {
      return [h('dt', {}, label), h('dd', {}, h('span', {}, value || none.cloneNode(true)),
        h('a', { class: 'cf-edit', href: sec === 'locations' ? '#/locations' : '#/listing/' + sec, onclick: sec === 'locations' ? null : jump(sec), 'aria-label': 'Edit ' + label.toLowerCase() }, 'Edit'))];
    }
    var hrs = EnhancedListing.week(u.hours.hours).length ? EnhancedListing.weekLine(u.hours.hours) + (u.hours.note ? ' (' + u.hours.note + ')' : '') : null;
    var say = h('p', { class: 'small cf-say', role: 'status' });
    function when() {
      clear(say); if (!saved) { say.textContent = 'Not confirmed yet. Patients see no date.'; return; }
      say.appendChild(h('b', {}, 'Confirmed ' + EnhancedListing.longDate(saved.on) + '. '));
      say.appendChild(document.createTextNode(saved.due ? 'That was over ' + S.confirm.max_age_days + ' days ago. Please check them again.' : 'Patients see this date on your listing.'));
    }
    var btn = h('button', { class: 'btn primary', type: 'button', disabled: !S.confirm.can_confirm || S.demo, onclick: function () {
      btn.disabled = true;
      api('/listing-confirm', { method: 'POST', body: { id: u.id } }).then(function (d) {
        saved = S.confirm.dates[d.id] = { on: d.on, due: d.due }; btn.disabled = false; when(); btn.focus();
        box.classList.remove('due'); if (told) told.textContent = foldNote(saved);
      }).catch(function (e) { btn.disabled = false; clear(say); say.textContent = e.status && e.message ? e.message : 'That did not save. Try again.'; });
    } }, 'These details are still right');
    when();
    // Is the street shown? Without evidence of a workplace it may be a home (docs/SECURITY.md).
    var where = h('div', { class: 'cf-where' });
    var ADDR = { shown: 'Patients see this street address and its map pin.', hidden: 'Patients see "Exact address not shown". We hide a street until we know it is a workplace.',
      home: 'Hidden as a home: patients see no street, map pin, phone or fax.' };
    function paintWhere(failed) {
      clear(where);
      var st = ((S.addr || {}).states || {})[String(u.id).toLowerCase()];
      if (!S.addr || S.addr.ready === false || (!st && !S.addr.failed)) return;
      if (S.addr.failed) { where.appendChild(h('p', { class: 'muted small' }, 'We could not load whether patients see this street address. Reload to try again.')); return; }
      function choose(choice, label, cls) {
        return h('button', { class: 'btn sm' + (cls || ''), type: 'button', onclick: function () {
          where.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
          api('/address-choice', { method: 'POST', body: { id: u.id, choice: choice } })
            .then(function (d) { S.addr.states[String(u.id).toLowerCase()] = d.state; return d.state === 'home' ? loadAddressStates() : null; })
            .then(function () { paintWhere(); var b = where.querySelector('button'); if (b) b.focus(); })
            .catch(function (e) { paintWhere(e.status && e.message ? e.message : 'That did not save. Try again.'); });
        } }, label);
      }
      where.appendChild(h('p', { class: 'small', role: 'status' }, ADDR[st]));
      if (S.addr.can_change && !S.demo) where.appendChild(h('div', { class: 'cf-act' }, st !== 'shown' ? choose('workplace', 'This is my workplace: show it', ' primary') : null, st !== 'home' ? choose('home', 'This is my home address: hide it') : null));
      if (failed) where.appendChild(h('p', { class: 'small', role: 'alert' }, failed));
    }
    paintWhere();
    var box = h('div', { class: 'cf-unit' + (saved && saved.due ? ' due' : '') },
      h('dl', { class: 'cf-list' }, row('Name', u.name, 'name'),
        row('Address', at.address_line ? [titleCase(at.address_line), titleCase(at.city || ''), [at.state, at.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') : null, u.kind === 'location' ? 'locations' : 'address'),
        row('Phone', u.phone ? EnhancedListing.phone(u.phone) : null, 'about'), row('Hours', hrs, 'hours'),
        row('Insurance', u.ins.length ? u.ins.join(', ') : null, 'insurance'),
        row('New patients', acc === true ? 'Accepting new patients' : acc === false ? 'Not taking new patients' : null, 'availability')),
      where, h('div', { class: 'cf-act' }, btn, say),
      S.demo || !S.confirm.can_confirm ? h('p', { class: 'muted small' }, S.demo ? 'The button is switched off in this demo.' : 'This account is read only, so it cannot confirm details.') : null);
    return box;
  }
  var confirmEl = h('div');
  function paintConfirm() {
    clear(confirmEl);
    if (!S.confirm || S.confirm.ready === false) return;
    if (S.confirm.failed) { confirmEl.appendChild(h('p', { class: 'muted small' }, 'We could not load when you last confirmed your details. Reload to try again.')); return; }
    var units = confirmUnits(added); if (!units.length) return;
    confirmEl.appendChild(h('div', { class: 'card sec cf', id: 'sec-confirm' }, h('div', { class: 'card-h' }, h('div', {}, h('h2', {}, 'Are these details still right?'),
      h('p', { class: 'muted small' }, 'This is what patients see. Edit anything that is wrong, then confirm the rest. Saving an edit does not confirm the other details.' +
        (units.length > 1 ? ' Each location is confirmed on its own.' : '')))),
      units.length === 1 ? confirmUnit(units[0]) : units.map(function (u, i) {
        var told = h('span', { class: 'muted small' }, foldNote(u.state));
        return h('details', { open: i === 0 || !!(u.state && u.state.due) }, h('summary', {}, unitWhere(u) || u.name, told), confirmUnit(u, told));
      })));
  }

  /* name */
  var regName = [p.first_name, p.last_name].filter(Boolean).join(' ');
  var fName = h('input', { value: p.org_name || '', maxlength: '120', 'aria-label': 'Name patients see', placeholder: titleCase(regName) });
  var nameSave = h('button', { class: 'btn primary', type: 'button' }, 'Save');
  nameSave.onclick = saver(nameSave, function () {
    var v = fName.value.trim();
    if (!v && (!regName || Number(p.entity_type) === 2)) { toast('Enter the name patients should see.', true); return null; }
    return { org_name: v || null };
  });

  // The name patients see stays until a person approves the new one.
  var nameWait = h('div', {}), reviewed = p.name_change !== undefined || !!p.name_change_failed;   // false before migration 068
  function paintNameWait() {
    clear(nameWait);
    var w = p.name_change;
    if (p.name_change_failed) nameWait.appendChild(h('p', { class: 'muted small nw' }, 'We could not check whether a new name is waiting for review. Reload to try again.'));
    if (!w) return;
    var wait = w.status === 'pending';
    nameWait.appendChild(h('div', { class: 'banner warn nw', role: 'status' }, h('b', {}, wait ? 'Waiting for review' : 'New name not approved'),
      h('dl', { class: 'kv' }, h('dt', {}, 'Current name'), h('dd', {}, listingName(p)), h('dt', {}, wait ? 'New name' : 'Name you sent'), h('dd', {}, w.name || '')),
      h('p', { class: 'small' }, wait ? 'Patients keep seeing the current name until we approve the new one. Everything else on this page still saves right away.' : 'Patients keep seeing the current name. You can send a different one.'),
      wait ? h('button', { class: 'btn sm', type: 'button', onclick: function () { fName.value = p.org_name || ''; saver(this, function () { return { org_name: p.org_name || null }; })(); } }, 'Withdraw new name') : null));
  }
  paintNameWait();

  // With added NPIs, a switcher picks which listing these sections edit.
  var picker = null;
  if (S.npis && S.npis.length) {
    picker = h('select', { class: 'npi-pick', 'aria-label': 'Which listing to edit', onchange: function (e) {
      var id = e.target.value;
      S.editing = S.npis.filter(function (n) { return n.id === id; })[0] || null;
      render();
    } }, h('option', { value: '' }, listingName(S.profile) + ((S.profile || {}).npi ? ' · NPI ' + S.profile.npi : '') + ' (this account)'),
      S.npis.map(function (n) {
        return h('option', { value: n.id, selected: added && added.id === n.id }, listingName(n) + ' · NPI ' + n.npi + (n.status === 'live' ? '' : ' (' + (n.status === 'review' ? 'under review' : 'blocked') + ')'));
      }));
  }
  var view = h('section', { class: 'view' },
    pageHead('My listing', added ? 'An NPI added to your account. Its listing is separate: these sections save for this NPI only.'
      : 'What patients see when they search. Each section saves on its own and goes live immediately' + (!reviewed ? '.' : ', except a new name, which we check first.'), picker),
    added && added.status !== 'live' ? h('div', { class: 'banner warn' }, added.status === 'review'
      ? 'This NPI is held for a short review before patients see it. You can fill in its listing meanwhile.'
      : 'This NPI was not approved, so patients do not see it.') : null,
    confirmEl,
    h('div', { class: 'split' },
      h('div', { class: 'secs' },
        !S.confirm || S.confirm.ready === false ? null : section('name', 'Name', regName && Number(p.entity_type) !== 2 ? 'Leave this blank to show ' + titleCase(regName) + '.' : 'The name patients see.',
          h('div', { class: 'form' }, nameWait, fName, h('p', { class: 'muted small', style: 'margin:0' }, !reviewed ? null : 'We check a new name before patients see it.')), nameSave),
        section('availability', 'Availability', 'The two things patients filter on most.',
          h('div', { class: 'form' }, h('label', {}, 'Accepting new patients'), fAccept, h('label', {}, 'Telehealth'), fTele), availSave),
        section('insurance', 'Insurance accepted', insSub,
          h('div', { class: 'form' }, chosenEl, q, optsEl,
            h('div', { class: 'inline' }, other, h('button', { class: 'btn sm', type: 'button', onclick: function () {
              var v = other.value.trim().slice(0, 120);
              if (v && chosen.indexOf(v) === -1) { chosen.push(v); other.value = ''; paintIns(); }
            } }, 'Add'))), insSave),
        section('hours', 'Office hours', 'Shown on your card in search results.',
          h('div', { class: 'form' }, rows.map(function (r) { return r.el; }), h('div', { class: 'inline' }, copyBtn),
            h('label', {}, 'Hours note (optional)'), fNote), hoursSave),
        section('about', 'Contact & about', null,
          h('div', { class: 'form' }, h('label', {}, 'Phone'), fPhone, h('label', {}, 'About your practice ', bioCount), fBio,
            h('label', {}, 'Online booking link (optional)'), fBook,
            h('p', { class: 'muted small', style: 'margin:0' }, 'Your own booking page. Patients see it only on an enhanced listing. It must start with https.')), aboutSave),
        section('address', added ? 'Practice address' : 'Registered practice address', added ? 'This NPI\'s address, from the registry when it was added.' : 'Your address of record. Map pins come from Locations.',
          h('div', { class: 'form' }, h('label', {}, 'Street address'), fAddr,
            h('div', { class: 'row3' }, h('div', {}, h('label', {}, 'City'), fCity), h('div', {}, h('label', {}, 'State'), fState), h('div', {}, h('label', {}, 'ZIP'), fZip))), addrSave),
        h('div', { class: 'card sec readonly' }, h('div', { class: 'card-h' }, h('h2', {}, 'From the NPPES registry')),
          h('dl', { class: 'kv' }, h('dt', {}, 'NPI'), h('dd', {}, p.npi || '—'), h('dt', {}, 'Name'), h('dd', {}, listingName(p)),
            h('dt', {}, 'Specialty'), h('dd', {}, p.taxonomy_desc || '—'),
            h('dt', {}, 'Phone'), regPhone, h('dt', {}, 'Fax'), regFax),
          h('p', { class: 'muted small' }, 'These come from the federal registry. Update them at nppes.cms.hhs.gov.'))),
      h('aside', { class: 'side' }, h('div', { class: 'sticky' }, h('div', { class: 'side-h' }, 'How patients see you'), preview,
        h('p', { class: 'muted small' }, 'Your card in patient search. Badges appear as you fill in the sections.')))));
  paintPreview(); paintConfirm();
  if (p.npi) loadRegistryContact(p.npi).then(function (rc) {
    var none = rc && rc.failed ? 'Could not load' : 'None on file';
    regPhone.textContent = rc && rc.phone ? fmtNumber(rc.phone) : none;
    regFax.textContent = (rc && faxText(rc.fax, rc.org_fax, rc.org_fax_name)) || none;
  });
  var sub = location.hash.split('/')[2];
  if (sub) setTimeout(function () { var t = $('sec-' + sub); if (t) { t.scrollIntoView({ block: 'start', behavior: 'smooth' }); t.classList.add('flash'); } }, 50);
  return view;
};

// Mirrors the patient app's result card (assets/find.css .res), so the preview
// is what a patient actually sees.
function previewCard(p, ins) {
  p = p || S.profile || {};
  ins = ins || S.insurance;
  var name = listingName(p);
  var badges = [trustBadge('claimed', 'verified', true)];
  if (p.accepting_new_patients === true) badges.push(h('span', { class: 'badge good' }, 'Accepting new patients'));
  if (p.accepting_new_patients === false) badges.push(h('span', { class: 'badge unknown' }, 'Not taking new patients'));
  if (ins.length) badges.push(h('span', { class: 'badge good' }, planWords(ins[0]).takes));
  if (p.telehealth === true) badges.push(h('span', { class: 'badge tele' }, 'Telehealth'));
  return h('article', { class: 'res' },
    h('div', { class: 'res-main' },
      h('div', { class: 'res-top' }, h('h3', {}, name), h('span', { class: 'dist' }, '1.2 mi')),
      h('div', { class: 'res-spec' }, p.taxonomy_desc || 'Your specialty'),
      h('div', { class: 'res-addr' }, [titleCase(p.address_line || ''), titleCase(p.city || '')].filter(Boolean).join(', ') || 'Add your address'),
      h('div', { class: 'badges' }, badges),
      p.office_hours && Object.keys(p.office_hours).length ? h('div', { class: 'res-hours' }, 'Hours: ', EnhancedListing.weekLine(p.office_hours)) : null,
      h('div', { class: 'actions' },
        S.callbacksOpen === true ? inert('act primary', 'Ask them to call you') : null,
        p.phone ? inert(S.callbacksOpen === true ? 'act' : 'act primary', 'Call ' + EnhancedListing.phone(p.phone)) : null,
        inert('act', 'Details'))));
}

/* ======================================================================== */
/*  LISTING PREVIEW (2026-12-22): standard and enhanced, side by side       */
/* ======================================================================== */
// A button drawn as patients see it that does nothing here.
function inert(cls, text) { return h('span', { class: cls }, text); }
// Whether patients see this NPI enhanced now: true or false from the same
// public answer the patient app reads, or null when it could not be checked.
var enhancedAsked = {};
function loadEnhanced(npi) {
  if (S.demo || !/^\d{10}$/.test(String(npi || ''))) return Promise.resolve(false);
  if (!enhancedAsked[npi]) {
    enhancedAsked[npi] = api('/providers-public?npis=' + npi, { auth: false, timeout: 10000 }).then(function (d) {
      if (!d.providers || d.degraded) throw new Error('not checked');
      return !!(d.providers[npi] && d.providers[npi].enhanced === true);
    }).catch(function () { delete enhancedAsked[npi]; return null; });
  }
  return enhancedAsked[npi];
}
function enhancedActs(p) {
  var out = [], add = function (on, text) { if (on) out.push(inert(out.length ? 'act' : 'act primary', text)); };
  add(EnhancedListing.httpsUrl(p.booking_url), 'Book online');
  add(S.callbacksOpen === true, 'Ask them to call you');
  add(p.phone, 'Call ' + EnhancedListing.phone(p.phone));
  add(p.address_line, 'Directions');
  return out;
}
function yourBadges(p) {
  var out = [trustBadge('claimed', 'verified', true)];
  if (p.accepting_new_patients === true) out.push(h('span', { class: 'badge good' }, 'Accepting new patients'));
  if (p.accepting_new_patients === false) out.push(h('span', { class: 'badge unknown' }, 'Not taking new patients'));
  if (p.telehealth === true) out.push(h('span', { class: 'badge tele' }, 'Telehealth'));
  return out;
}
function enhancedPreviewCard(p, ins, locs) {
  var a = p.address_line, at = EnhancedListing.hoursAt(Object.assign({}, p, { locations: locs || [] }), a, p.zip);
  return h('article', { class: 'res enhanced' }, h('div', { class: 'res-main' }, EnhancedListing.cardParts(h, {
    top: h('div', { class: 'res-top' }, h('h3', {}, listingName(p)), h('span', { class: 'dist' }, '1.2 mi')),
    type: p.taxonomy_desc, address: [titleCase(a || ''), titleCase(p.city || '')].filter(Boolean).join(', '),
    bio: p.bio, badges: yourBadges(p), payers: ins, hours: at.hours,
    actions: enhancedActs(p).concat(inert('act', 'Details')) })));
}
function previewPage(p, enhanced, ins, locs) {
  var body, own = Object.assign({}, p, { locations: locs || [] });
  if (enhanced) {
    var at = EnhancedListing.hoursAt(own, p.address_line, p.zip);
    body = EnhancedListing.detailParts(h, { bio: p.bio, badges: yourBadges(p), hours: at.hours, hoursNote: at.note, payers: ins,
      locations: (locs || []).length ? locs : [p],
      locActions: function (l) { return [l.phone ? inert(null, 'Call ' + EnhancedListing.phone(l.phone)) : null, inert(null, 'Directions')].filter(Boolean); },
      actions: enhancedActs(p) });
  } else {
    var ask = S.callbacksOpen === true, row = function (k, v) { return v ? [h('dt', {}, k), h('dd', {}, v)] : null; };
    body = [h('div', { class: 'badges', style: 'margin-top:0' }, yourBadges(p)),
      h('div', { class: 'actions' }, ask ? inert('act primary', 'Ask them to call you') : null,
        p.phone ? inert(ask ? 'act' : 'act primary', ask ? 'Call' : 'Call ' + EnhancedListing.phone(p.phone)) : null, p.address_line ? inert('act', 'Directions') : null),
      p.bio ? h('p', { class: 'muted small' }, p.bio) : null,
      h('dl', { class: 'kv' }, row('Specialty', p.taxonomy_desc), row('Address', EnhancedListing.addressOf(p)), row('Phone', p.phone && EnhancedListing.phone(p.phone)), row('Accepts', ins.join(', ')))];
  }
  return h('div', { class: 'pv-page' }, h('div', { class: 'pv-name' }, listingName(p)), body);
}
VIEWS.preview = function () {
  // S.editing is My listing's choice; the same listing is previewed here.
  var added = S.editing, p = added || S.profile || {}, ins = added ? (added.insurance || []) : (S.insurance || []);
  if (S.demo) p = Object.assign({}, p, { address_line: p.address_line || demoLocations()[0].address_line });   // a demo ZIP has no street of its own
  var status = h('div', { class: 'banner pv-status', role: 'status' }, 'Checking what patients see now…');
  var cols = h('div'), todo = h('div', { class: 'card' });
  function side(title, node) { return h('div', { class: 'pv-side' }, h('h3', {}, title), node); }
  function paint() {
    var locs = added ? null : S.demo ? demoLocations() : (S.locations || []);
    var list = EnhancedListing.checklist(p, ins, locs), left = list.filter(function (i) { return !i[1]; });
    clear(cols);
    cols.appendChild(h('div', { class: 'card pv' }, h('div', { class: 'card-h' }, h('h2', {}, 'In search results')),
      h('div', { class: 'pv-cols' }, side('Standard', previewCard(p, ins)), side('Enhanced', enhancedPreviewCard(p, ins, locs)))));
    cols.appendChild(h('div', { class: 'card pv' }, h('div', { class: 'card-h' }, h('h2', {}, 'When a patient opens your listing')),
      h('div', { class: 'pv-cols' }, side('Standard', previewPage(p, false, ins, locs)), side('Enhanced', previewPage(p, true, ins, locs)))));
    clear(todo);
    todo.appendChild(h('div', { class: 'card-h' }, h('h2', {}, left.length ? 'Still missing (' + left.length + ')' : 'Nothing is missing')));
    todo.appendChild(left.length ? h('ul', { class: 'checklist' }, left.map(function (i) {
      return h('li', {}, h('span', { class: 'tick', 'aria-hidden': 'true' }), h('div', {}, h('b', {}, i[0]), h('div', { class: 'muted small' }, i[2])), h('a', { class: 'fix', href: i[3], 'aria-label': 'Add: ' + i[0] }, 'Add'));
    })) : h('p', { class: 'pad muted' }, 'Every detail an enhanced listing can show is filled in.'));
  }
  loadEnhanced(p.npi).then(function (on) {
    var live = !p.review_status || p.review_status === 'clear';
    clear(status);
    status.className = 'banner pv-status' + (on ? ' on' : '');
    (on ? [h('b', {}, 'Your listing is enhanced. '), 'Patients see the enhanced version now.']
      : on === null ? [h('b', {}, 'Could not check which version patients see. '), 'Reload to try again.']
      : [h('b', {}, 'This is a preview. '), S.demo ? 'The practice and its details are invented.' : live ? 'Patients see your standard listing.' : 'Patients see your standard listing once its review clears.'])
      .forEach(function (n) { status.appendChild(n instanceof Node ? n : document.createTextNode(n)); });
  });
  if (!added && !S.demo && !S.locations) loadLocations().then(paint);
  paint();
  return h('section', { class: 'view' },
    pageHead('Listing preview', 'Your own details in both versions. An enhanced listing shows more. It never changes where you appear in search.'),
    status, todo, cols);
};

/* ======================================================================== */
/*  MY NPIS (2026-10-25, provider-npis)                                     */
/* ======================================================================== */
// One account, many NPIs: a practice's other offices, a chain's stores, the
// clinicians in a group. Each added NPI is checked against the registry and
// goes live at once when the registry's name is this account's; otherwise it
// waits for a short review. Each keeps its own listing, edited in My listing.
VIEWS.npis = function () {
  var p = S.profile || {};
  var list = h('div', { class: 'npi-list' });
  var msg = h('p', { class: 'muted small npi-msg', 'aria-live': 'polite' });
  var fNpi = h('input', { inputmode: 'numeric', maxlength: '10', placeholder: '10-digit NPI', 'aria-label': 'NPI to add' });
  var addBtn = h('button', { class: 'btn primary', type: 'button' }, 'Add NPI');
  addBtn.onclick = function () {
    var v = fNpi.value.replace(/\D/g, '');
    if (!/^\d{10}$/.test(v)) { toast('An NPI is 10 digits.', true); return; }
    addBtn.disabled = true; msg.textContent = 'Checking the NPI registry…';
    api('/provider-npis', { method: 'POST', body: { npi: v } }).then(function (d) {
      fNpi.value = ''; msg.textContent = d.message || 'Added.';
      return loadNpis();
    }).then(function () { addBtn.disabled = false; paint(); })
      .catch(function (e) { addBtn.disabled = false; msg.textContent = ''; toast(e.message, true); });
  };
  var STATUS = { live: ['Live', 'ok'], review: ['Under review', 'warn'], blocked: ['Not approved', 'bad'] };
  function row(n, own) {
    var st = own ? ['This account', 'ok'] : (STATUS[n.status] || [n.status, 'warn']);
    return h('div', { class: 'card npi-row' },
      h('div', { class: 'npi-main' },
        h('div', {}, h('b', {}, listingName(n)), h('span', { class: 'chip ' + st[1] }, st[0])),
        h('div', { class: 'muted small' }, (n.npi ? 'NPI ' + n.npi : 'No NPI on file') + (n.taxonomy_desc ? ' · ' + n.taxonomy_desc : '') +
          ([n.address_line, n.city, n.state].filter(Boolean).length ? ' · ' + [titleCase(n.address_line || ''), titleCase(n.city || ''), n.state].filter(Boolean).join(', ') : '')),
        n.name_change && n.name_change.status === 'pending' ? h('div', { class: 'small nw-line' }, 'Waiting for review: new name ' + n.name_change.name) : null,
        !own && n.status === 'review' && n.review_reason ? h('div', { class: 'muted small' }, 'Why: ' + n.review_reason) : null),
      h('div', { class: 'npi-acts' },
        h('button', { class: 'btn sm', type: 'button', onclick: function () { S.editing = own ? null : n; location.hash = '#/listing'; render(); } }, 'Edit listing'),
        own ? null : holdBtn('btn sm danger', 'Hold to remove',
          'Removes NPI ' + n.npi + ' from this account. Its listing details are deleted; it stays in the public registry.',
          function () {
            return api('/provider-npis?id=' + encodeURIComponent(n.id), { method: 'DELETE' })
              .then(function () { if (S.editing && S.editing.id === n.id) S.editing = null; return loadNpis(); })
              .then(paint).catch(function (e) { toast(e.message, true); });
          })));
  }
  // Every listing at a glance (UX plan 1.6): status, how complete, the three
  // search filters, and the last accuracy check (own NPI only: the check
  // reads the account's own listing).
  var table = h('div', { class: 'card flush' });
  function paintTable() {
    clear(table);
    var own = { npi: p.npi, org_name: p.org_name, first_name: p.first_name, last_name: p.last_name, status: p.review_status === 'pending' ? 'review' : p.review_status === 'blocked' ? 'blocked' : 'live' };
    var all = [[own, strength(), keyFields(), true]].concat((S.npis || []).map(function (n) {
      return [n, listingStrength(n, n.insurance || [], null), keyFields(n, n.insurance || []), false];
    }));
    var STATUS_W = { live: 'Live', review: 'Under review', blocked: 'Not approved' };
    table.appendChild(h('div', { class: 'card-h pad' }, h('h2', {}, 'All listings (' + all.length + ')')));
    table.appendChild(h('div', { class: 'fp-wrap', tabindex: '0', role: 'region', 'aria-label': 'Your listings table' }, h('table', { class: 'fp-table npi-table' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Listing'), h('th', {}, 'Status'), h('th', {}, 'Complete'), h('th', {}, 'Search filters'), h('th', {}, 'Last check'))),
      h('tbody', {}, all.map(function (a) {
        var n = a[0], k = a[2].filter(function (x) { return x[1]; }).length;
        return h('tr', {},
          h('td', {}, h('b', {}, listingName(n)), h('div', { class: 'muted small' }, n.npi ? 'NPI ' + n.npi : 'No NPI on file')),
          h('td', {}, STATUS_W[n.status] || String(n.status || '')),
          h('td', { class: 'n' }, a[1].pct + '%'),
          h('td', { class: 'n', title: a[2].filter(function (x) { return !x[1]; }).map(function (x) { return 'Not set: ' + x[0]; }).join('; ') || 'All set' }, k + ' of 3'),
          h('td', {}, a[3] ? (checkedOn() || 'Not run') : h('span', { class: 'muted small' }, 'Own NPI only')));
      })))));
  }
  function paint() {
    paintTable();
    clear(list);
    list.appendChild(row({ npi: p.npi, org_name: p.org_name, first_name: p.first_name, last_name: p.last_name, taxonomy_desc: p.taxonomy_desc,
      address_line: p.address_line, city: p.city, state: p.state, name_change: p.name_change }, true));
    (S.npis || []).forEach(function (n) { list.appendChild(row(n, false)); });
  }
  paint();
  return h('section', { class: 'view' },
    pageHead('My NPIs', 'Add the NPIs of your other offices or clinicians, so they show as your practice in patient search. Each has its own listing.'),
    S.npisEnabled ? h('div', { class: 'card sec stack' },
      h('div', { class: 'card-h' }, h('div', {}, h('h2', {}, 'Add an NPI'),
        h('p', { class: 'muted small' }, 'We check it against the federal registry. If the registry names you' +
          ([p.first_name, p.last_name].filter(Boolean).length ? ' (' + titleCase([p.first_name, p.last_name].filter(Boolean).join(' ')) + ')' : '') +
          ' as its clinician or the organization\'s authorized official, it goes live at once. Otherwise it waits for a short review.'))),
      h('div', { class: 'npi-add' }, fNpi, addBtn), msg)
      : h('div', { class: 'banner warn' }, 'Adding NPIs is not switched on yet.'),
    table, list);
};

/* ======================================================================== */
/*  LOCATIONS                                                               */
/* ======================================================================== */
VIEWS.locations = function () {
  var list = h('div', { class: 'locs' });
  var mapEl = h('div', { class: 'minimap tall' });
  function paint() {
    clear(list);
    var L0 = S.locations || [];
    if (!L0.length) list.appendChild(h('div', { class: 'card' }, h('p', { class: 'muted pad' }, 'No locations yet. Add the address patients should visit so you can appear in distance search.')));
    L0.forEach(function (l) { list.appendChild(locCard(l)); });
    drawLocMap(mapEl, L0);
  }
  function locCard(l) {
    var f = {
      label: h('input', { value: l.label || '', placeholder: 'Label, e.g. Main office', 'aria-label': 'Location label' }),
      address_line: h('input', { value: l.address_line || '', placeholder: 'Street address', 'aria-label': 'Street address', autocomplete: 'address-line1' }),
      city: h('input', { value: l.city || '', placeholder: 'City', 'aria-label': 'City', autocomplete: 'address-level2' }),
      state: h('input', { value: l.state || '', maxlength: '2', placeholder: 'ST', 'aria-label': 'State (two letters)', autocomplete: 'address-level1' }),
      zip: h('input', { value: l.zip || '', maxlength: '5', placeholder: 'ZIP', inputmode: 'numeric', 'aria-label': 'ZIP code', autocomplete: 'postal-code' })
    };
    var primary = h('input', { type: 'checkbox', checked: !!l.is_primary });
    var saveBtn = h('button', { class: 'btn primary sm', type: 'button' }, l.id ? 'Save' : 'Add location');
    saveBtn.onclick = function () {
      var body = { label: f.label.value.trim(), address_line: f.address_line.value.trim(), city: f.city.value.trim(),
                   state: f.state.value.trim().toUpperCase(), zip: f.zip.value.trim(), is_primary: primary.checked };
      if (!body.address_line) { toast('A street address is required.', true); return; }
      saveBtn.disabled = true;
      var req = l.id ? api('/provider-locations', { method: 'PUT', body: Object.assign({ id: l.id }, body) })
                     : api('/provider-locations', { method: 'POST', body: body });
      req.then(function (d) {
        var loc = d.location || {};
        toast(loc.geocoded === false ? 'Saved, but we could not place that address on the map. Check the street and ZIP.' : 'Location saved.');
        return loadLocations();
      }).then(render).catch(function (e) { saveBtn.disabled = false; toast(e.message, true); });
    };
    var del = l.id ? holdBtn('btn sm danger', 'Hold to remove', 'Removes this location from your listing.', function () {
      return api('/provider-locations?id=' + encodeURIComponent(l.id), { method: 'DELETE' })
        .then(loadLocations).then(render).catch(function (e) { toast(e.message, true); });
    }) : null;
    var badge = !l.id ? null : l.verified ? h('span', { class: 'chip ok' }, '✓ NPPES verified')
      : h('span', { class: 'chip', title: TRUST.selfAddress.tip }, TRUST.selfAddress.label);
    var pin = !l.id ? null : (l.latitude && l.longitude) ? h('span', { class: 'chip ok' }, 'On the map')
      : h('span', { class: 'chip warn' }, 'Not on the map yet');
    return h('div', { class: 'card sec' },
      h('div', { class: 'card-h' }, h('div', { class: 'chips' }, badge, pin, l.is_primary ? h('span', { class: 'chip' }, 'Primary') : null)),
      h('div', { class: 'form' }, f.label, f.address_line, h('div', { class: 'row3' }, f.city, f.state, f.zip),
        h('label', { class: 'check' }, primary, ' Primary location')),
      h('div', { class: 'row-acts' }, saveBtn, del));
  }
  var addBtn = h('button', { class: 'btn', type: 'button', onclick: function () {
    list.appendChild(locCard({}));
    list.lastChild.scrollIntoView({ block: 'center', behavior: 'smooth' });
  } }, '+ Add a location');
  var view = h('section', { class: 'view' },
    pageHead('Locations', 'Each location gets its own pin in patient search. Only the address in the federal registry is marked verified.', addBtn),
    h('div', { class: 'split' }, h('div', {}, list), h('aside', { class: 'side' }, h('div', { class: 'sticky card' }, mapEl))));
  if (S.locations) paint(); else loadLocations().then(paint);
  return view;
};

/* ---------- maps ---------------------------------------------------------- */
function baseMap(el, opts) {
  var map = L.map(el, { zoomControl: opts.interactive !== false, attributionControl: true, preferCanvas: true,
    dragging: opts.interactive !== false, scrollWheelZoom: false, doubleClickZoom: opts.interactive !== false });
  L.tileLayer('https://api.maptiler.com/maps/streets-v2-light/{z}/{x}/{y}@2x.png?key=' + MAPTILER_KEY, {
    tileSize: 512, zoomOffset: -1, maxZoom: 19, attribution: '&copy; MapTiler &copy; OpenStreetMap contributors'
  }).addTo(map);
  mapsToDrop.push(map);
  return map;
}
function youMarker(lat, lng) {
  return L.marker([lat, lng], { icon: L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [15, 15],
    html: '<div class="you-pin">✚</div>' }), zIndexOffset: 1000 });
}

function drawLocMap(el, locs) {
  loadLeaflet().then(function (ok) {
    if (!ok || !el.isConnected) return;
    var pts = locs.filter(function (l) { return l.latitude && l.longitude; });
    var map = baseMap(el, {});
    if (!pts.length) { map.setView([39.5, -98.35], 4); return; }
    var b = [];
    pts.forEach(function (l) {
      L.circleMarker([l.latitude, l.longitude], { radius: 9, color: '#fff', weight: 3, fillColor: l.verified ? '#2F4DEB' : '#0B0F28', fillOpacity: 1 })
        .bindTooltip((l.label || 'Location') + (l.verified ? ' · registered address' : ' · ' + TRUST.selfAddress.label.toLowerCase())).addTo(map);
      b.push([l.latitude, l.longitude]);
    });
    if (b.length === 1) map.setView(b[0], 14); else map.fitBounds(b, { padding: [30, 30], maxZoom: 14 });
  });
}

/* ======================================================================== */
/*  COMPETITION                                                             */
/* ======================================================================== */
// Same data path as the patient search (assets/directory.js): same-specialty
// listings within the radius, with claimed listings overlaid from
// providers-public. Your own NPI is left out.
var registered = null;
function loadRegistered() {
  if (registered) return Promise.resolve(registered);
  return api('/providers-public?all=1', { auth: false }).then(function (d) { registered = d.providers || {}; return registered; })
    .catch(function () { registered = {}; return registered; });
}

function myCenter() {
  var locs = S.locations || [];
  var prim = locs.filter(function (l) { return l.is_primary && l.latitude; })[0] || locs.filter(function (l) { return l.latitude; })[0];
  if (prim) return Promise.resolve({ lat: +prim.latitude, lng: +prim.longitude });
  var zip = (S.profile || {}).zip;
  return /^\d{5}$/.test(String(zip || '')) ? locateZip(String(zip)) : Promise.resolve(null);
}

function fmtNumber(v) {
  var d = String(v || '').replace(/\D/g, '');
  if (d.length === 11 && d[0] === '1') d = d.slice(1);
  return d.length === 10 ? '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6) : (v ? String(v) : '');
}
// orgFax / orgName: migration 048, the fax of the organization this clinician
// bills through in Medicare at the same address; only when there is no own fax.
function faxText(fax, orgFax, orgName) {
  if (fax) return fmtNumber(fax);
  if (orgFax) return fmtNumber(orgFax) + ' via ' + (orgName ? displayName(orgName) : 'their organization');
  return '';
}
function contactLine(phone, fax, orgFax, orgName) {
  var parts = [];
  if (phone) parts.push('Phone ' + fmtNumber(phone));
  var fx = faxText(fax, orgFax, orgName);
  if (fx) parts.push('Fax ' + fx);
  return parts.length ? h('div', { class: 'muted small' }, parts.join(' · ')) : null;
}

// The listing's own NPPES phone and fax, from whichever directory table holds the NPI.
var registryContactCache = {};
function loadRegistryContact(npi) {
  if (!/^\d{10}$/.test(String(npi || ''))) return Promise.resolve(null);
  if (registryContactCache[npi]) return Promise.resolve(registryContactCache[npi]);
  var f = 'npi=eq.' + npi;
  return Promise.all([tableQuery('clinics', 'phone,fax', f), tableQuery('provider_individuals', 'phone,fax,org_fax,org_fax_name', f)]).then(function (res) {
    var failed = res.some(function (r) { return r && r.failed; });
    var row = (res[0] || [])[0] || (res[1] || [])[0] || null;
    var out = { phone: row && row.phone, fax: row && row.fax, org_fax: row && row.org_fax, org_fax_name: row && row.org_fax_name, failed: failed && !row };
    if (!out.failed) registryContactCache[npi] = out;
    return out;
  });
}

var compCache = {};
function loadCompetition(miles, specOverride) {
  var spec = specOverride || mySpecialty();
  var key = miles + '|' + spec.label;
  if (compCache[key]) return Promise.resolve(compCache[key]);
  var locP = S.locations ? Promise.resolve() : loadLocations();
  return locP.then(myCenter).then(function (c) {
    if (!c) return null;
    var box = milesBox(c, miles);
    // Competitors are found by NUCC code, like the patient search; a
    // description that is not one of the specialties still matches by name.
    var codes = specialtyCodes(spec.label), codeSet = null;
    if (codes.length) { codeSet = {}; codes.forEach(function (x) { codeSet[x] = true; }); }
    return Promise.all([providerBoxQuery(box, codeSet ? codeFilter(codes) : taxonomyPrefilter(spec.terms), ',fax,org_fax,org_fax_name'), loadRegistered()]).then(function (res) {
      var mine = String((S.profile || {}).npi || '');
      var byNpi = {};
      res[0].forEach(function (r) {
        if (!r.npi || String(r.npi) === mine || !r.latitude) return;
        if (!(codeSet ? codeSet[r.taxonomy_code] : taxMatches(r.primary_taxonomy, spec.terms))) return;
        var d = milesBetween(c.lat, c.lng, +r.latitude, +r.longitude);
        if (d > miles) return;
        var cur = byNpi[r.npi];
        // Secondary sites carry no phone or fax, so a nearer one keeps the main row's.
        if (cur && cur.miles <= d) { if (!cur.phone) cur.phone = r.phone; if (!cur.fax) cur.fax = r.fax; if (!cur.org_fax) { cur.org_fax = r.org_fax; cur.org_fax_name = r.org_fax_name; } return; }
        var reg = r._src !== 'secondary' ? res[1][String(r.npi)] : null;
        byNpi[r.npi] = { npi: String(r.npi), name: displayName(reg && reg.name || r.name), specialty: r.primary_taxonomy,
          lat: +r.latitude, lng: +r.longitude, miles: d, hidden: !r.address, registered: !!reg,
          phone: r.phone || (cur && cur.phone), fax: r.fax || (cur && cur.fax),
          org_fax: r.org_fax || (cur && cur.org_fax), org_fax_name: r.org_fax ? r.org_fax_name : (cur && cur.org_fax_name),
          accepting: reg ? reg.accepting_new_patients : undefined, telehealth: reg ? reg.telehealth : undefined };
      });
      var list = Object.keys(byNpi).map(function (k) { return byNpi[k]; }).sort(function (a, b) { return a.miles + (a.hidden ? 2 : 0) - b.miles - (b.hidden ? 2 : 0); });   // hidden: at its ZIP's middle, as rankMiles in care-search.js
      var out = { center: c, miles: miles, spec: spec, list: list, truncated: !!res[0].truncated, failed: !!res[0].failed };
      if (!out.failed) compCache[key] = out;     // never cache a failed lookup
      return out;
    });
  });
}

// A street we do not show gives no distance either (docs/SECURITY.md).
function milesOf(x) { return x.hidden ? NO_STREET.toLowerCase() : x.miles.toFixed(1) + ' mi'; }

function drawCompMap(el, c, opts) {
  loadLeaflet().then(function (ok) {
    if (!ok || !el.isConnected) return;
    var map = baseMap(el, opts || {});
    L.circle([c.center.lat, c.center.lng], { radius: c.miles * 1609.34, color: '#2F4DEB', weight: 1.5, dashArray: '6 6', fillOpacity: 0.03, interactive: false }).addTo(map);
    c.list.forEach(function (x) {
      if (x.hidden) return;   // the middle of its ZIP, not its place
      L.circleMarker([x.lat, x.lng], { radius: x.registered ? 7 : 5, color: '#fff', weight: 2, fillColor: x.registered ? '#2F4DEB' : '#0B0F28', fillOpacity: 0.9 })
        .bindTooltip(x.name + ' · ' + x.miles.toFixed(1) + ' mi').addTo(map);
    });
    youMarker(c.center.lat, c.center.lng).bindTooltip('You').addTo(map);
    var dLat = c.miles / 69, dLng = c.miles / (69 * Math.cos(c.center.lat * Math.PI / 180));
    map.fitBounds([[c.center.lat - dLat, c.center.lng - dLng], [c.center.lat + dLat, c.center.lng + dLng]], { padding: [10, 10] });
  });
}

// "You vs them" (UX plan 1.9): same-specialty counts at 5, 10 and 25 miles,
// the nearest, and your share of Medicare services for your own top codes.
// A failed or capped count is a floor ("at least"), never a total.
function vsCard(c) {
  var line = h('p', { class: 'pad', style: 'margin:0' }, 'Counting at 5, 10 and 25 miles…');
  var share = h('p', { class: 'pad', style: 'margin:0;padding-top:0' }, '');
  var card = h('div', { class: 'card stack' }, h('div', { class: 'card-h' }, h('h2', {}, 'You vs them')), line, share,
    h('p', { class: 'muted small pad', style: 'padding-top:0' }, 'Same-specialty listings by straight-line distance from your practice. Medicare share is traditional Medicare, CMS\'s 2024 file, for your own top codes against every clinician billing them in ZIPs within 10 miles.'));
  var big = c.miles >= 25 ? Promise.resolve(c) : loadCompetition(25, c.spec);
  big.then(function (b) {
    if (!b) { line.textContent = 'Add a practice location to compare.'; return; }
    var floor = b.failed || b.truncated;
    var n = function (m) { return b.list.filter(function (x) { return x.miles <= m; }).length; };
    var w = function (k) { return (floor ? 'at least ' : '') + k.toLocaleString(); };
    var near = b.list[0];
    line.textContent = 'Other ' + c.spec.label.toLowerCase() + ' listings: ' + w(n(5)) + ' within 5 mi, ' + w(n(10)) + ' within 10, ' + w(n(25)) + ' within 25. ' +
      (near ? 'Nearest: ' + near.name + ', ' + milesOf(near) + '.' : 'None within 25 mi.') +
      (floor ? ' Part of the directory did not load, so these are floors.' : '');
  }, function () { line.textContent = 'The 25-mile count did not load. Reload to try again.'; });
  loadFootprint().then(function (d) {
    if (d.noNpi) { share.textContent = 'Medicare share: your NPI is not on this listing yet.'; return; }
    var s = footprintShare(d);
    if (d.failed || d.areaFailed) share.textContent = 'Medicare share did not load just now.';
    else if (!s) share.textContent = 'Medicare share: no 2024 Medicare claims under your NPI.';
    else share.textContent = 'Your share of Medicare services nearby for your top ' + s.codes + ' code' + (s.codes === 1 ? '' : 's') + ': ' + Math.round(s.share * 100) + '%.';
  }, function () { share.textContent = 'Medicare share did not load just now.'; });
  return card;
}
// Competitors as CSV: public NPPES fields only. Cells that a spreadsheet would
// read as a formula get a leading quote.
function csvCell(v) {
  var s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function competitionCsv(c) {
  var rows = [['name', 'npi', 'specialty', 'miles', 'phone', 'fax', 'verified_on_providerpulse', 'accepting_new_patients']];
  c.list.forEach(function (x) {
    rows.push([x.name, x.npi, x.specialty, x.hidden ? NO_STREET : x.miles.toFixed(1), x.phone || '', x.fax || (x.org_fax ? x.org_fax + ' (via ' + (x.org_fax_name || 'organization') + ')' : ''),
      x.registered ? 'yes' : 'no', x.accepting === true ? 'yes' : x.accepting === false ? 'no' : '']);
  });
  return rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n';
}
function downloadCompetition(c) {
  downloadCsv(competitionCsv(c), 'competition-' + c.spec.label.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + c.miles + 'mi.csv');
}
function downloadCsv(text, name) {
  var blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  var a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
}

VIEWS.competition = function () {
  var miles = S.compMiles || 10;
  var spec = S.compSpec || mySpecialty();
  var body = h('div', {}, h('div', { class: 'card' }, h('p', { class: 'muted pad' }, 'Loading your competition…')));
  var fMiles = h('select', { 'aria-label': 'Distance', onchange: function () { S.compMiles = +this.value; render(); } },
    [5, 10, 25].map(function (m) { return h('option', { value: String(m), selected: m === miles }, 'Within ' + m + ' mi'); }));
  var specOpts = SPECIALTIES.map(function (s) { return h('option', { value: s[0], selected: s[0] === spec.label }, s[0]); });
  if (!SPECIALTIES.some(function (s) { return s[0] === spec.label; })) specOpts.unshift(h('option', { value: spec.label, selected: true }, spec.label));
  var fSpec = h('select', { 'aria-label': 'Specialty', onchange: function () {
    var s = null;
    for (var i = 0; i < SPECIALTIES.length; i++) if (SPECIALTIES[i][0] === this.value) s = SPECIALTIES[i];
    S.compSpec = s ? { label: s[0], terms: s[1].split(',') } : mySpecialty();
    render();
  } }, specOpts);

  // Any doctor or clinic by name or NPI (2026-11-19), with phone and fax.
  var lookup = h('div', { class: 'card pad nl-card' }, h('h2', {}, 'Look up a doctor or clinic'),
    h('p', { class: 'muted' }, 'Search the whole directory by name or NPI. Phone and fax come from NPPES, the national provider registry.'));
  if (window.NameLookup) NameLookup.mount(lookup, { url: SB_URL, key: SB_KEY, state: String((S.profile || {}).state || '').toUpperCase() });
  var view = h('section', { class: 'view' },
    pageHead('Competition', 'Same-specialty providers near you, as patients see them in search.', h('div', { class: 'inline' }, fSpec, fMiles)),
    lookup, body);

  Promise.all([loadCompetition(miles, spec), S.demand ? null : loadDemand()]).then(function (res) {
    var c = res[0];
    clear(body);
    if (!c) { body.appendChild(h('div', { class: 'card' }, h('p', { class: 'muted pad' }, 'Add a location or a practice ZIP in My listing to see your competition.'))); return; }
    var ver = c.list.filter(function (x) { return x.registered; });
    var acc = ver.filter(function (x) { return x.accepting === true; });
    var near = c.list[0];
    // Demand for THIS specialty in your ZIP, when counts are shown at all and it
    // clears the privacy threshold.
    var sd = S.demand && S.demand.available ? specDemand(c.spec) : null;
    body.appendChild(h('div', { class: 'stats' + (sd ? '' : ' three') },
      stat(String(c.list.length), 'Same-specialty providers', 'Within ' + c.miles + ' mi', '#/competition'),
      stat(String(ver.length), TRUST.claimed.label, ver.length ? acc.length + ' accepting new patients' : 'You can stand out', '#/competition', ver.length ? '' : 'hot'),
      stat(near ? (near.hidden ? 'Nearby' : milesOf(near)) : '—', 'Nearest competitor', near ? near.name : 'None in range', '#/competition'),
      !sd ? null : stat(sd.state === 'count' ? sd.count.toLocaleString() : sd.state === 'hidden' ? 'Under ' + sd.min : 'None', 'Patient searches',
        S.demand.admin_only ? 'Admin only. In ' + sd.zip : sd.state === 'count' ? 'For this specialty in ' + sd.zip : sd.state === 'hidden' ? 'Hidden to protect privacy' : 'None recorded yet', '#/market')));
    body.appendChild(vsCard(c));
    if (c.failed) body.appendChild(h('div', { class: 'banner warn' }, 'Part of the directory did not answer in time, so these counts are incomplete. Reload to try again, or try a shorter distance.'));
    else if (c.truncated) body.appendChild(h('div', { class: 'banner warn' }, 'This area has more listings than we can load at once, so counts are a floor. Try a shorter distance.'));
    var mapEl = h('div', { class: 'minimap tall' });
    var rows = h('div', { class: 'comp-list' });
    c.list.slice(0, 60).forEach(function (x) {
      rows.appendChild(h('div', { class: 'crow' },
        h('div', { class: 'av sm', style: '--h:' + hueFor(x.npi) }, initials(x.name)),
        h('div', { class: 'cmain' }, h('b', {}, x.name), h('div', { class: 'muted small' }, x.specialty),
          contactLine(x.phone, x.fax, x.org_fax, x.org_fax_name)),
        h('div', { class: 'cbadges' },
          x.registered ? h('span', { class: 'chip ok', title: TRUST.claimed.tip }, TRUST.claimed.short) : null,
          x.accepting === true ? h('span', { class: 'chip' }, 'Accepting') : null),
        h('span', { class: 'cdist' }, milesOf(x))));
    });
    if (c.list.length > 60) rows.appendChild(h('p', { class: 'muted small pad' }, '+ ' + (c.list.length - 60) + ' more farther out'));
    if (!c.list.length) rows.appendChild(h('p', { class: 'muted pad' }, c.failed
      ? 'We could not load providers for this area just now. Reload to try again.'
      : 'No other ' + c.spec.label.toLowerCase() + ' providers within ' + c.miles + ' miles.'));
    body.appendChild(h('div', { class: 'split even' },
      h('div', { class: 'card flush' }, h('div', { class: 'card-h pad' }, h('h2', {}, 'Nearest first'),
        c.list.length ? h('button', { class: 'btn sm', type: 'button', onclick: function () { downloadCompetition(c); } }, 'Download CSV') : null), rows),
      h('div', { class: 'card flush' }, mapEl,
        h('div', { class: 'legend' }, h('span', {}, h('i', { class: 'lg you' }), 'You'), h('span', {}, h('i', { class: 'lg ver' }), 'Verified'), h('span', {}, h('i', { class: 'lg oth' }), 'Other listings')))));
    drawCompMap(mapEl, c, {});
  });
  return view;
};

/* ======================================================================== */
/*  FIND A REFERRAL (2026-12-23): assets/referral-finder.js                  */
/* ======================================================================== */
VIEWS.referrals = function () {
  return ReferralFinder.view({ h: h, clear: clear, api: api, toast: toast, head: pageHead, profile: S.profile, demo: S.demo });
};

/* ---------- boot ---------------------------------------------------------- */
$('signOut').addEventListener('click', function () {
  var t = session && session.access_token;
  (t ? fetch(FN + '/auth-logout', { method: 'POST', headers: { Authorization: 'Bearer ' + t } }).catch(function () {}) : Promise.resolve())
    .then(function () {
      try { sessionStorage.removeItem(SESSION_KEY); localStorage.removeItem(SESSION_KEY); } catch (e) {}
      location.replace('/signin');
    });
});
window.addEventListener('hashchange', render);

if (!session || !session.access_token) { toSignIn(); return; }
$('pmain').appendChild(h('div', { class: 'view' }, h('p', { class: 'muted' }, 'Loading your portal…')));
if (window.Track) window.Track.view('portal');
loadProfile().then(function () {
  if (S.noListing) return render();
  return Promise.all([loadAppointments(), loadCallbacks(), loadLocations(), loadDemand(), loadNpis(), loadConfirm(), loadAddressStates()]).then(render);
}).catch(function (e) {
  track('error', 'load_failed');
  clear($('pmain'));
  $('pmain').appendChild(h('div', { class: 'view' }, h('div', { class: 'card' }, h('p', { class: 'pad' }, 'Could not load your portal: ' + e.message))));
});
// New requests arrive while the portal is open: refresh the count every 2 min.
setInterval(function () {
  if (document.hidden || S.noListing) return;
  var before = newRequests().length;
  loadAppointments().then(function () {
    if (newRequests().length === before) return;
    // Never rebuild a page with a form on it: that would drop unsaved edits.
    var r = route();
    if (r === 'overview' || r === 'appointments') render(); else paintNav(r);
  });
}, 120000);

})();
