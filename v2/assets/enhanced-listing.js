// Enhanced listings (2026-12-22, a trial for one practice and the demo): the
// rules and the layout, in one file so the patient app and the portal's
// preview cannot drift apart.
//
// Who is enhanced is decided in netlify/functions/providers-public.js from the
// ENHANCED_LISTINGS variable, never here. It changes how a listing is drawn and
// nothing else: it must never reach search order, filters, pins or the AI
// navigator (scripts/test-enhanced-listing.mjs).
//
// cardParts and detailParts take the page's own h() helper, which sets text
// through textContent, and the page's own buttons: real ones in the patient
// app, inert ones in the preview. Anything not filled in is left out.
//
// Browser: window.EnhancedListing. Node: require().
(function (root) {
  'use strict';

  var DAYS = [['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'],
    ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday']];
  var SHUT = 'Closed all day';
  var CARD_PLANS = 4;   // plan names on the search card before "and N more"

  // The ENHANCED_LISTINGS value as a list of NPIs. Anything that is not
  // exactly 10 digits is ignored.
  function parseNpis(v) {
    var seen = {};
    return String(v == null ? '' : v).split(',').map(function (s) { return s.trim(); })
      .filter(function (s) { return /^\d{10}$/.test(s) && !seen[s] && (seen[s] = true); });
  }

  // A booking link that may be shown to patients, or null. https only, a real
  // host, and no user name or password hidden in it.
  function httpsUrl(v) {
    var s = String(v == null ? '' : v).trim();
    if (!s || s.length > 500 || /[\s\\]/.test(s) || !/^https:\/\//i.test(s)) return null;
    var u; try { u = new URL(s); } catch (e) { return null; }
    if (u.protocol !== 'https:' || u.username || u.password || u.hostname.indexOf('.') < 1) return null;
    return u.href;
  }

  function clock(t) {
    var m = /^([01]?\d|2[0-3]):([0-5]\d)/.exec(String(t || ''));
    if (!m) return null;
    var hr = +m[1];
    return (hr % 12 || 12) + ':' + m[2] + (hr < 12 ? ' AM' : ' PM');
  }
  // One day in words: "8:00 AM to 5:00 PM", "Closed all day", or null when the entry
  // cannot be read. A day the practice left out is closed (migration 005).
  function dayWords(v) {
    if (v == null) return SHUT;
    var a = clock(v.open), b = clock(v.close);
    return a && b ? a + ' to ' + b : null;
  }
  // The week, or [] when no day has readable hours: unknown is never "closed".
  function week(hours) {
    if (!hours || typeof hours !== 'object') return [];
    var rows = DAYS.map(function (d) { return { key: d[0], day: d[1], text: dayWords(hours[d[0]]) }; });
    return rows.some(function (r) { return r.text && r.text !== SHUT; }) ? rows.filter(function (r) { return r.text; }) : [];
  }
  function dayKey(date) { return DAYS[((date || new Date()).getDay() + 6) % 7][0]; }
  function today(hours, date) {
    var k = dayKey(date), r = week(hours).filter(function (x) { return x.key === k; })[0];
    return r ? r.text : null;
  }

  // The whole week on one line, days with the same hours together:
  // "Mon–Wed 8:00 AM to 5:00 PM · Fri 8:00 AM to 12:00 PM". Standard cards, the
  // portal and the market map print this. A time that cannot be read is left out.
  function weekLine(hours) {
    var out = [], run = null;
    DAYS.forEach(function (d) {
      var v = hours && hours[d[0]], text = v ? dayWords(v) : null, name = d[1].slice(0, 3);
      if (run && text && run.text === text) { run.end = name; return; }
      run = text ? { text: text, start: name, end: name } : null;
      if (run) out.push(run);
    });
    return out.map(function (r) { return (r.start === r.end ? r.start : r.start + '–' + r.end) + ' ' + r.text; }).join(' · ') || 'Not listed';
  }

  // One building: the street without its suite, plus ZIP. "100 Example Parkway,
  // Suite 4" and "100 EXAMPLE PKWY STE 210" are the same place. Tells a
  // practice's sites apart (hours, "2 more locations"); search results fold by
  // patient.js addrKey, which this must not replace: that would change the list.
  var SHORT = { STREET: 'ST', ROAD: 'RD', AVENUE: 'AVE', AV: 'AVE', DRIVE: 'DR', BOULEVARD: 'BLVD', LANE: 'LN', COURT: 'CT', PLACE: 'PL',
    PARKWAY: 'PKWY', PKY: 'PKWY', HIGHWAY: 'HWY', CIRCLE: 'CIR', TERRACE: 'TER', TRAIL: 'TRL', SQUARE: 'SQ', PLAZA: 'PLZ',
    NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W', NORTHEAST: 'NE', NORTHWEST: 'NW', SOUTHEAST: 'SE', SOUTHWEST: 'SW' };
  function siteKey(address, zip) {
    // A suite word counts only after a number and a street word, so "100 Space
    // Center Blvd" keeps its name.
    var a = String(address || '').toUpperCase().replace(/#.*$/, '').replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim()
      .replace(/^(\S+ \S+.*?) (?:\d+(?:ST|ND|RD|TH) )?(?:STE|SUITE|UNIT|APT|BLDG|BUILDING|FL|FLOOR|RM|ROOM|SPC|SPACE)(?:\d+\w*)?(?: .*)?$/, function (all, street) { return street; })
      .split(' ').map(function (w) { return Object.prototype.hasOwnProperty.call(SHORT, w) ? SHORT[w] : w; }).join(' ');
    return a ? a + '|' + String(zip || '').slice(0, 5) : null;
  }
  // Hours for the address shown: that location's own when it has them, else
  // the practice's.
  function hoursAt(reg, address, zip) {
    var k = siteKey(address, zip), at = k && (reg.locations || []).filter(function (l) { return siteKey(l.address_line, l.zip) === k; })[0];
    var own = at && week(at.office_hours).length ? at : reg;
    return { hours: own.office_hours || null, note: own.hours_note || null };
  }

  // The day the practice confirmed what it shows at this address, or null. The
  // listing's own date covers its own address; every other location has its own
  // date. An address the practice never saw on its confirm card gets none, and of
  // two entries in one building the older date counts.
  function confirmedOn(reg, address, zip) {
    var k = siteKey(address, zip); if (!reg || !k) return null;
    if (siteKey(reg.address_line, reg.zip) === k) return reg.confirmed_on || null;
    var days = (reg.locations || []).filter(function (l) { return siteKey(l.address_line, l.zip) === k; }).map(function (l) { return l.confirmed_on || ''; }).sort();
    return days[0] || null;
  }
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  // "2026-12-23" -> "December 23, 2026", or null. Read as text: a Date would move
  // it back a day in every US time zone.
  function longDate(v) {
    var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(v || ''));
    return m && MONTHS[m[2] - 1] ? MONTHS[m[2] - 1] + ' ' + (+m[3]) + ', ' + m[1] : null;
  }

  function phone(v) {
    var d = String(v || '').replace(/\D/g, '');
    if (d.length === 11 && d[0] === '1') d = d.slice(1);
    return d.length === 10 ? '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6) : String(v || '');
  }
  function addressOf(l) {
    return [l.address_line, l.city, [l.state, l.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  }

  // What an enhanced listing can show, as [label, filled in, what it adds,
  // where to fix it in the portal]. locs null: a listing with no location list.
  function checklist(p, ins, locs) {
    p = p || {};
    return [
      ['Description', !!String(p.bio || '').trim(), 'Leads your card and your page.', '#/listing/about'],
      ['Office hours', week(p.office_hours).length > 0, 'Today\'s hours on the card, the full week on your page.', '#/listing/hours'],
      ['Accepting new patients', p.accepting_new_patients === true || p.accepting_new_patients === false, 'Shown on the card.', '#/listing/availability'],
      ['Telehealth', p.telehealth === true || p.telehealth === false, 'Shown on the card when you offer it.', '#/listing/availability'],
      ['Insurance plans', (ins || []).length > 0, 'Plan names on the card and your page.', '#/listing/insurance'],
      ['Phone number', !!p.phone, 'The call button.', '#/listing/about'],
      ['Booking link', !!httpsUrl(p.booking_url), 'A button to your own booking page. It must start with https.', '#/listing/about'],
      ['Address', !!p.address_line || (locs || []).some(function (l) { return l.address_line; }), 'The directions button and your locations.', locs === null ? '#/listing/address' : '#/locations']
    ];
  }

  function label(h) { return h('div', { class: 'en-label' }, 'Enhanced listing'); }

  // The search card's contents. v: {top, type, address, bio, hours, payers,
  // badges, actions, extra}; top, badges, actions and extra are nodes.
  function cardParts(h, v) {
    var t = today(v.hours, v.now), plans = v.payers || [], more = plans.length - CARD_PLANS;
    var facts = [];
    if (t) facts.push(h('dt', {}, 'Hours today'), h('dd', {}, t));
    if (plans.length) facts.push(h('dt', {}, 'Insurance taken'), h('dd', {},
      h('span', { 'data-no-i18n': '' }, plans.slice(0, CARD_PLANS).join(', ')), more > 0 ? ' ' : null, more > 0 ? h('span', {}, 'and ' + more + ' more') : null));
    return [
      label(h), v.top,
      v.type ? h('div', { class: 'res-spec' }, v.type) : null,
      v.address ? h('div', { class: 'res-addr' }, v.address) : null,
      v.bio ? h('p', { class: 'en-bio', 'data-no-i18n': '' }, v.bio) : null,
      v.badges && v.badges.length ? h('div', { class: 'badges' }, v.badges) : null,
      facts.length ? h('dl', { class: 'en-facts' }, facts) : null,
      v.extra || null,
      v.actions && v.actions.length ? h('div', { class: 'actions' }, v.actions) : null
    ];
  }

  // The listing's own page: description, hours, locations, insurance, contact.
  // v: {bio, badges, hours, hoursNote, locations, payers, actions,
  // locActions(location) -> nodes}.
  function detailParts(h, v) {
    var rows = week(v.hours), k = dayKey(v.now), locs = (v.locations || []).filter(function (l) { return l.address_line; });
    var sec = function (title) { return h('h3', { class: 'en-h' }, title); };
    return [
      label(h),
      v.bio ? h('p', { class: 'en-about', 'data-no-i18n': '' }, v.bio) : null,
      v.badges && v.badges.length ? h('div', { class: 'badges' }, v.badges) : null,
      rows.length ? h('section', { class: 'en-sec' }, sec('Office hours'),
        h('table', { class: 'en-week' }, h('tbody', {}, rows.map(function (r) {
          return h('tr', { class: r.key === k ? 'now' : null }, h('th', { scope: 'row' }, h('span', {}, r.day), r.key === k ? h('span', { class: 'en-today' }, 'Today') : null), h('td', {}, r.text));
        }))),
        v.hoursNote ? h('p', { class: 'en-small', 'data-no-i18n': '' }, v.hoursNote) : null) : null,
      locs.length ? h('section', { class: 'en-sec' }, sec(locs.length === 1 ? 'Location' : 'Locations'),
        h('ul', { class: 'en-locs' }, locs.map(function (l) {
          var own = week(l.office_hours).length ? today(l.office_hours, v.now) : null, acts = v.locActions ? v.locActions(l) : [];
          return h('li', {},
            l.label ? h('b', { 'data-no-i18n': '' }, l.label) : null,
            h('div', { 'data-no-i18n': '' }, addressOf(l)),
            l.confirmed ? h('div', { class: 'en-small confirmed' }, l.confirmed) : null,
            l.verified === false ? h('div', { class: 'en-small' }, 'Address added by the practice') : null,
            own ? h('div', { class: 'en-small' }, h('span', {}, 'Hours today'), ': ', h('span', {}, own)) : null,
            acts.length ? h('div', { class: 'en-loc-acts' }, acts) : null);
        }))) : null,
      (v.payers || []).length ? h('section', { class: 'en-sec' }, sec('Insurance taken'),
        h('ul', { class: 'en-plans', 'data-no-i18n': '' }, v.payers.map(function (x) { return h('li', {}, x); })),
        h('p', { class: 'en-small' }, 'The practice gave us this list. Call to confirm your plan.')) : null,
      v.actions && v.actions.length ? h('div', { class: 'actions sheet-acts en-contact' }, v.actions) : null
    ];
  }

  var api = { parseNpis: parseNpis, httpsUrl: httpsUrl, clock: clock, week: week, weekLine: weekLine, today: today, siteKey: siteKey, hoursAt: hoursAt, confirmedOn: confirmedOn, longDate: longDate,
    phone: phone, addressOf: addressOf, checklist: checklist, cardParts: cardParts, detailParts: detailParts };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EnhancedListing = api;
})(typeof window !== 'undefined' ? window : this);
