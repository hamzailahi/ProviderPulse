// Search results no longer wait for the list of claimed practices (2026-12-26).
// Runs the real patient app twice per search, once with that list ready and once
// with it late, and checks that both end the same, that nothing moves under
// someone using the list, and that a list that never arrives is not an answer.
// Invented listings only.
import { createRequire } from 'node:module';
import { CLAIMED, LISTINGS, page, settle } from './lib/patient-page.mjs';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.error('FAIL', m); } };
const same = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); ok(x === y, m + (x === y ? '' : `: ${x.slice(0, 300)} vs ${y.slice(0, 300)}`)); };

// The claimed list answers only when `release` is called.
async function late(o = {}) {
  let release; const gate = new Promise(r => { release = r; });
  const p = await page({ answer: async u => { if (/providers-public/.test(u)) { await gate; return o.fails ? { status: 500 } : { providers: CLAIMED }; } }, ...o });
  p.release = async () => { release(); await settle(); };
  return p;
}
const npiCards = p => p.$('.results').all('.res').length;
const FORMS = [['Primary care / family doctor', 10, ''], ['Primary care / family doctor', 25, 'Medicare'], ['Heart / cardiology', 10, ''], ['Dental', 10, 'TennCare'], ['Pharmacies', 25, '']];

// ---- the end of the wait is the same page ----------------------------------------
for (const [what, miles, payer] of FORMS) {
  const name = [what, miles, payer].join(', '), a = await page(), b = await late();
  await a.form(what, '38017', miles, payer); await b.form(what, '38017', miles, payer);
  ok(npiCards(b) > 0, name + ': results show while the claimed list is still loading');
  await b.release();
  same(b.result(), a.result(), name + ': then the count, cards, order and pins are the ones waiting gave');
  ok(!b.$('.held-more'), name + ': nothing is left to press');
}
{ const p = await late(); await p.form('Primary care / family doctor', '38017', 10, '');
  ok(!/Claimed Sample/.test(p.$('.results').textContent), 'no claimed detail is shown before it is known'); await p.release();
  ok(/Claimed Sample/.test(p.$('.results').textContent), 'and it is there after'); }

// ---- nothing moves under someone using the list ----------------------------------
const uses = { tap: p => p.doc.on.pointerdown.forEach(f => f({ target: p.$('.results').all('.res')[1] })), key: p => p.doc.on.keydown.forEach(f => f({ key: 'Tab', target: p.$('.results').all('.res')[1] })),
  'pointer over': p => { p.$('.results').hovered = true; }, focus: p => { p.doc.activeElement = p.$('.results').all('.res')[1]; } };
for (const [how, use] of Object.entries(uses)) {
  const a = await page(), p = await late();
  await a.form('Primary care / family doctor', '38017', 10, ''); await p.form('Primary care / family doctor', '38017', 10, '');
  const before = p.result(); use(p); await p.release();
  same(p.result().cards, before.cards, how + ': the cards stay where they are');
  const b = p.$('.held-more'); ok(b && /^Show details [1-9] practices? here added$/.test(b.textContent), how + ': a button offers the new details, got ' + (b && b.textContent));
  if (b) { b.click(); await settle(); } same(p.result(), a.result(), how + ': pressing it gives the full answer'); ok(!p.$('.held-more'), how + ': and the button goes');
}
{ const p = await late(); await p.form('Dental', '38017', 10, ''); uses.tap(p); await p.release(); ok(!p.$('.held-more'), 'nothing to add, nothing offered'); }

// ---- the list never arrives -------------------------------------------------------
{ const p = await late({ fails: true }); await p.form('Primary care / family doctor', '38017', 10, ''); const before = p.result().cards.length; await p.release();
  ok(before > 0 && p.result().cards.length === before, 'a failed list leaves the results in place'); ok(!/Claimed Sample/.test(p.$('.results').textContent), 'and invents nothing'); }
// ---- an old search's details never land on a new one -------------------------------
{ const a = await page(), p = await late(); await p.form('Primary care / family doctor', '38017', 10, ''); await p.form('Dental', '38017', 10, ''); await p.release();
  await a.form('Dental', '38017', 10, ''); same(p.result(), a.result(), 'a second search ends as itself'); }

// ---- in Spanish too ---------------------------------------------------------------
{ const I = createRequire(import.meta.url)('../v2/assets/i18n.js'), es = I.translate || I.t || I.es;
  for (const t of ['Show details 1 practice here added', 'Show details 3 practices here added', 'Show updated results', 'Checking which of these practices told us their plans. Call to confirm they take Medicare.', 'Some practices here added details. Show them to see any plans. Call to confirm they see patients without insurance.'])
    ok(es(t) && es(t) !== t && !/Show|Call|undefined/.test(es(t)), 'in Spanish: ' + t + ' -> ' + es(t)); }

ok(LISTINGS.length > 30, 'enough invented listings');
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
