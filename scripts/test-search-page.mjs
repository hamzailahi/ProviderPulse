// The patient search page as a visitor uses it (2026-12-22): related care strip,
// dialysis, chosen insurance, the search area on computers, Medicare records and
// the search "Describe it" opens. Runs the real app in lib/patient-page.mjs.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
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
  ok(p.$('.what input').value === 'Dialysis centers' && p.$('.rtext').textContent === 'Dialysis centers · 3 within 10 mi of 38017 · 4 related listings', 'and the page says so');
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
['Dialysis centers', 'Also for kidney care:', 'Also for diabetes:', 'Low-cost clinics (2)'].forEach(spanish);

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
    const n = rows.filter(r => site.codes.includes(r.taxonomy_code)).length, head = typed.$('.rtext').textContent;
    same(head, `${site.name} · ${n} within 10 mi of 38017` + (rows.length > n ? ` · ${rows.length - n} related listing${rows.length - n === 1 ? '' : 's'}` : ''), site.name + ': the page is headed with the place'); spanish(site.name);
    ok(!typed.$('.find-top').textContent.includes(l), site.name + ': and never with the specialty');
    const none = await go(site.name, { listings: [] }); ok(none.has('No ' + site.name + ' within 10 miles') || none.$('.results').textContent.includes('No ' + site.name + ' within 10 miles'), site.name + ': nothing nearby is said about the place'); ok(!none.$('.results').textContent.includes(l), site.name + ': nor then'); spanish('No ' + site.name + ' within 10 miles');
  }
  // "Iron infusion" is not a cancer search.
  { const doc = at('1600000002', 'DOCTOR', '207RX0202X', 5), two = [at('1600000001', 'INFUSION', '261QI0500X', 1), doc, at('1600000003', 'INFUSION TWO', '261QI0500X', 6, '02 TEST RD')];
    for (const t of ['infusion center', 'iron infusion', 'Infusion centers']) { const p = await go(t, { listings: two }); same(p.$('.rtext').textContent, 'Infusion centers · 2 within 10 mi of 38017 · 1 related listing', t + ': headed Infusion centers, one behind a shared address counted'); ok(!/cancer|oncology/i.test(p.$('.rhead').textContent + p.$('.find-top').textContent) && p.$('.what input').value === 'Infusion centers', t + ': no mention of cancer in the heading or the search box'); }
    const none = await go('iron infusion', { listings: [doc] }); same(none.$('.rtext').textContent, 'Infusion centers · none listed within 10 mi of 38017 · 1 related listing', 'none nearby: said, not hidden');
    const part = await go('iron infusion', { listings: [doc], answer: u => /\/rest\/v1\/clinics\?/.test(u) ? { status: 500 } : null }); ok(!/none/.test(part.$('.rtext').textContent), 'a directory table that did not load is never "none"');
    const cancer = await go('Cancer care / oncology', { listings: two }); same(cancer.$('.rtext').textContent, '3 Cancer care / oncology within 10 mi of 38017', 'a cancer search keeps its heading'); }
  ['2 within 10 mi of 38017', 'none listed within 10 mi of 38017', 'at least 2 within 10 mi of 38017', '1 related listing', 'at least 1,204 related listings'].forEach(spanish);

  // Lung: respiratory therapists after everyone who diagnoses.
  { const LUNG = [at('1600000001', 'THERAPIST', '227900000X', 0.5), at('1600000002', 'TECHNICIAN', '225B00000X', 0.6), at('1600000003', 'LUNG DOCTOR', '207RP1001X', 8), at('1600000005', 'SLEEP LAB', '261QS1200X', 2)];
    const PR = TM.codesFor('Lung, breathing & sleep').find(c => !TM.get(c).individual && c !== '261QS1200X'); if (PR) LUNG.push(at('1600000004', 'LUNG PRACTICE', PR, 7));
    same(names(await go('Lung, breathing & sleep', { listings: LUNG })), [...(PR ? ['Lung Practice'] : []), 'Lung Doctor', 'Sleep Lab', 'Therapist', 'Technician'], 'lung: doctors and practices, the sleep lab, then respiratory therapists');
    same(names(await go('Lung, breathing & sleep', { listings: LUNG.slice(0, 2) })), ['Therapist', 'Technician'], 'lung: therapists still show when no doctor is near');
    // Only lung changed: elsewhere the profession that leads is the one that led.
    same(names(await go('Physical & occupational therapy', { listings: [at('1600000001', 'THERAPIST', '225100000X', 1), at('1600000002', 'DOCTOR', '208100000X', 5)] })), ['Therapist', 'Doctor'], 'physical therapy: therapists stay level with doctors');
    same(names(await go('Mental health & counseling', { listings: [at('1600000001', 'COUNSELOR', '101YM0800X', 1), at('1600000002', 'DOCTOR', '2084P0800X', 5)] })), ['Counselor', 'Doctor'], 'mental health: counselors stay level with doctors'); }
  // Assistants, technicians and the like after the profession that leads (2026-12-23),
  // first when asked for by name. The whole list, written out.
  { const ROLES = { Dental: ['124Q00000X', '125J00000X', '125K00000X', '126800000X', '126900000X', '122400000X'], 'Eye care': ['156F00000X', '156FC0800X', '156FC0801X', '156FX1100X', '156FX1101X', '156FX1201X', '156FX1202X', '156FX1700X', '156FX1800X', '156FX1900X'],
      'Hearing & audiology': ['235500000X', '2355A2700X', '237700000X'], 'Foot & ankle / podiatry': ['211D00000X'], 'Nutrition & dietitian': ['132700000X', '136A00000X'],
      'Physical & occupational therapy': ['224Z00000X', '224ZE0001X', '224ZF0002X', '224ZL0004X', '224ZR0403X', '225200000X', '2255A2300X', '225800000X', '226000000X'], 'Speech & language therapy': ['235500000X', '2355S0801X'], 'Behavior therapy (ABA)': ['106E00000X', '106S00000X'], 'Mental health & counseling': ['101200000X', '102X00000X'] };
    const LEAD = { Dental: '122300000X', 'Eye care': '152W00000X', 'Hearing & audiology': '231H00000X', 'Foot & ankle / podiatry': '213E00000X', 'Nutrition & dietitian': '133V00000X', 'Physical & occupational therapy': '225100000X', 'Speech & language therapy': '235Z00000X', 'Behavior therapy (ABA)': '103K00000X', 'Mental health & counseling': '101YM0800X' };
    const got = {}; for (const [l] of SPEC) { const c = TM.codesFor(l).filter(c => SPEC.supportRole(c, l)).sort(); if (c.length) got[l] = c; }
    same(Object.entries(got).sort(), Object.entries(ROLES).map(([l, c]) => [l, c.sort()]).sort(), 'exactly these roles move, in exactly these specialties');
    for (const c of ['225100000X', '225X00000X', '235Z00000X', '231H00000X', '237600000X', '101YM0800X', '103T00000X', '1041C0700X', '106H00000X', '133V00000X', '225C00000X', '152W00000X']) ok(!SPEC.SUPPORT_ROLES.some(r => r.codes.includes(c)), TM.get(c).displayName + ' stays level');
    await Promise.all(Object.entries(ROLES).map(async ([l, codes]) => {
      const rows = codes.map((c, i) => at('17000000' + (10 + i), 'ROLE ' + c, c, 0.5 + i / 10, (20 + i) + ' TEST RD')).concat(at('1700000001', 'LEAD', LEAD[l], 9));
      same(names(await go(l, { listings: rows }))[0], 'Lead', l + ': the profession leads from 9 miles, assistants half a mile away');
      same((await go(l, { listings: rows.slice(0, 1) })).$('.results').all('.res').length, 1, l + ': one alone still shows');
    }));
    // The front-page tiles rank the same way; typing "Dental" is that tile.
    for (const [door, lead, role] of [['Dental', '122300000X', '124Q00000X'], ['Therapy & rehab', '225X00000X', '224Z00000X'], ['Mental health & addiction', '101YM0800X', '101200000X']]) {
      const p = await page({ listings: [at('1700000010', 'ROLE', role, 0.5), at('1700000001', 'LEAD', lead, 9)], claimed: {}, session: true }); await p.form(door, '38017', 10, '');
      same(names(p), ['Lead', 'Role'], door + ' tile: assistants after the profession'); }
    for (const r of SPEC.SUPPORT_ROLES) { const p = await go(r.name, { listings: [at('1700000001', 'LEAD', LEAD[r.label], 0.1), ...r.codes.map((c, i) => at('17000000' + (10 + i), 'ROLE', c, 5 + i / 10, (20 + i) + ' TEST RD'))] });
      ok(names(p)[0] === 'Role' && names(p).at(-1) === 'Lead', r.name + ': asked for by name, they come first'); same(p.$('.rtext').textContent, `${r.name} · ${r.codes.length} within 10 mi of 38017 · 1 related listing`, r.name + ': and head the page'); spanish(r.name); } }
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
  // Medicare's rates (migration 066): two lines, or nothing.
  { const YES = "Accepts Medicare's approved amount", MAY = "May charge more than Medicare's approved amount"; [YES, MAY, "Medicare's rates"].forEach(spanish);
    ok(new RegExp("Medicare's rates" + YES + '.*File released2026-10-30').test((await sheet(doc, { rows: [{ ...ROW, medicare_assignment: 'Y' }] })).text()), 'Y: accepts, with the file date');
    ok(new RegExp("Medicare's rates" + MAY + '.*File released2026-10-30').test((await sheet(doc, { rows: [{ ...ROW, medicare_assignment: 'M' }] })).text()), 'M: may charge more, with the file date');
    for (const v of [null, undefined, '', 'N']) ok(!/rates|approved amount/.test((await sheet(doc, { rows: [{ ...ROW, medicare_assignment: v }] })).text()), 'nothing shown for ' + v);
    // Before the migration the column does not exist and the database refuses the read.
    const p = await go('Kidney / nephrology', { answer: u => /clinician_status.*medicare_assignment/.test(u) ? { status: 400 } : /clinician_status.*npi=eq/.test(u) ? [ROW] : null });
    const open = async n => { p.location.hash = '#/p/' + n; await settle(); await settle(); await settle(); return p.$('.sheet').textContent; };
    ok(/Enrolled in Medicare.*File released2026-10-30/.test(await open(doc)) && !p.has('Try again'), 'before the migration: the section reads as it did'); ok(/Enrolled in Medicare/.test(await open('1500000005')), 'and for the next listing');
    ok(p.requests.filter(r => /medicare_assignment/.test(r)).length === 1, 'asking for the missing column only once');
    // Never in a search: not read, so it cannot order anything.
    const q = await go('Kidney / nephrology'); ok(!q.requests.some(r => /clinician_status|assignment/.test(r)), 'a search never reads it'); }
  { const s = await sheet(center, { type: 'NPI-2' }); ok(!s.shown && s.asked() === 0, 'an organization has no Medicare section and no lookup'); }
  { const s = await sheet(doc, { type: 'NPI-2' }); ok(!s.shown, 'nor a practice registered under a doctor\'s code'); }
  { const s = await sheet(center, { nppes: false }); ok(!s.shown, 'nor a place when the registry cannot be reached'); }
  { const s = await sheet(doc); ok(s.shown && /^Not in Medicare's monthly file of clinicians\..*File released2026-10-30$/.test(s.text()) && s.asked() === 0, 'a clinician not in the file: said, with the release date'); spanish('Not in Medicare\'s monthly file of clinicians. That\'s common for newer practices and providers who don\'t bill Medicare.'); }
  { const s = await sheet(doc, { rows: 'down' }); ok(s.shown && /We could not load Medicare's file just now/.test(s.text()) && s.p.has('Try again'), 'our own read failing is not "not in the file"'); spanish('We could not load Medicare\'s file just now.'); } }

// ---- Search pressed with an empty box (2026-12-28) -------------------------------------
for (const session of [false, true]) for (const typed of ['', '   ']) {
  const who = session ? 'signed in' : 'signed out', p = await page({ listings: KIDNEY, claimed: {}, session }), box = p.$('.what input'), msg = p.$('.what-msg');
  ok(msg.textContent === '', who + ': no message before Search');
  box.value = typed; p.$('#nearIn').value = '38017'; p.$('.sgo').click(); await settle();
  ok(/^Tell us what you need/.test(msg.textContent) && !p.$('.sheet') && !/ask/.test(p.location.hash), who + ': an empty box asks what is needed, and opens no panel');
  ok(msg.getAttribute('role') === 'alert' && box.getAttribute('aria-invalid') === 'true' && box.getAttribute('aria-describedby') === msg.id && p.doc.activeElement === box, 'said aloud, tied to the box, and the box is ready to type in');
  ok(!p.requests.some(r => /rest\/v1\/(clinics|provider_individuals)/.test(r)), 'nothing is searched');
  spanish(msg.textContent); box.value = 'k'; box.fire('input'); ok(msg.textContent === '' && box.getAttribute('aria-invalid') === 'false', 'typing clears it');
  await p.form('Kidney / nephrology', '38017', 10, ''); ok(names(p).length > 0 && msg.textContent === '', 'and the search then runs');
}

// ---- the map background (2026-12-28, the user's choice) --------------------------------
{ const src = f => readFileSync(new URL('../v2/assets/' + f, import.meta.url), 'utf8');
  const styles = f => [...src(f).matchAll(/api\.maptiler\.com\/maps\/([^/'\s]+)/g)].map(m => m[1]);
  same(styles('patient.js'), ['streets-v2-light'], 'patient search keeps town names and highways on a light gray map');
  same(styles('portal.js'), ['streets-v2-light'], 'and so does every map in the portal');
  ok(/_light \? 'dataviz' : 'dataviz-dark'/.test(src('dashboard-core.js')), 'the dashboard keeps its own style');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
