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

  // "Tennessee" is TN. "New York" is the city, as people mean it.
  function stateCode(q) { var b = words(q); return NYC_NAMES[b] ? '' : STATE[b] || STATE[b.replace(/ state$/, '')] || ''; }
  function stateName(code) {
    var n = Object.keys(STATE).filter(function (k) { return STATE[k] === code; })[0];
    return n ? n.replace(/(^| )(?!of )[a-z]/g, function (c) { return c.toUpperCase(); }) : code;
  }
  // A place the way its people write it (2026-12-28): "houston" is Houston, TX, and "within 5 miles of
  // collierville tn" is within 5 miles of Collierville, TN. spelled: the map service's features, whose
  // spelling wins where one has the same name ("LaGrange"). The search it makes is the same search.
  var LITTLE = { of: 1, the: 1, and: 1, 'in': 1, at: 1, on: 1, by: 1, or: 1 };
  function capital(w, first) {
    if (/^(ne|nw|se|sw|us|jbsa|dfw|po)$/i.test(w)) return w.toUpperCase();
    if (/[a-z][A-Z]/.test(w)) return w;                       // typed with its own capitals: "DeSoto"
    w = w.toLowerCase();
    if (!first && LITTLE[w]) return w;
    return w.replace(/(^|[-(\/])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); })
      .replace(/^(O|D|L)'([a-z])/, function (m, a, b) { return (first || a === 'O' ? a : a.toLowerCase()) + "'" + b.toUpperCase(); })
      .replace(/^Mc([a-z])/, function (m, a) { return 'Mc' + a.toUpperCase(); });
  }
  // A state in words that search for it again: "New York" alone is the city.
  function stateSaid(code) { var n = stateName(code); return stateCode(n) === code ? n : n + ' State'; }
  function proper(q, counties, spelled) {
    var t = String(q || '').replace(/\s+/g, ' ').trim(), ring = within(t);
    if (ring) return 'within ' + ring.miles + (ring.miles === 1 ? ' mile of ' : ' miles of ') + proper(ring.of, counties, spelled);
    if (/^[\d\s,-]*$/.test(t) || /^[A-Za-z]{2}$/.test(t)) return /^[a-z]{2}$/i.test(t) && ZipState.isState(t) ? stateSaid(t.toUpperCase()) : t;
    var f = /\d/.test(t) ? null : fixed(t, counties);
    if (f && f.name) return f.name;
    if (stateCode(t)) return stateSaid(stateCode(t));
    if (!/\d/.test(t)) t = tidy(t);
    var parts = t.split(/\s*,\s*/).filter(Boolean), hit = (spelled || []).filter(function (x) { return words(x.text) === words(parts[0]); })[0];
    return parts.map(function (p, i) {
      if (i && /^[a-z]{2}$/i.test(p) && ZipState.isState(p)) return p.toUpperCase();
      if (!i && hit) return hit.text;
      var list = p.split(' ');
      return list.map(function (w, j) {
        // The state in an address: "9150 Poplar Ave Germantown TN 38138".
        if (/\d/.test(t) && j > 1 && /^[a-z]{2}$/i.test(w) && ZipState.isState(w) && (j === list.length - 1 || /^\d{5}/.test(list[j + 1]))) return w.toUpperCase();
        return capital(w, !j);
      }).join(' ');
    }).join(', ');
  }
  // Neighborhoods people know a New York ZIP by, where one name covers most of the ZIP (2026-12-28).
  // Everything in Manhattan is mailed to "New York". A ZIP split between names (10010, 10013) is left out.
  var KNOWN_AS = {};
  ['Chelsea|10001 10011', 'Lower East Side|10002', 'East Village|10003 10009', 'Financial District|10004 10005 10006 10038', 'SoHo|10012', 'West Village|10014', 'Murray Hill|10016',
    'Midtown East|10017 10022', 'Midtown|10018 10019 10020 10036', 'Upper East Side|10021 10028 10065 10075 10128 10162', 'Upper West Side|10023 10024 10025 10069',
    'Harlem|10026 10027 10030 10037 10039', 'East Harlem|10029 10035', 'Hamilton Heights|10031', 'Washington Heights|10032 10033 10040', 'Inwood|10034', 'Roosevelt Island|10044', 'Battery Park City|10280 10282',
    'Bay Ridge, Brooklyn|11209', 'Williamsburg, Brooklyn|11211', 'Brownsville, Brooklyn|11212', 'Park Slope, Brooklyn|11215', 'Borough Park, Brooklyn|11219', 'Sunset Park, Brooklyn|11220', 'Greenpoint, Brooklyn|11222', 'Coney Island, Brooklyn|11224', 'Canarsie, Brooklyn|11236', 'Bushwick, Brooklyn|11237',
    'City Island, The Bronx|10464', 'Riverdale, The Bronx|10471'].forEach(function (x) { x = x.split('|'); x[1].split(' ').forEach(function (z) { KNOWN_AS[z] = x[0]; }); });
  // What to call one ZIP in a sentence (2026-12-28): the name that most of its organizations write in
  // their own address, with the borough in New York. "Elmhurst, Queens", "Sylmar", "Brooklyn". The map
  // service's name for the middle of a ZIP can be a block, a shop or a typo ("The Hole", "Apple
  // store", "Booklyn"), so it is never used. rows: [{ city }] of the ZIP's organizations, or null.
  var ZIP_BOROUGH = [[/^10[0-2]/, 'Manhattan'], [/^103/, 'Staten Island'], [/^104/, 'The Bronx'], [/^112/, 'Brooklyn'], [/^(1100[45]|111|113|114|116)/, 'Queens']];
  // "West Village (10014)", or the ZIP alone when no name is known.
  function nameZip(zip, name) { return name ? name + ' (' + zip + ')' : 'ZIP ' + zip; }
  function mailName(city) {
    var t = String(city || '').toUpperCase().replace(/[^A-Z ]+/g, ' ').replace(/\s+/g, ' ').trim()
      .replace(/^(ST|FT|MT|N|S|E|W) (?=\S)/, function (m, a) { return { ST: 'SAINT', FT: 'FORT', MT: 'MOUNT', N: 'NORTH', S: 'SOUTH', E: 'EAST', W: 'WEST' }[a] + ' '; });
    return t.toLowerCase().replace(/(^| )[a-z]/g, function (c) { return c.toUpperCase(); }).replace(/^(Jbsa|Dfw)\b/, function (c) { return c.toUpperCase(); }).replace(/ (Of|And|The|In)(?= )/g, function (c) { return c.toLowerCase(); });
  }
  function zipName(zip, rows, big) {
    if (KNOWN_AS[zip]) return KNOWN_AS[zip];
    var n = {}, all = 0, top = '', boro = (ZIP_BOROUGH.filter(function (b) { return b[0].test(zip); })[0] || [])[1] || '';
    (rows || []).forEach(function (r) { var c = mailName(r.city); if (c) { n[c] = (n[c] || 0) + 1; all++; if (!top || n[c] > n[top]) top = c; } });
    // Under three organizations, or no name that more than half of them use: we can't tell.
    if (all < 3 || n[top] <= all / 2) top = '';
    if (boro) return !top || /^(New York( City)?|Manhattan|Bronx|The Bronx|Brooklyn|Queens|Staten Island)$/.test(top) ? boro : top + ', ' + boro;
    if (top) return top;
    return Object.keys(big || {}).filter(function (c) { return big[c].indexOf(zip) >= 0; }).map(function (c) { return c.split(',')[0]; })[0] || '';
  }
  // The state a map service answer is in.
  function regionOf(f) {
    var r = (f.context || []).filter(function (c) { return /^region\./.test(c.id); })[0];
    return r ? STATE[words(r.text)] || (words(r.text) === 'columbia' ? 'DC' : '') : '';
  }
  // "within 5 miles of Upper East Side": { miles, of }, or null. The search box writes places this way.
  function within(q) {
    var m = /^\s*within (\d+(?:\.\d+)?) (?:miles?|mi) (?:of|from) (.+?)\s*$/i.exec(String(q || ''));
    return m && +m[1] > 0 ? { miles: Math.min(+m[1], 200), of: m[2] } : null;
  }

  // The point a "within 5 miles of" search is measured from: the map service's answer, when
  // it is the place that was typed. An address needs its house number and most of its words.
  function centerOf(q, features) {
    var typed = words(q).split(' '), no = /^\d+$/.test(typed[0]) && typed.length > 1 ? typed[0] : '', s = split(q), base = words(s.base);
    var f = (features || []).filter(function (x) {
      if (!Array.isArray(x.center) || (x.properties || {}).country_code !== 'us') return false;
      var all = words(x.place_name).split(' '), st = regionOf(x);
      if (s.state && st && st !== s.state) return false;
      if (no) return (x.address === no || all.indexOf(no) >= 0) && typed.slice(1).filter(function (w) { return all.indexOf(w) >= 0; }).length * 2 >= typed.length - 1;
      return words(x.text) === base || words(x.text) === base.replace(/^the /, '') || neighborhoodOf(q, [x]);
    })[0];
    return f ? [f.center[1], f.center[0]] : null;
  }
  // The ZIPs that can hold a listing within so many miles of a point. A ZIP reaches past
  // its middle by about the distance to its sixth nearest neighbor's, never under 3 miles.
  function ringZips(at, reach, centers) {
    var all = centers.map(function (c) { return { zip: pad(c.zip), at: [Number(c.lat), Number(c.lon == null ? c.lng : c.lon)] }; });
    return all.filter(function (z) {
      var mi = miles(at, z.at);
      if (mi <= reach + 3) return true;
      if (!(mi <= reach + 25)) return false;
      var d = all.map(function (o) { return miles(z.at, o.at); }).sort(function (a, b) { return a - b; });
      return mi <= reach + (d.length > 6 ? d[6] : 25);
    }).sort(function (a, b) { return miles(at, a.at) - miles(at, b.at); }).map(function (z) { return z.zip; });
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
    var st = regionOf(f);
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

  return { find: find, fixed: fixed, within: within, centerOf: centerOf, ringZips: ringZips, milesApart: miles, stateCode: stateCode, stateName: stateName, zipName: zipName, nameZip: nameZip, mailName: mailName, knownAs: function (zip) { return KNOWN_AS[zip] || ''; }, proper: proper, regionOf: regionOf, tidy: tidy, split: split, cityZips: cityZips, neighborhoodOf: neighborhoodOf, closeZips: closeZips, mainZips: mainZips };
});
