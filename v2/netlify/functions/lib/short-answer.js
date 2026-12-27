// lib/short-answer.js (2026-12-27, the user's choice)
// "Why is primary care 'Few clinicians, less need' in 38017?" was answered in its
// first paragraph and then ran on for five more parts. A question like that now gets
// two or three sentences, with the detail in a closed "Show the figures" section
// built here from the score already loaded, so it adds no model call and no wait.
//
//   isShort(question)        one specialty's reading in one place, nothing else asked
//   shorten(text)            the first two or three sentences, should a reply run on
//   figures(insights)        the section: groups of [label, value], from the result of
//                            get_market_insights, never from the model's words
// Pure and dependency-free. market-assistant.js checks every figure in both.
'use strict';
const SPECS = require('../../../assets/specialties.js').map(s => s[0]);

// Asking for detail, a comparison, a document, a list, an action or another subject.
const FULL = /\b(report|memo|one[- ]?pager|pitch|summar\w*|brief\w*|document|write|draft|compar\w*|versus|vs|differ\w*|better|worse|than|detail\w*|depth|full\w*|break ?down|everything|every|all|each|both|list\w*|table|rank\w*|which|where|who|top|best|specialties|openings|opportunit\w*|more|longer|steps?|walk me|figures|numbers|data|factors?|what if|if i|scenario|show|zoom|switch|find|name|codes?|cpt|procedures?|bill\w*|pay|pays|paid|reimburs\w*|demographics?|income|insurance|population|health of|history|trends?|how many)\b/i;
const ASKS = /\b(why|how come|reason|explain|what makes|what does|what do|what is|what's|is|are|should|does|do|can)\b/i;

function isShort(question) {
  let q = String(question || '');
  if (q.length > 300 || /\n\s*\S/.test(q)) return false;
  if (new Set(q.match(/\b\d{5}\b/g) || []).size > 1) return false;
  const lower = q.toLowerCase(), named = SPECS.filter(s => lower.includes(s.toLowerCase()));
  if (named.length > 1) return false;
  // A label in quotes and a specialty's own name are not what is being asked for.
  q = q.replace(/["\u201c][^"\u201d]*["\u201d]/g, ' ');
  named.forEach(s => { const i = q.toLowerCase().indexOf(s.toLowerCase()); if (i >= 0) q = q.slice(0, i) + ' ' + q.slice(i + s.length); });
  return ASKS.test(q) && !FULL.test(q);
}

const ABBR = /(?:\b(?:vs|dr|mr|mrs|ms|st|no|approx|inc|e\.g|i\.e)|\b[A-Z](?:\.[A-Z])*)\.$/i;
function sentences(par) {
  const out = []; let from = 0; const re = /[.!?]["'\u201d\u2019)*]*\s+(?=["'\u201c(*]*[A-Z0-9])/g; let m;
  while ((m = re.exec(par)) !== null) {
    const s = par.slice(from, m.index + 1);
    if (par[m.index] === '.' && ABBR.test(s)) continue;
    out.push(par.slice(from, m.index + m[0].length).trim()); from = m.index + m[0].length;
  }
  if (par.slice(from).trim()) out.push(par.slice(from).trim());
  return out;
}

const NOT_PROSE = /^\s*(#{1,4}\s|\||[-*]\s|\d+[.)]\s)/;
const MAX = 3;
// The opening prose: one paragraph, or more when the first is a single sentence, and
// never past three sentences. A lead that only introduces a list is left whole.
function shorten(text) {
  const full = String(text || '').trim(), out = [];
  for (const block of full.replace(/\r/g, '').split(/\n\s*\n/)) {
    const lines = block.split('\n'); let par = [];
    if (!out.length) while (lines.length && /^\s*#{1,4}\s/.test(lines[0])) lines.shift();
    while (lines.length && !NOT_PROSE.test(lines[0])) par.push(lines.shift().trim());
    par = par.join(' ').trim();
    if (!par && !lines.length) continue;
    if (/:\**$/.test(par) || (!par && !out.length)) { if (!out.length) return full; break; }
    out.push(...sentences(par));
    if (out.length > 1 || lines.length) break;
  }
  return out.length ? out.slice(0, MAX).join(' ') : full;
}

const num = v => (typeof v === 'number' && isFinite(v) ? v : null);
const fmt = n => Number(n).toLocaleString('en-US');
const cap = s => String(s).charAt(0).toUpperCase() + String(s).slice(1);

function figures(r) {
  const x = r && r.specialty_detail;
  if (!x || !r.zip) return null;
  const f = x.factors || {}, e = x.evidence || {}, w = x.weights || {}, st = r.state ? 'ZIPs in ' + r.state : 'ZIPs in the state';
  const groups = [], sources = [];
  const counted = k => (w[k] === 0 ? '. It helps decide the result but is not counted in the score' : '');
  const add = (title, rows, src) => { const have = rows.filter(Boolean); if (have.length) { groups.push({ title, rows: have }); src.forEach(s => { if (!sources.includes(s)) sources.push(s); }); } };

  add('The score', [['Result', x.archetype], num(x.score) == null ? null : ['Score', x.score + ' of 100']], []);

  const parts = ((e.need || {}).parts || []).filter(p => num(p.percentile) != null).slice().sort((a, b) => b.percentile - a.percentile);
  add('Health need in ' + r.zip, [num(f.need) == null ? ['Need', 'Not measured, so it is left out'] : ['Average ranking', f.need + ' of 100' + counted('need')]]
    .concat(parts.map(p => [cap(p.measure), (num(p.value_pct) == null ? '' : p.value_pct + '% of adults, ') + 'higher than ' + Math.round(p.percentile) + '% of ' + (p.compared_with === 'ZIPs across the US' ? 'US ZIPs' : p.compared_with)])),
  (parts.some(p => num(p.value_pct) != null) ? ['cdc_places'] : []).concat(parts.some(p => num(p.value_pct) == null) ? ['census_acs'] : []));

  const a = e.access || {}, c = r.catchment || {}, n = num(x.clinicians_in_catchment), drive = num(a.drive_minutes);
  add('Clinicians nearby', [
    n == null ? null : ['Listed', (n === 0 ? 'None' : (c.counts_truncated ? 'At least ' : '') + fmt(n)) + (c.description ? ' in ' + c.description : '')],
    n === 0 || num(a.adjusted_rate_per_1k_adults) == null ? null : ['Adjusted rate', a.adjusted_rate_per_1k_adults + ' per 1,000 adults' + (drive == null ? '' : ' within about ' + drive + ' minutes by car')],
    num(a.national_rate_per_1k_adults) == null ? null : ['US rate', a.national_rate_per_1k_adults + ' per 1,000 adults'],
    num(f.access) == null ? ['Supply', 'Not compared, so it is left out'] : ['Shortage ranking', f.access + ' of 100, where higher means fewer clinicians' + counted('access')]
  ], ['nppes'].concat(drive == null ? [] : ['drive_time'], num(a.national_rate_per_1k_adults) == null ? [] : ['benchmarks']));

  const p = e.pay || {}, mx = p.payer_mix, inc = p.income_detail || {};
  add('Ability to pay in ' + r.zip, [
    num(f.pay) == null ? ['Ability to pay', 'Not measured, so it is left out'] : ['Average ranking', f.pay + ' of 100 among ' + st + counted('pay')],
    mx && [mx.commercial_pct, mx.medicare_pct, mx.medicaid_pct, mx.uninsured_pct].every(v => num(v) != null)
      ? ['Coverage', `${mx.commercial_pct}% commercial, ${mx.medicare_pct}% Medicare, ${mx.medicaid_pct}% Medicaid, ${mx.uninsured_pct}% uninsured. Some people have more than one`] : null,
    num(inc.median_household_income) == null ? null : ['Median household income', inc.median_household_income > 250000 ? 'Over $250,000' : '$' + fmt(inc.median_household_income)]
  ], num(f.pay) == null ? [] : ['census_acs']);

  add('How sure', [x.confidence ? ['Confidence in the data', cap(x.confidence)] : null, x.back_test_detail ? ['Past record', x.back_test_detail] : null]
    .concat([...new Set(x.caveats || [])].filter(t => t && t !== x.back_test_detail).map(t => ['Caution', String(t)])), []);
  return { zip: r.zip, specialty: x.specialty, groups, sources };
}

module.exports = { isShort, shorten, sentences, figures };
