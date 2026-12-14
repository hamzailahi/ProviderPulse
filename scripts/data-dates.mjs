#!/usr/bin/env node
// The "Data as of" dates the site shows (UX plan 0.7, 2026-12-14).
// Scheduled import jobs record what they loaded in v2/data-dates.json; the
// panel (v2/assets/data-dates.js) reads that file. Dates only: no counts, no
// names, nothing from the database.
//
//   node scripts/data-dates.mjs set <key> [as_of] [--file F] [--today YYYY-MM-DD]
//     prints "changed" or "unchanged". With an as_of equal to the stored
//     one nothing changes (a monthly job that found the same release does not
//     move "updated", and makes no deploy).
//   node scripts/data-dates.mjs --check [--file F]   shape check, for CI
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const KEYS = [
  'nppes', 'medicare_addresses', 'medicare_activity', 'medicare_enrollment',
  'medicare_advantage', 'leie', 'census_acs', 'sahie', 'cdc_places',
  'zip_county', 'drive_time', 'benchmarks',
];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_FILE = join(ROOT, 'v2', 'data-dates.json');

export function cleanAsOf(s) {
  const t = String(s ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim();
  return t.slice(0, 60) || null;
}

export function validate(doc) {
  const errs = [];
  if (!doc || typeof doc !== 'object') return ['not an object'];
  if (doc.updated != null && !DATE.test(doc.updated)) errs.push('bad top-level updated');
  const src = doc.sources;
  if (!src || typeof src !== 'object') return errs.concat('no sources');
  for (const [k, v] of Object.entries(src)) {
    if (!KEYS.includes(k)) errs.push(`unknown key ${k}`);
    if (!v || !DATE.test(v.updated || '')) errs.push(`${k}: bad updated`);
    if (v && v.as_of != null && (typeof v.as_of !== 'string' || v.as_of !== cleanAsOf(v.as_of))) errs.push(`${k}: bad as_of`);
    for (const f of Object.keys(v || {})) if (!['updated', 'as_of'].includes(f)) errs.push(`${k}: extra field ${f}`);
  }
  return errs;
}

// Returns the new document, or null when nothing changes.
export function setSource(doc, key, asOf, today) {
  if (!KEYS.includes(key)) throw new Error(`unknown key ${key} (known: ${KEYS.join(', ')})`);
  if (!DATE.test(today)) throw new Error(`bad date ${today}`);
  const a = cleanAsOf(asOf);
  const sources = { ...(doc?.sources || {}) };
  const old = sources[key];
  if (old && a && old.as_of === a) return null;
  if (old && !a && old.updated === today && old.as_of == null) return null;
  sources[key] = a ? { updated: today, as_of: a } : { updated: today };
  const sorted = Object.fromEntries(KEYS.filter(k => sources[k]).map(k => [k, sources[k]]));
  return { updated: today, sources: sorted };
}

function arg(name) { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; }

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const file = arg('--file') || DEFAULT_FILE;
  const doc = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { sources: {} };
  if (process.argv.includes('--check')) {
    const errs = validate(doc);
    if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
    console.log(`data dates ok (${Object.keys(doc.sources).length} sources)`);
  } else if (process.argv[2] === 'set') {
    const pos = process.argv.slice(3).filter((x, i, a) => !x.startsWith('--') && !(a[i - 1] || '').startsWith('--'));
    const today = arg('--today') || new Date().toISOString().slice(0, 10);
    const next = setSource(doc, pos[0], pos[1], today);
    if (!next) { console.log('unchanged'); process.exit(0); }
    writeFileSync(file, JSON.stringify(next, null, 2) + '\n');
    console.log('changed');
  } else {
    console.error('usage: data-dates.mjs set <key> [as_of] | --check');
    process.exit(2);
  }
}
