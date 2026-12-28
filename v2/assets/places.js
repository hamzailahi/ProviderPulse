/* places.js: a typed place as a list of ZIPs (2026-12-28).
 *
 * The directory stores each listing's mailing city, and people do not search by it:
 * "Manhattan, NY" matched 68 listings, because Manhattan's mail says New York.
 * This is the one place that turns a name into ZIPs, in this order:
 *
 *   1. New York's boroughs, New York City as all five, and any "X County, ST":
 *      the ZIPs whose main county it is, in zip_county_crosswalk. The main county
 *      holds the largest share of a ZIP's homes (assets/zip-state.js uses the same
 *      rule), so a ZIP is in one county only.
 *   2. The cities with more listings than the map can hold: assets/big-cities.js.
 *   3. A neighborhood the map service knows. It gives a center point and no edges,
 *      so: the ZIP that holds the point and its close neighbors. The page always
 *      names them.
 *
 * Anything else is null, and the caller searches the city field as before.
 * A read that failed is { failed: true }, never "no such place".
 * Dual-exported: window.Places in the browser, module.exports under Node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./zip-state.js'), require('./big-cities.js'));
  else root.Places = factory(root.ZipState, root.BigCities);
})(typeof self !== 'undefined' ? self : this, function (ZipState, BigCities) {
  'use strict';
  var STATES = 'alabama AL|alaska AK|arizona AZ|arkansas AR|california CA|colorado CO|connecticut CT|delaware DE|district of columbia DC|florida FL|georgia GA|hawaii HI|idaho ID|illinois IL|indiana IN|iowa IA|kansas KS|kentucky KY|louisiana LA|maine ME|maryland MD|massachusetts MA|michigan MI|minnesota MN|mississippi MS|missouri MO|montana MT|nebraska NE|nevada NV|new hampshire NH|new jersey NJ|new mexico NM|new york NY|north carolina NC|north dakota ND|ohio OH|oklahoma OK|oregon OR|pennsylvania PA|puerto rico PR|rhode island RI|south carolina SC|south dakota SD|tennessee TN|texas TX|utah UT|vermont VT|virginia VA|washington WA|west virginia WV|wisconsin WI|wyoming WY';
  var STATE = {};
  STATES.split('|').forEach(function (s) { STATE[s.slice(0, -3)] = s.slice(-2); });
  var BOROUGHS = { manhattan: ['Manhattan', '36061'], brooklyn: ['Brooklyn', '36047'], queens: ['Queens', '36081'], bronx: ['The Bronx', '36005'], 'the bronx': ['The Bronx', '36005'], 'staten island': ['Staten Island', '36085'] };
  var NYC = ['36061', '36047', '36081', '36005', '36085'];
  var NYC_NAMES = { 'new york': 1, 'new york city': 1, nyc: 1, 'city of new york': 1 };

  function words(t) { return String(t || '').toLowerCase().replace(/[.']/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function pad(z) { return ('00000' + String(z).trim().split('-')[0]).slice(-5); }

  // { base, state }: "Houston TX", "Houston, Texas" and "Houston, TX" are one place.
  function split(q) {
    var t = String(q || '').replace(/,?\s*(usa|united states)\s*$/i, '').replace(/\s+/g, ' ').trim();
    var m = /^(.*?[^,\s])[,\s]+([A-Za-z]{2})$/.exec(t);
    if (m && ZipState.isState(m[2])) return { base: m[1].trim(), state: m[2].toUpperCase() };
    var low = t.toLowerCase(), names = Object.keys(STATE).sort(function (a, b) { return b.length - a.length; });
    for (var i = 0; i < names.length; i++) {
      var n = names[i], at = low.length - n.length, head = t.slice(0, Math.max(0, at));
      // "Port Washington" is a town. A state name that also ends town names needs the comma.
      if (at > 0 && low.slice(at) === n && !STATE[low] && !NYC_NAMES[words(t)] && (/^(washington|delaware)$/.test(n) ? /,\s*$/ : /[,\s]$/).test(head)) return { base: head.replace(/[,\s]+$/, ''), state: STATE[n] };
    }
    return { base: t, state: '' };
  }
  // The same search as "City, ST" where a state was typed without the comma, or in full.
  function tidy(q) {
    var s = split(q);
    return s.state && s.base ? s.base + ', ' + s.state : s.base;
  }

  // What needs no map service. counties: { fips: name }.
  function fixed(q, counties) {
    var s = split(q), b = words(s.base).replace(/ (nyc|new york city|new york)$/, function (m, x) { return BOROUGHS[words(s.base).slice(0, -m.length)] ? '' : m; });
    if (!s.state || s.state === 'NY') {
      if (NYC_NAMES[b]) return { name: 'New York City', fips: NYC };
      if (BOROUGHS[b]) return { name: BOROUGHS[b][0], fips: [BOROUGHS[b][1]] };
    }
    var c = /^(.+?) (county|parish|borough|census area|municipio)$/.exec(b);
    if (c && counties) {
      var hit = Object.keys(counties).filter(function (f) { return words(counties[f]).replace(/ (county|parish|borough|census area|municipio)$/, '') === c[1] && (!s.state || ZipState.stateFromFips(f) === s.state); });
      // Connecticut's eight counties are nine planning regions in the crosswalk, with other edges.
      if (hit.length && hit.every(function (f) { return f.slice(0, 2) === '09'; })) return { ask: 'We can\u2019t search Connecticut by county yet. Search a city or ZIP there, such as Hartford, CT.' };
      var such = hit.filter(function (f) { return f.slice(0, 2) !== '09'; })[0];
      if (hit.length === 1) return { name: counties[hit[0]] + ' ' + c[2].charAt(0).toUpperCase() + c[2].slice(1) + ', ' + ZipState.stateFromFips(hit[0]), fips: hit };
      if (hit.length > 1) return { ask: 'There are ' + hit.length + ' places called ' + s.base + '. Add the state, such as ' + s.base + ', ' + ZipState.stateFromFips(such) + '.' };
    }
    return BigCities ? bigCity(s) : null;
  }
  function cityKey(n) { return words(n).split(' ').map(function (w) { return { saint: 'st', fort: 'ft', mount: 'mt' }[w] || w; }).join(' '); }
  function bigCity(s) {
    var want = cityKey(s.base), hits = Object.keys(BigCities.ZIPS).filter(function (k) {
      var i = k.lastIndexOf(', ');
      return cityKey(k.slice(0, i)) === want && (!s.state || k.slice(i + 2) === s.state);
    });
    return hits.length === 1 ? { name: hits[0], zips: BigCities.ZIPS[hits[0]].split(' '), city: true } : null;
  }

  // Rows of zip_county_crosswalk for the ZIPs of these counties, every county of each.
  function mainZips(rows, fips) {
    var by = {};
    rows.forEach(function (r) { var z = pad(r.zip); (by[z] = by[z] || []).push(r); });
    return Object.keys(by).filter(function (z) { var m = ZipState.mainCounty(by[z]); return m && fips.indexOf(m.fips) >= 0; }).sort();
  }
  async function countyZips(fips, get) {
    var lists = await Promise.all(fips.map(function (f) { return get('zip_county_crosswalk?fips=eq.' + f + '&select=zip&order=zip&limit=1000'); }));
    if (lists.some(function (l) { return !l; })) return null;
    var zips = Object.keys(lists.reduce(function (o, l) { l.forEach(function (r) { o[r.zip] = 1; }); return o; }, {})), groups = [];
    for (var i = 0; i < zips.length; i += 100) groups.push(zips.slice(i, i + 100));
    var rows = await Promise.all(groups.map(function (g) { return get('zip_county_crosswalk?zip=in.(' + g.join(',') + ')&select=zip,fips,res_ratio&limit=1000'); }));
    if (rows.some(function (r) { return !r; })) return null;
    return mainZips([].concat.apply([], rows), fips);
  }

  // The map service's best answer, when it is part of a city and not a town of its own.
  // Every word typed must be in it: "Dallas, Austin" is two cities, not a street.
  function neighborhoodOf(q, features) {
    var f = (features || [])[0], s = split(q), p = f && f.properties || {};
    if (!f || !(f.relevance >= 1) || !Array.isArray(f.center) || p.country_code !== 'us') return null;
    if (!/^(place|neighbourhood|municipal_district)$/.test((f.place_type || [])[0]) || !/^(suburb|quarter|neighbourhood)$/.test(p.place_designation || '')) return null;
    var region = (f.context || []).filter(function (c) { return /^region\./.test(c.id); })[0], st = region && (STATE[words(region.text)] || (words(region.text) === 'columbia' ? 'DC' : ''));
    if (s.state && st && st !== s.state) return null;
    var own = words(f.text).split(' '), typed = words(s.base).split(' ');
    var around = words((f.context || []).map(function (c) { return c.text; }).join(' ')).split(' ').concat(['city', 'nyc']);
    if (!own.every(function (w) { return typed.indexOf(w) >= 0; }) || !typed.every(function (w) { return own.indexOf(w) >= 0 || around.indexOf(w) >= 0; })) return null;
    return { name: String(f.place_name || f.text).replace(/, United States$/, ''), at: [f.center[1], f.center[0]] };
  }
  function miles(a, b) { var k = Math.PI / 180; return Math.sqrt(Math.pow((a[0] - b[0]) * 69.05, 2) + Math.pow((a[1] - b[1]) * 69.17 * Math.cos((a[0] + b[0]) / 2 * k), 2)); }
  // The ZIP that holds the point, then every ZIP whose center is within a mile, up to
  // five. Where ZIPs are bigger, the nearest three within three miles.
  function closeZips(at, home, centers) {
    var d = (centers || []).map(function (c) { return { zip: pad(c.zip), mi: miles(at, [Number(c.lat), Number(c.lng)]) }; })
      .filter(function (c) { return isFinite(c.mi) && c.mi <= 3; }).sort(function (a, b) { return a.mi - b.mi; });
    var first = home || (d[0] && d[0].zip);
    if (!first) return [];
    d = d.filter(function (c) { return c.zip !== first; });
    var near = d.filter(function (c) { return c.mi <= 1; }).slice(0, 5);
    return [first].concat((near.length < 3 ? d.slice(0, 3) : near).map(function (c) { return c.zip; }));
  }
  function boxOf(at) {
    var a = 3 / 69, b = a / Math.cos(at[0] * Math.PI / 180);
    return '&lat=gte.' + (at[0] - a).toFixed(4) + '&lat=lte.' + (at[0] + a).toFixed(4) + '&lng=gte.' + (at[1] - b).toFixed(4) + '&lng=lte.' + (at[1] + b).toFixed(4);
  }
  async function neighborhood(q, io) {
    var hit = neighborhoodOf(q, await io.geocode(q));
    if (!hit) return null;
    var got = await Promise.all([io.zipAt(hit.at), io.get('zip_market_scores?specialty=eq.' + encodeURIComponent('Heart / cardiology') + boxOf(hit.at) + '&select=zip,lat,lng&limit=1000')]);
    if (!got[1]) return { name: hit.name, failed: true };
    var zips = closeZips(hit.at, got[0], got[1]);
    return zips.length ? { name: hit.name, zips: zips, near: true } : null;
  }

  // io: { get(path) -> rows or null, geocode(text) -> features or null, zipAt([lat, lng]) -> ZIP or null, counties }
  async function find(q, io) {
    var f = fixed(q, io.counties);
    if (!f) return neighborhood(q, io);
    if (f.ask || f.zips) return f;
    var zips = await countyZips(f.fips, io.get);
    return zips ? { name: f.name, zips: zips, county: true } : { name: f.name, failed: true };
  }

  // The ZIPs of a city, from the ZIPs its listings give: those where at least one
  // organization in ten gives this city as its address. One mistyped ZIP is not the city's.
  // named: { zip: organizations under the city's name }; all: { zip: organizations there }.
  function cityZips(named, all) {
    return Object.keys(named).filter(function (z) { return named[z] >= 3 && named[z] >= 0.1 * (all[z] || 0); }).sort();
  }

  return { find: find, fixed: fixed, tidy: tidy, split: split, cityZips: cityZips, neighborhoodOf: neighborhoodOf, closeZips: closeZips, mainZips: mainZips };
});
