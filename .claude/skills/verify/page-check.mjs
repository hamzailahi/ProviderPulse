#!/usr/bin/env node
// Opens every page of the checked-out site on a desktop and a phone and reports
// script errors, missing files, sideways scrolling and blank pages, with a
// screenshot of each. Local and write-free: v2/ is served from disk with
// netlify.toml's rewrites, and every function and data host answers "failed",
// so it also shows what a visitor sees when the data cannot load. Map and chart
// libraries come from npm (cached in the temp folder), never from the CDNs. Real data is
// the live audits' job (see SKILL.md).
//
// Run: node .claude/skills/verify/page-check.mjs [outdir] [page ...]
// Needs playwright (preinstalled in Claude's cloud sessions).
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../../..');
const site = path.join(root, 'v2');
const [out = path.join(root, 'verify-out'), ...only] = process.argv.slice(2);
mkdirSync(out, { recursive: true });

let playwright;
try { playwright = createRequire(import.meta.url)('playwright'); }
catch {
  try { playwright = createRequire(path.join(process.env.NODE_PATH || '/opt/node22/lib/node_modules', 'x.js'))('playwright'); }
  catch { console.error('playwright is not installed here, so nothing was checked.'); process.exit(2); }
}

// Rewrites come from netlify.toml, so a changed route is checked as it will ship.
const toml = readFileSync(path.join(site, 'netlify.toml'), 'utf8');
const rules = toml.split('[[redirects]]').slice(1).map(b => ({
  from: b.match(/^\s*from\s*=\s*"(.*?)"/m)?.[1], to: b.match(/^\s*to\s*=\s*"(.*?)"/m)?.[1],
  status: Number(b.match(/^\s*status\s*=\s*(\d+)/m)?.[1] || 301), force: /^\s*force\s*=\s*true/m.test(b),
}));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const file = p => { const f = path.join(site, p); return f.startsWith(site + path.sep) && existsSync(f) && statSync(f).isFile() ? f : null; };
const server = createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const send = (f, status = 200) => { res.writeHead(status, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(readFileSync(f)); };
  if (p.startsWith('/.netlify/')) { res.writeHead(503, { 'content-type': 'application/json' }); return res.end('{"error":"page check: no functions here"}'); }
  const rule = rules.find(r => r.from === p);
  const own = file(p);
  if (own && !rule?.force) return send(own);
  if (rule && rule.status >= 300 && rule.status < 400) { res.writeHead(rule.status, { location: rule.to }); return res.end(); }
  if (rule && file(rule.to)) return send(file(rule.to), rule.status);
  return send(file('404.html'), 404);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

// A CDN address to the same file in the npm package, or null.
const cache = path.join(tmpdir(), 'pp-page-check'), packed = new Map();
function library(u) {
  const m = u.href.match(/^https:\/\/(?:unpkg\.com|cdn\.jsdelivr\.net\/npm)\/([\w.-]+@[\w.-]+)\/([^?]+)/);
  const c = u.href.match(/^https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/(\w+)\/([\d.]+)\/([^?]+)/);
  if (!m && !c) return null;
  const [pkg, f] = m ? [m[1], m[2]] : [`${c[1].toLowerCase()}@${c[2]}`, c[3]];
  if (!packed.has(pkg)) {
    const dir = path.join(cache, pkg);
    try {
      if (!existsSync(path.join(dir, 'package'))) {
        mkdirSync(dir, { recursive: true });
        const tgz = execFileSync('npm', ['pack', '--silent', '--ignore-scripts', pkg], { cwd: dir, encoding: 'utf8', timeout: 60000 }).trim().split('\n').pop();
        execFileSync('tar', ['-xzf', tgz], { cwd: dir });
      }
      packed.set(pkg, path.join(dir, 'package'));
    } catch { packed.set(pkg, null); }
  }
  const dir = packed.get(pkg);
  return dir && [f, 'dist/' + f, f.replace('.min.', '.')].map(x => path.join(dir, x)).find(existsSync) || null;
}

// 'admin' opens the portal's read-only demo practice and the dashboard; 'es' is a signed-out visitor in Spanish.
const PAGES = [
  ['home', '/'], ['home-es', '/', 'es'], ['patient', '/find'], ['patient-es', '/find', 'es'], ['providers', '/providers'], ['signin', '/signin'], ['join', '/join?role=provider'],
  ['portal', '/portal', 'admin'], ['dashboard', '/dashboard', 'admin'], ['dashboard-noportal', '/dashboard', 'staff'], ['status', '/status', 'admin'],
  ['review', '/admin-review.html', 'admin'], ['notfound', '/no-such-page'],
].filter(([n]) => !only.length || only.includes(n) || only.includes(n.split('-')[0]));
if (!PAGES.length) { console.error('No page by that name.'); process.exit(2); }

const { chromium, devices } = playwright;
const browser = await chromium.launch();
const SIZES = { desktop: { viewport: { width: 1366, height: 900 } }, phone: { ...devices['iPhone 13'] } };
let problems = 0;
const jobs = Object.keys(SIZES).flatMap(size => PAGES.map(p => [size, ...p]));
const lines = [];
async function check([size, name, url, role]) {
  const found = [];
  const ctx = await browser.newContext(SIZES[size]);
  // 'staff' is an account with no portal: the bar has no "Back to my portal".
  if (role === 'es') await ctx.addInitScript(() => localStorage.setItem('pp.lang', 'es'));
  else if (role) await ctx.addInitScript(role => sessionStorage.setItem('pp.session.v1', JSON.stringify({
    access_token: 'check', refresh_token: 'check', role: role === 'staff' ? 'staff' : 'provider', staff: true, admin: true, expiresAt: Date.now() + 36e5 })), role);
  await ctx.route(u => u.origin !== base, r => {
    const f = library(new URL(r.request().url()));
    if (f) return r.fulfill({ body: readFileSync(f), contentType: TYPES[path.extname(f)], headers: { 'access-control-allow-origin': '*' } });
    if (/unpkg|jsdelivr|cdnjs/.test(r.request().url())) found.push('library not available: ' + r.request().url());
    return r.abort();
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => found.push('script error: ' + e.message.split('\n')[0]));
  page.on('response', r => {
    const u = new URL(r.url());
    if (r.status() >= 400 && u.origin === base && !u.pathname.startsWith('/.netlify/') && r.request().resourceType() !== 'document') found.push('missing file: ' + u.pathname);
  });
  try {
    const res = await page.goto(base + url, { waitUntil: 'load', timeout: 30000 });
    await page.waitForTimeout(2500);
    const want = name === 'notfound' ? 404 : 200;
    if (res.status() !== want) found.push(`answered ${res.status()}, expected ${want}`);
    const at = new URL(page.url()).pathname;
    if (at !== new URL(base + url).pathname) found.push('sent on to ' + at);
    const seen = await page.evaluate(() => ({
      text: document.body.innerText.trim().length,
      wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    if (seen.text < 40) found.push('page looks blank');
    // Words in the top bar never sit on each other (Sign out under Answer, 2026-12-27).
    const hits = await page.evaluate(() => {
      const box = [...document.querySelectorAll('#topbar-v2 .brand-link, #topbar-v2 .right > *, #back-portal, #places button')].map(e => [e.textContent.trim(), e.getBoundingClientRect(), getComputedStyle(e).visibility]).filter(x => x[1].width && x[1].height && x[2] !== 'hidden');
      return box.flatMap(([a, r], i) => box.slice(i + 1).filter(([, s]) => Math.min(r.right, s.right) - Math.max(r.left, s.left) > 1 && Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top) > 1).map(([b]) => a + ' / ' + b));
    });
    if (hits.length) found.push('overlap in the top bar: ' + hits.join(', '));
    if (seen.wide > 1) found.push(`scrolls sideways by ${seen.wide}px`);
    // Patient search: the highlight fits the chosen tab after the Spanish words are in and after
    // a resize (it kept the English width, 2026-12-28), and on a desktop the page is one screen.
    if (name.startsWith('patient')) {
      const look = async when => {
        const m = await page.evaluate(() => {
          const r = s => document.querySelector(s)?.getBoundingClientRect(), on = r('.mode-tab.on'), pill = r('.mode-pill');
          return { off: on && pill ? Math.max(...['left', 'right', 'top', 'bottom'].map(k => Math.abs(on[k] - pill[k]))) : null, tall: document.documentElement.scrollHeight - innerHeight };
        });
        if (m.off === null) found.push('no highlighted tab ' + when);
        else if (m.off > 1.5) found.push(`tab highlight off by ${Math.round(m.off)}px ${when}`);
        if (size === 'desktop' && m.tall > 1) found.push(`page is ${m.tall}px taller than the screen ${when}`);
      };
      await look('on opening');
      const v = page.viewportSize();
      for (const width of size === 'desktop' ? [1000, 1440] : [340, 430]) {
        await page.setViewportSize({ width, height: v.height });
        await page.waitForTimeout(150);
        await look(`at ${width} wide`);
      }
      await page.setViewportSize(v);
      await page.waitForTimeout(150);
    }
    // The five next steps share one row or stand one under the other, never one alone (2026-12-28).
    if (name === 'portal' && size === 'desktop') {
      const v = page.viewportSize();
      for (const width of [1440, 1100, 900]) {
        await page.setViewportSize({ width, height: v.height });
        await page.waitForTimeout(150);
        const tops = await page.evaluate(() => [...document.querySelectorAll('.ns-step')].map(e => Math.round(e.getBoundingClientRect().top)));
        const rows = new Set(tops).size;
        if (!tops.length) found.push('no next steps to check');
        else if (rows !== 1 && rows !== tops.length) found.push(`next steps uneven at ${width} wide: ${tops.length} in ${rows} rows`);
      }
      await page.setViewportSize(v);
      await page.waitForTimeout(150);
    }
    // A closed help bubble takes no room, so it cannot make its panel scroll sideways (2026-12-28).
    if (name === 'dashboard') {
      const bad = await page.evaluate(() => [...document.querySelectorAll('.pp-tip:not(.on) .pp-pop')].filter(e => getComputedStyle(e).display !== 'none').length);
      if (bad) found.push(bad + ' closed help bubble(s) still take up room');
    }
    await page.screenshot({ path: path.join(out, `${name}-${size}.png`) });
  } catch (e) { found.push('did not open: ' + e.message.split('\n')[0]); }
  const list = [...new Set(found)];
  problems += list.length;
  lines.push(`${list.length ? 'PROBLEM' : 'ok     '} ${size.padEnd(7)} ${name}${list.map(x => '\n          ' + x).join('')}`);
  await ctx.close();
}
// Four pages at a time.
const queue = [...jobs];
await Promise.all([1, 2, 3, 4].map(async () => { while (queue.length) await check(queue.shift()); }));
console.log(lines.sort((a, b) => a.slice(8).localeCompare(b.slice(8))).join('\n'));
await browser.close(); server.close();
console.log(`${problems} problem(s). Screenshots in ${out}`);
process.exit(problems ? 1 : 0);
