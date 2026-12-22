// Guided search ("Help me search", v2/assets/guided-search.js, 2026-12-22).
// Runs the real patient app (app.html's scripts, in order) in a small stand-in
// page, searches once with the form and once with the guided steps, and
// compares every request, card and pin. Invented listings only.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const read = f => readFileSync(f, 'utf8');
const I = require('../v2/assets/i18n.js'), SPEC = require('../v2/assets/specialties.js'), TM = require('../v2/assets/taxonomy-map.js');
const G = require('../v2/assets/guided-search.js'), Track = require('../v2/assets/track.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.error('FAIL', m); } };
const same = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); ok(x === y, m + (x === y ? '' : `: ${x.slice(0, 300)} vs ${y.slice(0, 300)}`)); };
const tick = () => new Promise(r => setTimeout(r, 0));
const settle = async () => { for (let i = 0; i < 12; i++) await tick(); };

// ---- a page small enough to read ------------------------------------------------
class Node_ {
  constructor(name, text) { this.nodeName = name; this.nodeType = name === '#text' ? 3 : 1; this.data = text || ''; this.childNodes = []; this.parentNode = null; }
  get firstChild() { return this.childNodes[0] || null; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n.root === true; }
  get textContent() { return this.nodeType === 3 ? this.data : this.childNodes.map(c => c.textContent).join(''); }
  set textContent(v) { this.childNodes = []; if (v !== '') this.appendChild(new Node_('#text', String(v))); }
  appendChild(k) {
    if (k.nodeName === '#fragment') { k.childNodes.slice().forEach(c => this.appendChild(c)); return k; }
    if (k.parentNode) k.parentNode.removeChild(k);
    k.parentNode = this; this.childNodes.push(k); return k;
  }
  removeChild(k) { this.childNodes = this.childNodes.filter(c => c !== k); k.parentNode = null; return k; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
}
class El extends Node_ {
  constructor(tag, doc) {
    super(tag.toUpperCase()); this.attrs = {}; this.on = {}; this.className = ''; this.hidden = false; this.disabled = false; this.doc = doc; this._value = null;
    this.style = { setProperty() {} };
    const names = () => this.className.split(' ').filter(Boolean);
    this.classList = { contains: c => names().includes(c), add: (...c) => { this.className = [...new Set([...names(), ...c])].join(' '); },
      remove: (...c) => { this.className = names().filter(x => !c.includes(x)).join(' '); },
      toggle: (c, on = !names().includes(c)) => { if (on) this.classList.add(c); else this.classList.remove(c); return on; } };
  }
  setAttribute(k, v) { if (k === 'class') this.className = String(v); else this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  hasAttribute(k) { return k in this.attrs; }
  get id() { return this.attrs.id || ''; } set id(v) { this.attrs.id = v; }
  get value() {
    if (this.nodeName !== 'SELECT') return this._value || '';
    const o = this.all('option'); if (this._value !== null && o.some(x => x._value === this._value)) return this._value;
    const p = o.filter(x => 'selected' in x.attrs).pop() || o[0]; return p ? p._value : '';
  }
  set value(v) { this._value = String(v); }
  addEventListener(t, f) { (this.on[t] = this.on[t] || []).push(f); }
  fire(t, more) { const e = { type: t, target: this, preventDefault() {}, ...more }; (this.on[t] || []).forEach(f => f(e)); }
  click() { if (this.disabled) throw new Error('disabled'); for (const f of this.doc.on.click || []) f({ target: this });
    this.fire('click'); if (this.attrs.type === 'submit') { let n = this; while (n && n.nodeName !== 'FORM') n = n.parentNode; if (n) n.fire('submit'); } }
  focus() { let n = this; while (n) { if (n.hidden) return; n = n.parentNode; } this.doc.activeElement = this; } scrollIntoView() {} getContext() { return null; }
  closest(sel) { const m = /^a\[href\^="tel:"\]$/.test(sel); let n = this; while (n && !(m && n.nodeName === 'A' && /^tel:/.test(n.attrs.href || ''))) n = n.parentNode; return n || null; }
  walk() { return this.childNodes.flatMap(c => c.nodeType === 1 ? [c, ...c.walk()] : []); }
  is(sel) { const m = /^([a-z0-9]*)((?:[.#][\w-]+)*)$/i.exec(sel); if (!m) return false;
    return (!m[1] || this.nodeName === m[1].toUpperCase()) && (m[2].match(/[.#][\w-]+/g) || []).every(x => x[0] === '.' ? this.classList.contains(x.slice(1)) : this.id === x.slice(1)); }
  under(sel) { let n = this.parentNode; while (n && !n.is(sel)) n = n.parentNode; return !!n; }
  all(sel) { return this.walk().filter(n => sel.split(',').some(s => { const p = s.trim().split(/\s+/), last = p.pop(); return n.is(last) && p.every(x => n.under(x)); })); }
  querySelector(s) { return this.all(s)[0] || null; } querySelectorAll(s) { return this.all(s); }
}
const listing = (npi, name, address, code, lat) => ({ npi, name, address, city: 'COLLIERVILLE', state: 'TN', zip: '38017', primary_taxonomy: TM.get(code).displayName, taxonomy_code: code, latitude: lat, longitude: -89.66, phone: '9015550100' });
const CODES = ['207Q00000X', '261QF0400X', '363LF0000X', '207R00000X', '207RC0000X', '122300000X', '3336C0003X', '282N00000X', '101YM0800X', '2084P0800X', '225100000X', '251E00000X', '261QU0200X'];
const LISTINGS = CODES.flatMap((c, i) => [0, 1, 2].map(k => listing(String(1000000000 + i * 10 + k), 'INVENTED ' + i + ' ' + k, (i * 3 + k) + ' TEST RD', c, 35.045 + ((i * 7 + k * 11) % 13) * (k === 2 ? 0.02 : 0.004))));
const CLAIMED = { [LISTINGS[1].npi]: { name: 'Claimed Sample', specialty: 'Family Medicine Physician', payers: ['Medicare'], accepting_new_patients: true, telehealth: true, locations: [] },
  [LISTINGS[2].npi]: { name: 'Claimed Two', specialty: 'Family Medicine Physician', payers: ['Uninsured / self-pay'], locations: [] } };
const PAYERS = ['Medicare', 'TennCare', 'Uninsured / self-pay', 'Other'];
const scripts = [...read('v2/app.html').matchAll(/<script src="assets\/([\w-]+)\.js"/g)].map(m => m[1]).filter(f => !['admin-switch', 'data-dates', 'i18n'].includes(f));
ok(scripts.indexOf('guided-search') >= 0 && scripts.indexOf('guided-search') < scripts.indexOf('patient'), 'the page loads the steps before patient.js');
const code = Object.fromEntries(scripts.map(f => [f, new vm.Script(read(`v2/assets/${f}.js`), { filename: f })]));

function open({ session, hash = '', place } = {}) {
  const doc = { on: {}, activeElement: null, createElement: t => new El(t, doc), createTextNode: t => new Node_('#text', t),
    createDocumentFragment: () => new El('#fragment', doc), addEventListener(t, f) { (this.on[t] = this.on[t] || []).push(f); },
    querySelector: s => doc.documentElement.querySelector(s), querySelectorAll: s => doc.documentElement.querySelectorAll(s), getElementById: i => doc.documentElement.querySelector('#' + i) };
  const make = (tag, id, up) => { const e = new El(tag, doc); if (id) e.id = id; if (up) up.appendChild(e); return e; };
  doc.documentElement = make('html'); doc.documentElement.root = true; doc.head = make('head', '', doc.documentElement); doc.body = make('body', '', doc.documentElement);
  const hdr = make('header', 'hdr', doc.body);
  for (const i of ['apptBtn', 'acctBtn', 'signinBtn']) make('button', i, hdr);
  make('main', 'main', doc.body);
  const requests = [], stored = {}, urls = [], beacons = [];
  const store = () => ({ getItem: k => k in stored ? stored[k] : null, setItem: (k, v) => { stored[k] = String(v); }, removeItem: k => { delete stored[k]; } });
  if (session) stored['pp.session.v1'] = JSON.stringify({ access_token: 't', refresh_token: 'r', role: 'patient', expiresAt: Date.now() + 3.6e6 });
  const win = { on: {}, addEventListener(t, f) { (win.on[t] = win.on[t] || []).push(f); }, scrollTo() {}, requestAnimationFrame: f => setTimeout(f, 0) };
  // Address bar and history, as a browser does them.
  const entries = [{ hash, state: null }]; let at = 0;
  const fire = (t, e) => (win.on[t] || []).slice().forEach(f => f(e || {}));
  const jump = to => { if (to < 0 || to >= entries.length) return; const was = entries[at].hash; at = to; setTimeout(() => { fire('popstate', { state: entries[at].state }); if (entries[at].hash !== was) fire('hashchange'); }, 0); };
  const location = { pathname: '/', search: '', reload() {}, get hash() { return entries[at].hash === '#' ? '' : entries[at].hash; },
    set hash(v) { const h = v && v[0] !== '#' ? '#' + v : v; if (h === location.hash) return; entries.splice(at + 1); entries.push({ hash: h, state: null }); at++; urls.push(h); setTimeout(() => { fire('popstate', { state: null }); fire('hashchange'); }, 0); } };
  const history = { get state() { return entries[at].state; }, back: () => jump(at - 1), forward: () => jump(at + 1),
    pushState(s, _, u) { entries.splice(at + 1); entries.push({ hash: u, state: structuredClone(s) }); at++; urls.push(u, JSON.stringify(s)); },
    replaceState(s, _, u) { entries[at] = { hash: u, state: structuredClone(s) }; urls.push(u, JSON.stringify(s)); } };
  const J = b => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => b, text: async () => JSON.stringify(b) });
  const fetch = async (url, o = {}) => {
    const u = String(url), q = decodeURIComponent(u);
    requests.push((o.method || 'GET') + ' ' + q + (o.body ? ' ' + o.body : ''));
    if (/\/payers/.test(u)) return J({ payers: PAYERS.map(name => ({ name })) });
    if (/providers-public/.test(u)) return J({ providers: CLAIMED });
    if (/\/profile/.test(u)) return J({ role: 'patient', profile: {} });
    if (/geocoding/.test(u)) return J({ features: [{ place_type: ['postal_code'], text: '38017', center: [-89.66, 35.045] }] });
    if (/cdc_places/.test(u)) return J([{ zip: '38017', lat: 35.045, lon: -89.665 }]);
    if (/\/rest\/v1\/(clinics|provider_individuals)\?/.test(u)) {
      const ind = /provider_individuals/.test(u), n = k => +((new RegExp(k + '\\.([-\\d.]+)')).exec(q) || [])[1], codes = (/taxonomy_code=in\.\(([^)]*)\)/.exec(q) || ['', ''])[1];
      return J(LISTINGS.filter(l => TM.get(l.taxonomy_code).individual === ind && codes.includes(l.taxonomy_code) && l.latitude >= n('latitude=gte') && l.latitude <= n('latitude=lte')));
    }
    return J([]);
  };
  const pins = [];
  const layer = { addTo() { return layer; }, clearLayers() { pins.length = 0; }, bindTooltip() {}, on() {} };
  const pin = kind => (p, o) => { pins.push([kind, p, o && o.icon ? o.icon.html : null]); return layer; };
  const map = { setView: () => map, fitBounds() {}, invalidateSize() {}, remove() {}, getZoom: () => 11 };
  const ctx = vm.createContext(Object.assign(win, { document: doc, location, history, fetch, console, setTimeout, clearTimeout, setInterval, clearInterval, URL, URLSearchParams, AbortController, AbortSignal,
    navigator: { userAgent: '', sendBeacon: (u, b) => { beacons.push(b); return true; }, geolocation: { getCurrentPosition: (y, n) => place ? y({ coords: { latitude: 35.045, longitude: -89.66 } }) : n({ code: 1 }) } },
    sessionStorage: store(), localStorage: store(), Node: Node_, atob, btoa,
    L: { map: () => map, control: { zoom: () => layer }, tileLayer: () => layer, layerGroup: () => layer, circle: pin('ring'), circleMarker: pin('dot'), marker: pin('pin'), divIcon: o => o } }));
  ctx.window = ctx; ctx.self = ctx;
  scripts.forEach(f => code[f].runInContext(ctx));
  const $ = s => doc.querySelector(s), shown = n => { while (n) { if (n.hidden) return false; n = n.parentNode; } return true; };
  const named = t => [...doc.documentElement.walk()].find(n => /^(BUTTON|A)$/.test(n.nodeName) && shown(n) && (n.attrs['aria-label'] === t || n.textContent === t || (n.classList.contains('gd-choice') && n.childNodes[0].textContent === t)));
  const p = { ctx, $, requests, stored, urls, beacons, history, location, doc, pins,
    tap: async t => { const b = named(t); if (!b) throw new Error('no button "' + t + '" on: ' + ($('.guide') || doc.body).textContent.slice(0, 200)); b.click(); await settle(); },
    has: t => !!named(t), title: () => { const t = $('.gd-title'); return t && shown(t) ? t.textContent : null; }, step: () => $('.gd-step').textContent,
    back: async () => { history.back(); await settle(); }, forward: async () => { history.forward(); await settle(); },
    counts: () => { ctx.Track.flush(); return beacons.flatMap(b => JSON.parse(b).events.map(e => e.name + e.n)); },
    // What the visitor gets: the count line, every card in order, and the pins.
    result: () => ({ text: $('.results').textContent, cards: $('.results').all('.res').map(c => c.textContent), pins: pins.slice() }),
    form: async (what, zip, miles, payer) => { $('.what input').value = what; const z = $('#nearIn'); z.value = zip; z.fire('change'); await settle();
      $('.miles select').value = String(miles); $('.payer select').value = payer; $('.payer select').fire('change'); $('.sgo').click(); await settle(); } };
  return p;
}
const page = async o => { const p = open(o); await settle(); return p; };
// group, kind (null when the group has nothing inside it), then the rest.
async function guided(p, group, kind, miles, plan) {
  await p.tap('Help me search'); await p.tap(group);
  if (G.noticeFor(group)) await p.tap('Continue my search');
  if (kind) await p.tap(kind);
  p.$('#gdZip').value = '38017'; await p.tap('Next');
  if (PAYERS.includes(plan)) { p.$('#gdPlan').value = plan; await p.tap('Next'); } else await p.tap(plan);
  await p.tap(miles ? 'Within ' + miles + ' miles' : 'Skip this question');
}
const searches = p => p.requests.filter(r => !/\/payers|\/track|callback-request/.test(r)).map(r => r.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, 'NOW'));

// ---- the choices and the form agree ----------------------------------------------
const labels = SPEC.map(s => s[0]), doors = TM.careTypes;
{ const offered = doors.flatMap(d => G.kindsIn(d, labels));
  same([...offered, ...G.FORM_GROUPS].sort(), labels.slice().sort(), 'each of the 44 specialties is offered once, or answered by its whole group');
  ok(offered.every(l => { const d = doors.find(x => G.kindsIn(x, labels).includes(l)), in_ = new Set(TM.codesForCare(d)); return d === 'Doctors & clinics' || TM.codesFor(l).some(c => in_.has(c)); }), 'a specialty sits in a group it shares codes with'); }

// ---- same answers, same results ----------------------------------------------------
const CASES = [['Doctors & clinics', 'Primary care / family doctor', 10, 'Medicare'], ['Doctors & clinics', 'Primary care / family doctor', 25, 'No insurance'],
  ['Doctors & clinics', 'Heart / cardiology', 5, 'Not sure'], ['Dental', null, 0, 'Skip this question'], ['Pharmacies', null, 50, 'TennCare'],
  ['Emergency rooms & hospitals', null, 10, 'Not sure'], ['Mental health & addiction', 'Everything in this group', 25, 'Medicare'],
  ['Mental health & addiction', 'Mental health & counseling', 10, 'Not sure'], ['Therapy & rehab', 'Physical & occupational therapy', 10, 'Other'],
  ['Home & senior care', 'Home health & in-home care', 10, 'Not sure'], ['Urgent care', null, 10, 'Medicare']];
let cards = 0;
await Promise.all(CASES.map(async ([group, kind, miles, plan]) => {
  const what = !kind || kind === 'Everything in this group' ? group : kind, name = [what, miles || 'default', plan].join(', ');
  const f = await page(), g = await page();
  await f.form(what, '38017', miles || 10, plan === 'No insurance' ? G.SELF_PAY : PAYERS.includes(plan) ? plan : '');
  await guided(g, group, kind, miles, plan);
  const a = f.result(), b = g.result(); cards += a.cards.length;
  ok(a.cards.length > 0 && a.pins.length > 0, name + ': the form finds listings');
  same(b, a, name + ': the same count, cards, order and pins');
  same(searches(g), searches(f), name + ': the same requests, in the same order');
}));
ok(cards > 40, 'the comparison covers enough cards (' + cards + ')');
// Every other choice: the form sends the same request for it.
{ const bad = [], all = doors.flatMap(d => [...(d === 'Doctors & clinics' ? [] : [null]), ...G.kindsIn(d, labels)].map(k => [d, k]));
  await Promise.all(all.map(async ([d, k]) => {
    const f = await page(), g = await page(), inside = G.kindsIn(d, labels).length;
    await f.form(k || d, '38017', 10, ''); await guided(g, d, k || (inside ? 'Everything in this group' : null), 10, 'Not sure');
    if (JSON.stringify([searches(f), f.result()]) !== JSON.stringify([searches(g), g.result()])) bad.push(k || d);
  }));
  ok(all.length === 51, all.length + ' choices compared');
  same(bad, [], 'every care group and specialty on offer gives the form\'s results'); }
{ const f = await page({ place: true }), g = await page({ place: true });
  f.$('.what input').value = 'Dental'; f.$('.near-me').click(); await settle(); f.$('.sgo').click(); await settle();
  await g.tap('Help me search'); await g.tap('Dental'); await g.tap('Use my location'); await g.tap('Not sure'); await g.tap('Within 10 miles');
  same(g.result(), f.result(), 'from the visitor\'s location: the same results'); }

// ---- the answers above the results, and Edit -----------------------------------------
{ const p = await page(); await guided(p, 'Doctors & clinics', 'Primary care / family doctor', 10, 'No insurance');
  const row = () => p.$('.gd-alist').all('li').map(l => l.childNodes.slice(0, 2).map(c => c.textContent).join(': '));
  same(row(), ['Kind of care: Primary care / family doctor', 'Near: 38017', 'Insurance: No insurance', 'Distance: Within 10 miles'], 'the four answers are shown');
  ok(p.doc.activeElement === p.$('.gd-atitle'), 'focus lands on the answers, not at the top of the page');
  ok(!/low.?cost|free/i.test(p.$('.gd-answers').textContent) && !p.$('.fchip.on'), 'no insurance: nothing is called free or low cost, and no filter is switched on');
  await p.tap('Edit distance'); ok(p.doc.activeElement === p.$('.gd-title'), 'Edit moves focus to the question'); ok(p.step() === 'Step 4 of 4' && !p.has('Skip this question'), 'Edit opens that question');
  await p.tap('Within 25 miles'); ok(p.title() === null && row()[3] === 'Distance: Within 25 miles' && row()[2] === 'Insurance: No insurance', 'and goes straight back to the results, other answers kept');
  const f = await page(); await f.form('Primary care / family doctor', '38017', 25, G.SELF_PAY); same(p.result(), f.result(), 'an edited answer gives the form\'s results too');
  await p.tap('Edit kind of care'); await p.tap('Therapy & rehab'); await p.tap('Chiropractic'); ok(row()[0] === 'Kind of care: Chiropractic' && row()[3] === 'Distance: Within 25 miles', 'editing the kind of care asks only that');
  await p.tap('Edit kind of care'); await p.tap('Dental'); ok(p.title() === null && row()[0] === 'Kind of care: Dental', 'a group with nothing inside it goes straight back');
  await p.back(); ok(p.step() === 'Step 1 of 4', 'the browser\'s Back button returns to the question');
  await p.form('Eye care', '38017', 10, ''); ok(p.$('.gd-answers').hidden, 'a search from the form clears the row'); }

// ---- Back, forward, reload ---------------------------------------------------------
{ const p = await page(); await p.tap('Help me search');
  ok(p.step() === 'Step 1 of 4' && /call 911/.test(p.$('.gd-911').textContent) && !p.has('Back'), 'step 1 says to call 911');
  await p.tap('Doctors & clinics'); ok(p.step() === 'Step 1 of 4' && p.location.hash === '#/guide/1', 'the specialty question is still step 1');
  await p.tap('Eye care'); p.$('#gdZip').value = '123'; await p.tap('Next'); ok(p.step() === 'Step 2 of 4' && /5-digit/.test(p.$('.gd-msg').textContent), 'a short ZIP is caught');
  ok(!p.has('Skip this question'), 'the place cannot be skipped');
  p.$('#gdZip').value = '38017'; await p.tap('Next'); await p.tap('No insurance'); ok(p.step() === 'Step 4 of 4' && p.location.hash === '#/guide/4', 'the address holds the step number');
  const pressed = () => p.$('.guide').all('.gd-choice').filter(b => b.attrs['aria-pressed'] === 'true').map(b => b.childNodes[0].textContent);
  await p.tap('Back'); same(pressed(), ['No insurance'], 'Back keeps the insurance answer');
  await p.back(); ok(p.$('#gdZip').value === '38017', 'the browser\'s Back keeps the ZIP');
  await p.back(); same(pressed(), ['Eye care'], 'and the specialty'); await p.back(); same(pressed(), ['Doctors & clinics'], 'and the group, two screens of one step');
  ok(p.doc.activeElement === p.$('.gd-title') && p.$('.gd-title').attrs['aria-describedby'] === 'gdStep', 'each screen moves focus to its question, read with its step');
  await p.forward(); await p.forward(); ok(p.step() === 'Step 2 of 4', 'Forward works too');
  for (const f of p.doc.on.keydown) f({ key: 'Escape' }); await settle(); ok(p.step() === 'Step 2 of 4' && p.title(), 'Escape does not throw the answers away');
  await p.back(); await p.back(); await p.back(); ok(p.title() === null && p.$('.start'), 'Back from the first question is the home page'); }
{ const p = await page({ hash: '#/guide/3' }); ok(p.step() === 'Step 1 of 4' && p.location.hash === '#/guide/1', 'a reload in the middle starts again at step 1'); }

// ---- not sure, and safety -----------------------------------------------------------
{ const p = await page(); await p.tap('Help me search'); await p.tap('Not sure');
  ok(/family doctor can refer you/.test(p.$('.guide').textContent), 'signed out, not sure offers primary care and says a family doctor can refer');
  await p.tap('Search for primary care'); ok(p.step() === 'Step 2 of 4', 'and goes on to the place'); }
{ const p = await page({ session: true }); await p.tap('Help me search'); await p.tap('Therapy & rehab'); await p.tap('Not sure'); ok(p.location.hash === '#/ask' && p.$('.sheet') && p.title() === null, 'signed in, not sure opens the Describe it helper'); }
for (const [g, n] of [['Emergency rooms & hospitals', '911'], ['Rides & transport', '911'], ['Mental health & addiction', '988']]) {
  const p = await page(); await p.tap('Help me search'); await p.tap(g);
  ok(p.has('Call ' + n) && p.has('Call 911') && p.has('Continue my search'), g + ' shows ' + n + ' before going on');
  await p.tap('Call ' + n); ok(!p.counts().some(c => /call_tap/.test(c)), 'a call to ' + n + ' is never counted'); }

// ---- privacy ----------------------------------------------------------------------
{ const p = await page(); await p.tap('Help me search'); await p.tap('Mental health & addiction'); await p.tap('Continue my search'); await p.tap('Mental health & counseling');
  p.$('#gdZip').value = '38017'; await p.tap('Next'); p.$('#gdPlan').value = 'TennCare'; await p.tap('Next');
  ok(p.requests.filter(r => !/\/payers\?zip=38017$|\/payers$|callback-request/.test(r)).length === 0, 'answering sends nothing but the plan list request the form also makes');
  same(p.stored, {}, 'nothing is stored in the browser');
  ok(p.urls.every(u => /^#\/guide\/[1-4]$|^\{"guide":\d+,"run":\d+\}$/.test(u)), 'the address bar and history hold only step numbers');
  await p.tap('Within 10 miles');
  same(p.counts().sort(), ['guided_done1', 'guided_start1', 'page1', 'search_run1'], 'the counters say started and finished, and nothing about the answers');
  ok(!/Mental|38017|TennCare/.test(p.beacons.join()), 'no answer is in a counter');
  same(p.stored, {}, 'and still nothing is stored after the search');
  await p.tap('Edit distance'); await p.tap('Within 5 miles'); ok(!p.counts().includes('guided_done1') || p.counts().filter(c => c === 'guided_done1').length === 1, 'an edit is not a second finish'); }
ok(Track.allowed('app', 'step', 'guided_start') && Track.allowed('app', 'step', 'guided_done') && !Track.forListing('app', 'step', 'guided_done', '1234567893'), 'both counters are on the fixed list and name no listing');
{ const js = read('v2/assets/guided-search.js'); ok(!/localStorage|sessionStorage|document\.cookie|fetch\(|sendBeacon|innerHTML/.test(js), 'the steps touch no storage and send no request'); }
ok([read('v2/netlify/functions/payers.js'), read('supabase/migrations/003_insurance_payers.sql')].every(t => t.includes(`'${G.SELF_PAY}'`)), '"No insurance" is the form\'s own choice of that name');

// ---- Spanish --------------------------------------------------------------------------
{ const seen = new Set(), grab = p => { for (const root of [p.$('.guide'), p.$('.gd-answers'), p.$('.find-help')]) if (root) for (const n of [root, ...root.walk()]) {
    n.childNodes.filter(c => c.nodeType === 3).forEach(c => seen.add(c.data)); if (n.attrs['aria-label']) seen.add(n.attrs['aria-label']); } };
  for (const d of doors) { const p = await page(); grab(p); await p.tap('Help me search'); grab(p); await p.tap(d); grab(p);
    if (G.noticeFor(d)) { await p.tap('Continue my search'); grab(p); }
    if (G.kindsIn(d, labels).length) await p.tap(G.kindsIn(d, labels)[0]);
    p.$('.gd-go').click(); await settle(); grab(p); await p.tap('Use my location'); grab(p); p.$('#gdZip').value = '38017'; await p.tap('Next'); grab(p); await p.tap('Next'); grab(p); await p.tap('No insurance'); grab(p); await p.tap('Within 5 miles'); grab(p); }
  { const p = await page(); await p.tap('Help me search'); await p.tap('Not sure'); grab(p); }
  const plain = [...seen].filter(t => /[a-z]/i.test(t) && I.translate(t) === t && !I.ES[t] && !['Medicare', 'TennCare'].includes(t));
  ok(seen.size > 100, 'the walk saw every screen (' + seen.size + ' texts)'); same(plain, [], 'every text has Spanish');
  const src = read('v2/assets/guided-search.js') + Object.values(I.ES).join(); ok(!/\u2014/.test(src), 'no em dash'); }
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
