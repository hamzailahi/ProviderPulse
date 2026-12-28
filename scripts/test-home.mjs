// The homepage (v2/home.html) and what moved when it took over "/" (2026-12-27).
import { readFileSync } from 'fs';
import { createRequire } from 'module';
import vm from 'vm';
import { open } from './lib/patient-page.mjs';
const require = createRequire(import.meta.url), read = f => readFileSync('v2/' + f, 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const home = read('home.html'), toml = read('netlify.toml');

// Addresses
ok(/from = "\/"\s+to = "\/home\.html"\s+status = 200\s+force = true/.test(toml), '/ serves the homepage, forced over the static index.html');
ok(/from = "\/find"\s+to = "\/app\.html"\s+status = 200/.test(toml), '/find serves patient search');
ok(!/['"]\/app\.html['"]|location\.(replace|href)[^;]*['"]\/['"]/.test(['auth.html', 'portal.html', 'index.html'].map(read).join('')), 'signed-in patients go to /find, not to the homepage');

// The forward: old links and signed-in patients, nobody else
const boot = home.match(/<script>([\s\S]*?)<\/script>/)[1];
function visit(hash, session, later) {
  let to = null, onHash = () => {};
  const at = { hash, search: '', replace: u => { to = u; } };
  vm.runInNewContext(boot, { sessionStorage: { getItem: () => session ? JSON.stringify(session) : null }, localStorage: { getItem: () => null }, JSON,
    addEventListener: (t, f) => { if (t === 'hashchange') onHash = f; }, location: at });
  if (later) { at.hash = later; onHash(); }
  return to;
}
ok(visit('', null) === null, 'a new visitor sees the homepage');
ok(visit('#/p/1234567893', null) === '/find#/p/1234567893', 'an old link to a listing still opens it');
ok(visit('', null, '#/p/1234567893') === '/find#/p/1234567893', 'and one pasted while the homepage is open does too');
ok(visit('', { access_token: 't', role: 'patient' }) === '/find', 'a signed-in patient goes straight to search');
ok(visit('', { access_token: 't', role: 'provider' }) === null && visit('', { access_token: 't', role: 'patient', admin: true }) === null, 'providers and admins see the homepage');

// Copy
const text = home.replace(/<!--[\s\S]*?-->|<(script|style)[\s\S]*?<\/\1>/g, '');
ok(!/data-dash|good place for|market dashboard|Claim it/i.test(text), 'the section for doctors is not on the page');
const I = require('../v2/assets/i18n.js');
const plain = text.slice(text.indexOf('<body')).replace(/<(\w+)[^>]*data-no-i18n[^>]*>.*?<\/\1>/g, '');
const words = [...plain.matchAll(/>([^<>]*[A-Za-z]{2}[^<>]*)</g)].map(m => m[1].trim().replace(/&amp;/g, '&')).concat([...plain.matchAll(/placeholder="([^"]+)"/g)].map(m => m[1])).filter(w => w !== 'ProviderPulse');
const left = [...new Set(words)].filter(w => I.translate(w) === w && I.ES[w] !== w);
ok(words.length > 40 && !left.length, 'every text has Spanish: ' + left.join(' | '));
const app = read('assets/patient.js');
const kinds = [...home.matchAll(/data-kind="([^"]+)"/g)].map(m => m[1].replace(/&amp;/g, '&'));
ok(kinds.length === 9 && kinds.every(k => app.includes("'" + k + "'")), 'every kind of care is one patient search knows');

for (const m of ['Let\'s fix the search', 'We couldn\'t find "1 A St" exactly. Pick a match from the list under the box, check the address, or enter a 5-digit ZIP.', 'We couldn\'t find "1 A St". Check the address, or enter a 5-digit ZIP.', 'We couldn\'t find ZIP 00000. Check it and try again.', '"1234" is not a ZIP code. Enter 5 digits, or a street address.', 'We couldn\'t tell which kind of care "zz" means. Pick a specialty below, or sign in to describe it to our helper.'])
  ok(I.translate(m) !== m && app.includes(m.split('"')[0].split('00000')[0].replace(/'/g, "\\'")), 'said in Spanish, and still what patient search says: ' + m);

// The hand-over: typed on the homepage, searched on /find, kept nowhere
const kept = (what, near) => ({ 'pp.lang.search': JSON.stringify({ at: Date.now(), typed: true, what, near }) });
{ const p = open({ kept: kept('Pharmacies', '38017') }); await wait(400);
  ok(p.$('.what input').value === 'Pharmacies' && p.$('#nearIn').value === '38017' && p.result().cards.length > 0, 'a kind of care searches as if typed on /find');
  ok(!('pp.lang.search' in p.stored), 'the words are removed as they are read');
  ok(!p.urls.join(' ').includes('Pharmacies'), 'and never reach the address bar'); }
{ const p = open({ kept: kept('', '38017') }); await wait(200);
  ok(/Tell us what you need/.test(p.doc.body.textContent), 'nothing typed asks what is needed'); }
{ const p = open({ kept: { 'pp.lang.search': JSON.stringify({ at: Date.now() - 120000, typed: true, what: 'Pharmacies', near: '38017' }) } }); await wait(200);
  ok(p.$('.what input').value === '' && !('pp.lang.search' in p.stored), 'an old hand-over is dropped'); }
// An address with no exact match opens the list its message points to
{ const near = '9999 Poplar Av Colliervile', o = (label, x) => ({ place_type: ['address'], text: label, place_name: label, center: [-89.66 + x, 35.045] });
  const p = open({ kept: kept('Pharmacies', near), answer: q => /geocoding/.test(q) && { features: [o('1 Other Rd, Elsewhere, TN', 0), o('2 Other Rd, Elsewhere, TN', 0.01)] } }); await wait(400);
  ok(/Pick a match from the list/.test(p.doc.body.textContent) && !p.$('.near-list').hidden && p.doc.documentElement.all('.near-opt').length === 2, 'an address not matched exactly shows its choices'); }
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
