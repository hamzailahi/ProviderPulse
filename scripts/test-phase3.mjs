// UX plan Phase 3 (2026-12-15): demo profiles (3.4), the review queue's shared
// reason codes, oldest-first order and bulk approval (3.2), anonymous product
// counters (3.1) and the staff status page (3.3). Fake network throughout.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
// The dashboard's own script, split out of index.html on 2026-12-15 (UX plan 3.5).
const DASH_PARTS = ['core', 'map', 'zips', 'bigarea', 'health', 'acs', 'ui', 'procedures', 'ai'];
const DASH = DASH_PARTS.map(n => read('v2/assets/dashboard-' + n + '.js')).join('\n');

Object.assign(process.env, { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'svc',
  ADMIN_EMAILS: 'owner@example.org', STAFF_EMAILS: 'staff@example.org', ADMIN_PASSWORD: 'shared-pw', VIEWER_EMAILS: 'mkt@partner.example' });
const users = { tokAdmin: { id: 'a1', email: 'owner@example.org' }, tokStaff: { id: 's1', email: 'staff@example.org' },
  tokView: { id: 'v1', email: 'mkt@partner.example' }, tokPat: { id: 'p1', email: 'p@example.org' } };

// ---- fake database ---------------------------------------------------------
let DB, calls;
function reset() {
  calls = [];
  DB = {
    profiles: [
      { npi: '1000000001', first_name: 'A', last_name: 'B', entity_type: 1, state: 'TN', review_reason: 'OIG name match: 1 exclusion record(s) share this name and state', review_status: 'pending', created_at: '2026-12-10T00:00:00Z' },
      { npi: '1000000002', first_name: 'C', last_name: 'D', entity_type: 1, state: 'TN', review_reason: null, review_status: 'pending', created_at: '2026-12-01T00:00:00Z' }
    ],
    npis: [
      { npi: '1000000003', org_name: 'E Clinic', entity_type: 2, state: 'TN', account_id: 'acc1', review_status: 'pending',
        review_reason: 'The registry lists Jo Smith as its authorized official; this account is in the name of Al Jones', created_at: '2026-11-20T00:00:00Z' }
    ],
    failReread: false, failRpc: false, failEvents: false, failScores: false,
    events: [
      { day: '2026-12-14', page: 'app', kind: 'view', name: 'page', n: 40 },
      { day: '2026-12-15', page: 'app', kind: 'view', name: 'page', n: 60 },
      { day: '2026-12-15', page: 'app', kind: 'step', name: 'search_run', n: 50 },
      { day: '2026-12-15', page: 'app', kind: 'step', name: 'sheet_open', n: 20 },
      { day: '2026-12-15', page: 'app', kind: 'error', name: 'search_failed', n: 2 }
    ]
  };
}
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(String(url));
  const method = opts.method || 'GET';
  calls.push({ path: u.pathname, search: u.search, method, body: opts.body });
  const J = (b, status = 200) => ({ ok: status < 300, status, json: async () => b, text: async () => JSON.stringify(b) });
  if (u.pathname === '/auth/v1/user') { const t = String((opts.headers || {}).Authorization || '').replace('Bearer ', ''); return users[t] ? J(users[t]) : J({}, 401); }
  const table = u.pathname.replace('/rest/v1/', '');
  const q = u.searchParams;
  if (table === 'rpc/product_events_add') return DB.failRpc ? J({ message: 'down' }, 500) : J(null, 204);
  if (table === 'product_events') return DB.failEvents ? J({}, 500) : J(DB.events);
  if (table === 'zip_market_scores') return DB.failScores ? J({}, 500) : J([{ run_date: new Date().toISOString().slice(0, 10) }]);
  if (table === 'leie_exclusions' || table === 'audit_log') return J([]);
  const rows = table === 'provider_profiles' ? DB.profiles : table === 'provider_npis' ? DB.npis : null;
  if (!rows) return J([]);
  const npiEq = (q.get('npi') || '').replace('eq.', '');
  const npiIn = (q.get('npi') || '').startsWith('in.(') ? q.get('npi').slice(4, -1).split(',') : null;
  if (method === 'GET') {
    if (q.get('id')) return J([{ id: 'acc1', npi: '1999999999', org_name: 'Acct Practice' }]);
    if (npiIn && DB.failReread) return J({}, 500);
    let out = rows.filter(r => r.review_status === 'pending');
    if (npiIn) out = out.filter(r => npiIn.includes(r.npi));
    return J(out.map(r => ({ ...r })));
  }
  if (method === 'PATCH' || method === 'DELETE') {
    const hit = rows.filter(r => r.npi === npiEq);
    if (method === 'PATCH') hit.forEach(r => Object.assign(r, JSON.parse(opts.body)));
    return J(hit.map(r => ({ ...r })));
  }
  return J([]);
};

// ---- 3.2 reason codes ------------------------------------------------------
const RC = require('../v2/assets/review-codes.js');
ok(RC.codes('OIG name match: 2 exclusion record(s) share this name and state').join() === 'oig_name', 'an OIG name match reads as oig_name');
ok(RC.codes('The registry lists X as the clinician; this account is in the name of Y').join() === 'name_mismatch', 'a registry name mismatch reads as name_mismatch');
ok(RC.codes('The registry lists X; ...; OIG name match: 1').join() === 'oig_name,name_mismatch', 'both reasons together give both codes');
ok(RC.codes(null).join() === 'unspecified' && RC.codes('Confirmed by phone').join() === 'other', 'empty is unspecified, anything else other');
ok(!RC.bulkOk('OIG name match: 1') && RC.bulkOk('The registry lists X') && RC.bulkOk(null), 'only rows without an OIG match may be approved in bulk');
ok(Object.keys(RC.LABELS).every(k => RC.PROVIDER_TEXT[k]), 'every code has the provider-facing wording too');
ok(/window\.ReviewCodes|ReviewCodes\.codes/.test(read('v2/assets/portal.js')) && /review-codes\.js/.test(read('v2/portal.html')), 'the portal banner reads the same codes');

const review = require('../v2/netlify/functions/admin-review.js');
const call = (m, body, qs) => review.handler({ httpMethod: m, headers: { authorization: 'Bearer tokAdmin' }, queryStringParameters: qs || {}, body: body ? JSON.stringify(body) : undefined })
  .then(r => ({ status: r.statusCode, body: JSON.parse(r.body) }));
reset();
{ const r = await call('GET');
  ok(r.status === 200 && r.body.pending.map(p => p.npi).join() === '1000000003,1000000002,1000000001', 'the queue comes oldest first');
  ok(r.body.pending.every(p => Array.isArray(p.reason_codes) && 'waiting_since' in p && !('created_at' in p)), 'each row has reason codes and its waiting date');
  ok(!r.body.pending.some(p => 'account_id' in p), 'an added NPI still does not expose the account id');
  ok(r.body.reason_labels && r.body.reason_labels.oig_name, 'the labels come with the queue'); }
reset();
{ const r = await call('POST', { action: 'clear', npis: ['1000000001', '1000000002', '1000000003'] });
  const by = Object.fromEntries(r.body.results.map(x => [x.npi, x]));
  ok(r.status === 200 && by['1000000002'].ok && by['1000000003'].ok, 'bulk approval clears the rows without an OIG match');
  ok(!by['1000000001'].ok && /OIG/.test(by['1000000001'].error) && DB.profiles[0].review_status === 'pending', 'and refuses an OIG match, which stays pending');
  ok(DB.profiles[1].review_status === 'clear' && DB.npis[0].review_status === 'clear', 'both an own NPI and an added NPI are published'); }
reset();
ok((await call('POST', { action: 'block', npis: ['1000000002'] })).status === 400, 'bulk is approval only, never block');
ok((await call('POST', { action: 'clear', npis: Array.from({ length: 51 }, (_, i) => String(1000000100 + i)) })).status === 400, 'at most 50 at once');
ok((await call('POST', { action: 'clear', npis: ['12'] })).status === 400, 'every NPI must be 10 digits');
reset(); DB.failReread = true;
{ const r = await call('POST', { action: 'clear', npis: ['1000000002'] });
  ok(r.status === 503 && DB.profiles[1].review_status === 'pending', 'a failed re-read changes nothing'); }
reset();
{ const r = await call('POST', { action: 'clear', npis: ['1000000009'] });
  ok(r.status === 200 && r.body.results[0].ok === false && r.body.results[0].error === 'Not pending', 'an NPI not in the queue is reported, not approved'); }
reset();
{ const r = await call('POST', { action: 'clear', npi: '1000000002' });
  ok(r.status === 200 && r.body.ok && DB.profiles[1].review_status === 'clear', 'single decisions still work'); }
{ const viewer = await review.handler({ httpMethod: 'POST', headers: { authorization: 'Bearer tokView' }, body: JSON.stringify({ action: 'clear', npis: ['1000000002'] }) });
  ok(viewer.statusCode === 401, 'a viewer cannot bulk approve'); }
{ const page = read('v2/admin-review.html');
  ok(/Select all approvable shown/.test(page) && /approvable\(p\)/.test(page) && /\.slice\(0, 50\)/.test(page), 'the page only offers approvable rows for bulk, 50 at most');
  ok(!/\.innerHTML\s*=/.test(page), 'the queue page builds no HTML from strings'); }

// ---- 3.1 product counters --------------------------------------------------
const Track = require('../v2/assets/track.js');
ok(Track.allowed('app', 'view', 'page') && !Track.allowed('app', 'view', 'home'), 'a view is always named page');
ok(Track.allowed('app', 'step', 'search_run') && !Track.allowed('app', 'step', 'diabetes near 38017'), 'only listed names count');
ok(!Track.allowed('nope', 'step', 'search_run') && !Track.allowed('app', 'click', 'search_run') && !Track.allowed('constructor', 'view', 'page'), 'unknown pages and kinds are refused');
const names = [];
for (const [page, kinds] of Object.entries(Track.EVENTS)) for (const k of ['step', 'error']) for (const n of kinds[k]) names.push(n);
ok(names.every(n => /^[a-z0-9_]{1,40}$/.test(n)) && Object.keys(Track.EVENTS).every(p => /^[a-z]{2,20}$/.test(p)), 'every name fits the table checks');
// Every counter a page sends is on the list.
const uses = [
  ['app', 'v2/assets/patient.js', /track\('(step|error)', '([a-z_]+)'[,)]/g],
  ['portal', 'v2/assets/portal.js', /track\('(step|error)', '([a-z_]+)'\)/g],
  ['dashboard', 'v2/assets/dashboard-v3.js', /track\('(step|error)', '([a-z_]+)'\)/g],
  ['auth', 'v2/auth.html', /track\('(step|error)', '([a-z_]+)'\)/g]
];
for (const [page, file, re] of uses) {
  const found = [...read(file).matchAll(re)];
  ok(found.length > 0 && found.every(m => Track.allowed(page, m[1], m[2])), file + ' sends only listed counters');
}
{ const steps = Object.values(read('v2/assets/portal.js').match(/ROUTE_STEP = \{([^}]*)\}/)[1].match(/'([a-z_]+)'/g)).map(s => s.slice(1, -1));
  ok(steps.every(n => Track.allowed('portal', 'step', n)), 'the portal route counters are listed'); }
ok(/Track\.step\('app', 'lang_spanish'\)/.test(read('v2/assets/i18n.js')) && /Track\.error\('dashboard', 'load_partial'\)/.test(DASH), 'the Spanish switch and dashboard warning counters are listed names');
for (const [page, file] of [['app', 'v2/app.html'], ['home', 'v2/home.html'], ['portal', 'v2/portal.html'], ['dashboard', 'v2/index.html'], ['auth', 'v2/auth.html'], ['register', 'v2/register-provider.html'], ['admin', 'v2/admin-review.html'], ['notfound', 'v2/404.html'], ['status', 'v2/status.html']])
  ok(/assets\/track\.js/.test(read(file)), file + ' loads the counters');
{ const src = read('v2/assets/track.js');
  ok(/doNotTrack/.test(src) && /globalPrivacyControl/.test(src), 'Do Not Track and Global Privacy Control turn counting off');
  ok(!/location\.|document\.referrer|userAgent|localStorage|cookie/.test(src), 'the browser side reads no URL, referrer, user agent or stored id'); }

const fn = require('../v2/netlify/functions/track.js');
const post = (body, ip = '203.0.113.9', raw) => fn.handler({ httpMethod: 'POST', headers: { 'x-nf-client-connection-ip': ip }, body: raw !== undefined ? raw : JSON.stringify(body) });
reset();
{ const r = await post({ events: [{ page: 'app', kind: 'step', name: 'search_run', n: 3 }, { page: 'app', kind: 'step', name: 'search_run', n: 2 }, { page: 'app', kind: 'view', name: 'page', n: 1 }] });
  const rpc = calls.find(c => c.path === '/rest/v1/rpc/product_events_add');
  const sent = rpc && JSON.parse(rpc.body);
  ok(r.statusCode === 204 && sent && /^\d{4}-\d{2}-\d{2}$/.test(sent.p_day), 'a valid send is added under today\'s date');
  ok(sent.p_rows.length === 2 && sent.p_rows.find(x => x.name === 'search_run').n === 5, 'repeats are merged');
  ok(sent.p_rows.every(x => Object.keys(x).sort().join() === 'kind,n,name,page'), 'only page, kind, name and count are written');
  ok(!JSON.stringify(sent).includes('203.0.113.9'), 'the caller\'s address is never written'); }
reset();
ok((await post({ events: [{ page: 'app', kind: 'step', name: 'my search for diabetes', n: 1 }] })).statusCode === 400, 'free text is refused');
ok((await post({ events: [{ page: 'app', kind: 'step', name: 'search_run', n: 1 }, { page: 'app', kind: 'step', name: 'nope', n: 1 }] })).statusCode === 400 && !calls.some(c => c.path.includes('rpc')), 'one bad name refuses the whole send');
ok((await post({ events: [] })).statusCode === 400 && (await post(null, undefined, 'not json')).statusCode === 400, 'empty or broken sends are refused');
ok((await post({ events: Array.from({ length: 31 }, () => ({ page: 'app', kind: 'view', name: 'page', n: 1 })) })).statusCode === 400, 'at most 30 names per send');
{ reset(); await post({ events: [{ page: 'app', kind: 'view', name: 'page', n: 9999 }] });
  ok(JSON.parse(calls.find(c => c.path.includes('rpc')).body).p_rows[0].n === 50, 'one count is capped at 50'); }
{ reset(); const b64 = Buffer.from(JSON.stringify({ events: [{ page: 'portal', kind: 'step', name: 'market_open', n: 1 }] })).toString('base64');
  const r = await fn.handler({ httpMethod: 'POST', headers: {}, isBase64Encoded: true, body: b64 });
  ok(r.statusCode === 204, 'a base64 body (sendBeacon through Netlify) is read'); }
reset(); DB.failRpc = true;
ok((await post({ events: [{ page: 'app', kind: 'view', name: 'page', n: 1 }] }, '198.51.100.1')).statusCode === 503, 'a failed write is 503, never ok');
reset();
{ let last; for (let i = 0; i < 13; i++) last = await post({ events: [{ page: 'app', kind: 'view', name: 'page', n: 50 }] }, '198.51.100.77');
  ok(last.statusCode === 429, 'one caller is capped per hour'); }
{ const mig = read('supabase/migrations/063_product_events.sql');
  ok(/enable row level security/.test(mig) && /revoke all on public\.product_events from anon, authenticated/.test(mig) && !/create policy/i.test(mig), '063: RLS on, no policies, no public grants');
  ok(/revoke all on function public\.product_events_add\(date, jsonb\) from public, anon, authenticated/.test(mig) && /to service_role/.test(mig), '063: only the service role may add counts');
  ok(!/\b(user_id|ip|session|zip|query|text_value)\b/i.test(mig.replace(/^--.*$/gm, '')), '063: no column for a user, address, session, ZIP or text');
  ok(/063_product_events\.sql/.test(read('.github/workflows/apply-migration.yml')), '063 can be applied by the apply-migration job'); }

// ---- 3.3 status page -------------------------------------------------------
const status = require('../v2/netlify/functions/job-status.js');
const getStatus = tok => status.handler({ httpMethod: 'GET', headers: tok ? { authorization: 'Bearer ' + tok } : {} }).then(r => ({ status: r.statusCode, body: JSON.parse(r.body) }));
reset();
ok((await getStatus()).status === 401, 'no session, no status');
ok((await getStatus('tokView')).status === 403 && (await getStatus('tokPat')).status === 403, 'viewers and patients are refused');
{ const s = await getStatus('tokStaff'), a = await getStatus('tokAdmin');
  ok(s.status === 200 && a.status === 200, 'staff and the admin get the status');
  ok(s.body.jobs.length === status.JOBS.length + 1 && s.body.jobs.every(j => ['ok', 'late', 'unknown', 'failed'].includes(j.state)), 'every source has a state');
  ok(s.body.jobs.find(j => j.key === 'zip_scores').state === 'ok', 'ZIP scores read from the database');
  const m = Object.fromEntries(s.body.events.measures.map(x => [x.label, x.value]));
  ok(m['Patient searches that open a detail sheet, per 100 searches'] === 40 && m['"Could not load" patient searches, per 100 searches'] === 4, 'measures are worked out from the counts');
  ok(s.body.events.views_by_day.map(v => v.n).join() === '40,60', 'page views per day'); }
reset(); DB.failEvents = true; DB.failScores = true;
{ const s = await getStatus('tokStaff');
  ok(s.body.events.failed === true && !('totals' in s.body.events), 'failed counters read as failed, never zero');
  ok(s.body.jobs.find(j => j.key === 'zip_scores').state === 'failed', 'a failed scores read is failed, never ok'); }
ok(status._stateFor('2026-01-01', 40, '2026-12-15') === 'late' && status._stateFor('2026-12-10', 10, '2026-12-15') === 'ok' &&
  status._stateFor(null, 10, '2026-12-15') === 'unknown' && status._stateFor('2020-01-01', null, '2026-12-15') === 'ok', 'late after the allowed days; no date is unknown; by-hand sources are never late');
ok(Object.keys(JSON.parse(read('v2/data-dates.json')).sources).every(k => status.JOBS.some(j => j[0] === k)), 'every dated source has a row on the status page');
{ const m = read('v2/assets/data-dates.js').match(/var SOURCES = \[([\s\S]*?)\];/);
  const keys = [...m[1].matchAll(/\['([a-z_]+)'/g)].map(x => x[1]);
  ok(keys.length === 12 && keys.every(k => status.JOBS.some(j => j[0] === k)), 'and every source the Data dates panel names'); }
{ const page = read('v2/status.html');
  ok(!/innerHTML/.test(page) && /job-status/.test(page), 'the status page builds no HTML from strings');
  const sw = read('v2/assets/admin-switch.js');
  ok(/\['\/status', 'Status'\]/.test(sw) && /if \(!s\.admin\) VIEWS = VIEWS\.filter\(function \(v\) \{ return v\[0\] !== '\/status'; \}\);/.test(sw), 'the switch offers Status to the admin, never a viewer');
  const toml = read('v2/netlify.toml');
  ok(toml.indexOf('from = "/status"') > 0 && toml.indexOf('from = "/status"') < toml.indexOf('from = "/*"'), '/status is routed before the catch-all'); }

// ---- 3.4 demo profiles -----------------------------------------------------
{ const portal = read('v2/assets/portal.js');
  const fnText = portal.slice(portal.indexOf('function demoProfile()'), portal.indexOf('function demoSpecialty()'));
  ok(fnText && !/\.npi\s*=/.test(fnText) && /DEMO_PROFILE\[k\]/.test(fnText), 'a picked demo copies the fictional practice and never gives it an NPI');
  ok(/SPECIALTIES\.some\(function \(s\) \{ return s\[0\] === d\.spec; \}\)/.test(portal) && /\^\\d\{5\}\$/.test(portal), 'a stored pick must be a real specialty and a 5-digit ZIP');
  ok(/if \(S\.demo\) \{ var ds = demoSpecialty\(\); if \(ds\) return ds; \}/.test(portal), 'the demo\'s specialty drives every view');
  ok(/No listings in ' \+ zip/.test(portal) && /Could not look up that ZIP right now/.test(portal), 'an unknown ZIP or a failed lookup is said, never guessed');
  const picker = portal.slice(portal.indexOf('function demoPicker()'), portal.indexOf('\nfunction api('));
  ok(!/api\(/.test(picker), 'the picker never calls a function: the choice stays in this browser'); }

// ---- 3.5 the dashboard split ------------------------------------------------
{ const html = read('v2/index.html');
  const srcs = [...html.matchAll(/<script src="assets\/(dashboard-[a-z0-9]+)\.js"><\/script>/g)].map(m => m[1]);
  ok(srcs.join() === DASH_PARTS.map(n => 'dashboard-' + n).join() + ',dashboard-v3,dashboard-where,dashboard-ask,dashboard-key', 'index.html loads the nine parts in order, then dashboard-v3.js, dashboard-where.js, dashboard-ask.js and dashboard-key.js');
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  ok(inline.length === 1 && inline[0].length < 3000, 'only the small head script stays inline');
  ok(html.split('\n').length < 600, 'index.html is markup now (under 600 lines)');
  const at = f => html.indexOf('<script src="assets/' + f + '"');
  ok(at('dashboard-ai.js') > 0 && at('dashboard-ai.js') < at('market-model.js') && at('market-model.js') < at('dashboard-v3.js'), 'the parts load before market-model.js and dashboard-v3.js, as the inline script did');
  for (const n of ['omniSearch', 'processData', 'renderMap', 'switchTab', 'fetchProviderRows', 'loadWarningFor', 'paintAcs', 'runDeepLink'])
    ok(new RegExp('(function ' + n + '\\b|const ' + n + ' =)').test(DASH) && !new RegExp('(function |const )' + n + '\\b').test(html), n + ' lives in the dashboard parts'); }

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
