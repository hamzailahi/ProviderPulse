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

// The verdict card: a pick, then the practice's own specialty, then the first
// opening, then nothing. Never the top score.
const card = (specs, { focus = null, filter = '', own = null } = {}) => {
  const f = new Function('window', 'MarketModel', '$', 'focusSpec', 'mySpec', ['pickHeadline', 'autoOpening', 'autoPickNote'].map(fnSrc).join('') + ';return M => { const h = pickHeadline(M); return { h, note: h && autoPickNote(M, h) }; }')(
    { MarketModel: M }, M, () => ({ value: filter }), focus, own && { label: own });
  return f({ specialties: specs });
};
let c = card(all);
ok(c.h.specialty === 'Pediatrics (children)' && c.h.score === 88 && /No specialty chosen: showing the strongest opening/.test(c.note) && /not tested yet/.test(W.result(c.h).head), 'nothing chosen: the first opening, and the headline says it is untested');
c = card([sp('Chiropractic', 'safety_net', 69)].concat(crowd));
ok(c.h.specialty === 'Chiropractic' && /strongest opening/.test(c.note) && !/not tested/.test(W.result(c.h).head), 'a tested opening is not called untested');
ok(card(crowd).h === null, 'nothing qualifies: no specialty, not the top score');
c = card(all, { focus: 'Cancer care / oncology' });
ok(c.h.score === 95 && c.h.archetype_name === 'Crowded premium market' && c.note === null, 'a chosen specialty keeps its real score and label');
ok(card(crowd, { filter: 'Dental' }).h.score === 93, 'so does the map filter');
c = card(all, { own: 'Urology' });
ok(c.h.score === 91 && c.h.archetype_name === 'Saturated' && c.note === null, "the practice's own specialty keeps its real score and label");
ok(card(all, { own: 'Urology', focus: 'Dental' }).h.specialty === 'Dental', 'a pick outranks their own');
ok(card(all, { own: 'Nursing' }).h.specialty === 'Pediatrics (children)', 'an own specialty the model does not score falls to the first opening');
ok(card(all, { own: 'Urology', filter: 'Nursing' }).h.specialty === 'Urology', 'an unscored filter falls to their own');
ok(/if \(!h\) \{ paintNoOpening\(p, d, M\); return; \}/.test(fnSrc('paintModel')) && /onclick: chooseSpec \}, 'Choose a specialty'/.test(fnSrc('paintNoOpening')) && /openingFinding\(/.test(fnSrc('paintNoOpening')) && /rankBody\(d, M, null\)/.test(fnSrc('paintNoOpening')), 'no pick: the message, the picker and the full table');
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
