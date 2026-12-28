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
const readLook = () => readFileSync(new URL('../v2/assets/dashboard-look.css', import.meta.url), 'utf8');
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
  const nodes = {}; ['place-answer', 'place-where', 'place-facts', 'place-ask', 'app-body-v2', 'map-dock'].forEach(i => { nodes[i] = el(i); }); nodes['map-dock'].parentNode = nodes['place-where'];
  const forbidden = n => () => { throw new Error(n + ' must not run when the place changes'); };
  const go = new Function('document', 'WIDE_MAP', 'resizeMapKeepingView', 'L', 'fetch', 'processData', 'curPlace', fnSrc(ui, 'homeMap') + ';homeMap()');
  return { log, dock: nodes['map-dock'], go: p => go({ getElementById: i => nodes[i] }, wide, f => { log.resizes++; f(); }, { map: forbidden('L.map') }, forbidden('fetch'), forbidden('processData'), p) };
};
const wide = { matches: true }, w = world(wide), dock = w.dock, seen = [];
for (const p of ['answer', 'facts', 'where', 'ask', 'answer']) { w.go(p); seen.push(w.dock.parentNode.id); }
ok(seen.every(x => x === 'app-body-v2') && w.log.moves === 1 && w.dock === dock, 'wide: one map fills the screen under every place, moved there once (2026-12-27)', seen);
wide.matches = false; w.go('answer'); ok(w.dock.parentNode.id === 'place-where', 'narrower: back to Where'); const n = w.log.moves; w.go('facts'); ok(w.log.moves === n, 'and it stays there');
ok(!/processData|fetchProviderRows|loadOutlines\(/.test(fnSrc(ui, 'openPlace') + fnSrc(core, 'resizeMapKeepingView')) && !/processData|fetchProviderRows|omniSearch/.test(where.slice(where.indexOf('placeOpened:'), where.indexOf('var drawnLive'))), 'changing place loads no listings');
const look = readLook();
ok(/min-width: 1000px/.test(ui) && /@media \(min-width: 1000px\) \{[\s\S]{0,2400}#place-answer\.on, #place-facts\.on, #place-ask\.on/.test(look), 'the script and the layout switch at the same width');

// ---- the divider: drag, keyboard, reset, remembered, and each place its own size ----
{
  const run = (place, stored) => {
    const on = {}, vars = {}, attrs = {}, store = { 'pp.dash.map.v2': stored }, W = 1000, usual = { where: 560, side: 420 };
    const key = () => (place === 'where' ? 'where' : 'side');
    // The page's limits: the map keeps 300 and the words 400 (340 beside Where).
    const mapW = () => key() === 'where' ? (vars['--cards'] ? W - Math.min(Math.max(parseFloat(vars['--cards']) * 10, 340), W - 300) : usual.where)
      : (vars['--map-side'] ? Math.min(Math.max(parseFloat(vars['--map-side']) * 10, 300), W - 400) : usual.side);
    const at = () => W - mapW();     // the map is on the right in every place
    const split = { addEventListener: (e, f) => { on[e] = f; }, setAttribute: (k, v) => { attrs[k] = v; }, focus() {}, setPointerCapture() {}, getBoundingClientRect: () => ({ left: at() - 8, width: 16 }) };
    const body = { clientWidth: W, style: { setProperty: (k, v) => { vars[k] = v; }, removeProperty: k => { delete vars[k]; } }, getBoundingClientRect: () => ({ left: 0, width: W }) };
    const src = ui.slice(ui.indexOf('(function mapSize()'), ui.indexOf('})();', ui.indexOf('(function mapSize()')) + 5), log = { held: 0, settled: 0 };
    const hold = () => { log.held++; return () => { log.settled++; }; };
    new Function('document', 'window', 'localStorage', 'curPlace', 'holdMapView', 'resizeMapKeepingView', 'WIDE_MAP', src)(
      { getElementById: i => ({ 'map-split': split, 'app-body-v2': body, 'map-dock': { getBoundingClientRect: () => ({ width: mapW() }) } })[i], body: { classList: { add() {}, remove() {} } }, querySelector: () => ({ getBoundingClientRect: () => ({ right: W - mapW() }) }) },
      { addEventListener() {} }, { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; } }, place, hold, f => { const d = hold(); f(); d(); }, { matches: true });
    const ev = o => Object.assign({ preventDefault() {}, pointerId: 1, button: 0 }, o);
    return { mapW, attrs, log, saved: () => JSON.parse(store['pp.dash.map.v2'] || '{}'), key: k => on.keydown(ev({ key: k })), reset: () => on.dblclick(),
      drag: to => { on.pointerdown(ev({ clientX: at() })); on.pointermove(ev({ clientX: to })); on.pointerup(ev({})); } };
  };
  const a = run('answer'); ok(a.mapW() === 420 && !Object.keys(a.saved()).length, 'the usual size until it is moved');
  a.drag(450); ok(a.mapW() === 550 && a.saved().side === 0.55 && a.log.held === a.log.settled, 'dragging left makes the map beside the answer bigger, and it is kept', a.saved());
  a.drag(50); ok(a.mapW() === 600 && a.saved().side === 0.6, 'the words keep their room, and the real size is what is kept', a.saved());
  a.drag(990); ok(a.mapW() === 300, 'the map keeps its smallest size'); a.reset(); ok(a.mapW() === 420 && a.saved().side === undefined, 'double-click goes back to the usual size');
  a.key('ArrowLeft'); ok(a.mapW() === 450 && a.attrs['aria-valuetext'] === 'Map uses 45% of the width', 'the left arrow moves the divider left, and the size is said', a.attrs); a.key('Enter'); ok(a.mapW() === 420, 'Enter resets');
  const w = run('where', '{"side":0.55}'); ok(w.mapW() === 560, 'Where keeps its own size'); w.drag(600); ok(w.mapW() === 400 && w.saved().where === 0.4 && w.saved().side === 0.55, 'in Where the map is on the right too', w.saved()); w.key('ArrowLeft'); ok(w.mapW() === 430, 'and the left arrow makes it bigger');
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
  let go, asks = 0; const names = {}, want = new Function('names', 'nameBusy', 'sbGet', 'Places', 'BigCities', fnSrc(where, 'wantNames') + ';return wantNames')(names, {}, () => { asks++; return new Promise(r => { go = r; }); }, { mailName: t => t.toUpperCase(), zipName: () => '' }, { ZIPS: {} });
  want(['38018']); const second = want(['38018']).then(() => names['38018']); go([{ city: 'Cordova' }]);
  ok(await second === 'CORDOVA' && asks === 1, 'a quick click waits for the place name the hover asked for');
}

// ---- every old map tool, in Map options or on the map ------------------------
const rail = html.slice(html.indexOf('id="filter-rail"'), html.indexOf('id="where-cards"')), more = rail.slice(rail.indexOf('id="opt-more"'));
ok(rail.slice(0, rail.indexOf('id="opt-more"')).includes('id="zip-shade"'), 'in Map options: zip-shade');
for (const id of ['circle-size', 'radiusInput', 'drawRadiusBtn', 'circleHomeBtn']) ok(more.includes(`id="${id}"`), 'under More options: ' + id);
for (const v of ['clinic', 'individual', 'secondary']) ok(rail.includes(`class="src-chk" value="${v}"`), 'Show: ' + v);
for (const id of ['toggleCountiesBtn', 'neighborsBtn', 'clearZipsBtn', 'opt-groups', 'opt-symbols']) ok(more.includes(`id="${id}"`), 'under More options: ' + id);
{ const bar = html.slice(html.indexOf('id="ctx-form"'), html.indexOf('id="an-live"'));
  for (const id of ['addressInput', 'ctx-spec', 'tax-dropdown-btn', 'taxSearchInput', 'chk-all', 'addressGoBtn']) ok(bar.includes(`id="${id}"`), 'in the search bar: ' + id);
  ok(/folded = !none && !formOpen && !!loadedQ && !search\.state/.test(fnSrc(v3, 'paintCtx')) && /form\.hidden = folded;/.test(fnSrc(v3, 'paintCtx')), 'the search folds to one line only once a search has finished, and Change opens it'); }
ok(['None', '5 miles', '10 miles', '25 miles', 'Another distance'].every(t => rail.includes('>' + t + '</option>')), 'the circle sizes');
ok(['Result', 'Residents 65 and over', 'Uninsured', 'Household income', 'Households earning $200k or more', 'Listings per 10,000 residents', 'No color'].every(t => where.includes(`label: '${t}'`)), 'the seven color choices');
ok(/Compare two ZIPs/.test(where) && /id: 'cmp-zip'/.test(where) && /picks\.length > 2\) picks\.shift/.test(where) && !/compare-tray/.test(html + all + css), 'comparing takes two ZIPs in one card; the tray is gone');
ok(/With 1 more|Score with 1 more clinician/.test(where) && /nl-toggle/.test(v3) && /closePanelBtn/.test(html), 'one more clinician, Find a provider and Clear ZIP are kept');
ok(!/<details[^>]*id="opt-more"[^>]*open/.test(html) && !/id="filter-rail"[^>]*class="[^"]*open/.test(html), 'both panels start closed');
ok(/let showCounties = false/.test(core) && /if \(showCounties\) activeStatesInCSV\.forEach\(loadCountyState\)/.test(core) && /activeStatesInCSV\.forEach\(loadCountyState\)/.test(health) && /loadedCountyStates\.delete\(code\)/.test(core), 'county lines start off, load when asked for, and a failure can be tried again');
ok(/e\.key === 'Enter'/.test(mp) && /isPlacingCircle/.test(mp.slice(mp.indexOf("addEventListener('keydown'"))), 'a circle\'s center can be set by keyboard');
ok(/if \(isPlacingCircle\) return;/.test(parts[2]), 'placing it does not open a ZIP');
const texts = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ');
ok(!/taxonom|NUCC|catchment|Set Center/i.test(texts), 'none of the four words in the page', texts.match(/.{20}(taxonom|NUCC|catchment|Set Center).{20}/i));
ok(/\bplain\(arch\[k\]\.strategy\)/.test(v3) && /plain\(sc\.assumptions\)/.test(v3), 'the model\'s own notes are put in the page\'s words');

// ---- the key floating on the map (2026-12-27) ---------------------------------
{ const keyJs = read('assets/dashboard-key.js');
  const auto = (place, section) => new Function('curPlace', 'section', fnSrc(where, 'auto') + ';return auto()')(place, section);
  ok(auto('answer', 'result') === 'none' && auto('ask', 'result') === 'none' && auto('facts', 'result') === 'none' && auto('facts', 'income') === 'income' && auto('where', 'result') === 'result', 'ZIPs start with no color, except in Where and beside a card about one figure');
  ok(/window\.ppEveryone = true/.test(mp) && /if \(!window\.ppEveryone && !isPicked\) return false;/.test(mp), 'every provider shows until a specialty is picked');
  ok(/specialty-select[\s\S]{0,160}window\.ppEveryone = false/.test(keyJs) && /renderMap\(\)/.test(keyJs), 'picking a specialty shows it');
  // Review fixes: the count, the popup's room, and the words coming back.
  { const src = mp.slice(mp.indexOf('const filtered = node.practices.filter(p => {') + 'const filtered = node.practices.filter('.length, mp.indexOf('if (filtered.length === 0) continue;')).trim().replace(/\);$/, '');
    const rows = [['clinic', 'Dentist', 'D'], ['clinic', 'Surgeon', 'S'], ['clinic', 'Dentist', 'S'], [undefined, 'Dentist', 'D']].map(r => ({ Name: 'A', _src: r[0], 'Primary Taxonomy': r[1], 'Taxonomy Code': r[2] }));
    const go = (everyone, term) => { const t = { all: 0, picked: 0 }, f = new Function('addr', 'searchTerm', 'countyFilterBounds', 'selectedSources', 'window', 'selectedTaxonomies', 'specialtyCodeSet', 'taxEntry', 'hiddenUnknown', 'groupingCounts', 'hiddenGroupings', 'keyTotals', 'big', /function personOf[^\n]+/.exec(mp)[0] + /function groupingKey\([^\n]+/.exec(mp)[0] + 'return ' + src)('x', term, null, new Set(['clinic']), { ppEveryone: everyone }, new Set(['Dentist']), new Set(['D']), () => ({ showOnMap: true, individual: true, grouping: 'G' }), 0, {}, new Set(), t, null); return [rows.filter(f).length, t.all, t.picked]; };
    ok(go(true, '').join() === '4,3,1' && go(false, '').join() === '2,3,1' && go(true, 'zzz').join() === '0,0,0', 'the key counts through the same filters as the map', [go(true, ''), go(false, ''), go(true, 'zzz')]); }
  ok('on a phone the key steps aside while a card is open on the map', /@media \(max-width: 999px\) \{ #map-dock:has\(\.leaflet-popup\) #map-key \{ display: none/.test(readLook()));
  { const room = (width, place, key) => new Function('window', 'map', 'document', 'getComputedStyle', fnSrc(core, 'popupRoom') + ';return popupRoom({})')({ innerWidth: width }, { getContainer: () => ({ getBoundingClientRect: () => ({ left: 0, right: width, width }) }) },
      { querySelector: s => (s === '.place.on' ? place : key) && { v: s === '.place.on' ? place.vis : 'visible', getBoundingClientRect: () => s === '.place.on' ? { width: 400, right: 462 } : { width: 300, left: width - 312 } } }, e => ({ visibility: e.v }));
    ok(room(1440, { vis: 'visible' }, true).tl[0] === 498 && room(1440, { vis: 'visible' }, true).br[0] === 324 && room(1440, { vis: 'hidden' }, false).tl[0] === 40 && room(390, { vis: 'visible' }, true).tl[0] === 5, 'a popup keeps clear of the words and the key, and a phone keeps the usual room'); }
  ok(/showWords\(true\)/.test(fnSrc(ui, 'openPlace')) && /showWords\(true\); paintWelcome\(\)/.test(v3), 'opening a place or searching brings hidden words back');
  ok(/if \(!quiet\) window\.ppEveryone = !label/.test(fnSrc(v3, 'applySpecialty')), 'a specialty picked anywhere on the page is the one the map shows');
  ok(/\.pp-pin:not\(\.keep\) > div/.test(look), 'claimed and suggested pins keep their ring');
  ok(/if \(folded && held\) ch\.focus/.test(fnSrc(v3, 'paintCtx')) && /formOpen = typing && /.test(fnSrc(v3, 'searchDone')) && /id="ctx-close"/.test(html), 'the search never folds under someone typing, hands its focus on, and can be closed');
  ok(/authHeaders\(\)\.then/.test(v3.slice(v3.indexOf('function signOut'), v3.indexOf('var homeBtn'))), 'sign out ends the session stored now, not the one read at the start');
  { const audit = readFileSync(new URL('../scripts/live/dashboard-audit.mjs', import.meta.url), 'utf8'), pal = [...where.matchAll(/PAL[57] = \[([^\]]+)\]/g)].flatMap(m => m[1].match(/#\w{6}/g));
    ok(pal.length === 12 && pal.every(c => audit.includes(c)), 'the live audit looks for the colors the map uses'); }
  ok(/who\.hidden = !picked; plain\.hidden = picked;/.test(keyJs), 'with no specialty chosen the key gives the count in words, not a button that does nothing');
  { const v = readFileSync(new URL('../v2/assets/dashboard-v3.js', import.meta.url), 'utf8'), from = v.indexOf('function fitCtxLine()'), src = v.slice(from, v.indexOf('\n}\n', from) + 2);
    const run = (width, words) => { const c = new Set(['ctx-folded']), box = (l, r) => ({ left: l, right: r, width: r - l });
      const el = { 'topbar-v2': { getBoundingClientRect: () => box(0, width), querySelectorAll: () => [{ getBoundingClientRect: () => box(width - 340, width - 20) }] }, places: { lastElementChild: { getBoundingClientRect: () => box(0, 640) } }, 'ctx-text': {}, 'ctx-change': { offsetWidth: 90 } };
      new Function('$', 'document', 'window', src + ';fitCtxLine()')(id => el[id], { body: { classList: { contains: x => c.has(x), add: x => c.add(x), toggle: (x, on) => on ? c.add(x) : c.delete(x) }, style: { setProperty() {} } }, createRange: () => ({ selectNodeContents() {}, getBoundingClientRect: () => ({ width: words }) }) }, { innerWidth: width });
      return c.has('ctx-inbar'); };
    ok(run(1600, 400) && !run(1440, 400) && !run(1600, 600), 'the folded search uses the top bar only when all of it fits, and its own row otherwise');
    ok(/body:not\(\.ctx-inbar\) #ctx-text \{ white-space: normal/.test(readLook()), 'and in its own row it wraps instead of being cut'); }
  { const files = ['dashboard-v3.js', 'dashboard-where.js', 'dashboard-core.js', 'dashboard-ui.js', 'dashboard-ai.js', 'map-results.js', 'market-model.js'].map(f => readFileSync(new URL('../v2/assets/' + f, import.meta.url), 'utf8')).join('\n');
    ok(!/(\bsp|spec|h\.specialty|s\.label|myLabel)\.toLowerCase\(\)/.test(files), 'no specialty is lowercased by hand, which turned ABA into aba'); }
  ok(!/innerHTML/.test(keyJs) && /aria-pressed/.test(keyJs) && /aria-expanded/.test(keyJs), 'the key writes text, never markup, and says its state');
  ok(html.indexOf('dashboard-key.js') > html.indexOf('dashboard-where.js'), 'the key loads after what it moves'); }

// ---- clusters: white on dark, 13 px or more ------------------------------------
const cl = css.match(/^\.pp-cluster \{[^}]*\}/m)[0], bg = cl.match(/background: (#[0-9A-F]{6})/i)[1], fg = cl.match(/color: (#fff)/i);
const lum = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
ok(fg && 1.05 / (lum(bg) + 0.05) >= 4.5 && Number(cl.match(/(\d+)px\/1/)[1]) >= 13, 'cluster numbers are readable', 1.05 / (lum(bg) + 0.05));

const ico = n => new Function('window', 'L', fnSrc(parts[7], 'shortCount') + fnSrc(parts[7], 'clusterIcon') + 'return clusterIcon({ getChildCount: () => ' + n + ', getAllChildMarkers: () => [] }).html')({}, { divIcon: o => o });
ok(/>20k</.test(ico(20456)) && /title="20,456 addresses/.test(ico(20456)) && />9,999</.test(ico(9999)), 'five digits are short in the circle and whole in the tooltip', ico(20456));

// ---- pins: grouped before they are drawn, and each address counted once -------
{
  const made = [], group = o => { const g = { o, _topClusterLevel: { _recursivelyAddChildrenToMap: 1 }, clearLayers() { this.cleared = 1; }, addTo() { o.chunkProgress(0, 0); return this; }, _addLayer: 1 }; made.push(g); g.on = () => {}; return g; };
  const win = { L: {} }, gone = [], src = mp.slice(mp.indexOf('let pinsWait = false'), mp.indexOf('        function renderMap() {'));
  const api = new Function('window', 'L', 'map', 'clusterIcon', src + 'return { clusterReady, clearPins, start() { pinsGoingIn = true; } }')(win, { markerClusterGroup: group }, { removeLayer: g => gone.push(g), on() {} }, () => {});
  api.clusterReady(); api.start(); made[0].o.chunkProgress(200, 900); api.clearPins();
  ok(gone[0] === made[0] && !win.clusterLayer && made[0]._addLayer !== 1 && made[0]._topClusterLevel._recursivelyAddChildrenToMap !== 1, 'a layer still being filled is dropped, so no address is counted twice');
  api.clusterReady(); api.start(); made[1].o.chunkProgress(900, 900); api.clearPins();
  ok(made[1].cleared && win.clusterLayer === made[1], 'a finished layer is emptied and used again');
  ok(/if \(!clusterReady\(\)\) \{\s*coordGroups = \{\};/.test(mp), 'no pin is drawn before the grouping library is in');
}
// ---- Sign out stays on the right with or without the portal link --------------
{
  const look = readLook();
  ok(/#topbar-v2 \.brand-link \{ margin-right: auto; \}/.test(look) && !/#back-portal[^{]*\{[^}]*margin-left: auto/.test(look), 'the account links are pushed right by the name, not by a link that can be hidden');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
