/* ask-box.js: reads "kids dentists near 38017" for the market dashboard's one-line
 * search (2026-12-28). No network, no AI and no page: read() splits the line into who
 * and where, care() says which of our specialties or exact types the words mean, and
 * where() says whether a place is one we know. dashboard-ask.js does the rest.
 *
 * Nothing is guessed in silence. A corrected spelling comes back in `read`, words that
 * had no effect in `unused`, and words we do not know come back with close matches.
 * Dual-exported: window.AskBox in the browser, module.exports under Node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./specialty-words.js'), require('./specialties.js'), require('./taxonomy-map.js'), require('./places.js'), require('./big-cities.js'), require('./zip-state.js'), require('./procedure-finder.js'));
  else root.AskBox = factory(root.SpecialtyWords, SPECIALTIES, root.TaxonomyMap, root.Places, root.BigCities, root.ZipState, root.ProcedureFinder);
})(typeof self !== 'undefined' ? self : this, function (Words, SPECIALTIES, TaxonomyMap, Places, BigCities, ZipState, ProcedureFinder) {
  'use strict';
  var NEAR_MILES = 10, MAX_MILES = 50;      // "near" a ZIP or an address: patient search's own first distance
  function norm(t) { return String(t || '').toLowerCase().replace(/[\u2018\u2019']/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function clean(t) { return String(t || '').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').replace(/^[\s,.;:!?-]+|[\s,;:!?-]+$/g, '').trim(); }

  /* ---------- who, and where ------------------------------------------------- */
  var NUMBERS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, 'twenty five': 25, thirty: 30, fifty: 50 };
  var NUM = '(\\d{1,3}(?:\\.\\d+)?|' + Object.keys(NUMBERS).sort(function (a, b) { return b.length - a.length; }).join('|') + ')';
  var UNIT = '(?:[\\s-]*(miles?|mi|kilomet(?:er|re)s?|kms?))\\b\\.?(?!\\s+(?:rd|road|st|street|ave|avenue|blvd|boulevard|hwy|highway|ln|lane|pkwy|parkway)\\b)';     // not "8 Mile Rd", nor "48201 MI"
  var DIST = new RegExp('(?:\\b(?:with\\s?in|inside|in|up to|less than|under|about|around)\\s+)?(?:\\ba\\s+)?\\b' + NUM + UNIT + '(?:\\s+(?:radius|away|drive))?(?:\\s+(?:of|from|around|to|near))?', 'i');
  // Travel words must go with it: "24 hour pharmacy" is about opening hours.
  var TIME = '(\\d+)[\\s-]*(minutes?|mins?|hours?|hrs?)\\b', GO = '(?:\\s+(?:drive|away|walk|by car))', FROM = '(?:\\s+(?:of|from|to))';
  var MINUTES = new RegExp('\\b(?:with\\s?in|about|under|less than)\\s+' + TIME + GO + '?' + FROM + '?|\\b' + TIME + '(?:' + GO + FROM + '?|' + FROM + ')', 'i');
  var PREP = /\s(in and around|close to|next to|in|near|nearby|around|by|at|inside|across|serving|on)\s+(?=\S)/gi;
  var LEAD = /^(?:please|show|find|get|give|list|search|look|looking|see|map|i|we|want|need|to|me|us|all|every|any|some|the|a|an|for|of|best|top|good|where|are|is|there|who|how|many|what|can|you|my|a list)\s+/i;
  function lead(t) { var was; do { was = t; t = t.replace(LEAD, ''); } while (t !== was); return t; }

  // Words this search cannot use (2026-12-28). They come out of the line before it is read, so they
  // never hide a specialty or a place, and the page names each one.
  var PLANS = '(?:medicaid|medicare|tenncare|tricare|aetna|cigna|humana|united ?healthcare|blue cross(?: blue shield)?|bcbs|kaiser|ambetter|molina|amerigroup)';
  var TONGUE = '(?:spanish|english|chinese|mandarin|cantonese|russian|arabic|french|creole|haitian|korean|hindi|urdu|bengali|punjabi|polish|portuguese|vietnamese|tagalog|italian|greek|hebrew|yiddish|german|japanese|farsi|asl|sign language)';
  var DAYS = '(?:now|late|early|today|tonight|tomorrow|(?:on )?(?:the )?(?:weekends?|evenings?|nights?|(?:mon|tues|wednes|thurs|fri|satur|sun)days?)|24 hours|24/7)';
  var PHRASES = new RegExp('\\b(?:' + [
    '(?:(?:that|who|which|and)\\s+)?(?:also\\s+)?(?:are\\s+|is\\s+)?(?:takes?|taking|accepts?|accepting)\\s+(?:new patients?|walk-ins|cash|(?:' + PLANS + '|and|or)(?:\\s+(?:' + PLANS + '|and\\b|or\\b))*(?: insurance)?|(?:\\w+\\s+){0,2}insurance)',
    '(?:with|on|under)\\s+' + PLANS, 'new patients welcome',
    '(?:with )?no insurance', 'without insurance', 'uninsured',
    '(?:(?:that|who|which)\\s+)?(?:(?:is|are)\\s+)?open(?:\\s+' + DAYS + ')+', '24/7', '24[\\s-]?hours?', 'same[\\s-]day(?: appointments?)?',
    '(?:(?:that|who)\\s+)?(?:speaks?|speaking)\\s+' + TONGUE, TONGUE + '[\\s-]speaking', 'bilingual',
    '\\w+[\\s-](?:friendly|owned)', '(?:top|best|highly|highest|well)[\\s-](?:rated|reviewed|recommended)', 'with (?:good|great|the best) reviews',
    'asap', 'as soon as possible', 'right away', 'urgently', 'this week',
    'for (?:my |our |a |an |the )?(?:dad|father|mom|mother|husband|wife|parents?|grandma|grandpa|grandmother|grandfather|seniors?|elderly|adults?|men|teens?|couples?|family|myself|me)'
  ].join('|') + ')(?![\\w-])', 'gi');
  function without(t) {
    var dropped = [];
    t = clean(t.replace(PHRASES, function (m) { dropped.push(clean(m).toLowerCase()); return ' '; }));
    return { t: t, dropped: dropped };
  }
  // "this neighborhood tribeca", "the area of Tribeca", "downtown area Memphis", "Tribeca area".
  function placeOnly(t) {
    var was;
    do { was = t; t = clean(t.replace(/^(?:(?:this|that|the|my|our)\s+)?(?:(?:downtown\s+)?(?:neighbou?rhood|area|vicinity)(?:\s+(?:of|in|called|around|near))?|(?:city|town|borough|village)\s+of)\s+(?=\S)/i, '').replace(/^(?:me|here)[\s,]+(?=\S)/i, '')); } while (t !== was);
    t = t.replace(/^the\s+(?=(?:upper|lower|east|west|north|south|mid\w*|downtown|uptown|financial|mission|castro|french)\b)/i, '');     // and "the Bronx" as it is
    return /\b(bay|metro|tri-?state) area$/i.test(t) ? t : clean(t.replace(/\s+(?:neighbou?rhood|area|vicinity)$/i, ''));
  }

  // Services of two words or more, held together so the place starts after the whole name (2026-12-28).
  // "Wound care germantown tn" was read as one long place, and "sleep study memphis" as "study memphis".
  var SERVICES = new RegExp('\\b(?:' + ['wound (?:care|healing|clinic|center)', '(?:sleep|hearing|nerve conduction) stud(?:y|ies)', 'root canals?', 'hair (?:loss|removal|transplant)', 'laser hair removal', 'contact lens(?:es)?',
    'iv (?:therapy|infusions?|drips?|hydration)', 'x[ -]?rays?', 'blood (?:work|draws?|tests?|pressure|sugar)', 'lab ?work', '(?:sports?|school|dot|annual|yearly|camp|immigration) (?:physicals?|exams?)', 'physical exams?', 'anger management',
    'compression (?:socks|stockings|hose)', 'gastric (?:bypass|sleeve)', 'weight loss(?: surgery)?', 'radiation (?:therapy|treatments?)', 'pulmonary rehab', 'pelvic floor(?: therapy)?', 'minute clinics?', 'dry needling', 'covid (?:tests?|testing|shots?|vaccines?)',
    'drug (?:tests?|testing|screens?|screening)', 'memory care', 'pressure ulcers?', 'bed sores?', 'hospital beds?', 'burn (?:care|center|clinic|unit)s?', 'hyperbaric (?:chamber|oxygen|medicine|therapy)(?: therapy)?', 'stem cell(?: therapy)?', 'tubal ligation'].join('|') + ')(?![\\w-])', 'gi');
  function together(t) { return t.replace(SERVICES, function (m) { return m.replace(/ /g, '~'); }); }
  function apart(t) { return t.replace(/~/g, ' '); }
  // What follows the name of a care and belongs to it, never to the place: "teeth cleaning", "knee replacement".
  var AFTER = /^(clinics?|tests?|testing|exams?|centers?|offices?|practices?|treatments?|services?|care|hospitals?|specialists?|removal|biops(?:y|ies)|transplants?|screenings?|cleanings?|implants?|whitening|repairs?|replacements?|evaluations?|assessments?|supplies|tanks?|education|class|classes|surgery|therapy|shots?|scans?|refills?|fillings?|extractions?|fittings?|injections?|rehab|machines?|monitoring|consultations?|aids?|labs?)$/i;

  // { what, place, miles, near, notes, dropped } from the line as typed. what or place is '' when it is not there.
  function split(line) {
    var free = without(clean(line).replace(/\s+(please|thanks|thank you)$/i, '').replace(/\bwalk[\s-]?in\b/gi, 'walk-in')), t = free.t, m;
    var out = { what: '', place: '', miles: 0, near: false, notes: [], dropped: free.dropped };
    if (!t) { t = clean(line); out.dropped = []; }
    t = together(t);
    // "near me in Brooklyn" is Brooklyn.
    t = t.replace(/\b(?:near|around|close to|by) me,?\s+(?=(?:in|near|around|at)\s+\S)|\bnearby\s+(?=in\s)/i, '');
    // "Carmel, IN 46032" and "Portland, OR 97201": states, not the words in and or. done() puts them back.
    t = t.replace(/(,\s*)(in|or)(?=,?\s+\d{5}\b)/gi, function (x, a, w) { return a + HELD + w[1].toUpperCase(); });
    if (/\s(in|near|around|at|by)\s.*\s(IN|OR),?\s+\d{5}\b/.test(t)) t = t.replace(/\s(IN|OR)(?=,?\s+\d{5}\b)/g, function (x, w) { return ' ' + HELD + w[1]; });
    if ((m = MINUTES.exec(t))) {
      out.notes.push('Travel time can\u2019t be searched, so \u201c' + clean(m[0]) + '\u201d was read as within ' + NEAR_MILES + ' miles.');
      t = t.slice(0, m.index) + ' near ' + t.slice(m.index + m[0].length);
      out.near = true;
    }
    if ((m = DIST.exec(t))) {
      var n = NUMBERS[m[1].toLowerCase()] || parseFloat(m[1]);
      if (/^k/i.test(m[2])) { n = Math.max(1, Math.round(n * 0.621)); out.notes.push('\u201c' + clean(m[0]) + '\u201d was read as ' + n + (n === 1 ? ' mile.' : ' miles.')); }
      if (n > MAX_MILES) { out.notes.push('The search goes up to ' + MAX_MILES + ' miles, so ' + n + ' was read as ' + MAX_MILES + '.'); n = MAX_MILES; }
      if (n > 0) {
        out.miles = n;
        var before = clean(t.slice(0, m.index)), after = clean(t.slice(m.index + m[0].length));
        t = before && after ? before + ' near ' + after : !after ? before : 'near ' + after;
      }
    }
    t = clean(' ' + t);
    if ((m = /^(in|near|around|close to|by|at)\s+(.+)$/i.exec(t))) {     // "in Queens, dentists"
      var parts = m[2].split(/\s*,\s*/), last = parts.length > 1 && care(parts[parts.length - 1]);
      if (last && (last.label || last.codes) && !where(parts[parts.length - 1])) { out.what = parts.pop(); out.place = parts.join(', '); }
      else out.place = m[2];
      out.near = out.near || !/^(in|at)$/i.test(m[1]);
      return done(out);
    }
    // The last "in" or "near" with a place after it. "Doctors in training" has no place.
    var at = null; PREP.lastIndex = 0;
    while ((m = PREP.exec(t))) { at = { i: m.index, n: m[0].length, w: m[1].toLowerCase() }; PREP.lastIndex = m.index + 1; }
    if (at) {
      out.what = t.slice(0, at.i); out.place = t.slice(at.i + at.n); out.near = out.near || !/^(in|at|inside|across|on)$/.test(at.w);
      // "near 38017 in TN", "at Harlem in Manhattan": an earlier one may start the place.
      var first; PREP.lastIndex = 0;
      while ((first = PREP.exec(t)) && first.index < at.i) {
        var mid = clean(t.slice(first.index + first[0].length, at.i));
        if (/^\d{5}$/.test(mid) || where(mid)) { out.what = t.slice(0, first.index); out.place = mid + (/^\d{5}$/.test(mid) ? '' : ', ' + out.place); out.near = out.near || !/^(in|at|inside|across|on)$/i.test(first[1]); break; }
        PREP.lastIndex = first.index + 1;
      }
      return done(out);
    }
    // Nothing between them: "cardiologists 38017", "Memphis dentists". The longest run of words
    // at either end that we know as care, with a place left over.
    var w = t.split(' '), k, ok = function (c) { return (c.label || c.codes || c.all) && !c.unused.length && !c.read; };
    if (where(t)) { out.place = t; return done(out); }
    var both = t.split(/\s+(?:and|or)\s+/i);
    if (both.length === 2 && where(both[0]) && where(both[1])) { out.place = t; return done(out); }     // "Dallas and Austin"
    // "Podiatrists midtown memphis": everything after the last word about care is the place, the whole of it.
    for (k = w.length; k > 0 && !careWord(w[k - 1]); ) k--;
    // "Pain clinic little rock", "vision test sioux falls"; "center city" is a place.
    if (k) while (k < w.length - 1 && AFTER.test(w[k]) && !/^city$/i.test(w[k + 1])) k++;
    var rest = clean(w.slice(k).join(' ').replace(/^(?:(?:for|of|and|or|a|an|to)\s+)+(?=\S)/i, '')), headed = k && rest && !FILLER.test(norm(rest)) && care(w.slice(0, k).join(' '));
    if (headed && (headed.label || headed.codes || headed.all || headed.choose)) { out.what = w.slice(0, k).join(' '); out.place = rest; return done(out); }
    // A place we know at one end comes first, the longest: "cardiology New York City".
    for (k = 1; k < w.length; k++) {
      var tail = where(w.slice(k).join(' '));
      // "Painesville, OH" is one place, and "heart doctors TX" is not.
      if (tail && (!/^[A-Z]{2}$/.test(tail) || ok(care(w.slice(0, k).join(' '))))) { out.what = w.slice(0, k).join(' '); out.place = w.slice(k).join(' '); return done(out); }
      if (where(w.slice(0, -k).join(' '))) { out.what = w.slice(-k).join(' '); out.place = w.slice(0, -k).join(' '); return done(out); }
    }
    var whole = care(t);
    if (ok(whole) || w.length > 1 && whole.read && !whole.unused.length) { out.what = t; return done(out); }
    for (k = w.length - 1; k > 0; k--) {
      var tries = [[w.slice(0, k), w.slice(k)], [w.slice(w.length - k), w.slice(0, w.length - k)]];
      for (var j = 0; j < 2; j++) if (ok(care(tries[j][0].join(' ')))) { out.what = tries[j][0].join(' '); out.place = tries[j][1].join(' '); return done(out); }
    }
    // "Denton" is a city, and "dentits" a typo: the map service is asked before a word like that is read as care.
    out.either = w.length === 1 && !!(whole.label || (whole.close || []).length);
    if (whole.label && !out.either) out.what = t; else out.place = t;
    return done(out);
  }
  var HELD = '\u0001';
  function freed(t) { return t.replace(/\u0001N/g, 'IN').replace(/\u0001R/g, 'OR'); }
  function done(o) {
    o.what = clean(lead(clean(o.what) + ' ')); o.place = clean(o.place);
    var two = o.place.split(/\s+(?:and|or)\s+|\s*[&\/+]\s*/i);
    if (two.length > 1 && !where(o.place) && where(two[0]) && where(two[two.length - 1])) { o.two = two; o.place = ''; }
    o.what = apart(freed(o.what)); o.place = placeOnly(apart(freed(o.place)));
    // "No insurance in Memphis" is asking for low-cost care, not only describing it.
    var free = o.dropped.filter(function (x) { return /insurance|uninsured/.test(x) && !/^(takes?|accept)/.test(x); })[0];
    if (free && (!o.what || BROAD.test(norm(o.what)))) { o.what = 'no insurance'; o.dropped = o.dropped.filter(function (x) { return x !== free; }); }
    if (/^(me|here|my (area|location|place)|us)$/i.test(o.place)) { o.here = true; o.place = ''; }
    return o;
  }

  /* ---------- the words for care ---------------------------------------------- */
  // Everyday words, spelled right: what a typo is compared with.
  var KNOWN = ('doctor doctors dentist dentists dental dentistry heart cardiologist cardiologists cardiology kidney kidneys skin dermatologist dermatologists dermatology eye eyes foot feet lung lungs brain nerve nerves bone bones ' +
    'baby babies kids children child childrens pediatric pediatrics pediatrician pediatricians women womens cancer stomach allergy allergies hormone hormones thyroid diabetes arthritis back pain surgeon surgeons surgery plastic general ' +
    'orthopedic orthopedics orthopedist orthodontist orthodontists podiatrist podiatrists podiatry chiropractor chiropractors chiropractic physical therapy therapist therapists occupational speech language hearing audiologist audiologists audiology ' +
    'psychiatrist psychiatrists psychiatry psychologist psychologists psychology counselor counselors counseling mental health shrink shrinks autism behavior optometrist optometrists optometry ophthalmologist ophthalmologists ophthalmology ' +
    'neurologist neurologists neurology urologist urologists urology nephrologist nephrologists nephrology oncologist oncologists oncology gastroenterologist gastroenterologists gastroenterology pulmonologist pulmonologists endocrinologist endocrinologists endocrinology ' +
    'rheumatologist rheumatologists rheumatology gynecologist gynecologists gynecology obstetrician obstetricians obstetrics midwife midwives hematologist radiologist radiologists radiology pathologist family medicine primary care internist internists ' +
    'nurse nurses practitioner practitioners physician physicians assistant assistants pharmacy pharmacies pharmacist pharmacists hospital hospitals clinic clinics urgent emergency nursing home homes hospice palliative acupuncture acupuncturist acupuncturists massage ' +
    'dietitian dietitians nutritionist nutritionists nutrition genetic genetics infectious disease sleep dialysis x ray xray scan imaging laboratory specialist specialists immunologist allergist allergists throat nose sports injury vein wound laser provider providers').split(' ');
  var KNOWN_SET = {}; KNOWN.forEach(function (w) { KNOWN_SET[w] = 1; });
  var TYPOS = { hart: 'heart', docter: 'doctor', docters: 'doctors', dr: 'doctor', drs: 'doctors', docs: 'doctors', doc: 'doctor', dentest: 'dentist', kidny: 'kidney', theripist: 'therapist', theripy: 'therapy', opthamologist: 'ophthalmologist', opthomologist: 'ophthalmologist',
    gyno: 'gynecologist', gynos: 'gynecologists', obgyns: 'obgyn', derm: 'dermatology', derms: 'dermatology', cardio: 'cardiology', ortho: 'orthopedics', childrens: 'children', kid: 'kids', peds: 'pediatrics', physio: 'physical therapy', pts: 'physical therapists', pt: 'physical therapist', ot: 'occupational therapist',
    physiotherapist: 'physical therapist', physiotherapists: 'physical therapists', physiotherapy: 'physical therapy', psych: 'mental health', onc: 'oncology', uro: 'urology', pulm: 'pulmonology', endo: 'endocrinology', neuro: 'neurology', gastro: 'gastroenterology', rheum: 'rheumatology', nephro: 'nephrology', chiro: 'chiropractor', chiros: 'chiropractors' };
  // Common short names are not misspellings: they are read without a note.
  var SHORT = /^(dr|drs|docs?|gynos?|obgyns|derms?|cardio|ortho|childrens|kid|peds|physio\w*|pts?|ot|psych|chiros?|onc|uro|pulm|endo|neuro|gastro|rheum|nephro)$/;
  // Optimal string alignment: two letters swapped are one mistake.
  function distance(a, b) {
    var d = [], i, j;
    for (i = 0; i <= a.length; i++) { d[i] = [i]; for (j = 1; j <= b.length; j++) d[i][j] = i ? 0 : j; }
    for (i = 1; i <= a.length; i++) for (j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[a.length][b.length];
  }
  var allowed = function (w) { return w.length >= 7 ? 2 : w.length >= 4 ? 1 : 0; };
  // One word put right, or itself. Two different words equally close is no answer.
  function spell(w) {
    if (TYPOS[w]) return TYPOS[w];
    if (KNOWN_SET[w] || Words.REAL_WORDS[w] || !allowed(w)) return w;
    var best = w, bestD = allowed(w) + 1, tie = false;
    KNOWN.forEach(function (k) {
      if (k[0] !== w[0] || Math.abs(k.length - w.length) > 2) return;
      var x = distance(w, k);
      if (x < bestD) { best = k; bestD = x; tie = false; } else if (x === bestD && k.replace(/s$/, '') !== best.replace(/s$/, '')) tie = true;
    });
    return tie || bestD > allowed(w) ? w : best;
  }

  // Broad words: every kind of provider.
  var BROAD = /^(everyone|everything|everybody|(all )?(kinds of |types of )?(doctors?|physicians?|providers?|clinicians?|clinics?|practices?|specialists?|healthcare|health care|medical|medical (care|clinics?|practices?|providers?|offices?)|doctors? offices?|health (care )?providers?|doctors and clinics|specialties|specialities))$/;
  // Words about a clinician that we hold no data on, or do not filter by. They are taken out and named.
  var EXTRA = /\b(female|male|wom[ae]n(?!'?s| health| clinics?| care)|lady|black|african[\s-]american|white|caucasian|asian|hispanic|latin[aox]|indian|native american|arab|middle eastern|jewish|muslim|christian|catholic|gay|lesbian|lgbtq?|queer|spanish|cheap|cheapest|affordable|inexpensive|best|nearest|closest|new|local|top|good|great|nice|experienced|young|old[\s-]school|old|private|independent)\b/g;
  // "Dentist who is good with kids": what follows is said and not used, when the words before it are care by themselves.
  var CLAUSE = /\s(?:that|who|which|with|without|under|rated)\s.*$/;

  // Professions that share one of our specialties with others: typed by name, the exact type is meant.
  // classification (and specialization) in the NUCC table; label: the specialty the answer is about.
  var NARROW = [
    [/\bhyperbaric/, 'Urgent care & emergency', ['207PE0005X', '2083P0011X'], 'Hyperbaric medicine'],
    [/\b(kids?|child|children|childrens|pediatric)\b.*\b(dent\w*)|\bpedodont/, 'Dental', ['1223P0221X'], 'Pediatric Dentistry'],
    [/\bnurse practitioners?\b|\bnps?\b/, 'Primary care / family doctor', '363L', 'Nurse practitioners'],
    [/\b(heart|cardiac|cardiothoracic|thoracic|open heart) (surg|bypass)/, 'Heart / cardiology', ['208G00000X'], 'Heart and chest surgeons'],
    [/\borthodont/, 'Dental', ['1223X0400X'], 'Orthodontics'], [/\bperiodont/, 'Dental', ['1223P0300X'], 'Periodontics'], [/\bendodont|\broot canal/, 'Dental', ['1223E0200X'], 'Endodontics'],
    [/\b(oral|maxillofacial) (surg|and max)/, 'Dental', ['1223S0112X', '204E00000X'], 'Oral and maxillofacial surgery'],
    [/\b(kids?|child|children|childrens|pediatric|adolescent)\b.*\bpsychiat/, 'Mental health & counseling', ['2084P0804X'], 'Child & Adolescent Psychiatry'],
    [/\bpsychiatr/, 'Mental health & counseling', ['2084P0800X', '2084P0804X', '2084P0802X', '2084P0805X', '2084P0015X'], 'Psychiatry'],
    [/\bpsycholog/, 'Mental health & counseling', '103T', 'Psychologists'], [/\bsocial work/, 'Mental health & counseling', '1041', 'Social workers'],
    [/\boptometr/, 'Eye care', '152W', 'Optometrists'], [/\bophthalmolog/, 'Eye care', '207W', 'Ophthalmology'],
    [/\bacupunctur/, 'Acupuncture, massage & naturopathy', '1711', 'Acupuncturists'], [/\bmassage/, 'Acupuncture, massage & naturopathy', '2257', 'Massage therapists'],
    [/\bmidwi(fe|ves)/, "Women's health / OB-GYN", ['367A00000X', '176B00000X', '175M00000X'], 'Midwives'],
    [/\boccupational therap/, 'Physical & occupational therapy', '225X', 'Occupational therapists'],
    [/\bphysiatr/, 'Physical & occupational therapy', '2081', 'Physical medicine & rehabilitation']
  ];
  // A plain job name means the people in that job (2026-12-28). "Pediatricians" counted pediatric dentists
  // and school counselors, because the specialty Pediatrics holds everyone who looks after children.
  // [type name, label, codes (whole, or how they start; * is every physician the specialty has), the words, what to offer beside it]. A specialty's own
  // name ("pediatrics", "cardiology") stays the whole specialty, and is offered.
  var JOBS = [
    ['Pediatric physicians', 'Pediatrics (children)', '*', 'pediatrician|pediatric doctor|pediatric physician|pediatrics doctor|kid doctor|child doctor|children doctor', ['Pediatric nurse practitioners']],
    ['Cardiologists', 'Heart / cardiology', '207RC00 207RA0001X 207RA0002X 207RI0011X 207UN0901X 2080P0202X', 'cardiologist|cardiology doctor|cardiology physician|heart doctor|cardiac doctor|heart specialist'],
    ['Dermatologists', 'Skin / dermatology', '207N', 'dermatologist|dermatology doctor|skin doctor|skin specialist'],
    ['Psychiatrists', 'Mental health & counseling', '2084P0800X 2084P0802X 2084P0804X 2084P0805X 2084P0015X 2084F0202X', 'psychiatrist|psychiatry doctor|psychiatric doctor', ['Psychiatric nurse practitioners']],
    ['Neurologists', 'Brain & nerves / neurology', '2084N 2084A2900X 2084B0040X 2084E0001X 2084P0005X 2084P0301X 2084V0102X', 'neurologist|neurology doctor|brain doctor|nerve doctor'],
    ['Neurosurgeons', 'Brain & nerves / neurology', '207T', 'neurosurgeon|neurological surgeon|brain surgeon'],
    ['Urologists', 'Urology', '208800000X 2088', 'urologist|urology doctor'],
    ['Obstetricians and gynecologists', "Women's health / OB-GYN", '207V', 'gynecologist|obstetrician|ob gyn doctor|obgyn doctor|gynecology doctor|obstetrician and gynecologist|gyn doctor|ob doctor', ["Women's health nurse practitioners"]],
    ['Oncologists', 'Cancer care / oncology', '207RH0003X 207RX0202X 207VX0201X 2080P0207X 2085R0001X 2086X0206X', 'oncologist|oncology doctor|cancer doctor|cancer specialist'],
    ['Hematologists', 'Cancer care / oncology', '207RH0000X 207RH0003X 2080P0207X', 'hematologist|hematology doctor|blood doctor'],
    ['Orthopedic surgeons', 'Orthopedics & sports injury', '207X', 'orthopedist|orthopaedist|orthopedic surgeon|orthopaedic surgeon|orthopedic doctor|orthopedics doctor|bone doctor|ortho doctor'],
    ['Podiatrists', 'Foot & ankle / podiatry', '213E', 'podiatrist|foot doctor|podiatry doctor'],
    ['Dentists', 'Dental', '1223', 'dentist', []],
    ['Endocrinologists', 'Diabetes & hormones', '207RE0101X 2080P0205X', 'endocrinologist|endocrinology doctor|hormone doctor|thyroid doctor'],
    ['Gastroenterologists', 'Digestive / gastroenterology', '207RG0100X 207RI0008X 207RT0003X 2080P0206X 2080T0004X', 'gastroenterologist|gastroenterology doctor|gi doctor|stomach doctor'],
    ['Nephrologists', 'Kidney / nephrology', '207RN0300X 2080P0210X', 'nephrologist|nephrology doctor|kidney doctor|kidney specialist'],
    ['Pulmonologists', 'Lung, breathing & sleep', '207RP1001X 2080P0214X', 'pulmonologist|pulmonology doctor|lung doctor|lung specialist'],
    ['Sleep doctors', 'Lung, breathing & sleep', '207QS1201X 207RS0012X 207YS0012X 2080S0012X 2084S0012X', 'sleep doctor|sleep specialist|sleep medicine doctor'],
    ['General surgeons', 'General surgery', '208600000X 2086S0102X 2086S0127X 2086S0120X 2086X0206X', 'general surgeon'],
    ['Surgeons', 'General surgery', '208600000X 2086S0102X 2086S0127X 2086S0120X 2086X0206X 2086S0129X 208C00000X 208G00000X 204F00000X', 'surgeon'],
    ['Plastic surgeons', 'Plastic & reconstructive surgery', '2082 208200000X 2086S0122X 207YS0123X 207YX0905X 207YX0007X 207WX0200X', 'plastic surgeon|cosmetic surgeon'],
    ['Radiologists', 'Imaging & lab', '2085B 2085D 2085N 2085P 2085R0202X 2085R0204X 2085U', 'radiologist|radiology doctor'],
    ['Pathologists', 'Imaging & lab', '207Z 207ND0900X', 'pathologist'],
    ['Family doctors', 'Primary care / family doctor', '207Q00000X 207QA0505X 208D00000X', 'family doctor|family physician|family practitioner|family medicine doctor|general practitioner', ['Family nurse practitioners', 'Internists']],
    ['Internists', 'Primary care / family doctor', '207R00000X', 'internist|internal medicine doctor|internal medicine physician', ['Family doctors']],
    ['Primary care doctors', 'Primary care / family doctor', '207Q00000X 207QA0505X 207QG0300X 207QA0000X 208D00000X 207R00000X 207RG0300X 207RA0000X 208000000X 2080A0000X', 'primary care doctor|primary care physician|pcp', ['Family nurse practitioners']],
    ['Geriatricians', 'Primary care / family doctor', '207QG0300X 207RG0300X', 'geriatrician|geriatric doctor'],
    ['Ear, nose and throat doctors', 'Ear, nose & throat', '207Y', 'otolaryngologist|ent doctor|ent specialist|ear nose and throat doctor|ear nose throat doctor'],
    ['Audiologists', 'Hearing & audiology', '231H 237600000X', 'audiologist|hearing doctor'],
    ['Physical therapists', 'Physical & occupational therapy', '2251', 'physical therapist|physiotherapist'],
    ['Physiatrists', 'Physical & occupational therapy', '2081', 'physiatrist|rehabilitation doctor|rehab doctor'],
    ['Speech therapists', 'Speech & language therapy', '235Z', 'speech therapist|speech pathologist|speech language pathologist'],
    ['Therapists and counselors', 'Mental health & counseling', '101Y 103T 1041 106H', 'therapist|mental health therapist'],
    ['Counselors', 'Mental health & counseling', '101Y', 'counselor|mental health counselor'],
    ['Dietitians and nutritionists', 'Nutrition & dietitian', '133V 133N', 'dietitian|dietician|nutritionist'],
    ['Anesthesiologists', 'Hospital-based clinicians', '207L00000X 207LC0200X 207LP3000X', 'anesthesiologist'],
    ['Hospitalists', 'Hospital-based clinicians', '208M', 'hospitalist'],
    ['Emergency doctors', 'Urgent care & emergency', '207P', 'emergency physician|emergency doctor|er doctor|emergency medicine doctor|emergency medicine physician|emergency room doctor'],
    ['Pain doctors', 'Pain management', '207LP2900X 208V 2081P2900X 2084P2900X', 'pain doctor|pain management doctor|pain specialist|pain management specialist'],
    ['Pediatric nurse practitioners', 'Pediatrics (children)', '363LP0200X', 'pediatric nurse practitioner|pediatric np', ['Pediatricians']],
    ['Psychiatric nurse practitioners', 'Mental health & counseling', '363LP0808X', 'psychiatric nurse practitioner|psychiatric np|psych np|pmhnp|mental health nurse practitioner', ['Psychiatrists']],
    ['Family nurse practitioners', 'Primary care / family doctor', '363LF0000X', 'family nurse practitioner|family np|fnp', ['Family doctors']],
    ["Women's health nurse practitioners", "Women's health / OB-GYN", '363LW0102X 363LX0001X', "women's health nurse practitioner|women's health np|ob gyn nurse practitioner", ['Gynecologists']],
    ['Geneticists', 'Genetics & genetic counseling', '207S', 'geneticist|genetic doctor']
  ];
  // Patient search's care types that are one of our specialties, or part of one.
  var DOORS = { 'Urgent care': 'Urgent care & emergency', 'Emergency rooms & hospitals': 'Urgent care & emergency', Pharmacies: 'Pharmacy', 'Labs & imaging': 'Imaging & lab', 'Mental health & addiction': 'Mental health & counseling', Dental: 'Dental',
    'Therapy & rehab': 'Physical & occupational therapy', 'Home & senior care': 'Home health & in-home care', 'Medical equipment & supplies': 'Medical equipment & supplies' };
  // Words that could be several of our specialties, or none: asked about, never picked.
  var UNSURE = [[/^(laser )?hair (removal|transplants?)$/, ['Skin / dermatology', 'Plastic & reconstructive surgery']], [/^botox( injections?)?$/, ['Skin / dermatology', 'Plastic & reconstructive surgery', 'Brain & nerves / neurology']],
    [/^(biops(y|ies))$/, ['Skin / dermatology', 'General surgery', 'Imaging & lab']], [/^testosterone( (clinics?|therapy|replacement|shots?))*$/, ['Urology', 'Diabetes & hormones']],
    [/^(steroid|cortisone) (injections?|shots?)$/, ['Orthopedics & sports injury', 'Pain management']], [/^burn (care|centers?|clinics?|units?)$/, ['Urgent care & emergency', 'Plastic & reconstructive surgery']], [/^weight loss( (clinics?|centers?|doctors?))?$/, ['Nutrition & dietitian', 'Primary care / family doctor', 'General surgery']],
    [/^(back|spine|neck) ?(doctors?|specialists?|clinics?|care)?$/, ['Orthopedics & sports injury', 'Pain management', 'Chiropractic']],
    [/^(med ?spas?|medical spas?|aesthetics?|cosmetic\w*)$/, ['Skin / dermatology', 'Plastic & reconstructive surgery']],
    [/^braces$/, ['Dental', 'Medical equipment & supplies']],
    [/^(surgical centers?|surgery centers?)$/, ['General surgery']],
    [/^(therapy|rehab)$/, ['Mental health & counseling', 'Physical & occupational therapy', 'Speech & language therapy']]];
  var visible = function (code) { var e = TaxonomyMap.has(code) && TaxonomyMap.get(code); return !!e && e.showOnMap; };
  function under(start) { return TaxonomyMap.codes().filter(function (c) { return c.indexOf(start) === 0 && visible(c); }); }

  // The registry's own names, in one spelling: "Interventional Cardiology Physician" and "interventional cardiologists" meet.
  var EVERYDAY = { heart: 'cardiology', skin: 'dermatology', kidney: 'nephrology', brain: 'neurology', lung: 'pulmonology', cancer: 'oncology', stomach: 'gastroenterology', hormone: 'endocrinology', bone: 'orthopaedic', orthopedic: 'orthopaedic', eye: 'ophthalmology' };
  function stem(w) {
    w = w.replace(/ies$/, 'y'); if (!/(ics|ss|us|is)$/.test(w)) w = w.replace(/s$/, '');
    return w.replace(/ologist$/, 'ology').replace(/iatrist$/, 'iatry').replace(/iatrician$/, 'iatrics').replace(/iatric$/, 'iatrics').replace(/surgeon$/, 'surgery').replace(/dentist$/, 'dentistry').replace(/^(kid|child|children)$/, 'pediatrics').replace(/^surgical$/, 'surgery');
  }
  var DROP = { physician: 1, doctor: 1, clinic: 1, center: 1, specialist: 1, medicine: 1, the: 1, of: 1, and: 1, provider: 1, 'for': 1, office: 1 };
  function key(t, everyday) { return norm(t).split(' ').map(function (w) { var s = stem(w); return everyday && EVERYDAY[s] || s; }).filter(function (w) { return w && !DROP[w]; }).sort().join(' '); }
  var FIELD = /(olog(y|ists?)|iatr(y|ics?|ists?|icians?)|dont(ics|ists?))$/;
  var official = null, jobs = null;
  // The words of a job without its plural, so "heart doctors" and "a heart doctor" meet.
  function jobKey(t) { return norm(t).replace(/\b(a|an|the|my|new)\b/g, ' ').replace(/\b(obgyn|ob ?gyn)\b/g, 'ob gyn').split(' ').filter(Boolean).map(function (w) { return w.replace(/^(paediatric)/, 'pediatric').replace(/children$/, 'child').replace(/([^s])s$/, '$1'); }).join(' '); }
  function jobOf(t) {
    if (!jobs) { jobs = {}; JOBS.forEach(function (j) { j[3].split('|').forEach(function (w) { jobs[jobKey(w)] = j; }); }); }
    var j = jobs[jobKey(t)];
    if (!j) return null;
    var c = [], all = TaxonomyMap.codesFor(j[1]) || [];
    j[2].split(' ').forEach(function (s) { (s === '*' ? all.filter(function (x) { return /^Allopathic/.test(TaxonomyMap.get(x).grouping); }) : under(s)).forEach(function (x) { if (c.indexOf(x) < 0) c.push(x); }); });
    // Every kind the specialty has: that is the specialty itself.
    if (c.length === all.length && c.every(function (x) { return all.indexOf(x) >= 0; })) return { label: j[1] };
    return { label: j[1], codes: c, type: j[0], also: (j[4] || []).concat(j[1]) };
  }
  function officialTypes(t) {
    if (!official) {
      official = {};
      TaxonomyMap.codes().forEach(function (c) {
        if (!visible(c)) return;
        var e = TaxonomyMap.get(c), put = function (n) { var k = key(n); if (k) { official[k] = official[k] || []; if (official[k].indexOf(c) < 0) official[k].push(c); } };
        put(e.displayName); if (e.specialization) put(e.specialization);
        if (e.classification === 'Registered Nurse' && e.specialization) put(e.specialization + ' nurse');
      });
    }
    var k = key(t), hits = official[k] || official[key(t, true)] || [], said = norm(t).split(' ').filter(function (w) { return !DROP[stem(w)]; });
    // Only words that clearly name the type (2026-12-28). "Ortho" is not the orthopedic nurse whose
    // record says "Orthopedic": a type's own full name, or a doctor's or dentist's field by its name.
    var full = norm(t).replace(/ (doctor|physician|specialist)s?$/, '');
    hits = hits.filter(function (c) {
      var e = TaxonomyMap.get(c);
      if (key(e.displayName) === k && !(said.length === 1 && e.specialization && key(e.specialization) === k && !FIELD.test(said[0]))) return true;
      if (e.classification === 'Registered Nurse') return /\bnurses?\b/.test(t);
      return /Osteopathic|^Dental/.test(e.grouping) && (said.length > 1 || FIELD.test(said[0] || '') || norm(e.specialization) === full);
    });
    return hits.length ? hits : null;
  }
  function nameOf(codes) {
    var names = codes.map(function (c) { return TaxonomyMap.get(c).displayName; }), one = names[0];
    if (codes.length === 1 || names.every(function (n) { return n === one; })) return one.replace(/ Physician$/, '');
    var k = codes.slice().sort().join(), hit = '';
    JOBS.forEach(function (j) { var x = jobOf(j[3].split('|')[0]); if (x.codes && x.codes.slice().sort().join() === k) hit = j[0]; });
    if (hit) return hit;
    NARROW.forEach(function (n) { if (codesOf(n).slice().sort().join() === k) hit = n[3]; });
    Object.keys(DOORS).forEach(function (d) { if (doorCodes(d).sort().join() === k) hit = d; });
    Words.NAMED_GROUPS.forEach(function (x) { if (x.codes.slice().sort().join() === k) hit = x.name; });
    return hit || codes.length + ' exact types';
  }
  function plainName(t) {
    var k = key(t);
    return SPECIALTIES.some(function (x) { return (x[0] + '/' + x[2]).split(/[\/,&(]| and /).concat([x[0], x[2]]).some(function (n) { return key(n) === k; }); });
  }
  function codesOf(n) { return typeof n[2] === 'string' ? under(n[2]) : n[2].filter(visible); }
  // A care type's codes that its specialty scores too; the whole care type when it has no specialty.
  function doorCodes(d) { var mine = TaxonomyMap.codesForCare(d), l = DOORS[d] && TaxonomyMap.codesFor(DOORS[d]), both = l ? mine.filter(function (c) { return l.indexOf(c) >= 0; }) : mine; return both.length ? both : mine; }

  // Words that name a kind of provider by themselves: "psychiatrists", and not the "oral" of "oral and maxillofacial surgeons".
  var PERSON = /(ists?|ians?|eons?|doctors?|nurses?|practitioners?|assistants?|workers?|midwi(fe|ves)|ology|iatry|iatrics|therapy|surgery|dentistry)$/;
  // What the words mean: { label, codes?, type?, all?, read?, unused, notes, close? }.
  // label: one of our 44 specialties, or ''. codes: exact types, when the words name some of it only.
  function care(text) {
    var out = { label: '', unused: [], notes: [] }, raw = clean(apart(String(text || ''))).toLowerCase();
    if (!raw) return out;
    var t = raw;
    var cheap = Words.resolveQuery(t);
    var gone = without(t);
    if (gone.t && gone.dropped.length && !BROAD.test(norm(gone.t))) { t = gone.t; out.unused = gone.dropped; cheap = Words.resolveQuery(t); }
    if (cheap && cheap.lowcost) {
      // "Low cost dentist" is a dentist.
      var low = Words.LOWCOST_HINT.exec(t)[0], paid = clean(t.replace(low, ' ')), of = paid && !/^(free|community)/.test(low) && strange(paid).length === 0 && understood(paid);
      if (!of || !of.label) { out.label = cheap.label; out.notes.push('Cost can\u2019t be searched here, so this is all of primary care.'); return out; }
      t = paid; out.unused.push(low);
    }
    // "Cardiologist St Francis Hospital" is a cardiologist: a hospital's name must not hide who was asked for.
    var ward = /^(.*?\b(?:\w+(?:ist|ian|rician)s?|doctors?|surgeons?|nurses?|midwi\w+|ob ?gyns?))\s+(?:(?:at|in|from)\s+)?(.*\bhospitals?)$/.exec(t), staff = ward && strange(ward[1]).length === 0 && !BROAD.test(norm(ward[1])) && understood(ward[1]);
    if (staff && staff.label) { out.unused.push(clean(ward[2])); t = ward[1]; }
    var tail = CLAUSE.exec(t), head = tail && clean(lead(t.slice(0, tail.index) + ' ')), alone = head && strange(head).length === 0 && understood(head);
    if (alone && alone.label) { out.unused.push(clean(tail[0])); t = head; }
    if (norm(t).split(' ').length > 1) t = clean(t.replace(EXTRA, function (m) { out.unused.push(clean(m)); return ' '; })) || t;
    t = clean(lead(clean(t) + ' '));
    t = clean(t.replace(/\bx rays?\b/g, 'xray').replace(/\biv (therapy|infusions?|drips?|hydration)\b/g, 'infusion center').replace(/\bminute clinics?\b/g, 'urgent care'));
    if (!t) return out;
    var ands = t.split(/\s*(?:,|\/|\band\b|&|\bor\b|\+)\s*/).filter(Boolean);
    for (var u = 0; u < UNSURE.length; u++) if (UNSURE[u][0].test(norm(t))) { out.unknown = clean(text); out.close = UNSURE[u][1].slice(); out.choose = true; return out; }
    var bare = function (w) { return w.replace(/[^a-z0-9-]/g, ''); }, odd = strange(t), fixed = t;
    fixed = t.split(' ').map(function (w) { var b = bare(w); return TYPOS[b] || odd.indexOf(b) >= 0 && spell(b) !== b ? spell(b) : w; }).join(' ');
    odd = strange(fixed);
    // A word nobody knows is left out and named, so it cannot pass for one it starts like.
    var kept = odd.length ? clean(fixed.split(' ').filter(function (w) { return !norm(w).split(' ').some(function (x) { return odd.indexOf(x) >= 0; }); }).join(' ')) : fixed;
    var hit = kept && strange(kept).length === 0 && kept.split(' ').some(function (w) { return !FILLER.test(norm(w)); }) ? understood(kept) : null;
    if (hit && fixed !== t && t.split(' ').some(function (w) { w = bare(w); return spell(w) !== w && !SHORT.test(w); })) out.read = kept;
    if (hit && ands.length > 1) {
      // "Cardiologists and dermatologists" is two searches. "Ear, nose and throat" is one.
      var parts = ands.map(function (a) { var h = understood(a); return h && h.label && (!hit.codes || PERSON.test(a)) ? { said: a, label: h.label, type: h.type || '' } : null; }).filter(Boolean), one = parts[0];
      var other = parts.filter(function (x) { return x.label !== one.label || x.type !== one.type; })[0], whole = Words.qNorm(hit.label) + ' ' + Words.qNorm(hit.type || '');
      if (other && !Words.qNorm(t).split(' ').every(function (w) { return (' ' + whole + ' ').indexOf(' ' + w + ' ') >= 0; })) {
        hit = understood(one.said);
        out.notes.push('One specialty at a time: \u201c' + other.said + '\u201d was left out.'); out.close = [other.type ? other.said : other.label];
      }
    }
    if (hit && hit.fuzzy && !out.read) out.read = hit.label;
    if (hit) {
      if (/\b(wounds?|bed ?sores?|pressure ulcers?)\b/.test(t) && hit.label === 'Primary care / family doctor') {
        out.notes.push('The registry lists very little under wound care itself. Wound practices most often register as primary care, so this shows all of primary care.');
        out.close = ['Foot & ankle / podiatry', 'General surgery'];
      }
      out.label = hit.label; if (hit.codes) { out.codes = hit.codes; out.type = hit.type; } if (hit.all) out.all = true;
      if (hit.note) out.notes.push(hit.note);
      if (hit.also && !out.close) { out.close = hit.also.slice(); out.offer = true; }
      odd.forEach(function (w) { out.unused.push(w); });
      return out;
    }
    out.unknown = clean(text); out.close = closeCare(fixed);
    return out;
  }
  function understood(t) {
    if (BROAD.test(norm(t))) return { label: '', all: true };
    if (/\b(vet|vets|veterinar\w*)\b/.test(t)) return null;
    var job = jobOf(t);
    if (job) return job;
    for (var i = 0; i < NARROW.length; i++) if (NARROW[i][0].test(t)) { var c = codesOf(NARROW[i]); return { label: NARROW[i][1], codes: c, type: NARROW[i][3] }; }
    var r = Words.resolveQuery(t), exact = officialTypes(t);
    var kids = /\b(kids?|child|children|childrens|pediatric)\b/.test(t) && norm(t).split(' ').length > 1 && !/^(pediatric|kids?|child|children|childrens) (doctors?|medicine|physicians?|clinics?|specialists?)$/.test(norm(t));
    // The registry's name for something narrower than the specialty: "interventional cardiology".
    // A specialty's own name, or a broad one such as "orthopedic surgery", stays the whole specialty.
    var fine = (exact || []).filter(function (c) { var e = TaxonomyMap.get(c); return e.specialization && e.individual; });
    if (r && !r.fuzzy) fine = fine.filter(function (c) { return TaxonomyMap.get(c).patientSpecialties.indexOf(r.label) >= 0; });
    if (fine.length && !plainName(t) && !(r && r.first)) {
      var e = TaxonomyMap.get(fine[0]);
      return { label: r && !r.fuzzy && e.patientSpecialties.indexOf(r.label) >= 0 ? r.label : e.patientSpecialties[0] || '', codes: fine, type: nameOf(fine) };
    }
    if (!r && exact) {
      e = TaxonomyMap.get(exact[0]);
      if (!e.specialization) exact = under(exact[0].slice(0, 4));
      return { label: e.patientSpecialties[0] || '', codes: exact, type: TaxonomyMap.get(exact[0]).classification || nameOf(exact) };
    }
    if (kids) {
      var rest = clean(t.replace(/\b(kids?|child|childrens?|children|pediatric)\b('s)?/g, ' ').replace(/\s+/g, ' ')), of = rest && understood(rest);
      if (of && of.label && of.label !== 'Pediatrics (children)') return { label: of.label, codes: of.codes, type: of.type, note: 'The registry has no separate kind for children here, so this is everyone in ' + (of.type || of.label) + '.' };
    }
    if (!r) return null;
    if (r.procedure) return { label: r.procedure.specialty, note: '\u201c' + r.procedure.label + '\u201d is a procedure, so this shows the specialty that does it.' };
    if (r.first) return { label: r.label, codes: Words.NAMED_GROUPS.filter(function (x) { return x.name === r.first; })[0].codes.filter(visible), type: r.first };
    if (r.door) {
      if (r.door === Words.DOOR_DOCTORS) return { label: '', all: true };
      var codes = doorCodes(r.door), lab = DOORS[r.door] || '', every = lab ? TaxonomyMap.codesFor(lab) : [];
      return every.length && every.length === codes.length ? { label: lab } : { label: lab, codes: codes, type: r.door };
    }
    return { label: r.label, fuzzy: r.fuzzy };
  }
  // Typed words that mean nothing to us: said, never dropped in silence.
  var FILLER = /^(and|or|the|of|a|an|for|to|with|my|new|office|offices|center|centers|group|practice|practices|care|medical|health|services?|people|someone|in|on|at|near|all|every|any|both|help|test|tests|testing|treatment|exam|exams|checkup|who|that|has|have|is|does|do|treats?|look|place|places|get|i|need|want)$/;
  // A word counts when it is one of ours, or starts like one and ends as such words do:
  // "diabetes" is diabet + es, and "Denton" is not dent + on.
  var ENDS = /^('?s|e|es|al|ally|ic|ics|ist|ists|ing|ed|y|ies|er|ers|or|ors|ety|ity|ness|ion|ions|ive|cy|t|a|ia|sis|itis|titis|tis|tists?|therapy|tic|ics|iac|ology|ologists?|ological|ologic|gist|gists|gy|ry|ries|ure|ures|oma|omas|ar|ular|ure|ment|ant|ory|ation|ations|ary|ated|ious|us|ous|c|n|ne|r|rs|rist|rists|rium|rial|racy|rate|er's|ters?|ist's|ial|ian|ians|cist|cists|cies|ancy|ency|osis|otic|opathy|opath|opaths|iatry|iatrists?|iatric|iatrics|iatricians?|iatrician|ogists?|ogy|ography|ogram|ologies|ionists?|ionals?|ometry|ometrists?|ometric|almology|almologists?|ontists?|ontics?|ontal|ontia|omy|ectomy|ects?|ulence|ment|ive|ism|ier|ier's|less|gical|vascular|ovascular|ogenic|actors?|actic)$/;
  function hinted(w) {
    return Words.CONDITION_HINTS.concat(Words.DOOR_HINTS).some(function (h) { var m = h[0].exec(w); return !!m && m.index === 0 && (m[0].trim().length === w.length || ENDS.test(w.slice(m[0].length))); });
  }
  function strange(t) {
    return norm(t.replace(SERVICES, ' ')).split(' ').filter(function (w) { return !(!w || FILLER.test(w) || AFTER.test(w) || KNOWN_SET[w] || ALSO[w] || TYPOS[w] || Words.GENERIC_QUERY.test(w) || vocab(w) || hinted(w)); });
  }
  // A word about care, spelled right or not: the place starts after the last one.
  function careWord(w) {
    if (/~/.test(w)) return true;
    w = norm(w);
    return !w || w.split(' ').some(function (x) { return KNOWN_SET[x] || TYPOS[x] || Words.GENERIC_QUERY.test(x) || hinted(x) || ALSO[x] || spell(x) !== x; });
  }
  // The first words of our hints' phrases: "blood work", "walk-in clinic".
  var ALSO = {}; 'walk botox steroid biopsy testosterone vestibular aquatic pelvic std stds sti stis testing shot shots smear pap surgeon rash infection infections pressure sugar control stones aids apnea'.split(' ').forEach(function (w) { ALSO[w] = 1; });
  // Every word in the registry's names, our specialties, the procedures and the hints' phrases.
  var words = null;
  function vocab(w) {
    if (!words) {
      words = {}; var add = function (t) { norm(t).split(' ').forEach(function (x) { if (x.length > 1) { words[x] = 1; words[stem(x)] = 1; } }); };
      TaxonomyMap.codes().forEach(function (c) { var e = TaxonomyMap.get(c); add(e.displayName + ' ' + e.classification + ' ' + (e.specialization || '')); });
      SPECIALTIES.forEach(function (x) { add(x[0] + ' ' + x[2]); });
      ProcedureFinder.PROCEDURES.forEach(function (p) { add(p.label + ' ' + p.words.join(' ')); });
      JOBS.forEach(function (j) { add(j[3].replace(/\|/g, ' ')); });
      Words.NAMED_GROUPS.forEach(function (x) { add(x.name); });
      Words.CONDITION_HINTS.concat(Words.DOOR_HINTS).forEach(function (h) { h[0].source.replace(/\\b/g, '|').split(/[()|]/).forEach(function (p) { if (/ /.test(p)) p.split(' ').slice(0, -1).forEach(add); }); });
    }
    return !!(words[w] || words[stem(w)]);
  }
  // Up to three of our specialties whose words look most like these.
  function closeCare(t) {
    var typed = norm(t).split(' ').filter(function (w) { return w.length > 2 && !Words.GENERIC_QUERY.test(w) && !FILLER.test(w); }), best = {};
    if (!typed.length) return [];
    KNOWN.concat(SPECIALTIES.map(function (s) { return norm(s[0]) + ' ' + norm(s[2]); }).join(' ').split(' ')).forEach(function (k) {
      if (k.length < 3 || Words.GENERIC_QUERY.test(k) || FILLER.test(k)) return;
      typed.forEach(function (w) {
        var x = distance(w, k) / Math.max(w.length, k.length); if (w.slice(0, 4) === k.slice(0, 4)) x -= 0.15; if (x > 0.45) return;
        var h = understood(k), l = h && h.label; if (l && !(best[l] <= x)) best[l] = x;
      });
    });
    return Object.keys(best).sort(function (a, b) { return best[a] - best[b]; }).slice(0, 3);
  }

  /* ---------- the place ---------------------------------------------------------- */
  var LOCAL = null;
  function local() {
    if (LOCAL) return LOCAL;
    LOCAL = ['Manhattan', 'Brooklyn', 'Queens', 'The Bronx', 'Bronx', 'Staten Island', 'New York City'].concat(Object.keys(BigCities.ZIPS));
    return LOCAL;
  }
  // A place that needs no map service to be sure of: a ZIP, a state, or one places.js knows. The name to search, or ''.
  function where(t, counties) {
    t = clean(t);
    var m = /^(\d{5})(?:-\d{4})?$/.exec(t);
    if (m) return ZipState.stateOf(m[1]) ? m[1] : '';
    if (/^\d{5}(\s*,\s*\d{5})+$/.test(t)) return t;
    if (/^[A-Za-z]{2}$/.test(t)) return ZipState.isState(t) ? t.toUpperCase() : '';
    var st = Places.stateCode(t); if (st) return st;
    var f = Places.fixed(t, counties); return f && !f.ask ? f.name : '';
  }
  // The well known places a misspelt one is close to, nearest first.
  function closePlaces(t) {
    var s = Places.split(clean(t)), w = norm(s.base);
    return local().map(function (n) {
      var x = Places.split(n), k = norm(x.base), d = s.state && x.state && s.state !== x.state ? 99 : distance(w, k);
      return { name: n, d: d, max: k.length >= 7 ? 2 : k.length >= 5 ? 1 : 0 };
    }).filter(function (x) { return x.d <= x.max; }).sort(function (a, b) { return a.d - b.d; }).map(function (x) { return x.name; });
  }
  // "Midtown Memphis" holds a place we know: offered when the whole is not found, never taken unasked.
  function bigger(t, counties) {
    var w = clean(t).split(' '), k, a;
    for (k = 1; k < w.length; k++) if ((a = where(w.slice(k).join(' '), counties) || where(w.slice(0, -k).join(' '), counties)) && !/^[A-Z]{2}$/.test(a)) return a;
    return '';
  }
  // A neighborhood's name alone, in several cities ("Upper West Side" is in Buffalo too): all of
  // them, the largest cities first, and how many are in a large city: with one, that is the one meant.
  function twins(t, features) {
    var out = [], big = {};
    local().forEach(function (n) { big[norm(n.split(',')[0])] = 1; });
    (features || []).forEach(function (f) {
      var p = f.properties || {}, name = String(f.place_name || '').replace(/, United States$/, '');
      if (norm(f.text) !== norm(t) || p.country_code !== 'us' || !/^(suburb|quarter|neighbourhood)$/.test(p.place_designation || '') || out.indexOf(name) >= 0) return;
      out.push(name);
    });
    var rank = function (n) { return big[norm(n.split(',')[1])] ? 0 : 1; };
    out.large = out.filter(function (n) { return !rank(n); }).length;
    var list = out.map(function (n, i) { return [n, rank(n), i]; }).sort(function (a, b) { return a[1] - b[1] || a[2] - b[2]; }).map(function (x) { return x[0]; });
    list.large = out.large;
    return list;
  }
  // What to say about features from the map service: sure (the name as typed is a real place),
  // ask (several share it), or close (its nearest names).
  function judge(t, features) {
    var s = Places.split(clean(t)), want = norm(s.base), sure = [], close = [];
    (features || []).forEach(function (f) {
      var kind = (f.place_type || [])[0], p = f.properties || {}, c = f.context || [], st = Places.regionOf(f), town = /^(municipality|county)$/.test(kind);
      if (p.country_code && p.country_code !== 'us') return;
      if (!town && !/^(place|neighbourhood|municipal_district|joint_municipality|locality)$/.test(kind) || !town && !p.place_designation) return;
      var big = town ? '' : (c.filter(function (x) { return /^(municipality|joint_municipality)/.test(x.id || ''); })[0] || {}).text;
      var name = f.text + (big && big !== f.text ? ', ' + big : '') + (kind === 'county' && !/county$/i.test(f.text) ? ' County' : '') + (st ? ', ' + st : '');
      var same = norm(f.text) === want || norm(name) === norm(t);
      if (same && (!s.state || !st || s.state === st)) sure.push({ name: name, town: kind === 'municipality', state: st });
      else if (close.indexOf(name) < 0 && !same) close.push(name);
      else if (same && close.indexOf(name) < 0) close.push(name);
    });
    var towns = sure.filter(function (x) { return x.town; }), states = {}; towns.forEach(function (x) { states[x.state] = x.name; });
    if (!s.state && Object.keys(states).length > 1) return { ask: Object.keys(states).map(function (k) { return states[k]; }) };
    // One town of that name: its state goes in, so the search is that town's alone.
    return sure.length ? { sure: true, name: !s.state && towns.length && towns[0].state ? towns[0].name : '' } : { close: close.slice(0, 3) };
  }

  return { split: split, spell: spell, strange: strange, care: care, where: where, closePlaces: closePlaces, bigger: bigger, twins: twins, judge: judge, nameOf: nameOf, distance: distance, NEAR_MILES: NEAR_MILES, MAX_MILES: MAX_MILES };
});
