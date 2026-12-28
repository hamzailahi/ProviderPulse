// dashboard-ask.js: the one-line search at the top of the dashboard (2026-12-28).
// ask-box.js reads the line; this fills in the Place, Specialty and Exact provider type
// boxes from it, runs the same search they run, and says what was not understood.
(function () {
  'use strict';
  var form = document.getElementById('ctx-form'), box = document.getElementById('ask-in'), say = document.getElementById('ask-say'), place = document.getElementById('addressInput');
  if (!form || !box || !say || !window.AskBox) return;
  var D = window.ppDash, S = window.ppSpecialty, el = D.el, fresh = false, runs = 0;
  // Whichever was typed in last is what Search reads.
  box.addEventListener('input', function () { fresh = true; });
  [place, document.getElementById('specialty-select'), document.getElementById('tax-dropdown-list')].forEach(function (b) {
    if (b) b.addEventListener(b === place ? 'input' : 'change', function () { fresh = false; runs++; box.value = ''; tell([]); });
  });

  // Back, Forward or a link opened another search: the line and its note were the last one's.
  window.addEventListener('hashchange', function () { fresh = false; runs++; box.value = ''; tell([]); });
  // lines: text, or [text, button]. The note stays while the search folds, until it is closed.
  function tell(lines) {
    while (say.firstChild) say.removeChild(say.firstChild);
    lines = lines.filter(Boolean);
    say.hidden = !lines.length;
    if (!lines.length) return;
    say.appendChild(el('div', {}, lines.map(function (l) { return el('p', {}, l); })));
    say.appendChild(el('button', { type: 'button', class: 'ask-x', 'aria-label': 'Close this note', onclick: function () { tell([]); (form.hidden ? document.getElementById('ctx-change') : box).focus(); } }, '\u00d7'));
  }
  function q(t) { return '\u201c' + t + '\u201d'; }
  // "Did you mean" buttons. Each says the whole line again with the right word in it.
  function mean(list, pick, lead) {
    return list.length ? [lead || 'Did you mean: ', list.map(function (n) { return el('button', { type: 'button', class: 'ask-chip', onclick: function () { pick(n); } }, n); })] : '';
  }
  function typeName(n) { return MarketModel.lowerName(n); }
  function bare(n) { return n.split(',')[0].toLowerCase().replace(/^the | county$/g, ''); }
  function here() { return D.loaded(); }

  // The features the map service has for these words, spelled right or not.
  function lookUp(t) { return geo(encodeURIComponent(t) + '.json?country=us&limit=10&language=en&fuzzyMatch=true&types=municipality,joint_municipality,county,place,neighbourhood,municipal_district,locality'); }

  // { q } to search, or { ask, close } when the place is not one we can be sure of.
  async function settle(s) {
    var t = s.place, known = '', also = [];
    if (/^l\.?\s?a\.?$/i.test(t)) return { ask: q(t) + ' can be two places.', close: ['Los Angeles, CA', 'Louisiana'] };
    var fixed = Places.fixed(t, COUNTY_NAMES);
    if (fixed && fixed.ask) return { ask: fixed.ask, close: [] };
    known = AskBox.where(t, COUNTY_NAMES);
    // "Collierville, TN 38017", with no house number: its ZIP says exactly where.
    var zip = !known && /^\D+(\d{5})(?:-\d{4})?(?:,?\s+[a-z]{2})?$/i.exec(t);
    if (zip && AskBox.where(zip[1])) known = zip[1];
    var address = /\d/.test(t) && !known, found = null;
    if (/^\d{5}(-\d{4})?$/.test(t) && !known) return { ask: q(t) + ' is not a US ZIP.', close: [] };
    if (address) {
      found = await geo(encodeURIComponent(t) + '.json?country=us&limit=5&language=en&autocomplete=false');
      if (found && !Places.centerOf(t, found)) return { ask: 'We couldn\u2019t find ' + q(t) + '. Check the address, or use its ZIP.', close: [] };
    } else if (!known) {
      found = await lookUp(t);
      var twins = AskBox.twins(t, found);
      if (twins.length > 1 && twins.large === 1) { t = twins[0]; also = twins.slice(1, 4); }
      else if (twins.length > 1) return { ask: 'There is more than one ' + Places.proper(t) + '.', close: twins.slice(0, 4), which: true };
      if (!also.length && found && !Places.neighborhoodOf(t, found)) {
        var j = AskBox.judge(t, found);
        if (j.ask) return { ask: 'There is more than one ' + Places.proper(t) + '.', close: j.ask.slice(0, 4), which: true };
        if (!j.sure) {
          var all = AskBox.bigger(t, COUNTY_NAMES);
          if (all) return { ask: 'We couldn\u2019t find ' + q(t) + '.', close: [AskBox.closePlaces(all)[0] || all], lead: 'Search all of it instead: ' };
          var near = AskBox.closePlaces(t).concat(j.close).filter(function (n, i, a) { return a.findIndex(function (m) { return bare(m) === bare(n); }) === i; });
          return { ask: 'We couldn\u2019t find a place called ' + q(t) + '.', close: near.slice(0, 3), unknown: true };
        }
        if (j.name) t = j.name;
      }
    }
    var name = known || Places.proper(t, COUNTY_NAMES, found), note = '', miles = s.miles, state = /^[A-Z]{2}$/.test(name) || !!Places.stateCode(name);
    if (state) name = Places.proper(name);
    if (miles && (state || /^\d{5},/.test(name))) { note = 'Miles are measured from one place, so this is all of ' + (state ? name : 'those ZIPs') + '.'; miles = 0; }
    else if (!miles && (address || s.near && /^\d{5}$/.test(name))) { miles = AskBox.NEAR_MILES; if (!s.notes.length) note = (address ? 'Showing' : q('Near') + ' means') + ' within ' + miles + ' miles. Change the miles in the Place box.'; }
    if (zip && known === zip[1]) note = 'This is ZIP ' + known + ', from ' + q(t) + '. ' + note;
    return { q: miles ? 'within ' + miles + (miles === 1 ? ' mile of ' : ' miles of ') + name : name, note: note, also: also, name: name };
  }

  async function run(line) {
    var me = ++runs, s = AskBox.split(line), p = null;
    tell([]);
    if (s.two) { tell(['One place at a time.', mean(s.two, function (n) { again(s.what, n, s); }, 'Choose: ')]); return; }
    if (s.place) {
      if (!AskBox.where(s.place, COUNTY_NAMES)) tell(['Finding ' + Places.proper(s.place, COUNTY_NAMES) + '\u2026']);
      p = await settle(s);
      if (me !== runs) return;
      // One word that could be a place or a misspelt specialty, and is no place.
      if (p.unknown && s.either) { s.what = s.place; s.place = ''; p = null; }
    }
    var c = AskBox.care(s.what), notes = s.notes.concat(c.notes || []);
    if (c.read) notes.unshift('Read ' + q(s.what) + ' as ' + q(c.read) + '.');
    c.unused = s.dropped.concat(c.unused || []);
    if (c.unused.length) notes.push('Not used: ' + c.unused.map(q).join(', ') + '.');
    var other = !c.unknown && (c.close || []).length ? mean(c.close, function (n) { again(n, s.place, s); }, c.offer ? 'This shows ' + typeName(c.type) + ' only. See instead: ' : 'Search instead for: ') : '';
    var label = c.label || '', codes = c.codes || null;

    if (c.unknown) notes.unshift(['We didn\u2019t understand ' + q(c.unknown) + (p && p.q ? ', so this shows everyone. ' : '. '), mean(c.close || [], function (n) { again(n, s.place, s); })]);
    // The place is missing or unclear: the specialty is kept, and only the place is asked for.
    if (!p || !p.q) {
      var now = here();
      if (!c.unknown && (s.what || !p)) { if (now) S.set(label, codes); else { S.preset(label, codes); window.ppEveryone = !label && !codes; } }
      var need = p ? [p.ask + ' ' + (now ? 'The map still shows ' + now + '. ' : ''), mean(p.close, function (n) { again(s.what, n, s); }, p.lead || (p.which ? 'Which one: ' : ''))]
        : s.here ? 'We don\u2019t use your location here. Type a city or ZIP.' + (now ? ' The map still shows ' + now + '.' : '')
        : now ? 'No place in the line, so this is still ' + now + '.' : 'Where? Add a city or ZIP.';
      tell([need].concat(notes, [other]));
      if (now && !p && !s.here && !c.unknown) { window.ppCtx.close(); return; }
      if (p) { place.value = s.place; }
      window.ppCtx.open(true);
      (p || s.here || !c.unknown ? place : box).focus();
      return;
    }
    tell(notes.concat([other, p.note, p.also.length ? mean(p.also, function (n) { again(s.what, n, s); }, 'This is ' + p.name + '. There is also: ') : '']));
    place.value = p.q;
    D.homeNow();
    if (p.q === here()) { S.set(label, codes); window.ppCtx.close(); return; }
    S.preset(label, codes);
    window.ppEveryone = !label && !codes;
    var find = document.getElementById('searchInput'); if (find) find.value = '';      // a name looked for in the last area
    if (!here()) openPlace('answer');
    omniSearch(p.q);
  }
  // A suggestion was pressed: the same line, with that part replaced.
  function again(what, where, s) {
    var near = s.miles ? ' within ' + s.miles + ' miles of ' : s.near ? ' near ' : ' in ';
    box.value = (what || '') + (where ? (what ? near : near.trim() === 'in' ? '' : near.trim() + ' ') + where : '');
    run(box.value);
  }

  window.ppAsk = {
    // True when the line was what the person typed last, and this has taken the search.
    submit: function () {
      if (!fresh && !(document.activeElement === box && box.value.trim())) {
        if (!box.value.trim() && !place.value.trim()) { box.focus(); return true; }
        if (box.value.trim() && !place.value.trim()) { run(box.value.trim()); return true; }
        return false;
      }
      if (!box.value.trim()) { fresh = false; if (place.value.trim()) return false; box.focus(); return true; }
      fresh = false;
      run(box.value.trim()).catch(function (e) { console.error('ask', e); tell(['That search did not run. Use the Place and Specialty boxes.']); });
      return true;
    },
    clear: function () { box.value = ''; fresh = false; tell([]); }
  };
})();
