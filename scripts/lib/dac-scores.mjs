// What a clinician status load would do to market scores (2026-12-23), for
// dac-score-changes.mjs. The load writes clinician_weight; scores read it later,
// through listing_counts_zip (rebuilt weekly) and market_benchmarks (quarterly).
// So each ZIP is scored three times from ONE set of reads: as stored, with the
// new weekly counts, and with the new national rates as well.
import { AsyncLocalStorage } from 'node:async_hooks';

const store = new AsyncLocalStorage();
const r3 = x => Math.round(x * 1000) / 1000;

// Reads go out once and are kept; later passes answer from the kept copy, with
// `patch(table, rows)` applied. Anything but a GET is refused.
export function install(real) {
  return async (url, init = {}) => {
    const ctx = store.getStore();
    if (!ctx) return real(url, init);
    if (init.method && init.method !== 'GET') throw new Error('only reads are allowed here');
    const key = String(url);
    if (!ctx.patch) {
      const r = await real(url, init), body = await r.text();
      ctx.kept.set(key, { status: r.status, headers: [...r.headers].filter(([k]) => !/^content-(encoding|length)$/.test(k)), body });
    }
    const got = ctx.kept.get(key);
    if (!got) { ctx.missing = true; throw new Error('not read in the first pass'); }
    let body = got.body;
    const table = (key.match(/\/rest\/v1\/(\w+)/) || [])[1];
    if (ctx.patch && got.status === 200) { const rows = JSON.parse(body); if (Array.isArray(rows)) body = JSON.stringify(ctx.patch(table, rows)); }
    return new Response(got.status === 204 ? null : body, { status: got.status, headers: got.headers });
  };
}

// deltas: Map 'zip,code' -> change in weight. A total stays between the least
// (0.6 each) and the most (1 each) its listings can weigh.
export function countsPatch(deltas) {
  return (table, rows) => table !== 'listing_counts_zip' ? rows : rows.map(r => {
    const d = r.src === 'i' ? deltas.get(r.zip + ',' + (r.taxonomy_code || '')) : 0;
    return d ? { ...r, w: r3(Math.min(r.n, Math.max(0.6 * r.n, Number(r.w) + d))) } : r;
  });
}
export function ratesPatch(deltas, codesFor) {
  const byCode = new Map();
  for (const [k, d] of deltas) { const c = k.split(',')[1]; byCode.set(c, (byCode.get(c) || 0) + d); }
  const counts = countsPatch(deltas);
  return (table, rows) => table !== 'market_benchmarks' ? counts(table, rows) : rows.map(r => {
    if (r.kind !== 'specialty' || !r.data || r.data.rate_per_1k_weighted == null || !(r.data.adults > 0)) return r;
    const d = codesFor(r.key).reduce((s, c) => s + (byCode.get(c) || 0), 0);
    return d ? { ...r, data: { ...r.data, rate_per_1k_weighted: Number((r.data.rate_per_1k_weighted + d / r.data.adults * 1000).toFixed(4)) } } : r;
  });
}

// One ZIP through the scoring function: [as stored, new counts, new counts and
// rates], or null when any pass could not be scored from the ZIP totals.
export async function scoreZip(handler, zip, patches) {
  const kept = new Map(), out = [];
  for (const patch of [null, ...patches]) {
    const ctx = { kept, patch };
    const res = await store.run(ctx, () => handler({ httpMethod: 'GET', queryStringParameters: { zip }, headers: {} }));
    let d = null; try { d = JSON.parse(res.body); } catch { /* not scored */ }
    if (ctx.missing || res.statusCode !== 200 || !d || !d.model || !Array.isArray(d.model.specialties) || !d.catchment || d.catchment.counts_basis !== 'zip_totals') return null;
    out.push(d.model.specialties.map(s => ({ specialty: s.specialty, score: s.score, area: s.archetype_name, drive: !!(s.evidence && s.evidence.access && s.evidence.access.basis === 'e2sfca') })));
  }
  return out;
}

// Adds one ZIP's before and after to a running tally.
export function newTally() { return { n: 0, drive: 0, changed: 0, up: 0, by: { 1: 0, 2: 0, 3: 0, 6: 0 }, areas: 0, most: null, spec: new Map() }; }
export function tally(t, zip, before, after) {
  const was = new Map(before.map(s => [s.specialty, s]));
  for (const s of after) {
    const b = was.get(s.specialty); if (!b || (b.score == null && s.score == null)) continue;
    const e = t.spec.get(s.specialty) || { n: 0, changed: 0, most: 0 }; t.spec.set(s.specialty, e);
    t.n++; e.n++; if (s.drive) t.drive++;
    if (b.area !== s.area) t.areas++;
    if (b.score === s.score) continue;
    t.changed++; e.changed++;
    const d = (s.score ?? 0) - (b.score ?? 0), a = Math.abs(d);
    if (d > 0) t.up++;
    t.by[a >= 6 ? 6 : a >= 3 ? 3 : a]++;
    if (a > e.most) e.most = a;
    if (!t.most || a > Math.abs(t.most.d)) t.most = { zip, specialty: s.specialty, from: b.score, to: s.score, d };
  }
}

const N = x => Math.round(x).toLocaleString('en-US');
const pct = (a, b) => !b ? 'n/a' : a && 100 * a / b < 0.1 ? 'under 0.1%' : (100 * a / b).toFixed(1) + '%';
export function report({ counts, rates, checked, failed, zips, minutes }) {
  const all = checked >= zips, scale = checked ? zips / checked : 0, whole = t => all ? N(t.changed) : 'about ' + N(t.changed * scale);
  const row = (l, f) => `| ${l} | ${f(counts)} | ${f(rates)} |`;
  const lines = ['## Market scores: what this load would change', '',
    `Checked ${N(checked)} of the ${N(zips)} scored ZIPs${all ? '' : ', picked at random'} (${N(counts.n)} scores) in ${minutes} minutes. Each was scored from one set of reads with today's weights and with the new ones, so nothing else differs. Nothing was written.${failed ? ` ${N(failed)} more ZIPs could not be checked and are left out.` : ''}`, '',
    'The load itself moves no score. The first column is after the next weekly "Listing counts" job (Thursdays); the second is after the next "Build market benchmarks" job too (the 27th of January, April, July and October).',
    '', `**Not included:** ${pct(counts.drive, counts.n)} of these scores take supply from stored drive-time figures, which this load does not touch. They would move only if the drive-time access job ("E2SFCA access dry run", run by hand for each state) were applied again, and that change cannot be worked out here.`, '',
    '| | After the weekly counts | After the national rates too |', '|---|---|---|',
    row('Scores that change', t => `${N(t.changed)} (${pct(t.changed, t.n)})`),
    ...(all ? [] : [row('Across every ZIP, estimated', whole)]),
    row('Up / down', t => `${N(t.up)} / ${N(t.changed - t.up)}`),
    row('By 1 point', t => N(t.by[1])), row('By 2 points', t => N(t.by[2])), row('By 3 to 5 points', t => N(t.by[3])), row('By 6 or more', t => N(t.by[6])),
    row('Biggest change', t => t.most ? `${t.most.from ?? 'none'} to ${t.most.to ?? 'none'} (${t.most.specialty}, ${t.most.zip})` : 'none'),
    row('Market labels that change', t => `${N(t.areas)} (${pct(t.areas, t.n)})`), ''];
  const moved = [...rates.spec].filter(([, e]) => e.changed).sort((a, b) => b[1].changed / b[1].n - a[1].changed / a[1].n);
  if (moved.length) lines.push('By specialty, after both:', '', '| Specialty | Scores that change | Biggest change |', '|---|---|---|',
    ...moved.map(([l, e]) => `| ${l} | ${pct(e.changed, e.n)} | ${e.most} |`), '');
  return lines.join('\n');
}
