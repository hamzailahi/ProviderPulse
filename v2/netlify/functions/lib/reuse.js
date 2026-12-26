// Figures kept between requests (2026-12-26). A warm function instance scored
// every ZIP by rereading the same whole state and the same national rates. Those
// change monthly at most, so they are kept here, in the instance's memory only.
//
// Three rules, all enforced below:
//   1. Only a whole read is kept. A reader returns null for anything that failed
//      or was cut short, and null is handed back but never stored.
//   2. Every request checks for newer data. `current(value)` compares the kept
//      copy with something read fresh in the same request (the ZIP's own row, the
//      newest row of a table); false means read again now.
//   3. Nothing is kept while a job may still be writing. `settled(value)` is false
//      when the newest row is under an hour old, so half an import is never kept.
// Past MAX_AGE_MS a copy is read again whatever the checks say. A deploy, which
// every import that moves a date makes, starts with nothing kept.
'use strict';

const MAX_AGE_MS = 10 * 60 * 1000;
const SETTLE_MS = 60 * 60 * 1000;
const MAX_KEPT = 24;
const kept = new Map(), reading = new Map();

// The newest of the rows' own timestamps is at least an hour old. Rows with no
// timestamp cannot show that they are settled, so they are not kept.
function settled(rows, field) {
  let newest = 0;
  for (const r of rows || []) { const t = Date.parse(r && r[field]); if (t > newest) newest = t; }
  return newest > 0 && Date.now() - newest >= SETTLE_MS;
}

async function reuse(key, { read, current, settled: done }) {
  const hit = kept.get(key);
  if (hit && Date.now() - hit.at < MAX_AGE_MS && await current(hit.value)) return hit.value;
  if (hit) kept.delete(key);
  // Requests for the same state at the same time share one read.
  if (!reading.has(key)) {
    const at = Date.now();
    const job = Promise.resolve().then(read).then(value => {
      if (value != null && (!done || done(value))) {
        kept.set(key, { at, value });
        if (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value);
      }
      return value;
    }).finally(() => reading.delete(key));
    reading.set(key, job);
  }
  return reading.get(key);
}
function clear() { kept.clear(); reading.clear(); }

module.exports = { reuse, settled, clear, MAX_AGE_MS, SETTLE_MS, _kept: kept };
