// Tests for callback-request (UX plan 0.1): a guest's name, phone and time of
// day go to the owner of a cleared claimed listing and nothing else is stored;
// the owner is resolved from the NPI, never taken from the request; bots and
// repeats are dropped; only the owning provider account reads or updates;
// failures are never "ok"; and with CALLBACK_REQUESTS_ENABLED off nothing is read or
// stored while practices keep what they have. No network. Run: node scripts/test-callback-request.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };

process.env.SUPABASE_URL = 'https://db.example';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
process.env.SUPABASE_ANON_KEY = 'anon';
process.env.CALLBACK_REQUESTS_ENABLED = 'true';   // the off case is at the end
const fn = require('../v2/netlify/functions/callback-request.js');

const OWNER = '11111111-1111-4111-8111-111111111111';
const ADDED_OWNER = '22222222-2222-4222-8222-222222222222';
const REQ = '33333333-3333-4333-8333-333333333333';
let sent, users, db;
const reset = () => {
  sent = [];
  users = { tokP: { id: OWNER }, tokPat: { id: 'patient-1' } };
  db = { profiles: { '1111111111': OWNER }, added: { '2222222222': ADDED_OWNER }, insertOk: true, providers: new Set([OWNER]), patients: new Set(['patient-1']), patchRows: 1 };
};
const res = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
globalThis.fetch = async (url, opts = {}) => {
  url = String(url); const m = opts.method || 'GET';
  sent.push({ url, method: m, body: opts.body });
  if (url.endsWith('/auth/v1/user')) { const t = String(opts.headers.Authorization).replace('Bearer ', ''); return users[t] ? res(200, users[t]) : res(401, {}); }
  const npi = (url.match(/npi=eq\.(\d{10})/) || [])[1];
  if (url.includes('/provider_profiles?npi=')) return res(200, db.profiles[npi] ? [{ id: db.profiles[npi] }] : []);
  if (url.includes('/provider_npis?npi=')) return res(200, db.added[npi] ? [{ account_id: db.added[npi] }] : []);
  if (url.includes('/provider_profiles?id=') || url.includes('provider_profiles?select=id&id=')) { const id = (url.match(/id=eq\.([^&]+)/) || [])[1]; return res(200, db.providers.has(id) ? [{ id }] : []); }
  if (url.includes('/patient_profiles')) { const id = (url.match(/id=eq\.([^&]+)/) || [])[1]; return res(200, db.patients.has(id) ? [{ id }] : []); }
  if (url.includes('/callback_requests')) {
    if (m === 'POST') return db.insertOk ? res(201, {}) : res(500, {});
    if (m === 'DELETE') return res(204, {});
    if (m === 'PATCH') return res(200, Array(db.patchRows).fill({ id: REQ }));
    return res(200, [{ id: REQ, npi: '1111111111', name: 'Ann Lee', phone: '9015550100', best_time: 'morning', status: 'new', created_at: '2026-12-14T10:00:00Z' }]);
  }
  return res(404, {});
};
const call = (method, body, { ip = '203.0.113.7', token } = {}) => fn.handler({ httpMethod: method, body: body ? JSON.stringify(body) : undefined,
  headers: { 'x-nf-client-connection-ip': ip, ...(token ? { authorization: 'Bearer ' + token } : {}) } })
  .then(r => ({ status: r.statusCode, body: JSON.parse(r.body || '{}') }));
const inserts = () => sent.filter(s => s.method === 'POST' && s.url.includes('/callback_requests'));

// Phone and name rules
ok(fn.cleanPhone('(901) 555-0100') === '9015550100' && fn.cleanPhone('+1 901.555.0100') === '9015550100', 'common phone formats become 10 digits');
ok(fn.cleanPhone('555-0100') === null && fn.cleanPhone('1015550100') === null && fn.cleanPhone('9010550100') === null, 'short numbers and impossible area codes or exchanges are refused');
ok(fn.cleanName('  Ann   <b>Lee</b> ') === 'Ann bLee/b', 'angle brackets and extra spaces are stripped');
ok(fn.cleanName('') === null && fn.cleanName('x'.repeat(81)) === null, 'empty and over-long names are refused');

// A valid request
reset();
{
  const r = await call('POST', { npi: '1111111111', name: 'Ann Lee', phone: '(901) 555-0100', best_time: 'morning', reason: 'chest pain', account_id: 'attacker', status: 'called', dob: '1950-01-01' });
  ok(r.status === 200 && r.body.ok, 'a request to a cleared claimed listing is accepted');
  const ins = inserts();
  ok(ins.length === 1, 'one row inserted');
  const row = JSON.parse(ins[0].body);
  ok(JSON.stringify(Object.keys(row).sort()) === JSON.stringify(['account_id', 'best_time', 'name', 'npi', 'phone']), 'only account, npi, name, phone and time are written');
  ok(row.account_id === OWNER, 'the owner comes from the cleared listing, not the request');
  ok(!ins[0].body.includes('chest pain') && !ins[0].body.includes('1950') && !ins[0].body.includes('203.0.113.7'), 'no health detail, birth date or caller address is stored');
  ok(sent.some(s => s.url.includes('review_status=eq.clear')), 'only cleared listings are looked up');
}
reset();
ok((await call('POST', { npi: '2222222222', name: 'Bo', phone: '9015550101' }, { ip: '198.51.100.5' })).status === 200 && JSON.parse(inserts()[0].body).account_id === ADDED_OWNER, 'an added NPI routes to its account');
reset();
ok((await call('POST', { npi: '3333333333', name: 'Cy', phone: '9015550102' }, { ip: '198.51.100.6' })).status === 404 && !inserts().length, 'an unclaimed or uncleared listing is refused and nothing stored');

// Bad input and bots
reset();
ok((await call('POST', { npi: '1111111111', name: 'Ann', phone: '555' }, { ip: '198.51.100.7' })).status === 400, 'a bad phone is refused');
ok((await call('POST', { npi: '1111111111', name: '', phone: '9015550100' }, { ip: '198.51.100.7' })).status === 400, 'a missing name is refused');
ok((await call('POST', { npi: '1111111111', name: 'Ann', phone: '9015550100', best_time: 'midnight' }, { ip: '198.51.100.7' })).status === 400, 'an unknown time is refused');
ok((await call('POST', { npi: '12345', name: 'Ann', phone: '9015550100' }, { ip: '198.51.100.7' })).status === 400, 'NPI must be 10 digits');
{
  const r = await call('POST', { npi: '1111111111', name: 'Bot', phone: '9015550100', website: 'http://spam' }, { ip: '198.51.100.8' });
  ok(r.status === 200 && !inserts().length, 'a filled honeypot looks accepted but stores nothing');
}

// Throttling
reset();
await call('POST', { npi: '1111111111', name: 'Ann', phone: '9015550100' }, { ip: '192.0.2.1' });
ok((await call('POST', { npi: '1111111111', name: 'Ann', phone: '9015550100' }, { ip: '192.0.2.1' })).status === 429, 'the same caller and listing again is throttled');
{
  reset(); let n = 0;
  for (let i = 0; i < 8; i++) { db.profiles[String(1400000000 + i)] = OWNER; if ((await call('POST', { npi: String(1400000000 + i), name: 'Ann', phone: '9015550100' }, { ip: '192.0.2.2' })).status === 200) n++; }
  ok(n === 5, `one caller sends at most 5 an hour (got ${n})`);
}

// Failures are never ok
reset(); db.insertOk = false;
ok((await call('POST', { npi: '1111111111', name: 'Ann', phone: '9015550100' }, { ip: '192.0.2.3' })).status === 503, 'a failed insert is 503, not ok');

// Reading and updating: the owning provider only
reset();
ok((await call('GET')).status === 401, 'reading needs a session');
ok((await call('GET', null, { token: 'tokPat' })).status === 403, 'a patient account cannot read callback requests');
{
  const r = await call('GET', null, { token: 'tokP' });
  ok(r.status === 200 && r.body.requests.length === 1 && r.body.retain_days === 90, 'the provider reads their requests');
  const get = sent.find(s => s.method === 'GET' && s.url.includes('/callback_requests'));
  ok(get && get.url.includes('account_id=eq.' + OWNER), 'the read is limited to the caller\'s own account');
  ok(sent.some(s => s.method === 'DELETE' && s.url.includes('account_id=eq.' + OWNER) && s.url.includes('created_at=lt.')), 'requests past 90 days are deleted for that account only');
}
reset();
ok((await call('PATCH', { id: REQ, status: 'called' }, { token: 'tokP' })).status === 200, 'the owner marks a request called');
ok(sent.some(s => s.method === 'PATCH' && s.url.includes('account_id=eq.' + OWNER)), 'an update is limited to the caller\'s own rows');
reset(); db.patchRows = 0;
ok((await call('PATCH', { id: REQ, status: 'closed' }, { token: 'tokP' })).status === 404, 'another account\'s request is not found');
reset();
ok((await call('PATCH', { id: REQ, status: 'new' }, { token: 'tokP' })).status === 400, 'only called or closed may be set');
ok((await call('PATCH', { id: 'x', status: 'closed' }, { token: 'tokP' })).status === 400, 'the id must be a UUID');
ok((await call('DELETE', null, { token: 'tokP' })).status === 405, 'no other methods');

// The switch: off unless exactly 'true'
const direct = event => fn.handler({ headers: {}, ...event }).then(r => ({ status: r.statusCode, body: JSON.parse(r.body || '{}') }));
const isOpen = () => direct({ httpMethod: 'GET', queryStringParameters: { open: '1' } });
reset();
{ const r = await isOpen(); ok(r.status === 200 && r.body.open === true && Object.keys(r.body).length === 1 && !sent.length, 'on: the page is told so, with nothing read'); }
ok((await call('GET', null, { token: 'tokP' })).body.open === true, 'on: the portal is told so');
for (const v of [undefined, '', 'false', 'TRUE', 'True', ' true', 'true ', '1', 'yes']) {
  if (v === undefined) delete process.env.CALLBACK_REQUESTS_ENABLED; else process.env.CALLBACK_REQUESTS_ENABLED = v;
  reset();
  const r = await call('POST', { npi: '1111111111', name: 'Ann Lee', phone: '9015550100', best_time: 'any' }, { ip: '192.0.2.50' });
  ok(r.status === 503 && r.body.closed === true && !r.body.ok && !sent.length, `off (${JSON.stringify(v)}): a direct request is refused with no database call`);
  ok((await isOpen()).body.open === false, `off (${JSON.stringify(v)}): the page is told so`);
}
delete process.env.CALLBACK_REQUESTS_ENABLED;
reset();
{
  let read = 0;
  const ev = { httpMethod: 'POST', get headers() { read++; return {}; }, get body() { read++; return '{"name":"Ann Lee","phone":"9015550100"}'; } };
  const r = await fn.handler(ev);
  ok(r.statusCode === 503 && read === 0, 'off: the request body and headers are never read');
  ok(!r.body.includes('Ann') && !r.body.includes('9015550100'), 'off: nothing sent is echoed back');
  ok((await direct({ httpMethod: 'POST', body: '{bad json' })).status === 503, 'off: a malformed body gets the same refusal');
}
reset();
{
  const r = await call('GET', null, { token: 'tokP' });
  ok(r.status === 200 && r.body.requests.length === 1 && r.body.requests[0].phone === '9015550100' && r.body.open === false, 'off: the practice still reads its requests');
  ok((await call('PATCH', { id: REQ, status: 'called' }, { token: 'tokP' })).status === 200, 'off: the practice still marks one called');
  ok((await call('PATCH', { id: REQ, status: 'closed' }, { token: 'tokP' })).status === 200, 'off: the practice still closes one');
  ok(sent.filter(s => s.method === 'DELETE').every(s => s.url.includes('created_at=lt.')), 'off: only the 90-day rule deletes, nothing newer');
  ok((await call('GET')).status === 401 && (await call('GET', null, { token: 'tokPat' })).status === 403, 'off: nobody else can read them');
}
// The patient app: the phone number in place of the form, in both languages
{
  const app = readFileSync('v2/assets/patient.js', 'utf8'), I = require('../v2/assets/i18n.js');
  ok(/callbacksOpen: false/.test(app) && /if \(d\.open !== true\) return;/.test(app), 'the page hides the form until the server says it is on');
  ok(I.translate('Call (901) 555-0100') === 'Llamar al (901) 555-0100', 'the number button has Spanish');
  ok(I.translate('Call to confirm') === 'Call to confirm' && I.translate('Call') === 'Llamar', 'only a number matches the number pattern');
  const refusal = (await direct({ httpMethod: 'POST', body: '{}' })).body.error;
  for (const s of ['Call the practice', refusal, 'Pick a kind of care, or describe what you need in your own words. We show every match within your distance.'])
    ok(app.includes(s) && I.ES[s], 'shown by the page and in Spanish: ' + s.slice(0, 40));
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
