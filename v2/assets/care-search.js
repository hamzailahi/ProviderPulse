/* ============================================================================
   care-search.js: finding and ordering listings for a specialty near a place
   (2026-12-23, moved unchanged out of patient.js so the portal's referral finder
   ranks with the same code). Loaded as a classic script after directory.js,
   specialties.js, enhanced-listing.js and hospital-campuses.js, before patient.js
   (app.html) and referral-finder.js (portal.html). Everything here is a global on
   purpose. There is one ranking: change it here and both pages change.

   A search `s` carries: center {lat, lng}, miles, label, terms, door, first,
   payer, sort, procedure, suggested, and planFirst (the referral finder only).
   ============================================================================ */
'use strict';

// Claimed listings by NPI (providers-public ?all=1); the page fills it.
var registeredNpis = {};

function fmtPhone(v) {
  var d = String(v || '').replace(/\D/g, '');
  if (d.length === 11 && d[0] === '1') d = d.slice(1);
  return d.length === 10 ? '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6) : (v ? String(v) : '');
}

// The listings in s's box, as rows for buildResults; sets s.codeSet. A specialty
// finds its listings by NUCC code (the reviewed table). Terms that are not a
// specialty (a navigator suggestion) still match by name.
function listingsNear(s) {
  var box = milesBox(s.center, s.miles);
  var codes = s.door ? TaxonomyMap.codesForCare(s.door) : specialtyCodes(s.label);
  s.codeSet = codes.length ? codes.reduce(function (m, c) { m[c] = true; return m; }, {}) : null;
  return Promise.all([providerBoxQuery(box, s.codeSet ? codeFilter(codes) : taxonomyPrefilter(s.terms)), loadClaimedRegistry(s)]).then(function (got) {
    var rows = got[0];
    // Reviewed hospital campuses with no hospital NPI of their own
    // (hospital-campuses.js); buildResults keeps them only when their code
    // is in this search's set, as for any listing.
    if (s.codeSet && window.HospitalCampuses) {
      var extra = HospitalCampuses.inBox(box);
      if (extra.length) { var merged = rows.concat(extra); merged.failed = rows.failed; merged.truncated = rows.truncated; merged.split = rows.split; rows = merged; }
    }
    return rows;
  });
}

// A listing whose street is not shown sits at the middle of its ZIP, which would put
// it ahead of every real distance there. For order only, it counts as 2 miles further.
function rankMiles(p) { return p.miles + (noStreet(p) ? 2 : 0); }
// Rows -> one result per NPI (its nearest site), with claimed-listing detail.
// `claimed`: the claimed listings to use, all that are loaded unless given. Patient
// search passes {} while they are on their way, then builds the same rows again.
function buildResults(rows, s, claimed) {
  claimed = claimed || registeredNpis;
  var c = s.center, byNpi = {}, places = {};
  function consider(r) {
    if (!r.lat || !r.lng) return;
    r.miles = milesBetween(c.lat, c.lng, r.lat, r.lng);
    if (r.miles > s.miles) return;
    // Distinct buildings, not rows: the registry's row and the practice's own
    // entry for one address are one location, and so are two suites in it.
    var at = EnhancedListing.siteKey(r.address, r.zip), seen = places[r.npi] || (places[r.npi] = {});
    if (at) seen[at] = true;
    var cur = byNpi[r.npi];
    // At one address the registry's row stays, with the practice's own phone if
    // it gave one; but a bulk secondary row gives way, as it can't wear the badge.
    if (r.own && cur && r.miles === cur.miles && cur.src !== 'secondary') { if (r.phone) { cur.phone = r.phone; cur.given = true; } return; }
    if (cur && noStreet(cur) !== noStreet(r)) { if (noStreet(cur)) byNpi[r.npi] = r; return; }   // a workplace we can show, over one we cannot
    if (!cur || r.miles < cur.miles || (r.own && r.miles === cur.miles)) byNpi[r.npi] = r;
  }
  var found = {};   // npi -> its registry rows in this search
  (rows || []).forEach(function (row) {
    if (!row.npi || !(s.codeSet ? s.codeSet[row.taxonomy_code] : taxMatches(row.primary_taxonomy, s.terms))) return;
    (found[row.npi] = found[row.npi] || []).push(row);
    consider({
      npi: String(row.npi), name: displayName(row.name), specialty: row.primary_taxonomy || '', code: row.taxonomy_code || '', phone: fmtPhone(row.phone),
      address: titleCase(row.address), city: cityName(row.city), state: row.state, zip: row.zip,
      lat: +row.latitude, lng: +row.longitude, src: row._src, campus: row.campus || null
    });
  });
  // Claimed listings publish sites the bulk tables never saw. Claiming must
  // neither raise nor lower a practice (2026-12-22): its own address counts under
  // the registry's specialty code, in the searches the registry row would be in,
  // and at the registry's spot when it is the same building (two geocoders put
  // one address 0.15 miles apart). Until then it had no code, so tierOf sent a
  // claimed family practice behind the nurse practitioners.
  Object.keys(claimed).forEach(function (npi) {
    var r = claimed[npi] || {};
    var known = (found[npi] || []).concat(registryRows[npi] || []);
    var main = known.filter(function (x) { return s.codeSet && s.codeSet[x.taxonomy_code]; })[0] || known.filter(function (x) { return x.taxonomy_code; })[0] || known[0] || {};
    // No code anywhere: never guessed from the specialty's name. The address then
    // stays out of specialty searches, as a registry row without a code does.
    var code = main.taxonomy_code || r.taxonomy_code || '', type = main.primary_taxonomy || r.specialty || '';
    if (!(s.codeSet ? s.codeSet[code] : taxMatches(type, s.terms))) return;
    (r.locations || []).forEach(function (loc) {
      if (!loc.latitude || !loc.longitude) return;
      var k = EnhancedListing.siteKey(loc.address_line, loc.zip);
      var same = k && known.filter(function (x) { return x.latitude && x.longitude && EnhancedListing.siteKey(x.address, x.zip) === k; })
        .sort(function (a, b) { return milesBetween(c.lat, c.lng, +a.latitude, +a.longitude) - milesBetween(c.lat, c.lng, +b.latitude, +b.longitude); })[0];
      var at = same ? { address: titleCase(same.address), city: cityName(same.city), state: same.state, zip: same.zip, lat: +same.latitude, lng: +same.longitude }
        : { address: loc.address_line, city: loc.city, state: loc.state, zip: loc.zip, lat: +loc.latitude, lng: +loc.longitude };
      consider(Object.assign(at, { npi: String(npi), name: r.name, specialty: type, code: (same && same.taxonomy_code) || code,
        phone: fmtPhone(loc.phone), src: loc.verified ? 'claimed' : 'self', own: true }));
    });
  });

  var want = String(s.payer || '').trim().toLowerCase();
  return Object.keys(byNpi).map(function (npi) {
    var p = byNpi[npi], reg = claimed[npi];
    p.sites = Math.max(1, Object.keys(places[npi]).length);
    // A bulk secondary-location row is aliased to its parent's NPI (migration
    // 014): it must not wear the parent's verified badge.
    if (reg && p.src !== 'secondary') {
      p.registered = true;
      p.name = reg.name || p.name;
      // The number the practice gave leads, its location's own first: the registry's
      // once hid a number changed in the portal.
      if (!((p.own || p.given) && p.phone)) p.phone = fmtPhone(reg.phone) || p.phone;
      p.accepting_new_patients = reg.accepting_new_patients;
      p.telehealth = reg.telehealth;
      p.payers = reg.payers || [];
      p.office_hours = reg.office_hours;
      p.bio = reg.bio;
      if (want && p.payers.length) p.takes_your_insurance = p.payers.some(function (x) { return String(x).trim().toLowerCase() === want; });
    }
    return p;
  });
}

// The registry's own rows for claimed practices with an address in this search,
// read by NPI: the search only returns rows inside the distance and of the
// specialty. Asked beside the search, so it adds no wait, and kept for the page.
// A failed read is not kept; buildResults then has the code the registry gave
// when the practice signed up (providers-public's taxonomy_code).
var registryRows = {}, registryAsked = {};   // asked: npi -> the read it is part of
function loadClaimedRegistry(s) {
  var c = s.center;
  var npis = Object.keys(registeredNpis).filter(function (npi) {
    return !registryRows[npi] && (registeredNpis[npi].locations || []).some(function (l) {
      return l.latitude && l.longitude && milesBetween(c.lat, c.lng, +l.latitude, +l.longitude) <= s.miles;
    });
  });
  // One already on its way is waited for, not asked for twice.
  var going = npis.map(function (npi) { return registryAsked[npi]; }).filter(Boolean);
  npis = npis.filter(function (npi) { return !registryAsked[npi]; });
  if (!npis.length) return Promise.all(going);
  var job = Promise.all(['clinics', 'provider_individuals'].map(function (t) {
    return inBatches(npis, 80, 2, function (g) { return tableQuery(t, PROVIDER_ROW_SELECT, 'npi=in.(' + g.join(',') + ')'); });
  })).then(function (sets) {
    var ok = !sets[0].failed && !sets[1].failed, by = {};
    sets[0].concat(sets[1]).forEach(function (row) { (by[row.npi] = by[row.npi] || []).push(row); });
    npis.forEach(function (npi) { if (by[npi] || ok) registryRows[npi] = by[npi] || []; });
  }).catch(function () {}).then(function () { npis.forEach(function (npi) { delete registryAsked[npi]; }); });
  npis.forEach(function (npi) { registryAsked[npi] = job; });
  return Promise.all(going.concat(job));
}

// The care-type facts of a listing's own code (taxonomy-map.js), or {}.
function codeInfo(p) {
  var t = ((typeof TaxonomyMap !== 'undefined' && p && p.code) ? TaxonomyMap.get(p.code) : null) || {};
  // A reviewed hospital campus can carry its own eligibility (2026-11-04:
  // Phoenix Indian Medical Center), shown and ranked like a code's.
  return p && p.campus && p.campus.eligibility ? Object.assign({}, t, { eligibility: p.campus.eligibility }) : t;
}
function isLowCost(p) { return !!codeInfo(p).safetyNet; }

// Best match (the default order, 2026-10-25): within a specialty, the
// clinicians and places that are the specialty come before those filed under
// it in passing. "Knee pain" (Orthopedics) led with athletic trainers and
// "primary care" with whoever was nearest. Tier 0: organizations, physicians,
// and the specialty's own profession (the NUCC grouping holding most of its
// clinician codes: counselors for mental health, therapists for PT); tier 1:
// nurse practitioners and physician assistants; tier 2: the rest. Distance
// orders each tier. A door search is one tier, its codes being the door, with
// assistants and technicians after it.
// Either way, sites with an eligibility rule come last.
var leadGroupings = {};
function leadGrouping(label) {
  if (leadGroupings[label] !== undefined) return leadGroupings[label];
  var n = {}, best = null;
  specialtyCodes(label).forEach(function (code) {
    var t = TaxonomyMap.get(code);
    if (t && t.individual) n[t.grouping] = (n[t.grouping] || 0) + 1;
  });
  // Doctors lead these whatever the count: respiratory therapists have 30 codes
  // to the lung doctors' 7, dialysis nurses 3 to the kidney doctors' 2.
  var DOCTORS_LEAD = ['Kidney / nephrology', 'Lung, breathing & sleep'];
  if (DOCTORS_LEAD.indexOf(label) !== -1) best = 'Allopathic & Osteopathic Physicians';
  else Object.keys(n).forEach(function (g) { if (best === null || n[g] > n[best]) best = g; });
  return (leadGroupings[label] = best);
}
function tierOf(p, s) {
  var t = codeInfo(p);
  // Sites only some people can use (veterans, military, tribal, students)
  // follow the ones open to everyone: a VA pharmacy is no use to most.
  if (t.eligibility) return 3;
  // Assistants and technicians follow there too: "Dental" is a tile (2026-12-23).
  if (s.door) return supportRole(p.code) ? 2 : 0;
  // Places that only treat, test or sell (treatmentSite, specialties.js) follow
  // everyone who sees patients, and lead when asked for by name.
  // Assistants and technicians (supportRole) follow them all, and lead the same way.
  if (inNamedGroup(p.code, s.label, s.first)) return -1;
  if (treatmentSite(p.code, s.label)) return 1.5;
  if (supportRole(p.code, s.label)) return 2;
  if (!t.grouping) return 1;
  if (!t.individual || t.grouping === 'Allopathic & Osteopathic Physicians' || t.grouping === leadGrouping(s.label)) return 0;
  return t.grouping === 'Physician Assistants & Advanced Practice Nursing Providers' ? 1 : 2;
}

// A listing whose street the directory holds back (2026-12-28, docs/SECURITY.md): no
// evidence it is a workplace, so it may be a home. Its row sits at the middle of its
// ZIP, which finds it in a search and must never be drawn or measured as its place.
var NO_STREET = 'Exact address not shown';
function noStreet(p) { return !p.address && !p.campus; }

// One building, one result (2026-10-25): listings at the same street address
// (suite and unit dropped) and ZIP fold into the first of them, which shows
// "+N more at this address". One Haltom City address held five dental
// listings, five cards and five pins. The address decides, not the
// coordinates: rows geocoded to a ZIP centroid share coordinates across town.
function addrKey(p) {
  var a = String(p.address || '').toUpperCase()
    .replace(/[.,#]/g, ' ')
    .replace(/\b(STE|SUITE|UNIT|APT|BLDG|BUILDING|FL|FLOOR|RM|ROOM|SPC|SPACE)\b.*$/, '')
    .replace(/\s+/g, ' ').trim();
  return a && /^\d/.test(a) ? a + '|' + String(p.zip || '').slice(0, 5) : null;
}

// The order both pages show, folded to one card per building. `planFirst` (the
// referral finder, with a plan chosen) puts listings that told us they take the plan
// ahead of the rest; inside each part the order is the patient search's own. Being
// claimed, confirmed or saved never moves a listing.
function takesPlan(p) { return p.takes_your_insurance === true; }
function orderListings(list, s) {
  var byPlan = !!(s.planFirst && s.payer);
  list.forEach(function (p) { p.tier = s.sort === 'best' && !s.procedure ? tierOf(p, s) : 0; });
  list.sort(function (a, b) {
    if (byPlan && takesPlan(a) !== takesPlan(b)) return takesPlan(a) ? -1 : 1;
    if (s.sort === 'verified' && !!a.registered !== !!b.registered) return a.registered ? -1 : 1;
    if (!!s.suggested[a.npi] !== !!s.suggested[b.npi]) return s.suggested[a.npi] ? -1 : 1;
    if (s.procedure && s.sort === 'best') return ((b.volume || {}).services || 0) - ((a.volume || {}).services || 0) || rankMiles(a) - rankMiles(b);
    if (a.tier !== b.tier) return a.tier - b.tier;
    return rankMiles(a) - rankMiles(b);
  });
  var leads = [], byKey = {};
  list.forEach(function (p) {
    p.here = [];
    var k = s.procedure ? null : addrKey(p);
    // Confirmed listings never pull a neighbour in the same building up with them.
    if (k && byPlan) k += '|' + takesPlan(p);
    if (k && byKey[k]) { byKey[k].here.push(p); return; }
    if (k) byKey[k] = p;
    leads.push(p);
  });
  leads.listings = list.length;
  return leads;
}

// Y or M (clinician_status.medicare_assignment); anything else is unknown and says
// nothing.
function medicareRates(v) {
  return v === 'Y' ? 'Accepts Medicare\'s approved amount' : v === 'M' ? 'May charge more than Medicare\'s approved amount' : '';
}
