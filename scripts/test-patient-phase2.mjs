// Patient app Phase 2 (UX plan, 2026-12-15): directions hand-off and the
// insurance note, lifted out of patient.js (an IIFE page script) by name.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const src = readFileSync('v2/assets/patient.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.error('FAIL', m); } };
function lift(name) {
  const i = src.indexOf('function ' + name + '(');
  let j = src.indexOf('{', i), d = 0, k = j;
  for (; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) break; }
  return src.slice(i, k + 1);
}
const ctx = {}; vm.createContext(ctx); vm.runInContext(lift('directionsHref'), ctx);
const d = (p, ua) => vm.runInContext('directionsHref(' + JSON.stringify(p) + ',' + JSON.stringify(ua) + ')', ctx);
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', AND = 'Mozilla/5.0 (Linux; Android 15)';
const p = { address: '1 Main St Ste 200', city: 'Collierville', state: 'TN', zip: '38017', lat: 35.04, lng: -89.66 };
ok(d(p, IOS) === 'https://maps.apple.com/?daddr=' + encodeURIComponent('1 Main St Ste 200, Collierville, TN, 38017'), 'iPhone goes to Apple Maps with the street address');
ok(d(p, AND).startsWith('https://www.google.com/maps/dir/?api=1&destination=1%20Main%20St'), 'elsewhere Google Maps, address first');
ok(d({ lat: 35.0412345, lng: -89.66 }, AND).endsWith(encodeURIComponent('35.041235,-89.660000')), 'no street address: the pin');
ok(d({ city: 'Memphis' }, AND) === null, 'nothing to send: no link');
ok(!/origin|saddr/.test(lift('directionsHref')), "the patient's own location never goes in the link");
ok(/'Directions'\)/.test(src) && /target: '_blank', rel: 'noopener'/.test(src), 'the sheet offers Directions in a new tab');
ok(/practices that told us their plans/.test(src) && /Call to confirm/.test(src), 'the insurance filter says it only knows plans practices told us');
ok(!/not listed —/.test(src), 'no em dash in the insurance badge');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
