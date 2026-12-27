#!/usr/bin/env node
// Migrations the "Concurrent indexes" workflow runs, and the query that proves them.
import { readFileSync, existsSync } from 'node:fs';
let ok = 0, bad = 0;
const check = (name, pass) => { pass ? ok++ : bad++; console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${name}`); };
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const code = sql => sql.split('\n').filter(l => !/^\s*--/.test(l)).join('\n').toLowerCase();

const files = /options: \[([^\]]+)\]/.exec(read('.github/workflows/concurrent-indexes.yml'))[1].split(',').map(s => s.trim());
check('the workflow offers 071', files.includes('071_clinics_search_index.sql'));
for (const f of files) {
  const there = existsSync(new URL('../supabase/migrations/' + f, import.meta.url));
  check(`${f} exists`, there);
  if (!there) continue;
  const sql = code(read('supabase/migrations/' + f));
  check(`${f}: every index is built and dropped without locking its table`, !/create (unique )?index (?!concurrently)/.test(sql) && !/drop index (?!concurrently)/.test(sql));
  const drop = sql.indexOf('drop index');
  if (drop !== -1) {
    const guard = sql.search(/indisvalid[\s\S]*raise exception/), build = sql.indexOf('create index');
    check(`${f}: the old index goes last, after a check that the new one is valid`, build !== -1 && guard > build && drop > guard && sql.lastIndexOf('create index') < guard);
  }
  check(`${f}: row level security, policies and column types are left alone`, !/row level security|policy|alter table|leakproof/.test(sql));
}
const q = code(read('supabase/queries/070_search_speed.sql'));
check('the speed query reads as a visitor, before it explains', q.indexOf('set local role anon;') !== -1 && q.indexOf('set local role anon;') < q.indexOf('explain'));
check('the speed query only reads', !/\b(insert|update|delete|create|drop|alter|grant)\b/.test(q));
check('the builder stops at the first error, so a failed build never reaches the drop', /ON_ERROR_STOP=1/.test(read('scripts/build-indexes.sh')));
console.log(`${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
