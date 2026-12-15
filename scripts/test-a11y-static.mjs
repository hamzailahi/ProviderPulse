// Accessibility and phone pass on the portal and dashboard (UX plan 2.6,
// 2026-12-15). The full check is axe-core plus layout probes in a browser;
// these static checks keep its fixes from slipping back.
import { readFileSync, readdirSync } from 'node:fs';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.error('FAIL', m); } };
for (const f of readdirSync('v2').filter(f => f.endsWith('.html'))) {
  ok(/<html[^>]*\blang="[a-z]{2}"/.test(readFileSync('v2/' + f, 'utf8')), f + ' declares its language');
}
const portal = readFileSync('v2/assets/portal.js', 'utf8');
for (const v of ['fAddr', 'fCity', 'fState', 'fZip']) {
  const m = portal.match(new RegExp(v + " = h\\('input', \\{[^}]*\\}"));
  ok(m && /'aria-label'/.test(m[0]), 'My listing ' + v + ' has an accessible name');
}
ok((portal.match(/class: 'fp-wrap', tabindex: '0', role: 'region', 'aria-label'/g) || []).length === 2, 'scrolling tables take keyboard focus and have a name');
const css = readFileSync('v2/assets/portal.css', 'utf8');
ok(/@media \(max-width: 640px\) \{ \.pmain input, \.pmain select, \.pmain textarea \{ font-size: 16px; \} \}/.test(css), 'portal form controls are 16px on phones');
ok(/\.hrow \.day \{ grid-column: 1 \/ -1; \}/.test(css) && /\.hrow input\[type=time\] \{ min-width: 0; width: 100%; \}/.test(css), 'opening hours fit a phone');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
