// Tests for what a patient's typed words resolve to (resolveQuery in
// v2/assets/specialty-words.js) and for the code-keyed specialty lookup behind the
// search. No network. Run: node scripts/test-patient-query.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SPECIALTIES = require('../v2/assets/specialties.js');
const TaxonomyMap = require('../v2/assets/taxonomy-map.js');

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };

const ProcedureFinder = require('../v2/assets/procedure-finder.js');
const lifted = require('../v2/assets/specialty-words.js');
const src = readFileSync('v2/assets/specialty-words.js', 'utf8');
// One copy: patient search reads this file and keeps no list of its own.
ok(!/CONDITION_HINTS|function resolveQuery/.test(readFileSync('v2/assets/patient.js', 'utf8')), 'patient.js has no copy of the word lists');
const resolveQuery = lifted.resolveQuery;
const label = q => { const r = resolveQuery(q); return r ? r.label : null; };
const doorOf = q => { const r = resolveQuery(q); return r ? r.door || null : null; };

const CASES = [
  // the user's question (2026-10-09): unchanged by the move to codes
  ['primary care doctor', 'Primary care / family doctor'], ['primary care', 'Primary care / family doctor'],
  ['family doctor', 'Primary care / family doctor'], ['check up', 'Primary care / family doctor'],
  ['nurse practitioner', 'Primary care / family doctor'],
  // whole words: "hearing" contains "ear" and used to land on ENT
  ['hearing', 'Hearing & audiology'], ['hearing aid', 'Hearing & audiology'], ['audiologist', 'Hearing & audiology'],
  ['ear infection', 'Ear, nose & throat'], ['sore throat', 'Ear, nose & throat'],
  // generic words never resolve to a new category by prefix
  ['physician', null], ['doctor', null], ['other', null], ['general', null],
  // the registry term matches from its start only: "Surgery" must not take "knee surgery"
  ['knee surgery', 'Orthopedics & sports injury'], ['surgeon', 'General surgery'],
  ['plastic surgery', 'Plastic & reconstructive surgery'], ['heart surgery', 'Heart / cardiology'],
  // the new categories are reachable in plain words
  ['autism', 'Behavior therapy (ABA)'], ['aba', 'Behavior therapy (ABA)'], ['nurse', 'Nursing (RN, LPN)'],
  ['registered nurse', 'Nursing (RN, LPN)'], ['nursing home', 'Nursing & assisted living'], ['pa', 'Physician assistant'],
  ['physician assistant', 'Physician assistant'], ['case manager', 'Care coordination & community health'],
  ['hospice', 'Hospice & palliative care'], ['genetic testing', 'Genetics & genetic counseling'],
  ['infection', 'Infectious disease'], ['speech therapy', 'Speech & language therapy'], ['pharmacist', 'Pharmacy'],
  // existing behaviour kept
  ['derm', 'Skin / dermatology'], ['cardio', 'Heart / cardiology'], ['dentist', 'Dental'],
  ['ob-gyn', "Women's health / OB-GYN"], ['anxiety', 'Mental health & counseling'], ['back pain', 'Pain management'],
  ['podiatrist', 'Foot & ankle / podiatry'], ['in-home care', 'Home health & in-home care'],
  // care types ("doors", 2026-10-25): what a patient needs goes to places, not
  // to every clinician who could be filed there
  ['pharmacy', 'Pharmacies'], ['pharmacies', 'Pharmacies'], ['drug store', 'Pharmacies'], ['prescription refill', 'Pharmacies'],
  ['urgent care', 'Urgent care'], ['urgent', 'Urgent care'], ['walk-in clinic', 'Urgent care'],
  ['emergency room', 'Emergency rooms & hospitals'], ['er', 'Emergency rooms & hospitals'], ['hospital', 'Emergency rooms & hospitals'],
  ['x-ray', 'Labs & imaging'], ['blood test', 'Labs & imaging'], ['mri', 'Labs & imaging'],
  // procedures (2026-10-25) come first: who billed Medicare for it
  ['mammogram', 'Mammogram'], ['colonoscopy', 'Colonoscopy'], ['cataract surgery', 'Cataract surgery'],
  ['opioid treatment', 'Mental health & addiction'], ['alcohol', 'Mental health & addiction'],
  ['ambulance', 'Rides & transport'], ['ride to my appointment', 'Rides & transport'],
  ['wheelchair', 'Medical equipment & supplies'], ['cpap', 'Medical equipment & supplies'],
  ['surgery center', 'Surgery & procedure centers'], ['endoscopy center', 'Digestive / gastroenterology'],
  ['therapy & rehab', 'Therapy & rehab'], ['dental', 'Dental'],
  // low cost: primary care with the low-cost filter on
  ['free clinic', 'Primary care / family doctor'], ['sliding scale clinic', 'Primary care / family doctor'], ['I have no insurance', 'Primary care / family doctor'],
  ['obstetrician', "Women's health / OB-GYN"], ['midwife', "Women's health / OB-GYN"], ['opthamologist', 'Eye care'],
  ['walgreens', 'Pharmacies'], ['cvs near me', 'Pharmacies'], ['covid test', 'Urgent care'], ['help at home for my mom', 'Home & senior care'],
  // misspellings, one or two letters off (2026-10-25, live audit)
  ['dermotologist', 'Skin / dermatology'], ['cardiolgist', 'Heart / cardiology'], ['neurologyst', 'Brain & nerves / neurology'],
  ['pediatrican', 'Pediatrics (children)'], ['gastroenterolgy', 'Digestive / gastroenterology'], ['xyzzyplugh', null],
  // these stay specialties
  ['pharmacist', 'Pharmacy'], ['laser hair removal', null],
  // services by name (2026-12-28)
  ['wound care', 'Primary care / family doctor'], ['bed sore', 'Primary care / family doctor'], ['sports physical', 'Primary care / family doctor'], ['physical therapy', 'Physical & occupational therapy'],
  ['radiation therapy', 'Cancer care / oncology'], ['pelvic floor therapy', 'Physical & occupational therapy'], ['nutrition counseling', 'Nutrition & dietitian'], ['root canal', 'Dental'], ['hair loss', 'Skin / dermatology'],
  ['contact lenses', 'Eye care'], ['gastric bypass', 'General surgery'], ['abortion clinic', "Women's health / OB-GYN"], ['anger management', 'Mental health & counseling'], ['her heart', 'Heart / cardiology'], ['braces', null],
  ['std testing', 'Primary care / family doctor'], ['sti test', 'Primary care / family doctor'], ['flu shot', 'Primary care / family doctor'], ['pap smear', "Women's health / OB-GYN"], ['birth control', "Women's health / OB-GYN"],
  ['wisdom teeth', 'Dental'], ['pink eye', 'Eye care'], ['uti', 'Urology'], ['panic attacks', 'Mental health & counseling'], ['heartburn', 'Digestive / gastroenterology'], ['bank', null], ['black', null]
];
for (const [q, want] of CASES) ok(label(q) === want, `"${q}" -> ${want} (got ${label(q)})`);

// A door hit says so (the search reads codesForCare); a specialty hit does not.
ok(doorOf('pharmacy') === 'Pharmacies' && doorOf('pharmacist') === null, 'door hits carry the door');
ok(resolveQuery('colonoscopy').procedure && resolveQuery('colonoscopy').procedure.codes.includes('45380'), 'a procedure hit carries its codes');
ok(resolveQuery('low cost clinic').lowcost === true && !resolveQuery('primary care').lowcost, 'low-cost words turn the filter on, nothing else does');
for (const d of TaxonomyMap.careTypes) ok(d === 'Doctors & clinics' || label(d) === d, `door "${d}" resolves to itself`);
for (const d of TaxonomyMap.careTypes) ok(TaxonomyMap.codesForCare(d).length > 0, `door "${d}" has codes`);
// The door names in patient.js are the generated list, in order.
const doorNames = new Function(src.slice(src.indexOf('var DOOR_NAMES'), src.indexOf('function doorHit')) + ';return DOOR_NAMES;')();
ok(JSON.stringify(doorNames) === JSON.stringify(TaxonomyMap.careTypes), 'patient.js door names match taxonomy-map.js');

// Related care for a condition (2026-10-25): every entry names a real
// specialty, door or procedure, and the strip never repeats the search itself.
for (const [, cond, items] of lifted.CONDITION_PATHS) {
  for (const [kind, name] of items) {
    const real = kind === 's' ? SPECIALTIES.some(x => x[0] === name) : kind === 'd' ? lifted.DOOR_NAMES.includes(name)
      : kind === 'p' ? ProcedureFinder.PROCEDURES.some(x => x.label === name) : kind === 't' && lifted.resolveQuery(name).first === name;
    ok(real, `${cond}: ${kind} "${name}" exists`);
  }
}
// Treatment and test sites asked for by name (2026-12-22)
{
  const S = SPECIALTIES.TREATMENT_SITES, first = q => (resolveQuery(q) || {}).first || '';
  const typed = { 'Dialysis centers': ['dialysis', 'hemodialysis', 'diálisis'], 'Sleep labs': ['sleep lab', 'Sleep Center', 'sleep clinic near me', 'laboratorio del sueño'],
    'Infusion centers': ['infusion', 'infusion center', 'iv therapy', 'centro de infusión'], 'Cardiac rehab centers': ['cardiac rehab', 'rehabilitación cardíaca'],
    'Endoscopy centers': ['endoscopy', 'endoscopy center', 'endoscopia'], 'Lithotripsy centers': ['lithotripsy'], 'Residential treatment centers': ['residential treatment', 'drug rehab', 'drug and alcohol rehab', 'tratamiento residencial'],
    'Medical day care for children': ['medical day care'], 'Mammography centers': ['mammography center'], 'Eyewear stores': ['glasses', 'eyeglass'.concat('es'), 'optical shop', 'anteojos'], 'Hearing aid stores': ['hearing aids', 'audífonos'] };
  for (const x of S) {
    ok((typed[x.name] || []).length && [x.name, ...typed[x.name]].every(q => first(q) === x.name && label(q) === x.label), x.name + ' lead when asked for by name');
    ok(SPECIALTIES.some(s => s[0] === x.label) && x.codes.every(c => { const t = TaxonomyMap.get(c); return t && !t.individual && TaxonomyMap.codesFor(x.label).includes(c); }), x.name + ': real places its specialty searches');
  }
  // Assistants and technicians by name (2026-12-23), in the words people use.
  const roles = { 'Dental hygienists': ['dental hygienist', 'hygienist', 'higienista dental'], 'Dental assistants': ['dental assistant'], 'Dental lab technicians': ['dental laboratory technician', 'dental technician'], 'Dental therapists': ['dental therapist'], Denturists: ['denturist'],
    Opticians: ['optician', 'Opticians', 'optician near me', 'óptico'], 'Eye technicians and assistants': ['ophthalmic technician', 'optometric assistant'], 'Contact lens fitters': ['contact lens fitter'], Ocularists: ['ocularist'], Orthoptists: ['orthoptist'],
    'Hearing aid specialists': ['hearing aid specialist', 'hearing instrument specialist', 'especialista en audífonos'], 'Audiology assistants': ['audiology assistant'], 'Hearing technologists': ['hearing technologist'], 'Podiatric assistants': ['podiatric assistant', 'podiatry assistant'],
    'Dietetic technicians': ['dietetic technician'], 'Dietary managers': ['dietary manager'], 'Physical therapy assistants': ['physical therapy assistant', 'physical therapist assistant', 'PTA'], 'Occupational therapy assistants': ['occupational therapy assistant', 'COTA'], 'Athletic trainers': ['athletic trainer'], 'Recreation therapists': ['recreational therapist', 'recreation therapy'],
    'Speech therapy assistants': ['speech therapy assistant', 'speech-language assistant', 'SLPA'], 'Speech technologists': ['speech technologist'], 'Behavior technicians': ['behavior technician', 'RBT'], 'Assistant behavior analysts': ['assistant behavior analyst'], 'Drama therapists': ['drama therapist'], 'Poetry therapists': ['poetry therapy'] };
  for (const x of SPECIALTIES.SUPPORT_ROLES) { const bad = [x.name, ...(roles[x.name] || [''])].filter(q => first(q) !== x.name || label(q) !== x.label); ok(!bad.length, x.name + ' lead when asked for by name: ' + bad.join(', '));
    ok(x.codes.every(c => { const t = TaxonomyMap.get(c); return t && t.individual && TaxonomyMap.codesFor(x.label).includes(c); }), x.name + ': real people its specialty searches'); }
  const lead = ['physical therapist', 'physical therapy', 'occupational therapist', 'speech therapist', 'speech therapy', 'audiologist', 'counselor', 'therapist', 'dentist', 'optometrist', 'eye doctor', 'podiatrist', 'dietitian', 'behavior analyst', 'physician assistant', 'contact lenses', 'athlete\'s foot'].filter(q => /\w/.test(first(q))); ok(!lead.length, 'the lead professions are never sent to a role: ' + lead.join(', '));
  const doctors = [...SPECIALTIES.flatMap(s => [s[0], s[2]]), ...lifted.DOOR_NAMES, ...ProcedureFinder.PROCEDURES.map(p => p.label), 'sleep study', 'sleep apnea', 'upper endoscopy', 'colonoscopy', 'mammogram', 'eye exam for glasses', 'cancer', 'oncologist',
    'chemo', 'home infusion', 'rehab', 'hearing test', 'cardiologist', 'kidney disease', 'heart disease', 'urologist', 'cpap', 'autism'];
  const led = doctors.filter(first); ok(!led.length, 'a doctor, specialty, procedure or condition never puts them first: ' + led.join(', '));
}
// A name is not a condition (2026-12-22): choosing any specialty, care group or
// procedure never shows the strip; the conditions behind the same words do.
{
  const names = [...SPECIALTIES.flatMap(x => [x[0], x[2]]), ...lifted.DOOR_NAMES, ...ProcedureFinder.PROCEDURES.map(p => p.label), 'Dialysis centers'];
  const hit = names.flatMap(n => [n, n.toLowerCase(), ' ' + n + ' ']).filter(n => lifted.relatedFor(n, '') !== null);
  ok(names.length > 100 && !hit.length, 'no strip for any of ' + names.length + ' names: ' + hit.join(', '));
  ok(['kidney', 'kidney doctor', 'nephrology'].every(t => lifted.relatedFor(t, '') === null), 'nor for a bare "kidney" or "kidney doctor"');
  for (const t of ['kidney disease', 'kidney failure', 'kidney stones', 'my kidneys hurt', 'dialysis']) ok(lifted.relatedFor(t, 'Kidney / nephrology')?.items.map(i => i[1]).join() === 'Dialysis centers,Labs & imaging,Nutrition & dietitian', t + ' offers dialysis centers, labs and a dietitian');
  for (const [t, c] of [['cancer', 'cancer care'], ['arthritis', 'arthritis'], ['trouble breathing', 'breathing'], ['addiction', 'recovery'], ['diabetes', 'diabetes']]) ok(lifted.relatedFor(t, '')?.condition === c, 'the condition "' + t + '" still shows it');
  for (const t of ['dialysis', 'Dialysis centers', 'hemodialysis', 'kidney dialysis', 'diálisis']) { const q = lifted.resolveQuery(t); ok(q.first === 'Dialysis centers' && q.label === 'Kidney / nephrology', t + ': the kidney search, dialysis first'); }
  ok(!lifted.resolveQuery('kidney disease').first && !lifted.resolveQuery('Kidney / nephrology').first, 'anything else about kidneys leads with doctors');
}
{
  const r = lifted.relatedFor('diabetes', 'Diabetes & hormones');
  ok(r && r.condition === 'diabetes' && r.items.some(i => i[1] === 'Nutrition & dietitian') && r.items.some(i => i[1] === 'Pharmacies'), 'diabetes offers a dietitian and pharmacies');
  ok(!lifted.relatedFor('knee pain', 'Physical & occupational therapy').items.some(i => i[1] === 'Physical & occupational therapy'), 'the search itself is not offered again');
  ok(lifted.relatedFor('dentist', 'Dental') === null && lifted.relatedFor('', '') === null, 'no condition, no strip');
  ok(lifted.relatedFor('opioid treatment', 'Mental health & addiction').condition === 'recovery', 'opioid treatment gets recovery care');
}

// Every specialty finds listings by code, and every label is approved.
const approved = JSON.parse(readFileSync('supabase/reference/patient-specialties-list.json', 'utf8')).map(s => s.label);
ok(SPECIALTIES.length === approved.length && SPECIALTIES.every(s => approved.includes(s[0])), 'specialties.js labels equal the approved list');
for (const [l] of SPECIALTIES) ok(TaxonomyMap.codesFor(l).length > 0, `${l} has codes`);
ok(TaxonomyMap.codesFor('No such specialty').length === 0, 'an unknown label has no codes (never "all")');
ok(!TaxonomyMap.codesFor('Other health services').includes('390200000X'), 'Student is in no specialty');
ok(TaxonomyMap.codesFor('Primary care / family doctor').includes('363LF0000X'), 'Family NP under Primary care');
ok(TaxonomyMap.codesFor('Behavior therapy (ABA)').includes('106S00000X'), 'Behavior Technician under ABA');
// The market model scores every specialty except the two nobody opens a practice in.
ok(SPECIALTIES.SCORED.length === SPECIALTIES.length - 4 && SPECIALTIES.NOT_SCORED.every(l => SPECIALTIES.some(s => s[0] === l)), 'scored list is all but the four not-scored labels');
ok(!SPECIALTIES.some(s => s[0] === 'Speech & hearing'), 'the old Speech & hearing label is gone everywhere');

ok(resolveQuery('bone cancer').label === 'Cancer care / oncology' && resolveQuery('bone doctor').label === 'Orthopedics & sports injury', 'bone cancer is cancer care, a bone doctor is orthopedics');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
