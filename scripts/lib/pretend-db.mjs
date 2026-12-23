// An invented Supabase for tests: rows kept in memory, the REST filters the
// functions use, and the write rules a signed-in account really has. Those come
// from the migrations' own text: the columns 043 grants on provider_profiles, less
// what 068 revokes once it is applied (`db.applied`). This is not Postgres: the SQL
// itself has to be run on a real database.
import { readFileSync } from 'node:fs';
const sql = f => readFileSync(new URL('../../supabase/migrations/' + f, import.meta.url), 'utf8').replace(/--.*/g, '');
const granted = sql('043_column_grants.sql').match(/grant update \(([^)]*)\)\s+on public\.provider_profiles to authenticated/)[1].split(',').map(s => s.trim());
const revoked = (sql('068_listing_name_changes.sql').match(/revoke update \(([^)]*)\) on public\.provider_profiles from anon, authenticated/) || ['', ''])[1].split(',').map(s => s.trim());
export const uid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const PK = { listing_name_changes: ['listing_id'], saved_specialists: ['account_id', 'npi'] };
const PRIVATE = Object.keys(PK), FILE = { listing_name_changes: 68, saved_specialists: 69 };

export function pretendDb({ users, tables, nppes = {} }) {
  const db = { users, t: tables, applied: new Set([68, 69]), down: {}, sent: [], stop: null };
  const J = (b, status = 200) => ({ ok: status < 300, status, json: async () => b, text: async () => JSON.stringify(b), headers: { get: () => null } });
  db.fetch = async (url, o = {}) => {
    const x = new URL(String(url)), m = o.method || 'GET', H = o.headers || {}, body = o.body ? JSON.parse(o.body) : null;
    db.sent.push({ m, path: x.pathname + decodeURIComponent(x.search), body });
    if (x.hostname === 'npiregistry.cms.hhs.gov') return J({ results: nppes[x.searchParams.get('number')] ? [nppes[x.searchParams.get('number')]] : [] });
    const who = String(H.Authorization || '').replace('Bearer ', '');
    if (x.pathname === '/auth/v1/user') { const u = users[who]; return u ? J({ id: u.id, email: u.email, user_metadata: { role: 'provider' } }) : J({}, 401); }
    if (x.pathname === '/auth/v1/signup') { const id = uid(900 + Object.keys(users).length); users['new' + id] = { id, email: body.email }; return J({ id }); }
    const t = x.pathname.replace('/rest/v1/', ''), service = who === 'svc', self = (users[who] || {}).id;
    if (db.stop) await db.stop({ m, t, body });
    const down = db.down[m + ' ' + t] || db.down[t];
    if (down === 'throw') throw new TypeError('network'); if (down) return J({}, down);
    if (!db.t[t] || (FILE[t] && !db.applied.has(FILE[t]))) return J({ code: 'PGRST205' }, 404);
    if (!service) {   // anon or authenticated
      if (PRIVATE.includes(t)) return J({ code: '42501' }, 403);
      if (t === 'provider_npis' && m !== 'GET') return J({ code: '42501' }, 403);
      if (t === 'provider_profiles' && m !== 'GET') {
        const may = granted.filter(c => !(db.applied.has(68) && revoked.includes(c)));
        if (m !== 'PATCH' || !self || Object.keys(body).some(c => !may.includes(c))) return J({ code: '42501', message: 'permission denied' }, 403);
      }
    }
    const hit = r => [...x.searchParams].every(([k, v]) => {
      if (['select', 'order', 'limit', 'offset', 'on_conflict'].includes(k)) return true;
      const [, op, val] = v.match(/^(not\.is|eq|in|is|gt)\.(.*)$/s);
      return op === 'eq' ? String(r[k]) === val : op === 'in' ? val.slice(1, -1).replace(/"/g, '').split(',').includes(String(r[k])) : op === 'gt' ? r[k] > val : op === 'not.is' ? r[k] != null : r[k] == null;
    }) && (service || (t === 'provider_profiles' ? r.id === self : t === 'provider_insurance' ? r.provider_id === self : t === 'provider_npis' ? r.account_id === self : true));
    if (m === 'POST') {
      for (const row of [].concat(body)) {
        const at = PK[t] ? db.t[t].findIndex(r => PK[t].every(k => r[k] === row[k])) : -1;
        if (at < 0) db.t[t].push({ ...row }); else if (/merge/.test(H.Prefer)) db.t[t][at] = { ...db.t[t][at], ...row };
      }
      return J([].concat(body), 201);
    }
    const rows = db.t[t].filter(hit);
    if (m === 'PATCH') { rows.forEach(r => Object.assign(r, body)); return J(structuredClone(rows)); }
    if (m === 'DELETE') { db.t[t] = db.t[t].filter(r => !rows.includes(r)); return J(rows); }
    const cols = (x.searchParams.get('select') || '*').split(','), from = +(x.searchParams.get('offset') || 0);
    return J(rows.slice(from, from + +(x.searchParams.get('limit') || 1000)).map(r => cols[0] === '*' ? { ...r } : Object.fromEntries(cols.map(c => [c.split(':')[0], r[c.split(':').pop()] ?? null]))));
  };
  return db;
}
export const caller = fn => async (who, method, { body, query } = {}) => {
  const r = await fn.handler({ httpMethod: method, headers: who ? { authorization: 'Bearer ' + who } : {}, queryStringParameters: query || {}, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  return { status: r.statusCode, body: JSON.parse(r.body || '{}') };
};
// A valid NPI from nine digits (the check digit is worked out), so tests need no real one.
export const npiOf = nine => { const d = ('80840' + nine).split('').reverse().map(Number); const sum = d.reduce((a, v, i) => a + (i % 2 ? v : v * 2 > 9 ? v * 2 - 9 : v * 2), 0); return nine + ((10 - sum % 10) % 10); };
