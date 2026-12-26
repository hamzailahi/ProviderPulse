// A provider count that did not load is not zero (2026-12-23). market-score
// answered 10016, Manhattan, with 1,394 organizations and 0 clinicians: the
// clinician read had timed out and the failure was read as an empty list.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
process.env.SUPABASE_URL = 'https://db.test'; process.env.SUPABASE_ANON_KEY = 'anon'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'svc';
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.error('FAIL', m, x === undefined ? '' : JSON.stringify(x).slice(0, 400)); } };

const orgs = Array.from({ length: 1394 }, (_, i) => ({ npi: String(1200000000 + i), taxonomy_code: '261QP2300X' }));
const crowd = n => Array.from({ length: n }, (_, i) => ({ npi: String(1300000000 + i), taxonomy_code: '207Q00000X' }));
let people = crowd(2500), failures = 0, failAfter = null, calls = [];
globalThis.fetch = async url => {
  const u = new URL(String(url)), name = u.pathname.split('/').pop(), P = u.searchParams, J = rows => ({ ok: true, status: 200, json: async () => rows });
  if (name === 'clinics' || name === 'provider_individuals') {
    if (P.get('select') !== 'npi,taxonomy_code') return J([]);
    const after = P.getAll('npi').map(v => v.slice(3))[0];
    calls.push([name, decodeURIComponent(u.search)]);
    if (name === 'provider_individuals' && failures > 0 && (failAfter === null || after)) { failures--; return { ok: false, status: 500, json: async () => ({ code: '57014' }) }; }
    return J((name === 'clinics' ? orgs : people).filter(r => !after || r.npi > after).slice(0, 1000));
  }
  if (name === 'demographics_raw') return J([{ id: 1, zip: '10016', state: 'NY', 'Total Population': 50000, 'Insured Population': 48000 }, { id: 2, zip: '10017', state: 'NY', 'Total Population': 50000, 'Insured Population': 45000 }].filter(r => !P.getAll('zip').some(v => v.startsWith('eq.') && v !== 'eq.' + r.zip)));
  if (name === 'market_benchmarks' && P.has('key')) return J([{ data: { per_1k: 33.8 } }]);
  return J([]);
};
const { handler } = require('../v2/netlify/functions/market-score.js');
const score = async () => { calls = []; const r = await handler({ httpMethod: 'GET', queryStringParameters: { zip: '10016' }, headers: {} }); return { ...JSON.parse(r.body), cache: r.headers['Cache-Control'] }; };

let d = await score();
const full = d;
ok(d.metrics.individual_physicians === 2500 && d.metrics.organizations === 1394 && d.metrics.total_listings === 3894 && d.metrics.listings_status === 'ok', 'a count that loads is a count', d.metrics);
const form = calls.find(c => c[0] === 'provider_individuals')[1];
ok(/zip=in\.\(10016\)/.test(form) && !/or=\(/.test(form), 'the ZIP is asked for once: "10016 or 10016" walked the whole table and timed out', form);

failures = 99; d = await score();
const m = d.metrics;
ok(m.individual_physicians === null && m.total_listings === null && m.providers === null && m.clinicians === null && m.facilities === null && m.providers_per_1k === null, 'a failed read is not available, never 0', m);
ok(m.organizations === 1394 && m.listings_status === 'failed', 'what did load stays, and the answer says a part failed', m);
ok(d.components.supply === null, 'supply is not scored from part of a count', d.components);
ok(/could not load/.test(d.finding) && !/per 1,000/.test(d.finding), 'the sentence says so', d.finding);
ok(d.cache === 'no-store' && /max-age/.test(full.cache), 'and the gap is not kept for 15 minutes', [d.cache, full.cache]);
failures = 1; d = await score();
ok(d.metrics.individual_physicians === 2500 && d.score === full.score, 'one failure is tried again');
failures = 99; failAfter = true; d = await score();
ok(d.metrics.individual_physicians === null && d.components.supply === null, 'a read that fails halfway is not a smaller count', d.metrics);
failures = 0; failAfter = null;
people = []; d = await score();
ok(d.metrics.individual_physicians === 0 && d.metrics.total_listings === 1394 && d.metrics.listings_status === 'ok' && d.components.supply !== null, 'a real zero is still zero', d.metrics);
people = crowd(19525); d = await score();
ok(d.metrics.individual_physicians === 19525, 'the largest ZIP is counted whole, not stopped at 6,000', d.metrics.individual_physicians);

// ---- every place that shows it --------------------------------------------------------
const failed = { ...full, metrics: { ...full.metrics, individual_physicians: null, total_listings: null, providers: null, providers_per_1k: null, listings_status: 'failed' }, components: { ...full.components, supply: null } };
const src = read('v2/assets/dashboard-v3.js'), a = src.indexOf('function paintCare('), b = src.indexOf('\n}\n', a);
const care = data => {
  const text = x => (Array.isArray(x) ? x.map(text).join(' ') : x == null ? '' : String(x.t === undefined ? x : x.t));
  const el = (t, p, ...k) => ({ t: k.map(text).join(' ') }), root = { t: '', appendChild(c) { this.t += ' ' + text(c); } };
  const node = (t, p, ...k) => { const n = el(t, p, ...k); n.appendChild = c => { n.t += ' ' + text(c); }; return n; };
  new Function('lastScore', 'search', 'el', 'fmtN', 'AnswerWords', 'tone', 'visibleCount', 'mapPlaceWords', 'sourceLine', 'fold', src.slice(a, b + 2) + ';return paintCare')(data, { state: '' }, node, n => Number(n).toLocaleString('en-US'), require('../v2/assets/answer-words.js'), t => t, () => 0, () => '', () => '', (k, t, b) => node('details', {}, t, b))(root);
  return root.t;
};
let words = ''; try { words = care(failed); } catch (e) { words = 'threw ' + e.message; }
ok(/Providers listed in ZIP 10016/.test(words) && /could not load/.test(words) && !/\b0 individual/.test(words), 'Area facts says the count could not load', words.slice(0, 300));
let fine = ''; try { fine = care(full); } catch (e) { fine = 'threw ' + e.message; }
ok(/2,500 individual clinicians/.test(fine) && !/could not load/.test(fine), 'and shows it when it did', fine.slice(0, 300));
const reg = read('v2/register-provider.html');
ok(/Not available<\/b><span>providers listed here: the count could not load/.test(reg), 'so does the registration page');
const realFetch = globalThis.fetch;
const assistant = require('../v2/netlify/functions/market-assistant.js')._internals;
{
  failures = 99; const g = await assistant.getMarketInsights({ zip: '10016' }, {}); failures = 0;
  ok(g.listings_in_zip === 'could not load' && g.listings_per_1k_residents === 'could not load' && /not zero/.test(g.listings_rate_basis), 'Ask AI and its reports are told it could not load', g);
  const h = await assistant.getMarketInsights({ zip: '10016' }, {});
  ok(h.listings_in_zip === 1394 + 19525, 'and get the count when it did', h.listings_in_zip);
}
globalThis.fetch = realFetch;
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
