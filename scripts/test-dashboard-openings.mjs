// "Biggest opening" on the market dashboard (dashboard-v3.js) follows the same
// rule as /providers, MarketModel.openings, never the top score alone.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const M = createRequire(import.meta.url)('../v2/assets/market-model.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.error('FAIL', m); } };
const src = readFileSync('v2/assets/dashboard-v3.js', 'utf8'), at = src.indexOf('function openingFinding');
const load = MM => new Function('window', 'MarketModel', src.slice(at, src.indexOf('\n}\n', at) + 2) + ';return openingFinding')({ MarketModel: MM }, MM);
const line = load(M), where = 'this ZIP and its 10 nearest (within 10 mi)';
const sp = (specialty, archetype, score, clinicians = 5) => ({ specialty, archetype, archetype_name: M.ARCHETYPES[archetype].name, score, clinicians });
const crowd = [sp('Cancer care / oncology', 'crowded_premium', 95), sp('Hospice & palliative care', 'safety_net', 94), sp('Dental', 'latent', 93), sp('Eye care', 'balanced', 92),
  sp('Urology', 'saturated', 91), sp('Pharmacy', 'unserved', 90, 0)];
const all = crowd.concat([sp('Chiropractic', 'safety_net', 69), sp('Pediatrics (children)', 'prime', 88)]), before = JSON.stringify(all);

let r = line(all, where);
ok(r[0] === 'good' && r[1] === 'Biggest opening' && r[2] === 'Pediatrics (children) scores 88, prime expansion (score not yet tested against hospital data), in ' + where + '. Next is Chiropractic at 69.', 'a qualifying specialty leads, with its note: ' + r[2]);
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
ok(/MarketModel\.openings\(/.test(readFileSync('v2/register-provider.html', 'utf8')) && /F\.push\(openingFinding\(M\.specialties/.test(src), 'both pages call MarketModel.openings');
const html = readFileSync('v2/index.html', 'utf8');
ok(html.indexOf('src="assets/market-model.js"') > 0 && html.indexOf('src="assets/market-model.js"') < html.indexOf('src="assets/dashboard-v3.js"'), 'the rule loads before the dashboard');
ok(/Opportunities by specialty/.test(src) && /var ranked = rankSpecs\(M\);/.test(src), 'the full specialty table is still every specialty by score');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
