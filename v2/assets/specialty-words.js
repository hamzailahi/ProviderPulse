/* specialty-words.js: what somebody means by the words they typed, as one of our
 * specialties, a care type or a procedure (moved out of patient.js on 2026-12-28).
 * Patient search (resolveQuery, relatedFor) and the market dashboard's search box
 * (assets/ask-box.js) both read it, so one word means the same thing in both.
 * No network and no AI. Dual-exported: window.SpecialtyWords in the browser,
 * module.exports under Node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    var S = require('./specialties.js');
    module.exports = factory(S, S.TREATMENT_SITES, S.SUPPORT_ROLES, S.namedGroupTyped, require('./procedure-finder.js'));
  } else root.SpecialtyWords = factory(SPECIALTIES, TREATMENT_SITES, SUPPORT_ROLES, namedGroupTyped, typeof ProcedureFinder !== 'undefined' ? ProcedureFinder : undefined);
})(typeof self !== 'undefined' ? self : this, function (SPECIALTIES, TREATMENT_SITES, SUPPORT_ROLES, namedGroupTyped, ProcedureFinder) {
'use strict';

// Plain-language words a patient types, mapped onto a SPECIALTIES label. Word
// boundaries throughout: "ear" must not fire on "near", "ent" on "patient".
var SERVICE_HINTS = [
  // Services people type by name (2026-12-28), before the single words inside them: "radiation
  // therapy" is not a therapist, and a "sports physical" is not physical therapy. Read before the
  // specialties' own names for the same reason.
  // Most wound practices register as primary care; the registry's own wound types are nearly empty.
  [/\b(wounds?( care| healing| clinic| center| doctor)?|bed ?sores?|pressure ulcers?)\b/, 'Primary care / family doctor'],
  [/\b((sports?|school|dot|annual|yearly|camp|pre.?employment|immigration) (physicals?|exams?)|physical exams?|covid|coronavirus|travel (vaccines?|clinic|medicine))\b/, 'Primary care / family doctor'],
  [/\b(radiation (therapy|treatments?|oncolog\w*)|radiotherapy)\b/, 'Cancer care / oncology'],
  [/\b((pelvic( floor)?|vestibular|lymph(o)?edema|balance|aquatic|post.?op) (therap\w+|rehab)|lymph(o)?edema)\b/, 'Physical & occupational therapy'],
  [/\bnerve conduction\b/, 'Brain & nerves / neurology'],
  [/\bpulmonary rehab/, 'Lung, breathing & sleep'],
  [/\b(nutrition\w*|diet\w*) (counsel\w*|therap\w*)\b/, 'Nutrition & dietitian'],
  [/\bgenetic counsel\w*/, 'Genetics & genetic counseling'],
  [/\b(gastric (bypass|sleeve)|bariatric\w*|weight loss surg\w*|lap ?band)\b/, 'General surgery'],
  [/\b(abortions?|tubal ligation|hysterectom\w*)\b/, "Women's health / OB-GYN"],
  [/\b(hair loss|alopecia|wart removal|warts?|moles?|tattoo removal)\b/, 'Skin / dermatology'],
  [/\b(contact lens(es)?|eyeglasses)\b/, 'Eye care'],
  [/\broot canals?\b/, 'Dental'],
  [/\banger management\b/, 'Mental health & counseling'],
  [/\b(cupping|dry needling|reiki)\b/, 'Acupuncture, massage & naturopathy'],
  [/\b(compression (socks|stockings|hose)|walkers|crutches|hospital beds?)\b/, 'Medical equipment & supplies'],
  [/\b(drug (tests?|testing|screens?|screening))\b/, 'Imaging & lab'],
  [/\b(stitches|sutures)\b/, 'Urgent care & emergency'],
  [/\bmemory care\b/, 'Nursing & assisted living']
];
var CONDITION_HINTS = SERVICE_HINTS.concat([
  // Everyday words (2026-12-28), before the broad ones below: "std testing", "pap smear", "wisdom teeth".
  [/\b(stds?|stis?|sexually transmitted|chlamydia|gonorrh\w*|syphilis|herpes)\b/, 'Primary care / family doctor'],
  [/\b(flu shots?|vaccines?|vaccinations?|immuni[sz]ations?|strep( throat)?|tb test|cholesterol|high blood sugar)\b/, 'Primary care / family doctor'],
  [/\b(pap smears?|birth control|iuds?|contracepti\w*|yeast infections?|fertility|infertility|ivf)\b/, "Women's health / OB-GYN"],
  [/\b(cavit(y|ies)|wisdom teeth|invisalign|dentures)\b/, 'Dental'],
  [/\b(pink eye|cataracts?|glaucoma|retinas?|lasik)\b/, 'Eye care'],
  [/\b(utis?|urinary tract infections?|vasectom\w*|erectile|uro)\b/, 'Urology'],
  [/\b(heartburn|constipation|hemorrhoids?|diarrhea|ulcers?)\b/, 'Digestive / gastroenterology'],
  [/\b(psych|panic attacks?|grief|couples therapy|marriage counsel\w*|ocd|eating disorders?|anorexia|bulimia)\b/, 'Mental health & counseling'],
  [/\b(vertigo|dizz(y|iness)|concussions?|dementia|alzheimer\w*|parkinson\w*)\b/, 'Brain & nerves / neurology'],
  [/\b(ingrown toenails?|toenails?|plantar fasciitis)\b/, 'Foot & ankle / podiatry'],
  [/\b(hives|hay fever)\b/, 'Allergy & immunology'],
  [/\bpain (clinic|center|doctor|specialist)s?\b/, 'Pain management'],
  // Short forms: the whole specialty.
  [/\bonc\b/, 'Cancer care / oncology'], [/\bpulm\b/, 'Lung, breathing & sleep'], [/\bendo\b/, 'Diabetes & hormones'], [/\brheum\b/, 'Arthritis / rheumatology'], [/\bpeds\b/, 'Pediatrics (children)'],
  // Before Ear, nose & throat and Mental health, which would otherwise catch these.
  [/\b(hearing|audiolog|deaf|tinnitus)/, 'Hearing & audiology'],
  [/\b(speech|stutter|language delay|swallow)/, 'Speech & language therapy'],
  [/\b(autism|autistic|aba\b|applied behavior|behaviou?r(al)? (therap|analy|technician))/, 'Behavior therapy (ABA)'],
  [/\b(diabet|thyroid|hormon|endocrin)/, 'Diabetes & hormones'],
  [/\b(heart|cardi|chest pain|blood pressure|hypertens|palpitat)/, 'Heart / cardiology'],
  [/\b(skin|rash|acne|eczema|psoria|mole|derma)/, 'Skin / dermatology'],
  [/\b(anxi|depress|therap(y|ist)|counsel|mental|adhd|bipolar|ptsd|psychiat|psycholog|shrinks?\b)/, 'Mental health & counseling'],
  [/\b(tooth|teeth|dent|gum|orthodon|periodon|endodon)/, 'Dental'],      // before orthopedics: an orthodontist is a dentist
  [/\b(eye|vision|glasses|contacts|optom|ophthal|opthal|optham)/, 'Eye care'],
  [/\b(chiropract|spine adjust)/, 'Chiropractic'],
  [/\b(physical therap|rehab|occupational therap)/, 'Physical & occupational therapy'],
  [/\b(knee|shoulder|hip|fracture|sprain|sports injur|hand surg|spine|spinal|ortho|broken bone)/, 'Orthopedics & sports injury'],
  [/\b(kid|child|baby|infant|toddler|pediatr)/, 'Pediatrics (children)'],
  [/\b(pregnan|prenatal|ob\b|obs\b|obgyn|ob-gyn|gyne|obstetric|midwi|women'?s? (health|clinics?|care|doctors?|cent(er|re)s?)|period|menopaus|perimenopaus|hot flash|hormone replacement|hrt\b)/, "Women's health / OB-GYN"],
  [/\b(asthma|copd|lung|breath|sleep apnea|snor|pulmon)/, 'Lung, breathing & sleep'],
  [/\b(stomach|gut|acid reflux|reflux|ibs|colon|gastro|digest|crohn)/, 'Digestive / gastroenterology'],
  [/\b(kidney|renal|nephro|dialysis)/, 'Kidney / nephrology'],
  [/\b(cancer|tumou?r|oncolog|chemo)/, 'Cancer care / oncology'],
  [/\bbones?\b(?! marrow)/, 'Orthopedics & sports injury'],      // after cancer: "bone cancer"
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
  [/\b(nurse practitioners?|nps?)\b/, 'Primary care / family doctor'],
  [/\b(nursing home|assisted living|memory care|skilled nursing|long.term care)/, 'Nursing & assisted living'],
  [/\b(home health|in.home care|home care|caregiver)/, 'Home health & in-home care'],
  [/\b(nurses?|rns?|lpns?|lvns?)\b/, 'Nursing (RN, LPN)'],
  [/\b(physician'?s? assistants?|pas?|pa-c)\b/, 'Physician assistant'],
  [/\b(case manag|care coordinat|care manag|community health worker|health coach)/, 'Care coordination & community health'],
  [/\b(hospice|palliative|end.of.life)/, 'Hospice & palliative care'],
  [/\b(genetic|dna test|brca)/, 'Genetics & genetic counseling'],
  [/\b(infectious|infection|hiv|lyme)/, 'Infectious disease'],
  [/\b(surgeon|surgery|hernia|gallbladder|appendi|varicose|vein)/, 'General surgery'],
  [/\b(hospitalist|anesthes)/, 'Hospital-based clinicians'],
  [/\b(pharmac|prescription refill)/, 'Pharmacy'],
  [/\b(check ?up|physical|primary care|family doctor|general doctor|pcps?\b|gps?\b|internists?\b|flu|cold|fever|annual)/, 'Primary care / family doctor']
]);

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
  for (i = 0; i < SERVICE_HINTS.length; i++) if (SERVICE_HINTS[i][0].test(raw)) { s = specialtyByLabel(SERVICE_HINTS[i][1]); return { label: s[0], terms: s[1].split(',') }; }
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
// A real English word is never a misspelling (2026-12-28): "black therapist" was read as "back
// therapist". Only the words near enough to one of ours to be taken for it, from the SCOWL lists
// up to size 50 (Copyright 2000-2011 Kevin Atkinson, free to use and copy with this notice).
var REAL_WORDS = {}; ('acupuncturists aetiology alleges allegro allergens analyse analysed analyser analyses analysis analysts analyze anapest arthritic arthritics assented asserted assessed assigned assistance assistants assisting assists assorted babbles babe babes babied babier babiest backs balk bandies bane banes bank bargain bark bask bathing baubles beaching beating beck behaving behavioral behaviour berthing black bleaching bleating blondes bobbies bode bodes bole boles bond bonds boned boner boners bong bongs boniest bonkers bonnets bonus bonuses bony boobies bore bores borne botnets bounces bovines boxes bracing braid brained brains brainy braking bran braving brawn braying breaching breading breaking breasting broaching bronzes bruin buck busbies bygones cadre cage cake came cancel cancels cancers cane canker cankers cannery cannier canter canters cape card cardio cared cares caret carp cars cart carve case catcher cave chanced chancel chancery chances chancier chanter childless chili chill chilled chiropractics clerics clinical clinician commodity communing communion communism communist communists concern concert consoling constructor coordinate coordinated coordinates coordinating coordinators core councilor councilors counsel counseled counselings counselling counsellor counsellors counsels countering critics cure debtors decease deftest denial denials densest dentine denting desists detests diabetic diabetics dialyses dialyzes diameter diameters digressive directive disable diseased diseases dispense disperse displease dispose distaste diverse docs doctoral doctored dotcoms durably dutiable ekes emergence emergent eves ewes exes eyed faculty fancily fatality feat feed feel fees felt fest fleet font food fool foots fort fragility fret futility genera generally generals generate generic generics genesis geneticist genital gynaecologist gynaecologists gynaecology haematologist haematologists haematology haring harking harming harmonies harmony harping heading headings healing healthy heaping hear heard hearings hears hearten hearts hearty heat heath heating heaving hedging heeding heeling hefting helping hematologists hemming herding herring herrings hoarding hoaxing hoes hole holes homages homed homer homers homey homeys homiest hone hones hope hopes hormonal hose hoses hospices hospitable hospitably hospitalise hospitalised hospitalises hospitality hospitalize hostile hove imagine imagined imagines imagining imbuing impaling infection infections infectiously inflections injections injure injured injures inquiry interdict interdicts interest interests internet interning interns kidders kidnaps kindness kinds kiss kits lager lamer languages lasers later laxer layer leaving levying licking lifting lilting limning limping linings linking lisping listing livening livings long longs loser lounges lugs lunge lunges managed managers manages manatee mangers mangier manlier massacre massaged massages massive medicate medicinal medicines menages menial menials mentally menthol message messages metal middies midriff midwifed midwifery missives nerved nervier nerviest nerving nervous nervy neuroses node noes noise noising none noose nope nosed noses nosh nosy note nudging numbing nursed nursery nutritional nutritious nutritive nutting obstetric occupation occupations orthodontia orthodontic orthodontics orthopaedic orthopaedics orthopaedist orthopaedists orthopedists paediatric paediatrician paediatricians paediatrics paid pail pains paint pair palliate palliating palliation palliatives pathologists pawn physically physicals physicist physicists physics physiotherapist physiotherapists physiotherapy plain plaster plastics primacy primarily primate primers privacy privier prosier prouder provender provide provided provident provides psych psychologies racy radiologists rays reconstructing reconstruction registers rheum roistered scab scad scam scans scant scar scat screech sculled seaports seep sharing sheep shelled shilled shin shoring shorts shrank shriek shrieks shrikes shrilled shrills shrimps shrine shrines shrives shrunk shticks skein skid skidded skillet skillets skim skimmed skimped skins skip skipped skirted skis skit skulked sleek sleeper sleeps sleepy sleet smelled snorts socialist socialists sorcery sorts span specialise specialised specialises speciality specialize specializes specials speeches spelled spieled spilled spin spirits spores sport sported sporty spots spouts springs sprints sprouts spurts stalled steep stifled stilled stiller stilted stomached stomachs strings sturgeon sturgeons sullies summery suppler supplest supplied supplier suppliers supports supposes surfers surplices swan sweep swelled swilled swirled therapies thereby threat threats throats throaty thyroids unguent urgency urgently vain veil veins woken woman woodmen woolens workmen worsens would wounded wounder wounds woven').split(' ').forEach(function (w) { REAL_WORDS[w] = 1; });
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
    if (word.length < 7 || GENERIC_QUERY.test(word) || REAL_WORDS[word]) return;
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
  [/\b(wounds?|bed ?sores?|pressure ulcers?)\b/, 'wound care', [['s', 'Foot & ankle / podiatry'], ['s', 'General surgery'], ['d', 'Home & senior care'], ['d', 'Medical equipment & supplies']]],
  [/\b(back pain|neck pain|sciatica)/, 'back pain', [['s', 'Physical & occupational therapy'], ['s', 'Chiropractic'], ['s', 'Orthopedics & sports injury'], ['p', 'Spine injection']]],
  [/\b(knee|hip|shoulder) pain/, 'joint pain', [['s', 'Physical & occupational therapy'], ['p', 'Joint injection'], ['s', 'Arthritis / rheumatology'], ['p', 'Knee replacement']]],
  [/\b(asthma|copd|emphysema|short of breath|breathing)/, 'breathing', [['s', 'Allergy & immunology'], ['p', 'Sleep study'], ['d', 'Pharmacies'], ['d', 'Medical equipment & supplies']]],
  [/\b(dementia|alzheimer|memory loss|memory)/, 'memory care', [['d', 'Home & senior care'], ['s', 'Care coordination & community health'], ['s', 'Hospice & palliative care'], ['d', 'Community & support services']]],
  // A bare "kidney" is the specialty's own name, not a condition.
  [/\b(dialysis|di[aá]lisis|ckd|esrd|kidneys|(kidney|renal) (disease|failure|stones?|infection|pain|problems?|trouble|transplant|cysts?|damage|function))/, 'kidney care', [['t', 'Dialysis centers'], ['d', 'Labs & imaging'], ['s', 'Nutrition & dietitian']]],
  [/\b(autism|autistic)/, 'autism', [['s', 'Speech & language therapy'], ['s', 'Physical & occupational therapy'], ['s', 'Pediatrics (children)'], ['s', 'Mental health & counseling']]],
  [/\b(stroke)/, 'stroke recovery', [['d', 'Therapy & rehab'], ['s', 'Speech & language therapy'], ['s', 'Heart / cardiology'], ['d', 'Home & senior care']]],
  [/\b(stds?|stis?|sexually transmitted|chlamydia|gonorrh\w*|syphilis|herpes)\b/, 'sexual health', [['d', 'Labs & imaging'], ['d', 'Urgent care'], ['s', "Women's health / OB-GYN"], ['s', 'Infectious disease']]],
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

return { resolveQuery: resolveQuery, relatedFor: relatedFor, isPlainName: isPlainName, specialtyByLabel: specialtyByLabel, doorHit: doorHit,
  editDistance: editDistance, REAL_WORDS: REAL_WORDS, qNorm: qNorm, CONDITION_HINTS: CONDITION_HINTS, DOOR_HINTS: DOOR_HINTS, GENERIC_QUERY: GENERIC_QUERY,
  LOWCOST_HINT: LOWCOST_HINT, CONDITION_PATHS: CONDITION_PATHS, DOOR_DOCTORS: DOOR_DOCTORS, DOOR_NAMES: DOOR_NAMES, NAMED_GROUPS: TREATMENT_SITES.concat(SUPPORT_ROLES) };
});
