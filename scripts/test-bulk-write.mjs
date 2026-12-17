// batchWrite (scripts/lib/bulk.mjs): a busy database is retried and split,
// never a reason to drop or double rows (2026-12-17).
import { batchWrite } from './lib/bulk.mjs';
let pass = 0, fail = 0;
const t = (name, ok) => { if (ok) pass++; else { fail++; console.log('FAIL', name); } };
const TIMEOUT = { status: 500, body: '{"code":"57014","message":"canceling statement due to statement timeout"}' };
function fake(plan) {
  const sent = []; let n = 0;
  globalThis.fetch = async (url, o) => {
    const rows = JSON.parse(o.body); const r = plan(rows, n++);
    if (r.status < 300) sent.push(...rows);
    return { ok: r.status < 300, status: r.status, text: async () => r.body || '' };
  };
  return sent;
}
const rows = Array.from({ length: 200 }, (_, i) => ({ npi: String(i) }));
const opts = { url: 'http://x', key: 'k', table: 'clinics', batch: 100, label: 'clinics', retryWaitMs: 0 };
const _w = process.stdout.write.bind(process.stdout); process.stdout.write = () => true;

let sent = fake((r, n) => n === 0 ? TIMEOUT : { status: 201 });
await batchWrite(rows, { ...opts, onConflict: 'npi' });
t('one timeout is retried and nothing is lost', sent.length === 200 && new Set(sent.map(r => r.npi)).size === 200);

sent = fake(r => r.length > 30 ? TIMEOUT : { status: 201 });
await batchWrite(rows, { ...opts, onConflict: 'npi' });
t('a chunk that keeps timing out is split until it fits', sent.length === 200 && new Set(sent.map(r => r.npi)).size === 200);

fake(() => TIMEOUT);
let err = null; try { await batchWrite(rows, { ...opts, onConflict: 'npi' }); } catch (e) { err = e; }
t('a database that never answers still fails, naming the row', err && /clinics failed at row 0: HTTP 500/.test(err.message));

let calls = 0; fake(() => { calls++; return { status: 400, body: 'bad column' }; });
err = null; try { await batchWrite(rows, opts); } catch (e) { err = e; }
t('a bad row fails at once, never retried', err && calls === 1);

calls = 0; fake(() => { calls++; return { status: 502, body: 'bad gateway' }; });
err = null; try { await batchWrite(rows, opts); } catch (e) { err = e; }
t('a plain insert is not resent after a gateway error (it may have landed)', err && calls === 1);

sent = fake((r, n) => n === 0 ? TIMEOUT : { status: 201 });
await batchWrite(rows, opts);
t('a plain insert is resent after a statement timeout (rolled back)', sent.length === 200);

process.stdout.write = _w;
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
