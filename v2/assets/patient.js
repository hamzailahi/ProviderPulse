/* ============================================================================
   patient.js — ProviderPulse patient app.

   Classic script, not an ES module: modules are CORS-blocked on file://, and
   being able to open app.html directly is worth more than the syntax.

   RULE, no exceptions: values from the API, from storage, or from the URL are
   placed with h() / textContent. innerHTML is only ever given string literals.
   The old page interpolated profile values straight into innerHTML; making that
   structurally impossible is why h() exists.
   ============================================================================ */
(function () {
'use strict';

var FN = '/.netlify/functions';
// One session for the whole product. It was 'pp.patient.v1' and the provider
// page wrote a bare token to 'pp_token', so no surface could read another's
// session — a signed-in provider looked signed-out to the dashboard.
var SESSION_KEY = 'pp.session.v1';
var LEGACY_KEYS = ['pp.patient.v1'];   // read-only, so existing sessions survive
var REQ_TIMEOUT = 26000;             // matches the function ceiling in netlify.toml

/* ---------- tiny DOM layer ------------------------------------------------ */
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
    else if (k === 'checked' || k === 'disabled' || k === 'hidden') el[k] = !!v;
    else el.setAttribute(k, v);
  }
  var kids = Array.prototype.slice.call(arguments, 2);
  (function add(list) {
    for (var i = 0; i < list.length; i++) {
      var kid = list[i];
      if (kid === null || kid === undefined || kid === false) continue;
      if (Array.isArray(kid)) { add(kid); continue; }
      el.appendChild(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
  })(kids);
  return el;
}
function $(sel) { return document.querySelector(sel); }
function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

/* ---------- state --------------------------------------------------------- */
var state = {
  session: null,      // {access_token, role, expiresAt}
  profile: null,
  search: null,       // the find view's query, results and filters (newSearch)
  askDraft: '',       // text handed to the "Not sure who to see?" helper
  documents: [],
  reviewing: null,    // {document_id, document_kind, facts[]}
  callbacksOpen: false, // the server takes callback requests (loadCallbacksOpen)
  persist: false,     // "stay signed in" -> localStorage instead of sessionStorage
  ctrl: null          // in-flight AbortController
};

// A result by NPI, from the current search. Detail and booking sheets read it.
function findResult(npi) {
  var s = state.search, all = (s && s.held && s.held.all) || (s && s.all) || [];   // held: claimed details not on the list yet
  for (var i = 0; i < all.length; i++) if (String(all[i].npi) === String(npi)) return all[i];
  return null;
}

/* ---------- session ------------------------------------------------------- */
// The refresh token IS persisted, which is a deliberate trade-off. It is a
// longer-lived credential sitting next to PHI, but Supabase rotates it on every
// exchange (a stolen one is single-use and detectable), and the default store is
// sessionStorage, which dies with the tab. localStorage is used only when the
// patient explicitly ticks "stay signed in on this device".
function saveSession(s, persist) {
  var raw = JSON.stringify(s);
  try {
    (persist ? localStorage : sessionStorage).setItem(SESSION_KEY, raw);
    // Never leave a copy in the other store when the choice changes
    (persist ? sessionStorage : localStorage).removeItem(SESSION_KEY);
  } catch (e) {}
}
function loadSession() {
  var raw = null;
  try {
    raw = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY);
    for (var i = 0; !raw && i < LEGACY_KEYS.length; i++) {
      raw = sessionStorage.getItem(LEGACY_KEYS[i]) || localStorage.getItem(LEGACY_KEYS[i]);
    }
  } catch (e) {}
  if (!raw) return null;
  try {
    var s = JSON.parse(raw);
    if (!s.access_token || !s.expiresAt) { clearSession(); return null; }
    // An expired access token is recoverable now: if a refresh token came with
    // it, keep the session and let doRefresh() revive it on load. Only discard
    // when there is nothing left to refresh with.
    if (s.expiresAt - 60000 < Date.now() && !s.refresh_token) { clearSession(); return null; }
    // The admin and viewer accounts browse the patient app as a guest
    // (admin-switch.js): they have no patient profile, and the session stays
    // untouched for the other views.
    if (s.admin || s.viewer) return null;
    state.persist = (localStorage.getItem(SESSION_KEY) !== null);
    return s;
  } catch (e) { clearSession(); return null; }
}
function clearSession() {
  try {
    [SESSION_KEY].concat(LEGACY_KEYS).forEach(function (k) {
      sessionStorage.removeItem(k); localStorage.removeItem(k);
    });
  } catch (e) {}
}
// Revoke server-side first, then clear locally. The local clear runs regardless
// of whether the revoke succeeded — a user must always be able to sign out.
function signOut() {
  var had = state.session;
  if (had) api('/auth-logout', { method: 'POST' }).catch(function () {});
  clearSession();
  state.session = null; state.profile = null; state.search = null;
  state.documents = []; state.reviewing = null;
  payerCache = {};
  unmountFind();
  location.hash = '';
  render();
}

// Exchange the refresh token before the access token dies, so a session does not
// expire mid-conversation. Supabase ROTATES the refresh token on every exchange,
// so whatever comes back must replace what we stored or the next refresh fails.
var refreshTimer = null;
var refreshing = null;
function scheduleRefresh() {
  clearTimeout(refreshTimer);
  if (!state.session || !state.session.refresh_token) return;
  var lead = 120000;   // two minutes before expiry
  var due = state.session.expiresAt - Date.now() - lead;
  refreshTimer = setTimeout(doRefresh, Math.max(due, 5000));
}
function doRefresh() {
  if (!state.session || !state.session.refresh_token) return Promise.resolve(false);
  if (refreshing) return refreshing;
  refreshing = api('/auth-refresh', {
    auth: false, method: 'POST', body: { refresh_token: state.session.refresh_token }
  }).then(function (d) {
    state.session = {
      access_token: d.access_token,
      refresh_token: d.refresh_token,
      role: d.role || state.session.role,
      staff: !!d.staff, admin: !!d.admin, viewer: !!d.viewer,
      expiresAt: Date.now() + (d.expires_in || 3600) * 1000
    };
    saveSession(state.session, state.persist);
    scheduleRefresh();
    refreshing = null;
    return true;
  }).catch(function () {
    refreshing = null;
    return false;   // caller falls back to the re-auth sheet
  });
  return refreshing;
}

/* ---------- API ----------------------------------------------------------- */
function ApiError(message, status, body) {
  this.name = 'ApiError'; this.message = message; this.status = status; this.body = body || {};
}
ApiError.prototype = Object.create(Error.prototype);

function api(path, opts) {
  opts = opts || {};
  var headers = { 'Content-Type': 'application/json' };
  if (opts.auth !== false && state.session) headers.Authorization = 'Bearer ' + state.session.access_token;

  var ctrl = new AbortController();
  if (opts.track) state.ctrl = ctrl;
  var timer = setTimeout(function () { ctrl.abort(); }, opts.timeout || REQ_TIMEOUT);

  return fetch(FN + path, {
    method: opts.method || 'GET',
    headers: headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    signal: ctrl.signal
  }).then(function (res) {
    clearTimeout(timer);
    return res.text().then(function (text) {
      var data = {};
      // Four of the older functions return a bare string on 405, so never assume JSON
      try { data = text ? JSON.parse(text) : {}; } catch (e) { data = { error: text }; }
      if (res.status === 401 && opts.auth !== false) {
        // One silent refresh-and-retry before surfacing anything to the patient.
        // _retried guards against a loop when the refresh itself is what failed.
        if (!opts._retried && state.session && state.session.refresh_token) {
          return doRefresh().then(function (ok) {
            if (!ok) {
              state.session = null; clearSession();
              throw new ApiError('Your session timed out.', 401, data);
            }
            opts._retried = true;
            return api(path, opts);
          });
        }
        state.session = null; clearSession();
        throw new ApiError('Your session timed out.', 401, data);
      }
      if (!res.ok) throw new ApiError(data.error || 'Request failed', res.status, data);
      return data;
    });
  }).catch(function (err) {
    clearTimeout(timer);
    if (err instanceof ApiError) throw err;
    if (err.name === 'AbortError') throw new ApiError('That took too long.', 0, { aborted: true });
    throw new ApiError('Could not reach the server.', 0, {});
  });
}


/* Directory queries, map loading and formatting helpers live in
   assets/directory.js, shared with the provider portal. */

// NPI -> registered listing, asked for as the page opens (2026-12-26). A search does
// not wait for it: see withClaimed.
var registeredLoading = null;
var registeredFailed = false;
var registeredDone = false;   // it has answered or failed, so nothing more is coming
function loadRegistered() {
  if (!registeredLoading) {
    registeredLoading = api('/providers-public?all=1', { auth: false })
      .then(function (d) { registeredNpis = (d && d.providers) || {}; registeredFailed = false; registeredDone = true; })
      .catch(function () { registeredLoading = null; registeredFailed = true; registeredDone = true; });
  }
  return registeredLoading;
}

/* ---------- provider card ------------------------------------------------- */
// The plan this patient chose, in the search or in their account, or ''.
function chosenPlan() { return (state.search && state.search.payer) || (state.profile && state.profile.insurance_payer) || ''; }
// `plansShown`: the plans are listed on the same page, so "not confirmed" would
// contradict them.
function badgesFor(p, plansShown) {
  var out = [];
  var payer = chosenPlan() || 'your insurance';
  out.push(p.registered ? trustBadge('claimed', 'verified') : trustBadge('registry', 'unknown'));

  // undefined is NOT false. patient-match only sets takes_your_insurance when the
  // patient has a payer on file AND the provider listed payers, so unknown must
  // never read as positive.
  if (p.takes_your_insurance === true) out.push(h('span', { class: 'badge good' }, planWords(payer).yours));
  else if (p.takes_your_insurance === false) out.push(h('span', { class: 'badge caution' }, planWords(payer).unlisted));
  else if (!plansShown) out.push(h('span', { class: 'badge unknown' }, 'Insurance not confirmed'));

  if (p.accepting_new_patients === true) out.push(h('span', { class: 'badge good' }, 'Accepting new patients'));
  else if (p.accepting_new_patients === false) out.push(h('span', { class: 'badge unknown' }, 'Not taking new patients'));
  // absent -> nothing, deliberately

  if (p.telehealth === true) out.push(h('span', { class: 'badge tele' }, 'Telehealth'));
  return out;
}

/* ---------- find: search, results, map --------------------------------------
   The patient home. A Zocdoc-style search: what (specialty or plain-language
   condition), where (ZIP), how far (radius in miles) and which insurance, then
   a full results list beside a large map.

   Results come straight from the directory tables (clinics, provider_individuals,
   clinic_secondary_locations) through the publishable key, the same public data
   the provider dashboard reads, so a search never waits on the AI and still
   works if the assistant is down. Claimed listings are overlaid from
   providers-public: that is what adds verified, accepting-new-patients,
   telehealth, insurance and request-to-book.

   The AI navigator is an optional helper (#/ask) that only fills in the search.
   -------------------------------------------------------------------------- */
var RADIUS_CHOICES = [5, 10, 25, 50];
var DEFAULT_RADIUS = 10;
var RESULTS_PAGE = 25;


// Plain-language words a patient types, mapped onto a SPECIALTIES label. Word
// boundaries throughout: "ear" must not fire on "near", "ent" on "patient".
var CONDITION_HINTS = [
  // Before Ear, nose & throat and Mental health, which would otherwise catch these.
  [/\b(hearing|audiolog|deaf|tinnitus)/, 'Hearing & audiology'],
  [/\b(speech|stutter|language delay|swallow)/, 'Speech & language therapy'],
  [/\b(autism|autistic|aba\b|applied behavior|behaviou?r(al)? (therap|analy|technician))/, 'Behavior therapy (ABA)'],
  [/\b(diabet|thyroid|hormon|endocrin)/, 'Diabetes & hormones'],
  [/\b(heart|cardi|chest pain|blood pressure|hypertens|palpitat)/, 'Heart / cardiology'],
  [/\b(skin|rash|acne|eczema|psoria|mole|derma)/, 'Skin / dermatology'],
  [/\b(anxi|depress|therap(y|ist)|counsel|mental|adhd|bipolar|ptsd|psychiat|psycholog)/, 'Mental health & counseling'],
  [/\b(tooth|teeth|dent|gum)/, 'Dental'],
  [/\b(eye|vision|glasses|contacts|optom|ophthal|opthal|optham)/, 'Eye care'],
  [/\b(chiropract|spine adjust)/, 'Chiropractic'],
  [/\b(physical therap|rehab|occupational therap)/, 'Physical & occupational therapy'],
  [/\b(knee|shoulder|hip|fracture|sprain|sports injur|ortho|broken bone)/, 'Orthopedics & sports injury'],
  [/\b(kid|child|baby|infant|toddler|pediatr)/, 'Pediatrics (children)'],
  [/\b(pregnan|prenatal|obgyn|ob-gyn|gyne|obstetric|midwi|women'?s health|period|menopaus|perimenopaus|hot flash|hormone replacement|hrt\b)/, "Women's health / OB-GYN"],
  [/\b(asthma|copd|lung|breath|sleep apnea|snor|pulmon)/, 'Lung, breathing & sleep'],
  [/\b(stomach|gut|acid reflux|reflux|ibs|colon|gastro|digest|crohn)/, 'Digestive / gastroenterology'],
  [/\b(kidney|renal|nephro|dialysis)/, 'Kidney / nephrology'],
  [/\b(cancer|tumou?r|oncolog|chemo)/, 'Cancer care / oncology'],
  [/\b(arthritis|lupus|gout|rheumat)/, 'Arthritis / rheumatology'],
  [/\b(headache|migraine|seizure|epilep|stroke|neuro|numbness|memory)/, 'Brain & nerves / neurology'],
  [/\b(ear|nose|throat|sinus|tonsil|ent)\b/, 'Ear, nose & throat'],
  [/\b(urin|bladder|prostate|urolog)/, 'Urology'],
  [/\b(foot|feet|ankle|heel|bunion|podiat)/, 'Foot & ankle / podiatry'],
  [/\b(chronic pain|pain management|back pain|neck pain)/, 'Pain management'],
  [/\b(allerg|immunolog)/, 'Allergy & immunology'],
  [/\b(urgent|emergency)\b/, 'Urgent care & emergency'],
  [/\b(diet|nutrition|weight loss)/, 'Nutrition & dietitian'],
  [/\b(x-?ray|mri|ct scan|imaging|blood test|lab work)/, 'Imaging & lab'],
  [/\b(nurse practitioner|np)\b/, 'Primary care / family doctor'],
  [/\b(nursing home|assisted living|memory care|skilled nursing|long.term care)/, 'Nursing & assisted living'],
  [/\b(home health|in.home care|home care|caregiver)/, 'Home health & in-home care'],
  [/\b(nurse|rn|lpn|lvn)\b/, 'Nursing (RN, LPN)'],
  [/\b(physician'?s? assistant|pa|pa-c)\b/, 'Physician assistant'],
  [/\b(case manag|care coordinat|care manag|community health worker|health coach)/, 'Care coordination & community health'],
  [/\b(hospice|palliative|end.of.life)/, 'Hospice & palliative care'],
  [/\b(genetic|dna test|brca)/, 'Genetics & genetic counseling'],
  [/\b(infectious|infection|hiv|lyme)/, 'Infectious disease'],
  [/\b(surgeon|surgery|hernia|gallbladder|appendi|varicose)/, 'General surgery'],
  [/\b(hospitalist|anesthes)/, 'Hospital-based clinicians'],
  [/\b(pharmac|prescription refill)/, 'Pharmacy'],
  [/\b(check ?up|physical|primary care|family doctor|general doctor|flu|cold|fever|annual)/, 'Primary care / family doctor']
];

// Care types ("doors", approved 2026-10-25): what a patient needs rather than
// who provides it. Each is a set of NUCC codes in taxonomy-map.js
// (codesForCare); the words below send typed text to one before any specialty,
// so "pharmacy" finds pharmacies (not individual pharmacists) and "urgent care"
// finds urgent care centers (not every emergency physician and surgery center).
// "Doctors & clinics" holds 505 codes, so it opens the specialty list instead.
var DOOR_DOCTORS = 'Doctors & clinics';
var DOOR_HINTS = [
  [/\b(urgent|walk.?in)\b/, 'Urgent care'],
  [/\b(emergency|er|e\.r\.?|hospitals?)(\s|$)/, 'Emergency rooms & hospitals'],
  [/\b(pharmacy|pharmacies|drug ?stores?|prescriptions?|refills?|walgreens|cvs|rite aid)\b/, 'Pharmacies'],
  [/\b(covid|coronavirus) (test|tests|testing)\b/, 'Urgent care'],
  [/\b(help at home|aging parents?|elderly (parent|mother|father|mom|dad))/, 'Home & senior care'],
  [/\b(labs?|lab work|blood (test|tests|work|draw)|x-?rays?|mri|ct scan|cat scan|ultrasound|mammogra\w*|imaging|radiology)\b/, 'Labs & imaging'],
  [/\b(addiction|substance|detox|opioids?|methadone|suboxone|alcohol\w*|sober)\b/, 'Mental health & addiction'],
  [/\b(ambulance|rides?|transportation|medical transport)\b/, 'Rides & transport'],
  [/\b(medical equipment|medical supplies|wheelchairs?|walkers?|cpap|oxygen|diabetic supplies|dme)\b/, 'Medical equipment & supplies'],
  [/\b(surgery cent\w*|surgical cent\w*|ambulatory surg\w*|outpatient surgery)/, 'Surgery & procedure centers'],
  [/\b(senior care|elder care|adult day)/, 'Home & senior care'],
  [/\b(food bank|meals|social services|community services)\b/, 'Community & support services']
];
var DOOR_NAMES = ['Doctors & clinics', 'Urgent care', 'Emergency rooms & hospitals', 'Pharmacies', 'Labs & imaging',
  'Mental health & addiction', 'Dental', 'Therapy & rehab', 'Home & senior care', 'Medical equipment & supplies',
  'Rides & transport', 'Community & support services', 'Surgery & procedure centers'];
function doorHit(door) { return { label: door, terms: [door], door: door }; }
// "Free clinic", "sliding scale", "no insurance": primary care with the
// low-cost filter on (FQHCs, community and rural health clinics, health
// departments, charities).
var LOWCOST_HINT = /\b(low.?cost|free (clinic|care|health)|sliding.?scale|community health (center|clinic)|fqhc|uninsured|no insurance|cannot afford|can'?t afford)/;

function specialtyByLabel(label) {
  for (var i = 0; i < SPECIALTIES.length; i++) if (SPECIALTIES[i][0] === label) return SPECIALTIES[i];
  return null;
}

// Free text -> {label, terms}. Specialty names first, then condition words.
// null means "we could not tell", which hands the text to the AI helper.
//
// Label words must match whole words. A plain substring test sent "hearing"
// to Ear, nose & throat (it contains "ear"). A partial word may still match the
// start of a label word ("derm" -> dermatology), but never a generic word:
// "physician" must not land on Physician assistant, nor "hospital" on
// Hospital-based clinicians. The registry term only matches from its start
// (as before): as a whole word, "Surgery" sent "knee surgery" to General surgery.
var GENERIC_QUERY = /^(doctors?|physicians?|hospitals?|clinics?|health|care|medical|services?|other|general|specialists?|providers?)$/;
function qNorm(v) { return String(v || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim(); }
function hasWords(text, phrase) { return phrase && (' ' + text + ' ').indexOf(' ' + phrase + ' ') !== -1; }
function startsName(text, name) { return text.length >= 4 && !GENERIC_QUERY.test(text) && name.indexOf(text) === 0; }
function resolveQuery(text) {
  var t = qNorm(text);
  if (!t) return null;
  var i, s;
  var raw = String(text).trim().toLowerCase();
  // A treatment or test site, or an assistant's or technician's role, asked for by
  // name (specialties.js): its specialty's search, with that group first.
  var site = namedGroupTyped(raw);
  if (site) { s = specialtyByLabel(site.label); return { label: s[0], text: site.name, terms: s[1].split(','), first: site.name }; }
  var proc = typeof ProcedureFinder !== 'undefined' ? ProcedureFinder.match(text) : null;
  if (proc) return { label: proc.label, terms: [proc.label], procedure: proc };
  if (LOWCOST_HINT.test(raw)) { s = specialtyByLabel('Primary care / family doctor'); return { label: s[0], terms: s[1].split(','), lowcost: true }; }
  for (i = 0; i < DOOR_NAMES.length; i++) if (qNorm(DOOR_NAMES[i]) === t) return doorHit(DOOR_NAMES[i]);
  for (i = 0; i < DOOR_HINTS.length; i++) if (DOOR_HINTS[i][0].test(raw)) return doorHit(DOOR_HINTS[i][1]);
  for (i = 0; i < SPECIALTIES.length; i++) {
    s = SPECIALTIES[i];
    if (qNorm(s[0]) === t || qNorm(s[2]) === t) return { label: s[0], terms: s[1].split(',') };
  }
  for (i = 0; i < SPECIALTIES.length; i++) {
    s = SPECIALTIES[i];
    var names = s[0].split(/[\/&,()]+/).map(qNorm).filter(function (x) { return x.length > 2; });
    var nppes = qNorm(s[2]);
    if (names.some(function (n) { return hasWords(t, n) || startsName(t, n); }) ||
        startsName(t, nppes)) return { label: s[0], terms: s[1].split(',') };
  }
  // Hints read the raw lowercased text: they spell out their own punctuation (x-ray, ob-gyn).
  for (i = 0; i < CONDITION_HINTS.length; i++) {
    if (CONDITION_HINTS[i][0].test(raw)) {
      s = specialtyByLabel(CONDITION_HINTS[i][1]);
      if (s) return { label: s[0], terms: s[1].split(',') };
    }
  }
  return fuzzySpecialty(t);
}

// Last resort (2026-10-25): a misspelt specialty word, one or two letters
// off. "dermotologist" found nothing (live audit). Each specialty offers its
// label and registry words of 6+ letters plus the person form ("cardiology"
// -> "cardiologist", "pediatrics" -> "pediatrician"); a typed word of 7+
// letters within two edits of one, and closer to it than to any other, wins.
var fuzzyWords = null;
function editDistance(a, b) {
  var prev = [], cur, i, j;
  for (j = 0; j <= b.length; j++) prev[j] = j;
  for (i = 1; i <= a.length; i++) {
    cur = [i];
    for (j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
function fuzzySpecialty(t) {
  if (!fuzzyWords) {
    fuzzyWords = [];
    SPECIALTIES.forEach(function (sp, k) {
      (qNorm(sp[0]) + ' ' + qNorm(sp[2])).split(' ').forEach(function (w) {
        if (w.length < 6 || GENERIC_QUERY.test(w)) return;
        fuzzyWords.push([w, k]);
        if (/ology$/.test(w)) fuzzyWords.push([w.replace(/ology$/, 'ologist'), k]);
        if (/ics$/.test(w)) fuzzyWords.push([w.replace(/ics$/, 'ician'), k]);
      });
    });
  }
  var best = null, bestD = 3, tie = false;
  t.split(' ').forEach(function (word) {
    // Generic words never count ("physician" is two edits from "physical"),
    // and a typo keeps its first letter.
    if (word.length < 7 || GENERIC_QUERY.test(word)) return;
    fuzzyWords.forEach(function (fw) {
      if (fw[0].charAt(0) !== word.charAt(0)) return;
      var d = editDistance(word, fw[0]);
      if (d < bestD) { best = fw[1]; bestD = d; tie = false; }
      else if (d === bestD && best !== fw[1]) tie = true;
    });
  });
  if (best === null || tie || bestD === 0) return null;
  var sp = SPECIALTIES[best];
  return { label: sp[0], terms: sp[1].split(','), fuzzy: true };
}

// Condition search across care types (2026-10-25): a condition rarely needs
// one kind of care. "Diabetes" searches its specialty as before and offers,
// under the results, the other care that goes with it: a dietitian, a
// diabetic eye exam, foot care, a pharmacy, supplies. Each entry is a
// specialty label ('s'), a door ('d') or a procedure ('p'); every one is
// checked to exist by scripts/test-patient-query.mjs.
var CONDITION_PATHS = [
  [/\bdiabet/, 'diabetes', [['s', 'Primary care / family doctor'], ['s', 'Nutrition & dietitian'], ['p', 'Eye exam'], ['s', 'Foot & ankle / podiatry'], ['d', 'Pharmacies'], ['d', 'Medical equipment & supplies']]],
  [/\b(blood pressure|hypertens|heart disease|heart failure|chest pain|palpitat)/, 'heart health', [['s', 'Primary care / family doctor'], ['p', 'Heart stress test'], ['p', 'Echocardiogram'], ['s', 'Nutrition & dietitian'], ['d', 'Pharmacies']]],
  [/\b(opioid|addiction|substance|alcohol\w*|detox|methadone|suboxone|sober)/, 'recovery', [['s', 'Mental health & counseling'], ['s', 'Primary care / family doctor'], ['d', 'Pharmacies'], ['d', 'Community & support services']]],
  [/\b(depress|anxi|ptsd|bipolar|panic)/, 'mental health', [['d', 'Mental health & addiction'], ['s', 'Primary care / family doctor'], ['d', 'Community & support services']]],
  [/\b(pregnan|prenatal|expecting a baby)/, 'pregnancy', [['s', 'Nutrition & dietitian'], ['d', 'Labs & imaging'], ['s', 'Pediatrics (children)'], ['s', 'Mental health & counseling']]],
  [/\b(cancer|tumou?r|chemo)/, 'cancer care', [['d', 'Labs & imaging'], ['p', 'Mammogram'], ['p', 'Colonoscopy'], ['d', 'Pharmacies'], ['d', 'Home & senior care'], ['s', 'Hospice & palliative care']]],
  [/\b(back pain|neck pain|sciatica)/, 'back pain', [['s', 'Physical & occupational therapy'], ['s', 'Chiropractic'], ['s', 'Orthopedics & sports injury'], ['p', 'Spine injection']]],
  [/\b(knee|hip|shoulder) pain/, 'joint pain', [['s', 'Physical & occupational therapy'], ['p', 'Joint injection'], ['s', 'Arthritis / rheumatology'], ['p', 'Knee replacement']]],
  [/\b(asthma|copd|emphysema|short of breath|breathing)/, 'breathing', [['s', 'Allergy & immunology'], ['p', 'Sleep study'], ['d', 'Pharmacies'], ['d', 'Medical equipment & supplies']]],
  [/\b(dementia|alzheimer|memory loss|memory)/, 'memory care', [['d', 'Home & senior care'], ['s', 'Care coordination & community health'], ['s', 'Hospice & palliative care'], ['d', 'Community & support services']]],
  // A bare "kidney" is the specialty's own name, not a condition.
  [/\b(dialysis|di[aá]lisis|ckd|esrd|kidneys|(kidney|renal) (disease|failure|stones?|infection|pain|problems?|trouble|transplant|cysts?|damage|function))/, 'kidney care', [['t', 'Dialysis centers'], ['d', 'Labs & imaging'], ['s', 'Nutrition & dietitian']]],
  [/\b(autism|autistic)/, 'autism', [['s', 'Speech & language therapy'], ['s', 'Physical & occupational therapy'], ['s', 'Pediatrics (children)'], ['s', 'Mental health & counseling']]],
  [/\b(stroke)/, 'stroke recovery', [['d', 'Therapy & rehab'], ['s', 'Speech & language therapy'], ['s', 'Heart / cardiology'], ['d', 'Home & senior care']]],
  [/\b(weight loss|obesity|overweight)/, 'weight', [['s', 'Primary care / family doctor'], ['s', 'Diabetes & hormones'], ['s', 'Mental health & counseling']]],
  [/\b(arthritis|lupus|gout)/, 'arthritis', [['s', 'Physical & occupational therapy'], ['p', 'Joint injection'], ['s', 'Orthopedics & sports injury']]]
];
// Every specialty, care group and procedure by name, whole. Choosing one of these is
// not telling us about a condition (2026-12-22): "Kidney / nephrology" and
// "Mental health & addiction" matched the words above.
var plainNames = null;
function isPlainName(text) {
  if (!plainNames) {
    plainNames = {};
    SPECIALTIES.forEach(function (x) { plainNames[qNorm(x[0])] = plainNames[qNorm(x[2])] = true; });
    DOOR_NAMES.concat(ProcedureFinder.PROCEDURES.map(function (p) { return p.label; }), TREATMENT_SITES.concat(SUPPORT_ROLES).map(function (x) { return x.name; })).forEach(function (x) { plainNames[qNorm(x)] = true; });
  }
  return plainNames[qNorm(text)] === true;
}
// Typed text -> {condition, items} or null. Items equal to the search itself
// are dropped.
function relatedFor(text, searched) {
  if (isPlainName(text)) return null;
  var raw = String(text || '').toLowerCase();
  for (var i = 0; i < CONDITION_PATHS.length; i++) {
    var c = CONDITION_PATHS[i];
    if (!c[0].test(raw)) continue;
    var items = c[2].filter(function (it) { return it[1] !== searched; });
    return items.length ? { condition: c[1], items: items } : null;
  }
  return null;
}

function newSearch() {
  var p = state.profile || {};
  return {
    mode: 'care',   // 'care' (a kind of care) or 'name' (a doctor or clinic by name, 2026-11-19)
    text: '', label: '', terms: [], door: null, procedure: null, related: null,
    first: '',      // a TREATMENT_SITES or SUPPORT_ROLES name: the patient asked for that group, so it leads (tierOf)
    guided: null,   // the guided search's answers, shown above its results (this page only)
    origin: null,   // {lat, lng, label, zip}: a typed address or the browser's location (this visit only)
    zip: /^\d{5}$/.test(String(p.zip || '')) ? p.zip : '',
    miles: DEFAULT_RADIUS,
    payer: p.insurance_payer || '',
    center: null, all: [], shown: RESULTS_PAGE,
    filters: { accepting: false, insurance: false, telehealth: false, verified: false, lowcost: false },
    sort: 'best', expanded: {}, loading: false, error: '', truncated: false, ran: false,
    suggested: {}, active: null, seq: 0
  };
}

/* ---------- where the patient starts (2026-10-25) -------------------------
   A ZIP, a street address or the browser's own location. An address is
   turned into coordinates by MapTiler's geocoder, called from the browser
   with the map's public key, so it never reaches ProviderPulse's servers or
   database; it lives in this tab's memory only (the user's choice: this visit
   only) and is never logged, cached or put in the URL. The one exception is a
   language change, which reloads the page (keepSearch). Distances are
   straight-line miles from that point. Only the ZIP (when the geocoder names
   one) goes on to insurance plans and the anonymous search counts. */
var GEO_BASE = 'https://api.maptiler.com/geocoding/';
function zipOfFeature(f) {
  if (!f) return '';
  if ((f.place_type || []).indexOf('postal_code') !== -1 && /^\d{5}/.test(f.text || '')) return String(f.text).slice(0, 5);
  var c = (f.context || []).filter(function (x) { return /^postal_code/.test(x.id || ''); })[0];
  return c && /^\d{5}/.test(c.text || '') ? String(c.text).slice(0, 5) : '';
}
function originOf(f) {
  return { lat: f.center[1], lng: f.center[0], label: String(f.place_name || f.text || '').replace(/, United States( of America)?$/, ''), zip: zipOfFeature(f) };
}
// Up to five US matches for typed text, or [] (never throws).
function geocodeAddress(text) {
  var q = String(text || '').trim().slice(0, 120);
  if (q.length < 3) return Promise.resolve([]);
  var url = GEO_BASE + encodeURIComponent(q) + '.json?key=' + MAPTILER_KEY + '&country=us&limit=5&language=en&autocomplete=true';
  return fetch(url, { signal: AbortSignal.timeout ? AbortSignal.timeout(6000) : undefined })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) { return ((d && d.features) || []).filter(function (f) { return f.center && f.center.length === 2; }).map(originOf); })
    .catch(function () { return []; });
}
// Whether a geocoder match is really the place typed (2026-10-25). The
// geocoder always offers something: the live audit typed "zzzz nowhere
// street" and got "County Street 2550, Caddo, OK", and the search moved there
// silently. A typed house number must be in the match, a typed ZIP must agree,
// and at least half of the other distinctive words (not street types,
// directions or states) must appear in it. A suggestion the patient picks
// skips this: they chose it.
var ADDR_SYNONYMS = { ave: 'avenue', av: 'avenue', st: 'street', rd: 'road', dr: 'drive', blvd: 'boulevard', ln: 'lane', hwy: 'highway',
  pkwy: 'parkway', ct: 'court', cir: 'circle', pl: 'place', ter: 'terrace', trl: 'trail', fwy: 'freeway', mt: 'mount', ft: 'fort', saint: 'st',
  w: 'west', e: 'east', n: 'north', s: 'south', ne: 'northeast', nw: 'northwest', se: 'southeast', sw: 'southwest' };
var ADDR_GENERIC = ('avenue street road drive boulevard lane highway parkway court circle place terrace trail freeway way loop ' +
  'west east north south northeast northwest southeast southwest suite ste unit apt usa us united states america the of').split(' ');
var US_STATES = ('al alabama ak alaska az arizona ar arkansas ca california co colorado ct connecticut de delaware dc district columbia fl florida ga georgia ' +
  'hi hawaii id idaho il illinois in indiana ia iowa ks kansas ky kentucky la louisiana me maine md maryland ma massachusetts mi michigan ' +
  'mn minnesota ms mississippi mo missouri mt montana ne nebraska nv nevada nh hampshire nj jersey nm mexico ny york nc carolina nd dakota ' +
  'oh ohio ok oklahoma or oregon pa pennsylvania ri rhode island sc sd tn tennessee tx texas ut utah vt vermont va virginia wa washington ' +
  'wv wi wisconsin wy wyoming new').split(' ');
function addrTokens(t) {
  return String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).map(function (w) { return ADDR_SYNONYMS[w] || w; });
}
function fitsQuery(q, o) {
  var qt = addrTokens(q), lt = addrTokens(o.label + ' ' + (o.zip || ''));
  var has = {}; lt.forEach(function (w) { has[w] = true; });
  var zip = (String(q).match(/\b\d{5}\b/) || [])[0];
  if (zip && o.zip && o.zip !== zip) return false;
  var nums = qt.filter(function (w) { return /^\d+$/.test(w) && w !== zip; });
  if (nums.length && !has[nums[0]]) return false;
  var words = qt.filter(function (w) { return !/^\d+$/.test(w) && w.length > 1 && ADDR_GENERIC.indexOf(w) === -1 && US_STATES.indexOf(w) === -1; });
  // "New York, NY": every word also names a state, so compare those words.
  if (!words.length) words = qt.filter(function (w) { return !/^\d+$/.test(w) && w.length > 1 && ADDR_GENERIC.indexOf(w) === -1; });
  if (!words.length) return !!(zip || nums.length);
  var hit = words.filter(function (w) { return has[w]; }).length;
  return hit * 2 >= words.length;
}
// The browser's location, named by reverse geocoding when possible.
function locateMe() {
  return new Promise(function (resolve, reject) {
    if (!navigator.geolocation) { reject(new Error('This browser cannot share your location. Type an address or ZIP instead.')); return; }
    navigator.geolocation.getCurrentPosition(function (pos) {
      var lat = pos.coords.latitude, lng = pos.coords.longitude;
      fetch(GEO_BASE + lng + ',' + lat + '.json?key=' + MAPTILER_KEY + '&language=en&limit=1', { signal: AbortSignal.timeout ? AbortSignal.timeout(6000) : undefined })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          var f = d && d.features && d.features[0];
          resolve({ lat: lat, lng: lng, label: 'Your location', zip: zipOfFeature(f) || (f && zipOfFeature({ context: f.context })) || '' });
        })
        .catch(function () { resolve({ lat: lat, lng: lng, label: 'Your location', zip: '' }); });
    }, function (err) {
      reject(new Error(err && err.code === 1 ? 'Location is turned off for this site. Type an address or ZIP instead.' : 'We could not get your location. Type an address or ZIP instead.'));
    }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
  });
}
function hasPlace(s) { return !!s.origin || /^\d{5}$/.test(String(s.zip || '')); }
// How the starting point reads in headings: "123 Main St", "your location", or the ZIP.
function placeWords(s) {
  if (s.origin) return s.origin.label === 'Your location' ? 'your location' : String(s.origin.label).split(',')[0];
  return s.zip;
}

// Name search (2026-11-19): a doctor or clinic by name, or a 10-digit NPI.
// The place is optional. With one, matches in the place's state are fetched
// beside matches from anywhere, and the list leads with the nearest; without
// one, matches nationwide. Both directory tables, through migration 050's
// name indexes. A name filter plus a map box timed out on clinics (live,
// 2026-11-19: 3.3s), while name alone answered in 0.3 to 0.5s and name plus
// state in 0.4s, so distance is worked out here, never asked of the box.
// A failed table makes the list partial, never "no one by that name".
var NAME_LIMIT = 1000;
function nameFetch(table, filter) {
  var url = SB_URL + '/rest/v1/' + table + '?' + filter + '&select=' + PROVIDER_ROW_SELECT + ',phone&limit=' + NAME_LIMIT;
  return fetch(url, { headers: { apikey: SB_KEY, Accept: 'application/json' }, signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (rows) { if (!Array.isArray(rows)) { var f = []; f.failed = true; return f; } return tagSrc(rows, table === 'clinics' ? 'clinic' : 'individual'); })
    .catch(function () { var f = []; f.failed = true; return f; });
}
// The two-letter state of a ZIP (census_acs_zcta), or null.
function zipState(zip) {
  if (!/^\d{5}$/.test(String(zip || ''))) return Promise.resolve(null);
  return fetch(SB_URL + '/rest/v1/census_acs_zcta?zip=eq.' + zip + '&select=state&limit=1', { headers: { apikey: SB_KEY, Accept: 'application/json' } })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) { var st = d && d[0] && d[0].state; return /^[A-Z]{2}$/.test(st || '') ? st : null; })
    .catch(function () { return null; });
}
// Anonymous product counters (UX plan 3.1, assets/track.js): names only.
// `npi`: the claimed listing the step was for (leadNpi), or nothing.
function track(kind, name, npi) { try { if (window.Track) { if (kind === 'view') window.Track.view('app'); else window.Track[kind]('app', name, npi); } } catch (e) { /* never breaks the app */ } }

function runNameSearch() {
  var s = state.search;
  var q = NameSearch.parse(s.text), again = takeRestored(s);
  if (q.error) { s.ran = true; s.error = q.error; paintFind(); return; }
  if (!again) track('step', 'search_run');
  var seq = ++s.seq;
  s.loading = true; s.error = ''; s.ran = true; s.shown = RESULTS_PAGE; s.active = null; s.expanded = {}; s.all = [];
  s.partial = false; s.truncated = false; s.dense = false; s.related = null; s.procedure = null; s.door = null; s.first = '';
  paintFind();
  s.held = null; s.waiting = false; listTouched = false; paintHeld(s);
  var claimed = claimedFor(s);
  var from = !hasPlace(s) ? Promise.resolve(null) : s.origin ? Promise.resolve({ lat: s.origin.lat, lng: s.origin.lng }) : locateZip(s.zip);
  Promise.all([from, q.npi || !hasPlace(s) ? null : zipState(s.zip)]).then(function (res) {
    if (seq !== s.seq) return;
    var c = res[0], st = res[1], f = NameSearch.filter(q), tables = ['provider_individuals', 'clinics'];
    s.center = c;
    var asks = [];
    tables.forEach(function (t) {
      asks.push(nameFetch(t, f));
      if (st) asks.push(nameFetch(t, f + '&state=eq.' + st));
    });
    return Promise.all(asks).then(function (sets) {
      if (seq !== s.seq) return;
      var byNpi = {}, failed = false, capped = false;
      sets.forEach(function (rows) {
        if (rows.failed) failed = true;
        if (rows.length >= NAME_LIMIT) capped = true;
        rows.forEach(function (row) {
          var r = NameSearch.rank(row.name, q);
          if (r < 0 || !row.npi) return;
          var lat = row.latitude != null ? +row.latitude : null, lng = row.longitude != null ? +row.longitude : null;
          var p = { npi: String(row.npi), name: displayName(row.name), specialty: row.primary_taxonomy || '', code: row.taxonomy_code || '', phone: fmtPhone(row.phone),
            address: titleCase(row.address), city: cityName(row.city), state: row.state, zip: row.zip,
            lat: lat, lng: lng, src: row._src, nameRank: r, sites: 1,
            miles: c && lat != null && lng != null ? milesBetween(c.lat, c.lng, lat, lng) : null };
          var cur = byNpi[p.npi];
          if (!cur || (p.miles != null && (cur.miles == null || p.miles < cur.miles))) byNpi[p.npi] = p;
        });
      });
      s.partial = failed; s.truncated = capped;
      var build = function (known) { return Object.keys(byNpi).map(function (npi) {
        var p = Object.assign({}, byNpi[npi]), reg = known[npi];
        if (reg) { p.registered = true; p.name = reg.name || p.name; p.phone = fmtPhone(reg.phone) || p.phone; p.accepting_new_patients = reg.accepting_new_patients;
          p.telehealth = reg.telehealth; p.payers = reg.payers || []; p.office_hours = reg.office_hours; p.bio = reg.bio; }
        return p;
      }); };
      return fillResults(s, seq, claimed, build, function () {
        s.loading = false;
        if (failed && !s.all.length) { s.error = 'Name search is unavailable right now. Please try again.'; paintFind(); return; }
        foldSearch();
        paintFind(true);
      }, function () {});
    });
  }).catch(function () {
    if (seq !== s.seq) return;
    s.loading = false; s.error = 'Name search is unavailable right now. Please try again.'; paintFind();
  });
}

/* ---------- claimed details after the results (2026-12-26) ------------------ */
// The list of claimed practices took 1.4 to 1.8 seconds and every first search
// waited for it, though most searches have none in them. Results now show without
// it; when it arrives the same rows are built again with it, so the final list is
// exactly the one that waiting gave. If it changes something while the person is
// pointing at, reading or using the list, a button offers it and nothing moves.

// Resolves once the claimed list, and the registry rows a care search needs for
// it, are in (or have failed). `.done` says so without waiting.
function claimedFor(s) {
  var job = Promise.resolve(loadRegistered()).then(function () { return s.mode === 'name' || s.procedure ? null : loadClaimedRegistry(s); }).then(function () { job.done = true; });
  return job;
}
// What cannot be answered without the claimed list: its own filters and sort.
function needsClaimed(s) {
  var f = s.filters || {};
  return !!(f.verified || f.accepting || f.insurance || f.telehealth || s.sort === 'verified');
}
// Fills s.all from build(claimed listings), then calls show(). Later, if the claimed
// list changes the answer, puts that in place or holds it. settled() runs last, once.
// An empty first answer waits: "none here" may not be true yet.
function fillResults(s, seq, claimed, build, show, settled) {
  function full() { s.waiting = false; s.all = build(registeredNpis); show(); settled(); }
  if (claimed.done) { full(); return; }
  var first = build({});
  if (needsClaimed(s) || !first.length) return claimed.then(function () { if (seq === s.seq) full(); });
  s.waiting = true; s.all = first;
  var before = resultsKey(first);
  show();
  return claimed.then(function () {
    if (seq !== s.seq) return;
    s.waiting = false;
    var all = build(registeredNpis);
    if (resultsKey(all) === before) paintPlanNote(s);
    else if (listInUse()) { s.held = { all: all }; paintHeld(s); paintPlanNote(s); }
    else { s.all = all; paintFind(); }
    settled(all.length);
  });
}
// Everything a card, its place in the list or its pin is made from.
var RESULT_KEYS = ['npi', 'name', 'specialty', 'code', 'phone', 'address', 'city', 'state', 'zip', 'lat', 'lng', 'miles', 'src', 'sites', 'registered', 'own', 'given'];
function resultsKey(all) { return JSON.stringify(all, RESULT_KEYS); }
var listTouched = false;   // since the last search was painted
function listInUse() {
  if (!findEls) return false;
  if (listTouched || /^(p|book|callback)$/.test(route().name)) return true;
  return [findEls.results, findEls.filters, findEls.map].some(function (el) { return el.matches(':hover') || el.contains(document.activeElement); });
}
// Put held details in place. Only ever on the person's own action.
function takeHeld(s) { if (s.held) { s.all = s.held.all; s.held = null; } paintHeld(s); }
function paintHeld(s) {
  if (!findEls) return;
  var old = findEls.view.querySelector('.held-more');
  if (old) old.parentNode.removeChild(old);
  if (!s.held) return;
  var n = s.held.all.filter(function (p) { return p.registered; }).length;
  findEls.view.appendChild(h('button', { class: 'held-more', type: 'button', onclick: function () { takeHeld(s); paintFind(); } },
    !n ? 'Show updated results' : 'Show details ' + n + (n === 1 ? ' practice' : ' practices') + ' here added'));
}

function runProviderSearch() {
  var s = state.search;
  if (s.mode === 'name') return runNameSearch();
  if (!s.terms.length) { s.error = 'Choose a specialty, or describe what you need.'; paintFind(); return; }
  if (!hasPlace(s)) { s.error = 'Enter a ZIP code or an address, or use your location.'; paintFind(); return; }
  // A search brought back after a language change is the same search: the first
  // run was counted and logged, so this one is not.
  s.again = takeRestored(s);
  if (!s.again) track('step', 'search_run');
  var seq = ++s.seq;
  // The previous answer goes now: a procedure list and a specialty list rank
  // by different fields, and the old rows were painted under the new kind.
  s.loading = true; s.error = ''; s.ran = true; s.shown = RESULTS_PAGE; s.active = null; s.expanded = {}; s.all = [];
  s.held = null; s.waiting = false; listTouched = false;
  paintFind(); paintHeld(s);
  loadRegistered();

  var from = s.origin ? Promise.resolve({ lat: s.origin.lat, lng: s.origin.lng }) : locateZip(s.zip);
  from.then(function (c) {
    if (seq !== s.seq) return;
    if (!c) { s.loading = false; s.all = []; s.center = null; s.error = 'We couldn\'t find ZIP ' + s.zip + '. Check it and try again.'; paintFind(); return; }
    s.center = c;
    var claimed = claimedFor(s);
    if (s.procedure) return runProcedureSearch(s, seq, claimed);
    return listingsNear(s).then(function (rows) {
      if (seq !== s.seq) return;
      s.truncated = !!rows.truncated;
      return fillResults(s, seq, claimed, function (known) { return buildResults(rows, s, known); }, function () {
      // Part of the directory did not answer: never present that as "none here".
      if (rows.failed && !s.all.length) { track('error', 'search_failed'); s.loading = false; s.error = 'Search is unavailable right now. Please try again, or try a smaller distance.'; paintFind(); return; }
      s.partial = !!rows.failed;
      if (s.partial) track('error', 'search_partial');
      s.dense = !!(rows.failed && rows.split);   // a busy area that ran out of time, not an outage
      s.loading = false;
      foldSearch();
      paintFind(true);
      }, function (n) { if (!s.error) logSearch(s, n); });
    });
  }).catch(function () {
    if (seq !== s.seq) return;
    s.loading = false; s.error = 'Search is unavailable right now. Please try again.'; paintFind();
  });
}

// Procedure search (2026-10-25): who near the patient billed traditional
// Medicare for this procedure in 2024 (cms_procedures_full, CMS's
// by-provider-and-service file), most first. The ZIPs are every ZCTA whose
// centre is inside the radius; rows load 10 ZIPs a request, four at a time,
// filtered to the procedure's codes, and each NPI is placed at its directory
// listing (else its ZIP's centre). A failed request marks the list partial,
// never short.
var PROC_SELECT = 'npi,entity_code,provider_name,first_name,credentials,specialty,address1,city,state,zip,hcpcs_cd,tot_benes,tot_srvcs';
function runProcedureSearch(s, seq, claimed) {
  var proc = s.procedure, c = s.center;
  return zipsNear(c, s.miles).then(function (zips) {
    if (seq !== s.seq) return;
    if (!zips) { s.loading = false; s.error = 'Search is unavailable right now. Please try again.'; paintFind(); return; }
    if (/^\d{5}$/.test(String(s.zip || '')) && !zips[s.zip] && !s.origin) zips[s.zip] = { lat: c.lat, lng: c.lng };
    var list = Object.keys(zips);
    return inBatches(list, 10, 4, function (g) {
      return tableQuery('cms_procedures_full', PROC_SELECT, 'zip=in.(' + g.join(',') + ')&hcpcs_cd=in.(' + proc.codes.join(',') + ')' +
        '&order=npi,hcpcs_cd,place_of_service,id');
    }).then(function (rows) {
      if (seq !== s.seq) return;
      var who = ProcedureFinder.summarize(rows);
      var npis = who.map(function (w) { return w.npi; });
      // Where each one practises, its code and phone: the directory listing.
      var sel = PROVIDER_ROW_SELECT + ',phone';
      return Promise.all([
        inBatches(npis, 80, 3, function (g) { return tableQuery('provider_individuals', sel, 'npi=in.(' + g.join(',') + ')'); }),
        inBatches(npis, 80, 3, function (g) { return tableQuery('clinics', sel, 'npi=in.(' + g.join(',') + ')'); })
      ]).then(function (dir) {
        if (seq !== s.seq) return;
        var at = {};
        tagSrc(dir[0], 'individual').concat(tagSrc(dir[1], 'clinic')).forEach(function (r) { if (!at[r.npi] && r.latitude && r.longitude) at[r.npi] = r; });
        var build = function (known) { return who.map(function (w) {
          var d = at[w.npi], z = zips[w.zip] || c;
          var lat = d ? +d.latitude : z.lat, lng = d ? +d.longitude : z.lng;
          var p = { npi: w.npi, name: displayName((d && d.name) || w.name) + (!d && !w.org && w.credentials ? ', ' + w.credentials : ''),
            specialty: (d && d.primary_taxonomy) || titleCase(w.specialty), code: (d && d.taxonomy_code) || '',
            phone: fmtPhone(d && d.phone), address: titleCase((d && d.address) || w.address), city: cityName((d && d.city) || w.city),
            state: (d && d.state) || w.state, zip: (d && d.zip) || w.zip, lat: lat, lng: lng, src: d ? d._src : (w.org ? 'clinic' : 'individual'),
            miles: milesBetween(c.lat, c.lng, lat, lng), sites: 1,
            volume: { services: w.services, patients: w.patients, codes: w.codes, specialty: titleCase(w.specialty) } };
          var reg = known[w.npi];
          if (reg) { p.registered = true; p.name = reg.name || p.name; p.accepting_new_patients = reg.accepting_new_patients; p.telehealth = reg.telehealth; p.payers = reg.payers || []; }
          return p;
        }); };
        s.truncated = false;
        s.partial = !!(rows.failed || dir[0].failed || dir[1].failed);
        s.dense = false;
        return fillResults(s, seq, claimed, build, function () {
        if (rows.failed && !s.all.length) { track('error', 'search_failed'); s.loading = false; s.error = 'Medicare\'s procedure records did not load. Please try again, or try a smaller distance.'; paintFind(); return; }
        s.loading = false;
        foldSearch();
        paintFind(true);
        }, function (n) { if (!s.error) logSearch(s, n); });
      });
    });
  });
}

function visibleResults() {
  var s = state.search, f = s.filters;
  var list = s.all.filter(function (p) {
    if (f.verified && !p.registered) return false;
    if (f.accepting && p.accepting_new_patients !== true) return false;
    if (f.insurance && p.takes_your_insurance !== true) return false;
    if (f.telehealth && p.telehealth !== true) return false;
    if (f.lowcost && !isLowCost(p)) return false;
    return true;
  });
  if (s.mode === 'name') {
    // Closest fit to the typed name first, then nearest, then those with no
    // known distance; one card per listing (no folding by address).
    list.sort(function (a, b) {
      if (s.sort === 'best' && a.nameRank !== b.nameRank) return a.nameRank - b.nameRank;
      if ((a.miles == null) !== (b.miles == null)) return a.miles == null ? 1 : -1;
      return (a.miles || 0) - (b.miles || 0) || String(a.name).localeCompare(String(b.name));
    });
    list.forEach(function (p) { p.here = []; });
    list.listings = list.length;
    return list;
  }
  return orderListings(list, s);
}

// Aggregate demand (migration 008) plus the ZIP backfill queue. Fire and forget:
// neither may slow or break a search.
// `n`: the full count, when claimed details joined after the first paint.
function logSearch(s, n) {
  if (s.again) return;
  // demand_log is written by patient-match, which needs an account; a guest's
  // search is not counted (the ZIP backfill below is public and still runs).
  // Only the ZIP ever leaves the browser: never the address or coordinates.
  if (!/^\d{5}$/.test(String(s.zip || ''))) return;
  if (state.session) api('/patient-match', { method: 'POST', body: { mode: 'log', zip: s.zip, taxonomies: [s.label], matched: n == null ? s.all.length : n } }).catch(function () {});
  fetch(FN + '/zip-enrich-request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ zip: s.zip }) }).catch(function () {});
}

/* ---------- find: view ---------------------------------------------------- */
var findEls = null;       // stable DOM for the mounted view
var findMap = { map: null, layer: null, ring: null, markers: {} };

function findView() {
  var s = state.search;
  var byName = s.mode === 'name';
  var fWhat = h('input', { type: 'search', list: byName ? null : 'specList', value: byName ? s.text : (s.text || s.label), autocomplete: 'off',
    placeholder: byName ? 'Doctor or clinic name, or NPI' : 'Specialty, condition or procedure',
    'aria-label': byName ? 'Doctor or clinic name, or NPI' : 'Specialty, condition or procedure' });
  // Find care or Find by name (2026-11-19). Switching keeps the place.
  function setMode(m) {
    if (s.mode === m) return;
    pillFrom = pillBox(modeTabs);
    s.mode = m; s.guided = null; s.text = ''; s.label = ''; s.terms = []; s.door = null; s.first = ''; s.procedure = null; s.related = null;
    s.all = []; s.ran = false; s.error = ''; s.center = null;
    unmountFind(); render();
    if (findEls) findEls.what.focus();
  }
  var modeTabs = h('div', { class: 'mode-tabs', role: 'tablist', 'aria-label': 'Search by' },
    h('button', { type: 'button', role: 'tab', class: 'mode-tab' + (byName ? '' : ' on'), 'aria-selected': byName ? 'false' : 'true', onclick: function () { setMode('care'); } }, 'Find care'),
    h('button', { type: 'button', role: 'tab', class: 'mode-tab' + (byName ? ' on' : ''), 'aria-selected': byName ? 'true' : 'false', onclick: function () { setMode('name'); } }, 'Find a doctor or clinic by name'),
    h('span', { class: 'mode-pill', 'aria-hidden': 'true' }));
  modeTabs.classList.add('has-pill');
  requestAnimationFrame(function () { if (modeTabs.isConnected) { placePill(modeTabs, true); watchTabs(modeTabs); } });
  var dl = h('datalist', { id: 'specList' }, SPECIALTIES.map(function (x) { return h('option', { value: x[0] }); }));
  var fZip = h('input', { id: 'nearIn', value: s.origin ? s.origin.label : s.zip, maxlength: '120', autocomplete: 'off', placeholder: 'ZIP, address or my location',
    'aria-label': 'ZIP code or address', role: 'combobox', 'aria-autocomplete': 'list', 'aria-controls': 'nearList', 'aria-expanded': 'false' });
  var nearList = h('div', { class: 'near-list', id: 'nearList', role: 'listbox', hidden: true });
  var nearSeq = 0, nearTimer = null;
  function closeNear() { nearList.hidden = true; fZip.setAttribute('aria-expanded', 'false'); clear(nearList); }
  function useOrigin(o) {
    s.origin = o; fZip.value = o.label; closeNear();
    // The ZIP the geocoder names, for insurance plans and the anonymous
    // counts; none means none, never the previous ZIP.
    s.zip = o.zip || '';
    if (o.zip) loadPayers(o.zip).then(paintPayers);
  }
  // Suggestions as an address is typed (not for a bare ZIP).
  fZip.addEventListener('input', function () {
    var v = fZip.value.trim();
    if (s.origin && v !== s.origin.label) s.origin = null;
    clearTimeout(nearTimer);
    if (/^\d{0,5}$/.test(v) || v.length < 4) { closeNear(); return; }
    var mine = ++nearSeq;
    nearTimer = setTimeout(function () { suggestNear(v, mine); }, 300);
  });
  function suggestNear(v, mine) {
    return geocodeAddress(v).then(function (list) {
      if (mine !== nearSeq) return;
      clear(nearList);
      if (!list.length) { closeNear(); return; }
      list.forEach(function (o) {
        nearList.appendChild(h('button', { type: 'button', role: 'option', class: 'near-opt', onclick: function () { useOrigin(o); } }, o.label));
      });
      nearList.hidden = false; fZip.setAttribute('aria-expanded', 'true');
    });
  }
  fZip.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeNear(); });
  fZip.addEventListener('blur', function () { setTimeout(closeNear, 200); });
  var locBtn = h('button', { class: 'near-me', type: 'button', 'aria-label': 'Use my current location', title: 'Use my current location', onclick: function () {
    locBtn.disabled = true; locBtn.textContent = '…';
    locateMe().then(function (o) {
      useOrigin(o);
      if (s.terms.length) submit(); else toast('Using your location. Pick a kind of care or type what you need.');
    }).catch(function (e) { toast(e.message, true); })
      .then(function () { locBtn.disabled = false; locBtn.textContent = ''; });
  } });
  var fMiles = h('select', { 'aria-label': 'Distance' }, RADIUS_CHOICES.map(function (m) {
    return h('option', { value: String(m), selected: m === s.miles }, 'Within ' + m + ' mi');
  }));
  var fPayer = h('select', { 'aria-label': 'Insurance' }, h('option', { value: '' }, 'Any insurance'));
  var payerList = [];
  function paintPayers(list) {
    clear(fPayer);
    fPayer.appendChild(h('option', { value: '' }, 'Any insurance'));
    var names = list.map(function (x) { return x.name; });
    if (s.payer && names.indexOf(s.payer) === -1) names.unshift(s.payer);
    if (list !== payerList) payerList = list;
    names.forEach(function (n) { fPayer.appendChild(h('option', { value: n, selected: n === s.payer }, n)); });
  }
  loadPayers(s.zip).then(paintPayers);
  fZip.addEventListener('change', function () {
    var z = fZip.value.trim();
    if (/^\d{5}$/.test(z)) loadPayers(z).then(paintPayers);
  });

  // The Near box holds a ZIP, the address picked from the suggestions, or text
  // to geocode now (its first match).
  function resolveNear() {
    var v = fZip.value.trim();
    if (/^\d{5}$/.test(v)) { s.zip = v; s.origin = null; return Promise.resolve(true); }
    if (s.origin && v === s.origin.label) return Promise.resolve(true);
    if (!v) { s.origin = null; s.zip = ''; return Promise.resolve(true); }
    // Digits alone are a mistyped ZIP, never an address: "1234" once searched
    // around a street number in Virginia.
    if (/^[\d\s-]+$/.test(v)) { s.origin = null; s.ran = true; s.error = '"' + v + '" is not a ZIP code. Enter 5 digits, or a street address.'; paintFind(); return Promise.resolve(false); }
    return geocodeAddress(v).then(function (list) {
      var fit = list.filter(function (o) { return fitsQuery(v, o); });
      if (!fit.length) {
        s.origin = null; s.ran = true;
        s.error = list.length ? 'We couldn\'t find "' + v + '" exactly. Pick a match from the list under the box, check the address, or enter a 5-digit ZIP.'
          : 'We couldn\'t find "' + v + '". Check the address, or enter a 5-digit ZIP.';
        paintFind();
        return false;
      }
      useOrigin(fit[0]); return true;
    });
  }
  var whatMsg = h('p', { class: 'what-msg', id: 'whatMsg', role: 'alert' });
  fWhat.setAttribute('aria-describedby', 'whatMsg');
  function needWhat(on) {
    whatMsg.textContent = on ? 'Tell us what you need, such as a dentist, back pain or an MRI.' : '';
    fWhat.setAttribute('aria-invalid', String(on));
  }
  fWhat.addEventListener('input', function () { needWhat(false); });
  function submit(e) {
    if (e) e.preventDefault();
    closeNear(); needWhat(false);
    return resolveNear().then(function (ok) { if (ok) go(); });
  }
  function go() {
    s.miles = parseInt(fMiles.value, 10) || DEFAULT_RADIUS;
    s.payer = fPayer.value;
    var text = fWhat.value.trim();
    s.guided = fromGuide; fromGuide = null;
    if (s.guided) s.related = null;
    if (s.mode === 'name') { s.text = text; runNameSearch(); return; }
    if (!text && s.terms.length) { runProviderSearch(); return; }
    // An empty box is a question we have not asked yet, not a reason to sign in (2026-12-28).
    if (!text) { needWhat(true); fWhat.focus(); return; }
    var hit = resolveQuery(text);
    if (!hit) { state.askDraft = text; location.hash = '#/ask'; return; }
    if (hit.door === DOOR_DOCTORS) { location.hash = '#/specialties'; return; }
    // The box already holds our own name for the last search (a new distance,
    // or Search pressed again): still the condition the patient typed.
    var again = text === s.text && s.ran;
    s.text = hit.text || hit.label; fWhat.value = s.text; s.first = hit.first || '';
    s.label = hit.label; s.terms = hit.terms; s.door = hit.door || null; s.procedure = hit.procedure || null; s.suggested = {};
    if (!again) s.related = relatedFor(text, s.text);
    s.filters.lowcost = !!hit.lowcost;
    runProviderSearch();
  }
  // Guided search (guided-search.js): put its answers in this form and press
  // Search, so the results are exactly what the form gives.
  var fromGuide = null;
  function fill(a) {
    fWhat.value = a.care;
    if (a.origin) useOrigin(a.origin);
    else { s.origin = null; fZip.value = a.zip; loadPayers(a.zip).then(paintPayers); }
    s.payer = a.payer; paintPayers(payerList);
    fMiles.value = String(a.miles);
    fromGuide = a;
    return submit();
  }
  // The homepage's search box: the same words in this form, then Search is pressed.
  function typed(what, near) {
    fWhat.value = what; s.origin = null; fZip.value = near;
    if (/^\d{5}$/.test(near)) loadPayers(near).then(paintPayers);
    return submit().then(function () {
      // An address with no exact match: the message says to pick from the list under
      // the box, which only typing opens, so open it here.
      if (s.error && !s.origin && /[a-z]/i.test(near)) { fZip.focus(); return suggestNear(near, ++nearSeq); }
    });
  }
  // Changing distance or insurance re-runs a search that already has a subject.
  fMiles.addEventListener('change', function () { if (s.terms.length) submit(); });
  fPayer.addEventListener('change', function () {
    s.payer = fPayer.value;
    if (s.all.length) { takeHeld(s); rescorePayer(); paintFind(); }
  });

  var form = h('form', { class: 'sbar', onsubmit: submit },
    h('label', { class: 'sfield what' }, h('span', { class: 'slbl' }, byName ? 'Name or NPI' : 'What do you need?'), fWhat, byName ? null : dl),
    whatMsg,
    h('div', { class: 'sfield zip' }, h('label', { class: 'slbl', for: 'nearIn' }, 'Near'), h('div', { class: 'near-row' }, fZip, locBtn), nearList),
    byName ? null : h('label', { class: 'sfield miles' }, h('span', { class: 'slbl' }, 'Distance'), fMiles),
    h('label', { class: 'sfield payer' }, h('span', { class: 'slbl' }, 'Insurance'), fPayer),
    h('button', { class: 'sgo', type: 'submit' }, 'Search'));

  var helper = h('button', { class: 'ask-link', type: 'button', onclick: function () { state.askDraft = fWhat.value.trim(); location.hash = '#/ask'; } },
    'Not sure who to see? Describe it and we\'ll pick the specialty');

  var guideBtn = h('button', { class: 'gd-open', type: 'button', onclick: function () { showGuide(guide.start); } }, 'Help me search');
  var help = byName ? null : h('div', { class: 'find-help' }, guideBtn, helper);
  var answers = h('div', { class: 'gd-answers', hidden: true });

  var filters = h('div', { class: 'fbar' });
  var results = h('div', { class: 'results', id: 'results' });
  var mapEl = h('div', { id: 'findMap' });
  var toggle = h('button', { class: 'map-toggle', type: 'button', onclick: function () {
    var on = body.classList.toggle('show-map');
    toggle.textContent = on ? 'List' : 'Map';
    // On the map the toggle floats; in the list it sits in the count row.
    if (on) body.appendChild(toggle); else paintFind();
    // The map was laid out while hidden (zero size), so re-measure it and
    // re-fit to the search radius, or it opens zoomed to nothing.
    if (on && findMap.map) setTimeout(function () {
      findMap.map.invalidateSize(); paintMarkers(visibleResults(), true);
      body.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }, 50);
  } }, 'Map');
  var mapKey = h('div', { class: 'map-key', 'aria-hidden': 'true' },
    h('span', { class: 'k place' }), 'Places (clinics, pharmacies)', h('span', { class: 'k person' }), 'Clinicians');
  var body = h('div', { class: 'find-body' }, results, h('div', { class: 'mapwrap' }, mapEl, mapKey), toggle);

  // Phones: after a search the form folds into one line ("Dental · 76117 ·
  // 10 mi") that opens it again; folded, the first result shows without
  // scrolling (the form and chips took two thirds of the screen, live audit).
  var sumText = h('span', { class: 'sum-text' });
  var summary = h('button', { class: 'sbar-sum', type: 'button', 'aria-label': 'Edit search', onclick: function () {
    top.classList.remove('folded'); fWhat.focus();
  } }, h('span', { class: 'sum-icon', 'aria-hidden': 'true' }), sumText, h('span', { class: 'sum-edit' }, 'Edit'));
  var top = h('div', { class: 'find-top' }, summary, modeTabs, form, help, answers, filters);
  // Computers: the help buttons share the tabs' row, so results start higher.
  // Moved in the page, not only on screen, so Tab follows what you see.
  function placeHelp() { if (help) top.insertBefore(help, wideScreen() ? form : answers); }
  placeHelp();
  findEls = { placeHelp: placeHelp, fill: fill, typed: typed, setMode: setMode, answers: answers, filters: filters, results: results, map: mapEl, what: fWhat, zip: fZip, miles: fMiles, payer: fPayer, resolveNear: resolveNear, toggle: toggle, body: body, top: top, sumText: sumText };
  var view = h('section', { class: 'find' }, top, body);
  findEls.view = view;
  setTimeout(function () { mountMap(); paintFind(true); }, 0);
  return view;
}

// The width at which find.css puts the list beside the map.
var WIDE = window.matchMedia ? window.matchMedia('(min-width: 901px)') : null;
function wideScreen() { return !!(WIDE && WIDE.matches); }
if (WIDE && WIDE.addEventListener) WIDE.addEventListener('change', function () { if (findEls) { findEls.placeHelp(); paintFind(); } });

// A search for a kind of place or role by name is headed with that name, never with the
// specialty it is filed under: "iron infusion" once opened a page headed "Cancer
// care / oncology". The specialty's other listings follow, counted as related.
function siteHeading(s, list, floor) {
  var sites = 0;
  list.forEach(function (g) { [g].concat(g.here || []).forEach(function (p) { if (inNamedGroup(p.code, s.label, s.first)) sites++; }); });
  var rest = list.listings - sites, near = ' within ' + s.miles + ' mi of ' + placeWords(s);
  // With part of the directory unread, "none" would be a guess: leave it out.
  return [h('b', {}, s.first), ' · ', h('span', {}, (sites ? (floor ? 'at least ' : '') + sites.toLocaleString() : floor ? '' : 'none listed') + near),
    rest > 0 ? h('span', {}, ' · ', h('span', {}, (floor ? 'at least ' : '') + rest.toLocaleString() + ' related listing' + (rest === 1 ? '' : 's'))) : null];
}

function foldSearch() {
  if (!findEls) return;
  var s = state.search;
  findEls.sumText.textContent = s.mode === 'name' ? ['Name: ' + s.text, hasPlace(s) ? 'near ' + placeWords(s) : 'anywhere'].join(' · ')
    : [(s.first && s.text) || s.label || 'Providers', placeWords(s), s.miles + ' mi', s.payer || null].filter(Boolean).join(' · ');
  findEls.top.classList.add('folded');
}

// The guided answers above the results, each with its own Edit button. Painted
// only when an answer changes, so a drive-time repaint never takes the focus.
function paintAnswers() {
  var box = findEls.answers, s = state.search, a = s.guided;
  if (a) {
    // Distance and insurance can also change from the page itself.
    a.miles = s.miles;
    if (a.payer !== s.payer) { a.payer = s.payer; a.plan = ''; }
  }
  var key = a ? JSON.stringify(GuidedSearch.rows(a)) : '';
  if (box._key === key) return;
  box._key = key; clear(box); box.hidden = !a;
  findEls.top.classList.toggle('guided', !!a);
  if (!a) return;
  box.appendChild(h('h2', { class: 'gd-atitle', tabindex: '-1' }, 'Your answers'));
  box.appendChild(h('ul', { class: 'gd-alist' }, GuidedSearch.rows(a).map(function (r) {
    return h('li', {}, h('span', { class: 'gd-q' }, r[1]), h('span', { class: 'gd-a' }, r[2]),
      h('button', { class: 'gd-edit', type: 'button', 'aria-label': r[3], onclick: function () { showGuide(function () { guide.edit(r[0], s.guided); }); } }, 'Edit'));
  })));
  if (a.plan === 'none') box.appendChild(h('p', { class: 'gd-note' }, 'We do not know what these practices charge. Ask about the cost when you call.'));
  box.appendChild(h('button', { class: 'gd-form', type: 'button', onclick: function () { findEls.top.classList.remove('folded', 'guided'); findEls.what.focus(); } }, 'Use the search form instead'));
}

function rescorePayer() {
  var want = String(state.search.payer || '').trim().toLowerCase();
  state.search.all.forEach(function (p) {
    delete p.takes_your_insurance;
    if (want && p.registered && p.payers && p.payers.length) {
      p.takes_your_insurance = p.payers.some(function (x) { return String(x).trim().toLowerCase() === want; });
    }
  });
}

function chip(label, on, onclick) {
  return h('button', { class: 'fchip' + (on ? ' on' : ''), type: 'button', 'aria-pressed': on ? 'true' : 'false', onclick: onclick }, label);
}

function paintFind(refit) {
  if (!findEls) return;
  var s = state.search, f = s.filters;
  if (bringingBack && s.ran && !s.loading) {   // the listing left open can show again
    bringingBack = false;
    if (/^(p|book|callback)$/.test(route().name)) setTimeout(render, 0);
  }
  var list = visibleResults();
  paintAnswers();

  // filters
  clear(findEls.filters);
  function toggle(k) { return function () { takeHeld(s); f[k] = !f[k]; s.shown = RESULTS_PAGE; paintFind(); }; }
  var sort = h('select', { class: 'fsort', 'aria-label': 'Sort results', onchange: function (e) { takeHeld(s); s.sort = e.target.value; paintFind(); } },
    h('option', { value: 'best', selected: s.sort === 'best' }, s.procedure ? 'Most procedures' : 'Best match'),
    h('option', { value: 'near', selected: s.sort === 'near' }, 'Nearest first'),
    s.all.some(function (p) { return p.registered; }) ? h('option', { value: 'verified', selected: s.sort === 'verified' }, 'Verified first') : null);
  // These filters read what claimed listings say about themselves, so they
  // only appear when this search found some (each with how many it keeps).
  // Shown on every search, "Accepting new patients" hid all 8,376 primary
  // care results in 76117 (live audit, 2026-10-24).
  var claimed = s.all.filter(function (p) { return p.registered; });
  // Low cost (2026-10-25): FQHCs, community, migrant and rural health clinics,
  // health departments and charities, from the reviewed care-type table. Shown
  // only when this search found some.
  var cheap = s.all.filter(isLowCost).length;
  var chips = [];
  if (cheap || f.lowcost) chips.push(chip('Low-cost clinics (' + cheap + ')', f.lowcost, toggle('lowcost')));
  if (claimed.length || f.accepting || f.insurance || f.telehealth || f.verified) {
    var n = function (test) { return ' (' + claimed.filter(test).length + ')'; };
    chips.push(
      chip('Accepting new patients' + n(function (p) { return p.accepting_new_patients === true; }), f.accepting, toggle('accepting')),
      chip((s.payer ? planWords(s.payer).takes : 'Takes my insurance') + n(function (p) { return p.takes_your_insurance === true; }), f.insurance, toggle('insurance')),
      chip('Telehealth' + n(function (p) { return p.telehealth === true; }), f.telehealth, toggle('telehealth')),
      chip('✓ ' + TRUST.claimed.label + ' (' + claimed.length + ')', f.verified, toggle('verified')));
  }
  if (chips.length) findEls.filters.appendChild(h('div', { class: 'fchips' }, chips));
  // Insurance honesty (UX plan 2.3): the plan filter only knows what
  // practices told us, so say so whenever a plan is chosen.
  var told = claimed.filter(function (p) { return (p.payers || []).length; }).length;
  if (s.payer && s.all.length && !s.loading && !told && !f.insurance) {
    // Said only when the claimed listings did load: a failed read is not "none".
    findEls.filters.appendChild(h('p', { class: 'ins-note' }, planNote(s)));
  } else if (s.payer && (claimed.length || f.insurance)) {
    findEls.filters.appendChild(h('p', { class: 'ins-note' },
      (f.insurance ? 'Showing only' : '"' + planWords(s.payer).takes + '" covers only') + ' practices that told us their plans (' + told + ' of ' +
      s.all.length.toLocaleString() + ' here). Most listings have not, so a practice without the badge may still ' + planWords(s.payer).may + '. Call to confirm.'));
  }
  // Phones: the sort menu sits in the filter bar. Computers: beside the count.
  if (s.all.length && !s.loading && !wideScreen()) findEls.filters.appendChild(sort);

  // results
  var r = findEls.results;
  clear(r);
  if (s.loading) {
    r.appendChild(h('h2', { class: 'rhead' }, h('span', { class: 'spin' }), s.mode === 'name' ? 'Looking up "' + s.text + '"…'
      : 'Searching ' + (s.first || s.label || 'providers') + ' within ' + s.miles + ' mi of ' + placeWords(s) + '…'));
    s._reveal = true;   // the first paint of these results hands off from the skeleton
    for (var i = 0; i < 5; i++) r.appendChild(h('div', { class: 'res skel' }, h('div', { class: 'sk', style: 'width:52%' }), h('div', { class: 'sk', style: 'width:34%' }), h('div', { class: 'sk', style: 'width:70%' })));
  } else if (s.error) {
    r.appendChild(h('div', { class: 'empty' }, h('h3', {}, 'Let\'s fix the search'), h('p', {}, s.error)));
  } else if (!s.ran) {
    r.appendChild(startEl());
  } else {
    var filtered = list.listings !== s.all.length;
    // A table that failed or hit the row cap makes the count a floor: say
    // "at least". A partial search once read "660" where the full one had 4,289.
    var floor = s.partial || s.truncated;
    r.appendChild(s.mode === 'name' ? h('h2', { class: 'rhead' },
      h('b', {}, (floor ? 'At least ' : '') + list.listings.toLocaleString() + ' match' + (list.listings === 1 ? '' : 'es') + ' for "' + s.text + '"'),
      hasPlace(s) ? ', nearest to ' + placeWords(s) + ' first' : ' nationwide',
      filtered ? h('span', { class: 'muted' }, ' · ' + (s.all.length - list.listings) + ' hidden by filters') : null) : h('h2', { class: 'rhead' },
      s.first ? siteHeading(s, list, floor) : [s.procedure ? h('b', {}, (floor ? 'At least ' : '') + list.listings.toLocaleString() + ' billed Medicare for ' + s.procedure.label.toLowerCase())
        : h('b', {}, (floor ? 'At least ' : '') + list.listings.toLocaleString() + ' ' + (s.label || 'providers')),
      ' within ' + s.miles + ' mi of ' + placeWords(s)],
      filtered ? h('span', { class: 'muted' }, ' · ' + (s.all.length - list.listings) + ' hidden by filters') : null));
    var head = r.firstChild, words = h('span', { class: 'rtext' });
    while (head.firstChild) words.appendChild(head.firstChild);
    head.appendChild(words);
    if (s.all.length && wideScreen()) head.appendChild(sort);
    // Phones: the Map/List toggle rides in the pinned count row (find.css).
    if (!findEls.body.classList.contains('show-map')) r.firstChild.appendChild(findEls.toggle);
    var hdr = $('#hdr');
    if (hdr) document.documentElement.style.setProperty('--hdr-h', hdr.offsetHeight + 'px');
    if (s.partial) r.appendChild(h('div', { class: 'note' }, s.dense
      ? 'This area has more listings than we could load in a few seconds, so some are missing. A shorter distance loads all of them. '
      : 'Part of the directory did not answer in time, so this list is missing some providers. ',
      h('button', { class: 'linkbtn', type: 'button', onclick: function () { runProviderSearch(); } }, 'Try again')));
    else if (s.truncated && s.mode === 'name') r.appendChild(h('div', { class: 'note' }, 'Many listings share this name, so these are the first we found. Add a first name, a city word or a ZIP to narrow it.'));
    else if (s.truncated) r.appendChild(h('div', { class: 'note' }, 'This area has more listings than we can show at once, so these are a sample. Try a shorter distance.'));
    if (s.procedure) r.appendChild(procedureNote(s));
    if (s.door === 'Emergency rooms & hospitals' || s.door === 'Rides & transport') r.appendChild(h('div', { class: 'note urgent' },
      h('b', {}, 'In an emergency, call 911.'), s.door === 'Emergency rooms & hospitals' ? ' The registry does not say which hospitals have an emergency room, so call ahead if you can.' : ''));
    if (!list.length && s.mode === 'name') {
      r.appendChild(h('div', { class: 'empty' }, h('h3', {}, s.all.length ? 'No matches with these filters' : 'No one listed by that name'),
        h('p', {}, s.all.length ? 'Try turning some filters off.' : 'Check the spelling, try the last name alone, or search by the clinic\'s name. The directory lists names as registered with NPPES, the national provider registry.')));
    } else if (!list.length) {
      r.appendChild(h('div', { class: 'empty' },
        h('h3', {}, s.all.length ? 'No matches with these filters' : s.procedure ? 'No one within ' + s.miles + ' miles billed Medicare for this in 2024'
          : 'No ' + (s.first || s.label || 'providers') + ' within ' + s.miles + ' miles'),
        h('p', {}, s.all.length && f.lowcost ? 'None of these is a low-cost clinic (an FQHC, community or rural health clinic, or health department). Try a wider distance, or turn off Low-cost clinics.'
          : s.all.length ? 'Filters like "Accepting new patients" only apply to practices verified on ProviderPulse. Try turning some off.'
          : 'Try a wider distance or a nearby ZIP.'),
        !s.all.length && s.miles < 50 ? h('button', { class: 'act primary', type: 'button', onclick: function () {
          s.miles = RADIUS_CHOICES.filter(function (m) { return m > s.miles; })[0] || 50; runProviderSearch();
        } }, 'Search within ' + (RADIUS_CHOICES.filter(function (m) { return m > s.miles; })[0] || 50) + ' miles') : null));
    }
    // Skeleton handoff (2026-12-16): on the first paint after loading, a
    // shimmer sweeps over the first cards and leaves the content behind, so
    // the skeleton turns into the results instead of being swapped out.
    // Later repaints (drive times, filters) never replay it.
    var reveal = s._reveal; s._reveal = false;
    var addRelated = function () { if (s.related) r.appendChild(relatedEl(s)); };
    list.slice(0, s.shown).forEach(function (p, i) {
      var card = resultCard(p, i + 1);
      if (reveal && i < REVEAL_CARDS) { card.classList.add('reveal'); card.style.setProperty('--i', i); }
      r.appendChild(card);
      if (i === RELATED_AFTER - 1) addRelated();
    });
    if (Math.min(list.length, s.shown) < RELATED_AFTER) addRelated();
    loadDrive(list.slice(0, s.shown), s.zip, function () { if (state.search === s) paintFind(); });
    if (list.length > s.shown) {
      r.appendChild(h('button', { class: 'more', type: 'button', onclick: function () { takeHeld(s); s.shown += RESULTS_PAGE; paintFind(); } },
        'Show ' + Math.min(RESULTS_PAGE, list.length - s.shown) + ' more of ' + (list.length - s.shown).toLocaleString()));
    }
  }
  paintMarkers(list, refit);
}

// What we can say about plans when no claimed practice is on the list. Every version
// is about as long, so the one that replaces "Checking" moves nothing.
function planNote(s) {
  return (s.waiting ? 'Checking which of these practices told us their plans.'
    : s.held ? 'Some practices here added details. Show them to see any plans.'
    : registeredFailed ? 'We could not load which plans practices take.'
    : 'No practice in these results has told us its plans.') + ' Call to confirm they ' + planWords(s.payer).may + '.';
}
function paintPlanNote(s) {
  var note = findEls && findEls.filters.querySelector('.ins-note');
  if (note && s.payer) note.textContent = planNote(s);
}

var REVEAL_CARDS = 6;
var RELATED_AFTER = 3;   // the related care strip follows this many results (2026-12-22)

// Tab pill glide (2026-12-17): the highlight behind Find care / Find by name
// slides to the picked tab, front edge first and the back edge catching up.
// The view is rebuilt on a switch, so the old tab's box is kept in pillFrom
// and the new pill starts there. Under reduced motion tokens.css cuts the
// transition, so it simply lands.
var pillFrom = null;
function pillBox(wrap) {
  var on = wrap && wrap.querySelector('.mode-tab.on');
  if (!on || !wrap.isConnected) return null;
  return { l: on.offsetLeft, r: wrap.clientWidth - on.offsetLeft - on.offsetWidth, t: on.offsetTop, h: on.offsetHeight };
}
function placePill(wrap, glide) {
  var pill = wrap.querySelector('.mode-pill'), to = pillBox(wrap);
  if (!pill || !to) return;
  pill._at = JSON.stringify(to);
  var from = glide ? pillFrom : null;
  pillFrom = null;
  function set(b) { pill.style.left = b.l + 'px'; pill.style.right = b.r + 'px'; pill.style.top = b.t + 'px'; pill.style.height = b.h + 'px'; }
  pill.style.transition = 'none';
  if (!from) { set(to); return; }
  set(from);
  void pill.offsetWidth;
  var lead = 'cubic-bezier(.2,.8,.2,1)', trail = 'cubic-bezier(.4,0,.2,1)';
  var rightward = to.l > from.l;
  pill.style.transition = (rightward ? 'right 200ms ' + lead + ', left 340ms ' + trail + ' 50ms'
    : 'left 200ms ' + lead + ', right 340ms ' + trail + ' 50ms') + ', top 260ms ' + trail + ', height 260ms ' + trail;
  set(to);
}
// A resize, a late web font or the Spanish words can change the tabs' size: measure
// again and put the pill back, no glide. A pill already heading for the right box is
// left alone, so its glide finishes.
function repinPill() {
  var w = document.querySelector('.mode-tabs.has-pill'), pill = w && w.querySelector('.mode-pill');
  if (pill && pill._at !== JSON.stringify(pillBox(w))) placePill(w, false);
}
// i18n.js translates after the first paint, and once the fonts were in nothing measured
// the tabs again: the pill kept the English width (live site, 2026-12-28). So the tabs
// themselves are watched, whatever changes them.
var tabWatch = null;
function watchTabs(wrap) {
  if (typeof ResizeObserver !== 'function') return;
  if (tabWatch) tabWatch.disconnect();
  tabWatch = new ResizeObserver(repinPill);
  [wrap].concat([].slice.call(wrap.querySelectorAll('.mode-tab'))).forEach(function (e) { tabWatch.observe(e); });
}
window.addEventListener('resize', repinPill);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(repinPill);

// One line under each door on the start screen.
var DOOR_BLURB = {
  'Doctors & clinics': 'Family doctors and every specialty',
  'Urgent care': 'Walk-in care for things that can\'t wait',
  'Emergency rooms & hospitals': 'In an emergency, call 911',
  'Pharmacies': 'Prescriptions, vaccines, refills',
  'Labs & imaging': 'Blood tests, X-rays, MRI, mammograms',
  'Mental health & addiction': 'Counseling, psychiatry, recovery',
  'Dental': 'Dentists and dental clinics',
  'Therapy & rehab': 'Physical, speech and occupational therapy',
  'Home & senior care': 'Home health, hospice, nursing homes',
  'Medical equipment & supplies': 'Wheelchairs, CPAP, oxygen, glasses',
  'Rides & transport': 'Rides to appointments, ambulances',
  'Community & support services': 'Meals, case management, day programs',
  'Surgery & procedure centers': 'Scheduled surgery and scopes'
};
// Treatment places from the related care strip: what typing their name does.
function pickSite(name) {
  var site = treatmentSiteTyped(name);
  for (var k = 0; k < SPECIALTIES.length; k++) if (SPECIALTIES[k][0] === site.label) pickSpecialty(k, true, false, site.name);
}
// A procedure picked from the related-care strip.
function pickProcedure(label) {
  var proc = null;
  ProcedureFinder.PROCEDURES.forEach(function (p) { if (p.label === label) proc = p; });
  if (!proc) return;
  var s = state.search;
  s.text = proc.label; s.label = proc.label; s.terms = [proc.label]; s.door = null; s.first = ''; s.procedure = proc; s.suggested = {};
  if (findEls) findEls.what.value = proc.label;
  searchWhenPlaced();
}
// "Also for diabetes": the related care for a typed condition, as buttons
// that search it and keep the strip, so a patient can work through them.
function relatedEl(s) {
  var rel = s.related;
  return h('div', { class: 'related' }, h('span', { class: 'related-lbl' }, 'Also for ' + rel.condition + ':'),
    rel.items.filter(function (it) { return it[1] !== s.text; }).map(function (it) {
      return h('button', { class: 'rel', type: 'button', onclick: function () {
        if (it[0] === 'd') pickDoor(it[1], true);
        else if (it[0] === 'p') pickProcedure(it[1]);
        else if (it[0] === 't') pickSite(it[1]);
        else { for (var k = 0; k < SPECIALTIES.length; k++) if (SPECIALTIES[k][0] === it[1]) pickSpecialty(k, true); }
      } }, it[1]);
    }));
}

// What a procedure list is and is not, and the way back to a specialty.
function procedureNote(s) {
  var sp = s.procedure.specialty, i = -1;
  for (var k = 0; k < SPECIALTIES.length; k++) if (SPECIALTIES[k][0] === sp) i = k;
  return h('div', { class: 'note info' },
    'From Medicare\'s 2024 claims: how often each clinician or center billed traditional Medicare for this, most first. ' +
    'Medicare covers mostly people 65 and over, and CMS leaves out anyone with fewer than 11 Medicare patients for a code, so a busy practice with younger or privately insured patients can be missing. ',
    i >= 0 ? h('button', { class: 'linkbtn', type: 'button', onclick: function () { pickSpecialty(i); } }, 'See all ' + sp) : null);
}

function startEl() {
  var p = state.profile || {};
  var name = p.first_name ? String(p.first_name).trim().split(' ')[0] : '';
  // Under the doors, only specialties no door already offers (2026-10-25):
  // a second grid repeated Dental, mental health and urgent care.
  var picks = ['Primary care / family doctor', 'Skin / dermatology', 'Eye care', 'Pediatrics (children)',
    'Heart / cardiology', 'Orthopedics & sports injury', "Women's health / OB-GYN"];
  return h('div', { class: 'start' },
    h('h2', {}, name ? 'Hi ' + name + ', what kind of care do you need?' : 'What kind of care do you need?'),
    h('p', {}, state.callbacksOpen
      ? 'Pick a kind of care, or describe what you need in your own words. We show every match within your distance; verified practices can also call you back.'
      : 'Pick a kind of care, or describe what you need in your own words. We show every match within your distance.'),
    h('div', { class: 'tiles doors' }, DOOR_NAMES.map(function (d) {
      return h('button', { class: 'tile door', type: 'button', onclick: function () { pickDoor(d); } },
        h('span', { class: 'tile-name' }, d), h('span', { class: 'tile-sub' }, DOOR_BLURB[d] || ''));
    }).concat([
      // UX plan 0.9: low-cost care was reachable only by typing "free clinic".
      h('button', { class: 'tile door', type: 'button', onclick: pickLowCost },
        h('span', { class: 'tile-name' }, 'Free or low-cost care'), h('span', { class: 'tile-sub' }, 'Community health centers, rural clinics, health departments'))
    ])),
    h('h3', { class: 'start-sub' }, 'Or go straight to a doctor'),
    h('div', { class: 'spec-chips' }, picks.map(function (label) {
      var i = -1;
      for (var k = 0; k < SPECIALTIES.length; k++) if (SPECIALTIES[k][0] === label) i = k;
      if (i < 0) return null;
      return h('button', { class: 'spec-chip', type: 'button', onclick: function () { pickSpecialty(i); } }, label);
    }),
      h('button', { class: 'spec-chip more-specs', type: 'button', onclick: function () { location.hash = '#/specialties'; } }, 'All ' + SPECIALTIES.length + ' specialties →')),
    // "Data dates" panel (assets/data-dates.js, UX plan 0.7).
    // The link itself shows only for the admin (data-dates.js hides it otherwise).
    h('p', { class: 'muted', style: 'font-size:13px;margin-top:20px' }, 'Listings come from public CMS, Census and CDC data. ',
      h('button', { class: 'pp-dates-link', type: 'button', 'data-dates-open': '1' }, 'Data dates')));
}

function pickSpecialty(i, keepRelated, lowcost, site) {
  var sp = SPECIALTIES[i];
  if (!sp) return;
  var s = state.search;
  s.guided = null;
  s.filters.lowcost = !!lowcost;
  s.text = sp[0]; s.label = sp[0]; s.terms = sp[1].split(','); s.door = null; s.first = ''; s.procedure = null; s.suggested = {};
  if (site) s.text = s.first = site;
  if (!keepRelated) s.related = null;
  if (findEls) findEls.what.value = s.text;
  searchWhenPlaced();
}

// A ZIP or address typed into the search bar counts when a tile is tapped:
// the tiles read only the saved ZIP before, so a guest who typed one was told
// to enter it.
function searchWhenPlaced() {
  var s = state.search;
  var ready = findEls && findEls.resolveNear ? findEls.resolveNear() : Promise.resolve(true);
  ready.then(function (ok) {
    if (!ok) return;
    if (!hasPlace(s)) { s.ran = true; s.error = 'Enter your ZIP code or address, or use your location, then press Search.'; paintFind(); return; }
    runProviderSearch();
  });
}
// The same search a typed "free clinic" runs (LOWCOST_HINT): primary care
// with the Low-cost clinics filter on.
function pickLowCost() {
  for (var k = 0; k < SPECIALTIES.length; k++) if (SPECIALTIES[k][0] === 'Primary care / family doctor') { pickSpecialty(k, false, true); return; }
}

function pickDoor(door, keepRelated) {
  if (door === DOOR_DOCTORS) { location.hash = '#/specialties'; return; }
  var s = state.search;
  s.guided = null;
  s.filters.lowcost = false;
  s.text = door; s.label = door; s.terms = [door]; s.door = door; s.first = ''; s.procedure = null; s.suggested = {};
  if (!keepRelated) s.related = null;
  if (findEls) findEls.what.value = door;
  searchWhenPlaced();
}

// NPPES stores 10 bare digits; show (817) 555-0123 and dial the digits.
// Leads per listing (2026-12-22): a phone link carries its claimed listing's
// NPI, which the page's one call counter reads. Null for any other listing.
function leadNpi(p) { return p && p.registered ? p.npi : null; }
// A listing shown before the claimed list was in, or while its details are held: whose
// lead it is gets settled when it is tapped.
function maybeNpi(p) { var s = state.search; return p && !p.registered && p.src !== 'secondary' && s && (s.waiting || s.held) ? p.npi : null; }
function trackLead(name, p) {
  var npi = leadNpi(p), maybe = maybeNpi(p);
  if (npi || !maybe) track('step', name, npi);
  else loadRegistered().then(function () { track('step', name, registeredNpis[maybe] ? maybe : null); });
}
function telHref(v) { return 'tel:' + String(v || '').replace(/[^\d+]/g, ''); }
function fmtMiles(m) { return m < 0.1 ? '< 0.1 mi' : (m < 10 ? m.toFixed(1) : Math.round(m)) + ' mi'; }

// Drive time (UX plan 2.1, 2026-12-15): car minutes between ZIP centres from
// zip_drive_minutes (062), stored only for pairs within 60 minutes. A pair the
// table does not hold (farther, unroutable, the same ZIP, or not computed yet)
// shows miles alone, never a guess. A failed read caches nothing and is not
// asked again this visit, so the list never flickers.
var driveMin = {}, driveAsked = {};
function zip5(z) {
  var d = String(z || '').replace(/\D/g, '');
  if (d.length === 4 || d.length === 8) d = '0' + d;
  return d.length >= 5 ? d.slice(0, 5) : '';
}
function driveFor(p, from) {
  var to = zip5(p && p.zip);
  if (!/^\d{5}$/.test(from || '') || !to || to === from) return null;
  var v = driveMin[from + '|' + to];
  return typeof v === 'number' ? v : null;
}
function loadDrive(list, from, repaint) {
  if (!/^\d{5}$/.test(from || '')) return;
  var want = [];
  list.forEach(function (p) {
    var to = zip5(p.zip), k = from + '|' + to;
    if (to && to !== from && !(k in driveMin) && !driveAsked[k]) { driveAsked[k] = true; want.push(to); }
  });
  if (!want.length) return;
  inBatches(want, 100, 2, function (g) {
    return tableQuery('zip_drive_minutes', 'to_zip,minutes', 'from_zip=eq.' + from + '&to_zip=in.(' + g.join(',') + ')');
  }).then(function (rows) {
    if (rows.failed) return;
    var got = false;
    want.forEach(function (z) { driveMin[from + '|' + z] = null; });
    rows.forEach(function (r) { if (r.minutes > 0) { driveMin[from + '|' + r.to_zip] = +r.minutes; got = true; } });
    if (got && repaint) repaint();
  }).catch(function () {});
}
function driveWords(m) { return 'about ' + m + ' min drive'; }

// The listing's own NUCC display name ("General Practice Dentistry",
// "Urgent Care Clinic/Center"), not the stored text, which mixes vocabularies.
function plainType(p) {
  var t = (typeof TaxonomyMap !== 'undefined' && p.code) ? TaxonomyMap.get(p.code) : null;
  var name = (t && t.displayName) || p.specialty || '';
  return name.replace(/ Clinic\/Center$/, ' Clinic').replace(/Clinic\/Center/, 'Clinic');
}
// Place (an organization: clinic, pharmacy, hospital) or clinician, from the
// code's NUCC section (clinics holds some individual NPIs, so the table is
// only the fallback); a claimed listing with no code counts as a place.
function kindOf(p) {
  var t = (typeof TaxonomyMap !== 'undefined' && p.code) ? TaxonomyMap.get(p.code) : null;
  if (t) return t.individual ? 'person' : 'place';
  return p.src === 'individual' ? 'person' : 'place';
}

// Street and city, without the city twice: some listings store the whole
// address in the street field ("1001 N Waldrop Dr, Ste 705, Arlington, TX").
// Directions (UX plan 2.2, 2026-12-15): hand off to the phone's own maps app
// instead of routing in-app. The destination is the listing's street address
// (its pin can be a ZIP-level guess); only a listing with no street address
// falls back to its pin. The patient's own location never goes in the link:
// the maps app uses the device's. Apple Maps on iPhone and iPad, Google Maps
// elsewhere. Null when there is nothing to send.
function directionsHref(p, ua) {
  var parts = [p.address, p.city, p.state, p.zip].filter(Boolean).map(String);
  var dest = p.address ? parts.join(', ') : (p.lat && p.lng ? (+p.lat).toFixed(6) + ',' + (+p.lng).toFixed(6) : '');
  if (!dest) return null;
  var apple = /iPhone|iPad|iPod/.test(ua || (typeof navigator !== 'undefined' ? navigator.userAgent : ''));
  return apple ? 'https://maps.apple.com/?daddr=' + encodeURIComponent(dest)
    : 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(dest);
}

function addrLine(p) {
  var a = String(p.address || ''), c = String(p.city || '');
  return c && a.toLowerCase().indexOf(c.toLowerCase()) !== -1 ? a : [a, c].filter(Boolean).join(', ');
}

// Enhanced listings (2026-12-22, a trial): the server marks them in
// providers-public (ENHANCED_LISTINGS). Read here, at the moment a card or
// sheet is drawn, and never copied onto a result, so nothing that sorts,
// filters, pins or suggests can see it.
function enhancedOf(p) {
  var r = p && p.registered && p.src !== 'secondary' && window.EnhancedListing ? registeredNpis[p.npi] : null;
  return r && r.enhanced === true ? r : null;
}
// The practice's own booking page. A click on it is counted for the listing as
// a booking link click; whether the patient then booked is not known here.
function bookLink(r, cls, npi) {
  var url = EnhancedListing.httpsUrl(r.booking_url);
  return url ? h('a', { class: cls, href: url, target: '_blank', rel: 'noopener noreferrer', title: 'Opens the practice\'s own booking page',
    onclick: function (e) { e.stopPropagation(); track('step', 'booking_link_open', npi); } }, 'Book online') : null;
}
function directionsLink(p, cls, npi) {
  var href = directionsHref(p);
  return href ? h('a', { class: cls, href: href, target: '_blank', rel: 'noopener', onclick: function (e) { e.stopPropagation(); track('step', 'directions_open', npi); } }, 'Directions') : null;
}
// The call button in the bar that stays at the foot of an enhanced page. On a
// phone it says "Call" so the bar keeps to one row (enhanced.css); a screen
// reader still gets the number, and the page prints it beside "Phone".
function barCallLink(phone, cls, p, onclick) {
  return h('a', { class: cls, href: telHref(phone), 'data-lead-npi': leadNpi(p), 'aria-label': 'Call ' + phone, onclick: onclick },
    h('span', { class: 'en-long' }, 'Call ' + phone), h('span', { class: 'en-short' }, 'Call'));
}
// Book, ask, call and directions, the first of them filled in. `bar`: for the
// page's bar rather than the card.
function enhancedActions(p, r, bar) {
  var stop = function (e) { e.stopPropagation(); }, out = [], cls = function () { return out.length ? 'act' : 'act primary'; };
  var add = function (n) { if (n) out.push(n); };
  add(bookLink(r, cls(), leadNpi(p)));
  if (canAsk()) add(h('button', { class: cls(), type: 'button', onclick: function (e) { e.stopPropagation(); location.hash = bookHash(p); } }, bookLabel()));
  if (practicePhone(p)) add((bar ? barCallLink : callLink)(practicePhone(p), cls(), p, stop));
  add(directionsLink(p, cls(), leadNpi(p)));
  return out;
}

function resultCard(p, n) {
  var s = state.search;
  var badges = [];
  if (s.suggested[p.npi]) badges.push(h('span', { class: 'badge sug' }, 'Suggested for you'));
  if (p.registered) badges.push(trustBadge('claimed', 'verified', true));
  if (p.accepting_new_patients === true) badges.push(h('span', { class: 'badge good' }, 'Accepting new patients'));
  if (p.takes_your_insurance === true) badges.push(h('span', { class: 'badge good' }, planWords(s.payer).takes));
  else if (p.takes_your_insurance === false) badges.push(h('span', { class: 'badge caution' }, planWords(s.payer).unlisted));
  if (p.telehealth === true) badges.push(h('span', { class: 'badge tele' }, 'Telehealth'));
  if (p.src === 'self') badges.push(trustBadge('selfAddress', 'unknown'));
  var info = codeInfo(p);
  if (info.safetyNet) badges.push(h('span', { class: 'badge good', title: info.safetyNet }, 'Low cost'));
  if (info.eligibility) badges.push(h('span', { class: 'badge unknown' }, 'For: ' + info.eligibility));

  var acts = [];
  var online = p.registered && canAsk();
  if (online) acts.push(h('button', { class: 'act primary', type: 'button', onclick: function (e) { e.stopPropagation(); location.hash = bookHash(p); } }, bookLabel()));
  if (p.registered && !online) { if (practicePhone(p)) acts.push(callLink(practicePhone(p), 'act primary', p, function (e) { e.stopPropagation(); })); }
  else if (p.phone) acts.push(h('a', { class: 'act call', href: telHref(p.phone), 'data-lead-npi': leadNpi(p), 'data-maybe-npi': maybeNpi(p), onclick: function (e) { e.stopPropagation(); } }, 'Call'));
  acts.push(h('button', { class: 'act', type: 'button', onclick: function (e) { e.stopPropagation(); location.hash = '#/p/' + p.npi; } }, 'Details'));

  // Compact (2026-10-24): about twice as many results per screen. No
  // initials circle (it meant nothing for a practice); the official taxonomy
  // name instead of the stored text; the phone in the details line, with a
  // Call button on phones only (find.css); a left edge that says place or
  // clinician, matching the map pins.
  var place = kindOf(p) === 'place';
  var rich = enhancedOf(p);
  var card = h('article', { class: 'res' + (rich ? ' enhanced' : '') + (place ? ' place' : ' person') + (s.active === p.npi ? ' active' : ''), 'data-npi': p.npi, tabindex: '0',
    onmouseenter: function () { highlight(p.npi, false); },
    onmouseleave: function () { highlight(null, false); },
    onclick: function () { focusResult(p.npi, true); },
    onkeydown: function (e) { if (e.target === card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); focusResult(p.npi, true); } } },
    h('div', { class: 'res-main' }, rich ? enhancedCard() : [
      cardTop(),
      h('div', { class: 'res-spec' }, plainType(p)),
      h('div', { class: 'res-addr' }, addrLine(p),
        p.sites > 1 ? h('span', { class: 'muted' }, ' · ', h('span', {}, (p.sites - 1) + ' more location' + (p.sites > 2 ? 's' : ''))) : null,   // a node of its own, so it translates
        p.phone ? h('span', { class: 'res-phone' }, ' · ', h('a', { href: telHref(p.phone), 'data-lead-npi': leadNpi(p), 'data-maybe-npi': maybeNpi(p), onclick: function (e) { e.stopPropagation(); } }, p.phone)) : null),
      p.volume ? h('div', { class: 'res-vol' }, 'Billed Medicare ' + p.volume.services.toLocaleString() + ' time' + (p.volume.services === 1 ? '' : 's') +
        ' in 2024' + (p.volume.patients ? ' · at least ' + p.volume.patients.toLocaleString() + ' patients' : '')) : null,
      info.patientNote || info.safetyNet ? h('div', { class: 'res-note' }, info.safetyNet || info.patientNote) : null,
      badges.length ? h('div', { class: 'badges' }, badges) : null,
      p.office_hours ? h('div', { class: 'res-hours' }, 'Hours: ', EnhancedListing.weekLine(p.office_hours)) : null,
      h('div', { class: 'actions' + (p.registered ? ' under' : '') }, acts),   // a claimed card's buttons are too wide to sit beside the text
      p.here && p.here.length ? hereGroup(p) : null]));
  return card;

  function cardTop() {
    return h('div', { class: 'res-top' },
      n ? h('span', { class: 'res-num', 'aria-hidden': 'true' }, String(n)) : null,
      h('h3', {}, p.name || 'Provider'),
      p.miles != null ? h('span', { class: 'dist' }, fmtMiles(p.miles) + (driveFor(p, s.zip) ? ' · ' + driveFor(p, s.zip) + ' min' : '')) : h('span', { class: 'dist' }, [p.city, p.state].filter(Boolean).join(', ')));
  }
  function enhancedCard() {
    if (p.accepting_new_patients === false) badges.push(h('span', { class: 'badge unknown' }, 'Not taking new patients'));
    return EnhancedListing.cardParts(h, {
      top: cardTop(), type: plainType(p),
      address: [addrLine(p), p.sites > 1 ? h('span', { class: 'muted' }, ' · ', h('span', {}, (p.sites - 1) + ' more location' + (p.sites > 2 ? 's' : ''))) : null],
      bio: rich.bio, badges: badges, payers: rich.payers, hours: EnhancedListing.hoursAt(rich, p.address, p.zip).hours,
      actions: enhancedActions(p, rich).concat(h('button', { class: 'act', type: 'button', onclick: function (e) { e.stopPropagation(); location.hash = '#/p/' + p.npi; } }, 'Details')),
      extra: [
        p.volume ? h('div', { class: 'res-vol' }, 'Billed Medicare ' + p.volume.services.toLocaleString() + ' time' + (p.volume.services === 1 ? '' : 's') +
          ' in 2024' + (p.volume.patients ? ' · at least ' + p.volume.patients.toLocaleString() + ' patients' : '')) : null,
        info.patientNote || info.safetyNet ? h('div', { class: 'res-note' }, info.safetyNet || info.patientNote) : null]
    }).concat(p.here && p.here.length ? hereGroup(p) : null);
  }
}

// The other matching listings at this card's address (addrKey), folded.
function hereGroup(p) {
  var s = state.search, open = !!s.expanded[p.npi], n = p.here.length;
  var btn = h('button', { class: 'linkbtn here-more', type: 'button', 'aria-expanded': open ? 'true' : 'false', onclick: function (e) {
    e.stopPropagation(); s.expanded[p.npi] = !open; paintFind();
  } }, (open ? '− Hide ' : '+ ') + n + ' more at this address');
  return h('div', { class: 'here-group' }, btn, open ? h('ul', { class: 'here-list' }, p.here.map(function (x) {
    return h('li', { class: kindOf(x) },
      h('button', { class: 'here-name linkbtn', type: 'button', onclick: function (e) { e.stopPropagation(); location.hash = '#/p/' + x.npi; } }, x.name || 'Provider'),
      h('span', { class: 'here-type' }, plainType(x)),
      x.phone ? h('a', { href: telHref(x.phone), 'data-lead-npi': leadNpi(x), 'data-maybe-npi': maybeNpi(x), onclick: function (e) { e.stopPropagation(); } }, x.phone) : null);
  })) : null);
}

/* ---------- find: map ----------------------------------------------------- */
function mountMap() {
  if (!findEls || findMap.map) return;
  loadLeaflet().then(function (ok) {
    if (!ok || !findEls || findMap.map) return;
    var c = state.search.center;
    var map = L.map(findEls.map, { zoomControl: false, preferCanvas: true })
      .setView(c ? [c.lat, c.lng] : [39.5, -98.35], c ? 11 : 4);
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    // Light gray streets (2026-12-28, the user's choice), the same on the portal: the pins
    // stand out and patients keep town names and highway numbers. streets-v2 was bright
    // green and blue; the dashboard's "dataviz" drops the towns and highways.
    L.tileLayer('https://api.maptiler.com/maps/streets-v2-light/{z}/{x}/{y}@2x.png?key=' + MAPTILER_KEY, {
      tileSize: 512, zoomOffset: -1, maxZoom: 19,
      attribution: '&copy; MapTiler &copy; OpenStreetMap contributors'
    }).addTo(map);
    // On a phone the List button sits at the bottom of the screen, over the credit.
    if (window.matchMedia && window.matchMedia('(max-width: 900px)').matches) map.attributionControl.setPosition('topright');
    findMap.map = map;
    findMap.layer = L.layerGroup().addTo(map);
    paintFind(true);
    // The profile ZIP is known before any search: show that area straight away.
    var s = state.search;
    if (!s.center && /^\d{5}$/.test(s.zip)) locateZip(s.zip).then(function (cc) {
      if (cc && !s.center) { s.center = cc; paintMarkers(visibleResults(), true); }
    });
  });
}

// Pins (2026-10-24): the cards on screen get numbered pins that match their
// card, blue for a place and navy for a clinician (the cards' left edge);
// results further down the list are small dots. All one blue before, with
// nothing tying a pin to a card (live audit).
var PIN = { place: '#2F4DEB', person: '#0B0F28' };
function dotStyle(p, hot) {
  return { radius: hot ? 9 : 4.5, color: '#ffffff', weight: hot ? 3 : 1.5, fillColor: PIN[kindOf(p)], fillOpacity: hot ? 1 : 0.75 };
}
function pinIcon(p, n, hot) {
  return L.divIcon({ className: '', iconSize: [26, 26], iconAnchor: [13, 13],
    html: '<span class="pin pin-' + kindOf(p) + (p.registered ? ' pin-ver' : '') + (hot ? ' pin-hot' : '') + '">' + (+n) + '</span>' });
}

function paintMarkers(list, refit) {
  var m = findMap.map;
  if (!m) return;
  var s = state.search;
  findMap.layer.clearLayers();
  findMap.markers = {};
  if (s.center && s.mode !== 'name') {
    L.circle([s.center.lat, s.center.lng], {
      radius: s.miles * 1609.34, color: '#2F4DEB', weight: 1.5, dashArray: '6 6',
      fillColor: '#2F4DEB', fillOpacity: 0.04, interactive: false
    }).addTo(findMap.layer);
    L.circleMarker([s.center.lat, s.center.lng], { radius: 6, color: '#0B0F28', weight: 2, fillColor: '#FFC83D', fillOpacity: 1, interactive: false })
      .addTo(findMap.layer);
  }
  // Dots first, then numbered pins, nearest last so they sit on top.
  var shown = Math.min(s.shown, list.length);
  // Listings with no pin (no geocoded location) are in the list, not the map;
  // numbers still follow the cards.
  function pinned(p) { return p.lat != null && p.lng != null && !isNaN(p.lat) && !isNaN(p.lng); }
  list.slice(shown).reverse().forEach(function (p) {
    if (!pinned(p)) return;
    var mk = L.circleMarker([p.lat, p.lng], dotStyle(p, s.active === p.npi));
    mk.bindTooltip(p.name || 'Provider', { direction: 'top', offset: [0, -6] });
    mk.on('click', function () { focusResult(p.npi, false); });
    mk.addTo(findMap.layer);
    findMap.markers[p.npi] = { mk: mk, p: p };
  });
  for (var i = shown - 1; i >= 0; i--) (function (p, n) {
    if (!pinned(p)) return;
    var mk = L.marker([p.lat, p.lng], { icon: pinIcon(p, n, s.active === p.npi), keyboard: false, riseOnHover: true });
    mk.bindTooltip(n + '. ' + (p.name || 'Provider'), { direction: 'top', offset: [0, -14] });
    mk.on('click', function () { focusResult(p.npi, false); });
    mk.addTo(findMap.layer);
    findMap.markers[p.npi] = { mk: mk, p: p, n: n };
  })(list[i], i + 1);
  if (refit && s.mode === 'name') {
    var pts = list.slice(0, Math.max(shown, 1)).filter(pinned).map(function (p) { return [p.lat, p.lng]; });
    if (s.center) pts.push([s.center.lat, s.center.lng]);
    if (pts.length) m.fitBounds(pts, { padding: [30, 30], maxZoom: 14 });
  } else if (refit && s.center) {
    var dLat = s.miles / 69, dLng = s.miles / (69 * Math.cos(s.center.lat * Math.PI / 180));
    m.fitBounds([[s.center.lat - dLat, s.center.lng - dLng], [s.center.lat + dLat, s.center.lng + dLng]], { padding: [20, 20] });
  }
}

function highlight(npi, pan) {
  Object.keys(findMap.markers).forEach(function (k) {
    var o = findMap.markers[k];
    var hot = k === npi || k === state.search.active;
    if (o.n) { o.mk.setIcon(pinIcon(o.p, o.n, hot)); o.mk.setZIndexOffset(hot ? 1000 : 0); }
    else { o.mk.setStyle(dotStyle(o.p, hot)); if (hot) o.mk.bringToFront(); }
  });
  if (pan && npi && findMap.markers[npi] && findMap.map) {
    var ll = findMap.markers[npi].mk.getLatLng();
    if (!findMap.map.getBounds().pad(-0.15).contains(ll)) findMap.map.panTo(ll);
  }
}

// Select one result: ring it on the map and bring its card into view.
function focusResult(npi, fromList) {
  var s = state.search;
  s.active = npi;
  document.querySelectorAll('.res.active').forEach(function (n) { n.classList.remove('active'); });
  var list = visibleResults();
  var idx = -1;
  for (var i = 0; i < list.length; i++) if (list[i].npi === npi) { idx = i; break; }
  if (idx >= s.shown) { s.shown = idx + 1; paintFind(); }
  var card = document.querySelector('.res[data-npi="' + npi + '"]');
  if (card) {
    card.classList.add('active');
    if (!fromList) card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  highlight(npi, true);
  if (!fromList) {
    var body = document.querySelector('.find-body');
    if (body && body.classList.contains('show-map') && findMap.markers[npi]) findMap.markers[npi].mk.openTooltip();
  }
}

/* ---------- ask: the optional AI helper ----------------------------------- */
function stripMarkdown(t) {
  return String(t || '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^\s*[-*]\s+/gm, '• ').replace(/[*_`#]/g, '');
}

function askSheet() {
  var s = state.search;
  var ta = h('textarea', { maxlength: '600', placeholder: 'e.g. I keep getting headaches and my vision is blurry', 'aria-label': 'Describe what you need' });
  ta.value = state.askDraft || '';
  var out = h('div', { class: 'ask-out' });
  var btn = h('button', { class: 'btn-full', type: 'button', onclick: go }, 'Find the right kind of doctor');

  function go() {
    var text = ta.value.trim();
    if (!text) { ta.focus(); return; }
    btn.disabled = true;
    clear(out);
    out.appendChild(h('p', { class: 'muted' }, h('span', { class: 'spin' }), ' Thinking about the right specialty…'));
    api('/patient-match', { method: 'POST', timeout: 26000,
      body: { messages: [{ role: 'user', content: text }], zip: /^\d{5}$/.test(s.zip) ? s.zip : '' } })
      .then(function (d) {
        btn.disabled = false;
        clear(out);
        var terms = (d.map_taxonomies && d.map_taxonomies.length) ? d.map_taxonomies : (d.taxonomies || []);
        var label = (d.taxonomies || [])[0] || 'Providers';
        out.appendChild(h('div', { class: 'ask-reply' }, stripMarkdown(d.reply)));
        if (terms.length) {
          out.appendChild(h('button', { class: 'btn-full', type: 'button', onclick: function () {
            s.guided = null;
            // Nothing of the search before it: a procedure or care type left set
            // here answered the new question with the old results.
            s.text = label; s.label = label; s.terms = terms; s.suggested = {}; s.door = null; s.procedure = null; s.related = null; s.first = ''; s.filters.lowcost = false;
            (d.providers || []).forEach(function (p) { if (p.npi) s.suggested[String(p.npi)] = true; });
            if (d.zip && /^\d{5}$/.test(d.zip)) s.zip = d.zip;
            state.askDraft = '';
            location.hash = '';
            if (findEls) findEls.what.value = label;
            runProviderSearch();
          } }, 'Show all ' + label + ' near ' + (d.zip || s.zip || 'me')));
        }
      })
      .catch(function (err) {
        btn.disabled = false;
        clear(out);
        out.appendChild(h('p', { class: 'msg err' }, err.status === 0 || err.status >= 500
          ? 'The assistant is unavailable right now. You can still search by specialty.' : err.message));
      });
  }
  if (ta.value) setTimeout(go, 0);
  return sheet('Not sure who to see?', [
    h('p', { class: 'muted', style: 'margin-bottom:12px' },
      'Describe what\'s going on in your own words. We\'ll suggest the right kind of provider and show every one near you. This is not medical advice; in an emergency call 911.'),
    h('div', { class: 'field' }, ta), btn, out
  ]);
}

/* ---------- document upload + review -------------------------------------- */
function reviewEl() {
  var r = state.reviewing;
  var boxes = {};
  var list = r.facts.map(function (f) {
    var cb = h('input', { type: 'checkbox', checked: true, 'aria-label': 'Add ' + f.value });
    boxes[f.id] = cb;
    return h('label', { class: 'fact' }, cb,
      h('div', { class: 'ft' },
        h('div', { class: 'kind' }, f.fact_type),
        h('div', { class: 'val' }, f.value),
        f.source_text ? h('div', { class: 'src' }, '“' + f.source_text + '”') : null));
  });

  function apply() {
    var accept = [], reject = [];
    r.facts.forEach(function (f) { (boxes[f.id] && boxes[f.id].checked ? accept : reject).push(f.id); });
    api('/doc-confirm', { method: 'POST', body: { accept: accept, reject: reject } })
      .then(function (data) {
        state.reviewing = null;
        return api('/profile').then(function (p) { state.profile = p.profile || state.profile; return data; });
      })
      .then(function (data) {
        toast(data.message || 'Added to your profile.');
        render();
        // A referral is a specialty the patient's own doctor already chose.
        // Offering to find it is carrying out that instruction, not advising.
        if (data.referrals && data.referrals.length) {
          var term = data.referrals[0];
          // Same whole-word matching as the search box.
          var hit = resolveQuery(term), match = null;
          for (var i = 0; hit && i < SPECIALTIES.length; i++) if (SPECIALTIES[i][0] === hit.label) { match = i; break; }
          // Straight into the search the referral names.
          if (match !== null) pickSpecialty(match);
          else { state.askDraft = 'My doctor referred me to ' + term + '.'; location.hash = '#/ask'; }
        }
      })
      .catch(function (err) { toast(err.message, true); });
  }

  return sheet('Review your document', [h('div', {},
      h('p', {}, r.facts.length
        ? 'Here\'s what I found in that ' + (r.document_kind || 'document') + '. Choose what to add to your profile — I only read what the document says, I don\'t interpret results.'
        : 'I couldn\'t find anything to add from that document.'),
      r.facts.length ? h('div', { class: 'facts' }, list) : null,
      h('div', { class: 'actions' },
        r.facts.length ? h('button', { class: 'act primary', type: 'button', onclick: apply }, 'Add selected to my profile') : null,
        h('button', { class: 'act', type: 'button', onclick: function () { state.reviewing = null; render(); } },
          r.facts.length ? 'Not now' : 'OK')))]);
}

function uploadDocument(file) {
  if (!file) return;
  if (file.size > 15 * 1024 * 1024) { toast('Files must be under 15 MB.', true); return; }

  var docId = null;
  toast('Uploading…');
  api('/doc-upload-url', { method: 'POST', body: {
    filename: file.name, mime_type: file.type, size_bytes: file.size
  } }).then(function (d) {
    docId = d.document_id;
    // Straight to Storage: a Netlify function caps bodies near 6MB and would
    // die well before a phone photo finished uploading.
    return fetch(d.upload_url, {
      method: 'PUT',
      headers: { 'Content-Type': file.type, Authorization: 'Bearer ' + (d.token || state.session.access_token) },
      body: file
    });
  }).then(function (res) {
    if (!res.ok) throw new ApiError('Upload failed. Please try again.', res.status, {});
    toast('Reading your document…');
    return api('/doc-extract', { method: 'POST', body: { document_id: docId } });
  }).then(function (data) {
    state.reviewing = { document_id: docId, document_kind: data.document_kind, facts: data.facts || [] };
    location.hash = '';
    render();
  }).catch(function (err) {
    toast(err.status === 503 ? 'Document upload isn\'t available yet.' : err.message, true);
  });
}

function documentsSheet() {
  var input = h('input', { type: 'file', accept: '.pdf,image/jpeg,image/png,image/webp,image/gif', hidden: true,
    onchange: function (e) { if (e.target.files[0]) { uploadDocument(e.target.files[0]); } } });

  var zone = h('div', { class: 'dropzone', role: 'button', tabindex: '0',
    onclick: function () { input.click(); },
    onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } },
    ondragover: function (e) { e.preventDefault(); zone.classList.add('over'); },
    ondragleave: function () { zone.classList.remove('over'); },
    ondrop: function (e) { e.preventDefault(); zone.classList.remove('over'); uploadDocument(e.dataTransfer.files[0]); } },
    h('div', { class: 'big' }, '📄'),
    h('div', { class: 't' }, 'Add a lab result, referral or visit summary'),
    h('div', { class: 's' }, 'PDF or photo, up to 15 MB'));

  return sheet('Your documents', [
    h('p', { style: 'color:var(--muted);font-size:14px;margin-bottom:14px' },
      'We read what the document says to help you find the right kind of doctor. We never interpret results — that\'s between you and your physician.'),
    zone, input,
    state.documents.length ? h('div', { class: 'sec-label' }, 'Uploaded') : null,
    state.documents.length ? h('div', { style: 'display:flex;flex-direction:column;gap:8px' },
      state.documents.map(function (d) {
        return h('div', { class: 'doc-row' },
          h('span', { class: 'nm' }, d.filename || 'Document'),
          h('span', { class: 'st' }, d.status),
          holdBtn('act danger', 'Hold to delete', 'Deletes this document and everything read from it. This cannot be undone.', function () { return deleteDocument(d.id); }));
      })) : null,
    h('div', { class: 'phi' },
      'Your documents are encrypted, visible only to you, and never shared. Deleting one removes the file and everything read from it.')
  ]);
}

function deleteDocument(id) {
  return api('/doc-delete', { method: 'POST', body: { document_id: id } }).then(function (data) {
    state.documents = state.documents.filter(function (d) { return d.id !== id; });
    toast(data.message || 'Deleted.');
    render();
  }).catch(function (err) { toast(err.message, true); });
}

/* ---------- appointments -------------------------------------------------
   Request-to-book, not instant booking: the patient proposes a time, the
   practice confirms or declines from its inbox (the provider portal, portal.js). The
   server resolves the NPI to the practice's account, so the patient app never
   needs, or sees, a provider's account id.
   -------------------------------------------------------------------------- */
var APPT_STATUS = {
  requested: 'Waiting for the practice', confirmed: 'Confirmed',
  declined: 'Declined by the practice', cancelled: 'Cancelled', completed: 'Completed'
};

function fmtWhen(iso) {
  if (!iso) return 'Any time that suits the practice';
  var d = new Date(iso);
  return isNaN(d.getTime()) ? String(iso) : d.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

// A claimed listing's main action (2026-12-14, UX plan 0.1). Patient sign-up is
// closed until the BAAs are in place, so a guest asks the practice to call
// them back (callback-request: name, phone, time of day, nothing about health);
// a signed-in patient still sends a full appointment request.
function bookLabel() { return state.session ? 'Request appointment' : 'Ask them to call you'; }
// Whether a claimed listing offers an online request at all: a signed-in
// patient's appointment request, or a guest's callback while the server takes
// them (CALLBACK_REQUESTS_ENABLED, 2026-12-22). Otherwise the practice's phone
// number takes that place.
function canAsk() { return !!(state.session || state.callbacksOpen); }
function practicePhone(p) { return fmtPhone(p.phone || (registeredNpis[p.npi] || {}).phone); }
function callLink(phone, cls, p, onclick) { return h('a', { class: cls, href: telHref(phone), 'data-lead-npi': leadNpi(p), onclick: onclick }, 'Call ' + phone); }
// Off until the server says otherwise; a failed check leaves the phone number.
function loadCallbacksOpen() {
  api('/callback-request?open=1', { auth: false, timeout: 10000 }).then(function (d) {
    if (d.open !== true) return;
    state.callbacksOpen = true;
    paintFind();
    if (!state.session && (route().name === 'p' || route().name === 'callback')) render();
  }).catch(function () {});
}
function bookHash(p) { return (state.session ? '#/book/' : '#/callback/') + p.npi; }

var CALL_TIMES = [['any', 'Any time'], ['morning', 'Morning'], ['afternoon', 'Afternoon'], ['evening', 'Early evening']];
function callbackSheet(npi) {
  var p = findResult(npi);
  if (!p && bringingBack) return comingBack();
  if (!p || !p.registered) {
    return sheet('Ask them to call you', [h('p', { class: 'muted' },
      'That practice is no longer in your results, or does not take callback requests here. Search again, or call them.')]);
  }
  if (!state.callbacksOpen) {
    var phone = practicePhone(p);
    return sheet('Call the practice', [h('p', { style: 'margin-bottom:6px' }, h('b', {}, p.name || 'Practice')),
      h('p', { class: 'muted', style: 'margin-bottom:14px' }, 'Online callback requests are not available right now. Please call the practice.'),
      phone ? callLink(phone, 'act primary', p) : h('a', { class: 'act', href: '#/p/' + p.npi }, 'Details')]);
  }
  var fName = h('input', { type: 'text', maxlength: '80', autocomplete: 'name', 'aria-label': 'Your name' });
  var fPhone = h('input', { type: 'tel', maxlength: '20', autocomplete: 'tel', inputmode: 'tel', placeholder: '(901) 555-0100', 'aria-label': 'Your phone number' });
  var fWhen = h('select', { 'aria-label': 'Best time to call' }, CALL_TIMES.map(function (t) { return h('option', { value: t[0] }, t[1]); }));
  // Left empty by people; bots fill every field. The function drops a filled one.
  var trap = h('input', { type: 'text', name: 'website', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true',
    style: 'position:absolute;left:-9999px;width:1px;height:1px;opacity:0' });
  var msg = h('div', { class: 'msg', role: 'status' });
  var go = h('button', { class: 'btn-full', type: 'button', onclick: function () {
    var digits = fPhone.value.replace(/\D/g, '');
    if (!fName.value.trim()) { msg.className = 'msg err'; msg.textContent = 'Please enter your name.'; fName.focus(); return; }
    if (digits.length < 10) { msg.className = 'msg err'; msg.textContent = 'Please enter a 10-digit phone number.'; fPhone.focus(); return; }
    go.disabled = true; msg.className = 'msg'; msg.textContent = 'Sending…';
    api('/callback-request', { method: 'POST', auth: false, timeout: 10000, body: {
      npi: p.npi, name: fName.value.trim(), phone: fPhone.value, best_time: fWhen.value, website: trap.value
    } }).then(function () {
      track('step', 'callback_sent');
      toast('Sent. ' + (p.name || 'The practice') + ' has your number and will call you.');
      location.hash = '#/p/' + p.npi;
    }).catch(function (err) {
      // Turned off since this page loaded: swap the form for the phone number.
      if (err && err.body && err.body.closed) { state.callbacksOpen = false; paintFind(); render(); return; }
      msg.className = 'msg err'; msg.textContent = err && err.message ? err.message : 'That didn\'t go through. Please call the practice.';
      go.disabled = false;
    });
  } }, 'Send my number');
  return sheet('Ask them to call you', [
    h('p', { style: 'margin-bottom:6px' }, h('b', {}, p.name || 'Practice'),
      p.specialty ? h('span', { style: 'color:var(--muted)' }, ' · ' + p.specialty) : null),
    h('p', { class: 'muted', style: 'margin-bottom:14px' }, 'The practice gets your name and number and calls you to set up a visit. Don\'t include health details; they\'ll ask what you need when they call.'),
    h('div', { class: 'field' }, h('label', {}, 'Your name'), fName),
    h('div', { class: 'field' }, h('label', {}, 'Phone number'), fPhone),
    h('div', { class: 'field' }, h('label', {}, 'Best time to call'), fWhen),
    trap, go, msg,
    h('p', { class: 'muted', style: 'font-size:13px;margin-top:12px' }, 'We share your name and number only with this practice and delete the request after 90 days. No account needed.')
  ]);
}

function bookSheet(npi) {
  var p = findResult(npi);
  if (!p && bringingBack) return comingBack();
  if (!p || !p.registered) {
    return sheet('Request an appointment', [h('p', { style: 'color:var(--muted)' },
      'That provider is no longer in your results, or does not take requests here yet. Search again, or call them.')]);
  }

  // datetime-local wants local "YYYY-MM-DDTHH:MM"; default to tomorrow 9:00.
  var t = new Date(); t.setDate(t.getDate() + 1); t.setHours(9, 0, 0, 0);
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  var local = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  var fWhen = h('input', { type: 'datetime-local', value: local(t), min: local(new Date()), 'aria-label': 'Preferred date and time' });
  var fWhy = h('textarea', { maxlength: '300', placeholder: 'e.g. New patient, follow-up on blood pressure', 'aria-label': 'Reason for visit' });
  var msg = h('div', { class: 'msg' });

  function submit(btn) {
    btn.disabled = true;
    var when = fWhen.value ? new Date(fWhen.value) : null;
    api('/appointment-request', { method: 'POST', body: {
      npi: p.npi,
      requested_time: when && !isNaN(when.getTime()) ? when.toISOString() : null,
      reason: fWhy.value.trim()
    } }).then(function () {
      track('step', 'booking_sent');
      toast('Request sent. ' + (p.name || 'The practice') + ' will confirm or suggest another time.');
      location.hash = '#/appointments';
    }).catch(function (err) {
      msg.className = 'msg err'; msg.textContent = err.message; btn.disabled = false;
    });
  }
  var go = h('button', { class: 'btn-full', type: 'button', onclick: function () { submit(go); } }, 'Send request');

  return sheet('Request an appointment', [
    h('p', { style: 'margin-bottom:14px' }, h('b', {}, p.name || 'Provider'),
      p.specialty ? h('span', { style: 'color:var(--muted)' }, ' · ' + p.specialty) : null),
    h('div', { class: 'field' }, h('label', {}, 'Preferred date and time'), fWhen),
    h('div', { class: 'field' }, h('label', {}, 'Reason for visit (optional)'), fWhy),
    go, msg,
    h('div', { class: 'phi' },
      'The practice sees your name, this time and your reason. Once they confirm, they can also see the health details on your profile to prepare for the visit.')
  ]);
}

function appointmentsSheet() {
  var list = h('div', { style: 'display:flex;flex-direction:column;gap:10px' },
    h('p', { style: 'color:var(--muted)' }, 'Loading…'));

  function paint(items) {
    clear(list);
    if (!items.length) {
      list.appendChild(h('p', { style: 'color:var(--muted)' },
        'No requests yet. Look for "Request appointment" on a listing marked ' + TRUST.claimed.label + '.'));
      return;
    }
    items.forEach(function (a) {
      var canCancel = a.status === 'requested' || a.status === 'confirmed';
      list.appendChild(h('div', { class: 'card' },
        h('div', { class: 'card-top' }, h('div', {},
          h('h3', {}, a.provider_name || 'Provider'),
          h('div', { class: 'spec' }, APPT_STATUS[a.status] || a.status))),
        h('div', { class: 'addr' }, fmtWhen(a.requested_time),
          a.provider_city ? ' · ' + a.provider_city : ''),
        a.reason ? h('div', { class: 'payers' }, 'Reason: ', h('b', {}, a.reason)) : null,
        h('div', { class: 'actions' },
          a.provider_phone ? h('a', { class: 'act', href: 'tel:' + a.provider_phone }, 'Call') : null,
          canCancel ? holdBtn('act danger', 'Hold to cancel', 'Cancels this appointment request.', function () { return cancel(a.id); }) : null)));
    });
  }

  function load() {
    api('/appointment-request').then(function (d) { paint(d.appointments || []); })
      .catch(function (err) { clear(list); list.appendChild(h('p', { class: 'msg err' }, err.message)); });
  }
  function cancel(id) {
    return api('/appointment-request', { method: 'PATCH', body: { id: id, status: 'cancelled' } })
      .then(function () { toast('Cancelled.'); load(); })
      .catch(function (err) { toast(err.message, true); });
  }
  load();
  return sheet('Your appointment requests', [list]);
}

/* ---------- sheets -------------------------------------------------------- */
function sheet(title, body) {
  var frag = document.createDocumentFragment();
  frag.appendChild(h('div', { class: 'scrim', onclick: closeSheet }));
  frag.appendChild(h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'sheet-head' }, h('h2', {}, title),
      h('button', { class: 'x', type: 'button', 'aria-label': 'Close', onclick: closeSheet }, '✕')),
    body));
  return frag;
}
function closeSheet() { location.hash = ''; }

function specialtiesSheet() {
  var listEl = h('div', { class: 'chips', style: 'display:flex;flex-direction:column;gap:6px' });
  function paint(filter) {
    clear(listEl);
    SPECIALTIES.forEach(function (s, i) {
      if (filter && s[0].toLowerCase().indexOf(filter) === -1) return;
      listEl.appendChild(h('button', { class: 'chip', type: 'button', style: 'width:100%',
        onclick: function () { location.hash = ''; pickSpecialty(i); } }, s[0]));
    });
  }
  paint('');
  return sheet('All specialties', [
    h('div', { class: 'field' },
      h('input', { type: 'search', placeholder: 'Search specialties…', 'aria-label': 'Search specialties',
        oninput: function (e) { paint(e.target.value.trim().toLowerCase()); } })),
    listEl
  ]);
}

// The month our copy of Medicare's clinician file is from: one row, since a load
// replaces the whole table. '' when it cannot be read.
var releaseAsked = null;
function clinicianRelease() {
  if (!releaseAsked) releaseAsked = fetch(SB_URL + '/rest/v1/clinician_status?select=release_date&limit=1', { headers: { apikey: SB_KEY, Accept: 'application/json' } })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function (rows) { return rows[0] ? String(rows[0].release_date) : ''; })
    .catch(function () { releaseAsked = null; return ''; });
  return releaseAsked;
}

// One clinician from that file. medicare_assignment exists once migration 066 is
// applied; until then the read with it fails, so ask again without it.
var hasRates = true;
function clinicianRow(npi) {
  var cols = 'cms_specialty,telehealth,release_date', ask = function (c) { return tableQuery('clinician_status', c, 'npi=eq.' + npi).catch(function () { return { failed: true }; }); };
  if (!hasRates) return ask(cols);
  return ask(cols + ',medicare_assignment').then(function (rows) {
    if (!rows.failed) return rows;
    return ask(cols).then(function (again) { if (!again.failed) hasRates = false; return again; });
  });
}

// The open sheet, so a repaint of the page is not counted as a second view.
var sheetSeen = null;
function detailSheet(npi) {
  var p = findResult(npi);
  if (p && sheetSeen !== npi) { sheetSeen = npi; trackLead('sheet_open', p); }
  if (!p && bringingBack) return comingBack();
  if (!p && state.search && state.search.error) return sheet('Provider', [h('p', { class: 'muted' }, 'This listing did not load. Close this and press Search to try again.')]);
  if (!p) return sheet('Provider', [h('p', { style: 'color:var(--muted)' }, 'That provider is no longer in your results.')]);

  // From Medicare records (2026-12-22): our monthly copy of CMS's Doctors and
  // Clinicians file (clinician_status, public read, loaded by dac-load.yml),
  // with its release date. CMS's live service is not asked: it refuses our
  // servers (403 from its front door, checked 2026-12-22), so a patient would
  // only ever wait for a failure.
  // The file holds individual clinicians only, so an organization gets no
  // section at all. Which table a row came from is NOT a reliable signal
  // (`clinics` holds individual NPIs too): a row in the file proves a
  // clinician, else the NPPES record decides, fetched once below and shared
  // with the phone lookup.
  // A hospital campus has no NPI of its own; the registry and Medicare know it
  // under the hospital it bills as.
  var regNpi = p.campus ? p.campus.billing_npi : p.npi;
  var nppes = api('/nppes-lookup?npi=' + encodeURIComponent(regNpi), { auth: false, timeout: 10000 })
    .then(function (d) { return (d && d.results && d.results[0]) || null; })
    .catch(function () { return null; });
  var cms = h('div', { style: 'color:var(--muted);font-size:13.5px' });
  var isPerson = kindOf(p) === 'person';
  function monthly() {
    clear(cms);
    cms.appendChild(h('span', {}, h('span', { class: 'spin' }), ' Checking Medicare\'s monthly file…'));
    var row = clinicianRow(regNpi);
    row.then(function (rows) {
      var r = !rows.failed && rows[0];
      if (r) { medicare.hidden = false; return paintMonthly(r); }
      return Promise.all([nppes, rows.failed ? null : clinicianRelease()]).then(function (got) {
        var rec = got[0];
        if (rec ? rec.enumeration_type === 'NPI-2' : !isPerson) { medicare.hidden = true; return; }
        medicare.hidden = false; clear(cms);
        if (rows.failed) {
          cms.appendChild(h('span', {}, 'We could not load Medicare\'s file just now. '));
          cms.appendChild(h('button', { class: 'act', type: 'button', onclick: monthly }, 'Try again'));
          return;
        }
        // Absence from the file never means inactive.
        cms.appendChild(h('p', {}, 'Not in Medicare\'s monthly file of clinicians. That\'s common for newer practices and providers who don\'t bill Medicare.'));
        if (got[1]) cms.appendChild(h('dl', { class: 'f' }, h('dt', {}, 'File released'), h('dd', { class: 'm' }, got[1])));
      });
    });
  }
  // Specialty, enrollment, rates and telehealth only; graduation year stays
  // provider-side.
  function paintMonthly(r) {
    clear(cms);
    // Y or M (migration 066); anything else is unknown and says nothing.
    var rates = medicareRates(r.medicare_assignment);
    cms.appendChild(h('dl', { class: 'f' },
      r.cms_specialty ? h('dt', {}, 'Medicare specialty') : null, r.cms_specialty ? h('dd', {}, titleCase(r.cms_specialty)) : null,
      h('dt', {}, 'Medicare'), h('dd', {}, 'Enrolled in Medicare'),
      rates ? h('dt', {}, 'Medicare\'s rates') : null, rates ? h('dd', {}, rates) : null,
      r.telehealth ? h('dt', {}, 'Telehealth') : null, r.telehealth ? h('dd', {}, 'Offers telehealth to Medicare patients') : null,
      r.release_date ? h('dt', {}, 'File released') : null, r.release_date ? h('dd', { class: 'm' }, String(r.release_date)) : null));
  }

  // Medicare activity (2026-10-25, npi-activity): whether this clinician still
  // bills Medicare, from CMS's yearly claims file and PECOS. Organizations
  // never render services, so they are not asked. No row means unknown, and
  // says nothing.
  var activity = h('div', { class: 'activity' });
  if (kindOf(p) === 'person') {
    api('/npi-activity?npis=' + encodeURIComponent(p.npi), { auth: false, timeout: 8000 }).then(function (d) {
      var a = d && d.activity && d.activity[p.npi];
      if (!a) return;
      var recent = new Date().getFullYear() - 3;
      var lines = [];
      if (a.last_medicare_year && a.last_medicare_year >= recent) lines.push(h('p', { class: 'good' }, '✓ Billed Medicare in ' + a.last_medicare_year +
        (a.medicare_services ? ' (' + a.medicare_services.toLocaleString() + ' services)' : '') + '.'));
      else if (a.last_medicare_year) lines.push(h('p', { class: 'caution' }, 'Last billed Medicare in ' + a.last_medicare_year +
        '. They may have retired, moved or stopped seeing Medicare patients, so call to check.'));
      if (a.pecos_enrolled === true) lines.push(h('p', {}, 'Enrolled in Medicare, so they can order tests and make referrals for Medicare patients.'));
      lines.forEach(function (l) { activity.appendChild(l); });
    }).catch(function () {});
  }

  var medicare = h('div', { hidden: !isPerson }, h('div', { class: 'sec-label' }, 'From Medicare records'), activity, cms);
  monthly();

  // Unclaimed rows carry no phone. NPPES has the practice line, so fetch it
  // when someone actually opens the listing rather than for every result.
  if (p.registered) p.phone = practicePhone(p);   // a claimed site's number is stored as typed
  var phoneDd = h('dd', {}, p.phone || 'Looking up…');
  // Call is the main action unless the listing can be booked (the design
  // system's detail panel: Request appointment first, Call beside it).
  // A claimed listing that takes no online request shows the number itself.
  var online = p.registered && canAsk();
  var callCls = online ? 'act' : 'act primary';
  function callBtn(phone) { return enhancedOf(p) ? barCallLink(phone, callCls, p) : p.registered && !online ? callLink(phone, callCls, p) : h('a', { class: callCls, href: telHref(phone), 'data-lead-npi': leadNpi(p) }, 'Call'); }
  var callSlot = h('span', { class: 'call-slot' }, p.phone ? callBtn(p.phone) : null);
  if (!p.phone) {
    nppes.then(function (rec) {
      var addrs = (rec && rec.addresses) || [];
      var loc = addrs.filter(function (a) { return a.address_purpose === 'LOCATION'; })[0] || addrs[0] || {};
      if (loc.telephone_number) {
        p.phone = fmtPhone(loc.telephone_number);
        phoneDd.textContent = p.phone;
        callSlot.appendChild(callBtn(p.phone));
      } else phoneDd.textContent = 'Not listed';
    }).catch(function () { phoneDd.textContent = 'Not listed'; });
  }

  // Who else lists this spot (any specialty), from a tiny box around the pin.
  // Same coordinates are a hint, not an affiliation: NPPES records none.
  var here = h('div', { class: 'here' });
  if (p.lat && p.lng) {
    here.appendChild(h('p', { class: 'muted' }, h('span', { class: 'spin' }), ' Looking for other listings here…'));
    var e = 0.0004;   // about 40 m
    providerBoxQuery({ s: p.lat - e, n: p.lat + e, w: p.lng - e, e: p.lng + e }).then(function (rows) {
      clear(here);
      var seen = {}, list = [];
      rows.forEach(function (r) {
        if (!r.npi || String(r.npi) === p.npi || seen[r.npi]) return;
        if (milesBetween(p.lat, p.lng, +r.latitude, +r.longitude) > 0.02) return;   // within about 30 m
        seen[r.npi] = true;
        list.push({ name: displayName(r.name), code: r.taxonomy_code, specialty: r.primary_taxonomy, phone: fmtPhone(r.phone), src: r._src,
          npi: String(r.npi), registered: !!registeredNpis[r.npi] && r._src !== 'secondary' });
      });
      if (!list.length) {
        here.appendChild(h('p', { class: 'muted' }, rows.failed ? 'Other listings at this address could not be loaded.' : 'No other listings at this address.'));
        return;
      }
      list.sort(function (a, b) { return kindOf(a) === kindOf(b) ? a.name.localeCompare(b.name) : (kindOf(a) === 'place' ? -1 : 1); });
      here.appendChild(h('p', { class: 'muted', style: 'margin-bottom:8px' },
        (rows.failed ? 'At least ' : '') + list.length + ' other listing' + (list.length === 1 ? '' : 's') +
        ' at this address. They may be separate practices; the registry does not record who works where.'));
      here.appendChild(h('ul', { class: 'here-list' }, list.slice(0, 12).map(function (x) {
        return h('li', { class: kindOf(x) },
          h('span', { class: 'here-name' }, x.name || 'Provider'), h('span', { class: 'here-type' }, plainType(x)),
          x.phone ? h('a', { href: telHref(x.phone), 'data-lead-npi': leadNpi(x), 'data-maybe-npi': maybeNpi(x) }, x.phone) : null);
      })));
      if (list.length > 12) here.appendChild(h('p', { class: 'muted' }, 'and ' + (list.length - 12) + ' more.'));
    });
  }

  // Other Medicare offices (migration 056, 2026-11-20) for clinicians in the
  // right state but another ZIP; fails silently. A clinician who moved state is
  // simply shown at the Medicare address, with no note (the user's choice).
  var offices = h('div');
  if (!p.campus && /^\d{10}$/.test(String(p.npi || ''))) {
    tableQuery('clinician_medicare_sites', 'address,city,state,zip,facility', 'npi=eq.' + p.npi).then(function (rows) {
      if (rows.failed || !rows.length) return;
      offices.appendChild(h('div', { class: 'sec-label' }, 'Also practises at'));
      offices.appendChild(h('ul', { class: 'here-list' }, rows.slice(0, 6).map(function (x) {
        return h('li', {}, h('span', { class: 'here-name' }, [titleCase(x.address), cityName(x.city), x.state, x.zip].filter(Boolean).join(', ')),
          x.facility ? h('span', { class: 'here-type' }, displayName(x.facility)) : null);
      })));
      offices.appendChild(h('p', { class: 'muted', style: 'font-size:13px' }, 'From Medicare enrollment. Call to confirm which office they see patients at.'));
    });
  }

  // "Confirmed by the practice on ..." (067) for the address on this page. An
  // enhanced page lists every location, so there each carries its own date.
  function confirmedText(on) { var d = EnhancedListing.longDate(on); return d ? 'Confirmed by the practice on ' + d : null; }
  var claimed = p.registered ? registeredNpis[p.npi] : null;
  var confirmed = confirmedText(EnhancedListing.confirmedOn(claimed, p.address, p.zip));

  var info = codeInfo(p);
  // An enhanced listing opens with the practice's own details, contact actions
  // last; the registry facts and records below are the same for everyone.
  var rich = enhancedOf(p), at = rich ? EnhancedListing.hoursAt(rich, p.address, p.zip) : null;
  var showOnMap = (p.lat && p.lng) ? h('button', { class: 'act', type: 'button', onclick: function () {
    location.hash = ''; setTimeout(function () { focusResult(p.npi, false); }, 0);
  } }, 'Show on map') : null;
  return sheet(p.name || 'Provider', [
    rich ? [EnhancedListing.detailParts(h, {
      bio: rich.bio, badges: badgesFor(p, (rich.payers || []).length > 0), hours: at.hours, hoursNote: at.note, payers: rich.payers,
      locations: ((rich.locations || []).length ? rich.locations : [rich]).map(function (l) {
        return Object.assign({}, l, { confirmed: confirmedText(EnhancedListing.confirmedOn(claimed, l.address_line, l.zip)) });
      }),
      locActions: function (l) {
        var phone = fmtPhone(l.phone);
        return [phone ? callLink(phone, null, p) : null,
          directionsLink({ address: l.address_line, city: l.city, state: l.state, zip: l.zip }, null, leadNpi(p))].filter(Boolean);
      },
      actions: enhancedActions(p, rich, true).concat(p.phone ? [] : callSlot)   // callSlot: the registry's number, once it loads
    }), showOnMap ? h('div', { class: 'actions' }, showOnMap) : null] : [
    h('div', { class: 'badges', style: 'margin-top:0' }, badgesFor(p, !chosenPlan() && p.registered && (p.payers || []).length > 0)),
    confirmed ? h('p', { class: 'confirmed' }, confirmed) : null,
    h('div', { class: 'actions sheet-acts' },
      online ? h('button', { class: 'act primary', type: 'button',
        onclick: function () { location.hash = bookHash(p); } }, bookLabel()) : null,
      callSlot,
      directionsHref(p) ? h('a', { class: 'act', href: directionsHref(p), target: '_blank', rel: 'noopener', onclick: function () { trackLead('directions_open', p); } }, 'Directions') : null,
      showOnMap)],
    info.safetyNet || info.eligibility || info.patientNote ? h('div', { class: 'note', style: 'margin-top:12px' },
      // One element per part, so each is translated whole.
      [info.safetyNet, info.eligibility ? 'For: ' + info.eligibility : null, info.patientNote].filter(Boolean).map(function (x) { return [h('span', {}, x), '. ']; })) : null,
    p.campus ? h('div', { class: 'note info', style: 'margin-top:12px' }, p.campus.note ? p.campus.note + ' Call ahead to confirm services.' : 'A campus of ' + p.campus.billing_name +
      (p.campus.emergency ? ', with an emergency room' : '') + '. The federal registry lists only its parent hospital, so we added this site by hand. Call ahead to confirm services.') : null,
    p.bio && !rich ? h('p', { style: 'margin-top:14px;color:var(--muted);font-size:14px' }, p.bio) : null,
    p.volume ? h('div', { class: 'note info', style: 'margin-top:12px' }, (state.search.procedure ? state.search.procedure.label : 'This procedure') + ': billed Medicare ' + p.volume.services.toLocaleString() +
      ' times in 2024, at least ' + p.volume.patients.toLocaleString() + ' patients (' + Object.keys(p.volume.codes).map(function (k) { return k + ' ×' + p.volume.codes[k].toLocaleString(); }).join(', ') + ').') : null,
    h('dl', { class: 'f', style: 'margin-top:18px' },
      h('dt', {}, 'Specialty'), h('dd', {}, plainType(p) || '—'),
      h('dt', {}, 'NPI'), p.campus ? h('dd', {}, p.campus.note ? 'Registered under NPI ' + p.campus.billing_npi + ', ' + p.campus.billing_name + ', with a non-hospital code.' : 'None of its own. It bills under NPI ' + p.campus.billing_npi + ', ' + p.campus.billing_name + '.')
        : h('dd', {}, p.npi),
      h('dt', {}, 'Address'), h('dd', {}, [p.address, p.city, p.state, p.zip].filter(Boolean).join(', ') || '—'),
      p.miles != null ? h('dt', {}, 'Distance') : null, p.miles != null ? h('dd', {}, fmtMiles(p.miles) + ' from ' + placeWords(state.search) + (state.search.origin ? ' (straight line)' : '') +
        (driveFor(p, state.search.zip) ? ', ' + driveWords(driveFor(p, state.search.zip)) + ' (ZIP to ZIP estimate)' : '')) : null,
      h('dt', {}, 'Phone'), phoneDd,
      (!rich && p.registered && p.payers && p.payers.length) ? h('dt', {}, 'Accepts') : null,
      (!rich && p.registered && p.payers && p.payers.length) ? h('dd', {}, p.payers.join(', ')) : null),
    medicare,
    offices,
    p.lat && p.lng ? h('div', { class: 'sec-label' }, 'Also at this address') : null, p.lat && p.lng ? here : null,
    p.campus ? null : reportEl(p)
  ]);
}

// "Report a wrong listing" (2026-10-25, listing-report): one tap from a fixed
// list, no free text, no account. Reports feed the Directory Accuracy audit.
var REPORT_ISSUES = [['closed', 'Closed'], ['moved', 'Moved'], ['wrong_phone', 'Wrong phone'],
  ['wrong_specialty', 'Wrong specialty'], ['not_accepting', 'Not taking patients'], ['other', 'Something else is wrong']];
function reportEl(p) {
  var box = h('div', { class: 'report' });
  function opener() {
    clear(box);
    box.appendChild(h('button', { class: 'linkbtn report-open', type: 'button', onclick: choices }, 'Report a wrong listing'));
  }
  function choices() {
    clear(box);
    box.appendChild(h('p', { class: 'muted' }, 'What is wrong? We use reports to check listings; we don\'t ask who you are.'));
    box.appendChild(h('div', { class: 'report-opts' }, REPORT_ISSUES.map(function (it) {
      return h('button', { class: 'chip', type: 'button', onclick: function () { send(it[0]); } }, it[1]);
    }), h('button', { class: 'linkbtn', type: 'button', onclick: opener }, 'Cancel')));
  }
  function send(issue) {
    clear(box);
    box.appendChild(h('p', { class: 'muted' }, h('span', { class: 'spin' }), ' Sending…'));
    api('/listing-report', { method: 'POST', auth: false, timeout: 8000, body: { npi: p.npi, issue: issue } })
      .then(function () { clear(box); box.appendChild(h('p', { class: 'report-done' }, '✓ Thanks. We\'ll check this listing.')); })
      .catch(function (e) {
        clear(box);
        box.appendChild(h('p', { class: 'report-done' }, e && e.status === 429 ? '✓ Thanks, we already have your report for this listing.'
          : 'That didn\'t go through. Please try again later.'));
      });
  }
  opener();
  return box;
}

var CONDITIONS = [
  'Diabetes', 'High blood pressure', 'Heart disease', 'Asthma / COPD',
  'Mental health', 'Arthritis', 'Back or joint pain', 'Cancer care',
  'Kidney disease', 'Pregnancy / prenatal', 'Pediatric care', 'Weight management',
  'Sleep disorders', 'Preventive care / checkup'
];
// Insurance plans are loaded from /payers for the patient's own state, because
// Medicaid is rebranded per state and Blue Cross is a federation of state
// licensees. Providers pick from the same endpoint, which is what keeps
// takes_your_insurance an exact match instead of fuzzy string comparison.
var payerCache = {};          // state key -> [{name, local}]
function loadPayers(zip) {
  var key = zip || 'national';
  if (payerCache[key]) return Promise.resolve(payerCache[key]);
  var qs = /^\d{5}$/.test(String(zip || '')) ? '?zip=' + encodeURIComponent(zip) : '';
  return api('/payers' + qs, { auth: false, timeout: 8000 })
    .then(function (d) { payerCache[key] = d.payers || []; return payerCache[key]; })
    .catch(function () { return []; });
}

function accountSheet() {
  var p = state.profile || {};
  var mine = {};
  (p.conditions || []).forEach(function (c) { mine[c] = true; });

  var fFirst = h('input', { value: p.first_name || '', 'aria-label': 'First name' });
  var fLast  = h('input', { value: p.last_name || '', 'aria-label': 'Last name' });
  var fZip   = h('input', { value: p.zip || '', maxlength: '5', inputmode: 'numeric', 'aria-label': 'ZIP code' });
  var fDesc  = h('textarea', { maxlength: '1000', 'aria-label': 'Describe your health concern' });
  fDesc.value = p.concern_description || '';

  var fPayer = h('select', { 'aria-label': 'Insurance plan' },
    h('option', { value: '' }, 'Loading plans…'));
  var fOther = h('input', { value: '', placeholder: 'Name of your plan',
    hidden: true, 'aria-label': 'Name of your plan', style: 'margin-top:8px' });
  fPayer.addEventListener('change', function () { fOther.hidden = fPayer.value !== 'Other'; });

  // Options depend on the patient's ZIP, so they arrive asynchronously. Any
  // stored value the list doesn't contain (a plan since renamed, or free text
  // from before this existed) is preserved via "Other" rather than dropped.
  function paintPayers(list, zipUsed) {
    clear(fPayer);
    fPayer.appendChild(h('option', { value: '' }, 'Select your insurance'));
    var local = list.filter(function (x) { return x.local; });
    var national = list.filter(function (x) { return !x.local; });
    var known = list.some(function (x) { return x.name === p.insurance_payer; });

    function group(label, items) {
      if (!items.length) return;
      var g = h('optgroup', { label: label });
      items.forEach(function (x) {
        g.appendChild(h('option', { value: x.name, selected: x.name === p.insurance_payer }, x.name));
      });
      fPayer.appendChild(g);
    }
    group(zipUsed ? 'Plans in your area' : 'Plans', local);
    group(local.length ? 'National carriers' : 'Plans', national);

    if (!known && p.insurance_payer) {
      fPayer.appendChild(h('option', { value: 'Other', selected: true }, 'Other'));
      fOther.value = p.insurance_payer;
      fOther.hidden = false;
    }
  }
  loadPayers(p.zip).then(function (list) { paintPayers(list, !!p.zip); });
  // Changing ZIP changes which plans are on offer
  fZip.addEventListener('change', function () {
    if (/^\d{5}$/.test(fZip.value.trim())) {
      loadPayers(fZip.value.trim()).then(function (list) { paintPayers(list, true); });
    }
  });

  var boxes = CONDITIONS.map(function (c) {
    var cb = h('input', { type: 'checkbox', value: c, checked: !!mine[c] });
    return h('label', {}, cb, c);
  });
  var msg = h('div', { class: 'msg' });

  function save(btn) {
    btn.disabled = true;
    var payer = fPayer.value === 'Other' ? fOther.value.trim() : fPayer.value;
    var conds = boxes.map(function (l) { return l.firstChild; })
      .filter(function (cb) { return cb.checked; }).map(function (cb) { return cb.value; });
    api('/profile', { method: 'PUT', body: {
      first_name: fFirst.value, last_name: fLast.value, zip: fZip.value,
      insurance_payer: payer, conditions: conds, concern_description: fDesc.value.trim()
    } }).then(function () {
      return api('/profile');           // PUT does not echo the row back
    }).then(function (d) {
      state.profile = d.profile || state.profile;
      msg.className = 'msg ok'; msg.textContent = 'Saved.';
      btn.disabled = false; paintHeader();
    }).catch(function (err) {
      msg.className = 'msg err'; msg.textContent = err.message; btn.disabled = false;
    });
  }
  var saveBtn = h('button', { class: 'btn-full', type: 'button', onclick: function () { save(saveBtn); } }, 'Save changes');

  return sheet('Your account', [
    h('div', { class: 'two' },
      h('div', { class: 'field' }, h('label', {}, 'First name'), fFirst),
      h('div', { class: 'field' }, h('label', {}, 'Last name'), fLast)),
    h('div', { class: 'field' }, h('label', {}, 'ZIP code'), fZip),
    h('div', { class: 'field' }, h('label', {}, 'Insurance plan'), fPayer, fOther),
    h('div', { class: 'sec-label' }, 'Health concerns (optional)'),
    h('div', { class: 'checks' }, boxes),
    h('div', { class: 'field', style: 'margin-top:14px' }, h('label', {}, 'Anything else to note'), fDesc),
    saveBtn, msg,
    h('div', { class: 'sec-label' }, 'Appointments'),
    h('button', { class: 'act', type: 'button', onclick: function () { location.hash = '#/appointments'; } }, 'Your appointment requests'),
    h('div', { class: 'sec-label' }, 'Documents'),
    h('button', { class: 'act', type: 'button', onclick: function () { location.hash = '#/documents'; } }, '📄 Manage your documents'),
    h('div', { class: 'sec-label' }, 'Session'),
    h('button', { class: 'act danger', type: 'button', onclick: signOut }, 'Sign out'),
    h('div', { class: 'phi' }, 'Your health information is encrypted, visible only to you, and never sold or shared without your consent.')
  ]);
}

/* ---------- signing in --------------------------------------------------- */
// Sign-in and sign-up live on ONE page for both roles (auth.html, served at
// /signin and /join). A second patient-only copy here is what made a provider
// signing in on the patient page a dead end: it could only tell them they were
// on the wrong page. auth.html writes the same session key this app reads, so
// returning from it lands straight in the app.
// Guests search freely (2026-10-24; the directory is public data read with
// the publishable key). Booking, appointments, the account, documents and the
// AI helper need an account, so those routes open this sheet instead.
var SIGNED_IN_ROUTES = { account: 'see your account', documents: 'manage your documents', book: 'request an appointment',
  appointments: 'see your appointment requests', ask: 'use the "Not sure who to see?" helper' };
function signInSheet(what) {
  var asked = what === SIGNED_IN_ROUTES.ask && state.askDraft;
  return sheet('Sign in to continue', [
    h('p', { class: 'muted', style: 'margin-bottom:14px' }, asked
      ? 'We couldn\'t tell which kind of care "' + state.askDraft + '" means. Pick a specialty below, or sign in to describe it to our helper.'
      : 'Sign in to ' + what + '. Searching, details and phone numbers work without an account.'),
    asked ? h('button', { class: 'btn-full', type: 'button', onclick: function () { state.askDraft = ''; location.hash = '#/specialties'; } }, 'Browse all ' + SPECIALTIES.length + ' specialties') : null,
    h('a', { class: asked ? 'act' : 'btn-full', href: '/signin', style: 'display:block;text-align:center;text-decoration:none;margin-top:10px' }, 'Sign in'),
    h('p', { class: 'alt' }, 'New here? ', h('a', { href: '/join' }, 'Create an account'))
  ]);
}

/* ---------- misc ---------------------------------------------------------- */
// A destructive button that must be held (HoldConfirm, 2026-12-16); without
// the helper loaded it falls back to the old confirm dialog.
function holdBtn(cls, label, hint, run) {
  var b = h('button', { class: cls, type: 'button' }, label);
  if (window.HoldConfirm) HoldConfirm.wire(b, { hint: hint, onConfirm: run });
  else b.addEventListener('click', function () { if (window.confirm(hint)) run(); });
  return b;
}

function toast(text, isErr) {
  var t = document.getElementById('toast');
  if (!t) {
    t = h('div', { id: 'toast', role: 'status', 'aria-live': 'polite',
      style: 'position:fixed;left:50%;transform:translateX(-50%);bottom:20px;z-index:70;padding:10px 16px;' +
             'border-radius:999px;border:1px solid var(--hairline-2);background:var(--ground-2);font-size:13.5px' });
    document.body.appendChild(t);
  }
  t.style.color = isErr ? 'var(--danger)' : 'var(--text)';
  t.textContent = text;
  clearTimeout(t._h);
  t._h = setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 5000);
}

function paintHeader() {
  var guest = !state.session;
  $('#apptBtn').hidden = guest; $('#acctBtn').hidden = guest; $('#signinBtn').hidden = !guest;
  if (guest) return;
  var p = state.profile || {};
  var initial = (p.first_name || '?').trim().charAt(0).toUpperCase() || '?';
  $('#acctBtn').textContent = initial;
}

function bootstrap() {
  // One call doubles as the session probe and the profile fetch
  return api('/profile').then(function (d) {
    state.profile = d.profile || {};
    return d;
  }).catch(function (err) {
    if (err.status === 401) { state.session = null; }
    return null;
  });
}

// Listed lazily when the documents sheet opens. Failure is silent on purpose:
// the feature may simply be switched off, or the migration not yet run.
function loadDocuments() {
  return api('/doc-list').then(function (d) {
    var next = (d && d.documents) || [];
    var changed = next.length !== state.documents.length;
    state.documents = next;
    if (changed && route().name === 'documents') render();
  }).catch(function () {});
}

/* ---------- guided search (guided-search.js, 2026-12-22) ------------------ */
var guideEl = null;
var guide = GuidedSearch.create({
  h: h, clear: clear, labels: SPECIALTIES.map(function (x) { return x[0]; }), groups: DOOR_NAMES, blurb: DOOR_BLURB, radii: RADIUS_CHOICES,
  signedIn: function () { return !!state.session; },
  defaults: function () {
    var s = state.search, p = state.profile || {};
    return GuidedSearch.blank(s.origin ? '' : s.zip, DEFAULT_RADIUS, p.insurance_payer);
  },
  locateMe: locateMe, loadPayers: loadPayers,
  onStart: function () { track('step', 'guided_start'); },
  onAsk: function () { state.askDraft = ''; location.hash = '#/ask'; },
  onClose: function () { location.hash = ''; },
  onFinish: function (a, first) {
    if (first) track('step', 'guided_done');
    location.hash = '';
    hideGuide();
    if (state.search.mode === 'name') findEls.setMode('care');
    findEls.fill(a).then(function () {
      foldSearch();
      window.scrollTo(0, 0);
      var t = findEls.answers.querySelector('.gd-atitle');
      if (t) t.focus({ preventScroll: true });
    });
  }
});
// Shown first, then painted: a hidden heading cannot take the focus.
function showGuide(open) {
  if (!guideEl) { guideEl = h('section', { class: 'guide', 'aria-labelledby': 'gdTitle' }); guide.attach(guideEl); }
  if (!guideEl.isConnected) $('#main').appendChild(guideEl);
  guideEl.hidden = false; findEls.view.hidden = true;
  (open || guide.show)();
}
function hideGuide() {
  if (!guideEl || guideEl.hidden) return;
  guideEl.hidden = true; findEls.view.hidden = false;
  guide.left();
  repinPill();
  // A map laid out while hidden has no size.
  if (findMap.map) { findMap.map.invalidateSize(); paintMarkers(visibleResults(), true); }
}

/* ---------- keep the search through a language change (2026-12-23) ---------
   i18n.js reloads the page to change language, and calls keepSearch() first.
   The search waits in this tab's sessionStorage, is read once as the page
   starts and is removed as it is read. Nothing goes in the address bar.

   What is kept is a name from our own lists, never what was typed for a kind of
   care: that can be a symptom. So the "Also for diabetes" strip, which comes
   from the typed words, does not return. After a guided search, or one the
   helper chose from a description, only the specialty, place and distance do.

   The homepage (home.js) uses the same slot once to hand over what was typed
   there ({ typed: true, what, near }): it can be a symptom, so it too is
   removed as it is read and never goes in the address bar. */
var KEEP_KEY = 'pp.lang.search', KEEP_MS = 60000;
var bringingBack = false;    // a restored search is still loading
function keptCare(s) {
  if (s.procedure) return { kind: 'procedure', name: s.procedure.label };
  if (s.door) return { kind: 'door', name: s.door };
  if (s.first) return { kind: 'site', name: s.first };
  var sp = specialtyByLabel(s.label);
  if (sp && sp[1] === s.terms.join(',')) return { kind: 'specialty', name: sp[0] };
  // The helper's answer: our nearest specialty for the name it gave.
  var hit = s.label && s.label !== 'Providers' ? resolveQuery(s.label) : null;
  return hit && specialtyByLabel(hit.label) ? { kind: 'specialty', name: hit.label, helped: true } : null;
}
function keepSearch() {
  var s = state.search;
  if (!s) return;
  var k = { at: Date.now(), mode: s.mode, zip: s.zip, origin: s.origin, miles: s.miles, payer: s.payer, filters: s.filters, sort: s.sort };
  if (!s.ran && findEls) {   // nothing searched yet: the form, less the words in its first box
    var z = findEls.zip.value.trim();
    if (/^\d{5}$/.test(z)) { k.zip = z; k.origin = null; }
    k.miles = parseInt(findEls.miles.value, 10); k.payer = findEls.payer.value;
  }
  if (s.ran && s.mode === 'name') {
    // A symptom typed in the name box finds no one; it is not a name to keep.
    if (s.all.length || !relatedFor(s.text, '')) k.text = s.text;
  } else if (s.ran) {
    k.care = keptCare(s);
    if (s.guided || !k.care || k.care.helped) k = { at: k.at, mode: 'care', care: k.care, zip: k.zip, origin: k.origin, miles: k.miles };
  }
  try { sessionStorage.setItem(KEEP_KEY, JSON.stringify(k)); } catch (e) { /* private mode: the page starts afresh, as before */ }
}
window.PPKeepSearch = keepSearch;

// Read once and gone, whatever it says. Null when there is nothing to use.
function takeKept() {
  var raw = null;
  try { raw = sessionStorage.getItem(KEEP_KEY); sessionStorage.removeItem(KEEP_KEY); } catch (e) { return null; }
  try { var k = JSON.parse(raw); return k && Date.now() - k.at < KEEP_MS ? k : null; } catch (e) { return null; }
}
// Fills a new search from what was kept, through our own lists. True when it can run.
function bringBack(s, k) {
  var o = k.origin;
  if (o && isFinite(o.lat) && isFinite(o.lng) && o.label) { s.origin = { lat: +o.lat, lng: +o.lng, label: String(o.label), zip: /^\d{5}$/.test(o.zip) ? o.zip : '' }; s.zip = s.origin.zip; }
  else if (/^(\d{5})?$/.test(k.zip)) s.zip = k.zip;
  if (RADIUS_CHOICES.indexOf(k.miles) !== -1) s.miles = k.miles;
  if (typeof k.payer === 'string') s.payer = k.payer;
  if (k.filters) Object.keys(s.filters).forEach(function (f) { s.filters[f] = k.filters[f] === true; });
  if (/^(best|near|verified)$/.test(k.sort)) s.sort = k.sort;
  if (k.mode === 'name') { s.mode = 'name'; s.text = String(k.text || ''); return !!s.text; }
  var c = k.care, n = c && c.name, sp = null, hit = null;
  if (!c) return false;
  if (c.kind === 'procedure') hit = ProcedureFinder.PROCEDURES.filter(function (p) { return p.label === n; }).map(function (p) { return { label: p.label, terms: [p.label], procedure: p }; })[0];
  else if (c.kind === 'door' && DOOR_NAMES.indexOf(n) !== -1) hit = doorHit(n);
  else if (c.kind === 'site') hit = resolveQuery(n);
  else if ((sp = specialtyByLabel(n))) hit = { label: sp[0], terms: sp[1].split(',') };
  if (!hit) return false;
  s.label = hit.label; s.text = hit.text || hit.label; s.terms = hit.terms; s.door = hit.door || null; s.procedure = hit.procedure || null; s.first = hit.first || '';
  return hasPlace(s);
}
function takeRestored(s) { var r = !!s.restored; s.restored = false; return r; }
function comingBack() { return sheet('Provider', [h('p', { class: 'muted', role: 'status' }, h('span', { class: 'spin' }), 'Loading this listing…')]); }
// The first paint of the page, with the kept search when there is one.
function firstRender() {
  var k = takeKept(), run = false;
  if (k && k.typed) {
    render();
    setTimeout(function () { if (findEls) findEls.typed(String(k.what || '').slice(0, 200), String(k.near || '').slice(0, 200)); }, 0);
    return;
  }
  if (k) {
    state.search = newSearch();
    run = state.search.restored = bringingBack = bringBack(state.search, k);
    // The listing left open was already counted as opened.
    if (run && route().name === 'p') sheetSeen = route().arg;
  }
  render();
  if (run) runProviderSearch();
}

/* ---------- router / render ----------------------------------------------- */
function route() {
  var hash = location.hash || '';
  var parts = hash.replace(/^#\/?/, '').split('/');
  return { name: parts[0] || '', arg: parts[1] || '' };
}

// The find view (search bar, results, map) is built once and kept: sheets open
// over it, so opening a listing or the account never rebuilds the map.
var findMounted = false;
function unmountFind() {
  findMounted = false; findEls = null;
  if (findMap.map) { try { findMap.map.remove(); } catch (e) {} }
  findMap = { map: null, layer: null, ring: null, markers: {} };
}

// The page's one h1, inside <main> so it sits in a landmark; render() empties
// main, so it is added back each time (screen readers navigate by it).
function pageTitle() { return h('h1', { class: 'sr-only' }, 'ProviderPulse: find care near you'); }

function render() {
  var main = $('#main');
  document.querySelectorAll('.scrim, .sheet').forEach(function (n) { n.remove(); });

  var r = route();
  if (r.name !== 'p') sheetSeen = null;
  var authed = !!state.session;
  $('#hdr').hidden = false;
  // The old sign-in links (#/join, #/login) go to the one sign-in page.
  if (!authed && (r.name === 'join' || r.name === 'login')) { location.href = r.name === 'join' ? '/join' : '/signin'; return; }

  paintHeader();
  if (!findMounted) {
    if (!state.search) state.search = newSearch();
    clear(main); main.appendChild(pageTitle());
    main.appendChild(findView());
    findMounted = true;
  }

  if (r.name === 'guide') { showGuide(); return; }
  hideGuide();

  if (!authed && SIGNED_IN_ROUTES[r.name]) document.body.appendChild(signInSheet(SIGNED_IN_ROUTES[r.name]));
  else if (r.name === 'p' && r.arg) document.body.appendChild(detailSheet(r.arg));
  else if (r.name === 'account') document.body.appendChild(accountSheet());
  else if (r.name === 'documents') { document.body.appendChild(documentsSheet()); loadDocuments(); }
  else if (r.name === 'specialties') document.body.appendChild(specialtiesSheet());
  else if (r.name === 'book' && r.arg) document.body.appendChild(bookSheet(r.arg));
  else if (r.name === 'callback' && r.arg) document.body.appendChild(callbackSheet(r.arg));
  else if (r.name === 'appointments') document.body.appendChild(appointmentsSheet());
  else if (r.name === 'ask') document.body.appendChild(askSheet());
  else if (state.reviewing) document.body.appendChild(reviewEl());
}

/* ---------- wire up ------------------------------------------------------- */
window.addEventListener('hashchange', render);
// Two guided screens can share a step number, so Back between them changes no hash.
window.addEventListener('popstate', function () { if (route().name === 'guide' && findEls) showGuide(); });
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && location.hash && route().name !== 'guide') closeSheet();
});
// The list is in use once it is tapped, typed in or scrolled, until the next search.
['pointerdown', 'keydown', 'scroll'].forEach(function (ev) {
  document.addEventListener(ev, function (e) {
    if (!findEls || !state.search || state.search.loading) return;
    var t = e.target;
    if (!t) return;
    if (ev === 'scroll' && !((t === document ? window.scrollY : t.scrollTop) > 4)) return;
    if (t === document || findEls.body.contains(t) || findEls.filters.contains(t)) listTouched = true;
  }, { capture: true, passive: true });
});
// Counters (UX plan 3.1): one page view, and every tap on a phone number.
track('view');
document.addEventListener('click', function (e) {
  var a = e.target && e.target.closest ? e.target.closest('a[href^="tel:"]') : null;
  if (a && !a.hasAttribute('data-no-count')) {
    // Tapped before the claimed list arrived: count it once we know whose lead it is.
    var mine = a.getAttribute('data-lead-npi'), maybe = a.getAttribute('data-maybe-npi');
    if (mine || !maybe) track('step', 'call_tap', mine);
    else loadRegistered().then(function () { track('step', 'call_tap', registeredNpis[maybe] ? maybe : null); });
  }
}, true);
$('#acctBtn').addEventListener('click', function () { location.hash = '#/account'; });
$('#apptBtn').addEventListener('click', function () { location.hash = '#/appointments'; });

loadRegistered();
state.session = loadSession();
loadCallbacksOpen();
if (state.session) {
  // A restored session may already be past expiry; refresh first so the patient
  // is not bounced to the sign-in gate for a token we can silently renew.
  var boot = (state.session.expiresAt - 60000 < Date.now())
    ? doRefresh().then(function (ok) { if (!ok) { state.session = null; clearSession(); } })
    : Promise.resolve(scheduleRefresh());
  boot.then(function () { return state.session ? bootstrap() : null; }).then(firstRender);
} else {
  firstRender();
}

})();
