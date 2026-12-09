// node scripts/figures/figure_sheet.mjs [reference_dir] > figures.md
//
// Every figure cited in the CMS comment, recomputed from committed report
// files only (no database, no network). Run it from the repository root at
// the commit the sheet names, and the output matches the sheet.
//
// Inputs (all under supabase/reference/):
//   address-check.md                 scripts/address-check.mjs, run 2026-12-04
//   moved-billing.md                 scripts/moved-billing.mjs, run 2026-11-25
//   access-e2sfca/<state>-dry-run.md scripts/access-dry-run.mjs, 52 state-level
//                                    reports (the five *-transit-pilot-* metro
//                                    reports are left out on purpose)
//   backtest-entry-stats.json        scripts/backtest-entry.mjs, run 2026-11-25
import { readdirSync, readFileSync } from 'node:fs';
import { ciSpearman } from '../lib/stats.mjs';

const REF = process.argv[2] || 'supabase/reference';
const num = s => Number(String(s).replace(/[,%]/g, ''));
const fmt = n => n.toLocaleString('en-US');
const pct = (a, b, d = 1) => (100 * a / b).toFixed(d) + '%';
const f2 = x => (Math.abs(x) < 0.005 ? 0 : x).toFixed(2);
const out = [];
const p = (...l) => out.push(...l);
const rows = (text, head) => {
  const sec = text.split(head)[1] || '';
  return sec.split('\n').filter(l => l.startsWith('| ') && !l.startsWith('|---')).map(l => l.split('|').slice(1, -1).map(s => s.trim()));
};

// ---------- 1. NPPES vs CMS Doctors and Clinicians ----------
const ac = readFileSync(`${REF}/address-check.md`, 'utf8');
const cls = {};
for (const c of rows(ac, '| Result |')) { if (/^[a-z]/.test(c[0])) cls[c[0]] = num(c[1]); if (c[0].startsWith('not in')) break; }
const conf = cls['confirmed zip'], same = cls['same state other zip'], oso = cls['other state only'], osn = cls['other state but nppes lists it'];
const inBoth = conf + same + oso + osn, other = oso + osn, all = inBoth + cls['not in medicare file'];
p('## A. Clinicians in NPPES and in CMS Doctors and Clinicians', '',
  `Source: ${(ac.match(/^Run .*$/m) || [''])[0]} CMS release ${(ac.match(/release (\d{4}-\d{2}-\d{2})/) || [])[1]}.`, '',
  '| Figure | Count | Share of the clinicians in both |', '|---|---|---|',
  `| NPI-1 clinicians in our NPPES table | ${fmt(all)} | |`,
  `| In both NPPES and Doctors and Clinicians | ${fmt(inBoth)} | 100% (${pct(inBoth, all)} of all NPPES clinicians) |`,
  `| Medicare address in the same ZIP as NPPES | ${fmt(conf)} | ${pct(conf, inBoth)} |`,
  `| Same state, every Medicare address in another ZIP | ${fmt(same)} | ${pct(same, inBoth)} |`,
  `| Different state (both classes below) | ${fmt(other)} | ${pct(other, inBoth)} |`,
  `| of which: no Medicare address in the NPPES state, and NPPES lists no secondary site there | ${fmt(oso)} | ${pct(oso, inBoth)} |`,
  `| of which: Medicare address in another state that NPPES lists as a secondary site | ${fmt(osn)} | ${pct(osn, inBoth)} |`, '');
const applied = ac.split('## Applied')[1] || '';
const offices = num((applied.match(/other offices\|(\d+)/) || [])[1]);
const moved = (applied.match(/moved\|(\d+)\|(\d+)/) || []);
p('## B. Medicare practice addresses outside the NPPES ZIP, in-state clinicians', '',
  `- Clinicians: ${fmt(same)} (the "same state, another ZIP" class above).`,
  `- Medicare practice addresses for them outside their NPPES ZIP, as written to clinician_medicare_sites on ${(applied.match(/^ (\d{4}-\d{2}-\d{2})/) || [])[1] || '2026-12-04'}: ${fmt(offices)}.`,
  `- Clinicians shown at a Medicare address after that apply: ${fmt(num(moved[1]))} (${fmt(num(moved[2]))} with a pin).`, '');

p('## C. NPPES vs Medicare state, by specialty (all specialties in the report)', '',
  'Shares are of the specialty\'s clinicians who are in the Medicare file. "Other state only" excludes the 1.2% whose other-state Medicare address NPPES also lists.', '',
  '| Specialty | In Medicare | Confirmed ZIP | Other ZIP, same state | Other state only |', '|---|---|---|---|---|');
for (const c of rows(ac, '## By specialty').slice(1)) { if (c.length !== 5) break; p(`| ${c.join(' | ')} |`); }
p('');

// ---------- 2. Different-state clinicians with no 2024 billing record ----------
const mb = readFileSync(`${REF}/moved-billing.md`, 'utf8');
const mv = num(mb.match(/Moved clinicians[^:]*: ([\d,]+)/)[1]);
const notFound = num(mb.match(/not found: ([\d,]+)/)[1]);
p('## D. Different-state clinicians with no 2024 provider-level billing record', '',
  `- Clinicians moved to a Medicare address on 2026-11-20 (address_source = 'medicare'): ${fmt(mv)}`,
  `- Not found in Medicare Physician & Other Practitioners by Provider, data year 2024: ${fmt(notFound)} (${pct(notFound, mv)})`,
  `- Source: ${(mb.match(/^Run .*$/m) || [''])[0]}`, '');

// ---------- 3 and 4. The 52 state-level drive-time reports ----------
const DIR = `${REF}/access-e2sfca`;
const files = readdirSync(DIR).filter(f => f.endsWith('-dry-run.md') && !f.includes('transit-pilot')).sort();
const rho = new Map(), ma = new Map(), runs = [];
let focus = 0;
const types = ['Large Metro', 'Metro', 'Micro', 'Rural', 'CEAC'];
for (const f of files) {
  const t = readFileSync(`${DIR}/${f}`, 'utf8');
  const name = t.match(/^# E2SFCA access dry run: (.+)$/m)[1];
  const nf = num(t.match(/in [^:\n]+: ([\d,]+)\s*$/m)[1]);
  runs.push(t.match(/^Run (\d{4}-\d{2}-\d{2})/m)[1]); focus += nf;
  for (const c of rows(t, '## By specialty')) {
    if (c.length > 6 && /^-?[0-9.]+$/.test(c[4]) && /of \d/.test(c[5])) {
      (rho.get(c[0]) || rho.set(c[0], []).get(c[0])).push({ state: name, n: nf, r: Number(c[4]) });
    }
  }
  for (const c of rows(t, '## Travel burden')) {
    const m = c[2] && c[2].match(/^([\d,]+) of ([\d,]+)$/), a = c[3] && c[3].match(/^([\d,]+)/);
    if (!m || !a) continue;
    const k = c[0] + '|' + c[1];
    const o = ma.get(k) || ma.set(k, { over: 0, zips: 0, adults: 0, t: Object.fromEntries(types.map(x => [x, [0, 0]])) }).get(k);
    o.over += num(m[1]); o.zips += num(m[2]); o.adults += num(a[1]);
    types.forEach((ty, i) => { const v = (c[4 + i] || '').match(/^(\d+)\/(\d+)$/); if (v) { o.t[ty][0] += +v[1]; o.t[ty][1] += +v[2]; } });
  }
}
runs.sort();
p('## E. Adults beyond the CMS Medicare Advantage time limit', '',
  `Summed over ${files.length} state-level reports (runs ${runs[0]} to ${runs.at(-1)}); ZIPs evaluated are those whose main county matched the 2026 HSD file.`, '',
  '| Specialty (CMS code) | ZIPs over the limit | ZIPs evaluated | Adults in ZIPs over the limit |', '|---|---|---|---|');
const pick = [['Primary care / family doctor', 'S03'], ['Heart / cardiology', '008'], ['Mental health & counseling: Psychiatry', '029']];
for (const [s, code] of pick) { const o = ma.get(s + '|' + code); p(`| ${s} (${code}) | ${fmt(o.over)} | ${fmt(o.zips)} | ${fmt(o.adults)} |`); }
p('', 'ZIPs over the limit out of ZIPs evaluated, by HSD county type:', '',
  `| County type | ${pick.map(x => x[1]).join(' | ')} |`, '|---|---|---|---|');
for (const ty of types) p(`| ${ty} | ${pick.map(([s, c]) => { const v = ma.get(s + '|' + c).t[ty]; return `${fmt(v[0])} / ${fmt(v[1])}`; }).join(' | ')} |`);
p('');

const neg = [];
p('## F. Spearman rho, drive-time access vs the 10-mile count, across the 52 state-level reports', '',
  `Focus ZIPs across the reports: ${fmt(focus)}. Each state's rho is over its focus ZIPs (a ZIP whose routing still looked implausible after re-anchoring is left out of that state's rho; the n below is the focus count, an upper bound by at most that many ZIPs).`, '',
  '| Specialty | States | Lowest | Highest | Median | ZIP-weighted mean |', '|---|---|---|---|---|---|');
for (const [s, a] of rho) {
  const r = a.map(x => x.r).sort((x, y) => x - y), n = a.reduce((x, y) => x + y.n, 0);
  const lo = a.reduce((x, y) => y.r < x.r ? y : x), hi = a.reduce((x, y) => y.r > x.r ? y : x);
  const med = r.length % 2 ? r[(r.length - 1) / 2] : (r[r.length / 2 - 1] + r[r.length / 2]) / 2;
  p(`| ${s} | ${a.length} | ${f2(lo.r)} (${lo.state}) | ${f2(hi.r)} (${hi.state}) | ${f2(med)} | ${f2(a.reduce((x, y) => x + y.n * y.r, 0) / n)} |`);
  for (const x of a) if (x.r < 0) neg.push({ s, ...x });
}
neg.sort((a, b) => a.r - b.r);
p('', `Negative state-by-specialty cells: ${neg.length}. 95% interval: Fisher z with the Bonett and Wright (2000) standard error (scripts/lib/stats.mjs ciSpearman).`, '',
  '| State | Specialty | rho | ZIPs (n) | 95% CI |', '|---|---|---|---|---|');
for (const x of neg) { const ci = ciSpearman(x.r, x.n); p(`| ${x.state} | ${x.s} | ${f2(x.r)} | ${x.n} | [${f2(ci[0])}, ${f2(ci[1])}] |`); }
p('');

// ---------- 5. Back-test against HPSA ----------
const bt = JSON.parse(readFileSync(`${REF}/backtest-entry-stats.json`, 'utf8')).outcomes;
const ahead = bt.filter(x => x.pqi.diff.lo > 0), behind = bt.filter(x => x.pqi.diff.hi < 0);
const higher = bt.filter(x => x.pqi.rs > x.pqi.rh), adjHigher = bt.filter(x => x.pqi.prs > x.pqi.prh);
const ns = k => [...new Set(bt.map(x => x.pqi[k]))].sort((a, b) => a - b).map(fmt).join(' or ');
p('## G. Outcome back-test: score vs HPSA on preventable hospital stays', '',
  `Specialties tested: ${bt.length}.`, '',
  '| Model | Result | County N |', '|---|---|---|',
  `| Unadjusted, paired bootstrap (500 resamples, seed 1): score ahead (whole 95% interval of the difference above 0) | ${ahead.length} of ${bt.length} | ${ns('n')} |`,
  `| Unadjusted: tied (interval includes 0) | ${bt.length - ahead.length - behind.length} of ${bt.length} | ${ns('n')} |`,
  `| Unadjusted: behind (whole interval below 0) | ${behind.length} of ${bt.length} | ${ns('n')} |`,
  `| Unadjusted, point estimate only: score rho higher than HPSA rho | ${higher.length} of ${bt.length} | ${ns('n')} |`,
  `| Adjusted (partial Spearman for county adults, income, share 65+), point estimate: score partial rho higher than HPSA partial rho | ${adjHigher.length} of ${bt.length} | ${ns('nCtl')} |`, '',
  'No paired interval was computed for the adjusted comparison, so the adjusted line is a count of point estimates, not of significant differences.', '',
  `Ahead: ${ahead.map(x => x.label).join('; ')}.`, '',
  `Behind: ${behind.map(x => x.label).join('; ')}.`, '',
  `Adjusted, not higher: ${bt.filter(x => !(x.pqi.prs > x.pqi.prh)).map(x => `${x.label} (${f2(x.pqi.prs)} vs ${f2(x.pqi.prh)})`).join('; ')}.`, '');

console.log(out.join('\n'));
