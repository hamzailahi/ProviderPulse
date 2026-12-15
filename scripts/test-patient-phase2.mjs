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
// Drive time (UX plan 2.1): only stored pairs, never a guess.
vm.runInContext('var driveMin = {}, driveAsked = {};\n' + lift('zip5') + lift('driveFor'), ctx);
const r = c => vm.runInContext(c, ctx);
ok(r("zip5('380181234')") === '38018' && r("zip5('7030')") === '07030' && r("zip5('')") === '', 'ZIPs: nine digits cut, a dropped leading zero restored');
r("driveMin['38017|38018'] = 12; driveMin['38017|38139'] = null");
ok(r("driveFor({zip:'38018'}, '38017')") === 12, 'a stored pair gives its minutes');
ok(r("driveFor({zip:'38139'}, '38017')") === null, 'a pair the table lacks gives none (miles only)');
ok(r("driveFor({zip:'38017'}, '38017')") === null, 'the same ZIP gives none');
ok(r("driveFor({zip:'38018'}, '')") === null, 'no origin ZIP gives none');
const ld = lift('loadDrive');
ok(/if \(rows\.failed\) return;/.test(ld) && ld.indexOf('rows.failed') < ld.indexOf('= null'), 'a failed read caches nothing');
ok(/zip_drive_minutes/.test(ld) && /from_zip=eq\./.test(ld), 'reads zip_drive_minutes from the origin ZIP');
ok(/ZIP to ZIP estimate/.test(src), 'the sheet says the drive time is a ZIP to ZIP estimate');
const mig = readFileSync('supabase/migrations/062_zip_drive_minutes.sql', 'utf8');
ok(/grant select on public\.zip_drive_minutes to anon, authenticated/.test(mig) && !/grant (insert|update|delete|all)/i.test(mig), 'the table is public read only');
ok(/between 1 and 60/.test(mig), 'only pairs within 60 minutes');
const acc = readFileSync('scripts/access-dry-run.mjs', 'utf8');
ok(/PAIR_MAX_MINUTES = 60/.test(acc) && /unreliable\.has\(z\.zip\)/.test(acc) && /j === i/.test(acc), 'the access run writes nearby pairs, never a ZIP to itself or an implausible ZIP');
const sh = readFileSync('scripts/access-dry-run.sh', 'utf8'), wf = readFileSync('.github/workflows/access-dry-run.yml', 'utf8');
ok(/REPORT_DIR="\$WORK"/.test(sh) && /inputs\.mode != 'pairs'/.test(wf), 'pairs mode writes its report off the repo and commits nothing (the CMS figure sheet hashes the state reports)');
{ const b = sh.slice(sh.indexOf('= pairs ]; then')); ok(!/access_e2sfca/.test(b.slice(0, b.indexOf('\nfi'))), 'pairs mode never touches access_e2sfca'); }
// From Medicare records: when CMS's live service does not answer (2026-12-15).
{ const f = src.slice(src.indexOf('function unavailable()'), src.indexOf('function unavailable()') + 2600);
  ok(/tableQuery\('clinician_status', 'cms_specialty,telehealth,release_date'/.test(f), 'a CMS timeout falls back to the monthly Doctors and Clinicians file');
  ok(!/grad/.test(f), 'the fallback never shows graduation year (provider side only)');
  ok(/r = rows && !rows\.failed && rows\[0\]/.test(f) && /didn\\'t answer in time/.test(f), 'a failed read or no row keeps the plain message, never "not in Medicare"');
  ok(/\.catch\(function \(\) \{ return null; \}\)/.test(f) && /onclick: lookupCms/.test(f), 'a network error is caught and the live lookup can be retried');
  ok(/timeout: 28000/.test(src), 'the page waits 28s, longer than the 26s function'); }
{ const toml = readFileSync('v2/netlify.toml', 'utf8'); const i = toml.indexOf('[functions."cms-provider"]');
  ok(/timeout = 26/.test(toml.slice(i, toml.indexOf('[', i + 5))), 'cms-provider has Netlify\'s full 26s'); }
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
