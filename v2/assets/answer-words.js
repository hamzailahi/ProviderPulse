// answer-words.js: the words on the market dashboard's Answer screen
// (2026-12-23, docs/dashboard-rework.md). It turns one scored specialty from
// market-score.js into a plain answer, three reasons and two lines on how sure
// we are. Pure and shared with the tests. It changes no score and no rule: the
// result always follows MarketModel.labelFor, never the number.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./market-model.js'));
  else root.AnswerWords = factory(root.MarketModel);
})(typeof self !== 'undefined' ? self : this, function (M) {
  'use strict';
  var num = function (v) { return typeof v === 'number' && isFinite(v) ? v : null; };
  var fmt = function (n) { return Number(n).toLocaleString('en-US'); };
  // Three bands, the same cut-offs the model's label rule uses for "high" (60)
  // and "well supplied" (40).
  function band(v) { return v >= 60 ? 'high' : v < 40 ? 'low' : 'mid'; }
  function verdict(spec) { var e = M.EVIDENCE[spec]; return e ? e[3] : null; }
  function isOpening(a) { return a === 'prime' || a === 'safety_net'; }

  // The result. tone: open | check | none | mid | crowd | flat
  function result(h) {
    var a = h.archetype, v = verdict(h.specialty);
    if (isOpening(a) && (M.UNVALIDATED[h.specialty] || (v != null && v < 0))) return { tone: 'flat', head: 'Not a clear opening.', sub: 'Need is high and clinicians are few, but scores for this specialty did not hold up against hospital data.' };
    if (isOpening(a) && v == null) return { tone: 'check', head: 'It looks like an opening, but this score is not tested yet.',
      sub: 'Need is high and clinicians are few' + (a === 'safety_net' ? ', though coverage here pays less' : '') + '. There is no hospital data to check this specialty against.' };
    if (a === 'prime') return { tone: 'open', head: 'Yes, this looks like a strong opening.', sub: 'Need is high, clinicians are few, and coverage here can support a practice.' };
    if (a === 'safety_net') return { tone: 'open', head: 'It looks like an opening, with weaker coverage.', sub: 'Need is high and clinicians are few, but coverage here pays less than in most of the state.' };
    if (a === 'unserved') return { tone: 'none', head: 'None listed nearby.', sub: 'That alone is not an opening: people here may already travel for this care, or need may be low.' };
    if (a === 'latent') return { tone: 'mid', head: 'Few clinicians, but less need.', sub: 'Clinicians are few here, but need is not high enough to call it an opening.' };
    if (a === 'crowded_premium') return { tone: 'crowd', head: 'Already crowded.', sub: 'Patients here can pay, and plenty of clinicians already serve them.' };
    if (a === 'saturated') return { tone: 'crowd', head: 'Already crowded.', sub: 'Plenty of clinicians already serve this area.' };
    if (a === 'insufficient') return { tone: 'flat', head: 'Not enough data to answer.', sub: 'Too many of the figures this answer needs are missing here.' };
    var n = num(h.factors.need), s = num(h.factors.access);
    return { tone: 'flat', head: 'Not a clear opening.', sub: n == null ? 'Health need was not measured for this specialty, so this rests on supply and coverage.'
      : n >= 60 ? 'Need is high, but enough clinicians already serve it.'
      : s != null && s >= 60 ? 'Clinicians are few, but need is not clearly high.'
      : 'Need is not high, and clinicians are not clearly short.' };
  }

  function areaCovered(d) {
    var c = d.catchment; if (!c) return 'Covers ' + d.zip + '.';
    var n = Math.max(0, (c.zip_count || 1) - 1);
    return 'Covers ' + d.zip + (n ? ' and its ' + n + ' nearest ZIP' + (n === 1 ? '' : 's') + ', up to ' + Math.round(c.furthest_miles) + ' miles out' : ' alone') +
      (num(c.adults_18plus) != null ? ': ' + fmt(c.adults_18plus) + ' adults' : '') + '.';
  }

  // What the number counts, and why a higher one can be a weaker result.
  function scoreLine(h) {
    var w = h.weights || {}, names = { need: 'health need', access: 'supply', pay: 'ability to pay' };
    var on = ['need', 'access', 'pay'].filter(function (k) { return w[k] > 0 && num(h.factors[k]) != null; }).map(function (k) { return names[k]; });
    var list = on.length > 2 ? on.slice(0, -1).join(', ') + ' and ' + on[on.length - 1] : on.join(' and ');
    return (list ? 'Counts ' + list + '. ' : '') + 'The score alone is not the answer. An opening needs both high need and few clinicians, so a place can score well and still not be one.';
  }

  // One line per part of the need figure, each naming what it is ranked against.
  function partLine(p, st) {
    var inState = !!p.demo, name = p.label || p.measure;
    return name.charAt(0).toUpperCase() + name.slice(1) + ': higher than ' + Math.round(p.percentile) + '% of ' + (inState ? 'ZIPs in ' + (st || 'the state') : 'US ZIPs');
  }
  function reasons(d, h) {
    var f = h.factors || {}, e = h.evidence || {}, w = h.weights || {}, z = d.zip, st = d.state || 'the state', out = [], b, v;
    var uncounted = function (k) { return w[k] > 0 ? '' : ' It helps decide the result but is not counted in the score.'; };

    v = num(f.need);
    var parts = ((e.need || {}).parts || []).filter(function (p) { return num(p.percentile) != null; });
    if (v == null) out.push({ key: 'need', mark: 'unknown', title: 'Need was not measured', short: 'No health figure for this in ' + z, full: ['We have no health or age figure for this specialty in ZIP ' + z + ', so need is left out. It is not counted as zero or average.'], sources: [] });
    else {
      b = band(v);
      var short;
      if (parts.length === 1) {
        var one = Math.round(parts[0].percentile), where = parts[0].demo ? 'ZIPs in ' + st : 'the US';
        short = one >= 50 ? 'Higher than ' + one + '% of ' + where : 'Lower than about ' + (100 - one) + '% of ' + where;
      } else short = 'Average ranking ' + v + ' of 100, where 50 is typical';
      out.push({ key: 'need', mark: b === 'high' ? 'up' : b === 'low' ? 'down' : 'flat', title: 'Need is ' + { high: 'high', mid: 'about average', low: 'low' }[b] + ' in ' + z, short: short,
        full: parts.slice().sort(function (x, y) { return y.percentile - x.percentile; }).map(function (p) { return partLine(p, st); })
          .concat(parts.length > 1 ? ['The ranking is a weighted average of these, so it is not a share of ZIPs.'] : [])
          .concat(['These are estimates for the people who live in ZIP ' + z + ', not a count of patients.' + uncounted('need')]),
        sources: (parts.some(function (p) { return p.measure; }) ? ['cdc_places'] : []).concat(parts.some(function (p) { return p.demo; }) ? ['census_acs'] : []) });
    }

    var a = e.access || {}; v = num(f.access);
    var drive = a.basis === 'e2sfca', reach = drive ? 'within ' + a.catchment_minutes + ' min of ' + z : 'in the area covered';
    if (h.clinicians === 0) out.push({ key: 'access', mark: 'flat', title: 'None listed nearby', short: 'None in the area covered around ' + z,
      full: ['The federal registry lists none of this specialty in the area covered.' + (num(a.national_per_1k) != null ? ' The US rate is ' + a.national_per_1k + ' per 1,000 adults.' : ''), 'A missing listing is not proof that nobody offers this care.' + uncounted('access')], sources: ['nppes', 'benchmarks'] });
    else if (v == null) out.push({ key: 'access', mark: 'unknown', title: 'Supply was not compared', short: num(h.clinicians) != null ? fmt(h.clinicians) + ' listed in the area covered' : 'No figure for this area',
      full: ['There is no US rate to compare with here, so supply is left out. It is not counted as average.'], sources: ['nppes'] });
    else {
      b = band(v);
      out.push({ key: 'access', mark: b === 'high' ? 'up' : b === 'low' ? 'down' : 'flat',
        title: { high: 'Few clinicians near ' + z, mid: 'About the usual number of clinicians', low: 'Plenty of clinicians near ' + z }[b],
        short: num(a.per_1k) != null ? a.per_1k + ' per 1,000 adults ' + reach + (num(a.national_per_1k) != null ? '; US ' + a.national_per_1k : '') : fmt(h.clinicians) + ' listed in the area covered',
        full: [(num(h.clinicians) != null ? fmt(h.clinicians) + ' listed in ' + z + ' and the ZIPs around it. ' : '') + (drive ? 'The rate per 1,000 adults covers a wider area, about ' + a.catchment_minutes + ' minutes by car, and shares each clinician with everyone who can drive there.' : 'The rate covers the same area.'),
          'Listings come from the federal registry and are not proof of open hours.' + uncounted('access')],
        sources: ['nppes'].concat(drive ? ['drive_time'] : [], ['benchmarks']) });
    }

    var p = e.pay || {}, mx = p.payer_mix, inc = p.income_detail || {}; v = num(f.pay);
    if (v == null) out.push({ key: 'pay', mark: 'unknown', title: 'Ability to pay was not measured', short: 'No coverage figures for ' + z, full: ['Coverage and income figures are missing for ZIP ' + z + ', so they are left out. They are not counted as average.'], sources: [] });
    else {
      b = band(v);
      out.push({ key: 'pay', mark: b === 'high' ? 'up' : b === 'low' ? 'down' : 'flat',
        title: { high: 'Patients in ' + z + ' can pay', mid: 'Ability to pay is about average', low: 'Coverage is weak in ' + z }[b],
        short: 'Average ranking ' + v + ' of 100 among ZIPs in ' + st,
        full: [mx ? 'Coverage in ZIP ' + z + ': ' + mx.commercial_pct + '% commercial, ' + mx.medicare_pct + '% Medicare, ' + mx.medicaid_pct + '% Medicaid, ' + mx.uninsured_pct + '% uninsured. Some people have more than one.' : 'Coverage is ranked by the share of residents who are insured.',
          (num(inc.median_income) != null ? 'Median household income is ' + (inc.median_income > 250000 ? 'over $250,000' : '$' + fmt(inc.median_income)) + '. ' : '') + 'The ranking combines coverage and income.' + uncounted('pay')],
        sources: ['census_acs'] });
    }
    return out;
  }

  // How sure: is the local data complete, and did scores like this hold up.
  function sure(h) {
    var spec = h.specialty, f = h.factors || {}, v = verdict(spec), track = M.evidenceText(spec);
    var missing = ['need', 'access', 'pay'].filter(function (k) { return num(f[k]) == null; }).length;
    var notes = (h.caveats || []).filter(function (c) { return c !== track; });
    var data = missing ? ['Partial', missing + ' of 3 figures missing']
      : notes.length ? ['Partial', notes.length + ' caution' + (notes.length === 1 ? '' : 's') + ' about these figures'] : ['Complete', 'all 3 figures found'];
    if (h.confidence === 'low') data[0] = 'Thin';
    var rec = M.UNVALIDATED[spec] || (v != null && v < 0) ? ['Weak', 'worse than the federal score']
      : v == null ? ['Not tested', 'no hospital data'] : v > 0 ? ['Good', 'better than the federal score'] : ['Limited', 'about as good as the federal score'];
    return { data: data, record: rec, notes: notes, track: track };
  }

  function build(d, h) {
    var r = result(h);
    return { tone: r.tone, head: r.head, sub: r.sub, area: areaCovered(d), score: num(h.score), scoreLine: scoreLine(h), reasons: reasons(d, h), sure: sure(h) };
  }
  // The server says "unavailable" both for a place with no figures and for a
  // read that failed. Only the first is an answer; anything else is a failure.
  function notScorable(reason) { return /^No (demographic|population|state|ZIP cent)/i.test(String(reason || '')); }
  return { build: build, result: result, reasons: reasons, sure: sure, areaCovered: areaCovered, scoreLine: scoreLine, notScorable: notScorable };
});
