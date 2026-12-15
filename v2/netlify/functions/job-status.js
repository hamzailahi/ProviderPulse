// job-status.js
// Staff only (2026-12-15, UX plan 3.3 and 3.1, the user's choices: admin and
// STAFF_EMAILS, not viewer accounts; job dates from committed files only, no
// GitHub token). Answers the staff status page (status.html):
//
//   jobs:   each data source's last change, from data-dates.json (written by
//           the import jobs themselves and deployed with the site, so a job
//           that stopped shows here as stale), plus the ZIP market scores'
//           newest run_date read from the database. Each carries the most days
//           it should go between changes and a state: ok, late, or unknown.
//   events: product_events (migration 063) for the last 30 days, totals per
//           page, kind and name, a daily page-view series, and the measures
//           the UX plan tracks weekly where the counters can answer them.
//
// A failed read is reported as failed, never as zero or "ok".
//
// GET -> {jobs, events, generated}
//
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, STAFF_EMAILS, ADMIN_EMAILS,
//      VIEWER_EMAILS

const { getUser, isStaff, isViewer, isAdmin } = require('./lib/auth');

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Content-Type': 'application/json'
};

// key, label, the job that writes it, most days between changes (null: run by
// hand, never late). A source that only changes when its publisher releases
// (yearly files) gets a year, even where the job itself runs monthly.
const JOBS = [
  ['nppes', 'Provider registry (NPPES)', 'nppes-refresh.yml, Wednesdays', 10],
  ['medicare_addresses', 'Medicare practice addresses', 'address-check.yml, monthly on the 4th', 40],
  ['medicare_activity', 'Medicare billing activity', 'import-medicare-activity, monthly (yearly CMS release)', 400],
  ['medicare_enrollment', 'Medicare enrollment by county', 'import-medicare-enrollment, monthly on the 18th', 40],
  ['medicare_advantage', 'Medicare Advantage plans', 'import-medicare-advantage-payers, monthly on the 22nd', 40],
  ['leie', 'Exclusion list (OIG LEIE)', 'import-leie, monthly on the 8th', 40],
  ['census_acs', 'Census demographics (ACS)', 'import-census-acs, yearly in January', 400],
  ['sahie', 'Uninsured estimates (SAHIE)', 'import-sahie, yearly in September', 400],
  ['cdc_places', 'Health measures (CDC PLACES)', 'import-cdc-places, yearly in September', 400],
  ['zip_county', 'ZIP to county crosswalk', 'import-zip-county-crosswalk, quarterly', 100],
  ['drive_time', 'Drive-time access', 'access-dry-run.yml, run by hand', null],
  ['benchmarks', 'National benchmarks', 'build-market-benchmarks, quarterly', 100]
];
const EVENT_DAYS = 30;

function stateFor(date, maxDays, today) {
  if (!date) return 'unknown';
  if (maxDays == null) return 'ok';
  const age = Math.floor((Date.parse(today) - Date.parse(date)) / 86400000);
  return age > maxDays ? 'late' : 'ok';
}

function loadDates() {
  try { return require('../../data-dates.json'); } catch { return null; }
}

// Totals and the weekly measures, from raw rows. Exported for the tests.
function summarise(rows) {
  const totals = {}, views = {};
  for (const r of rows) {
    const k = r.page + '|' + r.kind + '|' + r.name;
    totals[k] = (totals[k] || 0) + Number(r.n || 0);
    if (r.kind === 'view') views[r.day] = (views[r.day] || 0) + Number(r.n || 0);
  }
  const t = (page, kind, name) => totals[page + '|' + kind + '|' + name] || 0;
  const per100 = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
  return {
    totals: Object.keys(totals).sort().map(k => { const [page, kind, name] = k.split('|'); return { page, kind, name, n: totals[k] }; }),
    views_by_day: Object.keys(views).sort().map(day => ({ day, n: views[day] })),
    measures: [
      { label: 'Patient searches that open a detail sheet, per 100 searches', value: per100(t('app', 'step', 'sheet_open'), t('app', 'step', 'search_run')) },
      { label: '"Could not load" patient searches, per 100 searches', value: per100(t('app', 'error', 'search_failed'), t('app', 'step', 'search_run')) },
      { label: 'Portal visits that open the market summary, per 100 portal views', value: per100(t('portal', 'step', 'market_open'), t('portal', 'view', 'page')) },
      { label: 'Callback requests sent from the patient app', value: t('app', 'step', 'callback_sent') },
      { label: 'Provider sign-ups (check email step reached)', value: t('auth', 'step', 'signup_done') },
      { label: 'Dashboard searches where some listings did not load, per 100 searches', value: per100(t('dashboard', 'error', 'load_partial'), t('dashboard', 'step', 'search_run')) }
    ]
  };
}

const reply = (status, body) => ({ statusCode: status, headers: CORS, body: JSON.stringify(body) });

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: CORS, body: '' };
  if (event.httpMethod !== 'GET') return reply(405, { error: 'GET only' });
  const env = process.env;
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return reply(503, { error: 'Not configured' });

  const user = await getUser(env, event);
  if (!user) return reply(401, { error: 'Sign in first' });
  // Staff and the admin; a viewer counts as staff elsewhere but not here.
  if (!(isAdmin(env, user) || (isStaff(env, user) && !isViewer(env, user)))) return reply(403, { error: 'Staff only' });

  const svc = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` };
  const today = new Date().toISOString().slice(0, 10);

  const dates = loadDates();
  const src = dates && dates.sources ? dates.sources : null;
  const jobs = JOBS.map(([key, label, job, maxDays]) => {
    const v = src ? src[key] : null;
    const date = v && v.updated ? v.updated : null;
    return { key, label, job, max_days: maxDays, updated: date, as_of: v && v.as_of ? v.as_of : null,
      state: src ? stateFor(date, maxDays, today) : 'unknown', source: 'data-dates.json' };
  });

  // ZIP market scores: the newest run in the table itself.
  const zs = { key: 'zip_scores', label: 'ZIP market scores', job: 'zip-scores.yml, monthly on the 16th', max_days: 40, source: 'database' };
  try {
    const r = await fetch(`${env.SUPABASE_URL}/rest/v1/zip_market_scores?select=run_date&order=run_date.desc&limit=1`,
      { headers: svc, signal: AbortSignal.timeout(8000) });
    const rows = r.ok ? await r.json() : null;
    if (!Array.isArray(rows)) { zs.updated = null; zs.state = 'failed'; }
    else { zs.updated = rows[0] ? rows[0].run_date : null; zs.state = stateFor(zs.updated, zs.max_days, today); }
  } catch { zs.updated = null; zs.state = 'failed'; }
  jobs.push(zs);

  // Product events, last 30 days.
  let events;
  try {
    const since = new Date(Date.now() - EVENT_DAYS * 86400000).toISOString().slice(0, 10);
    const r = await fetch(`${env.SUPABASE_URL}/rest/v1/product_events?select=day,page,kind,name,n&day=gte.${since}&order=day.asc&limit=10000`,
      { headers: svc, signal: AbortSignal.timeout(8000) });
    const rows = r.ok ? await r.json() : null;
    events = Array.isArray(rows) ? { days: EVENT_DAYS, since, ...summarise(rows) }
      : { days: EVENT_DAYS, failed: true, detail: 'HTTP ' + r.status };
  } catch (e) { events = { days: EVENT_DAYS, failed: true, detail: e.name || 'error' }; }

  return reply(200, { generated: new Date().toISOString(), dates_file: dates ? dates.updated || null : null, jobs, events });
};

exports._summarise = summarise;
exports._stateFor = stateFor;
exports.JOBS = JOBS;
