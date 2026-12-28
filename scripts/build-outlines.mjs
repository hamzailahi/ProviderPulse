#!/usr/bin/env node
/* ZIP outlines in small files (2026-12-28). One state was one file, 80 MB for Texas, so a Houston
 * search waited for all of Texas. This writes v2/assets/outlines/<first three digits>.json, thinned
 * to about 20 meters, and index.json with the box each file covers. Census ZIP areas, public domain.
 *
 *   node scripts/build-outlines.mjs                 write every file (about a minute)
 *   node scripts/build-outlines.mjs --check         the files on disk are whole (offline)
 *
 * The lines do not change between runs: rerun only for a newer Census source.
 */
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
const Outlines = require('../v2/assets/outlines.js');
const DIR = new URL('../v2/assets/outlines/', import.meta.url).pathname;
const BASE = 'https://raw.githubusercontent.com/OpenDataDE/State-zip-code-GeoJSON/master/';
// The states' source has no file for Puerto Rico, so its ZIPs (006, 007, 009) come from here.
const NATIONAL = 'https://raw.githubusercontent.com/uscensusbureau/citysdk/master/v2/GeoJSON/500k/2019/zip-code-tabulation-area.json';
const STATES = 'al_alabama ak_alaska az_arizona ar_arkansas ca_california co_colorado ct_connecticut de_delaware dc_district_of_columbia fl_florida ga_georgia hi_hawaii id_idaho il_illinois in_indiana ia_iowa ks_kansas ky_kentucky la_louisiana me_maine md_maryland ma_massachusetts mi_michigan mn_minnesota ms_mississippi mo_missouri mt_montana ne_nebraska nv_nevada nh_new_hampshire nj_new_jersey nm_new_mexico ny_new_york nc_north_carolina nd_north_dakota oh_ohio ok_oklahoma or_oregon pa_pennsylvania ri_rhode_island sc_south_carolina sd_south_dakota tn_tennessee tx_texas ut_utah vt_vermont va_virginia wa_washington wv_west_virginia wi_wisconsin wy_wyoming';

export function problems(dir = DIR) {
  const out = [], index = JSON.parse(readFileSync(dir + 'index.json', 'utf8')), files = readdirSync(dir).filter(f => /^\d{3}\.json$/.test(f)).map(f => f.slice(0, 3));
  let zips = 0;
  if (files.length !== Object.keys(index).length) out.push(`${files.length} files, ${Object.keys(index).length} in the index`);
  for (const p of files) {
    const b = index[p], list = JSON.parse(readFileSync(dir + p + '.json', 'utf8')).map(Outlines.unpack);
    if (!b) { out.push(p + ' is not in the index'); continue; }
    zips += list.length;
    for (const f of list) {
      const z = f.properties.ZCTA5CE10, rings = f.geometry.type === 'Polygon' ? f.geometry.coordinates : f.geometry.coordinates.flat();
      if (z.slice(0, 3) !== p) out.push(z + ' is in ' + p);
      if (!rings.length || rings.some(r => r.length < 4 || String(r[0]) !== String(r[r.length - 1]))) out.push(z + ' has an open or empty line');
      if (rings.some(r => r.some(c => c[0] < b[0] - 1e-4 || c[1] < b[1] - 1e-4 || c[0] > b[2] + 1e-4 || c[1] > b[3] + 1e-4))) out.push(z + ' leaves the box of ' + p);
    }
  }
  if (zips < 33000) out.push(`only ${zips} ZIPs`);
  return { out, zips, files: files.length };
}

async function get(url) {
  for (let i = 0; ; i++) {
    try { const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
    catch (e) { if (i > 2) throw new Error(url + ': ' + e.message); await new Promise(r => setTimeout(r, 1500)); }
  }
}
async function build() {
  const by = {}, urls = [NATIONAL].concat(STATES.split(' ').map(s => BASE + s + '_zip_codes_geo.min.json'));
  await Promise.all([0, 1, 2].map(async () => {
    while (urls.length) {
      const url = urls.shift(), data = await get(url);
      for (const f of data.features) {
        const p = f.properties, z = String(p.ZCTA5CE10 || p.GEOID10 || '').padStart(5, '0');
        if (!/^\d{5}$/.test(z) || !f.geometry || (url === NATIONAL && !/^00[679]/.test(z))) continue;
        (by[z.slice(0, 3)] ||= {})[z] ||= Outlines.pack(Outlines.thinFeature({ properties: { ZCTA5CE10: z, INTPTLAT10: p.INTPTLAT10, INTPTLON10: p.INTPTLON10 }, geometry: f.geometry }));
      }
    }
  }));
  mkdirSync(DIR, { recursive: true });
  const index = {};
  for (const p of Object.keys(by).sort()) {
    const list = Object.keys(by[p]).sort().map(z => by[p][z]), b = [180, 90, -180, -90];
    for (const x of list) for (const poly of x[3]) for (const r of poly) for (const c of Outlines.line(r)) { b[0] = Math.min(b[0], c[0]); b[1] = Math.min(b[1], c[1]); b[2] = Math.max(b[2], c[0]); b[3] = Math.max(b[3], c[1]); }
    index[p] = b.map(v => Math.round(v * 1e4) / 1e4);
    writeFileSync(DIR + p + '.json', JSON.stringify(list));
  }
  writeFileSync(DIR + 'index.json', JSON.stringify(index));
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  if (!process.argv.includes('--check')) await build();
  const r = problems();
  console.log(`outlines: ${r.zips} ZIPs in ${r.files} files` + (r.out.length ? '\n' + r.out.slice(0, 20).join('\n') : ', whole'));
  process.exit(r.out.length ? 1 : 0);
}
