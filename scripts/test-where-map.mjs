// The dashboard's one map, its colors by result, the nearby ZIP list and Map
// options (2026-12-23, step 8 of docs/dashboard-rework.md).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../v2/assets/market-model.js'), R = require('../v2/assets/map-results.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.error('FAIL', m, x === undefined ? '' : JSON.stringify(x)); } };
const read = f => readFileSync('v2/' + f, 'utf8');
const html = read('index.html'), css = read('assets/dashboard-places.css') + read('assets/dashboard.css') + read('assets/dashboard-v3.css');
const parts = ['core', 'map', 'zips', 'health', 'acs', 'ui', 'procedures', 'ai', 'v3', 'where'].map(n => read('assets/dashboard-' + n + '.js')), all = parts.join('\n');
const [core, mp, , health, , ui] = parts, v3 = parts[8], where = parts[9];
const fnSrc = (src, n) => { const i = src.search(new RegExp('^( *)function ' + n + '\\(', 'm')), pad = src.slice(i).match(/^ */)[0]; return src.slice(i, src.indexOf('\n' + pad + '}\n', i) + pad.length + 2); };

// ---- color follows the result in words, never the score --------------------
const row = (specialty, archetype, o) => Object.assign({ specialty, archetype, score: 60, clinicians: archetype === 'unserved' ? 0 : 4 }, o);
const specs = [...new Set(Object.keys(M.EVIDENCE).concat(Object.keys(M.UNVALIDATED), ['Pediatrics (children)', 'Dental']))], bad = [];
for (const s of specs) for (const a of Object.keys(M.ARCHETYPES)) for (const score of [5, 50, 99]) {
  const r = row(s, a, { score }), w = M.labelFor(a, s), g = R.groupOf(r);
  const want = a === 'insufficient' ? 'nodata' : w === 'Possible opening, not tested' ? 'maybe' : /opening/i.test(w.replace('Not a clear opening', '')) ? 'open' : w === M.LABELS.latent ? 'few' : 'not';
  if (g !== want || R.wordsFor(r) !== w) bad.push([s, a, score, w, g]);
}
ok(!bad.length, 'every specialty, result and score: the color says what the label says', bad.slice(0, 5));
ok(R.groupOf(row('Dental', 'unserved')) === 'not' && R.wordsFor(row('Dental', 'unserved')) === 'None listed nearby', '"None listed nearby" is not colored as an opening, and keeps its words');
ok(R.groupOf(null) === 'nodata' && R.groupOf(row('Dental', 'prime', { score: null })) === 'nodata', 'no score is not enough data');
ok(R.groupOf(row('Heart / cardiology', 'balanced', { score: 99 })) === 'not' && R.groupOf(row('Heart / cardiology', 'prime', { score: 40 })) === 'open', 'a high score alone is not an opening; a strong opening with a lower score is');
ok(new Set(R.GROUPS.map(g => g.color)).size === 5 && R.GROUPS.every(g => g.word), 'five groups, each with a color and a word');

// ---- a stored opening is not named until a live check agrees ----------------
const S = 'Heart / cardiology', st = (zip, mi, archetype, o) => Object.assign(row(S, archetype), { zip, mi, run_date: '2026-12-14' }, o);
const liveOf = (zip, archetype) => R.fromLive({ zip, available: true, model: { specialties: [{ specialty: S, score: 55, archetype, clinicians: 5, factors: { access: 40 }, scores: {}, evidence: { access: { per_1k: 0.2, national_per_1k: 0.24 } } }] } }, S);
const rows = [st('00001', 0, 'balanced'), st('00002', 3, 'balanced'), st('00003', 9, 'prime'), st('00004', 5, 'prime'), st('00005', 2, 'latent')];
let l = R.nearby(rows, {}, '00001');
ok(l.map(x => x.zip).join() === '00003,00004,00005,00002' && !l.some(x => x.zip === '00001'), 'openings first, then the nearest; the searched ZIP is not in its own list', l.map(x => x.zip));
ok(R.unchecked(l[0]) && /^None confirmed yet\. 2 ZIPs were marked as openings in the December 14 run and are not confirmed\.$/.test(R.summary(l, S, 25, 'December 14 run')), 'unchecked ones are said to be unconfirmed', R.summary(l, S, 25, 'December 14 run'));
l = R.nearby(rows, { '00003': liveOf('00003', 'balanced'), '00004': 'failed' }, '00001');
ok(l.find(x => x.zip === '00003').group === 'not' && l.find(x => x.zip === '00003').row.live, 'the live result replaces a stale opening');
ok(l[0].zip === '00004' && l[0].state === 'failed' && !/No ZIP within/.test(R.summary(l, S, 25, 'x')), 'a check that failed is not "no opening"', R.summary(l, S, 25, 'x'));
l = R.nearby(rows, { '00003': liveOf('00003', 'balanced'), '00004': liveOf('00004', 'latent') }, '00001');
ok(R.summary(l, S, 25, 'x') === 'No ZIP within 25 miles is an opening for heart / cardiology.', 'none left: said above the list');
l = R.nearby(rows, { '00003': liveOf('00003', 'balanced'), '00004': liveOf('00004', 'prime') }, '00001');
ok(l[0].zip === '00004' && R.summary(l, S, 25, 'x') === '1 nearby ZIP is an opening for heart / cardiology.', 'a confirmed one leads', R.summary(l, S, 25, 'x'));
const untested = R.summary(R.nearby([Object.assign(st('00009', 1, 'prime'), { specialty: 'Pediatrics (children)' })], { '00009': Object.assign(liveOf('00009', 'prime'), { specialty: 'Pediatrics (children)' }) }, ''), 'Pediatrics (children)', 25, 'x');
ok(/a possible opening, not tested/.test(untested), 'an untested specialty keeps its caution', untested);
ok(/if \(wait\) \{[\s\S]{0,400}'Checking now…'[\s\S]{0,120}'Could not be checked' : 'Not checked yet'/.test(fnSrc(where, 'rowEl')) && /wait \? null : swatch/.test(fnSrc(where, 'rowEl')), 'and its row shows that instead of its stored result or color');
ok(/return s \? liveRow\(zip, s\) \|\| \(store\.spec === s && store\.rows\[zip\]\)/.test(where) && /rowOf\(z\)/.test(fnSrc(where, 'groupAt')), 'the map prefers the same live answers');
ok(R.fromLive({ available: false }, S) === null && R.fromLive({ zip: '1', available: true, model: { specialties: [{ specialty: S, archetype: 'latent', score: 1, clinicians: 1 }] } }, S).patient_need === null, 'a missing live figure stays missing, never zero');
ok(R.runDates([{ run_date: '2026-12-15' }, { run_date: '2026-12-14' }]) === 'December 14 and 15, 2026' && R.runDates([{ run_date: '2026-12-31' }, { run_date: '2027-01-02' }]) === 'December 31, 2026 to January 2, 2027' && R.runDates([]) === '', 'run dates in words');

// ---- one map, moved, never rebuilt; listings not loaded again ----------------
ok((all.match(/L\.map\(/g) || []).length === 1 && (html.match(/id="map"/g) || []).length === 1, 'one map is created');
const world = (wide, start) => {
  const log = { moves: 0, resizes: 0 }, el = id => ({ id, kids: [], firstChild: null, insertBefore(k) { k.parentNode = this; log.moves++; }, appendChild(k) { k.parentNode = this; log.moves++; } });
  const nodes = {}; ['place-answer', 'place-where', 'place-facts', 'place-ask', 'map-dock'].forEach(i => { nodes[i] = el(i); }); nodes['map-dock'].parentNode = nodes['place-where'];
  const forbidden = n => () => { throw new Error(n + ' must not run when the place changes'); };
  const go = new Function('document', 'WIDE_MAP', 'resizeMapKeepingView', 'L', 'fetch', 'processData', 'curPlace', fnSrc(ui, 'homeMap') + ';homeMap()');
  return { log, dock: nodes['map-dock'], go: p => go({ getElementById: i => nodes[i] }, wide, f => { log.resizes++; f(); }, { map: forbidden('L.map') }, forbidden('fetch'), forbidden('processData'), p) };
};
const wide = { matches: true }, w = world(wide), dock = w.dock, seen = [];
for (const p of ['answer', 'facts', 'where', 'ask', 'answer']) { w.go(p); seen.push(w.dock.parentNode.id); }
ok(seen.join() === 'place-answer,place-facts,place-where,place-where,place-answer' && w.dock === dock, 'wide: the same map beside Answer and Area facts, waiting in Where for Ask', seen);
wide.matches = false; w.go('answer'); ok(w.dock.parentNode.id === 'place-where', 'narrower: back to Where'); const n = w.log.moves; w.go('facts'); ok(w.log.moves === n, 'and it stays there');
ok(!/processData|fetchProviderRows|loadState\(/.test(fnSrc(ui, 'openPlace') + fnSrc(core, 'resizeMapKeepingView')) && !/processData|fetchProviderRows|omniSearch/.test(where.slice(where.indexOf('placeOpened:'), where.indexOf('var drawnLive'))), 'changing place loads no listings');
ok(/min-width: 1200px/.test(ui) && /@media \(min-width: 1200px\) \{[\s\S]{0,400}#place-answer\.on, #place-facts\.on/.test(css), 'the script and the layout switch at the same width');

// ---- the divider: drag, keyboard, reset, remembered, and each place its own size ----
{
  const run = (place, stored) => {
    const on = {}, vars = {}, attrs = {}, store = { 'pp.dash.map.v1': stored }, W = 1000, usual = { where: 560, side: 420 };
    const key = () => (place === 'where' ? 'where' : 'side');
    // The page's limits: the map keeps 300 and the words 400 (340 beside Where).
    const mapW = () => key() === 'where' ? (vars['--cards'] ? W - Math.min(Math.max(parseFloat(vars['--cards']) * 10, 340), W - 300) : usual.where)
      : (vars['--map-side'] ? Math.min(Math.max(parseFloat(vars['--map-side']) * 10, 300), W - 400) : usual.side);
    const at = () => (key() === 'where' ? mapW() : W - mapW());
    const split = { addEventListener: (e, f) => { on[e] = f; }, setAttribute: (k, v) => { attrs[k] = v; }, focus() {}, setPointerCapture() {}, getBoundingClientRect: () => ({ left: at() - 8, width: 16 }) };
    const body = { clientWidth: W, style: { setProperty: (k, v) => { vars[k] = v; }, removeProperty: k => { delete vars[k]; } }, getBoundingClientRect: () => ({ left: 0, width: W }) };
    const src = ui.slice(ui.indexOf('(function mapSize()'), ui.indexOf('})();', ui.indexOf('(function mapSize()')) + 5), log = { held: 0, settled: 0 };
    const hold = () => { log.held++; return () => { log.settled++; }; };
    new Function('document', 'window', 'localStorage', 'curPlace', 'holdMapView', 'resizeMapKeepingView', src)(
      { getElementById: i => ({ 'map-split': split, 'app-body-v2': body, 'map-dock': { getBoundingClientRect: () => ({ width: mapW() }) } })[i], body: { classList: { add() {}, remove() {} } } },
      { addEventListener() {} }, { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; } }, place, hold, f => { const d = hold(); f(); d(); });
    const ev = o => Object.assign({ preventDefault() {}, pointerId: 1, button: 0 }, o);
    return { mapW, attrs, log, saved: () => JSON.parse(store['pp.dash.map.v1'] || '{}'), key: k => on.keydown(ev({ key: k })), reset: () => on.dblclick(),
      drag: to => { on.pointerdown(ev({ clientX: at() })); on.pointermove(ev({ clientX: to })); on.pointerup(ev({})); } };
  };
  const a = run('answer'); ok(a.mapW() === 420 && !Object.keys(a.saved()).length, 'the usual size until it is moved');
  a.drag(450); ok(a.mapW() === 550 && a.saved().side === 0.55 && a.log.held === a.log.settled, 'dragging left makes the map beside the answer bigger, and it is kept', a.saved());
  a.drag(50); ok(a.mapW() === 600 && a.saved().side === 0.6, 'the words keep their room, and the real size is what is kept', a.saved());
  a.drag(990); ok(a.mapW() === 300, 'the map keeps its smallest size'); a.reset(); ok(a.mapW() === 420 && a.saved().side === undefined, 'double-click goes back to the usual size');
  a.key('ArrowLeft'); ok(a.mapW() === 450 && a.attrs['aria-valuetext'] === 'Map uses 45% of the width', 'the left arrow moves the divider left, and the size is said', a.attrs); a.key('Enter'); ok(a.mapW() === 420, 'Enter resets');
  const w = run('where', '{"side":0.55}'); ok(w.mapW() === 560, 'Where keeps its own size'); w.drag(400); ok(w.mapW() === 400 && w.saved().where === 0.4 && w.saved().side === 0.55, 'in Where the map is on the left', w.saved()); w.key('ArrowRight'); ok(w.mapW() === 430, 'and the right arrow makes it bigger');
  ok(run('answer', 'broken{').mapW() === 420 && run('answer', '{"side":7}').mapW() === 420, 'a damaged saved size is ignored');
  ok(/--side-w: clamp\(300px, var\(--map-side,[\s\S]{0,60}calc\(100% - 400px\)\)/.test(css) && /#place-answer\.on, #place-facts\.on \{ display: block; right: var\(--side-w\)/.test(css) && /role="separator" tabindex="0"/.test(html), 'the map and the words share one width, and the divider takes the keyboard');
}

// ---- Area facts and the answer: secondary parts fold, nothing is lost or shown as dashes ----
ok(!/Awaiting data|MARKET OVERVIEW|>--</.test(html), 'no placeholder dashes on the page');
{ const f = html.slice(html.indexOf('id="dm-more"'), html.indexOf('id="acs-note"')), l = html.slice(html.indexOf('id="legacy-charts"'), html.indexOf('id="health-panel"'));
  ok(['dm-cov"', 'dm-econ"', 'acsRaceChart', 'acsEduChart'].every(i => f.includes('id="' + i.replace(/"?$/, '"'))) && ['ageChart', 'incomeChart', 'raceChart'].every(i => l.includes('id="' + i + '"')), 'every Census card is still there, folded'); }
ok(/!c\.closest\('details:not\(\[open\]\)'\)/.test(fnSrc(where, 'readSection')), 'a folded card never colors the map');
ok(/show\(openFolds\.why === r\.key \? null : r\.key\)/.test(v3) && /tip\('the score', a\.scoreLine\)/.test(v3), 'one reason opens at a time, and what the score counts is one tap away');

// ---- the first click on a ZIP: hovering never moves the ZIP's own shape --------
{
  const log = [], own = { feature: {}, resetStyle: () => log.push('restyled'), bringToFront: () => log.push('moved') };
  const heat = new Function('hotZip', 'layers', 'map', 'L', 'document', 'zipGeoJSONLayer', 'hotLine', fnSrc(where, 'drawHot') + fnSrc(where, 'heat') + ';return heat')(
    null, () => ({ '38017': own }), { removeLayer: () => log.push('line off') }, { geoJSON: (f, o) => ({ addTo: () => { log.push(o.interactive === false && o.pane === 'hot' ? 'line on' : 'WRONG'); return {}; } }) },
    { querySelectorAll: () => [] }, own, null);
  heat('38017'); heat(null);
  ok(log.join() === 'line on,line off', 'the highlight is a separate line the mouse passes through', log);
}
ok(!/bringToFront|removeLayer\(l\)/.test(where + fnSrc(core, 'restyleZips')) && !/hotZip/.test(fnSrc(core, 'zipLook')), 'nothing here or in a restyle brings a ZIP to the front');
ok(/getPane\('hot'\)\.style\.pointerEvents = 'none'/.test(where) && /\.zip-tip \{[^}]*pointer-events: none/.test(css), 'the highlight and the hover label let the mouse through');
ok(/if \(finger\) return;/.test(where) && /if \(finger\) heat\(zip\)/.test(where), 'a tap changes nothing until its card opens');

{
  let go, asks = 0; const names = {}, want = new Function('names', 'nameBusy', 'sbGet', 'D', fnSrc(where, 'wantNames') + ';return wantNames')(names, {}, () => { asks++; return new Promise(r => { go = r; }); }, { titleWord: t => t.toUpperCase() });
  want(['38018']); const second = want(['38018']).then(() => names['38018']); go([{ city: 'Cordova' }]);
  ok(await second === 'CORDOVA' && asks === 1, 'a quick click waits for the place name the hover asked for');
}

// ---- every old map tool, in Map options or on the map ------------------------
const rail = html.slice(html.indexOf('id="filter-rail"'), html.indexOf('id="where-cards"')), more = rail.slice(rail.indexOf('id="opt-more"'));
ok(rail.slice(0, rail.indexOf('id="opt-more"')).includes('id="zip-shade"'), 'in Map options: zip-shade');
for (const id of ['circle-size', 'radiusInput', 'drawRadiusBtn', 'circleHomeBtn']) ok(more.includes(`id="${id}"`), 'under More options: ' + id);
for (const v of ['clinic', 'individual', 'secondary']) ok(rail.includes(`class="src-chk" value="${v}"`), 'Show: ' + v);
for (const id of ['toggleCountiesBtn', 'neighborsBtn', 'clearZipsBtn', 'tax-dropdown-btn', 'taxSearchInput', 'chk-all', 'opt-groups', 'opt-symbols']) ok(more.includes(`id="${id}"`), 'under More options: ' + id);
ok(['None', '5 miles', '10 miles', '25 miles', 'Another distance'].every(t => rail.includes('>' + t + '</option>')), 'the circle sizes');
ok(['Result', 'Residents 65 and over', 'Uninsured', 'Household income', 'Households earning $200k or more', 'Listings per 10,000 residents', 'Nothing'].every(t => where.includes(`label: '${t}'`)), 'the seven color choices');
ok(/Compare two ZIPs/.test(where) && /id: 'cmp-zip'/.test(where) && /picks\.length > 2\) picks\.shift/.test(where) && !/compare-tray/.test(html + all + css), 'comparing takes two ZIPs in one card; the tray is gone');
ok(/With 1 more|Score with 1 more clinician/.test(where) && /nl-toggle/.test(v3) && /closePanelBtn/.test(html), 'one more clinician, Find a provider and Clear ZIP are kept');
ok(!/<details[^>]*id="opt-more"[^>]*open/.test(html) && !/id="filter-rail"[^>]*class="[^"]*open/.test(html), 'both panels start closed');
ok(/let showCounties = false/.test(core) && /if \(showCounties\) loadCountyState/.test(core) && /activeStatesInCSV\.forEach\(loadCountyState\)/.test(health) && /loadedCountyStates\.delete\(code\)/.test(core), 'county lines start off, load when asked for, and a failure can be tried again');
ok(/e\.key === 'Enter'/.test(mp) && /isPlacingCircle/.test(mp.slice(mp.indexOf("addEventListener('keydown'"))), 'a circle\'s center can be set by keyboard');
ok(/if \(isPlacingCircle\) return;/.test(parts[2]), 'placing it does not open a ZIP');
const texts = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ');
ok(!/taxonom|NUCC|catchment|Set Center/i.test(texts), 'none of the four words in the page', texts.match(/.{20}(taxonom|NUCC|catchment|Set Center).{20}/i));
ok(/\bplain\(arch\[k\]\.strategy\)/.test(v3) && /plain\(sc\.assumptions\)/.test(v3), 'the model\'s own notes are put in the page\'s words');

// ---- clusters: white on dark, 13 px or more ------------------------------------
const cl = css.match(/^\.pp-cluster \{[^}]*\}/m)[0], bg = cl.match(/background: (#[0-9A-F]{6})/i)[1], fg = cl.match(/color: (#fff)/i);
const lum = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
ok(fg && 1.05 / (lum(bg) + 0.05) >= 4.5 && Number(cl.match(/(\d+)px\/1/)[1]) >= 13, 'cluster numbers are readable', 1.05 / (lum(bg) + 0.05));

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
