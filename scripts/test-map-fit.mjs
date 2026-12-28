// The dashboard map: results zoom into the part no panel covers, and the map's
// notes stay there too (2026-12-23). The layout itself was checked in a browser
// at nine widths; this holds the arithmetic and the wiring.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const MapFit = createRequire(import.meta.url)('../v2/assets/map-fit.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.error('FAIL', m, x === undefined ? '' : JSON.stringify(x)); } };
const read = f => readFileSync('v2/' + f, 'utf8');
const hits = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;

const none = MapFit.free(800, 600, []);
ok(none.l === 0 && none.t === 0 && none.r === 800 && none.b === 600, 'nothing in the way: the whole map', none);
ok(MapFit.free(800, 600, [{ l: 900, t: 0, r: 990, b: 50 }]).r === 800, 'a box outside the map changes nothing');
// Filters button, note, panel, map key, zoom buttons, at the widths that matter.
for (const [w, h, panel] of [[820, 804, 424], [1024, 804, 628], [1280, 844, 852], [1440, 844, 1009]]) {
  const boxes = [{ l: panel, t: 16, r: w - 16, b: h - 16 }, { l: 14, t: 14, r: 130, b: 52 }, { l: 142, t: 16, r: panel - 18, b: 62 }, { l: 14, t: h - 260, r: 308, b: h - 26 }];
  const a = MapFit.free(w, h, boxes), p = MapFit.padding({ x: w, y: h }, a);
  ok(boxes.every(b => !hits(a, b)), w + ': the clear area touches no panel', a);
  ok(a.r <= panel && (a.r - a.l) * (a.b - a.t) > 0.5 * panel * (h - 340), w + ': and is most of the open map', a);
  const cx = (p.paddingTopLeft[0] + w - p.paddingBottomRight[0]) / 2, cy = (p.paddingTopLeft[1] + h - p.paddingBottomRight[1]) / 2;
  ok(boxes.every(b => !hits({ l: cx - 9, r: cx + 9, t: cy - 9, b: cy + 9 }, b)), w + ': one result lands in clear map', [cx, cy]);
}
const phone = MapFit.free(390, 720, [{ l: 0, t: 700, r: 390, b: 720 }, { l: 12, t: 14, r: 128, b: 58 }, { l: 142, t: 16, r: 378, b: 64 }, { l: 12, t: 580, r: 222, b: 626 }, { l: 336, t: 545, r: 378, b: 626 }]);
ok(phone.t >= 64 && phone.b <= 580 && phone.r - phone.l >= 300, 'a phone keeps the middle of the map', phone);
const full = MapFit.free(390, 300, [{ l: 0, t: 0, r: 390, b: 290 }]);
ok(full.r - full.l === 390 && full.b === 300, 'no usable room left: the box is ignored rather than fitting into a sliver', full);
const pad = MapFit.padding({ x: 390, y: 300 }, { l: 0, t: 0, r: 140, b: 120 });
ok(pad.paddingTopLeft[0] + pad.paddingBottomRight[0] < 390 && pad.paddingTopLeft[1] + pad.paddingBottomRight[1] < 300, 'the padding never uses up the map', pad);

const page = read('index.html'), core = read('assets/dashboard-core.js'), css = read('assets/dashboard-v3.css');
ok(page.indexOf('map-fit.js') > 0 && page.indexOf('map-fit.js') < page.indexOf('dashboard-core.js'), 'the page loads it before the map code');
ok(page.includes('id="map-notes"') && /#map-notes/.test(css), 'the notes have one place on the map');
const all = ['core', 'ui', 'health', 'v3'].map(n => read(`assets/dashboard-${n}.js`)).join('\n');
ok((all.match(/\bmap\.(flyToBounds|fitBounds)\(/g) || []).length === 1 && /function fitMap\(/.test(core), 'one place zooms the map to results', all.match(/\bmap\.(flyToBounds|fitBounds)\(/g));
ok(/invalidateSize/.test(core), 'the map measures itself again when its box changes');
// A city's fit leaves out pins far from its middle, and nothing else.
const town = Array.from({ length: 400 }, (_, i) => [29.76 + (i % 20 - 10) * 0.03, -95.37 + (Math.floor(i / 20) - 10) * 0.03]), ny = [40.7, -74], area = MapFit.middle(town.concat([ny, [42.3, -71]]));
ok(town.every(p => MapFit.near(area, p)) && !MapFit.near(area, ny) && !MapFit.near(area, [42.3, -71]), 'two pins in the Northeast are far, the whole city is near', area);
ok(MapFit.near(MapFit.middle([[35.04, -89.66]]), [35.4, -89.9]), 'a tiny place still keeps a pin 30 miles out');
ok(MapFit.middle([]) === null, 'no pins, no middle');
ok(/oneCity = filter\.startsWith\('or=\(city\.'\)/.test(core) && /cityArea = oneCity \? mid : null/.test(core), 'only a one-city search leaves pins out of the zoom');
ok(!/load-warning'\) \|\| \{\}\)\.textContent/.test(all), 'a note about far pins never turns a count into "at least"');

// ZIP outlines: thin, in small files, nearest first (assets/outlines.js).
const O = createRequire(import.meta.url)('../v2/assets/outlines.js');
const ring = Array.from({ length: 2001 }, (_, i) => { const a = (i % 2000) / 2000 * 2 * Math.PI; return [-95 + 0.1 * Math.cos(a), 29 + 0.1 * Math.sin(a)]; }), t = O.thin(ring);
const off = p => Math.min(...t.slice(1).map((b, i) => { const a = t[i], dx = b[0] - a[0], dy = b[1] - a[1], k = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - a[0] - k * dx, p[1] - a[1] - k * dy); }));
ok(t.length < 200 && Math.max(...ring.map(off)) <= 0.0002 + 1e-9, 'a thinned outline is never more than 0.0002 degrees off', t.length);
ok(String(t[0]) === String(t[t.length - 1]) && O.thin([[0, 0], [0, 1], [1, 1], [0, 0]]).length === 4, 'it stays closed, and a small shape is left alone');
const zip = (z, a, b) => ({ properties: { ZCTA5CE10: z, INTPTLAT10: a, INTPTLON10: b } }), pt = O.parts([zip('1', '+40', '-80'), zip('2', '', ''), zip('3', '+29.7', '-95.3'), zip('4', '+30', '-96')], [29.76, -95.37], 2);
ok(pt.map(x => x.map(f => f.properties.ZCTA5CE10).join()).join('|') === '3,4|1,2', 'nearest outlines first, one with no center last', pt);
ok(page.indexOf('assets/outlines.js') < page.indexOf('dashboard-core.js') && !/State-zip-code-GeoJSON/.test(all), 'the page never downloads a whole state');
{ const f = { properties: { ZCTA5CE10: '77002', INTPTLAT10: '+29.75', INTPTLON10: '-095.36' }, geometry: { type: 'MultiPolygon', coordinates: [[[[-95.4, 29.7], [-95.3, 29.7], [-95.35, 29.8], [-95.4, 29.7]], [[-95.36, 29.72], [-95.35, 29.72], [-95.35, 29.73], [-95.36, 29.72]]], [[[-95.2, 29.7], [-95.1, 29.71234], [-95.15, 29.8], [-95.2, 29.7]]]] } }, g = O.unpack(JSON.parse(JSON.stringify(O.pack(f))));
  ok(JSON.stringify(g.geometry) === JSON.stringify(f.geometry) && g.properties.ZCTA5CE10 === '77002' && +g.properties.INTPTLAT10 === 29.75, 'an outline is the same after packing, holes and islands too'); }
{ const ix = { 770: [-95.8, 29.5, -95, 30.1], 773: [-96, 30, -94.6, 31.2], 750: [-97.2, 32.5, -96, 33.6], 100: [-74.05, 40.68, -73.9, 40.88] };
  ok(O.wanted(ix, ['77002', '75001', '77299'], null, [29.76, -95.37]).join() === '770,750', "a search loads its own ZIPs' files, nearest first, and none that does not exist");
  ok(O.wanted(ix, [], [-95.5, 29.6, -95.2, 30.05], [29.76, -95.37]).join() === '770,773', 'and the files the map view reaches'); }
ok(/Outlines\.wanted\(/.test(core) && /map\.on\('moveend', outlinesInView\)/.test(core) && /if \(run !== outlineRun\) return;/.test(core), 'a part for an area searched away from is dropped');
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
