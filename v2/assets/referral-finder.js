/* ============================================================================
   referral-finder.js: "Find a referral" in the provider portal (2026-12-23).

   A practice picks a specialty, a ZIP, a distance and, if wanted, a plan. The
   search and the order are the patient search's own (care-search.js); the only
   difference is planFirst, which puts listings that say they take the chosen plan
   ahead of the rest. Being saved, claimed or confirmed never moves a listing, and
   there is no paid placement, referral tracking or fee.

   Nothing about a patient is asked for, and a search is not stored or counted
   anywhere: the form lives in this page's memory only. "My specialists" keeps an
   account and an NPI (my-specialists.js) and is hidden until migration 069.

   ReferralFinder.view({h, clear, api, toast, profile, demo, viewer, head}) -> element
   ============================================================================ */
(function (root) {
  'use strict';
  var PAGE = 25, MILES = [5, 10, 25, 50];
  var form = null;      // the last search, while this page is open
  var plans = {};       // zip -> [{name}]
  var claimed = null;   // the one read of claimed listings

  function loadClaimed(api) {
    if (!claimed) claimed = api('/providers-public?all=1', { auth: false }).then(function (d) {
      if (!d || !d.providers || d.degraded) throw new Error('not loaded');
      registeredNpis = d.providers;
    }).catch(function (e) { claimed = null; throw e; });
    return claimed;
  }
  function search(f, center) {
    var spec = SPECIALTIES.filter(function (x) { return x[0] === f.label; })[0];
    return { center: center, miles: f.miles, label: f.label, terms: spec ? spec[1].split(',') : [], door: null, first: '', payer: f.payer, planFirst: true, sort: 'best', procedure: null, suggested: {} };
  }
  // {npi: 'Y' or 'M'}; `failed` when it could not be read, never "unknown" passed off as an answer.
  function loadRates(npis) {
    npis = npis.filter(function (n) { return /^\d{10}$/.test(n); });
    if (!npis.length) return Promise.resolve({ by: {} });
    return inBatches(npis, 80, 2, function (g) { return tableQuery('clinician_status', 'npi,medicare_assignment', 'npi=in.(' + g.join(',') + ')'); })
      .then(function (rows) { var by = {}; rows.forEach(function (r) { by[r.npi] = r.medicare_assignment; }); return { by: by, failed: !!rows.failed }; })
      .catch(function () { return { by: {}, failed: true }; });
  }
  // The saved listings as results, each at its site nearest `center`: the same
  // rows and claimed details as a search, whatever the specialty or distance.
  function savedResults(npis, center) {
    if (!npis.length) return Promise.resolve([]);
    var cols = PROVIDER_ROW_SELECT + ',phone', list = function (g) { return 'in.(' + g.join(',') + ')'; };
    return Promise.all([
      inBatches(npis, 80, 2, function (g) { return tableQuery('clinics', cols, 'npi=' + list(g)); }),
      inBatches(npis, 80, 2, function (g) { return tableQuery('provider_individuals', cols, 'npi=' + list(g)); }),
      inBatches(npis, 80, 2, function (g) { return tableQuery('clinic_secondary_locations', 'npi:parent_npi,name,address,city,state,zip,primary_taxonomy,taxonomy_code,latitude,longitude', 'parent_npi=' + list(g)); })
    ]).then(function (got) {
      var failed = got.some(function (r) { return r.failed; }), rows = tagSrc(got[0], 'clinic').concat(tagSrc(got[1], 'individual'), tagSrc(got[2], 'secondary'));
      var s = { center: center, miles: Infinity, codeSet: {}, payer: '' }, mine = {};
      npis.forEach(function (n) { mine[n] = true; if (registeredNpis[n]) s.codeSet[registeredNpis[n].taxonomy_code || ''] = true; });
      rows.forEach(function (r) { s.codeSet[r.taxonomy_code] = true; });
      var by = {};
      buildResults(rows, s).forEach(function (p) { if (mine[p.npi]) by[p.npi] = p; });
      var out = npis.map(function (n) {
        if (by[n]) return by[n];
        var r = rows.filter(function (x) { return String(x.npi) === n; })[0];
        return r ? { npi: n, name: displayName(r.name), specialty: r.primary_taxonomy || '', phone: fmtPhone(r.phone), address: titleCase(r.address), city: cityName(r.city), state: r.state, zip: r.zip } : { npi: n, missing: true };
      }).sort(function (a, b) { return String(a.name || '~').localeCompare(String(b.name || '~')); });
      out.failed = failed;
      return out;
    });
  }

  function view(o) {
    var h = o.h, clear = o.clear, own = o.profile || {};
    var f = form || (form = { label: '', zip: /^\d{5}$/.test(String(own.zip || '')) ? String(own.zip) : '', miles: 10, payer: '' });
    var saved = { ready: false, npis: [] }, seq = 0;

    var fSpec = h('select', { id: 'rf-spec' }, h('option', { value: '' }, 'Choose a specialty'), SPECIALTIES.map(function (x) { return h('option', { value: x[0], selected: x[0] === f.label }, x[0]); }));
    var fZip = h('input', { id: 'rf-zip', inputmode: 'numeric', maxlength: '5', autocomplete: 'off', value: f.zip });
    var fMiles = h('select', { id: 'rf-miles' }, MILES.map(function (m) { return h('option', { value: String(m), selected: m === f.miles }, 'Within ' + m + ' miles'); }));
    var fPlan = h('select', { id: 'rf-plan' }, h('option', { value: '' }, 'Any plan'));
    var go = h('button', { class: 'btn primary', type: 'submit' }, 'Search');
    var say = h('p', { class: 'rf-say', role: 'status', 'aria-live': 'polite' });
    var results = h('div', { class: 'rf-results' }), mineEl = h('div', {}), planNote = h('span', { class: 'muted small' });
    function field(label, el, more) { return h('div', { class: 'rf-f' }, h('label', { 'for': el.id }, label), el, more || null); }

    function paintPlans(zip) {
      var put = function (list) {
        clear(fPlan); fPlan.appendChild(h('option', { value: '' }, 'Any plan'));
        var names = list.map(function (x) { return x.name; });
        if (f.payer && names.indexOf(f.payer) < 0) names.unshift(f.payer);
        names.forEach(function (n) { fPlan.appendChild(h('option', { value: n, selected: n === f.payer }, n)); });
      };
      planNote.textContent = '';
      if (plans[zip]) return put(plans[zip]);
      put([]);
      o.api('/payers' + (/^\d{5}$/.test(zip) ? '?zip=' + zip : ''), { auth: false }).then(function (d) { if (!d.degraded) plans[zip] = d.payers || []; if (fZip.value.trim() === zip) put(d.payers || []); })
        .catch(function () { planNote.textContent = 'Plans did not load.'; });
    }
    fPlan.addEventListener('change', function () { f.payer = fPlan.value; });
    fZip.addEventListener('change', function () { paintPlans(fZip.value.trim()); });

    /* saving */
    function isSaved(npi) { return saved.npis.indexOf(npi) >= 0; }
    function saveBtn(p) {
      if (!saved.ready || !saved.can_save || o.demo || !/^\d{10}$/.test(p.npi) || p.missing && !isSaved(p.npi)) return null;
      var on = isSaved(p.npi);
      var b = h('button', { class: 'btn sm', type: 'button', 'data-save': p.npi, 'aria-label': (on ? 'Remove ' : 'Save ') + (p.name || 'NPI ' + p.npi) + (on ? ' from' : ' to') + ' My specialists' }, on ? 'Remove from my list' : 'Save');
      b.addEventListener('click', function () {
        b.disabled = true;
        o.api('/my-specialists', { method: on ? 'DELETE' : 'POST', body: { npi: p.npi } }).then(function () {
          saved.npis = saved.npis.filter(function (n) { return n !== p.npi; }).concat(on ? [] : [p.npi]);
          o.toast(on ? 'Removed from My specialists.' : 'Saved to My specialists.');
          root.document.querySelectorAll('[data-save="' + p.npi + '"]').forEach(function (x) { var n = saveBtn(p); if (n) x.parentNode.replaceChild(n, x); });
          paintMine();
        }).catch(function (e) { b.disabled = false; o.toast(e.message, true); });
      });
      return b;
    }

    /* one listing */
    function card(p, rates, payer) {
      var reg = p.registered ? registeredNpis[p.npi] : null, day = reg && EnhancedListing.longDate(EnhancedListing.confirmedOn(reg, p.address, p.zip));
      var rate = medicareRates(rates.by[p.npi]), hid = noStreet(p) && !p.missing, where = [[p.address, p.city].filter(Boolean).join(', '), [p.state, p.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
      if (p.missing) return h('article', { class: 'res' }, h('div', { class: 'res-main' }, h('h3', {}, 'NPI ' + p.npi), h('div', { class: 'res-addr' }, p.failed ? 'This listing could not be loaded.' : 'No longer in the directory.'), h('div', { class: 'actions' }, saveBtn(p))));
      return h('article', { class: 'res', 'data-npi': p.npi }, h('div', { class: 'res-main' },
        h('div', { class: 'res-top' }, h('h3', {}, p.name), p.miles != null && !hid ? h('span', { class: 'dist' }, p.miles.toFixed(1) + ' mi') : null),
        h('div', { class: 'res-spec' }, p.specialty || 'Specialty not listed'),
        h('div', { class: 'res-addr' }, where || 'Address not listed', hid ? h('span', { class: 'muted' }, ' · ' + NO_STREET) : null),
        h('div', { class: 'badges' }, p.registered ? trustBadge('claimed', 'verified', true) : null,
          !payer ? null : takesPlan(p) ? h('span', { class: 'badge good' }, planWords(payer).takes) : h('span', { class: 'badge unknown' }, 'Insurance not confirmed, call to check')),
        rate ? h('div', { class: 'res-addr' }, 'Medicare\'s rates: ' + rate) : null,
        day ? h('div', { class: 'res-addr' }, 'Details confirmed by the practice on ' + day) : null,
        h('div', { class: 'actions' }, p.phone ? h('a', { class: 'act primary', href: 'tel:' + p.phone.replace(/[^\d+]/g, '') }, 'Call ' + p.phone) : h('span', { class: 'muted small' }, 'Phone not listed'), saveBtn(p)),
        p.here && p.here.length ? h('details', { class: 'rf-here' }, h('summary', {}, p.here.length + ' more at this address'), p.here.map(function (x) { return card(x, rates, payer); })) : null));
    }

    function paint(list, s, note) {
      var shown = PAGE;
      function draw() {
        var part = list.slice(0, shown), ids = [];
        part.forEach(function (p) { ids.push(p.npi); p.here.forEach(function (x) { ids.push(x.npi); }); });
        var mine = seq;
        return loadRates(ids).then(function (rates) {
          if (mine !== seq) return;
          clear(results);
          var yes = s.payer ? list.filter(takesPlan) : [], n = yes.reduce(function (a, p) { return a + 1 + p.here.length; }, 0);
          say.textContent = (note.part ? 'At least ' : '') + list.listings.toLocaleString() + ' listing' + (list.listings === 1 ? '' : 's') + ' for ' + s.label + ' within ' + s.miles + ' miles of ' + f.zip + '.' +
            (s.payer ? ' ' + (note.claimed ? 'Confirmed plans could not be loaded.' : n ? n + (n === 1 ? ' has' : ' have') + ' confirmed they ' + planWords(s.payer).may + '. Call the others to check.' : 'No practice here has confirmed this plan with us yet, so call to check.') : '');
          if (note.part) results.appendChild(h('div', { class: 'banner warn' }, 'Part of the directory did not load, so this list may be incomplete. Try again or choose a shorter distance.'));
          if (note.claimed) results.appendChild(h('div', { class: 'banner warn' }, 'Details from practices could not be loaded, so confirmed plans and dates are missing. Search again to retry.'));
          if (rates.failed) results.appendChild(h('p', { class: 'muted small' }, 'Medicare\'s rates could not be loaded just now.'));
          var grp = null;
          part.forEach(function (p) {
            var g = takesPlan(p);
            if (n && g !== grp) { grp = g; results.appendChild(h('h2', { class: 'rf-group' }, g ? 'Confirmed they ' + planWords(s.payer).may : 'Insurance not confirmed, call to check')); }
            results.appendChild(card(p, rates, s.payer));
          });
          if (list.length > shown) results.appendChild(h('button', { class: 'btn', type: 'button', onclick: function () { this.disabled = true; shown += PAGE; draw(); } }, 'Show more'));
        });
      }
      return draw();
    }

    function run() {
      var zip = fZip.value.trim(), mine = ++seq;
      f.label = fSpec.value; f.zip = zip; f.miles = +fMiles.value; f.payer = fPlan.value;
      clear(results);
      if (!f.label) { say.textContent = 'Choose a specialty.'; fSpec.focus(); return; }
      if (!/^\d{5}$/.test(zip)) { say.textContent = 'Enter a 5-digit ZIP.'; fZip.focus(); return; }
      say.textContent = 'Searching…'; go.disabled = true;
      var folded = mineEl.querySelector('details'); if (folded) folded.open = false;
      var lost = false;
      loadClaimed(o.api).catch(function () { lost = true; }).then(function () { return locateZip(zip); }).then(function (c) {
        if (mine !== seq) return;
        if (!c) { say.textContent = 'We could not place ZIP ' + zip + '. Check it, or try one nearby.'; return; }
        var s = search(f, c);
        return listingsNear(s).then(function (rows) {
          if (mine !== seq) return;
          var list = orderListings(buildResults(rows, s), s), part = !!(rows.failed || rows.truncated);
          if (!list.length) { say.textContent = part ? 'The directory did not load just now. Try again.' : 'No ' + f.label + ' listings within ' + f.miles + ' miles of ' + zip + '. Try a longer distance.'; return; }
          return paint(list, s, { part: part, claimed: lost });
        });
      }).catch(function () { if (mine === seq) say.textContent = 'The search did not load. Try again.'; }).then(function () { if (mine === seq) go.disabled = false; });
    }

    /* my list */
    function paintMine() {
      // Folded once there are results to read; as the person left it after that.
      var was = mineEl.querySelector('details'), open = was ? !!was.open : !f.label;
      clear(mineEl);
      if (saved.failed) { mineEl.appendChild(h('p', { class: 'muted small' }, 'Your saved specialists did not load. Reload to try again.')); return; }
      if (!saved.ready) return;
      if (!saved.can_save || o.demo) { mineEl.appendChild(h('p', { class: 'muted small' }, 'This account is read only: it can search, but not save specialists.')); return; }
      var body = h('div', { class: 'rf-mine' }, h('p', { class: 'muted' }, saved.npis.length ? 'Loading your list…' : 'No one saved yet. Search below and choose Save.'));
      mineEl.appendChild(h('details', { class: 'card rf-list', open: open }, h('summary', {}, 'My specialists (' + saved.npis.length + ')'), h('p', { class: 'muted small' }, 'Only this account can see this list. Saving does not change search order.'), body));
      if (!saved.npis.length) return;
      var ids = saved.npis.slice(), zip = /^\d{5}$/.test(String(own.zip || '')) ? own.zip : f.zip;
      Promise.all([zip ? locateZip(zip).catch(function () { return null; }) : null, loadClaimed(o.api).catch(function () {})]).then(function (got) {
        var c = got[0];
        return Promise.all([savedResults(ids, c || { lat: 0, lng: 0 }), loadRates(ids)]).then(function (x) {
          if (ids.join() !== saved.npis.join()) return;
          clear(body);
          if (x[0].failed) body.appendChild(h('p', { class: 'muted small' }, 'Some details could not be loaded just now. Your list is safe.'));
          x[0].forEach(function (p) { if (!c) p.miles = null; if (p.missing) p.failed = x[0].failed; body.appendChild(card(p, x[1], '')); });
          if (c) body.appendChild(h('p', { class: 'muted small' }, 'Distances are from ' + zip + '.'));
        });
      }).catch(function () { clear(body); body.appendChild(h('p', { class: 'muted small' }, 'The details could not be loaded just now. Your list is safe.')); });
    }

    paintPlans(f.zip);
    o.api('/my-specialists').then(function (d) { saved = d.ready ? d : { ready: false, npis: [] }; })
      .catch(function () { saved = { ready: false, failed: true, npis: [] }; })
      .then(function () { paintMine(); if (f.label) run(); });
    return h('section', { class: 'view rf' },
      o.head('Find a referral', 'From the same directory patients search. If you choose a plan, practices that confirmed it come first.'),
      h('p', { class: 'rf-privacy' }, 'Do not enter patient details here. Searches are not saved.'),
      h('form', { class: 'card rf-form', onsubmit: function (e) { e.preventDefault(); run(); } },
        field('Specialty', fSpec), field('Near ZIP', fZip), field('Distance', fMiles), field('Insurance plan (optional)', fPlan, planNote), go),
      mineEl, say, results);
  }
  root.ReferralFinder = { view: view, search: search };
})(window);
