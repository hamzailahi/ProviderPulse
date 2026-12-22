// Compares today's patient search order with the trial score on real public
// listings. Read only: it asks for listings with the public key and the site's
// own published overlay of claimed listings, and writes nothing anywhere.
//   node scripts/ranking-trial/compare.mjs            the summary tables
//   node scripts/ranking-trial/compare.mjs --moves    also who moves in each top 10
// Listings are printed as "Listing A", never by name.
// Behind a proxy, run Node with NODE_USE_ENV_PROXY=1.
import { createRequire } from 'node:module';
import { liveSearch, newSearch } from './live-order.mjs';
import { trialOrder, trialScore, FIT, POINTS } from './score.mjs';
const SPECIALTIES = createRequire(import.meta.url)('../../v2/assets/specialties.js');
const SITE = 'https://providerpulse-v2.netlify.app/.netlify/functions/providers-public?all=1';
const DENSE = '60614';                    // Chicago, Lincoln Park
const ZIPS = ['38017', '38063', '59601', DENSE];
const LABELS = ['Primary care / family doctor', 'Heart / cardiology', 'Skin / dermatology', 'Pediatrics (children)', 'Mental health & counseling'];
const SHORT = ['Primary care', 'Cardiology', 'Dermatology', 'Pediatrics', 'Mental health'];
const PLAN = 'Aetna';
const TOP = 10, PAGE = 25, CLAIM_SHARE = 0.2, DRAWS = 20;
const L = liveSearch(fetch);

// ---- loading -------------------------------------------------------------------
async function load(zip, label, miles) {
  const centre = await L.locateZip(zip);
  if (!centre) throw new Error('could not place ' + zip);
  const codes = L.specialtyCodes(label), box = L.milesBox(centre, miles);
  // Sixteen small boxes in the city, so no table reaches the 6,000 row cap.
  const n = zip === DENSE ? 4 : 1, boxes = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) boxes.push({
    s: box.s + (box.n - box.s) * i / n, n: box.s + (box.n - box.s) * (i + 1) / n,
    w: box.w + (box.e - box.w) * j / n, e: box.w + (box.e - box.w) * (j + 1) / n });
  const rows = [];
  for (const b of boxes) {
    let got = await L.providerBoxQuery(b, L.codeFilter(codes));
    for (let tries = 0; got.failed && tries < 2; tries++) got = await L.providerBoxQuery(b, L.codeFilter(codes));
    if (got.failed || got.truncated) throw new Error(`${zip} ${label}: could not load every listing`);
    rows.push(...got);
  }
  const terms = SPECIALTIES.find(x => x[0] === label)[1].split(',');
  return { zip, label, miles, centre, rows: rows.concat(L.HospitalCampuses.inBox(box)), terms, codeSet: Object.fromEntries(codes.map(c => [c, true])) };
}
function searchFor(d, payer) {
  const s = newSearch(d.label, d.terms, d.miles, payer);
  s.center = d.centre; s.codeSet = d.codeSet;
  s.all = L.buildResults(d.rows, s);
  return s;
}

// ---- the two orders --------------------------------------------------------------
// One card per building, as the live page does it. Items carry the listing as .p.
const keys = new Map();
const keyOf = p => { if (!keys.has(p)) keys.set(p, L.addrKey(p)); return keys.get(p); };
function fold(items) {
  const seen = new Set();
  return items.filter(x => { const k = keyOf(x.p); if (k && seen.has(k)) return false; if (k) seen.add(k); return true; });
}
const facts = p => ({ tier: p.tier, miles: p.miles, takesPlan: p.takes_your_insurance, accepting: p.accepting_new_patients, p });
// Every person in today's order (visibleResults returns cards; .here holds the rest).
const everyone = cards => cards.flatMap(c => [c, ...c.here]).sort((a, b) => a.tier - b.tier || a.miles - b.miles);
const trialCards = (people, ctx) => fold(trialOrder(people.map(facts), ctx)).map(x => x.p);
const avg = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
const mi = x => x == null ? 'n/a' : x.toFixed(2);
const letter = i => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + i % 26);
const KIND = ['the specialty itself', 'nurse practitioner or PA', 'filed under it', 'open to some people only'];

function compare(d, short, payer, moves) {
  const s = searchFor(d, payer), today = L.visible(s).slice(), people = everyone(today);
  const ctx = { radius: d.miles, planChosen: !!payer };
  const trial = trialCards(people, ctx);
  const a = today.slice(0, TOP), b = trial.slice(0, TOP), ka = a.map(p => p.npi), kb = b.map(p => p.npi);
  const out = { zip: d.zip, short, payer: payer || 'none', cards: today.length, claimed: s.all.filter(p => p.registered).length,
    entered: kb.filter(x => !ka.includes(x)).length, moved: kb.filter((x, i) => ka.includes(x) && ka.indexOf(x) !== i).length, n: Math.min(TOP, today.length),
    before: avg(a.map(p => p.miles)), after: avg(b.map(p => p.miles)), notDoctor: [a.filter(p => p.tier > 0).length, b.filter(p => p.tier > 0).length], why: [] };
  // Where the claimed listings' cards sit; one may be tucked under a neighbour's card.
  people.filter(p => p.registered).forEach(p => {
    const spot = list => { const i = list.findIndex(x => x === p || (keyOf(x) && keyOf(x) === keyOf(p))); return `card ${i + 1}${list[i] === p ? '' : ', folded under a neighbour'}`; };
    out.why.push(`   the claimed listing: ${spot(today)} -> ${spot(trial)}  ${p.miles.toFixed(1)} mi, ${KIND[p.tier]}, its plan ${p.takes_your_insurance}, new patients ${p.accepting_new_patients}`);
    // Its own address entry carries no specialty code, so claiming moved it down a
    // group. The same listing with the registry's code back, as a check:
    const row = p.code ? null : d.rows.find(r => String(r.npi) === p.npi && r.taxonomy_code);
    if (row) {
      const fixed = { ...p, code: row.taxonomy_code }; fixed.tier = L.tierOf(fixed, s);
      const again = people.map(x => x === p ? fixed : x).sort((x, y) => x.tier - y.tier || x.miles - y.miles);
      const at = list => { const i = list.findIndex(x => x === fixed || (keyOf(x) && keyOf(x) === keyOf(fixed))); return `card ${i + 1}${list[i] === fixed ? '' : ', folded'}`; };
      out.why.push(`   with its registry specialty code back: ${at(fold(again.map(x => ({ p: x }))).map(x => x.p))} -> ${at(trialCards(again, ctx))}`);
    }
  });
  if (moves) {
    const names = new Map(); [...a, ...b].forEach(p => { if (!names.has(p.npi)) names.set(p.npi, 'Listing ' + letter(names.size)); });
    names.forEach((name, npi) => {
      const i = today.findIndex(p => p.npi === npi) + 1, j = trial.findIndex(p => p.npi === npi) + 1, p = trial[j - 1] || today[i - 1];
      if (i !== j) out.why.push(`   ${name}: ${i || 'folded'} -> ${j || 'folded'}  ${p.miles.toFixed(1)} mi, ${KIND[p.tier]}, score ${trialScore(facts(p), ctx).toFixed(1)}${p.registered ? ', CLAIMED' : ''}`);
    });
  }
  return out;
}

// ---- what claiming would do --------------------------------------------------------
// Almost nobody has claimed yet, so these are pretend claims on real listings,
// each saying yes to the plan and to new patients: the most claiming can do.
function plainPoints(items, ctx) {        // the reading in which unknown earns nothing
  const of = POINTS.fit + POINTS.distance + POINTS.accepting + (ctx.planChosen ? POINTS.plan : 0);
  const sc = x => (POINTS.fit * FIT[x.tier] + POINTS.distance * (1 - x.miles / ctx.radius) + (ctx.planChosen && x.takesPlan ? POINTS.plan : 0) + (x.accepting ? POINTS.accepting : 0)) / of;
  return items.map((x, i) => ({ x, i, s: sc(x), last: x.tier === 3 ? 1 : 0 })).sort((a, b) => a.last - b.last || (Math.abs(b.s - a.s) > 1e-9 ? b.s - a.s : a.i - b.i)).map(o => o.x);
}
const RULES = {
  'unknown earns nothing': (items, ctx) => plainPoints(items, ctx),
  'the trial score': (items, ctx) => trialOrder(items, ctx),
  'with a 1 mile limit': (items, ctx) => trialOrder(items, { ...ctx, claimBoostMiles: 1 }),
  'with a half mile limit': (items, ctx) => trialOrder(items, { ...ctx, claimBoostMiles: 0.5 })
};
function seeded(n) { let a = n; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function claiming(d, planChosen) {
  const s = searchFor(d, ''), blank = everyone(L.visible(s)).map(p => ({ tier: p.tier, miles: p.miles, takesPlan: undefined, accepting: undefined, p }));
  const ctx = { radius: d.miles, planChosen }, res = { zip: d.zip };
  for (const [name, order] of Object.entries(RULES)) {
    const cards = items => fold(order(items, ctx));
    const base = cards(blank), r = res[name] = { drop: [], solo: 0, tried: 0, climb: [], extra: 0, claimedTop: 0, lost: { 10: 0, 25: 0 }, far: 0, miles: 0, baseMiles: avg(base.slice(0, TOP).map(x => x.miles)) };
    const claim = set => blank.map(x => set.has(x.p.npi) ? { ...x, takesPlan: true, accepting: true } : x);
    // One at a time: the listings just below the top 10.
    base.slice(TOP, 60).forEach((x, i) => {
      const at = cards(claim(new Set([x.p.npi]))).findIndex(y => y.p.npi === x.p.npi);
      r.tried++; r.climb.push(TOP + i - at);
      if (at < TOP) { r.solo++; r.extra = Math.max(r.extra, x.miles - base[TOP - 1].miles); }
    });
    // A top 10 listing that claims and says it is not taking new patients.
    base.slice(0, TOP).forEach((x, i) => {
      const said = blank.map(y => y.p === x.p ? { ...y, accepting: false } : y);
      r.drop.push(cards(said).findIndex(y => y.p.npi === x.p.npi || (keyOf(y.p) && keyOf(y.p) === keyOf(x.p))) - i);
    });
    // One practice in five, twenty draws.
    for (let k = 0; k < DRAWS; k++) {
      const rnd = seeded(1000 + k), set = new Set(base.filter(() => rnd() < CLAIM_SHARE).map(x => x.p.npi)), after = cards(claim(set));
      r.claimedTop += after.slice(0, TOP).filter(x => set.has(x.p.npi)).length / Math.min(TOP, after.length) / DRAWS;
      r.miles += avg(after.slice(0, TOP).map(x => x.miles)) / DRAWS;
      const lead = after.slice(0, TOP), stay = new Set(lead.map(x => x.p.npi));
      r.far += base.slice(0, TOP).filter(x => !stay.has(x.p.npi) && !set.has(x.p.npi) && lead.some(y => set.has(y.p.npi) && y.miles - x.miles > 0.5 && y.tier >= x.tier)).length / DRAWS;
      for (const size of [TOP, PAGE]) {
        const now = after.slice(0, size), keep = new Set(now.map(x => x.p.npi));
        // Pushed off by a claimed listing that is farther away and no better a fit.
        r.lost[size] += base.slice(0, size).filter(x => !keep.has(x.p.npi) && !set.has(x.p.npi) && now.some(y => set.has(y.p.npi) && y.miles > x.miles && y.tier >= x.tier)).length / DRAWS;
      }
    }
  }
  return res;
}

// ---- the procedure search, and two other ways to sort it ---------------------------
async function procedure(zip, name, miles) {
  const proc = L.ProcedureFinder.PROCEDURES.find(p => p.label === name), c = await L.locateZip(zip), zips = await L.zipsNear(c, miles);
  if (!zips) throw new Error('ZIPs near ' + zip + ' did not load');
  const rows = await L.inBatches(Object.keys(zips), 10, 4, g => L.tableQuery('cms_procedures_full', 'npi,entity_code,provider_name,first_name,credentials,specialty,address1,city,state,zip,hcpcs_cd,tot_benes,tot_srvcs',
    'zip=in.(' + g.join(',') + ')&hcpcs_cd=in.(' + proc.codes.join(',') + ')&order=npi,hcpcs_cd,place_of_service,id'));
  if (rows.failed) throw new Error('procedure records did not load');
  const who = L.ProcedureFinder.summarize(rows), npis = who.map(w => w.npi), place = {};
  for (const table of ['provider_individuals', 'clinics']) {
    const got = await L.inBatches(npis, 80, 3, g => L.tableQuery(table, 'npi,latitude,longitude', 'npi=in.(' + g.join(',') + ')'));
    if (got.failed) throw new Error('addresses did not load');
    got.forEach(r => { if (!place[r.npi] && r.latitude && r.longitude) place[r.npi] = { lat: +r.latitude, lng: +r.longitude }; });
  }
  const list = who.map((w, i) => { const at = place[w.npi] || zips[w.zip] || c; return { id: 'Listing ' + letter(i), n: w.services, miles: L.milesBetween(c.lat, c.lng, at.lat, at.lng), org: w.org }; })
    .sort((a, b) => b.n - a.n || a.miles - b.miles);
  list.forEach((x, i) => { x.id = 'Listing ' + letter(i); x.band = Math.floor(3 * i / list.length); });
  const show = xs => xs.slice(0, 5).map(x => `${x.id} (${x.org ? 'facility, ' : ''}about ${x.n < 100 ? Math.round(x.n / 10) * 10 : Math.round(x.n / 50) * 50} billed, ${x.miles.toFixed(1)} mi)`).join('; ');
  console.log(`\n${name} near ${zip}, ${miles} miles: ${list.length} listings\n  today, most billed: ${show(list)}`);
  console.log('  nearest, 50 or more billed first: ' + show(list.slice().sort((a, b) => (b.n >= 50) - (a.n >= 50) || a.miles - b.miles)));
  console.log('  busiest third first, nearest inside it: ' + show(list.slice().sort((a, b) => a.band - b.band || a.miles - b.miles)));
}

// ---- run ---------------------------------------------------------------------------
const moves = process.argv.includes('--moves');
const over = await fetch(SITE).then(r => { if (!r.ok) throw new Error('claimed listings: ' + r.status); return r.json(); });
if (over.degraded) throw new Error('claimed listings did not load');
L.setClaimed(over.providers || {});
console.log(`Claimed listings published today: ${Object.keys(over.providers || {}).length}. Plan used: ${PLAN}.`);
const jobs = [];
for (const zip of ZIPS) LABELS.forEach((label, i) => { jobs.push([zip, label, SHORT[i], 10]); if (zip !== DENSE) jobs.push([zip, label, SHORT[i], 25]); });
const data = await Promise.all(ZIPS.map(async zip => { const out = []; for (const j of jobs.filter(x => x[0] === zip)) out.push([await load(j[0], j[1], j[3]), j[2]]); return out; }));
for (const miles of [10, 25]) {
  console.log(`\nWithin ${miles} miles\nZIP | care | plan | results | claimed | new in top 10 | same listing, new place | avg miles today | avg miles trial | not the specialty itself, today > trial`);
  for (const [d, short] of data.flat().filter(x => x[0].miles === miles)) for (const payer of ['', PLAN]) {
    const r = compare(d, short, payer, moves);
    console.log([r.zip, r.short, r.payer, r.cards, r.claimed, `${r.entered} of ${r.n}`, r.moved, mi(r.before), mi(r.after), r.notDoctor.join(' > ')].join(' | '));
    r.why.forEach(w => console.log(w));
  }
}
for (const planChosen of [true, false]) {
  console.log(`\nPretend claims, 10 miles, ${planChosen ? 'plan chosen' : 'no plan'} (searches with more than 10 results)\nrule | listings 11 to 60 that reach the top 10 by claiming | median places gained | most extra miles | claimed share of top 10 when 20% claim | closer unclaimed pushed off top 10 | of those, over half a mile closer | off first page of 25 | avg miles before > after | median places lost by a top 10 listing that says no to new patients`);
  const sets = data.flat().filter(x => x[0].miles === 10).map(x => claiming(x[0], planChosen)).filter(r => r['the trial score'].tried);
  for (const name of Object.keys(RULES)) {
    const rs = sets.map(x => x[name]), mid = xs => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    console.log([name, `${rs.reduce((n, r) => n + r.solo, 0)} of ${rs.reduce((n, r) => n + r.tried, 0)}`, mid(rs.flatMap(r => r.climb)), mi(Math.max(...rs.map(r => r.extra))),
      Math.round(100 * avg(rs.map(r => r.claimedTop))) + '%', avg(rs.map(r => r.lost[10])).toFixed(1), avg(rs.map(r => r.far)).toFixed(1), avg(rs.map(r => r.lost[25])).toFixed(1), mi(avg(rs.map(r => r.baseMiles))) + ' > ' + mi(avg(rs.map(r => r.miles))), mid(rs.flatMap(r => r.drop))].join(' | '));
  }
  console.log('searches: ' + sets.length);
  for (const zip of ZIPS) { const rs = sets.filter(x => x.zip === zip).map(x => x['the trial score']); console.log(`  the trial score in ${zip} (${rs.length} searches): ${avg(rs.map(r => r.lost[10])).toFixed(1)} pushed off the top 10, ${avg(rs.map(r => r.far)).toFixed(1)} of them over half a mile closer, first page ${avg(rs.map(r => r.lost[25])).toFixed(1)}`); }
}
for (const [zip, name] of [['38017', 'Colonoscopy'], ['38017', 'Cataract surgery'], ['59601', 'Skin biopsy']]) await procedure(zip, name, 10);
