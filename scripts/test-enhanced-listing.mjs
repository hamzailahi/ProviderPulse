// Enhanced listings (2026-12-22): who is enhanced (server only), what the
// larger card and page show, and the promise that matters most: with the
// setting on or off, search order, filters, map pins and the AI navigator's
// picks are identical. Invented data, no network.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const E = require('../v2/assets/enhanced-listing.js');
const Track = require('../v2/assets/track.js');
const I = require('../v2/assets/i18n.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const same = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m);
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// ---- the setting and the booking link ---------------------------------------
same(E.parseNpis(undefined), [], 'missing: nobody');
same(E.parseNpis('  '), [], 'empty: nobody');
same(E.parseNpis(' 1000000004,abc, 123,1000000012,10000000045,,1000000004, 1000 000004'), ['1000000004', '1000000012'], 'spaces trimmed, repeats and bad entries ignored');
ok(E.httpsUrl('https://book.example.com/a?b=1') === 'https://book.example.com/a?b=1', 'an https link is kept');
for (const bad of ['http://book.example.com', 'javascript:alert(1)', 'data:text/html,x', '//book.example.com', 'book.example.com', 'https://', 'https://localhost', 'https://a:b@book.example.com', 'https://good.example.com@evil.example.com', 'https:\\\\book.example.com', 'https://book.example.com/a b', '', null, undefined, {}, 'https://book.example.com/' + 'x'.repeat(500)])
  ok(E.httpsUrl(bad) === null, 'not a booking link: ' + String(bad).slice(0, 40));

// ---- hours ------------------------------------------------------------------
const HOURS = { mon: { open: '08:00', close: '17:00' }, tue: { open: '08:30', close: '12:00' }, sat: null };
const TUE = new Date(2026, 11, 22, 10), SUN = new Date(2026, 11, 20, 10), MON = new Date(2026, 11, 21, 10);
ok(E.today(HOURS, TUE) === '8:30 AM to 12:00 PM' && E.today(HOURS, MON) === '8:00 AM to 5:00 PM', 'today\'s hours by weekday');
ok(E.today(HOURS, SUN) === 'Closed all day', 'a day left out is closed');
ok([null, undefined, {}, 'x', { mon: null }].every(x => E.today(x, TUE) === null && !E.week(x).length), 'no hours given: nothing said, never "closed"');
ok(E.today({ mon: { open: '08:00', close: '17:00' }, tue: { open: 'soon' } }, TUE) === null, 'a day that cannot be read is left out, never "closed"');
ok(E.clock('00:15') === '12:15 AM' && E.clock('25:00') === null, 'clock edges');
const twoSites = { office_hours: HOURS, hours_note: 'main', locations: [{ address_line: '200 Sample Street, Suite 3', zip: '38017', office_hours: { mon: { open: '10:00', close: '14:00' } } }, { address_line: '1 Main', zip: '38017' }] };
ok(E.hoursAt(twoSites, '200 SAMPLE STREET', '38017').hours.mon.open === '10:00', 'the address shown uses its own hours');
ok(E.hoursAt(twoSites, '1 Main', '38017').hours === HOURS && E.hoursAt(twoSites, null, null).note === 'main', 'else the practice\'s');

// ---- the layout, through a tiny h() -----------------------------------------
const h = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat(9).filter(k => k !== null && k !== undefined && k !== false) });
const text = n => Array.isArray(n) ? n.filter(Boolean).map(text).join('|') : typeof n === 'object' ? n.kids.map(text).join('|') : String(n);
const FULL = { bio: 'We see adults.', hours: HOURS, payers: ['A', 'B', 'C', 'D', 'E', 'F'], now: TUE };
const card = text(E.cardParts(h, { ...FULL, top: h('div', {}, 'Name'), type: 'Family', badges: [h('span', {}, 'Telehealth')], actions: [h('a', {}, 'Book online')] }));
ok(/^Enhanced listing/.test(card) && ['We see adults.', 'Hours today|8:30 AM to 12:00 PM', 'A, B, C, D', 'and 2 more', 'Telehealth', 'Book online'].every(x => card.includes(x)), 'the card shows what was filled in, labelled');
const bare = text(E.cardParts(h, { top: h('div', {}, 'Name'), badges: [], actions: [], payers: [], bio: '', hours: null }));
ok(bare === 'Enhanced listing|Name', 'nothing filled in: nothing shown, not even a heading');
const page = text(E.detailParts(h, { ...FULL, hoursNote: 'Lunch 12 to 1', badges: [], locations: [{ label: 'Main', address_line: '1 Main', city: 'X', state: 'TN', zip: '38017' }, { label: 'No address' }], actions: [h('a', {}, 'CONTACT')], locActions: () => [] }));
const at = ['We see adults.', 'Office hours', 'Location', 'Insurance taken', 'CONTACT'].map(x => page.indexOf(x));
ok(at.every((x, i) => x >= 0 && (!i || x > at[i - 1])), 'the page order: description, hours, locations, insurance, contact');
ok(!page.includes('No address') && text(E.detailParts(h, {})) === 'Enhanced listing', 'a location with no address, and empty sections, are left out');
ok(/confirm your plan/.test(page), 'plans say to confirm');

// ---- what is missing ---------------------------------------------------------
const left = (p, i, l) => E.checklist(p, i, l).filter(x => !x[1]).map(x => x[0]);
ok(left({}, [], []).length === 8, 'an empty listing misses all eight');
same(left({ bio: 'x', office_hours: HOURS, accepting_new_patients: false, telehealth: false, phone: '1', booking_url: 'https://b.example.com', address_line: '1' }, ['A'], null), [], '"no" is an answer, not a gap');
same(left({ bio: 'x', office_hours: HOURS, accepting_new_patients: true, telehealth: true, phone: '1', booking_url: 'http://b.example.com', address_line: '1' }, ['A'], []), ['Booking link'], 'an http link counts as missing');

// ---- the server ----------------------------------------------------------------
Object.assign(process.env, { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'svc', ANTHROPIC_API_KEY: 'k' });
const [A, B, UNVER, PEND, BLOCK, ADDED, HELD] = ['1000000004', '1000000012', '1000000020', '1000000038', '1000000046', '1000000053', '1000000061'];
const base = { npi_verified: true, review_status: 'clear', taxonomy_desc: 'Family Medicine Physician', city: 'COLLIERVILLE', state: 'TN', zip: '38017', phone: '9015550100', accepting_new_patients: true, telehealth: true, bio: 'Invented.', office_hours: HOURS };
let noReviewColumn = false, sent = [];
const DB = {
  provider_profiles: [{ ...base, id: 'u1', npi: A, org_name: 'Sample Practice', address_line: '100 Example Pkwy', booking_url: 'https://book.example.com/a' },
    { ...base, id: 'u2', npi: B, org_name: 'Second Practice', address_line: '9 Test Rd', telehealth: null, booking_url: 'http://book.example.com/b' },
    { ...base, id: 'u3', npi: UNVER, npi_verified: false, org_name: 'Unverified' }, { ...base, id: 'u4', npi: PEND, review_status: 'pending', org_name: 'Pending' },
    { ...base, id: 'u5', npi: BLOCK, review_status: 'blocked', org_name: 'Blocked' }],
  provider_npis: [{ ...base, id: 'n1', npi: ADDED, org_name: 'Added Office', booking_url: 'javascript:alert(1)' }, { ...base, id: 'n2', npi: HELD, review_status: 'pending' }],
  provider_insurance: [{ provider_id: 'u1', payer_name: 'Aetna' }, { provider_id: 'u2', payer_name: 'Medicare' }],
  provider_locations: [{ provider_id: 'u1', npi: A, address_line: '200 Sample St', city: 'Collierville', state: 'TN', zip: '38017', latitude: 35.2, longitude: -89.7, verified: false }]
};
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(String(url)), q = decodeURIComponent(u.search);
  sent.push([opts.method || 'GET', u.href, opts.body || null]);
  const J = (b, status = 200) => ({ ok: status < 300, status, json: async () => b, text: async () => JSON.stringify(b) });
  if (u.pathname === '/auth/v1/user') return J({ id: 'pat', email: 'p@example.org' });
  if (/anthropic/.test(u.host)) return J({ content: [{ type: 'text', text: 'Here you go.' }] });
  if (/npiregistry/.test(u.host)) return J({ results: ['1999999984', B, A].map((npi, i) => ({ number: npi, basic: { organization_name: 'ORG ' + i }, enumeration_type: 'NPI-2',
    addresses: [{ address_purpose: 'LOCATION', address_1: i + ' MAIN', city: 'COLLIERVILLE', state: 'TN', postal_code: '38017', telephone_number: '901-555-0100' }], taxonomies: [{ desc: 'Family Medicine', primary: true }] })) });
  if (u.host !== 'db.example') return J([], 500);
  const t = u.pathname.replace('/rest/v1/', '');
  if (t === 'patient_profiles') return J([{ id: 'pat', first_name: 'Test', zip: '38017', insurance_payer: 'Aetna', conditions: [] }]);
  if (t === 'provider_profiles' && noReviewColumn && /review_status/.test(q)) return J({}, 400);
  let rows = (DB[t] || []).slice();
  const only = /npi=in\.\(([^)]*)\)/.exec(q); if (only) rows = rows.filter(r => only[1].split(',').includes(r.npi));
  if (/review_status=eq\.clear/.test(q)) rows = rows.filter(r => r.review_status === 'clear');
  if (/[?&]id=eq\.pat/.test(q)) rows = [];
  return J(rows);
};
const pub = require('../v2/netlify/functions/providers-public.js');
const ask = async (setting, qs = { all: '1' }) => {
  if (setting === undefined) delete process.env.ENHANCED_LISTINGS; else process.env.ENHANCED_LISTINGS = setting;
  return (await pub.handler({ httpMethod: 'GET', queryStringParameters: qs, headers: {} })).body;
};
const who = body => Object.values(JSON.parse(body).providers).filter(p => p.enhanced).map(p => p.npi).sort();
const EVERYONE = [A, UNVER, PEND, BLOCK, ADDED, HELD, '1999999984'].join(',');
const off = await ask(undefined);
ok(!/enhanced/.test(off) && off === await ask('') && off === await ask('nonsense, 12'), 'missing, empty or invalid: the answer is byte for byte the same');
same(who(await ask(EVERYONE)), [A, ADDED], 'only claimed, verified, cleared listings: not unverified, pending, blocked, held or unclaimed');
same(who(await ask(EVERYONE, { npis: `${A},${B},${UNVER},${PEND}` })), [A], 'the same by NPI');
{ const on = JSON.parse(await ask(A)), stripped = JSON.parse(JSON.stringify(on)); delete stripped.providers[A].enhanced;
  ok(JSON.stringify(stripped) === off, 'enhanced: true is the only difference in the answer, order included'); }
{ const p = JSON.parse(off).providers; ok(p[A].booking_url === 'https://book.example.com/a' && p[B].booking_url === null && p[ADDED].booking_url === null, 'only https booking links are published'); }
noReviewColumn = true; same(who(await ask(EVERYONE)), [ADDED], 'when clearance cannot be read, an account listing is not enhanced'); noReviewColumn = false;

// ---- saving a booking link -----------------------------------------------------
ok(['profile.js', 'provider-npis.js'].every(f => /updates\.booking_url = httpsUrl\(typed\);\s+if \(typed && !updates\.booking_url\)/.test(read('v2/netlify/functions/' + f))), 'both save paths refuse a link that is not https');

// ---- the AI navigator: same questions, same picks -------------------------------
const nav = require('../v2/netlify/functions/patient-match.js');
const realISO = Date.prototype.toISOString;
Date.prototype.toISOString = function () { return '2026-12-22T12:00:00.000Z'; };   // requests carry the time they were sent
const match = async setting => {
  process.env.ENHANCED_LISTINGS = setting; sent = [];
  const r = await nav.handler({ httpMethod: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify({ specialty: 'Family Medicine', zip: '38017' }) });
  return { status: r.statusCode, body: r.body, sent };
};
const n0 = await match(''), n1 = await match([B, A, ADDED].join(','));
ok(n0.status === 200 && JSON.parse(n0.body).providers.length === 3 && JSON.parse(n0.body).providers.some(p => p.registered), 'the navigator picks from claimed and unclaimed listings');
same(n0, n1, 'setting on or off: the same requests, the same prompt and the same picks');

Date.prototype.toISOString = realISO;

// ---- patient search: order, filters and pins, on the real code -------------------
const src = read('v2/assets/patient.js');
function lift(name) {
  const i = src.indexOf('function ' + name + '('); if (i < 0) throw new Error(name + ' not found');
  let d = 0, k = src.indexOf('{', i);
  for (; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) break; }
  return src.slice(i, k + 1);
}
const ctx = vm.createContext({ console, setTimeout, clearTimeout, AbortSignal, navigator: { userAgent: '' }, document: { createElement: () => ({}) } });
ctx.window = ctx;
for (const f of ['taxonomy-map', 'specialties', 'directory', 'enhanced-listing']) vm.runInContext(read(`v2/assets/${f}.js`), ctx);
vm.runInContext(`var registeredNpis = {}, state = {}, leadGroupings = {}, drawn = [];
  var L = { circle: rec('circle'), circleMarker: rec('dot'), marker: rec('pin'), divIcon: function (o) { return o; } };
  function rec(kind) { return function (where, o) { drawn.push([kind, where, o]); return { addTo: function () { return this; }, bindTooltip: function (t, o) { drawn.push([t, o]); }, on: function () {} }; }; }
  var findMap = { map: { fitBounds: function (b) { drawn.push(['fit', b]); } }, layer: { clearLayers: function () {} }, markers: {} };
  ${src.match(/var PIN = .*;/)[0]}
  var registryRows = {};
  ${['fmtPhone', 'buildResults', 'codeInfo', 'isLowCost', 'leadGrouping', 'tierOf', 'addrKey', 'visibleResults', 'kindOf', 'dotStyle', 'pinIcon', 'paintMarkers', 'enhancedOf'].map(lift).join('\n')}`, ctx);
const names = ['PRETEND GROUP', 'SAMPLE PRACTICE', 'SECOND PRACTICE', 'MADE UP CARE', 'SAME DOOR CLINIC', 'NURSE TEST'];
const rows = ['1999999984', A, B, '1999999992', '1888888882', '1888888890'].map((npi, i) => ({ npi, name: names[i], address: i === 4 ? '9 TEST RD STE 2' : ['5 FAKE ST', '100 EXAMPLE PKWY', '9 TEST RD', '77 NOWHERE LN', '', '8 AWAY ST'][i],
  city: 'COLLIERVILLE', state: 'TN', zip: '38017', primary_taxonomy: 'Family Medicine Physician', taxonomy_code: i === 5 ? '363LF0000X' : '207Q00000X', latitude: 35.05 + i * 0.01, longitude: -89.66, phone: null, _src: 'clinic' }));
const runs = body => {
  ctx.registeredNpis = JSON.parse(body).providers; ctx.rows = JSON.stringify(rows);
  return vm.runInContext(`(function () {
    var out = {}, flags = ['none', 'verified', 'accepting', 'insurance', 'telehealth', 'lowcost'];
    ['best', 'nearest', 'verified'].forEach(function (sort) { flags.forEach(function (f) { [{}, { '${B}': true }].forEach(function (sug, k) {
      var s = state.search = { mode: 'care', center: { lat: 35.045, lng: -89.665 }, miles: 25, terms: ['Family Medicine'], label: 'Primary care / family doctor', payer: 'Aetna', sort: sort,
        filters: {}, suggested: sug, expanded: {}, shown: 3, active: null, codeSet: { '207Q00000X': true, '363LF0000X': true } };
      s.filters[f] = true; s.all = buildResults(JSON.parse(rows), s);
      var list = visibleResults(); drawn = []; paintMarkers(list, true);
      out[[sort, f, k].join()] = { order: list.map(function (p) { return p.npi; }), all: list, pins: drawn };
    }); }); });
    return JSON.stringify(out); })()`, ctx);
};
const r0 = runs(await ask('')), r1 = runs(await ask([B, A, ADDED].join(',')));
const sample = JSON.parse(r0)['best,none,0'];
ok(sample.order.length === 5 && sample.pins.filter(x => x[0] === 'pin').length === 3 && sample.pins.filter(x => x[0] === 'dot').length === 3, 'the fixture has folded listings, numbered pins and dots');
ok(JSON.parse(r0)['best,telehealth,0'].order.length === 1 && JSON.parse(r0)['nearest,verified,0'].order.length === 2, 'and its filters bite');
ok(r0 === r1, 'setting on or off: every sort, filter and suggestion gives the same results, order and pins (36 searches)');
ok(!/enhanced/i.test(r1), 'no result carries the setting, so nothing later can sort by it');
ok(vm.runInContext(`!!enhancedOf({ npi: '${A}', registered: true, src: 'clinic' }) && !enhancedOf({ npi: '${A}', registered: true, src: 'secondary' }) && !enhancedOf({ npi: '${A}' }) && !enhancedOf({ npi: '1999999984', registered: true })`, ctx), 'a card asks at draw time; an address borrowed from a parent NPI is never enhanced');
{ const rest = ['enhancedOf', 'resultCard', 'detailSheet', 'enhancedActions', 'bookLink'].reduce((s, f) => s.replace(lift(f), ''), src).replace(/\/\/.*/g, '').replace(/EnhancedListing\.(siteKey|weekLine)\(/g, '(');   // address and hours helpers, not the setting
  ok(!/enhanced|EnhancedListing/i.test(rest), 'in the patient app only the card and the sheet read it'); }

// ---- lead counts on the new buttons ----------------------------------------------
ok(/track\('step', 'directions_open', npi\)/.test(lift('directionsLink')) && /'data-lead-npi': leadNpi\(p\)/.test(lift('callLink')), 'call and directions carry the listing');
ok(/\(bar \? barCallLink : callLink\)\(practicePhone\(p\)/.test(lift('enhancedActions')) && /directionsLink\(p, cls\(\), leadNpi\(p\)\)/.test(lift('enhancedActions')), 'the new buttons use them');
ok(Track.forListing('app', 'step', 'booking_link_open', A) && /track\('step', 'booking_link_open', npi\)/.test(lift('bookLink')) && /bookLink\(r, cls\(\), leadNpi\(p\)\)/.test(lift('enhancedActions')), 'Book online carries the listing too');
ok(/noopener noreferrer/.test(lift('bookLink')) && /EnhancedListing\.httpsUrl/.test(lift('bookLink')), 'the booking link is checked again in the page and sends no referrer');

// ---- one row of buttons on a phone --------------------------------------------------
vm.runInContext(`var h = function (tag, attrs) { return { tag: tag, attrs: attrs || {}, kids: [].slice.call(arguments, 2) }; };
  ${['telHref', 'leadNpi', 'callLink', 'barCallLink', 'chosenPlan', 'badgesFor'].map(lift).join('\n')}
  function trustBadge() { return h('span', {}, 'TRUST'); }`, ctx);
{ const b = vm.runInContext(`barCallLink('(901) 555-0104', 'act', { npi: '${A}', registered: true })`, ctx), css = read('v2/assets/enhanced.css');
  ok(b.attrs['aria-label'] === 'Call (901) 555-0104' && b.attrs['data-lead-npi'] === A && /^tel:/.test(b.attrs.href), 'the bar\'s call button: a screen reader gets the number, and it still counts for the listing');
  ok(b.kids[0].kids[0] === 'Call (901) 555-0104' && b.kids[1].kids[0] === 'Call', 'the number in full on a wide screen, "Call" on a phone');
  ok(I.translate('Call') === 'Llamar' && I.translate('Call (901) 555-0104') === 'Llamar al (901) 555-0104', 'both in Spanish');
  ok(/max-width: 640px[^]*\.sheet \.en-contact \{ flex-wrap: nowrap; \}/.test(css), 'the bar does not wrap on a phone');
  ok(/enhancedActions\(p, rich, true\)/.test(lift('detailSheet')) && /enhancedOf\(p\) \? barCallLink/.test(lift('detailSheet')) && /enhancedActions\(p, rich\)/.test(lift('resultCard')), 'the bar only: the search card keeps the number');
  ok(/'Phone'\), phoneDd/.test(lift('detailSheet')), 'the number is still printed on the page'); }

// ---- insurance label --------------------------------------------------------------------
{ const badges = (p, search, profile) => vm.runInContext(`(function () { state.search = ${JSON.stringify(search || {})}; state.profile = ${JSON.stringify(profile || null)}; var p = ${JSON.stringify(p)};
    return badgesFor(p, !chosenPlan() && p.registered && (p.payers || []).length > 0).map(function (b) { return b.kids[0]; }); })()`, ctx).slice(1).join();
  ok(/badgesFor\(p, !chosenPlan\(\) && p\.registered && \(p\.payers \|\| \[\]\)\.length > 0\)/.test(lift('detailSheet')), 'the standard page passes that rule');
  const has = { registered: true, payers: ['Aetna'] };
  ok(badges(has) === '', 'plans listed, none chosen: no "Insurance not confirmed"');
  ok(badges({ registered: true, payers: [] }) === 'Insurance not confirmed' && badges({}) === 'Insurance not confirmed', 'no plans listed, or not claimed: the label stays');
  ok(badges({ ...has, takes_your_insurance: true }, { payer: 'Aetna' }) === 'Takes your Aetna' && badges({ ...has, takes_your_insurance: false }, { payer: 'Cigna' }) === 'Cigna not listed, call to confirm', 'a plan chosen: as before');
  ok(badges(has, { payer: 'Aetna' }) === 'Insurance not confirmed' && badges(has, {}, { insurance_payer: 'Aetna' }) === 'Insurance not confirmed', 'a plan chosen but not compared: as before'); }

// ---- 12-hour times everywhere ------------------------------------------------------------
{ const wk = (o, c) => ({ open: o, close: c }), H = { mon: wk('08:00', '17:00'), tue: wk('08:00', '17:00'), wed: wk('08:00', '17:00'), thu: wk('08:00', '19:00'), sat: wk('09:30', '12:00') };
  const line = 'Mon–Wed 8:00 AM to 5:00 PM · Thu 8:00 AM to 7:00 PM · Sat 9:30 AM to 12:00 PM';
  ok(E.weekLine(H) === line, 'days with the same hours together, in 12-hour time');
  ok(E.weekLine({ mon: wk('08:00', '17:00'), wed: wk('08:00', '17:00') }) === 'Mon 8:00 AM to 5:00 PM · Wed 8:00 AM to 5:00 PM', 'a closed day breaks a run');
  ok(E.weekLine(null) === 'Not listed' && E.weekLine({}) === 'Not listed' && E.weekLine({ mon: wk('<b>', 'x') }) === 'Not listed', 'nothing readable: not listed, and no raw text gets through');
  ok(I.translate(line) === 'lun–mié 8:00 AM a 5:00 PM · jue 8:00 AM a 7:00 PM · sáb 9:30 AM a 12:00 PM' && I.translate('Hours: ') === 'Horario: ', 'the same line in Spanish');
  const users = ['patient.js', 'portal.js', 'dashboard-map.js'].map(f => read('v2/assets/' + f));
  ok(users.every(t => /EnhancedListing\.weekLine\(p\.office_hours\)/.test(t) && !/summariseHours|\.open \+ '/.test(t)), 'the patient card, the portal preview and the market map all print it');
  const ix = read('v2/index.html'); ok(ix.indexOf('enhanced-listing.js') > 0 && ix.indexOf('enhanced-listing.js') < ix.indexOf('dashboard-map.js'), 'the market map loads the shared file'); }

// ---- how many locations ---------------------------------------------------------------------
{ const k = E.siteKey, one = k('100 EXAMPLE PKWY STE 4', '38017');
  ok(['100 Example Parkway, Suite 210', '100 Example Pkwy #7', '100 Example Pkwy. STE4', '100 example pkwy 2nd Floor', '100 Example Pkwy'].every(a => k(a, '38017-1234') === one), 'suites and spellings of one building are one place');
  ok(k('200 Example Pkwy', '38017') !== one && k('100 Example Pkwy', '38018') !== one && k('100 Space Center Blvd', '77058') !== k('100 Space Park Dr', '77058'), 'another number, ZIP or street is another place');
  ok(k('', '38017') === null && k(null) === null, 'no address: no place');
  const count = (reg, list) => { ctx.registeredNpis = reg; ctx.rows = JSON.stringify(list);
    return JSON.parse(vm.runInContext(`JSON.stringify(buildResults(JSON.parse(rows), { center: { lat: 35.045, lng: -89.665 }, miles: 25, terms: ['Family Medicine'], codeSet: { '207Q00000X': true } }))`, ctx)); };
  const loc = (address_line, latitude) => ({ address_line, city: 'Collierville', state: 'TN', zip: '38017', latitude, longitude: -89.66, verified: true });
  const reg = l => ({ [A]: { npi: A, name: 'Sample Practice', specialty: 'Family Medicine Physician', payers: [], locations: l } });
  const main = { ...rows[1], address: '100 EXAMPLE PKWY STE 4' };
  const two = count(reg([loc('100 Example Parkway, Suite 4', 35.0601), loc('200 Sample Street', 35.09)]), [main]);
  ok(two.length === 1 && two[0].sites === 2, 'the registry row and the same claimed address count once: two offices, "1 more location"');
  ok(count(reg([loc('100 Example Pkwy Ste 9', 35.06)]), [main])[0].sites === 1, 'two suites in one building: one location');
  ok(count({}, [main, { ...main, address: '7 OTHER RD', latitude: 35.1 }, { ...main, address: '8 OTHER RD', latitude: 35.11 }])[0].sites === 3, 'three addresses: three');
  ok(count({}, [{ ...main, address: null }])[0].sites === 1, 'no address: still one');
  const near = count(reg([loc('100 Example Parkway, Suite 4', 35.0601), loc('200 Sample Street', 35.046)]), [main])[0];
  ok(near.address === '200 Sample Street' && near.miles < 0.5, 'the nearest site is still the one shown'); }

// ---- the standard card in Spanish, and its buttons -----------------------------------------------
{ vm.runInContext(`${['resultCard', 'addrLine'].map(lift).join('\n')}
  function plainType() { return 'Family Medicine'; } function canAsk() { return false; } function practicePhone(p) { return p.phone; } function fmtMiles(m) { return m + ' mi'; } function driveFor() { return null; }`, ctx);
  const draw = (o) => { ctx.registeredNpis = {}; vm.runInContext(`state.search = { suggested: {}, expanded: {}, active: null, zip: '38017' };`, ctx);
    return vm.runInContext(`resultCard(${JSON.stringify({ npi: A, name: 'Sample', address: '100 Example Pkwy', city: 'Collierville', miles: 1, phone: '(901) 555-0104', registered: true, src: 'clinic', ...o })}, 1)`, ctx); };
  const walk = (n, out = []) => { if (Array.isArray(n)) n.forEach(x => walk(x, out)); else if (n && n.tag) { out.push(n); walk(n.kids, out); } else if (typeof n === 'string') out.push(n); return out; };
  const es = o => walk(draw(o)).filter(x => typeof x === 'string').map(I.translate);
  ok(es({ sites: 2 }).includes('1 ubicación más') && es({ sites: 3 }).includes('2 ubicaciones más'), 'a standard card says "1 ubicación más" and "2 ubicaciones más"');
  ok(!es({ sites: 3 }).some(x => /more location/.test(x)) && !es({ sites: 1 }).some(x => /ubicaci/.test(x)), 'no English left, and nothing for one location');
  ok(walk(draw({ sites: 2 })).filter(x => typeof x === 'string').join('').includes('Collierville · 1 more location · (901)'), 'the English line reads as before');
  const acts = o => walk(draw(o)).find(x => x.tag && /^actions/.test(x.attrs.class)).attrs.class;
  ok(acts({}) === 'actions under' && acts({ registered: false }) === 'actions' && /\.res \.actions\.under \{ grid-column: 1 \/ -1; grid-row: auto;/.test(read('v2/assets/find.css')), 'a claimed card\'s buttons take their own row; an unclaimed card keeps its layout'); }

// ---- Spanish, the portal and the wording -------------------------------------------
const mod = read('v2/assets/enhanced-listing.js');
for (const s of ['Enhanced listing', 'Hours today', 'Closed all day', 'Insurance taken', 'Book online', 'Office hours', 'Today', 'Location', 'Locations', 'Address added by the practice', 'The practice gave us this list. Call to confirm your plan.', 'Monday', 'Sunday', 'Not taking new patients'])
  ok(I.ES[s], 'Spanish for: ' + s);
ok(I.translate('8:00 AM to 5:00 PM') === '8:00 AM a 5:00 PM' && I.translate('and 2 more') === 'y 2 más' && I.translate('1 more location') === '1 ubicación más', 'Spanish with numbers');
const portal = read('v2/assets/portal.js'), pv = portal.slice(portal.indexOf('LISTING PREVIEW'), portal.indexOf('MY NPIS (2026'));
ok(/'Standard'/.test(pv) && /'Enhanced'/.test(pv) && /This is a preview/.test(pv) && /Still missing/.test(pv) && /demoLocations/.test(pv), 'the portal shows both, the gaps, and says when it is a preview');
ok(!/\$\d|price|per month|upgrade|review(s|ed) by|rating|stars|best doctor/i.test(pv + mod), 'no price, rating or claim');
ok(!/—/.test(mod + pv + read('v2/assets/enhanced.css')), 'no em dash');
ok(/enhanced\.css/.test(read('v2/app.html')) && /enhanced\.css/.test(read('v2/portal.html')) && ['app.html', 'portal.html'].every(f => { const t = read('v2/' + f); return t.indexOf('enhanced-listing.js') > 0 && t.indexOf('enhanced-listing.js') < t.indexOf(f === 'app.html' ? 'assets/patient.js' : 'assets/portal.js'); }), 'both pages load the shared file first');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
