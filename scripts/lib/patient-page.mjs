// A small stand-in for the browser that runs the real patient app (app.html's
// scripts, in order) against invented listings. Shared by the page tests.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const read = f => readFileSync(f, 'utf8');
const TM = require('../../v2/assets/taxonomy-map.js');
const tick = () => new Promise(r => setTimeout(r, 0));
export const settle = async () => { for (let i = 0; i < 12; i++) await tick(); };

// ---- a page small enough to read ------------------------------------------------
export class Node_ {
  constructor(name, text) { this.nodeName = name; this.nodeType = name === '#text' ? 3 : 1; this.data = text || ''; this.childNodes = []; this.parentNode = null; }
  get firstChild() { return this.childNodes[0] || null; }
  contains(n) { while (n && n !== this) n = n.parentNode; return !!n; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n.root === true; }
  get textContent() { return this.nodeType === 3 ? this.data : this.childNodes.map(c => c.textContent).join(''); }
  set textContent(v) { this.childNodes = []; if (v !== '') this.appendChild(new Node_('#text', String(v))); }
  insertBefore(k, ref) {
    if (k.parentNode) k.parentNode.removeChild(k);
    const i = ref ? this.childNodes.indexOf(ref) : -1; k.parentNode = this;
    if (i < 0) this.childNodes.push(k); else this.childNodes.splice(i, 0, k); return k;
  }
  appendChild(k) {
    if (k.nodeName === '#fragment') { k.childNodes.slice().forEach(c => this.appendChild(c)); return k; }
    if (k.parentNode) k.parentNode.removeChild(k);
    k.parentNode = this; this.childNodes.push(k); return k;
  }
  removeChild(k) { this.childNodes = this.childNodes.filter(c => c !== k); k.parentNode = null; return k; }
  replaceChild(k, old) { this.insertBefore(k, old); this.removeChild(old); return old; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
}
export class El extends Node_ {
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
  matches(sel) { return sel === ':hover' ? !!this.hovered : this.is(sel); }
  walk() { return this.childNodes.flatMap(c => c.nodeType === 1 ? [c, ...c.walk()] : []); }
  is(sel) { const d = /^\[([\w-]+)="([^"]*)"\]$/.exec(sel); if (d) return this.attrs[d[1]] === d[2];
    const m = /^([a-z0-9]*)((?:[.#][\w-]+)*)$/i.exec(sel); if (!m) return false;
    return (!m[1] || this.nodeName === m[1].toUpperCase()) && (m[2].match(/[.#][\w-]+/g) || []).every(x => x[0] === '.' ? this.classList.contains(x.slice(1)) : this.id === x.slice(1)); }
  under(sel) { let n = this.parentNode; while (n && !n.is(sel)) n = n.parentNode; return !!n; }
  all(sel) { return this.walk().filter(n => sel.split(',').some(s => { const p = s.trim().split(/\s+/), last = p.pop(); return n.is(last) && p.every(x => n.under(x)); })); }
  querySelector(s) { return this.all(s)[0] || null; } querySelectorAll(s) { return this.all(s); }
}
export const listing = (npi, name, address, code, lat) => ({ npi, name, address, city: 'COLLIERVILLE', state: 'TN', zip: '38017', primary_taxonomy: TM.get(code).displayName, taxonomy_code: code, latitude: lat, longitude: -89.66, phone: '9015550100' });
export const CODES = ['207Q00000X', '261QF0400X', '363LF0000X', '207R00000X', '207RC0000X', '122300000X', '3336C0003X', '282N00000X', '101YM0800X', '2084P0800X', '225100000X', '251E00000X', '261QU0200X'];
export const LISTINGS = CODES.flatMap((c, i) => [0, 1, 2].map(k => listing(String(1000000000 + i * 10 + k), 'INVENTED ' + i + ' ' + k, (i * 3 + k) + ' TEST RD', c, 35.045 + ((i * 7 + k * 11) % 13) * (k === 2 ? 0.02 : 0.004))));
export const CLAIMED = { [LISTINGS[1].npi]: { name: 'Claimed Sample', specialty: 'Family Medicine Physician', payers: ['Medicare'], accepting_new_patients: true, telehealth: true, locations: [] },
  [LISTINGS[2].npi]: { name: 'Claimed Two', specialty: 'Family Medicine Physician', payers: ['Uninsured / self-pay'], locations: [] } };
export const PAYERS = ['Medicare', 'TennCare', 'Uninsured / self-pay', 'Other'];
export const scripts = [...read('v2/app.html').matchAll(/<script src="assets\/([\w-]+)\.js"/g)].map(m => m[1]).filter(f => !['admin-switch', 'data-dates', 'i18n'].includes(f));
const code = Object.fromEntries(scripts.map(f => [f, new vm.Script(read(`v2/assets/${f}.js`), { filename: f })]));

// `listings` and `claimed` replace the invented ones; `answer(url, options)` may
// answer a request itself (a body, or { status }); `wide` is a computer's width;
// `kept` is what the browser's storage already holds.
export function open({ session, hash = '', place, listings = LISTINGS, claimed = CLAIMED, answer, wide, kept } = {}) {
  const doc = { on: {}, activeElement: null, createElement: t => new El(t, doc), createTextNode: t => new Node_('#text', t),
    createDocumentFragment: () => new El('#fragment', doc), addEventListener(t, f) { (this.on[t] = this.on[t] || []).push(f); },
    querySelector: s => doc.documentElement.querySelector(s), querySelectorAll: s => doc.documentElement.querySelectorAll(s), getElementById: i => doc.documentElement.querySelector('#' + i) };
  const make = (tag, id, up) => { const e = new El(tag, doc); if (id) e.id = id; if (up) up.appendChild(e); return e; };
  doc.documentElement = make('html'); doc.documentElement.root = true; doc.head = make('head', '', doc.documentElement); doc.body = make('body', '', doc.documentElement);
  const hdr = make('header', 'hdr', doc.body);
  for (const i of ['apptBtn', 'acctBtn', 'signinBtn']) make('button', i, hdr);
  make('main', 'main', doc.body);
  const requests = [], stored = { ...kept }, urls = [], beacons = [];
  const store = () => ({ getItem: k => k in stored ? stored[k] : null, setItem: (k, v) => { stored[k] = String(v); }, removeItem: k => { delete stored[k]; } });
  if (session) stored['pp.session.v1'] = JSON.stringify({ access_token: 't', refresh_token: 'r', role: 'patient', expiresAt: Date.now() + 3.6e6 });
  const win = { on: {}, addEventListener(t, f) { (win.on[t] = win.on[t] || []).push(f); }, scrollTo() {}, matchMedia: wide === undefined ? undefined : q => ({ matches: /min-width: 901px/.test(q) && wide, addEventListener() {} }), requestAnimationFrame: f => setTimeout(f, 0) };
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
    const own = answer && await answer(q, o); if (own) return own.status ? { ok: false, status: own.status, headers: { get: () => null }, json: async () => ({}), text: async () => '{}' } : J(own);
    if (/\/payers/.test(u)) return J({ payers: PAYERS.map(name => ({ name })) });
    if (/providers-public/.test(u)) return J({ providers: claimed });
    if (/\/profile/.test(u)) return J({ role: 'patient', profile: {} });
    if (/geocoding/.test(u)) return J({ features: [{ place_type: ['postal_code'], text: '38017', center: [-89.66, 35.045] }] });
    if (/cdc_places/.test(u)) return J([{ zip: '38017', lat: 35.045, lon: -89.665 }]);
    if (/\/rest\/v1\/(clinics|provider_individuals)\?/.test(u)) {
      const ind = /provider_individuals/.test(u), n = k => +((new RegExp(k + '\\.([-\\d.]+)')).exec(q) || [])[1], codes = (/taxonomy_code=in\.\(([^)]*)\)/.exec(q) || ['', ''])[1];
      return J(listings.filter(l => TM.get(l.taxonomy_code).individual === ind && codes.includes(l.taxonomy_code) && l.latitude >= n('latitude=gte') && l.latitude <= n('latitude=lte')));
    }
    return J([]);
  };
  const pins = [];
  const layer = { addTo() { return layer; }, clearLayers() { pins.length = 0; }, bindTooltip() {}, on() {}, setIcon() {}, setZIndexOffset() {}, setStyle() {}, bringToFront() {}, openTooltip() {}, getLatLng: () => [0, 0] };
  const pin = kind => (p, o) => { pins.push([kind, p, o && o.icon ? o.icon.html : null]); return layer; };
  const map = { setView: () => map, fitBounds() {}, invalidateSize() {}, remove() {}, getZoom: () => 11, panTo() {}, getBounds: () => ({ pad: () => ({ contains: () => true }) }) };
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
export const page = async o => { const p = open(o); await settle(); return p; };
