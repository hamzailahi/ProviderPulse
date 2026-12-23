// The patient search page as a visitor uses it (2026-12-22): related care strip,
// dialysis, chosen insurance, the search area on computers, Medicare records and
// the search "Describe it" opens. Runs the real app in lib/patient-page.mjs.
import { createRequire } from 'node:module';
import { page, listing, settle } from './lib/patient-page.mjs';
const require = createRequire(import.meta.url);
const I = require('../v2/assets/i18n.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.error('FAIL', m); } };
const same = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); ok(x === y, m + (x === y ? '' : `: ${x.slice(0, 400)} vs ${y.slice(0, 400)}`)); };
const spanish = t => ok(I.translate(t) !== t, 'in Spanish: ' + t);

const DOC = '207RN0300X', CENTER = '261QE0700X', NURSE = '163WH0500X', NP = '363LF0000X';
const at = (npi, name, code, miles, street) => listing(npi, name, street || npi.slice(-2) + ' TEST RD', code, 35.045 + miles / 69.09);
const KIDNEY = [at('1500000001', 'CENTER ONE', CENTER, 1), at('1500000002', 'CENTER TWO', CENTER, 2), at('1500000003', 'NURSE THREE', NURSE, 0.5), at('1500000004', 'DOCTOR FOUR', DOC, 6),
  at('1500000005', 'KIDNEY PRACTICE FIVE', DOC, 7), at('1500000006', 'CENTER SIX', CENTER, 6.5, '04 TEST RD'), at('1500000007', 'DOCTOR SEVEN', DOC, 8)];
const names = p => p.$('.results').all('.res').map(c => c.querySelector('h3').textContent);
// What sits in the list, in order: cards as "card", the strip as its button names.
const rows = p => p.$('.results').childNodes.filter(n => n.classList && (n.classList.contains('res') || n.classList.contains('related'))).map(n => n.classList.contains('res') ? 'card' : n.all('.rel').map(b => b.textContent).join());
const STRIP = 'Dialysis centers,Labs & imaging,Nutrition & dietitian';
const go = async (what, o = {}) => { const p = await page({ listings: KIDNEY, claimed: {}, ...o }); await p.form(what, '38017', o.miles || 10, o.payer || ''); return p; };

// ---- kidney doctors first, dialysis centers after -------------------------------------
{ const p = await go('Kidney / nephrology');
  same(names(p), ['Doctor Four', 'Kidney Practice Five', 'Doctor Seven', 'Center One', 'Center Two', 'Nurse Three'], 'doctors and practices, then centers, then nurses, each nearest first');
  same(rows(p).filter(r => r !== 'card'), [], 'choosing the specialty shows no related care');
  p.$('.fsort').value = 'near'; p.$('.fsort').fire('change', {}); await settle(); ok(names(p)[0] === 'Nurse Three' && names(p)[1] === 'Center One', '"Nearest first" is still nearest first'); }
{ const p = await go('dialysis');
  same(names(p), ['Center One', 'Center Two', 'Center Six', 'Kidney Practice Five', 'Doctor Seven', 'Nurse Three'], 'typing dialysis: the centers first (a shared building shows its center)');
  ok(p.$('.what input').value === 'Dialysis centers' && /Kidney \/ nephrology within 10 mi of 38017 · dialysis centers first/.test(p.$('.rhead').textContent), 'and the page says so');
  p.$('.sgo').click(); await settle(); ok(names(p)[0] === 'Center One', 'searching again keeps them first');
  await p.form('Kidney / nephrology', '38017', 10, ''); ok(names(p)[0] === 'Doctor Four', 'choosing kidney doctors afterwards leads with doctors'); }
{ const p = await go('kidney disease'); ok(names(p)[0] === 'Doctor Four', 'a kidney condition leads with doctors');
  same(rows(p), ['card', 'card', 'card', STRIP, 'card', 'card', 'card'], 'its related care comes after the third result');
  await p.tap('Dialysis centers'); ok(names(p)[0] === 'Center One', 'the Dialysis centers button lists the centers first'); same(rows(p)[3], 'Labs & imaging,Nutrition & dietitian', 'and the strip drops the search it opened'); }
{ const p = await go('kidney disease'); p.$('.miles select').value = '25'; p.$('.miles select').fire('change'); await settle(); ok(rows(p).includes(STRIP), 'a new distance keeps the related care for the condition typed');
  await p.form('Dental', '38017', 10, ''); ok(!p.$('.related'), 'another search drops it'); }
{ const p = await go('kidney disease', { listings: KIDNEY.slice(3, 5) }); same(rows(p), ['card', 'card', STRIP], 'two results: after the last'); }
{ const p = await go('kidney disease', { listings: [] }); same(rows(p), [STRIP], 'no results: still offered'); }
{ const p = await go('Kidney / nephrology', { listings: [...KIDNEY, at('1500000008', 'NP EIGHT', NP, 0.2)] }); ok(!names(p).includes('Np Eight'), 'the set searched is unchanged'); }
['Dialysis centers', 'dialysis centers first', 'Also for kidney care:', 'Also for diabetes:', 'Low-cost clinics (2)'].forEach(spanish);

// ---- every doctor specialty: treatment and test sites after the doctors ----------------
{ const SPEC = require('../v2/assets/specialties.js'), TM = require('../v2/assets/taxonomy-map.js'), PHYS = 'Allopathic & Osteopathic Physicians', NPPA = 'Physician Assistants & Advanced Practice Nursing Providers';
  // The whole list, written out: a code joins or leaves only on purpose.
  const MOVED = { 'Kidney / nephrology': ['261QE0700X'], 'Lung, breathing & sleep': ['261QS1200X'], 'Cancer care / oncology': ['261QI0500X'], 'Heart / cardiology': ['261QR0404X'], 'Digestive / gastroenterology': ['261QE0800X'], 'Urology': ['261QL0400X'],
    'Mental health & counseling': ['320800000X', '322D00000X', '323P00000X', '324500000X', '3245S0500X'], 'Pediatrics (children)': ['261QM3000X', '322D00000X'], "Women's health / OB-GYN": ['261QR0206X', '261QR0207X'], 'Eye care': ['332H00000X'], 'Hearing & audiology': ['332S00000X'] };
  const now = {}; for (const [l] of SPEC) { const c = TM.codesFor(l).filter(c => SPEC.treatmentSite(c, l)).sort(); if (c.length) now[l] = c; }
  same(Object.entries(now).sort(), Object.entries(MOVED).sort(), 'exactly these codes move, in exactly these specialties');
  ok(SPEC.PLACE_SPECIALTIES.length === 7 && SPEC.PLACE_SPECIALTIES.every(l => SPEC.some(s => s[0] === l) && !now[l]), 'urgent care, pharmacy, imaging, home health, nursing homes, equipment and hospice do not change');

  for (const [l, moved] of Object.entries(MOVED)) {
    const codes = TM.codesFor(l), has = f => codes.find(c => !TM.get(c).eligibility && f(TM.get(c), c));
    const doctor = has(t => t.grouping === PHYS), clinic = has((t, c) => !t.individual && !moved.includes(c)), nurse = has(t => t.grouping === NPPA), rest = codes.find(c => TM.get(c).grouping === 'Nursing Service Providers');
    const rows = [at('1600000001', 'SITE NEAR', moved[0], 1), at('1600000002', 'SITE FAR', moved.at(-1), 3), doctor && at('1600000003', 'DOCTOR', doctor, 8), clinic && at('1600000004', 'CLINIC', clinic, 7), nurse && at('1600000005', 'NURSE PRACTITIONER', nurse, 6), rest && at('1600000006', 'REGISTERED NURSE', rest, 0.5)].filter(Boolean);
    const want = ['Clinic', 'Doctor', 'Nurse Practitioner', 'Site Near', 'Site Far', 'Registered Nurse'], here = new Set(rows.map(r => r.name.toLowerCase())), only = x => x.filter(n => here.has(n.toLowerCase()));
    if (!doctor && l !== 'Hearing & audiology') ok(false, l + ' has no doctor to list');
    const p = await go(l, { listings: rows }); same(names(p), only(want), l + ': doctors and clinics, then sites, nearest first in each');
    // claimed, paid for, clicked: nothing moves
    const paid = Object.fromEntries(['1600000001', '1600000002'].map(n => [n, { name: 'Site', specialty: l, payers: ['Aetna'], locations: [], accepting_new_patients: true, telehealth: true, enhanced: true, booking_url: 'https://example.com/book', bio: 'Text' }]));
    const q = await go(l, { listings: rows, claimed: paid, payer: 'Aetna' }), order = q.$('.results').all('.res').map(c => c.getAttribute('data-npi'));
    same(order, p.$('.results').all('.res').map(c => c.getAttribute('data-npi')), l + ': claimed, enhanced and taking the plan, the same order');
    q.$('.results').all('.res')[order.indexOf('1600000001')].click(); await settle(); q.$('.sgo').click(); await settle(); same(q.$('.results').all('.res').map(c => c.getAttribute('data-npi')), order, l + ': clicked and searched again, the same order');
    // no doctor nearby: the sites are the results
    const alone = await go(l, { listings: rows.slice(0, 2) }); same(names(alone), ['Site Near', 'Site Far'], l + ': no doctors nearby, the sites still show');
    const site = SPEC.TREATMENT_SITES.find(x => x.label === l); const typed = await go(site.name, { listings: rows });
    same(names(typed).slice(0, 2), ['Site Near', 'Site Far'].filter((_, i) => site.codes.includes([moved[0], moved.at(-1)][i])).concat(only(want)).slice(0, 2), site.name + ': asked for by name, they lead');
    ok(typed.$('.rhead').textContent.includes(site.name.toLowerCase() + ' first'), site.name + ': and the page says so'); spanish(site.name); spanish(site.name.toLowerCase() + ' first');
  }
  { const p = await go('Cancer care / oncology'); ok(!p.requests.some(r => /listing_events|product_events|booking_counts/.test(r)), 'a search never reads clicks'); }
  // Nearest first is only about distance.
  const p = await go('Cancer care / oncology', { listings: [at('1600000001', 'SITE NEAR', '261QI0500X', 1), at('1600000002', 'DOCTOR', '207RX0202X', 5)] }); same(names(p), ['Doctor', 'Site Near'], 'best match: the oncologist');
  p.$('.fsort').value = 'near'; p.$('.fsort').fire('change', {}); await settle(); same(names(p), ['Site Near', 'Doctor'], 'nearest first: the infusion center');
  // A place specialty: a hearing aid store among equipment sellers keeps its distance order.
  same(names(await go('Medical equipment & supplies', { listings: [at('1600000001', 'HEARING STORE', '332S00000X', 1), at('1600000002', 'EQUIPMENT', '332B00000X', 5)] })), ['Hearing Store', 'Equipment'], 'equipment searches do not change'); }

// ---- a chosen plan nobody has told us about -------------------------------------------
const NONE = 'No practice in these results has told us its plans. Call to confirm they take TennCare.';
const note = p => (p.$('.ins-note') || { textContent: null }).textContent;
{ same(note(await go('Kidney / nephrology', { payer: 'TennCare' })), NONE, 'nobody told us: one plain line');
  same(note(await go('Kidney / nephrology')), null, 'no plan chosen: no line');
  same(note(await go('Kidney / nephrology', { payer: 'TennCare', listings: [] })), null, 'no results: no line');
  const mine = { 1500000004: { name: 'Doctor Four', specialty: 'Nephrology', payers: [], locations: [] } };
  same(note(await go('Kidney / nephrology', { payer: 'TennCare', claimed: mine })), NONE, 'a claimed practice that listed no plans is not one that told us');
  mine[1500000004].payers = ['Medicare']; ok(/\(1 of 7 here\)/.test(note(await go('Kidney / nephrology', { payer: 'TennCare', claimed: mine }))), 'one that did: the count, as before');
  const down = await go('Kidney / nephrology', { payer: 'TennCare', answer: u => /providers-public/.test(u) ? { status: 500 } : null }); same(note(down), 'We could not load which plans practices take. Call to confirm they take TennCare.', 'claimed listings did not load: said so, never "none"');
  const self = note(await go('Kidney / nephrology', { payer: 'Uninsured / self-pay' })); ok(/Call to confirm they see patients without insurance\.$/.test(self), 'without insurance: worded for it');
  [NONE, note(down), self].forEach(spanish); }

// ---- computers: help beside the tabs, sort beside the count; phones as they were ----------
{ const order = p => p.$('.find-top').childNodes.map(n => n.className.split(' ')[0]);
  const wide = await go('Dental', { listings: undefined, claimed: undefined, wide: true }), narrow = await go('Dental', { listings: undefined, claimed: undefined, wide: false });
  same(order(wide), ['sbar-sum', 'mode-tabs', 'find-help', 'sbar', 'gd-answers', 'fbar'], 'computers: help follows the tabs'); same(order(narrow), ['sbar-sum', 'mode-tabs', 'sbar', 'find-help', 'gd-answers', 'fbar'], 'phones: help stays under the form');
  ok(wide.$('.rhead .fsort') && !wide.$('.fbar .fsort'), 'computers: sort sits beside the count'); ok(narrow.$('.fbar .fsort') && !narrow.$('.rhead .fsort'), 'phones: sort stays in the filter row');
  same(names(wide), names(narrow), 'the same results either way'); }

// ---- "Describe it" starts clean -------------------------------------------------------
{ const navigator = u => /patient-match/.test(u) ? { reply: 'ok', providers: [], zip: '38017', taxonomies: ['Nephrology'], map_taxonomies: ['Nephrology'] } : null;
  const describe = async p => { p.requests.length = 0; p.location.hash = '#/ask'; await settle(); p.$('.sheet textarea').value = 'my kidneys are failing'; await p.tap('Find the right kind of doctor'); await p.tap('Show all Nephrology near 38017'); await settle();
    return [p.requests.filter(r => /\/rest\/v1\/(clinics|provider_individuals|clinic_secondary|cms_proc)/.test(r)), names(p)]; };
  const fresh = await page({ listings: KIDNEY, claimed: {}, answer: navigator, session: true }); await fresh.form('Dental', '38017', 10, ''); const want = await describe(fresh);
  ok(want[0].length > 0, 'the search it opens asks the directory');
  for (const [what, before] of [['a care type', 'Pharmacies'], ['a procedure', 'Mammogram'], ['a low-cost search', 'free clinic'], ['a condition', 'diabetes'], ['dialysis', 'dialysis']]) {
    const p = await page({ listings: KIDNEY, claimed: {}, answer: navigator, session: true }); await p.form(before, '38017', 10, ''); same(await describe(p), want, 'after ' + what + ': the same search as from a clean page');
    ok(!p.$('.related') && !p.$('.note.info') && !p.$('.fchip.on'), 'after ' + what + ': nothing of it is left on the page'); } }

// ---- Medicare records --------------------------------------------------------------------
{ const ROW = { cms_specialty: 'NEPHROLOGY', telehealth: true, release_date: '2026-10-30' };
  const sheet = async (npi, { rows = [], type = 'NPI-1', nppes = true, release = [{ release_date: '2026-10-30' }] } = {}) => {
    const p = await go('Kidney / nephrology', { answer: (u, o) => /clinician_status.*npi=eq/.test(u) ? (rows === 'down' ? { status: 500 } : rows) : /clinician_status/.test(u) ? release
      : /nppes-lookup/.test(u) ? (nppes ? { results: [{ enumeration_type: type, addresses: [] }] } : { status: 500 }) : null });
    p.location.hash = '#/p/' + npi; await settle(); await settle(); const label = p.$('.sheet').all('.sec-label').find(x => x.textContent === 'From Medicare records'), box = label.parentNode;
    return { p, shown: !box.hidden, text: () => box.childNodes.slice(1).map(n => n.textContent).join(' ').trim(), asked: () => p.requests.filter(r => /cms-provider/.test(r)).length }; };
  const doc = '1500000004', center = '1500000001';
  { const s = await sheet(doc, { rows: [ROW] }); ok(s.shown && /Nephrology.*Enrolled in Medicare.*Offers telehealth.*File released2026-10-30/.test(s.text()), 'our monthly copy, with its release date'); ok(s.asked() === 0, 'without asking the live service'); }
  { const s = await sheet(doc, { rows: [ROW] }); ok(!/in time|live service/.test(s.text()) && !s.p.has('Try again') && !/20[01]\d$|Graduated/.test(s.text().replace(ROW.release_date, '')), 'nothing about a live service, a timeout or a graduation year'); }
  { const s = await sheet(center, { type: 'NPI-2' }); ok(!s.shown && s.asked() === 0, 'an organization has no Medicare section and no lookup'); }
  { const s = await sheet(doc, { type: 'NPI-2' }); ok(!s.shown, 'nor a practice registered under a doctor\'s code'); }
  { const s = await sheet(center, { nppes: false }); ok(!s.shown, 'nor a place when the registry cannot be reached'); }
  { const s = await sheet(doc); ok(s.shown && /^Not in Medicare's monthly file of clinicians\..*File released2026-10-30$/.test(s.text()) && s.asked() === 0, 'a clinician not in the file: said, with the release date'); spanish('Not in Medicare\'s monthly file of clinicians. That\'s common for newer practices and providers who don\'t bill Medicare.'); }
  { const s = await sheet(doc, { rows: 'down' }); ok(s.shown && /We could not load Medicare's file just now/.test(s.text()) && s.p.has('Try again'), 'our own read failing is not "not in the file"'); spanish('We could not load Medicare\'s file just now.'); } }

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
