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
  const sheet = async (npi, { rows = [], type = 'NPI-1', live, nppes = true, release = [{ release_date: '2026-10-30' }] } = {}) => {
    const p = await go('Kidney / nephrology', { answer: (u, o) => /clinician_status.*npi=eq/.test(u) ? (rows === 'down' ? { status: 500 } : rows) : /clinician_status/.test(u) ? release
      : /nppes-lookup/.test(u) ? (nppes ? { results: [{ enumeration_type: type, addresses: [] }] } : { status: 500 }) : /cms-provider/.test(u) ? live : null });
    p.location.hash = '#/p/' + npi; await settle(); await settle(); const label = p.$('.sheet').all('.sec-label').find(x => x.textContent === 'From Medicare records'), box = label.parentNode;
    return { p, shown: !box.hidden, text: () => box.childNodes.slice(1).map(n => n.textContent).join(' ').trim(), asked: () => p.requests.filter(r => /cms-provider/.test(r)).length }; };
  const doc = '1500000004', center = '1500000001';
  { const s = await sheet(doc, { rows: [ROW] }); ok(s.shown && /Nephrology.*Enrolled in Medicare.*Offers telehealth.*File released2026-10-30/.test(s.text()), 'our monthly copy, with its release date'); ok(s.asked() === 0, 'without asking the live service'); }
  for (const [d, say] of [[{ unavailable: true, failure: 'blocked' }, 'Medicare\'s live service is not accepting our requests right now.'], [{ unavailable: true, failure: 'timeout' }, 'Medicare\'s live service didn\'t answer in time.'],
    [{ unavailable: true, failure: 'error' }, 'Medicare\'s live service is not working right now.'], [{ unavailable: true }, 'Medicare\'s live service is not working right now.'], [{ status: 504 }, 'Medicare\'s live service didn\'t answer in time.'], [{ status: 500 }, 'Medicare\'s live service is not working right now.']]) {
    const s = await sheet(doc, { rows: [ROW], live: d }); await s.p.tap('Look up school and practice'); await settle(); ok(s.text().includes(say) && /Enrolled in Medicare/.test(s.text()), JSON.stringify(d) + ' reads "' + say + '", monthly details kept'); ok(/in time/.test(s.text()) === /timeout|504/.test(JSON.stringify(d)), JSON.stringify(d) + ': "in time" only for a timeout'); spanish(say); }
  { const s = await sheet(doc, { rows: [ROW], live: { found: true, medical_school: 'SAMPLE SCHOOL', facility: 'SAMPLE GROUP', medicare_participant: true } }); await s.p.tap('Look up school and practice'); await settle(); ok(/Sample School/.test(s.text()) && /Sample Group/.test(s.text()), 'an answer adds the school and practice'); }
  { const s = await sheet(center, { type: 'NPI-2' }); ok(!s.shown && s.asked() === 0, 'an organization has no Medicare section and no lookup'); }
  { const s = await sheet(doc, { type: 'NPI-2' }); ok(!s.shown, 'nor a practice registered under a doctor\'s code'); }
  { const s = await sheet(center, { nppes: false }); ok(!s.shown, 'nor a place when the registry cannot be reached'); }
  { const s = await sheet(doc); ok(s.shown && /^Not in Medicare's monthly file of clinicians\..*File released2026-10-30$/.test(s.text()) && s.asked() === 0, 'a clinician not in the file: said, with the release date'); spanish('Not in Medicare\'s monthly file of clinicians. That\'s common for newer practices and providers who don\'t bill Medicare.'); }
  { const s = await sheet(doc, { rows: 'down' }); ok(s.shown && /We could not load Medicare's file just now/.test(s.text()) && s.p.has('Try again'), 'our own read failing is not "not in the file"'); spanish('We could not load Medicare\'s file just now.'); }
  ['Look up school and practice', 'Asking Medicare\'s live service. This can take up to 25 seconds…', 'Medicare\'s live service has no more about this clinician.'].forEach(spanish); }

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
