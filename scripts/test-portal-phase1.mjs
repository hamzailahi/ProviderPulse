// Portal Phase 1 (UX plan 1.1 to 1.9, 2026-12-14): the logic behind the
// market page's search line, the key-fields meter, the all-listings table,
// the Medicare share and the competitor CSV, lifted out of portal.js (an
// IIFE page script) by name and run in a sandbox.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const src = readFileSync('v2/assets/portal.js', 'utf8');
const dirSrc = readFileSync('v2/assets/directory.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.error('FAIL', m); } };

function lift(name, from = src) {
  const i = from.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('no function ' + name);
  let j = from.indexOf('{', i), depth = 0, k = j;
  for (; k < from.length; k++) { if (from[k] === '{') depth++; else if (from[k] === '}' && --depth === 0) break; }
  return from.slice(i, k + 1);
}
const ctx = { S: { profile: {}, insurance: [], locations: [], demand: null } };
vm.createContext(ctx);
for (const n of ['taxNorm', 'taxMatches']) vm.runInContext(lift(n, dirSrc), ctx);
for (const n of ['csvCell', 'footprintShare', 'specDemand', 'specDemandLine', 'keyFields', 'listingStrength']) vm.runInContext(lift(n), ctx);
const run = s => vm.runInContext(s, ctx);

// CSV: quoting and spreadsheet formulas.
ok(run(`csvCell('=HYPERLINK("x")')`) === `"'=HYPERLINK(""x"")"`, 'formula cell gets a quote and is escaped');
ok(run(`csvCell('Far, "Doc" MD')`) === '"Far, ""Doc"" MD"', 'comma and quotes are quoted');
ok(run(`csvCell(null)`) === '' && run(`csvCell('-5')`) === "'-5" && run(`csvCell('Plain')`) === 'Plain', 'null empty, leading minus guarded, plain left alone');

// Medicare share: summed over codes, never over 100%, unknown when the area failed.
ctx.d = { rows: [{ services: 50, area_services: 200 }, { services: 30, area_services: 10 }] };
const s = run('footprintShare(d)');
ok(Math.abs(s.share - 80 / 230) < 1e-9 && s.codes === 2, 'share = your services over the larger of area and yours, summed');
ctx.d = { rows: ctx.d.rows, areaFailed: true };
ok(run('footprintShare(d)') === null, 'a failed nearby load gives no share');
ok(run('footprintShare({rows: []})') === null, 'no claims, no share');

// Search line: a count only at or over the threshold; hidden is said, not counted.
const spec = { label: 'Primary care / family doctor', terms: ['Family Medicine', 'Internal Medicine'] };
ctx.spec = spec;
ctx.S.demand = { available: true, zip: '38017', min_group: 5, window_days: 90, groups: [{ taxonomy: 'Family Medicine', count: 7 }, { taxonomy: 'Internal Medicine', count: 6 }, { taxonomy: 'Dermatology', count: 9 }] };
let sd = run('specDemand(spec)');
ok(sd.state === 'count' && sd.count === 13, 'counts the specialty\'s visible groups only: ' + JSON.stringify(sd));
ctx.S.demand = { available: true, zip: '38017', min_group: 5, groups: [{ taxonomy: 'Family Medicine', suppressed: true }] };
sd = run('specDemand(spec)');
ok(sd.state === 'hidden' && sd.count == null, 'a suppressed group is "hidden", never a number');
ok(/fewer than 5/.test(run('specDemandLine(spec)')) && !/\d+ patient search/.test(run('specDemandLine(spec)')), 'hidden line names the rule and no count');
ctx.S.demand = { available: false };
ok(run('specDemand(spec)').state === 'none', 'unavailable is none');
ok(!/lookup|zips=/.test(lift('specDemand')), 'ZIP only: no area sums');

// Key fields and strength.
ctx.S.profile = { accepting_new_patients: false, telehealth: null }; ctx.S.insurance = [{}];
const k = run('keyFields()');
ok(k.length === 3 && k[0][1] === true && k[1][1] === true && k[2][1] === false, 'false counts as set, null does not');
const own = run('listingStrength({phone:"1"}, [], [{latitude:1,longitude:2}])');
const added = run('listingStrength({phone:"1"}, [], null)');
ok(own.items.length === 7 && added.items.length === 6, 'an added NPI has no map-pin item');
ok(added.items.every(i => i[0] !== 'Pinned on the map'), 'pin item left out for added NPIs');

// Wiring checks on the source.
ok(/VIEWS\.market = function/.test(src) && /var href = '#\/' \+ n\[0\];/.test(src), 'Market opens inside the portal');
ok(/if \(done === N\) return null;/.test(src), 'checklist hides only when every step is done');
ok(/'See your market', seenMarket\(\)/.test(src) && /'Verify your email', true/.test(src), 'checklist has the plan\'s steps');
ok(/timeout: 24000/.test(src), 'market-score client wait exceeds its 20s server ceiling');
ok(/market-model\.js/.test(readFileSync('v2/portal.html', 'utf8')), 'portal loads market-model.js for the evidence line');

// Search counts are hidden from practices until real patients are counted.
ctx.session = null; vm.runInContext(lift('searchesShown') + ';' + lift('adminSearchNote'), ctx);
const shown = (d, sess) => { ctx.S.demand = d; ctx.session = sess; return run('searchesShown()'); };
ok(!shown({ available: false }, { role: 'provider' }) && !shown(null, { role: 'provider' }) && !shown({ available: false }, { viewer: true, staff: true }), 'a practice or viewer sees no search counts while they are closed');
ok(shown({ available: true, admin_only: true }, { admin: true }) && /Admin only/.test(run('adminSearchNote()')), 'the admin sees them, marked');
ok(shown({ available: true }, { role: 'provider' }) && run('adminSearchNote()') === null, 'they return for practices once the server opens them');
const uses = src.split('\n').filter(l => /'Patient searches'|demandCard\(\)\)|Patients searching for your specialty/.test(l));
ok(uses.length === 4 && uses.every(l => /searchesShown\(\)|S\.demand\.available|!sd \?/.test(l)), 'every search tile and card is behind the check: ' + uses.length);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
