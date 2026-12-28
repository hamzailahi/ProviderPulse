#!/usr/bin/env node
// Writes v2/assets/big-cities.js: the ZIPs of each city that has more listings than
// the dashboard map can hold (2026-12-28). The dashboard then asks for counts by ZIP
// at once, in place of loading 25,000 listings first and finding out.
//
//   node scripts/build-big-cities.mjs            read the live tables, rewrite the file
//   node scripts/build-big-cities.mjs --check    no network: the file is whole
//
// A city in PARTS is always in the file: its own name finds only some of it.
// CANDIDATES are the 50 largest US cities and others with large hospitals. A big city
// that is missing here still works: the page finds its ZIPs from its listings, slower.
// Reads through the public key. A page that fails three times stops the run and leaves
// the file as it was. Run it again after a large NPPES change, about twice a year.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const FILE = new URL('../v2/assets/big-cities.js', import.meta.url);
const LIVE = { url: 'https://khkmdultmrggpfvkbfzj.supabase.co', key: 'sb_publishable_20jR_VjWJuUyj2_oiaHeZg_8VWHlJbQ' };
const OVER = 25000;      // the page loads at most 25,000 of a kind; a city under that loads whole, as before
export const CANDIDATES = ('Los Angeles, CA|Chicago, IL|Houston, TX|Phoenix, AZ|Philadelphia, PA|San Antonio, TX|San Diego, CA|Dallas, TX|Jacksonville, FL|Fort Worth, TX|Austin, TX|San Jose, CA|' +
  'Charlotte, NC|Columbus, OH|Indianapolis, IN|San Francisco, CA|Seattle, WA|Denver, CO|Oklahoma City, OK|Nashville, TN|Washington, DC|El Paso, TX|Las Vegas, NV|Boston, MA|Detroit, MI|Louisville, KY|' +
  'Portland, OR|Memphis, TN|Baltimore, MD|Milwaukee, WI|Albuquerque, NM|Tucson, AZ|Fresno, CA|Sacramento, CA|Atlanta, GA|Mesa, AZ|Kansas City, MO|Raleigh, NC|Colorado Springs, CO|Omaha, NE|Miami, FL|' +
  'Virginia Beach, VA|Long Beach, CA|Oakland, CA|Minneapolis, MN|Bakersfield, CA|Tulsa, OK|Tampa, FL|Arlington, TX|Aurora, CO|Cleveland, OH|Pittsburgh, PA|Cincinnati, OH|Saint Louis, MO|Orlando, FL|' +
  'Rochester, NY|Salt Lake City, UT|Grand Rapids, MI|Birmingham, AL|Richmond, VA|Ann Arbor, MI|Madison, WI|Rochester, MN|Durham, NC|New Orleans, LA|Buffalo, NY').split('|');
// Parts of a city whose mail carries their own name. Found on 2026-12-28 by asking the map
// service which city holds the middle of each ZIP beside a city's own (4 miles out, then again
// from each one found). A name is here only when it is a neighborhood: Beverly Hills, Gardena,
// Scottsdale and Miami Beach are cities, whichever side of a line their ZIP's middle is on.
export const PARTS = {
  'Los Angeles, CA': ('Van Nuys|Venice|San Pedro|North Hollywood|N Hollywood|Encino|Sherman Oaks|Studio City|Tarzana|Woodland Hills|Reseda|Northridge|Granada Hills|Canoga Park|West Hills|Winnetka|Chatsworth|' +
    'Porter Ranch|North Hills|Mission Hills|Panorama City|Pacoima|Arleta|Sun Valley|Sunland|Tujunga|Sylmar|Lake View Terrace|Lake Balboa|Valley Village|Valley Glen|Toluca Lake|Pacific Palisades|Playa Del Rey|Playa Vista|Wilmington|Harbor City').split('|'),
  'San Diego, CA': ['La Jolla', 'San Ysidro'],
  'Boston, MA': ['Allston', 'Brighton', 'Charlestown', 'Dorchester', 'Dorchester Center', 'East Boston', 'Hyde Park', 'Jamaica Plain', 'Mattapan', 'Roslindale', 'Roxbury', 'Roxbury Crossing', 'South Boston', 'West Roxbury'],
  'Houston, TX': ['Kingwood'],
  'Memphis, TN': ['Cordova'],
  'Nashville, TN': ['Antioch', 'Madison', 'Hermitage', 'Old Hickory', 'Joelton']
};
// Cities of their own that share ZIPs with a bigger one: the ZIP goes to the name more of its organizations give.
export const SEPARATE = { 'Miami, FL': ['Miami Beach', 'Coral Gables'] };
const SHORT = { Saint: 'ST', Fort: 'FT', Mount: 'MT' };

async function page(path, from) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`${LIVE.url}/rest/v1/${path}&limit=1000&offset=${from}`, { headers: { apikey: LIVE.key } });
      const b = r.ok ? await r.json() : null;
      if (Array.isArray(b)) return b;
    } catch (e) { /* tried again */ }
  }
  throw new Error('did not load: ' + path.slice(0, 120));
}
async function every(path) { const out = []; for (let at = 0; ; at += 1000) { const b = await page(path, at); out.push(...b); if (b.length < 1000) return out; } }

async function cityOf(name, cityZips) {
  const [city, st] = name.split(', '), up = city.toUpperCase(), first = city.split(' ')[0];
  const names = [up, ...(SHORT[first] ? [up.replace(first.toUpperCase(), SHORT[first])] : [])];
  const all = {}, people = {};
  const count = async list => {
    const n = {};
    for (const r of list.length ? await every(`clinics?city=in.(${list.map(n => encodeURIComponent('"' + n.toUpperCase() + '"')).join(',')})&state=eq.${st}&select=zip`) : []) {
      const z = String(r.zip || '').slice(0, 5).padStart(5, '0'); n[z] = (n[z] || 0) + 1;
    }
    return n;
  };
  const named = await count([...names, ...(PARTS[name] || [])]), other = await count(SEPARATE[name] || []);
  for (const z in other) if (other[z] >= (named[z] || 0)) delete named[z];
  const zips = Object.keys(named).filter(z => named[z] >= 3);
  for (let i = 0; i < zips.length; i += 12) for (const r of await every(`listing_counts_zip?zip=in.(${zips.slice(i, i + 12).join(',')})&select=zip,src,n&order=k`)) {
    const by = r.src === 'c' ? all : people; by[r.zip] = (by[r.zip] || 0) + r.n;
  }
  const mine = cityZips(named, all), sum = o => mine.reduce((a, z) => a + (o[z] || 0), 0);
  // How many clinicians give this city: too slow to count by name, so each ZIP's share of
  // organizations that do stands in for its share of clinicians.
  const byName = zips.reduce((a, z) => a + (people[z] || 0) * Math.min(1, named[z] / (all[z] || 1)), 0), orgs = Object.values(named).reduce((a, b) => a + b, 0);
  return { name, zips: mine, over: byName > OVER || orgs > OVER || !!PARTS[name], clinicians: sum(people), organizations: sum(all) };
}

export function problems(big) {
  const out = [], seen = Object.keys(big.ZIPS || {});
  if (seen.length < 20) out.push('only ' + seen.length + ' cities');
  if (!/^\d{4}-\d\d-\d\d$/.test(big.AS_OF || '')) out.push('no date');
  for (const k of seen) {
    const z = big.ZIPS[k].split(' ');
    if (!/^[A-Z][A-Za-z ]+, [A-Z]{2}$/.test(k) || z.length < 5 || z.some(x => !/^\d{5}$/.test(x)) || new Set(z).size !== z.length) out.push(k + ' is damaged');
  }
  return out;
}

async function main() {
  const require = createRequire(import.meta.url);
  if (process.argv.includes('--check')) {
    const p = problems(require(FILE.pathname));
    console.log(p.length ? 'big-cities.js: ' + p.join('; ') : 'big-cities.js is whole');
    process.exit(p.length ? 1 : 0);
  }
  const { cityZips } = require('../v2/assets/places.js');
  const got = []; let next = 0;
  await Promise.all(Array.from({ length: 5 }, async () => { while (next < CANDIDATES.length) { const c = CANDIDATES[next++]; got.push(await cityOf(c, cityZips)); } }));
  if (process.env.BIG_CITIES_ALL) writeFileSync(process.env.BIG_CITIES_ALL, JSON.stringify(got));     // for looking at the smaller ones
  const big = got.filter(x => x.over).sort((a, b) => a.name < b.name ? -1 : 1);
  big.forEach(x => console.log(`${x.name}: ${x.zips.length} ZIPs, ${x.clinicians.toLocaleString()} clinicians, ${x.organizations.toLocaleString()} organizations`));
  const src = readFileSync(FILE, 'utf8'), a = '  // table:start\n', b = '  // table:end\n';
  const body = `  var AS_OF = '${new Date().toISOString().slice(0, 10)}';\n  var ZIPS = {\n${big.map(x => `    '${x.name}': '${x.zips.join(' ')}'`).join(',\n')}\n  };\n`;
  writeFileSync(FILE, src.slice(0, src.indexOf(a) + a.length) + body + src.slice(src.indexOf(b)));
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main();
