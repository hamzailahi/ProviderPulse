#!/usr/bin/env node
// Short answers in Ask (2026-12-27): which questions get two or three sentences, how a
// reply that runs on is cut, and the closed section of figures under it. A fake Claude
// client, the real 38017 score as saved by get_market_insights, no network.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url), read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
process.env.SUPABASE_URL = 'https://db.test'; process.env.SUPABASE_ANON_KEY = 'anon'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'svc'; process.env.ANTHROPIC_API_KEY = 'test';
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.error('FAIL', m, x === undefined ? '' : JSON.stringify(x).slice(0, 600)); } };
const S = require('../v2/netlify/functions/lib/short-answer.js');
const Q = 'Why is primary care / family doctor "Few clinicians, less need" in 38017?';

// ---- which questions --------------------------------------------------------------
for (const q of [Q, 'Why is dental "Already crowded" in 38138?', 'Is this a good place for a dermatology practice?', 'What does "Few clinicians, less need" mean here?', 'why is the score so high', 'What does the primary care / family doctor market look like in 38017?', 'Why is it "Possible opening, not tested"?', 'Why is it a "Strong opening"?'])
  ok(S.isShort(q), 'short: ' + q);
for (const q of ['Write a one-pager on opening a primary care practice near 38017', 'Compare 38017 and 38138 for dermatology', 'Why is 38017 weaker than 38138 for dermatology?', 'Why does 38017 differ from 38138?', 'Which specialties have the biggest opening around 38017?', 'Show me dental providers within 10 miles of 38017',
  'Explain in detail why primary care is crowded in 38017', 'Give me the full breakdown of why this scored 60', 'What are the top procedures billed here?', 'What does Medicare pay for 45380?', 'Why is dental crowded, and list every ZIP', 'What if I open here?', 'How many cardiologists are in Tennessee?', 'Tell me more', 'Can you write a report on why this is an opening?', 'Is dental better than eye care here?', 'Why? ' + 'x'.repeat(400), 'thanks', ''])
  ok(!S.isShort(q), 'full: ' + q.slice(0, 60));

// ---- cutting a reply that runs on --------------------------------------------------
const LEAD = 'Primary care in 38017 reads "Few clinicians, less need" because supply is thin but need is about average. The area has an adjusted 2.41 clinicians per 1,000 adults vs. 4.31 nationally, while need averages 43 of 100.';
const LONG = LEAD + '\n\n## What drives it\n\n- **Need:** high blood pressure 38.6%\n- **Supply:** 1,336 listed\n\n## Ability to pay\n\n81% commercial cover.\n\n## Confidence\n\nHigh.\n\n## What to do\n\nTest demand first.\n\nWant a one-pager?';
ok(S.shorten(LONG) === LEAD, 'a six-part reply is cut to the paragraph that answered it', S.shorten(LONG));
ok(S.sentences(LEAD).length === 2, '"vs. 4.31" and "2.41" do not end a sentence', S.sentences(LEAD));
ok(S.shorten('One is 1. Two is 2. Three is 3. Four is 4. Five is 5.') === 'One is 1. Two is 2. Three is 3.', 'never more than three sentences');
ok(S.shorten('Supply is thin.\n\nNeed is average, at 43 of 100.\n\nThird paragraph.') === 'Supply is thin. Need is average, at 43 of 100.', 'a one-sentence opening takes the next one with it');
ok(S.shorten('## Short answer\nSupply is thin. Need is average.\n\nMore.') === 'Supply is thin. Need is average.', 'a heading in front is dropped');
ok(S.shorten('Supply is thin. Need is average.\n- a\n- b') === 'Supply is thin. Need is average.', 'a list straight after is dropped');
const intro = 'Two things decide it:\n\n- thin supply\n- average need';
ok(S.shorten(intro) === intro, 'a line that only introduces a list is never left hanging');
ok(S.shorten(LEAD) === LEAD && S.shorten('') === '', 'a short reply is left alone');
ok(S.sentences('St. Francis is in the U.S. Census file. It is near.').length === 2, 'abbreviations do not end a sentence', S.sentences('St. Francis is in the U.S. Census file. It is near.'));

// ---- the section -------------------------------------------------------------------
const INS = JSON.parse(read('scripts/fixtures/insights-38017.json'));
const f = S.figures(INS), row = (g, k) => ((f.groups.find(x => x.title.startsWith(g)) || { rows: [] }).rows.find(r => r[0] === k) || [])[1];
ok(row('The score', 'Score') === '60 of 100' && row('The score', 'Result') === 'Few clinicians, less need', 'score and result', f.groups[0]);
ok(row('Health need', 'High blood pressure') === '38.6% of adults, higher than 57% of US ZIPs' && row('Health need', 'Share of residents 65+') === 'higher than 33% of ZIPs in TN', 'each need figure names what it is compared with', f.groups[1]);
ok(row('Clinicians', 'Listed') === '1,336 in 38017 and its 10 nearest ZIPs (within 10 miles)' && row('Clinicians', 'Adjusted rate') === '2.41 per 1,000 adults within about 30 minutes by car' && row('Clinicians', 'US rate') === '4.31 per 1,000 adults', 'the count and the adjusted rate stay apart', f.groups[2]);
ok(row('Ability', 'Median household income') === '$138,677' && /^81% commercial, 15% Medicare, 4% Medicaid, 6% uninsured/.test(row('Ability', 'Coverage')), 'coverage and income', f.groups[3]);
ok(f.sources.join() === 'cdc_places,census_acs,nppes,drive_time,benchmarks', 'sources for the dated line', f.sources);
const gap = structuredClone(INS); Object.assign(gap.specialty_detail.factors, { need: null, access: null, pay: null }); gap.specialty_detail.evidence = {}; gap.specialty_detail.score = null; gap.specialty_detail.clinicians_in_catchment = null;
const g = JSON.stringify(S.figures(gap).groups);
ok((g.match(/left out/g) || []).length === 3 && !/null|NaN|undefined|"0/.test(g), 'a missing figure says so, never 0 or null', g);
const none = structuredClone(INS); none.specialty_detail.clinicians_in_catchment = 0;
ok(/"Listed","None in 38017/.test(JSON.stringify(S.figures(none))) && !/Adjusted rate/.test(JSON.stringify(S.figures(none))), 'none listed reads as none, with no rate');
ok(S.figures({ zip: '38017', available: false }) === null && S.figures(null) === null, 'no score, no section');

// ---- through the assistant ----------------------------------------------------------
const isProvider = u => /provider_profiles/.test(u);
globalThis.fetch = async u => ({ ok: true, status: 200, json: async () => String(u).endsWith('/auth/v1/user') ? { id: '11111111-1111-1111-1111-111111111111', email: 'dr@example.com' } : isProvider(String(u)) ? [{ id: 'x' }] : [] });
const fn = require('../v2/netlify/functions/market-assistant.js'), I = fn._internals;
fn._setTraceSink(() => {});
const RAW = JSON.parse(read('scripts/fixtures/score-38017.json'));
require('../v2/netlify/functions/market-score.js').handler = async e => ({ statusCode: 200, body: JSON.stringify({ ...RAW, zip: e.queryStringParameters.zip }) });
const CTX = { zip: '38017', specialty: 'Primary care / family doctor' };
const say = t => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: t }] }), use = (id, name, input) => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id, name, input }] });
const ask = async (question, script, messages, context) => {
  const calls = []; fn._setClient({ beta: { messages: { create: async p => { calls.push(structuredClone(p)); return script.shift(); } } } });
  const r = JSON.parse((await fn.handler({ httpMethod: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify({ question, messages, context: context || CTX }) })).body);
  return { ...r, calls };
};
let r = await ask(Q, [say(LONG)]);
ok(r.reply === LEAD && S.sentences(r.reply).length <= 3, 'the reply is two or three sentences', r.reply);
ok(r.calls.length === 1, 'and the section costs no extra AI call', r.calls.length);
ok(/^reply: short$/m.test(r.calls[0].messages[0].content[0].text) && /says "reply: short"/.test(I.SYSTEM), 'the assistant is told to be short');
ok(r.figures && r.figures.zip === '38017' && r.figures.groups.length === 5 && r.figures.checked > 20 && r.figures.left_out === 0, 'the section comes with it, every figure traced', r.figures);
ok(r.verification.checked > 0 && !r.verification.unverified.length, 'the answer is still checked', r.verification);
ok(JSON.stringify(r.messages).includes('What drives it'), 'the conversation sent back is unchanged, as the API needs');
const again = await ask('Why is the score 60?', [say('It scores 60 of 100 because pay is strong. Need is average at 43.')], r.messages);
ok(again.figures && again.figures.groups.length === 5, 'a second question reuses the score already in the chat');
r = await ask(Q, [say('It scores 97.4 of 100. Need is thin.'), say(LEAD)]);
ok(r.calls.length === 2 && r.verification.repaired && r.reply === LEAD, 'an untraced figure is still sent back once');
r = await ask('Why is dental crowded in 38138?', [use('t1', 'get_market_insights', { zip: '38138', specialty: 'Primary care / family doctor' }), say(LEAD.replace('38017', '38138'))]);
ok(r.figures && r.figures.zip === '38138', 'a place looked up for the question is the one shown', r.figures && r.figures.zip);
r = await ask('Why is dental crowded here?', [say('Dental is crowded. Need is average.')]);
ok(r.figures === undefined, 'a specialty the loaded score is not about gets no section for the wrong one');
r = await ask('Why is it crowded in 38138?', [say('It is crowded. Need is average.')]);
ok(r.figures === undefined, 'nor does another ZIP');
for (const q of ['Give me the full breakdown for primary care here', 'Compare 38017 and 38138', 'Write a report on this market']) {
  r = await ask(q, [say(LONG)]);
  ok(r.reply === LONG && r.figures === undefined && !/^reply: short$/m.test(r.calls[0].messages[0].content[0].text), 'left whole: ' + q);
}
r = await ask(Q, [use('t2', 'query_database', {}), say(LONG)]);
ok(r.reply === LONG && r.figures === undefined, 'a question that needed another lookup is left whole');
{ // a row that does not trace never shows
  const q = { role: 'user', content: [{ type: 'text', text: I.contextBlock(CTX, true) }, { type: 'text', text: '<market_data x>\n' + JSON.stringify(INS) + '\n</market_data>' }, { type: 'text', text: Q }] };
  const real = S.figures(INS), all = I.figuresUnder([q]);
  ok(all.groups.flatMap(x => x.rows).length === real.groups.flatMap(x => x.rows).length, 'every row of the real 38017 score traces');
  const lib = require('../v2/netlify/functions/lib/answer-check.js');
  ok(real.groups.flatMap(x => x.rows).every(x => !lib.verifyText(x.join(': '), [JSON.stringify(INS)], []).unverified.length), 'and to the score itself, not to the instructions');
  ok(lib.verifyText('Listed: 1,999 in 38017', [JSON.stringify(INS)], []).unverified.length === 1, 'the check would catch a wrong one');
}

// ---- on the page -------------------------------------------------------------------
const page = read('v2/assets/dashboard-v3.js'), cut = page.slice(page.indexOf('  function figuresFold(m) {'), page.indexOf('  // Markdown subset: headings,'));
ok(/el\('details', \{ class: 'as-figs' \}, el\('summary', \{\}, 'Show the figures'\)/.test(cut) && !/open: /.test(cut) && !/innerHTML/.test(cut), 'closed by default, named "Show the figures", text only');
ok(/sourceLine\(f\.sources\)/.test(cut), 'with its sources and their dates');
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
