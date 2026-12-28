// The dashboard's one-line search (2026-12-28): how each typed line is read, with no network.
// The scripts load as the page loads them, with no "module" in sight: a list that existed only
// under Node once passed every check here and broke the box in the browser.
// EXAMPLES are read top to bottom: what was typed, then who, the exact types, where, how far,
// and what the page has to say about it. Change a line only when its new reading is better.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.error('FAIL', m, x === undefined ? '' : x); } };
const page = vm.createContext({ console: { log() {}, warn() {}, error() {} } });
vm.runInContext('var window = this, self = this;', page);
for (const f of ['taxonomy-map', 'specialties', 'procedure-finder', 'specialty-words', 'zip-state', 'big-cities', 'places', 'ask-box']) vm.runInContext(readFileSync(`v2/assets/${f}.js`, 'utf8'), page, { filename: f });
const { AskBox, Places, SpecialtyWords, TaxonomyMap } = vm.runInContext('({ AskBox: AskBox, Places: Places, SpecialtyWords: SpecialtyWords, TaxonomyMap: TaxonomyMap })', page);

const read = line => {
  const s = AskBox.split(line), c = s.what ? AskBox.care(s.what) : {}, out = [c.all ? 'everyone' : c.label || '-'];
  if (c.type) out[0] += ` [${c.type}]`;
  out.push(s.place || '-');
  if (s.miles) out.push(s.miles + ' mi'); else if (s.near) out.push('near');
  if (c.read) out.push('read as ' + c.read);
  if (c.unknown) out.push(`? ${c.unknown} > ${(c.close || []).join(', ') || 'nothing close'}`); else if ((c.close || []).length) out.push('or ' + c.close.join(', '));
  const left = s.dropped.concat(c.unused || []); if (left.length) out.push('unused ' + left.join(', '));
  if (s.here) out.push('near me'); if (s.two) out.push('two places'); if (s.either) out.push('place or care');
  const notes = [...s.notes, ...(c.notes || [])]; if (notes.length) out.push(notes.length + ' note');
  return out.join(' | ');
};
const EXAMPLES = readFileSync('scripts/fixtures/ask-box-examples.txt', 'utf8').split('\n').filter(l => l && l[0] !== '#').map(l => l.split(' => '));
if (process.argv.includes('--print')) { for (const [l] of EXAMPLES) console.log(l + ' => ' + read(l)); process.exit(); }
ok(EXAMPLES.length >= 60, 'at least 60 typed examples', EXAMPLES.length);
for (const [line, want] of EXAMPLES) { const got = read(line); ok(got === want, line, `\n  want ${want}\n  got  ${got}`); }

// Every specialty's own name, and every one-word care a patient types, is understood.
for (const s of vm.runInContext('SPECIALTIES', page)) ok(AskBox.care(s[0]).label === s[0], 'its own name: ' + s[0], AskBox.care(s[0]));
for (const [line] of EXAMPLES) {
  const c = AskBox.care(AskBox.split(line).what || 'doctors');
  if (c.unknown) ok(!c.label && !c.codes, 'never a guess beside "not understood": ' + line);
  if (c.codes) ok(c.codes.length && c.codes.every(k => TaxonomyMap.has(k)), 'real codes: ' + line);
}

// Places that need the map service: only an answer that is the place typed.
const f = (type, text, region, extra = {}) => ({ place_type: [type], text, place_name: `${text}, ${region}, United States`, center: [-90, 35], properties: { country_code: 'us', ...(extra.properties || {}) }, context: [{ id: 'region.1', text: region }], ...extra });
const spring = [f('municipality', 'Springfield', 'Illinois'), f('municipality', 'Springfield', 'Missouri')];
ok((AskBox.judge('Springfield', spring).ask || []).length === 2, 'one name in two states is asked about', AskBox.judge('Springfield', spring));
ok(!AskBox.judge('Springfeild', spring).sure, 'a misspelt town is never taken as read');
ok(AskBox.closePlaces('bronkx').some(n => /Bronx/.test(n)), 'Bronx for bronkx');
ok(AskBox.closePlaces('Huoston').some(n => /Houston/.test(n)), 'Houston for Huoston', AskBox.closePlaces('Huoston'));

// "within 5 miles of ..."
const w = q => { const r = Places.within(q); return r && r.miles + ' of ' + r.of; };
ok(w('within 5 miles of Upper East Side') === '5 of Upper East Side', 'the link form of a circle', w('within 5 miles of Upper East Side'));
ok(w('within 1 mile of 38017') === '1 of 38017', 'one mile');
ok(!w('Memphis, TN') && !w('38017') && !w('within reach of Memphis'), 'and nothing else');
const at = [35, -90], grid = [];
for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) grid.push({ zip: String(30000 + (i + 6) * 100 + j), lat: 35 + i * 0.05, lon: -90 + j * 0.06 });
const ring = Places.ringZips(at, 5, grid);
ok(ring[0] === '30600', 'the nearest ZIP first', ring[0]);
ok(grid.filter(z => Places.milesApart(at, [z.lat, z.lon]) <= 8).every(z => ring.includes(z.zip)), 'every ZIP near the edge is asked for');
ok(ring.length < grid.length, 'and not the whole state', ring.length);
ok(Places.centerOf('Gramercy', [f('place', 'Elsewhere', 'New York')]) === null, 'a different place is no center');
ok(Places.centerOf('304 Majestic Trail', [f('address', 'Majestic Trail', 'Tennessee', { address: '99' })]) === null, 'nor a different house');

// The name of the ZIP a big city is scored on.
const rows = o => Object.entries(o).flatMap(([city, n]) => Array.from({ length: n }, () => ({ city }))), called = (zip, o) => Places.zipName(zip, o && rows(o), { 'Houston, TX': '77002 77084' });
ok(called('11373', { ELMHURST: 60, 'NEW YORK': 5 }) === 'Elmhurst, Queens', 'the name most organizations use, with the borough', called('11373', { ELMHURST: 60 }));
ok(called('11208', { BROOKLYN: 90 }) === 'Brooklyn' && called('10013', { 'NEW YORK': 90 }) === 'Manhattan' && called('10453', { BRONX: 9 }) === 'The Bronx', 'a borough by its own name');
ok(called('10007', null) === 'Manhattan' && called('77084', null) === 'Houston', 'and the borough or city before the rows load, or when they do not');
ok(called('91607', { 'VALLEY VILLAGE': 5, 'NORTH HOLLYWOOD': 3, 'N HOLLYWOOD': 2 }) === '', 'no name that over half use: none is guessed');
ok(called('91601', { 'NORTH HOLLYWOOD': 3, 'N HOLLYWOOD': 2, 'LOS ANGELES': 3 }) === 'North Hollywood' && called('63101', { 'ST. LOUIS': 3, 'SAINT LOUIS': 3 }) === 'Saint Louis', 'two spellings are one name');
ok(called('38017', { COLLIERVILLE: 2 }) === '', 'two organizations are too few to tell');
ok(!/localName|geo\(/.test(/function scoredPlace[\s\S]*?\n}/.exec(readFileSync('v2/assets/dashboard-v3.js', 'utf8'))[0]), 'the map service never names a ZIP in an answer');

// The wiring: one box on top, the other three under it, no AI.
const html = readFileSync('v2/index.html', 'utf8'), js = readFileSync('v2/assets/dashboard-ask.js', 'utf8');
ok(html.indexOf('id="ask-in"') > 0 && html.indexOf('id="ask-in"') < html.indexOf('id="addressInput"'), 'the box is above Place');
ok(html.includes('What do you want to see, and where?'), 'and asks its question');
const order = ['procedure-finder', 'specialty-words', 'dashboard-v3', 'ask-box', 'dashboard-ask'].map(x => html.indexOf(`assets/${x}.js`));
ok(order.every((x, i) => x > 0 && (!i || x > order[i - 1])), 'its scripts load after what they use', order);
ok(!/netlify\/functions|innerHTML|ask-market/.test(js), 'no function call and no HTML from typed words');
const ui = readFileSync('v2/assets/dashboard-ui.js', 'utf8'), v3 = readFileSync('v2/assets/dashboard-v3.js', 'utf8');
ok(/window\.ppEveryone = !\(params\.get\('only'\) === '1'/.test(ui), 'a link without only=1 shows everyone again, so Back does too');
ok(/remember: function \(\) \{ if \(loadedQ && location\.hash\.indexOf\('#zip='\) !== 0\)/.test(v3), 'the key switch leaves a care navigator link as it is');
// Real English words are never "corrected" into a word about care (2026-12-28).
for (const word of ['black', 'back', 'bank', 'female', 'white', 'spanish', 'open', 'good', 'bone', 'hand', 'heat', 'kinds', 'brain']) ok(AskBox.spell(word) === word, 'left as typed: ' + word, AskBox.spell(word));
ok(AskBox.spell('docter') === 'doctor' && AskBox.spell('cardiolgist') === 'cardiologist', 'misspellings still are');
for (const s of ['ortho', 'neuro', 'cardio', 'gastro', 'derm', 'peds', 'onc', 'psych', 'uro', 'pulm', 'endo', 'orthopedic', 'hypertension', 'sports']) ok(!AskBox.care(s).codes, 'the whole specialty, or none: ' + s, AskBox.care(s));
ok(AskBox.care('orthopedic nurse').type === 'Orthopedic Registered Nurse', 'and the nurse when one is named', AskBox.care('orthopedic nurse'));
const hood = c => ({ place_type: ['place'], text: 'Upper West Side', place_name: `Upper West Side, ${c}, United States`, properties: { country_code: 'us', place_designation: 'quarter' } });
// Manhattan is all "New York" by mail: the neighborhood people know, where one covers most of the ZIP.
ok(called('10025', { 'NEW YORK': 90 }) === 'Upper West Side' && called('10014', null) === 'West Village' && called('11215', { BROOKLYN: 9 }) === 'Park Slope, Brooklyn', 'a well known neighborhood by its name');
ok(Places.nameZip('10014', 'West Village') === 'West Village (10014)' && Places.nameZip('38039', '') === 'ZIP 38039', 'a ZIP is said as Name (ZIP)');
// A place is shown the way its people write it, whatever was typed.
for (const [typed, want] of [['houston', 'Houston, TX'], ['within 5 miles of collierville tn', 'within 5 miles of Collierville, TN'], ['WITHIN 1 MILE OF 38017', 'within 1 mile of 38017'], ['manhattan', 'Manhattan'], ['nyc', 'New York City'], ['tn', 'Tennessee'], ['tennessee', 'Tennessee'], ['ny', 'New York State'], ['new york', 'New York City'],
  ['shelby county, tn', 'Shelby County, TN'], ['mckinney tx', 'McKinney, TX'], ['winston-salem, nc', 'Winston-Salem, NC'], ["o'fallon, mo", "O'Fallon, MO"], ["coeur d'alene, id", "Coeur d'Alene, ID"], ['DeSoto, TX', 'DeSoto, TX'], ['9150 poplar ave germantown tn 38138', '9150 Poplar Ave Germantown TN 38138'], ['120 nw 5th st, miami, fl', '120 NW 5th St, Miami, FL'], ['38017, 38018', '38017, 38018'], ['truth or consequences, nm', 'Truth or Consequences, NM'], ['', '']]) {
  const got = Places.proper(typed, {'47157': 'Shelby'});
  ok(got === want && Places.proper(got, {'47157': 'Shelby'}) === want, 'proper name of ' + (typed || 'nothing'), got);
}
ok(Places.proper('la grange, tn', {}, [{ text: 'La Grange' }]) === 'La Grange, TN' && Places.proper('lagrange', {}, [{ text: 'LaGrange' }]) === 'LaGrange', 'the map service spells it when it knows it');
// A plain job name is the people in it: physicians for physicians, never the specialty's nurses, dentists or schools.
{ const kinds = w => [...new Set((AskBox.care(w).codes || []).map(c => TaxonomyMap.get(c).grouping))].join('|'), docs = 'Allopathic & Osteopathic Physicians';
  for (const w of ['pediatricians', 'kids doctors', 'cardiologists', 'heart doctors', 'psychiatrists', 'neurologists', 'urologists', 'gynecologists', 'oncologists', 'orthopedists', 'gastroenterologists', 'nephrologists', 'pulmonologists', 'surgeons', 'plastic surgeons', 'radiologists', 'pathologists', 'internists', 'family doctors', 'ENT doctors', 'anesthesiologists', 'emergency physicians', 'neurosurgeons', 'physiatrists'])
    ok(kinds(w) === docs, w + ' are physicians', kinds(w));
  ok(AskBox.care('dermatologists').label === 'Skin / dermatology' && !AskBox.care('dermatologists').codes && TaxonomyMap.codesFor('Skin / dermatology').every(c => TaxonomyMap.get(c).grouping === docs), 'dermatology is all physicians already');
  ok(!AskBox.care('pediatrics').codes && !AskBox.care('cardiology').codes, 'a specialty by its own name stays whole');
  const p = AskBox.care('pediatricians'); ok(p.codes.includes('208000000X') && !p.codes.includes('1223P0221X') && !p.codes.some(c => /^(16|10|36|22)/.test(c)) && p.codes.length === 40 && p.close[0] === 'Pediatric nurse practitioners', 'pediatricians, with the nurse practitioners one press away', p);
  ok(AskBox.care('Pediatric nurse practitioners').codes.join() === '363LP0200X' && AskBox.nameOf(p.codes) === 'Pediatric physicians', 'and that press finds them'); }
ok(AskBox.twins('upper west side', [hood('Buffalo'), hood('Manhattan'), hood('Youngstown')]).join('|') === 'Upper West Side, Manhattan|Upper West Side, Buffalo|Upper West Side, Youngstown', 'a neighborhood in three cities is asked about, the largest first', AskBox.twins('upper west side', [hood('Buffalo'), hood('Manhattan')]));
ok(AskBox.twins('upper west side', [hood('Buffalo'), hood('Manhattan')]).large === 1 && AskBox.twins('upper west side', [hood('Chicago'), hood('Manhattan')]).large === 2, 'one large city is taken and named, two are asked about');
ok(AskBox.twins('upper west side manhattan', [hood('Manhattan'), hood('Buffalo')]).length === 0, 'and not once its city is typed');
ok(AskBox.bigger('midtown memphis') === 'Memphis, TN' && AskBox.bigger('houston medical center') === 'Houston, TX' && !AskBox.bigger('tribeca'), 'the city a longer name holds is offered');
ok(/lead: 'Search all of it instead/.test(js), 'and never searched unasked');
console.log(`ask box: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
