// Spanish for the patient app (UX plan 2.5): the string table and the
// translator in v2/assets/i18n.js.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const I = require('../v2/assets/i18n.js');
const SPEC = require('../v2/assets/specialties.js');
const TM = require('../v2/assets/taxonomy-map.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.error('FAIL', m); } };
const t = I.translate;

ok(TM.careTypes.every(d => I.ES[d]), 'every care type has Spanish');
const labels = SPEC.map(s => s[0]);
const missing = labels.filter(l => !I.ES[l]);
ok(labels.length === 44 && !missing.length, 'all 44 specialties have Spanish: ' + missing.join(', '));
ok(Object.values(I.ES).every(v => !/—/.test(v)), 'no em dash in the Spanish');
ok(Object.entries(I.ES).every(([k, v]) => v && v.trim() === v && k.trim() === k), 'no empty or padded entries');
ok(t('Search') === 'Buscar' && t('  Search  ') === '  Buscar  ', 'exact match keeps surrounding spaces');
ok(t('Lakeside Family Clinic') === 'Lakeside Family Clinic' && t('100 Main St, Collierville') === '100 Main St, Collierville', 'names and addresses stay as they are');
ok(t('Within 25 mi') === 'Hasta 25 mi', 'distance choices');
ok(t('within 10 mi of 38017') === 'a menos de 10 mi de 38017', 'the place line');
ok(t('Primary care / family doctor · 38017 · 10 mi') === 'Atención primaria / médico de familia · 38017 · 10 mi', 'a summary translates part by part');
ok(t('Accepting new patients (3)') === 'Acepta pacientes nuevos (3)', 'chip counts');
ok(t('2 Primary care / family doctor') === '2 Atención primaria / médico de familia', 'the result count');
ok(t('0.3 mi from 38017, about 12 min drive (ZIP to ZIP estimate)') === '0.3 mi de 38017, unos 12 min en auto (estimado entre códigos postales)', 'drive time in the sheet');
ok(t('+ 2 more at this address') === '+ 2 más en esta dirección', 'more at this address');
ok(t('Medicare not listed, call to confirm') === 'Medicare no aparece, llame para confirmar', 'insurance badge');
ok(t('Takes Aetna') === 'Acepta Aetna' && t('Takes BlueCross BlueShield of Tennessee') === 'Acepta BlueCross BlueShield of Tennessee' && t('Takes your Aetna') === 'Acepta su Aetna' && t('Takes my insurance') === 'Acepta mi seguro', 'the plan badge on a card, beside the other "Takes" wordings');
const noPlan = ['Sees patients without insurance', "Doesn't say if it sees patients without insurance, call to confirm",
  '"Sees patients without insurance" covers only practices that told us their plans (2 of 4 here). Most listings have not, so a practice without the badge may still see patients without insurance. Call to confirm.',
  'Showing only practices that told us their plans (2 of 4 here). Most listings have not, so a practice without the badge may still see patients without insurance. Call to confirm.'].map(t);
ok(noPlan[0] === 'Atiende a pacientes sin seguro' && noPlan[1] === 'No indica si atiende sin seguro, llame para confirmar' && /^"Atiende a pacientes sin seguro" solo incluye .*atender a pacientes sin seguro\. Llame/.test(noPlan[2]) && /^Solo se muestran las consultas .*\(2 de 4 aquí\).*atender a pacientes sin seguro/.test(noPlan[3]), 'patients without insurance: badge, not listed, and both notes');
ok(/^"Acepta Aetna" solo incluye .*\(2 de 4 aquí\)/.test(t('"Takes Aetna" covers only practices that told us their plans (2 of 4 here). Most listings have not, so a practice without the badge may still take Aetna. Call to confirm.')), 'the insurance note');
ok(t('No Pharmacies within 10 miles') === 'No hay farmacias a menos de 10 millas', 'empty results');
ok(t('Something unknown 5') === 'Something unknown 5', 'no entry: unchanged');
// The listing page (2026-12-22): every line it can show, composed as the page composes it
{ const others = n => `${n} other listing${n === 1 ? '' : 's'} at this address. They may be separate practices; the registry does not record who works where.`;
  const lines = ['✓ Billed Medicare in 2024 (1,575 services).', '✓ Billed Medicare in 2024.', 'Last billed Medicare in 2021. They may have retired, moved or stopped seeing Medicare patients, so call to check.',
    'Enrolled in Medicare, so they can order tests and make referrals for Medicare patients.', 'Billed Medicare 1 time in 2024', 'Billed Medicare 1,204 times in 2024 · at least 300 patients', 'Colonoscopy: billed Medicare 40 times in 2024, at least 30 patients (45380 ×40).',
    'Looking for other listings here…', others(1), others(15), 'At least ' + others(40), 'No other listings at this address.', 'Other listings at this address could not be loaded.', 'and 3 more.', '+ 2 more at this address', '− Hide 2 more at this address', 'Also practises at',
    'From Medicare enrollment. Call to confirm which office they see patients at.', 'Not listed', 'Low cost', 'Suggested for you', 'Request an appointment', 'Send request', 'Sending…',
    'A campus of SAMPLE HOSPITAL, with an emergency room. The federal registry lists only its parent hospital, so we added this site by hand. Call ahead to confirm services.',
    'Registered under NPI 1500000000, SAMPLE HOSPITAL, with a non-hospital code.', 'None of its own. It bills under NPI 1500000000, SAMPLE HOSPITAL.', 'Sent. The practice has your number and will call you.', 'Request sent. The practice will confirm or suggest another time.', '21 billed Medicare for colonoscopy', '926 hidden by filters', 'See all Digestive / gastroenterology'];
  const english = lines.filter(x => t(x) === x || /\b(Medicare in|times|patients|listings?|the|The|with|at least)\b/.test(t(x)));
  ok(!english.length, 'the listing page reads in Spanish: ' + english.map(t).join(' | '));
  const procs = require('../v2/assets/procedure-finder.js').PROCEDURES.map(p => p.label); ok(procs.length > 20 && procs.every(p => I.ES[p]), 'every procedure has Spanish');
  const notes = [...new Set(TM.codes().flatMap(c => { const x = TM.get(c); return [x.safetyNet, x.patientNote, x.eligibility && 'For: ' + x.eligibility, x.eligibility]; }).filter(Boolean))];
  const left = notes.filter(n => t(n) === n || /^For/.test(t(n))); ok(notes.length > 80 && !left.length, `all ${notes.length} notes about a kind of place have Spanish: ` + left.join(', '));
  ok([...lines, ...notes].every(x => t(t(x)) === t(x)), 'and none is translated twice'); }
const ES = Object.values(I.ES);
ok(ES.every(v => t(v) === v || I.ES[v] === v), 'Spanish is never translated twice');
const app = readFileSync('v2/app.html', 'utf8');
ok(/assets\/i18n\.js/.test(app) && app.indexOf('i18n.js') > app.indexOf('patient.js'), 'the patient app loads the translator after patient.js');
const src = readFileSync('v2/assets/i18n.js', 'utf8');
ok(/: 'Español';/.test(src) && !/\(beta\)/.test(src) && /data-no-i18n/.test(src) && /pp\.lang/.test(src), 'the switch says Español with no beta label, is never translated itself, and remembers the choice');
ok(/TEXTAREA/.test(src) && !/\.value\s*=/.test(src), 'text the visitor types is never changed');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
