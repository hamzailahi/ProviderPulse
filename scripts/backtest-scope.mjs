// Which live weights rest on county preventable hospital stays (2026-12-17,
// the user's go-ahead after an evidence brief: that outcome speaks to
// primary care, not to most specialties). Reads market-model.js's tables
// only and writes supabase/reference/access-tiers/backtest-scope.md: what the
// weights are today, and what a primary-care-only rule would make them.
// Changes nothing live.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../v2/assets/market-model.js');
const { SCORED } = require('../v2/assets/specialties.js');
const PRIMARY = 'Primary care / family doctor';
const U = M.UNVALIDATED, un = l => (U instanceof Set ? U.has(l) : Array.isArray(U) ? U.includes(l) : !!(U && U[l]));
const w = v => (v === 1 ? 'full' : v === 0.5 ? 'half' : v === 0 ? 'none' : String(v));
const rows = SCORED.map(([l]) => {
  const acc = M.ACCESS_SHARE[l] ?? 1, need = M.NEED_SHARE[l] ?? 1, pay = M.PAY_SHARE[l] ?? 1, ev = M.EVIDENCE[l] || null;
  const primary = l === PRIMARY;
  return { l, acc, need, pay, ev, un: un(l), primary,
    accAfter: primary ? acc : 1, needAfter: primary ? need : 1, unAfter: primary ? un(l) : false };
});
const changed = rows.filter(r => r.acc !== r.accAfter || r.need !== r.needAfter || r.un !== r.unAfter);
const lines = [
  '# Back-test scope: which live weights rest on preventable hospital stays', '',
  `Written ${new Date().toISOString().slice(0, 10)} by scripts/backtest-scope.mjs from the tables in v2/assets/market-model.js. Nothing live changed.`, '',
  'Today each specialty\'s **access** and **need** weights are set by how well that part alone tracked county preventable hospital stays in the national back-test (rho 0.15+ full, 0.05 to 0.15 half, under 0.05 none), and a specialty whose combined score ran under 0.10 is marked unvalidated (a caveat and lower confidence). **Pay** weights come from a different test (new clinicians setting up) and are not affected here.', '',
  'The evidence brief of 2026-12-17 points out that preventable hospital stays are mostly a primary care outcome. Using them to switch off access for cardiology or neurology treats "this outcome does not measure it" as "it does not matter". Under a primary-care-only rule, every other specialty would be **not outcome-tested**: full weights, as the model already does for any specialty with no test, and no unvalidated caveat. Primary care keeps its tested weights until the two-cut-off back-test says otherwise.', '',
  `- Specialties scored: ${rows.length}`,
  `- Access weight today: ${rows.filter(r => r.acc === 1).length} full, ${rows.filter(r => r.acc === 0.5).length} half, ${rows.filter(r => r.acc === 0).length} none`,
  `- Need weight today: ${rows.filter(r => r.need === 1).length} full, ${rows.filter(r => r.need === 0.5).length} half, ${rows.filter(r => r.need === 0).length} none`,
  `- Marked unvalidated today: ${rows.filter(r => r.un).length}`,
  `- Would change under the primary-care-only rule: ${changed.length}`,
  `- Primary care today: access ${w(rows.find(r => r.primary).acc)}, need ${w(rows.find(r => r.primary).need)}. Its access weight is the open question the Tennessee back-test speaks to.`, '',
  '| Specialty | Access today | Access, primary-care-only rule | Need today | Need, rule | Unvalidated today | Unvalidated, rule | Back-test row today (counties, score rho, HPSA rho, verdict) |',
  '|---|---|---|---|---|---|---|---|',
  ...rows.map(r => `| ${r.l} | ${w(r.acc)} | ${w(r.accAfter)} | ${w(r.need)} | ${w(r.needAfter)} | ${r.un ? 'yes' : ''} | ${r.unAfter ? 'yes' : ''} | ${r.ev ? r.ev.join(', ') : 'none'} |`),
  '',
  '## Reading this', '',
  '- Restoring a weight is not proof it helps; it removes a penalty that rested on an outcome that does not measure the specialty. Insights would say "not outcome-tested" for these specialties instead of quoting a preventable-stays correlation.',
  '- The stronger fix is a matching outcome per specialty (for example late-stage cancer diagnosis for oncology, or observed patient flows from Medicare claims), which needs data we do not hold yet.',
  '- Adopting the rule is a separate decision; nothing here changes the live score.', ''
];
writeFileSync('supabase/reference/access-tiers/backtest-scope.md', lines.join('\n'));
console.log(`${changed.length} of ${rows.length} specialties would change`);
