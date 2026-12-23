// specialties.js
// Moved verbatim out of register-patient.html. Each entry is
// [label, mapTerms, nppesTerm] and the two vocabularies are NOT interchangeable:
//
//   mapTerms  -> matched against clinics.primary_taxonomy, which stores
//                role-suffixed values ("Internal Medicine Physician",
//                "General Practice Dentistry"). Used to filter the map.
//   nppesTerm -> sent to the NPPES registry, which uses the bare description
//                ("Internal Medicine"). Used to search for providers.
//
// Mixing them up is a real bug that has shipped before; see CLAUDE.md.
// Every nppesTerm here was verified to return live results from the registry —
// note NPPES calls it "Dietitian", not "Registered Dietitian", which returns none.
//
// Frozen, hand-verified data. Do not "tidy" these strings.

const SPECIALTIES = [
  ['Primary care / family doctor', 'Family Medicine Physician,Internal Medicine Physician,General Practice Physician,Primary Care Clinic/Center,Federally Qualified Health Center,Family Nurse Practitioner,Adult Health Nurse Practitioner,Community Health Clinic/Center,Family Medicine,Internal Medicine', 'Family Medicine'],
  ['Pediatrics (children)', 'Pediatrics Physician,Pediatric Nurse Practitioner,Pediatric Adolescent Medicine,Pediatrics', 'Pediatrics'],
  ["Women's health / OB-GYN", 'Obstetrics & Gynecology Physician,Obstetrics Physician,Gynecology Physician,Advanced Practice Midwife,Maternal & Fetal Medicine,Obstetrics & Gynecology', 'Obstetrics & Gynecology'],
  ['Mental health & counseling', 'Psychiatry Physician,Psychologist,Neuropsychologist,Counselor,Clinical Social Worker,Marriage & Family Therapist,Mental Health,Behavioral Health,Behavior Analyst,Community/Behavioral Health Agency,Psychiatry & Mental Health', 'Psychiatry'],
  ['Dental', 'Dentist,Dentistry,Dental Clinic/Center,Endodontics', 'Dentist'],
  ['Eye care', 'Optometrist,Ophthalmology Physician,Eyewear Supplier,Vision & Eye Care', 'Optometrist'],
  ['Chiropractic', 'Chiropractor,Chiropractic', 'Chiropractor'],
  ['Physical & occupational therapy', 'Physical Therapist,Physical Therapy Clinic/Center,Occupational Therapist,Occupational Therapy Assistant,Physical Medicine & Rehabilitation Physician,Rehabilitation Clinic/Center,Rehabilitation Hospital,Therapy & Rehabilitation', 'Physical Therapist'],
  ['Orthopedics & sports injury', 'Orthopaedic Surgery Physician,Sports Medicine,Surgery of the Hand,Surgery', 'Orthopaedic Surgery'],
  ['Heart / cardiology', 'Cardiovascular Disease Physician,Cardiology,Thoracic Surgery', 'Cardiovascular Disease'],
  ['Skin / dermatology', 'Dermatology Physician,Dermatology', 'Dermatology'],
  ['Allergy & immunology', 'Allergy Physician,Allergy & Immunology Physician', 'Allergy & Immunology'],
  ['Lung, breathing & sleep', 'Pulmonary Disease Physician,Sleep Disorder Diagnostic Clinic/Center,Sleep Medicine,Pulmonary', 'Pulmonary Disease'],
  ['Digestive / gastroenterology', 'Gastroenterology Physician,Endoscopy Clinic/Center,Gastroenterology', 'Gastroenterology'],
  ['Kidney / nephrology', 'Nephrology Physician,End-Stage Renal Disease,Nephrology', 'Nephrology'],
  ['Diabetes & hormones', 'Endocrinology', 'Endocrinology'],
  ['Cancer care / oncology', 'Hematology & Oncology Physician,Radiation Oncology Physician,Gynecologic Oncology Physician,Oncology', 'Hematology & Oncology'],
  ['Arthritis / rheumatology', 'Rheumatology Physician,Rheumatology', 'Rheumatology'],
  ['Brain & nerves / neurology', 'Neurology Physician,Neurological Surgery Physician,Clinical Neurophysiology,Neurology', 'Neurology'],
  ['Ear, nose & throat', 'Otolaryngology Physician,Otolaryngology', 'Otolaryngology'],
  ['Urology', 'Urology Physician,Urology', 'Urology'],
  ['Foot & ankle / podiatry', 'Podiatrist,Podiatric Clinic/Center,Podiatry', 'Podiatrist'],
  ['Pain management', 'Pain Medicine Physician,Pain Medicine (Anesthesiology) Physician,Pain Medicine', 'Pain Medicine'],
  ['Plastic & reconstructive surgery', 'Plastic Surgery Physician,Plastic and Reconstructive Surgery Physician,Plastic Surgery', 'Plastic Surgery'],
  ['Speech & language therapy', 'Speech-Language Pathologist,Speech-Language Assistant,Hearing and Speech Clinic/Center,Speech & Hearing', 'Speech-Language Pathologist'],
  ['Nutrition & dietitian', 'Registered Dietitian,Nutritionist,Nutrition', 'Dietitian'],
  ['Acupuncture, massage & naturopathy', 'Acupuncturist,Massage Therapist,Naturopath,Music Therapist,Alternative Medicine', 'Acupuncturist'],
  ['Urgent care & emergency', 'Urgent Care Clinic/Center,Emergency Care Clinic/Center,Emergency Medicine Physician,General Acute Care Hospital,Critical Access Hospital,Ambulatory Surgical Clinic/Center,Emergency Services', 'Emergency Medicine'],
  ['Imaging & lab', 'Diagnostic Radiology Physician,Radiology Clinic/Center,Body Imaging,Clinical Medical Laboratory,Physiological Laboratory,Radiology & Imaging,Pathology', 'Radiology'],
  ['Pharmacy', 'Pharmacy,Pharmacist', 'Pharmacy'],
  ['Home health & in-home care', 'Home Health Agency,Home Health Aide,Home Health Registered Nurse,In Home Supportive Care Agency,Nursing Care Agency,Community Based Hospice Care Agency,Nursing', 'Home Health'],
  ['Nursing & assisted living', 'Skilled Nursing Facility,Assisted Living Facility,Adult Care Home Facility,Nursing', 'Skilled Nursing Facility'],
  ['Medical equipment & supplies', 'Durable Medical Equipment,Prosthetic/Orthotic Supplier,Customized Equipment,Hearing  Aid Equipment,Medical Equipment & Supplies', 'Durable Medical Equipment & Medical Supplies'],
  // Added 2026-10-09 with the NUCC code table (taxonomy codes phase 3). Their
  // nppesTerms are official NUCC classification names, NOT yet verified live
  // against the registry (it was unreachable when they were added).
  ['Hearing & audiology', 'Audiologist,Hearing Instrument Specialist,Audiology Assistant,Hearing Aid Equipment', 'Audiologist'],
  ['Behavior therapy (ABA)', 'Behavior Technician,Behavior Analyst,Assistant Behavior Analyst', 'Behavior Analyst'],
  ['Nursing (RN, LPN)', 'Registered Nurse,Licensed Practical Nurse,Licensed Vocational Nurse,Clinical Nurse Specialist', 'Registered Nurse'],
  ['Physician assistant', 'Physician Assistant', 'Physician Assistant'],
  ['Care coordination & community health', 'Case Manager/Care Coordinator,Community Health Worker,Health Educator,Prevention Professional', 'Case Manager/Care Coordinator'],
  ['Hospital-based clinicians', 'Hospitalist,Anesthesiology Physician,Certified Registered Nurse Anesthetist,Acute Care Nurse Practitioner,Critical Care Medicine', 'Hospitalist'],
  ['General surgery', 'Surgery Physician,Vascular Surgery Physician,Colon & Rectal Surgery Physician,Transplant Surgery Physician', 'Surgery'],
  ['Infectious disease', 'Infectious Disease Physician', 'Infectious Disease'],
  ['Genetics & genetic counseling', 'Genetic Counselor,Medical Genetics', 'Medical Genetics'],
  ['Hospice & palliative care', 'Hospice and Palliative Medicine,Community Based Hospice Care Agency,Hospice Care', 'Hospice and Palliative Medicine'],
  ['Other health services', 'Specialist,Technician,Interpreter,Driver', 'Specialist']
];

// Every surface finds a specialty's listings by NUCC code
// (TaxonomyMap.codesFor(label), from the reviewed table in
// supabase/reference/taxonomy-overrides.csv). mapTerms remain only for what
// still matches by name: claimed listings' self-reported specialty, the
// dashboard's #tax= deep links and the navigator.
//
// SCORED_SPECIALTIES is what the market model scores (market-score, the
// assistant, the benchmark builder, the demand trainer). Four categories are
// searchable but not scored. Nobody opens a practice in the first two, so an
// "opportunity" for them would mean nothing. Nurses are almost always
// employed, and most physician assistant codes already count toward primary
// care's supply, so scoring them separately would double-report (the user's
// call, 2026-10-11).
var NOT_SCORED = ['Hospital-based clinicians', 'Other health services', 'Nursing (RN, LPN)', 'Physician assistant'];
var SCORED_SPECIALTIES = SPECIALTIES.filter(function (s) { return NOT_SCORED.indexOf(s[0]) === -1; });

// Places that only treat, test or sell (2026-12-22, the user's rule). In a search
// for a kind of doctor they follow the doctors, their practices and the nurse
// practitioners and physician assistants; asked for by name (`typed`), they come
// first. A code belongs here only when doctors plainly do not see patients there:
// clinics, hospitals and anything unclear stay level with the doctors.
// label: the specialty the name searches. codes: NUCC.
var TREATMENT_SITES = [
  { name: 'Dialysis centers', label: 'Kidney / nephrology', codes: ['261QE0700X'], typed: /dialysis|di[aá]lisis/ },
  { name: 'Sleep labs', label: 'Lung, breathing & sleep', codes: ['261QS1200X'], typed: /\bsleep (disorders? )?(lab|laborator|cent(er|re)|clinic)|(laboratorio|centro|cl[ií]nica)s? del? sue[nñ]o/ },
  { name: 'Infusion centers', label: 'Cancer care / oncology', codes: ['261QI0500X'], typed: /^(?!.*\b(home|insulin|pharmac|domicilio|farmacia)).*\b(infusions?|iv therapy|infusi[oó]n|infusiones)(?![a-z])/ },
  { name: 'Cardiac rehab centers', label: 'Heart / cardiology', codes: ['261QR0404X'], typed: /\b(cardiac|heart|cardio\w*) rehab|rehabilitaci[oó]n card[ií]aca/ },
  { name: 'Endoscopy centers', label: 'Digestive / gastroenterology', codes: ['261QE0800X'], typed: /^endoscopy$|\bendoscopy (cent(er|re)|clinic)|^endoscopias?$|centros? de endoscopia/ },
  { name: 'Lithotripsy centers', label: 'Urology', codes: ['261QL0400X'], typed: /lithotrips|litotric|litotrips/ },
  { name: 'Residential treatment centers', label: 'Mental health & counseling', codes: ['322D00000X', '320800000X', '323P00000X', '324500000X', '3245S0500X'],
    typed: /\bresidential (treatment|rehab)|\b(drug|alcohol|substance (abuse|use)) (and (drug|alcohol) )?(rehab|treatment cent)|tratamiento residencial|rehabilitaci[oó]n de (drogas|alcohol)/ },
  { name: 'Medical day care for children', label: 'Pediatrics (children)', codes: ['261QM3000X'], typed: /\bmedical day ?care|medically fragile/ },
  { name: 'Mammography centers', label: "Women's health / OB-GYN", codes: ['261QR0206X', '261QR0207X'], typed: /\bmammogra\w+ (cent(er|re)|clinic)|centros? de mamograf[ií]as?/ },
  { name: 'Eyewear stores', label: 'Eye care', codes: ['332H00000X'], typed: /^(?!.*exam).*\b(eye ?glasses|glasses|eye ?wear|optical (shop|store)s?)\b|\b(anteojos|lentes|gafas|[oó]pticas?)$/ },
  { name: 'Hearing aid stores', label: 'Hearing & audiology', codes: ['332S00000X'], typed: /\bhearing aids?\b|aud[ií]fonos?/ }
];
// Here the place is the care itself, so the nearest still comes first.
var PLACE_SPECIALTIES = ['Urgent care & emergency', 'Pharmacy', 'Imaging & lab', 'Home health & in-home care', 'Nursing & assisted living',
  'Medical equipment & supplies', 'Hospice & palliative care'];
function treatmentSite(code, label) {
  if (PLACE_SPECIALTIES.indexOf(label) !== -1) return null;
  return TREATMENT_SITES.filter(function (x) { return x.codes.indexOf(code) !== -1; })[0] || null;
}
function treatmentSiteTyped(text) {
  var t = String(text || '').trim().toLowerCase();
  return TREATMENT_SITES.filter(function (x) { return x.name.toLowerCase() === t || x.typed.test(t); })[0] || null;
}

// Assistants, technicians and the like (2026-12-23, the user's list): in these
// specialties they follow the doctors or the profession people come for (tier 2 in
// tierOf); asked for by name (`typed`), they come first. Therapists, counselors,
// audiologists and dietitians are the care itself and are never listed here.
var SUPPORT_ROLES = [
  { name: 'Dental hygienists', label: 'Dental', codes: ['124Q00000X'], typed: /\bhygienists?\b|\bhigienistas?\b/ },
  { name: 'Dental assistants', label: 'Dental', codes: ['126800000X'], typed: /\bdental assistants?\b|\basistentes? dental(es)?\b/ },
  { name: 'Dental lab technicians', label: 'Dental', codes: ['126900000X'], typed: /\bdental (lab(oratory)? )?technicians?\b|\bt[eé]cnicos? dental(es)?\b/ },
  { name: 'Dental therapists', label: 'Dental', codes: ['125J00000X', '125K00000X'], typed: /\bdental therapists?\b|\bterapeutas? dental(es)?\b/ },
  { name: 'Denturists', label: 'Dental', codes: ['122400000X'], typed: /\bdenturists?\b|\bdenturistas?\b/ },
  { name: 'Opticians', label: 'Eye care', codes: ['156FX1800X'], typed: /\boptici?ans?\b|(^|\s)[oó]pticos?$/ },
  { name: 'Eye technicians and assistants', label: 'Eye care', codes: ['156F00000X', '156FX1100X', '156FX1101X', '156FX1201X', '156FX1202X'], typed: /\b(eye|ophthalmic|ophthalmology|optometric|optometry) (assistant|tech)|\b(asistentes?|t[eé]cnicos?) (de ojos|oft[aá]lmic|optom[eé]tric)/ },
  { name: 'Contact lens fitters', label: 'Eye care', codes: ['156FC0801X', '156FC0800X'], typed: /\bcontact lens (fitt|tech)|\badaptador(es)? de lentes de contacto/ },
  { name: 'Ocularists', label: 'Eye care', codes: ['156FX1700X'], typed: /\bocularists?\b|\bocularistas?\b/ },
  { name: 'Orthoptists', label: 'Eye care', codes: ['156FX1900X'], typed: /\borthoptists?\b|\bort[oó]ptic(o|a|os|as|istas?)$/ },
  { name: 'Hearing aid specialists', label: 'Hearing & audiology', codes: ['237700000X'], typed: /\bhearing (aid|instrument) (specialist|dispenser|fitter|practitioner)|\bespecialistas? en aud[ií]fonos/ },
  { name: 'Audiology assistants', label: 'Hearing & audiology', codes: ['2355A2700X'], typed: /\baudiolog(y|ist'?s?) assistants?\b|\basistentes? de audiolog[ií]a/ },
  { name: 'Hearing technologists', label: 'Hearing & audiology', codes: ['235500000X'], typed: /\bhearing tech|\bt[eé]cnicos? (de|en) audici[oó]n/ },
  { name: 'Podiatric assistants', label: 'Foot & ankle / podiatry', codes: ['211D00000X'], typed: /\bpodiatr(ic|y|ist'?s?) assistants?\b|\basistentes? de podiatr[ií]a/ },
  { name: 'Dietetic technicians', label: 'Nutrition & dietitian', codes: ['136A00000X'], typed: /\b(dietetic|dietary|nutrition) tech|\bt[eé]cnicos? (en|de) (diet[eé]tica|nutrici[oó]n)/ },
  { name: 'Dietary managers', label: 'Nutrition & dietitian', codes: ['132700000X'], typed: /\b(dietary|dietetic) managers?\b|\bgerentes? de diet[eé]tica/ },
  { name: 'Physical therapy assistants', label: 'Physical & occupational therapy', codes: ['225200000X'], typed: /\bphysical therap(y|ist'?s?) (assistant|aide)|^ptas?$|\basistentes? de (fisioterapia|terapia f[ií]sica)/ },
  { name: 'Occupational therapy assistants', label: 'Physical & occupational therapy', codes: ['224Z00000X', '224ZR0403X', '224ZE0001X', '224ZF0002X', '224ZL0004X'], typed: /\boccupational therap(y|ist'?s?) (assistant|aide)|^c?otas?$|\basistentes? de terapia ocupacional/ },
  { name: 'Athletic trainers', label: 'Physical & occupational therapy', codes: ['2255A2300X'], typed: /\bathletic trainers?\b|\bentrenador(es)? atl[eé]ticos?\b/ },
  { name: 'Recreation therapists', label: 'Physical & occupational therapy', codes: ['225800000X', '226000000X'], typed: /\brecreation(al)? therap|\bterap(ia|eutas?) recreativ/ },
  { name: 'Speech therapy assistants', label: 'Speech & language therapy', codes: ['2355S0801X'], typed: /\bspeech([ -](language|therap(y|ist'?s?)|patholog(y|ist'?s?)|language patholog(y|ist'?s?)))? assistants?\b|^slpas?$|\basistentes? (de|del) (habla|lenguaje|terapia del habla)/ },
  { name: 'Speech technologists', label: 'Speech & language therapy', codes: ['235500000X'], typed: /\bspeech tech|\bt[eé]cnicos? (de|del) (habla|lenguaje)/ },
  { name: 'Behavior technicians', label: 'Behavior therapy (ABA)', codes: ['106S00000X'], typed: /\b(behaviou?r(al)?|aba) tech|^rbts?$|\bt[eé]cnicos? (de|en) (conducta|comportamiento)/ },
  { name: 'Assistant behavior analysts', label: 'Behavior therapy (ABA)', codes: ['106E00000X'], typed: /\bassistant behaviou?r(al)? analysts?\b|^bcabas?$|\banalistas? de (conducta|comportamiento) asistentes?/ },
  { name: 'Drama therapists', label: 'Mental health & counseling', codes: ['101200000X'], typed: /\bdrama therap|\bdramaterap/ },
  { name: 'Poetry therapists', label: 'Mental health & counseling', codes: ['102X00000X'], typed: /\bpoetry therap|\bpoesiaterap|\bterap(ia|eutas?) de poes[ií]a/ }
];
// Without a label, a role in any specialty: a care-type tile (Dental, Therapy &
// rehab) spans several.
function supportRole(code, label) {
  return SUPPORT_ROLES.filter(function (x) { return (!label || x.label === label) && x.codes.indexOf(code) !== -1; })[0] || null;
}
// A place or a role asked for by name. Roles first: a "hearing aid specialist" is a
// person, not a hearing aid store.
function namedGroupTyped(text) {
  var t = String(text || '').trim().toLowerCase();
  return SUPPORT_ROLES.filter(function (x) { return x.name.toLowerCase() === t || x.typed.test(t); })[0] || treatmentSiteTyped(text);
}
// Whether a listing is in the group whose name leads the page (s.first).
function inNamedGroup(code, label, name) {
  return !!name && SUPPORT_ROLES.concat(TREATMENT_SITES).some(function (x) { return x.name === name && x.label === label && x.codes.indexOf(code) !== -1; });
}

if (typeof window !== 'undefined') window.SCORED_SPECIALTIES = SCORED_SPECIALTIES;
if (typeof module !== 'undefined' && module.exports) {
  module.exports = SPECIALTIES;
  module.exports.SCORED = SCORED_SPECIALTIES;
  module.exports.NOT_SCORED = NOT_SCORED;
  module.exports.TREATMENT_SITES = TREATMENT_SITES;
  module.exports.PLACE_SPECIALTIES = PLACE_SPECIALTIES;
  module.exports.treatmentSite = treatmentSite;
  module.exports.treatmentSiteTyped = treatmentSiteTyped;
  module.exports.SUPPORT_ROLES = SUPPORT_ROLES;
  module.exports.supportRole = supportRole;
  module.exports.namedGroupTyped = namedGroupTyped;
  module.exports.inNamedGroup = inNamedGroup;
}
