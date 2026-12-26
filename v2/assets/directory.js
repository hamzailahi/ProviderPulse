/* ============================================================================
   directory.js — shared, dependency-free helpers for reading the public
   provider directory (clinics, provider_individuals, clinic_secondary_locations,
   cdc_places centroids) with the publishable key, plus the small formatting
   helpers both apps use. Loaded as a classic script before patient.js (app.html)
   and portal.js (portal.html); everything here is a global on purpose.
   ============================================================================ */
'use strict';

// Same publishable key already shipped in index.html. It is anon-level and
// read-only; RLS governs what it can see.
var SB_URL = 'https://khkmdultmrggpfvkbfzj.supabase.co';
var SB_KEY = 'sb_publishable_20jR_VjWJuUyj2_oiaHeZg_8VWHlJbQ';

var leafletLoading = null;
function loadLeaflet() {
  if (window.L) return Promise.resolve(true);
  if (leafletLoading) return leafletLoading;
  leafletLoading = new Promise(function (resolve) {
    var css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
    document.head.appendChild(css);
    var js = document.createElement('script');
    js.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    js.onload = function () { resolve(true); };
    js.onerror = function () { resolve(false); };   // fall back to a list
    document.head.appendChild(js);
  });
  return leafletLoading;
}

// Copied verbatim from index.html. Both halves are load-bearing: without the
// leading space "Urology Physician" matches "NeUROLOGY PHYSICIAN"; adding a
// trailing space stops "Dentist" matching "General Practice Dentistry".
function taxNorm(s) {
  return String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
}
function taxMatches(stored, terms) {
  var nt = ' ' + taxNorm(stored);
  for (var i = 0; i < terms.length; i++) if (nt.indexOf(' ' + taxNorm(terms[i])) !== -1) return true;
  return false;
}

// ZIPs are stored both zero-padded and not, so always ask for both forms.
function zipOr(zips) {
  var forms = {};
  zips.forEach(function (z) {
    forms['zip.eq.' + z] = true;
    forms['zip.eq.' + String(parseInt(z, 10))] = true;
  });
  return '(' + Object.keys(forms).join(',') + ')';
}

// PostgREST caps every response at 1000 rows no matter what `limit` says. A
// single dense ZIP can hold more than that (77036 has 1,626), and a truncated
// reply looks identical to a complete one — no error, just fewer pins, and the
// patient has no way to know a practice near them was silently dropped.
//
// Paged with offset, not a keyset cursor: the result set here is bounded by one
// ZIP or one ~24-mile box, so it is at most a few thousand rows, nowhere near
// the depth where OFFSET on a 1.9M-row table gets expensive (that problem is
// real, but it lives in market-score.js's scan of the whole `clinics` table,
// not here).
var CLINICS_PAGE_CAP = 6000;
// The first page is asked alone: most searches fit in it. A full one means more,
// so the rest are asked together and joined in page order, stopping where asking
// one by one would have stopped: after a short page, a failed one, or the cap.
// A failed page (a statement timeout, 57014, is a 500) is NOT an empty
// answer: the result carries .failed so callers can say "couldn't load"
// instead of "none found". Until 2026-10-13 a timeout read as zero providers.
function tableQuery(table, select, filter) {
  var base = SB_URL + '/rest/v1/' + table + '?' + filter + '&select=' + select;
  function page(offset) {
    return fetch(base + '&limit=1000&offset=' + offset, { headers: { apikey: SB_KEY, Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }
  return page(0).then(function (first) {
    var out = [];
    if (first === null) { out.failed = true; return out; }
    out = out.concat(first || []);
    if (out.length < 1000) return out;
    var rest = [];
    for (var at = 1000; at < CLINICS_PAGE_CAP; at += 1000) rest.push(at);
    return inBatches(rest, 1, 3, function (g) {
      return page(g[0]).then(function (rows) { return [{ at: g[0], rows: rows }]; });
    }, function (got) { return !got[0].rows || got[0].rows.length < 1000; }).then(function (pages) {
      pages.sort(function (a, b) { return a.at - b.at; });
      for (var i = 0; i < pages.length; i++) {
        if (pages[i].rows === null) { out.failed = true; break; }
        var n = pages[i].rows.length;
        out = out.concat(pages[i].rows);
        if (n < 1000) break;
      }
      return out;
    });
  });
}

var PROVIDER_ROW_SELECT = 'npi,name,address,city,state,zip,primary_taxonomy,taxonomy_code,latitude,longitude';
function clinicsQuery(filter) {
  // clinics.phone exists since migration 040 (applied 2026-10-24).
  return tableQuery('clinics', PROVIDER_ROW_SELECT + ',phone', filter);
}

// clinics (NPI-2 orgs) is what this used to query alone. provider_individuals
// (NPI-1 physicians, migration 013) and clinic_secondary_locations (pl_pfile
// secondary addresses, migration 014, parent_npi aliased to npi) share the same
// row shape, so every caller of clinicsQuery gets them for free by switching to
// this instead -- taxMatches/dedup/map-plotting downstream need no changes.
// _src tags where each row came from so the popup can note when a physician
// shares an address with a clinic (bulk NPPES has no confirmed affiliation
// link, so this is a same-coordinate inference, not a stored fact) and can
// label a clinic_secondary_locations row as a secondary address rather than
// implying it is the practice's main site.
function tagSrc(rows, src) { (rows || []).forEach(function (r) { r._src = src; }); return rows; }


// A lat/lng box query on the three provider tables that splits instead of
// failing. Dense areas timed out on one table (57014 at the anon role's 3s
// limit: 10001 urgent care and primary care, 76117 dentists; live audit
// 2026-10-24), and patients saw "part of the directory did not answer" or
// nothing. A table whose box fails is asked again as four quarter boxes, and
// a quarter that fails again as four more, down to 64 boxes, in parallel
// (Manhattan primary care still timed out at 16 on the live check);
// only that table pays. box = {s, n, w, e}; extra = the rest of the filter.
// A part that still fails keeps .failed, so the caller still says
// "incomplete", never "none".
function boxFilter(b) {
  return 'latitude=gte.' + b.s.toFixed(5) + '&latitude=lte.' + b.n.toFixed(5) +
    '&longitude=gte.' + b.w.toFixed(5) + '&longitude=lte.' + b.e.toFixed(5);
}
function quarters(b) {
  var mLat = (b.s + b.n) / 2, mLng = (b.w + b.e) / 2;
  return [{ s: b.s, n: mLat, w: b.w, e: mLng }, { s: b.s, n: mLat, w: mLng, e: b.e },
          { s: mLat, n: b.n, w: b.w, e: mLng }, { s: mLat, n: b.n, w: mLng, e: b.e }];
}
// Split boxes wait for a slot: at most six of them in flight across all
// tables. Unthrottled, a 64-box Manhattan split ran ~100 requests at once,
// the queue itself pushed them past the timeout, and the search came back
// with less than before (live audit, 2026-10-24).
var SPLIT_SLOTS = 6, splitBusy = 0, splitWaiting = [];
function splitSlot(fn) {
  return new Promise(function (resolve) {
    function run() {
      splitBusy++;
      fn().then(function (v) {
        splitBusy--; if (splitWaiting.length) splitWaiting.shift()();
        resolve(v);
      });
    }
    if (splitBusy < SPLIT_SLOTS) run(); else splitWaiting.push(run);
  });
}
// Splitting stops after SPLIT_BUDGET_MS: past that the search shows what it
// has as "At least N" rather than keep a patient waiting. Fully split,
// Manhattan primary care took 28s to list the nearest 25 of 31,823+; every
// Fort Worth search finished inside 8s.
var SPLIT_BUDGET_MS = 7000;
function tableBoxQuery(table, select, box, extra, depth, t0) {
  t0 = t0 || Date.now();
  var ask = function () {
    if (depth && Date.now() - t0 > SPLIT_BUDGET_MS) { var none = []; none.failed = true; return Promise.resolve(none); }
    return tableQuery(table, select, boxFilter(box) + extra);
  };
  return (depth ? splitSlot(ask) : ask()).then(function (rows) {
    if (!rows.failed || depth >= 3 || Date.now() - t0 > SPLIT_BUDGET_MS) return rows;
    return Promise.all(quarters(box).map(function (q) { return tableBoxQuery(table, select, q, extra, depth + 1, t0); }))
      .then(function (parts) {
        // Quarter edges overlap by one coordinate value: keep each row once.
        var seen = {}, out = [];
        out.failed = parts.some(function (x) { return x.failed; });
        out.split = true;
        parts.forEach(function (x) {
          x.forEach(function (r) {
            var k = r.npi + '|' + r.latitude + '|' + r.longitude + '|' + (r.address || '');
            if (!seen[k]) { seen[k] = true; out.push(r); }
          });
          if (x.length >= CLINICS_PAGE_CAP) out.capped = true;
        });
        return out;
      });
  });
}
// moreCols: extra columns on the two NPPES tables, e.g. ',fax' (migration 047)
// for the portal, which shows it to providers; patient search does not ask.
function providerBoxQuery(box, extra, moreCols) {
  extra = extra || '';
  var cols = PROVIDER_ROW_SELECT + ',phone' + (moreCols || '');
  return Promise.all([
    tableBoxQuery('clinics', cols, box, extra, 0),
    tableBoxQuery('provider_individuals', cols, box, extra, 0),
    tableBoxQuery('clinic_secondary_locations', 'npi:parent_npi,name,address,city,state,zip,primary_taxonomy,taxonomy_code,latitude,longitude', box, extra, 0)
  ]).then(function (results) {
    var all = tagSrc(results[0], 'clinic').concat(tagSrc(results[1], 'individual'), tagSrc(results[2], 'secondary'));
    all.truncated = results.some(function (r) { return r.capped || (r || []).length >= CLINICS_PAGE_CAP; });
    all.failed = results.some(function (r) { return r && r.failed; });
    all.split = results.some(function (r) { return r && r.split; });
    return all;
  });
}
// The box around a point, `miles` out (longitude shrinks with latitude).
function milesBox(c, miles) {
  var dLat = miles / 69, dLng = miles / (69 * Math.max(0.2, Math.cos(c.lat * Math.PI / 180)));
  return { s: c.lat - dLat, n: c.lat + dLat, w: c.lng - dLng, e: c.lng + dLng };
}

// CDC PLACES carries a real ZCTA centroid for every ZIP it covers (32,520 of
// them — see supabase/migrations/010_cdc_places_centroids.sql), including
// ZIPs with zero clinics. DENTAL is the measure asked for because it is
// published for all 32,520 ZCTAs; the 2023-only measures cover 29,983, which
// would silently lose ~2,500 ZIPs' worth of centroids for no reason.
//
// This exists so ranking neighbour ZIPs stops depending on averaging the
// coordinates of whichever clinics happened to be nearby — which cannot work
// at all for a ZIP with no clinics, is exactly the case that most needs a
// neighbour search, and was the best available anchor before this table
// existed (see patient.js's own prior comment on that, now removed because it
// is no longer true).
function zctaCentroid(zips) {
  if (!zips.length) return Promise.resolve({});
  var url = SB_URL + '/rest/v1/cdc_places?measureid=eq.DENTAL' +
    '&zip=in.(' + zips.join(',') + ')&select=zip,lat,lon';
  return fetch(url, { headers: { apikey: SB_KEY, Accept: 'application/json' } })
    .then(function (r) { return r.ok ? r.json() : []; })
    .then(function (rows) {
      var byZip = {};
      (rows || []).forEach(function (r) {
        if (r.lat == null || r.lon == null) return;
        byZip[String(r.zip).padStart(5, '0')] = { lat: +r.lat, lng: +r.lon };
      });
      return byZip;
    })
    .catch(function () { return {}; });
}


// Every ZCTA whose centre (cdc_places, as above) lies within `miles` of c:
// {zip: {lat, lng}}, or null when the lookup failed (never an empty answer).
// Shared by the patient procedure search and the portal's Medicare footprint.
function zipsNear(c, miles) {
  var b = milesBox(c, miles);
  var url = SB_URL + '/rest/v1/cdc_places?measureid=eq.DENTAL&lat=gte.' + b.s.toFixed(4) + '&lat=lte.' + b.n.toFixed(4) +
    '&lon=gte.' + b.w.toFixed(4) + '&lon=lte.' + b.e.toFixed(4) + '&select=zip,lat,lon&limit=1000';
  return fetch(url, { headers: { apikey: SB_KEY, Accept: 'application/json' } })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (rows) {
      if (!Array.isArray(rows)) return null;
      var out = {};
      rows.forEach(function (r) {
        var lat = +r.lat, lng = +r.lon;
        if (milesBetween(c.lat, c.lng, lat, lng) <= miles) out[String(r.zip).padStart(5, '0')] = { lat: lat, lng: lng };
      });
      return out;
    })
    .catch(function () { return null; });
}
// `last` (optional): a reply after which no further batch is started.
function inBatches(items, size, parallel, fn, last) {
  var groups = [];
  for (var i = 0; i < items.length; i += size) groups.push(items.slice(i, i + size));
  var out = [], next = 0, failed = false;
  function worker() {
    if (next >= groups.length) return Promise.resolve();
    var g = groups[next++];
    return fn(g).then(function (rows) { if (last && last(rows)) next = groups.length; if (rows.failed) failed = true; out = out.concat(rows); return worker(); });
  }
  var ws = [];
  for (var w = 0; w < Math.min(parallel, groups.length); w++) ws.push(worker());
  return Promise.all(ws).then(function () { out.failed = failed; return out; });
}

var MAPTILER_KEY = '5LQ8tmZJYC4eWN4l4hdi';   // client-side map key, restricted by domain in MapTiler

function milesBetween(aLat, aLng, bLat, bLng) {
  var R = 3958.8, rad = Math.PI / 180;
  var dLat = (bLat - aLat) * rad, dLng = (bLng - aLng) * rad;
  var x = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
}

// The ZIP's centre: its real ZCTA centroid, else the average of its own listings.
function locateZip(zip) {
  return zctaCentroid([zip]).then(function (c) {
    if (c[zip]) return c[zip];
    return clinicsQuery('or=' + zipOr([zip])).then(function (rows) {
      var pts = (rows || []).filter(function (r) { return r.latitude && r.longitude; });
      if (!pts.length) return null;
      var lat = 0, lng = 0;
      pts.forEach(function (r) { lat += +r.latitude; lng += +r.longitude; });
      return { lat: lat / pts.length, lng: lng / pts.length };
    });
  });
}

// A coarse server-side prefilter: the first word of each term as an ilike. It
// can only over-include; taxMatches() still decides the final answer. Without
// it a 25-mile box in a city returns every listing of every kind and hits the
// row cap long before the specialty that was asked for.
function taxonomyPrefilter(terms) {
  var words = {};
  terms.forEach(function (t) {
    var w = String(t).split(/\s+/)[0].replace(/[^A-Za-z]/g, '');
    if (w.length >= 3) words[w.toLowerCase()] = true;
  });
  var keys = Object.keys(words);
  if (!keys.length) return '';
  return '&or=(' + keys.map(function (w) { return 'primary_taxonomy.ilike.*' + w + '*'; }).join(',') + ')';
}

// Patient specialties are keyed on NUCC codes (taxonomy codes phase 3): the
// reviewed table in supabase/reference/taxonomy-overrides.csv, read through
// TaxonomyMap.codesFor (assets/taxonomy-map.js, loaded before this file). An
// unknown label is an empty list; callers then fall back to name terms.
// taxonomy_code is indexed (migration 030), so in.() is cheap.
function specialtyCodes(label) {
  return (typeof TaxonomyMap !== 'undefined' && label) ? TaxonomyMap.codesFor(label) : [];
}
function codeFilter(codes) {
  return '&taxonomy_code=in.(' + codes.join(',') + ')';
}

function initials(name) {
  var parts = String(name || '').replace(/[^A-Za-z ]/g, ' ').trim().split(/\s+/);
  return ((parts[0] || '?').charAt(0) + (parts.length > 1 ? parts[parts.length - 1].charAt(0) : '')).toUpperCase();
}
function hueFor(key) {
  var n = 0; key = String(key || '');
  for (var i = 0; i < key.length; i++) n = (n * 31 + key.charCodeAt(i)) % 360;
  return n;
}
// A listing's name for patients: re-cased (titleCase), short all-consonant
// words kept as the acronyms they are (CVS, HCA, not "Cvs"), and the legal
// suffix dropped ("Haltom Dental, P.A." -> "Haltom Dental"; "Ty Ortho
// Management PLLC" -> "Ty Ortho Management"). The suffix only goes when
// something is left in front of it, so a name is never emptied.
var LEGAL_SUFFIX = /[\s,]+(inc|incorporated|llc|l\.l\.c|pllc|p\.l\.l\.c|llp|lp|ltd|limited|corp|corporation|co|pc|p\.c|pa|p\.a|psc|sc|s\.c|apc|apmc|lc|l\.c)\.?$/i;
// How a plan reads on cards, filters and the portal preview. The stored value
// for no insurance stays 'Uninsured / self-pay'; only its wording is different
// ("Takes Uninsured / self-pay" read as a plan name, 2026-12-22).
function planWords(plan) {
  if (String(plan || '').trim().toLowerCase() === 'uninsured / self-pay') {
    return { takes: 'Sees patients without insurance', yours: 'Sees patients without insurance',
      unlisted: 'Doesn\'t say if it sees patients without insurance, call to confirm', may: 'see patients without insurance' };
  }
  return { takes: 'Takes ' + plan, yours: 'Takes your ' + plan, unlisted: plan + ' not listed, call to confirm', may: 'take ' + plan };
}
// One set of trust labels for the patient app and the portal (UX plan 0.8,
// 2026-12-14): the same words on cards, sheets, filters and previews, each
// with its explanation as a tooltip. The dashboard map key (dashboard-v3.js)
// uses TRUST.claimed.label's words too; keep them in step.
var TRUST = {
  claimed: { label: 'Verified by ProviderPulse', short: '✓ Verified',
    tip: 'The practice claimed this listing and we checked its NPI against the federal NPPES registry. Insurance, new patients and telehealth come from the practice.' },
  selfAddress: { label: 'Address added by the practice',
    tip: 'This is not the address on the practice\'s federal registration (NPPES); the practice added it.' },
  registry: { label: 'From the federal registry',
    tip: 'Not claimed by the practice. Name, address and phone come from NPPES, which practices update themselves, so call to confirm.' }
};
function trustBadge(kind, cls, compact) {
  var t = TRUST[kind], n = document.createElement('span');
  n.className = 'badge ' + (cls || ''); n.title = t.tip;
  n.textContent = compact && t.short ? t.short : (kind === 'claimed' ? '✓ ' : '') + t.label;
  return n;
}

function displayName(name) {
  var raw = String(name || '').trim();
  var s = titleCase(raw);
  // Only a name titleCase re-cased from capitals gets its acronyms back.
  if (s !== raw) s = s.replace(/\b[A-Za-z]{2,4}\b/g, function (w) {
    return (/^[^aeiouy]+$/i.test(w) && !/^(st|dr|mt|ft|jr|sr|mr|mrs|ms)$/i.test(w)) ? w.toUpperCase() : w;
  });
  for (var i = 0; i < 3; i++) {
    var t = s.replace(LEGAL_SUFFIX, '');
    if (t === s || !/[A-Za-z]{2}/.test(t)) break;
    s = t;
  }
  return s.replace(/[\s,]+$/, '');
}
// Cities as patients write them: "FT WORTH" and "Ft Worth" -> "Fort Worth".
function cityName(city) {
  return titleCase(String(city || '').trim()).replace(/^Ft\.? /i, 'Fort ').replace(/^Mt\.? /i, 'Mount ');
}

function titleCase(s) {
  s = String(s || '');
  // NPPES and the bulk tables store names in capitals; shout-case reads as a
  // data dump. Only re-case strings that are entirely upper case.
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/\b([a-z])/g, function (m) { return m.toUpperCase(); })
    .replace(/\b(Md|Do|Np|Pa|Dds|Dmd|Od|Pc|Pllc|Llc|Inc|Fnp|Aprn|Lcsw|Lpc)\b/g, function (m) { return m.toUpperCase(); })
    .replace(/(\S) (Of|And|The|At|For|In)\b/g, function (m, a, w) { return a + ' ' + w.toLowerCase(); });
}

