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
const ES = Object.values(I.ES);
ok(ES.every(v => t(v) === v || I.ES[v] === v), 'Spanish is never translated twice');
const app = readFileSync('v2/app.html', 'utf8');
ok(/assets\/i18n\.js/.test(app) && app.indexOf('i18n.js') > app.indexOf('patient.js'), 'the patient app loads the translator after patient.js');
const src = readFileSync('v2/assets/i18n.js', 'utf8');
ok(/: 'Español';/.test(src) && !/\(beta\)/.test(src) && /data-no-i18n/.test(src) && /pp\.lang/.test(src), 'the switch says Español with no beta label, is never translated itself, and remembers the choice');
ok(/TEXTAREA/.test(src) && !/\.value\s*=/.test(src), 'text the visitor types is never changed');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
