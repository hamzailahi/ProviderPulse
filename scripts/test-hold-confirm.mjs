// Hold to confirm and the skeleton handoff (2026-12-16).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const H = require('../v2/assets/hold-confirm.js');
let pass = 0, fail = 0;
const t = (name, ok) => { if (ok) pass++; else { fail++; console.log('FAIL', name); } };
const read = f => readFileSync(new URL('../v2/' + f, import.meta.url), 'utf8');

t('fill starts empty', H.fillAt(0) === 0);
t('fill is half way at half the hold', Math.abs(H.fillAt(H.HOLD_MS / 2) - 0.5) < 1e-9);
t('fill stops at full', H.fillAt(H.HOLD_MS * 3) === 1);
t('fill honours a custom length', H.fillAt(750, 1500) === 0.5);
t('drain starts where the hold stopped', H.drainAt(0.6, 0) === 0.6);
t('drain ends empty and never negative', H.drainAt(0.6, H.DRAIN_MS) === 0 && H.drainAt(0.6, H.DRAIN_MS * 4) === 0);

const hc = read('assets/hold-confirm.js');
t('a click with no press falls back to a confirm dialog', /root\.confirm\(hint\)/.test(hc));
t('keyboard holds with Space and Enter', /e\.key !== ' ' && e\.key !== 'Enter'/.test(hc) && /e\.repeat/.test(hc));
t('the button names the hold for screen readers', /press and hold to confirm/.test(hc));

const portal = read('assets/portal.js'), patient = read('assets/patient.js'), admin = read('admin-review.html');
for (const [name, src] of [['portal', portal], ['patient', patient]]) {
  t(name + ': only holdBtn\'s fallback asks with a dialog', (src.match(/window\.confirm\(/g) || []).length === 1 && /function holdBtn[\s\S]{0,300}window\.confirm\(hint\)/.test(src));
}
t('portal: removing an NPI is held', /holdBtn\('btn sm danger', 'Hold to remove',\s*'Removes NPI/.test(portal));
t('portal: removing a location is held', /holdBtn\('btn sm danger', 'Hold to remove', 'Removes this location/.test(portal));
t('patient: deleting a document is held', /holdBtn\('act danger', 'Hold to delete'/.test(patient));
t('patient: cancelling a request is held', /holdBtn\('act danger', 'Hold to cancel'/.test(patient));
t('admin: block and reject are held', /HoldConfirm\.wire\(blockBtn/.test(admin));
t('admin: publishing still asks', /action === 'clear' && !window\.confirm/.test(admin));
for (const f of ['app.html', 'portal.html']) {
  const html = read(f);
  t(f + ' loads the helper before the page script', html.indexOf('hold-confirm.js') > 0 && html.indexOf('hold-confirm.js') < html.indexOf(f === 'app.html' ? 'src="assets/patient.js' : 'src="assets/portal.js'));
}
t('admin-review.html loads the helper', /assets\/hold-confirm\.js/.test(admin));
t('tokens.css styles the fill', /\.hold-fill \{/.test(read('assets/tokens.css')));

// Skeleton handoff: set while loading, used once, first cards only.
t('loading marks the next paint for the handoff', /s\._reveal = true;/.test(patient));
t('the handoff is spent on first use', /var reveal = s\._reveal; s\._reveal = false;/.test(patient));
t('only the first cards reveal', /reveal && i < REVEAL_CARDS/.test(patient));
const find = read('assets/find.css');
t('the reveal ends fully clear', /transparent 0, transparent 34%/.test(find) && /to \{ background-position: 0 0; \}/.test(find));

// Button to progress (2026-12-17).
const P = require('../v2/assets/progress-button.js');
t('progress starts empty', P.fillAt(0, 10000) === 0);
t('progress is about 81% at the expected time', Math.abs(P.fillAt(10000, 10000) - 0.9 * (1 - Math.exp(-2.3))) < 1e-9);
t('progress never reaches the end on its own', P.fillAt(1e9, 10000) < 0.96 && P.fillAt(1e9, 10000) > 0.9);
t('progress only grows', [0, 1, 2, 5, 10, 30].map(x => P.fillAt(x * 1000, 5000)).every((v, i, a) => i === 0 || v >= a[i - 1]));
const dash = read('assets/dashboard-v3.js');
t('the Ask button is the bar while an answer runs', /ProgressButton\.start\(send, \{ label: report \? 'Writing report' : 'Working'/.test(dash));
t('each finished step raises the bar', /bar\.set\(\(hop \+ 1\) \/ \(expectHops \+ 1\)\)/.test(dash));
t('a failed answer empties the bar', /bar\.done\(!slot\.error\)/.test(dash));
t('the report flag is never sent', /defineProperty\(first, 'fresh_report', \{ value: true, enumerable: false \}\)/.test(dash));
t('the accuracy check runs in its own button', /ProgressButton\.start\(barBtn, \{ label: 'Checking your listing'/.test(portal) && /bar\.done\(false\)/.test(portal));
t('both pages load the progress helper before their script', ['index.html', 'portal.html'].every(f => { const x = read(f); return x.indexOf('progress-button.js') > 0 && x.indexOf('progress-button.js') < x.indexOf(f === 'index.html' ? 'src="assets/dashboard-v3.js' : 'src="assets/portal.js'); }));
t('tokens.css styles the bar', /\.pb-fill \{/.test(read('assets/tokens.css')));
// Origin-aware View as menu (2026-12-17).
const sw = read('assets/admin-switch.js');
t('the menu grows from the button, measured without its own scale', /btn\.offsetLeft \+ btn\.offsetWidth \/ 2 - menu\.offsetLeft/.test(sw));
t('the menu still hides after closing', /hideTimer = setTimeout\(function \(\) \{ menu\.hidden = true; \}/.test(sw));
t('reduced motion turns the menu animation off', /prefers-reduced-motion:reduce\)\{#pp-admin \.menu\{transition:none\}/.test(sw));

// Tab pill glide (2026-12-17).
t('the switch remembers the old tab before the view is rebuilt', /pillFrom = pillBox\(modeTabs\);\s*s\.mode = m;/.test(patient));
t('the leading edge moves first, the trailing edge after', /rightward \? 'right 200ms ' \+ lead \+ ', left 340ms ' \+ trail \+ ' 50ms'/.test(patient));
// The words turned Spanish after the pill was placed, and it kept the English width
// (live site, 2026-12-28). Run the real functions on two pretend tabs.
{
  const from = patient.indexOf('var pillFrom = null;'), to = patient.indexOf('// One line under each door');
  const seen = [], events = {}; let fire = null, fontsIn = null;
  const tab = { offsetLeft: 0, offsetTop: 0, offsetWidth: 92, offsetHeight: 44 }, pill = { style: {}, offsetWidth: 0 };
  const wrap = { isConnected: true, clientWidth: 400, querySelector: q => q === '.mode-pill' ? pill : tab, querySelectorAll: () => [tab, {}] };
  const run = new Function('window', 'document', 'ResizeObserver', patient.slice(from, to) + 'return { placePill, watchTabs, repinPill };');
  const f = run({ addEventListener: (k, fn) => { events[k] = fn; } },
    { querySelector: () => wrap, fonts: { ready: { then: fn => { fontsIn = fn; } } } },
    class { constructor(fn) { fire = fn; } observe(e) { seen.push(e); } disconnect() { seen.length = 0; } });
  const width = () => wrap.clientWidth - parseFloat(pill.style.left) - parseFloat(pill.style.right);
  f.placePill(wrap, true); f.watchTabs(wrap);
  t('the pill starts at the tab\'s width', width() === 92);
  tab.offsetWidth = 139; fire();
  t('Spanish words: the pill is measured again', width() === 139);
  tab.offsetWidth = 144; fontsIn();
  t('a late font: the pill is measured again', width() === 144);
  wrap.clientWidth = 300; tab.offsetWidth = 120; events.resize();
  t('a resize: the pill is measured again', width() === 120);
  pill.style.transition = 'gliding'; fire();
  t('a pill already in the right place keeps its glide', pill.style.transition === 'gliding');
  f.watchTabs(wrap);
  t('the tabs and their row are watched, once each', seen.length === 3);
}
t('the pill is hidden from screen readers', /class: 'mode-pill', 'aria-hidden': 'true'/.test(patient));
t('find.css draws the pill behind the tabs', /\.mode-pill \{ position: absolute; z-index: -1;/.test(find));

// The Market page's score card keeps its gap from the card after it (2026-12-28).
t('the Market score card is spaced like the others', /VIEWS\.market = [\s\S]{0,1500}class: 'card stack/.test(portal));

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
