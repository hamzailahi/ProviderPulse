// The dashboard's big-city map (2026-12-28): circles that never touch, all with a number, and
// a first view on the bulk of the listings. And the headline when one ZIP is scored.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const need = createRequire(import.meta.url), C = need('../v2/assets/circle-merge.js'), Fit = need('../v2/assets/map-fit.js'), R = need('../v2/assets/map-results.js'), B = need('../v2/assets/big-cities.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.error('FAIL', m, x === undefined ? '' : JSON.stringify(x)); } };

let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const zips = (n, w) => Array.from({ length: n }, (_, i) => { const k = 1 + Math.floor(rnd() ** 4 * 9000); return { x: rnd() * w, y: rnd() * w, n: k, colors: { red: Math.ceil(k / 2), blue: Math.floor(k / 2) }, zips: ['z' + i], pts: [[i, i]] }; });
const apart = l => l.every((a, i) => l.every((b, j) => j <= i || Math.hypot(a.x - b.x, a.y - b.y) >= a.r + b.r));
for (const [n, w, what] of [[128, 300, 'Manhattan on a phone'], [289, 700, 'New York City'], [2000, 900, 'Texas']]) {
  const from = zips(n, w), t0 = Date.now(), out = C.merge(from), ms = Date.now() - t0, sum = l => l.reduce((t, c) => t + c.n, 0);
  ok(apart(out), what + ': no two circles touch');
  ok(sum(out) === sum(from), what + ': every listing is still counted', [sum(out), sum(from)]);
  ok(out.reduce((t, c) => t + c.zips.length, 0) === n && out.every(c => c.pts.length === c.zips.length), what + ': and every ZIP');
  ok(out.every(c => c.colors.red + c.colors.blue === c.n), what + ': the rings add up');
  ok(out.every(c => c.r * 2 >= 36), what + ': room for the number');
  ok(ms < 400, what + ': quick', ms);
}
ok(C.merge([]).length === 0, 'no ZIPs, no circles');
const far = zips(20, 1e6); ok(C.merge(far).length === 20, 'zoomed in, they come apart');
ok([7, 999, 1000, 9999, 41999, 123456, 2500000].map(C.words).join() === '7,999,1k,9.9k,41k,123k,2.5M', 'numbers are short and never rounded up', [7, 999, 1000, 9999, 41999, 123456, 2500000].map(C.words));

const pts = [...Array.from({ length: 20 }, (_, i) => ({ at: [40 + i / 100, -74], n: 100 })), { at: [42, -74], n: 3 }];
const bulk = Fit.bulk(pts, 0.85);
ok(bulk.length >= 17 && !bulk.some(p => p[0] === 42), 'the first view is on the bulk of the listings', bulk.length);
ok(Fit.bulk(pts.slice(0, 2), 0.85) === null, 'and on everything in a small place');

// Neighborhoods with a mailing name of their own.
const city = (n, ...z) => { const l = (B.ZIPS[n] || '').split(' '); return z.map(x => !!l && l.includes(x)); };
ok(city('Los Angeles, CA', '91401', '90291', '90731', '91601', '91316').every(Boolean), 'Los Angeles holds Van Nuys, Venice, San Pedro, North Hollywood and Encino');
ok(city('San Diego, CA', '92037').every(Boolean), 'San Diego holds La Jolla');
ok(!city('Miami, FL', '33139', '33140', '33141', '33134').some(Boolean) && city('Miami, FL', '33130')[0], 'Miami leaves out Miami Beach and Coral Gables');
ok(!city('Los Angeles, CA', '90210').some(Boolean), 'Beverly Hills is its own city');

// The headline names the place that was scored.
const v3 = readFileSync('v2/assets/dashboard-v3.js', 'utf8'), src = v3.slice(v3.indexOf('function headAround'), v3.indexOf('\n}', v3.indexOf('function headAround')) + 2);
const head = new Function(src + 'return headAround')(), at = 'Elmhurst, Queens (11373)';
const words = readFileSync('v2/assets/answer-words.js', 'utf8');
for (const [from, to] of [['Already crowded.', `Already crowded around ${at}`], ['Not a clear opening.', `Not a clear opening around ${at}`], ['Yes, this looks like a strong opening.', `Yes, this looks like a strong opening around ${at}`],
  ['It looks like an opening, with weaker coverage.', `It looks like an opening around ${at}, with weaker coverage`], ['None listed nearby.', `None listed around ${at}`], ['Few clinicians, but less need.', `Few clinicians, but less need, around ${at}`]]) {
  ok(words.includes(from.replace(/'/g, "\\'")), 'still a headline: ' + from);
  ok(head(from, at) === to, from, head(from, at));
}

// The whole city's list: the best first, with the day of the run, never one number for the city.
const row = (zip, archetype, score) => ({ zip, specialty: 'Heart / cardiology', archetype, score, clinicians: 9, access: 40, access_per_1k: 0.2, national_per_1k: 0.24, run_date: '2026-12-23' });
const list = R.best([row('1', 'saturated', 70), row('2', 'prime', 60), row('3', 'prime', 80), row('4', 'latent', 90)]);
ok(list.map(x => x.zip).join() === '3,2,4,1', 'openings first, then by score', list.map(x => x.zip));
const say = R.bestSummary(list, 'Heart / cardiology', 'Queens', 'December 23, 2026', 6);
ok(/^2 of the 4 ZIPs scored in Queens were openings/.test(say) && /December 23, 2026/.test(say) && /2 more have no saved result/.test(say), 'counted in words, with the date', say);

// The key and the note agree on who is a person (2026-12-28): the table a listing came from says it, never its code.
const mapJs = readFileSync('v2/assets/dashboard-map.js', 'utf8'), bigJs = readFileSync('v2/assets/dashboard-bigarea.js', 'utf8');
const kind = new Function(/function personOf[^\n]+/.exec(mapJs)[0] + /function groupingKey\([^\n]+/.exec(mapJs)[0] + 'return (e, p) => groupingKey(e, personOf(p));')();
const doc = { individual: true, grouping: 'Physicians' }, center = { individual: false, grouping: 'Clinics' };
ok(kind(doc, { _src: 'clinic' }) === 'O|Physicians', 'a group practice with a doctor\'s code is an organization');
ok(kind(center, { _src: 'individual' }) === 'I|Clinics', 'and a person with a clinic\'s code is a person');
ok(kind(doc, { _src: 'secondary', Entity: '2' }) === 'O|Physicians' && kind(doc, { _src: 'secondary', Entity: '1' }) === 'I|Physicians', 'a second office follows its owner');
ok(kind(doc, {}) === 'I|Physicians', 'with nothing said, the code decides');
ok(/groupingCounts\[e\[s\]\]/.test(bigJs) && !/groupingCounts\[e\.key\]/.test(bigJs), 'the circles count the same way');
console.log(`circles: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
