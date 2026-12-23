// A new public name waits for an admin (2026-12-23, migration 068): the account's
// own NPI and added NPIs, the admin's decision, the closed direct path, registration,
// and the site before the migration. Invented accounts. No network.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { pretendDb, caller, npiOf, uid } from './lib/pretend-db.mjs';
const require = createRequire(import.meta.url), read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const same = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ': ' + JSON.stringify(a));
Object.assign(process.env, { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'svc', ADMIN_PASSWORD: 'pw', ADMIN_EMAILS: 'owner@example.org', VIEWER_EMAILS: 'viewer@example.org', STAFF_EMAILS: '', ENHANCED_LISTINGS: '' });
const profile = caller(require('../v2/netlify/functions/profile.js')), npis = caller(require('../v2/netlify/functions/provider-npis.js')), pub = caller(require('../v2/netlify/functions/providers-public.js')),
  admin = caller(require('../v2/netlify/functions/admin-review.js')), register = caller(require('../v2/netlify/functions/auth-register-provider.js'));
const A = npiOf('100000001'), B = npiOf('200000001'), D = npiOf('300000001'), A2 = npiOf('100000002'), A3 = npiOf('100000003'), NEW = npiOf('500000001');
let db;
function reset() {
  const at = { city: 'Collierville', state: 'TN', zip: '38017', address_line: '1 Main St', npi_verified: true, review_reason: null };
  db = pretendDb({ users: { a: { id: uid(1), email: 'a@example.org' }, b: { id: uid(2), email: 'b@example.org' }, d: { id: uid(3), email: 'd@example.org' }, owner: { id: uid(9), email: 'owner@example.org' } },
    nppes: { [NEW]: { enumeration_type: 'NPI-2', basic: { status: 'A', organization_name: 'NEW INVENTED CLINIC', authorized_official_last_name: 'EXAMPLE', authorized_official_first_name: 'SAM' }, addresses: [{ address_purpose: 'LOCATION', address_1: '5 TEST RD', city: 'COLLIERVILLE', state: 'TN', postal_code: '38017' }], taxonomies: [{ primary: true, code: '207Q00000X', desc: 'Family Medicine' }] } },
    tables: { provider_profiles: [{ id: uid(1), npi: A, entity_type: 2, org_name: 'Alpha Clinic', first_name: 'Sam', last_name: 'Alpha', review_status: 'clear', phone: '9015550101', ...at },
      { id: uid(2), npi: B, entity_type: 2, org_name: 'Beta Clinic', first_name: 'Pat', last_name: 'Beta', review_status: 'pending', ...at }, { id: uid(3), npi: D, entity_type: 1, org_name: null, first_name: 'Dana', last_name: 'Delta', review_status: 'clear', ...at }],
    provider_npis: [{ id: uid(21), account_id: uid(1), npi: A2, entity_type: 2, org_name: 'Alpha North', review_status: 'clear', ...at }, { id: uid(22), account_id: uid(1), npi: A3, entity_type: 2, org_name: 'Alpha Held', review_status: 'pending', ...at }],
    provider_locations: [], provider_insurance: [], provider_npi_insurance: [], listing_name_changes: [], listing_confirmations: [], leie_exclusions: [], audit_log: [] } });
  globalThis.fetch = db.fetch;
}
const live = async npi => ((await pub(null, 'GET', { query: { all: '1' } })).body.providers[npi] || {}).name;
const mine = async who => (await profile(who, 'GET')).body.profile;
const queue = async () => (await admin(null, 'GET', { query: { password: 'pw' } })).body;
const name = (who, org_name, more) => profile(who, 'PUT', { body: { org_name, ...more } });
const decide = (action, request_id, who) => admin(who || null, 'POST', { body: { ...(who ? {} : { password: 'pw' }), action, request_id } });

// ---- the account's own NPI --------------------------------------------------------
reset();
let r = await name('a', '  Best   Heart Hospital ', { phone: '9015550999', accepting_new_patients: true });
same([r.status, r.body.name_change.status, r.body.name_change.name], [200, 'pending', 'Best Heart Hospital'], 'a new name is held, tidied');
same(await live(A), 'Alpha Clinic', 'patients keep the current name');
let me = await mine('a');
same([me.org_name, me.name_change.name, me.phone, me.accepting_new_patients], ['Alpha Clinic', 'Best Heart Hospital', '9015550999', true], 'the practice sees both names, and the rest saved at once');
let q = await queue(), w = q.pending.filter(p => p.kind === 'name');
same([w.length, w[0].current_name, w[0].proposed_name, w[0].npi, w[0].live, w[0].reason_codes, q.names_failed], [1, 'Alpha Clinic', 'Best Heart Hospital', A, true, ['new_name'], false], 'the admin sees one request with both names');
ok(!JSON.stringify(q).includes(uid(1)), 'the queue never carries the account id');
same((await admin(null, 'POST', { body: { password: 'pw', npis: [A], action: 'clear' } })).body.results[0].error, 'Not pending', 'approving listings in bulk cannot approve a name');
same([(await decide('approve_name', w[0].request_id, 'a')).status, (await decide('approve_name', w[0].request_id, 'b')).status, await live(A)], [401, 401, 'Alpha Clinic'], 'a practice cannot approve a name, its own or another\'s');
same([(await decide('approve_name', 'x')).status, (await decide('approve_name', uid(77))).status], [400, 409], 'a bad or unknown request changes nothing');
r = await decide('approve_name', w[0].request_id, 'owner');
same([r.status, await live(A), (await mine('a')).name_change, (await queue()).pending.filter(p => p.kind === 'name').length], [200, 'Best Heart Hospital', null, 0], 'approved: patients see it, nothing waits');
same((await decide('reject_name', w[0].request_id)).status, 409, 'a decision counts once');
ok(db.t.audit_log.some(x => x.action === 'provider_name_approved' && x.target === A), 'the decision is in the audit log');

reset(); await name('a', 'Second Name'); w = (await queue()).pending.find(p => p.kind === 'name');
r = await decide('reject_name', w.request_id);
same([r.status, await live(A), (await mine('a')).name_change.status, db.t.provider_profiles[0].review_status], [200, 'Alpha Clinic', 'rejected', 'clear'], 'rejected: the current name and the listing stay, and the practice is told');
same((await name('a', 'Second Name')).body.name_change.status, 'pending', 'it can ask again');

// Changed while the admin's page was open.
reset(); await name('a', 'Harmless Name'); const old = (await queue()).pending.find(p => p.kind === 'name').request_id; await name('a', 'Something Else');
same([(await decide('approve_name', old)).status, await live(A), (await mine('a')).name_change.name], [409, 'Alpha Clinic', 'Something Else'], 'an unseen name is never approved');
const again = db.t.listing_name_changes[0].request_id; await name('a', 'Something Else');
same(db.t.listing_name_changes[0].request_id, again, 'sending the same name twice keeps its place in the queue');
same([(await name('a', 'Alpha Clinic')).body.name_change, db.t.listing_name_changes.length], [null, 0], 'sending the current name withdraws the request');
same([(await name('a', '')).status, (await name('a', 'x'.repeat(121))).status, (await name('a', { a: 1 })).status, db.t.listing_name_changes.length], [400, 400, 400, 0], 'an organization needs a name, 120 characters at most');

// A clinician: the registry's own name until one is typed; blank goes back to it.
reset(); same([(await name('d', 'Dana Delta')).body.name_change, (await name('d', null)).body.name_change], [null, null], 'the name patients already see needs no review');
await name('d', 'Delta Health'); same(await live(D), 'Dana Delta', 'a clinician\'s new name waits too');
await decide('approve_name', (await queue()).pending.find(p => p.kind === 'name').request_id); await name('d', '');
w = (await queue()).pending.find(p => p.kind === 'name');
same([await live(D), w.proposed_name, w.to_registry_name], ['Delta Health', 'Dana Delta', true], 'going back to the registry name is reviewed as well');
await decide('approve_name', w.request_id); same([await live(D), db.t.provider_profiles[2].org_name], ['Dana Delta', null], 'and then shows it');

// ---- added NPIs, and a listing still under review -----------------------------------
reset();
r = await npis('a', 'PUT', { body: { id: uid(21), org_name: 'Alpha Superstore', phone: '9015550222' } });
let added = (await npis('a', 'GET')).body.npis;
same([r.body.name_change.status, added[0].org_name, added[0].name_change.name, added[0].phone, added[1].name_change, await live(A2)], ['pending', 'Alpha North', 'Alpha Superstore', '9015550222', null, 'Alpha North'], 'an added NPI\'s name waits on its own');
same((await npis('b', 'PUT', { body: { id: uid(21), org_name: 'Stolen' } })).status, 404, 'another account cannot ask for it');
same((await mine('a')).name_change, null, 'the account\'s own listing has nothing waiting');
w = (await queue()).pending.find(p => p.kind === 'name');
await decide('approve_name', w.request_id); same(await live(A2), 'Alpha Superstore', 'approved for that NPI only'); same(await live(A), 'Alpha Clinic', 'the other name is untouched');
await npis('a', 'PUT', { body: { id: uid(22), org_name: 'Swapped While Held' } }); await name('b', 'Swapped Too');
same([db.t.provider_npis[1].org_name, db.t.provider_profiles[1].org_name, (await queue()).pending.filter(p => p.kind === 'name').map(p => p.live)], ['Alpha Held', 'Beta Clinic', [false, false]], 'a listing under review cannot swap its name behind the reviewer either');
await npis('a', 'DELETE', { query: { id: uid(22) } }); same(db.t.listing_name_changes.filter(x => x.listing_id === uid(22)).length, 0, 'removing the NPI removes its request');

// ---- straight to the database, as a signed-in owner ----------------------------------
reset();
const direct = (who, body, t = 'provider_profiles', m = 'PATCH') => db.fetch(`https://db.example/rest/v1/${t}?id=eq.${uid(1)}`, { method: m, headers: { apikey: 'anon', Authorization: 'Bearer ' + who }, body: JSON.stringify(body) });
same([(await direct('a', { org_name: 'Direct' })).status, (await direct('a', { org_name: 'Direct', phone: '1' })).status, (await direct('b', { org_name: 'Direct' })).status, db.t.provider_profiles[0].org_name], [403, 403, 403, 'Alpha Clinic'], 'the owner cannot rename a listing past the site');
same([(await direct('a', { phone: '9015550333' })).status, db.t.provider_profiles[0].phone], [200, '9015550333'], 'its other details still save');
for (const m of ['GET', 'POST', 'PATCH', 'DELETE']) same((await direct('a', m === 'GET' ? undefined : { status: 'approved' }, 'listing_name_changes', m)).status, 403, m + ' on the requests is refused');
const S = read('supabase/migrations/068_listing_name_changes.sql').replace(/--.*/g, '');
ok(/revoke update \(org_name\) on public\.provider_profiles from anon, authenticated;/.test(S) && /current_user in \('anon', 'authenticated'\) and new\.org_name is distinct from old\.org_name/.test(S) && /before update on public\.provider_profiles/.test(S), '068 closes the column and guards it with a trigger');
ok(/enable row level security/.test(S) && /revoke all on public\.listing_name_changes from public, anon, authenticated/.test(S) && !/create policy|drop table|truncate|delete from/i.test(S), 'its table is closed, and nothing is dropped');
ok((S.match(/create table|create index/g) || []).length === (S.match(/if not exists/g) || []).length && /create or replace function/.test(S) && /drop trigger if exists trg_provider_name_guard/.test(S), 'written to run twice');

// ---- registration ----------------------------------------------------------------------
for (const on of [true, false]) {
  reset(); if (!on) db.applied.clear();
  r = await register(null, 'POST', { body: { npi: NEW, first_name: 'Sam', last_name: 'Example', email: 'new@example.org', password: 'invented-pass-1' } });
  same([r.status, await live(NEW), db.t.listing_name_changes.length], [200, 'NEW INVENTED CLINIC', 0], `a new practice registers and shows its registry name ${on ? 'after' : 'before'} 068`);
}

// ---- before 068, and when a read fails -----------------------------------------------------
reset(); db.applied.clear();
r = await name('a', 'Old Way', { phone: '9015550444' }); same([r.status, r.body, await live(A), (await mine('a')).phone, 'name_change' in await mine('a')], [200, { ok: true }, 'Old Way', '9015550444', false], 'before 068 a name saves and goes live as it does today');
r = await npis('a', 'PUT', { body: { id: uid(21), org_name: 'Old Way North' } }); same([r.body, await live(A2), 'name_change' in (await npis('a', 'GET')).body.npis[0]], [{ ok: true }, 'Old Way North', false], 'added NPIs too');
same([(await queue()).names_failed, (await queue()).pending.length], [false, 2], 'and the admin page is as it was');
reset(); db.down.listing_name_changes = 500;
same([(await name('a', 'Sneaky', { phone: '1' })).status, (await npis('a', 'PUT', { body: { id: uid(21), org_name: 'Sneaky' } })).status, await live(A), await live(A2), db.t.provider_profiles[0].phone], [503, 503, 'Alpha Clinic', 'Alpha North', '9015550101'], 'a failed read never lets a name through');
same([(await mine('a')).name_change_failed, (await queue()).names_failed, (await npis('a', 'GET')).body.npis[0].name_change_failed], [true, true, true], 'and is said, not shown as none waiting');
reset(); await name('a', 'Will Fail'); w = (await queue()).pending.find(p => p.kind === 'name'); db.down['PATCH provider_profiles'] = 500;
same([(await decide('approve_name', w.request_id)).status, db.t.listing_name_changes[0].status], [503, 'pending'], 'an approval that cannot be written goes back in the queue');
db.down = {}; same([(await decide('approve_name', w.request_id)).status, await live(A)], [200, 'Will Fail'], 'and works on the next try');

// ---- the pages -----------------------------------------------------------------------------
const portal = read('v2/assets/portal.js'), page = read('v2/admin-review.html');
ok(/'Waiting for review'/.test(portal) && /'Current name'/.test(portal) && /'New name'/.test(portal) && /held && k === 'org_name'/.test(portal), 'My listing shows both names and never paints the new one as live');
ok(/request_id: p\.request_id/.test(page) && /p\.kind !== 'name' &&/.test(page), 'the admin page sends the request it showed and keeps names out of bulk approval');
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
