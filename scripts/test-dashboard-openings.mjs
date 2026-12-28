// "Biggest opening" on the market dashboard (dashboard-v3.js) follows the same
// rule as /providers, MarketModel.openings, never the top score alone.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const M = createRequire(import.meta.url)('../v2/assets/market-model.js'), W = createRequire(import.meta.url)('../v2/assets/answer-words.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.error('FAIL', m); } };
const src = readFileSync('v2/assets/dashboard-v3.js', 'utf8'), at = src.indexOf('function openingFinding');
const load = MM => new Function('window', 'MarketModel', src.slice(at, src.indexOf('\n}\n', at) + 2) + ';return openingFinding')({ MarketModel: MM }, MM);
const fnSrc = n => { const i = src.indexOf('function ' + n + '('); return src.slice(i, src.indexOf('\n}\n', i) + 3); };
const line = load(M), where = 'this ZIP and its 10 nearest (within 10 mi)';
const sp = (specialty, archetype, score, clinicians = 5) => ({ specialty, archetype, archetype_name: M.ARCHETYPES[archetype].name, score, clinicians });
const crowd = [sp('Cancer care / oncology', 'crowded_premium', 95), sp('Hospice & palliative care', 'safety_net', 94), sp('Dental', 'latent', 93), sp('Eye care', 'balanced', 92),
  sp('Urology', 'saturated', 91), sp('Pharmacy', 'unserved', 90, 0)];
const all = crowd.concat([sp('Chiropractic', 'safety_net', 69), sp('Pediatrics (children)', 'prime', 88)]), before = JSON.stringify(all);

let r = line(all, where);
ok(r[0] === 'good' && r[1] === 'Biggest opening' && r[2] === 'Pediatrics (children) scores 88, possible opening, not tested, in ' + where + '. Next is Chiropractic at 69.', 'a qualifying specialty leads, with its note: ' + r[2]);
ok(!crowd.some(x => r[2].includes(x.specialty)), 'a higher score with the wrong label or a failed back-test is not named');
ok(JSON.stringify(all) === before, 'scores and order are left alone');
r = line([sp('Chiropractic', 'safety_net', 69)], where);
ok(r[0] === 'neutral' && !/not yet tested|Next/.test(r[2]), 'a tested one alone has no note and no list');
r = line(crowd, where);
ok(r[0] === 'neutral' && r[1] === 'No strong openings' && r[2].includes('No specialty qualifies in ' + where), 'none qualify: it says so');
r = line([sp('Dental', 'insufficient', 60)], where);
ok(/Not enough data/.test(r[2]) && r[1] !== 'No strong openings', 'no data is not "no openings"');
ok(/could not be loaded/.test(load(undefined)(all, where)[2]), 'a missing model file says so');
// One rule, two pages: the first name is the first row of /providers.
ok(/MarketModel\.openings\(/.test(readFileSync('v2/register-provider.html', 'utf8')) && /MarketModel\.openings\(M\.specialties\)/.test(fnSrc('rankBody')), 'both pages call MarketModel.openings');
const html = readFileSync('v2/index.html', 'utf8');
ok(html.indexOf('src="assets/market-model.js"') > 0 && html.indexOf('src="assets/market-model.js"') < html.indexOf('src="assets/dashboard-v3.js"'), 'the rule loads before the dashboard');
ok(/'All ' \+ ranked\.length \+ ', by score'/.test(src) && /var ranked = rankSpecs\(M\)/.test(fnSrc('rankBody')), 'the full specialty table is still every specialty by score');

// The answer: a pick, then the practice's own specialty, then the question. No score
// ever leads for a specialty nobody chose (2026-12-28).
const card = (specs, { focus = null, filter = '', own = null } = {}) => new Function('$', 'focusSpec', 'mySpec', fnSrc('pickHeadline') + ';return pickHeadline')(
  () => ({ value: filter }), focus, own && { label: own })({ specialties: specs });
ok(card(all) === null && card([sp('Chiropractic', 'safety_net', 69)].concat(crowd)) === null && card(crowd) === null, 'nothing chosen: no specialty leads, opening or not');
let c = card(all, { focus: 'Cancer care / oncology' });
ok(c.score === 95 && c.archetype_name === 'Crowded premium market', 'a chosen specialty keeps its real score and label');
ok(card(crowd, { filter: 'Dental' }).score === 93, 'so does the map filter');
c = card(all, { own: 'Urology' });
ok(c.score === 91 && c.archetype_name === 'Saturated', "the practice's own specialty keeps its real score and label");
ok(card(all, { own: 'Urology', focus: 'Dental' }).specialty === 'Dental', 'a pick outranks their own');
ok(card(all, { own: 'Nursing' }) === null, 'an own specialty the model does not score leads to the question');
ok(card(all, { own: 'Urology', filter: 'Nursing' }).specialty === 'Urology', 'an unscored filter falls to their own');
ok(/if \(!h\) \{ paintChoose\(p, d, M\); return; \}/.test(fnSrc('paintModel')) && /'What kind of care\?'/.test(fnSrc('paintChoose')) && /askSpec\(d, M, 'answer'\)/.test(fnSrc('paintChoose')) && /rankBody\(d, M, null\)/.test(fnSrc('paintChoose')), 'no pick: the question, the picker and the full table');
// The question itself: every scored specialty in the picker, and the openings as buttons.
{
  const el = (tag, a, ...kids) => ({ tag, a: a || {}, kids: kids.flat(9).filter(k => k != null), addEventListener(n, f) { this[n] = f; } });
  const walk = n => typeof n === 'string' ? [] : [n, ...n.kids.flatMap(walk)], text = n => typeof n === 'string' ? n : n.kids.map(text).join('');
  const picked = [], ask = specs => walk(new Function('el', 'MarketModel', 'window', 'pickInPanel', 'catchWords', fnSrc('openingFinding') + fnSrc('askSpec') + ';return askSpec')(el, M, { MarketModel: M }, l => picked.push(l), () => where)({ zip: '38017' }, { specialties: specs }, 'answer'));
  const six = ['A', 'B', 'C', 'D', 'E', 'F'].map((n, i) => sp(n, 'prime', 90 - i)).concat(crowd), n = ask(six), b = n.filter(x => x.tag === 'button');
  ok(b.map(x => x.kids[0].kids[0]).join('') === 'ABCDE' && n.some(x => x.tag === 'h3' && text(x) === 'The five strongest openings here'), 'five openings at most, strongest first');
  ok(!/\b(9\d|8\d)\b/.test(b.map(text).join(' ')), 'and no score on the buttons');
  b[1].a.onclick(); const sel = n.find(x => x.tag === 'select'); sel.value = 'Dental'; sel.change();
  ok(picked.join() === 'B,Dental' && sel.kids.length === six.length + 1, 'a button or the picker chooses it: ' + picked);
  ok(text({ kids: ask(all).filter(x => x.tag === 'h3') }) === 'The only two openings here' && text(ask([sp('A', 'prime', 80)]).find(x => x.tag === 'h3')) === 'The only opening here', 'fewer than five are said to be all there are');
  const none = ask(crowd);
  ok(!none.some(x => x.tag === 'button') && none.some(x => /No specialty qualifies in ZIP 38017/.test(text(x))), 'none: it says so and offers nothing');
}
// Reports never write about a specialty nobody chose.
{
  const r = src.slice(src.indexOf('// A report is about one specialty'), src.indexOf('go.disabled = !z || !spec.value'));
  ok(r.length > 100 && !/Primary care|pickHeadline/.test(r) && /Choose a specialty first/.test(r) && /if \(!z \|\| !spec\.value\) return;/.test(src), 'Reports ask for a specialty and do not pick one');
}
ok(/var head = M && pickHeadline\(M\);/.test(fnSrc('procCard')) && /head && head\.specialty/.test(fnSrc('procCard')), 'the procedures card follows the same pick');

// The Reports tab's request carries the openings rule, and still fits the
// assistant's 6,000 characters with a full focus and a long code list.
const g = src.slice(src.indexOf("    var brief = 'Write a '"), src.indexOf("    var shown = label + ': '"));
const brief = (focusValue, codes) => new Function('label', 'spec', 'z', 'others', 'kind', 'who', 'codeList', 'focus', 'FOCUS_MAX', g + ';return brief')(
  'Client pitch', { value: 'Cancer care / oncology' }, '38017', [], 'client_pitch', { value: 'x'.repeat(120) }, () => codes, { value: focusValue }, 2000);
const b = brief('', null);
ok(/use only the openings list from get_market_insights for ZIP 38017/.test(b) && /whether Cancer care \/ oncology is on that list/.test(b) && /do not call it an opening/.test(b) && /no specialty qualifies/.test(b) && /not yet tested against hospital data/.test(b), 'reports carry the openings rule');
const long = brief('f'.repeat(2000), { codes: Array(150).fill('99213') });
const cap = +(readFileSync('v2/netlify/functions/market-assistant.js', 'utf8').match(/body\.question\.trim\(\)\.slice\(0, (\d+)\)/) || [])[1];
ok(long.length <= cap, 'the longest report request fits: ' + long.length + ' of ' + cap);
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
