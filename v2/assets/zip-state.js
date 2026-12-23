// Which state a ZIP is in. The one rule every page, function and job uses
// (2026-12-23), because the stored states are wrong for 122 populated ZIPs:
// 23454, Virginia Beach, was filed under Vermont and ranked against it.
//
//   1. The state of the ZIP's main county: the one holding the largest share of
//      its homes in HUD's ZIP-to-county file. A ZIP that crosses a state line
//      counts once, there.
//   2. Not in that file: the state every listed ZIP with the same first three
//      digits is in, when they all agree. HUD's file leaves out Puerto Rico,
//      whose first three digits (006, 007, 009) are its own.
//   3. Otherwise the state our own tables name, if they all name the same one.
//   4. Otherwise unknown (null). An unknown state is never guessed: the ZIP is
//      not ranked.
//
// Steps 1 and 2 come from the table below, written by
// scripts/build-zip-states.mjs from zip_county_crosswalk, so there is no read to
// fail while someone waits. `ONE` holds first-three-digit runs that belong to
// one state; `MIXED` lists every ZIP of the few that do not.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ZipState = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // table:start
  var AS_OF = '2026 Q2', ZIPS = 39292;
  var ONE = {
    AK: '995-999',
    AL: '350-352,354-369',
    AR: '716-729',
    AZ: '850-853,855-857,859-860,863-865',
    CA: '900-908,910-928,930-941,943-961',
    CO: '800-816',
    CT: '060-062,064-069',
    DC: '569,888',
    DE: '197-199',
    FL: '320-339,341-342,344,346-347,349',
    GA: '300-319,398-399',
    HI: '967-968',
    IA: '500-516,520-528',
    ID: '832-833,835-838',
    IL: '600-620,622-629',
    IN: '460-479',
    KS: '660-662,664-679',
    KY: '400-418,420-421,423-427,459',
    LA: '700-701,703-708,710-714',
    MA: '010-027,055',
    MD: '206-212,214-219',
    ME: '039-049',
    MI: '480-499',
    MN: '550-551,553-554,556-567',
    MO: '630-631,633-641,644-658',
    MS: '386-397',
    MT: '590-599',
    NC: '270-289',
    ND: '580-588',
    NE: '680-681,683-693',
    NH: '030-037',
    NJ: '070-089',
    NM: '870-871,873-884',
    NV: '890-891,893-895,897-898',
    NY: '005,100-149',
    OH: '430-451,453-458',
    OK: '730-731,734-738,740-741,743-749',
    OR: '970-979',
    PA: '150-191,193-196',
    RI: '028-029',
    SC: '290-299',
    SD: '570-577',
    TN: '370-385',
    TX: '733,750-770,772-799',
    UT: '840-847',
    VA: '201,220-246',
    VT: '050-054,056-059',
    WA: '980-986,988-994',
    WI: '530-532,534-535,537-549',
    WV: '247-268',
    WY: '820-831'
  };
  var MIXED = {
    '200': { DC: '01-13,15-20,24,26-27,29-30,32-33,35-40,42-45,47,49,52-53,55-57,59-60,62-66,71,73,76,90-91', MD: '58', VA: '41,69-70' },
    '202': { DC: '01-04,08,10-13,15-24,26-30,35,37,39-42,44-45,50,54,60,68,70,89', MD: '07,33', VA: '06' },
    '203': { DC: '03,06,18-19,40,70,72-76,80,88,90-92,98', MD: '89,95', VA: '01,10,30,50' },
    '204': { DC: '01-05,07-08,10-29,31,33-37,39-42,44,47,51,56,60,63,72', VA: '06' },
    '205': { DC: '00,02-10,15,20-31,33-36,38-44,46-49,51-55,57,59-60,65-66,70-73,75-77,79-81,85-86,90-91,93-94,97', MD: '88,99', VA: '98' },
    '422': { KY: '01-02,04,06-07,10-11,14-17,19-21,32,34,36,40-41,52,54,56,59,61-62,65-66,73-76,80,85-86,88', TN: '23' },
    '452': { KY: '75', OH: '01-09,11-20,22-27,29-55,58,62-63,67' },
    '739': { OK: '01,31-33,37-39,42,44-47,49-51', TX: '60' },
    '834': { ID: '01-06,20-25,27-29,31,33-36,38,40-46,48-52,54-55,60,62-69', WY: '14' },
    '038': { ME: '04', NH: '01-03,09-27,30,32-33,35-62,64-75,78,82-87,90,94,96-97' },
    '063': { CT: '20,30-36,38-40,49-51,53-55,57,59-60,65,70-80,82-85,87-89', NY: '90' }
  };
  // table:end
  var OUTSIDE = { PR: '006-007,009' };
  var FIPS = {};
  'AL01 AK02 AZ04 AR05 CA06 CO08 CT09 DE10 DC11 FL12 GA13 HI15 ID16 IL17 IN18 IA19 KS20 KY21 LA22 ME23 MD24 MA25 MI26 MN27 MS28 MO29 MT30 NE31 NV32 NH33 NJ34 NM35 NY36 NC37 ND38 OH39 OK40 OR41 PA42 RI44 SC45 SD46 TN47 TX48 UT49 VT50 VA51 WA53 WV54 WI55 WY56 PR72'
    .split(' ').forEach(function (x) { FIPS[x.slice(2)] = x.slice(0, 2); });

  function pad(z) { var s = String(z == null ? '' : z).trim().split('-')[0]; return /^\d{1,5}$/.test(s) ? ('00000' + s).slice(-5) : null; }
  // A county code is five digits; one row in the file carries the state's two alone.
  function stateFromFips(f) { var s = String(f == null ? '' : f).trim(); if (!/^\d{1,5}$/.test(s)) return null; return FIPS[s.length <= 2 ? ('0' + s).slice(-2) : ('0' + s).slice(-5).slice(0, 2)] || null; }
  // The county with the largest share of the ZIP's homes; the lower code on a tie.
  function mainCounty(rows) {
    var best = null;
    (rows || []).forEach(function (r) {
      var st = r && stateFromFips(r.fips); if (!st) return;
      var w = Number(r.res_ratio) || 0;
      if (!best || w > best.share || (w === best.share && String(r.fips) < best.fips)) best = { fips: String(r.fips), state: st, share: w };
    });
    return best;
  }
  function make(ONE, MIXED) {
    var three = {}, five = {};
    function each(runs, width, f) {
      runs.split(',').forEach(function (r) { var p = r.split('-'), a = +p[0], b = +(p[1] || p[0]); for (var i = a; i <= b; i++) f(('000' + i).slice(-width)); });
    }
    [ONE, OUTSIDE].forEach(function (T) { Object.keys(T).forEach(function (st) { each(T[st], 3, function (k) { (three[k] = three[k] || []).push(st); }); }); });
    Object.keys(MIXED).forEach(function (k) { Object.keys(MIXED[k]).forEach(function (st) { each(MIXED[k][st], 2, function (d) { (five[k + d] = five[k + d] || []).push(st); }); }); });
    // stored: the state or states our own tables name for this ZIP, if any.
    function stateOf(zip, stored) {
      var z = pad(zip); if (!z) return null;
      if (five[z]) return five[z][0];
      if (three[z.slice(0, 3)]) return three[z.slice(0, 3)][0];
      var named = [].concat(stored == null ? [] : stored).map(function (s) { return String(s || '').trim().toUpperCase(); })
        .filter(function (s, i, a) { return /^[A-Z]{2}$/.test(s) && a.indexOf(s) === i; });
      return named.length === 1 ? named[0] : null;
    }
    // The runs of ZIPs to read for one state, as [from, before]. A run can hold a
    // neighbor state's ZIPs, so keep a row only when stateOf gives this state.
    function ranges(state) {
      var all = Object.keys(three).concat(Object.keys(MIXED)).sort(), out = [], open = null;
      all.forEach(function (k) {
        var mine = MIXED[k] ? !!MIXED[k][state] : three[k][0] === state;
        if (mine) { if (open) open[1] = +k + 1; else out.push(open = [k, +k + 1]); } else open = null;
      });
      return out.map(function (r) { return [r[0] + '00', r[1] > 999 ? null : ('000' + r[1]).slice(-3) + '00']; });
    }
    function states() { var s = {}; [ONE, OUTSIDE].concat(Object.keys(MIXED).map(function (k) { return MIXED[k]; })).forEach(function (T) { Object.keys(T).forEach(function (st) { s[st] = 1; }); }); return Object.keys(s).sort(); }
    // Anything that would give a ZIP two states. Empty when the table is whole.
    function problems() {
      var bad = [];
      Object.keys(three).forEach(function (k) { if (three[k].length > 1 || MIXED[k]) bad.push(k + ' is listed twice'); });
      Object.keys(five).forEach(function (z) { if (five[z].length > 1) bad.push(z + ' is listed twice'); });
      return bad;
    }
    return { stateOf: stateOf, ranges: ranges, states: states, problems: problems };
  }
  var live = make(ONE, MIXED);
  // The filter for one run, for a PostgREST query on a `zip` column.
  function rangeFilter(r) { return 'zip=gte.' + r[0] + (r[1] ? '&zip=lt.' + r[1] : ''); }
  // A two-letter code someone can search: the 50 states, DC, Puerto Rico and the
  // island territories, which have listings though the Census ZIP table has none.
  function isState(code) { var c = String(code || '').trim().toUpperCase(); return live.states().indexOf(c) >= 0 || /^(GU|VI|AS|MP)$/.test(c); }
  return { isState: isState, stateOf: live.stateOf, ranges: live.ranges, states: live.states, problems: live.problems, rangeFilter: rangeFilter,
    mainCounty: mainCounty, stateFromFips: stateFromFips, withTable: make, AS_OF: AS_OF, ZIPS: ZIPS };
});
