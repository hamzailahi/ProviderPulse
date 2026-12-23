// The page we send physicians to (v2/register-provider.html, /providers): the
// links to it, what it may claim, and a source for every fixed number.
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const I = require('../v2/assets/i18n.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.error('FAIL', m); } };
const read = f => readFileSync(f, 'utf8');
const page = read('v2/register-provider.html'), app = read('v2/app.html');

// Links and the short address.
ok(/from = "\/providers"\s+to = "\/register-provider\.html"\s+status = 200/.test(read('v2/netlify.toml')), '/providers serves the page');
const hdr = app.slice(app.indexOf('<header'), app.indexOf('</header>')), foot = (app.match(/<footer[\s\S]*?<\/footer>/) || [''])[0];
ok(/href="\/providers">For providers</.test(hdr) && /href="\/providers">For providers</.test(foot), 'the patient app links to it in the header and footer');
ok(/class="provbar" href="\/providers"/.test(app), 'phones get the link above the header row');
ok(I.translate('For providers') === 'Para proveedores' && I.translate('Do you run a practice?') !== 'Do you run a practice?', 'both links have Spanish');
ok(/href="\/providers"/.test(read('v2/404.html')) && /href="\/providers#npi=\$\{npi\}"/.test(read('v2/assets/dashboard-map.js')), 'the 404 page and the market map use the short address');

// The claim flow: every sign-up link must open the provider form.
const joins = [...page.matchAll(/href="(\/join[^"]*)"/g)].map(m => m[1]);
ok(joins.length === 2 && joins.every(h => h === '/join?role=provider'), 'sign-up links open the provider form, not the patient one');
ok(/querySelectorAll\('a\[href\^="\/join"\]'\)/.test(page), 'an NPI from the map is carried to those links');
ok(!/(src|href)="assets\//.test(page), 'asset paths are absolute, so /providers and the file name both work');

// Content.
const main = page.slice(page.indexOf('<main'), page.indexOf('</main>')).replace(/<!--[\s\S]*?-->/g, '');
const text = main.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
ok(['Be found by patients', 'See your leads', 'Know your local market'].every(t => text.includes(t)), 'the three benefits');
ok((main.match(/<li>/g) || []).length === 3 && /Claiming is free\./.test(text), 'three steps, and claiming is free');
ok(!/guarantee|\bAI\b|artificial|premium|upgrade|subscri|\bpaid\b|pricing|\$\d|searches up|patients are looking/i.test(text), 'no price, promise, AI or demand claim');
ok(!/—/.test(main), 'no em dash');
const imgs = [...main.matchAll(/<img src="\/([^"]+)" width="(\d+)" height="(\d+)"[^>]*?alt="([^"]+)"/g)];
ok(imgs.length === 3 && (text.match(/Sample data\./g) || []).length === 3, 'three pictures, each labelled sample data');
for (const [, f, w, h, alt] of imgs) {
  const b = existsSync('v2/' + f) ? readFileSync('v2/' + f) : null;
  ok(b && b.readUInt32BE(16) === +w && b.readUInt32BE(20) === +h && alt.length > 40, f + ' exists at the stated size, with a description');
}

// Fixed numbers: only these, and "more than 9 million" must stay true.
const nums = text.match(/\d[\d,.]*\+?/g).map(n => n.replace(/[.,]$/, '')).sort();
ok(nums.join() === ['10', '30', '7', '9'].join(), 'no unsourced number in the text: ' + nums.join());
const counted = /covering ([\d,]+) listings/.exec(read('supabase/reference/listing-counts.md'));
ok(counted && +counted[1].replace(/,/g, '') > 9e6, 'the last full count is more than 9 million');
ok(!/m\.hpsa_score/.test(page), 'the state median shortage score is not shown as an area figure');
ok(/listings here not claimed yet/.test(page) && !/no hours or insurance on file/.test(page), 'unclaimed is not reported as missing hours');
ok(!/individual physicians/.test(page), 'clinicians of every kind are not called physicians');
const areaText = new Function(page.slice(page.indexOf('function areaText'), page.indexOf('const SPECIALTY_ROWS')) + ';return areaText')();
ok(areaText({ radius_miles: 25, furthest_miles: 9.8, zip_count: 18 }, '38017') === ' in 38017 and 17 nearby ZIPs (up to 9.8 miles away)' &&
  areaText({ radius_miles: 25, furthest_miles: 0, zip_count: 1 }, '38017') === ' in 38017 alone' && areaText(null, '38017') === '', 'the openings give the real reach');
ok(!/\.radius_miles/.test(page), 'the 25-mile cap is never printed as the area');

// Strongest openings: only labels that need high need AND thin supply, nothing
// the back-test went against, scores untouched, and a plain line when none do.
const M = require('../v2/assets/market-model.js');
const from = page.indexOf('const escAttr'), script = page.slice(from, page.indexOf('async function claimedInZip'));
const box = new Function('window', 'MarketModel', script + ';return specialtyHtml')({ MarketModel: M }, M);
const sp = (specialty, archetype, score, clinicians = 5) => ({ specialty, archetype, archetype_name: M.ARCHETYPES[archetype].name, score, clinicians });
const area = { zip_count: 11, furthest_miles: 10 };
const mixed = [sp('Cancer care / oncology', 'crowded_premium', 95), sp('Urgent care & emergency', 'prime', 95), sp('Arthritis / rheumatology', 'prime', 94), sp('Hospice & palliative care', 'safety_net', 93),
  sp('Dental', 'latent', 92), sp('Eye care', 'balanced', 91), sp('Urology', 'saturated', 90), sp('Pharmacy', 'unserved', 89, 0), sp('Pediatrics (children)', 'prime', 88), sp('Chiropractic', 'safety_net', 70)];
const before = JSON.stringify(mixed), html = box({ specialties: mixed }, area, '38017');
const names = [...html.matchAll(/spec-name">([^<]+?)(?: <small>|<)/g)].map(m => m[1]);
ok(names.join('|') === 'Pediatrics (children)|Chiropractic', 'only prime and safety-net labels the back-test did not go against: ' + names.join('|'));
ok(/Possible opening, not tested · 88/.test(html) && JSON.stringify(mixed) === before, 'scores are shown as they were');
ok(/Pediatrics \(children\) <small>\(score not yet tested/.test(html) && !/Chiropractic <small>/.test(html), 'an untested specialty says so');
ok(/1 of 10 specialties have no listing/.test(html), 'unserved specialties are still counted');
const empty = box({ specialties: mixed.slice(0, 8) }, area, '59601');
ok(/No strong openings in 59601 and 10 nearby ZIPs/.test(empty) && !/spec-row/.test(empty) && !/Strongest/.test(empty), 'none qualify: it says so');
ok(/Not enough data/.test(box({ specialties: [sp('Dental', 'insufficient', 60)] }, area, '1')), 'no data is not "no openings"');
ok(Object.keys(M.UNVALIDATED).every(l => !M.openings([sp(l, 'prime', 99)]).length), 'no unsupported specialty can appear');
ok(page.indexOf('/assets/market-model.js') > 0 && page.indexOf('/assets/market-model.js') < from, 'the rule is loaded before it is used');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
