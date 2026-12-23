// Changing language keeps the search (2026-12-23). The real patient app runs
// against invented listings; the reload is a second page opened with the first
// one's storage and address, which is what a browser does.
import { readFileSync } from 'node:fs';
import { page, settle, LISTINGS, CLAIMED } from './lib/patient-page.mjs';
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.error('FAIL', m, x === undefined ? '' : JSON.stringify(x)); } };
const KEY = 'pp.lang.search';
const S = p => p.ctx.document.querySelector('.results').textContent;
// The language button: save, then reload with this tab's storage and address.
async function change(p, more = {}) {
  p.ctx.PPKeepSearch();
  const raw = p.stored[KEY];
  const q = await page({ kept: p.stored, hash: p.location.hash, ...more }); await settle();
  ok(!(KEY in q.stored), 'the saved search is removed as it is read');
  return { q, raw, k: JSON.parse(raw) };
}
const searches = p => p.requests.filter(r => /\/rest\/v1\/(clinics|provider_individuals)\?/.test(r)).length;
const form = p => [p.$('.what input').value, p.$('#nearIn').value, p.$('.payer select').value];
const count = (p, n) => p.counts().filter(x => x.startsWith(n)).length;

// 1. A specialty search: the same results, once counted, once logged.
let p = await page({ session: true });
await p.form('Heart / cardiology', '38017', 25, 'Medicare');
const before = p.result();
ok(before.cards.length === 3, 'the first search found the invented heart listings', before.cards.length);
let { q, raw } = await change(p);
ok(JSON.stringify(q.result()) === JSON.stringify(before), 'same results, order and pins after the change', [before.text.slice(0, 80), S(q).slice(0, 80)]);
ok(form(q).join('|') === 'Heart / cardiology|38017|Medicare' && q.$('.miles select').value === '25', 'the form holds the same specialty, place, distance and insurance', form(q));
ok(count(p, 'search_run') === 1 && count(q, 'search_run') === 0, 'counted once', [p.counts(), q.counts()]);
const logs = x => x.requests.filter(r => /patient-match|zip-enrich-request/.test(r)).length;
ok(logs(p) === 2 && logs(q) === 0, 'logged once', [logs(p), logs(q)]);
ok(q.urls.length === 0 && !/38017|cardio/i.test(p.location.hash + q.location.hash), 'nothing in the address bar', q.urls);
// Back again, and a plain reload afterwards starts afresh.
let r = await change(q); ok(JSON.stringify(r.q.result()) === JSON.stringify(before), 'and back to English');
const plain = await page({ kept: r.q.stored }); await settle();
ok(searches(plain) === 0 && plain.$('#nearIn').value === '', 'used once: a later reload does not bring it back');
// The next search in the restored page counts as usual.
await r.q.form('Dental', '38017', 10, ''); ok(count(r.q, 'search_run') === 1 && logs(r.q) >= 1, 'the next search is counted', r.q.counts());

// 2. Filters and sort.
p = await page();
await p.form('Primary care / family doctor', '38017', 10, 'Medicare');
for (const b of p.doc.documentElement.all('.fbar').flatMap(f => f.all('button')).filter(x => /telehealth/i.test(x.textContent))) b.click();
const sort = p.$('.fsort'); sort.value = 'near'; sort.fire('change'); await settle();
const filtered = p.result(); ({ q } = await change(p));
ok(filtered.cards.length < 6 && JSON.stringify(q.result()) === JSON.stringify(filtered) && q.$('.fsort').value === 'near', 'filters and sort come back', [filtered.cards.length, q.result().cards.length]);

// 3. Every kind of thing a search can be for is read back as the same search.
for (const what of ['Dental', 'Pharmacies', 'Dialysis centers', 'Colonoscopy', 'Skin / dermatology', 'free clinic', 'Urgent care']) {
  p = await page(); await p.form(what, '38017', 10, '');
  const a = S(p); ({ q } = await change(p));
  ok(S(q) === a && q.$('.what input').value === p.$('.what input').value, what + ' comes back the same', [a.slice(0, 60), S(q).slice(0, 60)]);
}

// 4. Name search.
p = await page({ answer: u => /name=ilike|name=|and=\(/.test(u) && /provider_individuals|clinics/.test(u) ? LISTINGS.slice(0, 2) : null });
await p.tap('Find a doctor or clinic by name');
p.$('.what input').value = 'Invented'; p.$('#nearIn').value = '38017'; p.$('.sgo').click(); await settle();
({ q, raw } = await change(p));
ok(/"text":"Invented"/.test(raw) && q.$('.what input').value === 'Invented' && searches(q) > 0 && count(q, 'search_run') === 0, 'a name search comes back, not counted again', [raw, searches(q)]);

// 5. An address, and the browser's location.
p = await page({ place: true }); await p.tap('Use my current location'); p.$('.what input').value = 'Heart / cardiology'; p.$('.sgo').click(); await settle();
({ q, raw } = await change(p));
ok(q.$('#nearIn').value === 'Your location' && S(q) === S(p) && /within 10 mi of your location/.test(S(q)), 'the location comes back without asking again', S(q).slice(0, 90));
ok(!q.requests.some(x => /patient-match|zip-enrich|track/.test(x) && /35\.04|89\.6/.test(x)), 'coordinates reach none of our servers');

// 6. Symptoms are never stored.
for (const typed of ['chest pain', 'diabetes', 'my knee pain is worse']) {
  p = await page(); await p.form(typed, '38017', 10, ''); const strip = /Also for/.test(p.doc.body.textContent);
  ({ q, raw } = await change(p));
  ok(!new RegExp('"' + typed + '"', 'i').test(raw) && !/condition|related/.test(raw) && /"name":"/.test(raw), typed + ': only our own specialty name is kept', raw);
  ok(p.$('.what input').value === q.$('.what input').value && !/Also for/.test(q.doc.body.textContent), typed + ': the specialty returns, the strip does not', [strip, q.$('.what input').value]);
}
p = await page(); p.$('.what input').value = 'burning when I pee'; p.$('#nearIn').value = '38017'; p.$('.miles select').value = '25';
({ q, raw } = await change(p));
ok(!/burning|pee/.test(raw) && q.$('.what input').value === '' && q.$('#nearIn').value === '38017' && searches(q) === 0 && q.$('.miles select').value === '25', 'words not searched yet are dropped; the place and distance stay', raw);
p = await page({ answer: u => /name=|and=\(/.test(u) && /provider_individuals|clinics/.test(u) ? [] : null });
await p.tap('Find a doctor or clinic by name'); p.$('.what input').value = 'chest pain'; p.$('.sgo').click(); await settle();
p.ctx.PPKeepSearch(); ok(!/chest/.test(p.stored[KEY]), 'a symptom typed in the name box is not kept', p.stored[KEY]);
p = await page(); await p.form('qwerty zzz unwell', '38017', 10, ''); p.ctx.PPKeepSearch();
ok(p.location.hash === '#/ask' && !/unwell/.test(p.stored[KEY]), 'the helper\'s description is not kept', p.stored[KEY]);

// 7. After a guided search: specialty, place and distance, nothing else.
p = await page();
await p.tap('Help me search'); await p.tap('Mental health & addiction'); await p.tap('Continue my search'); await p.tap('Mental health & counseling');
p.$('#gdZip').value = '38017'; await p.tap('Next'); p.$('#gdPlan').value = 'Medicare'; await p.tap('Next'); await p.tap('Within 25 miles');
ok(!p.$('.gd-answers').hidden && p.$('.payer select').value === 'Medicare', 'the guided search finished');
({ q, raw } = await change(p));
let k = JSON.parse(raw);
ok(Object.keys(k).sort().join() === 'at,care,miles,mode,origin,zip' && Object.keys(k.care).sort().join() === 'kind,name', 'guided: three things kept', raw);
ok(searches(q) > 0 && q.$('.gd-answers').hidden && q.$('.miles select').value === '25' && q.$('.what input').value === 'Mental health & counseling' && q.$('.payer select').value === '' && count(q, 'guided') === 0 && count(q, 'search_run') === 0, 'guided: the search returns without the answers', q.counts());

// 8. An open listing reopens, opened once.
p = await page(); await p.form('Primary care / family doctor', '38017', 10, '');
const npi = LISTINGS[1].npi; p.location.hash = '#/p/' + npi; await settle();
const sheet = x => (x.$('.sheet') || { textContent: '' }).textContent;
ok(/Claimed Sample/.test(sheet(p)) && count(p, 'sheet_open') === 1, 'the listing is open', sheet(p).slice(0, 80));
({ q } = await change(p)); await settle();
ok(/Claimed Sample/.test(sheet(q)) && q.location.hash === '#/p/' + npi, 'the listing reopens', sheet(q).slice(0, 80));
ok(count(q, 'sheet_open') === 0 && count(q, 'search_run') === 0, 'no second profile view or search', q.counts());
q.location.hash = ''; await settle(); q.location.hash = '#/p/' + npi; await settle();
ok(count(q, 'sheet_open') === 1, 'opening it again by hand is counted', q.counts());
// While it loads, and when it cannot.
let go; const wait = new Promise(y => { go = y; });
p.ctx.PPKeepSearch(); let slow = await page({ kept: p.stored, hash: '#/p/' + npi, answer: async u => { if (/\/rest\/v1\/(clinics|provider_individuals)\?/.test(u)) await wait; return null; } }); await settle();
ok(/Loading this listing/.test(sheet(slow)), 'it says it is loading, not that the listing is gone', sheet(slow)); go(); await settle(); await settle(); ok(/Claimed Sample/.test(sheet(slow)), 'then it opens');
p.ctx.PPKeepSearch(); q = await page({ kept: p.stored, hash: '#/p/' + npi, answer: u => /\/rest\/v1\/(clinics|provider_individuals)\?/.test(u) ? { status: 500 } : null }); await new Promise(y => setTimeout(y, 50)); await settle();
ok(/did not load|Loading this listing/.test(sheet(q)) && !/no longer in your results/.test(sheet(q)), 'a failed reload is not "no longer in your results"', sheet(q));

// 9. A damaged or old entry is ignored, and private browsing still works.
for (const bad of ['{', 'null', '{"at":1}', JSON.stringify({ at: Date.now(), mode: 'care', care: { kind: 'specialty', name: 'constructor' }, zip: 'x<b>', miles: 7, sort: 'z' })]) {
  q = await page({ kept: { [KEY]: bad } }); await settle();
  ok(!(KEY in q.stored) && searches(q) === 0 && q.$('.sgo'), 'ignored: ' + bad.slice(0, 40));
}
const i18n = readFileSync('v2/assets/i18n.js', 'utf8'), pj = readFileSync('v2/assets/patient.js', 'utf8');
ok(/PPKeepSearch\(\); \} catch[^\n]*\n\s*location\.reload\(\)/.test(i18n), 'the language button saves, then reloads');
ok(/sessionStorage\.setItem\(KEEP_KEY/.test(pj) && !/localStorage\.setItem\(KEEP_KEY/.test(pj), 'this tab only');
for (const t of ['Loading this listing…', 'This listing did not load. Close this and press Search to try again.']) ok(i18n.includes("'" + t + "':"), 'Spanish for: ' + t);
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
