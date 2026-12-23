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
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
