// guided-search.js (2026-12-22, the user's brief): the optional "Help me
// search" steps in the patient app, one question per screen. It only collects
// answers; patient.js puts them in the search form and presses Search
// (findEls.fill), so the results are the form's own.
//
// The answers live in this page's memory and nowhere else: not in storage, a
// counter, a request of their own, the address bar or history.state. The hash
// holds the step number (#/guide/2) and history.state a position in `trail`,
// so a reload forgets the answers and starts at step 1.
(function (root) {
  'use strict';
  var STEPS = { care: 1, notice: 1, kind: 1, unsure: 1, where: 2, insurance: 3, distance: 4 };
  var DOCTORS = 'Doctors & clinics', PRIMARY = 'Primary care / family doctor';
  // The form's own insurance choice for someone without a plan (payers.js).
  var SELF_PAY = 'Uninsured / self-pay';

  // Specialties offered inside each care group. Doctors & clinics gets every
  // other one. FORM_GROUPS are specialties the search form itself answers with
  // a whole group (typing "Pharmacy" finds Pharmacies), so only that group is
  // offered. test-guided-search.mjs checks no specialty is lost and that the
  // form reads every choice back as the same search.
  var IN_GROUP = {
    'Mental health & addiction': ['Mental health & counseling'],
    'Therapy & rehab': ['Physical & occupational therapy', 'Speech & language therapy', 'Chiropractic',
      'Hearing & audiology', 'Behavior therapy (ABA)', 'Acupuncture, massage & naturopathy'],
    'Home & senior care': ['Home health & in-home care', 'Nursing & assisted living', 'Hospice & palliative care'],
    'Community & support services': ['Care coordination & community health']
  };
  var FORM_GROUPS = ['Dental', 'Urgent care & emergency', 'Imaging & lab', 'Pharmacy', 'Medical equipment & supplies'];
  function kindsIn(group, labels) {
    if (group !== DOCTORS) return IN_GROUP[group] || [];
    var taken = FORM_GROUPS.concat.apply(FORM_GROUPS, Object.keys(IN_GROUP).map(function (g) { return IN_GROUP[g]; }));
    return labels.filter(function (l) { return taken.indexOf(l) === -1; });
  }
  // Ambulances sit in Rides & transport, so it gets the 911 screen too.
  function noticeFor(group) {
    return group === 'Emergency rooms & hospitals' || group === 'Rides & transport' ? '911'
      : group === 'Mental health & addiction' ? '988' : null;
  }
  function blank(zip, miles, payer) {
    return { group: '', care: '', zip: zip || '', origin: null, miles: miles, payer: payer || '', plan: '' };
  }
  function copy(a) { var o = {}; for (var k in a) o[k] = a[k]; return o; }

  // The answers row above the results: [screen, question, answer, Edit's name].
  function rows(a) {
    return [['care', 'Kind of care', a.care, 'Edit kind of care'],
      ['where', 'Near', a.origin ? a.origin.label : a.zip, 'Edit where to look'],
      ['insurance', 'Insurance', a.plan === 'none' ? 'No insurance' : a.plan === 'unsure' ? 'Not sure' : a.payer || 'Any insurance', 'Edit insurance'],
      ['distance', 'Distance', 'Within ' + a.miles + ' miles', 'Edit distance']];
  }

  // d: h, clear, labels, groups, blurb, radii, signedIn(), defaults(),
  // locateMe(), loadPayers(zip), onStart(), onAsk(), onClose(), onFinish(a, first).
  function create(d) {
    var h = d.h, el = null, run = null, runs = 0;

    function fresh() {
      run = { id: ++runs, a: d.defaults(), trail: [{ screen: 'care' }], at: 0, painted: null, done: false };
      d.onStart();
    }
    function mark() { return { guide: run.at, run: run.id }; }
    function hash() { return '#/guide/' + STEPS[run.trail[run.at].screen]; }
    function go(screen, edit) {
      run.trail = run.trail.slice(0, run.at + 1);
      run.trail.push({ screen: screen, edit: !!edit });
      run.at++;
      root.history.pushState(mark(), '', hash());
      paint();
    }
    // Editing one answer goes straight back to the results.
    function next(screen) {
      if (run.trail[run.at].edit) return finish();
      go(screen);
    }
    function finish() {
      var first = !run.done;
      run.done = true;
      d.onFinish(copy(run.a), first);
    }

    function start() {
      fresh();
      root.history.pushState(mark(), '', hash());
      paint();
    }
    function edit(screen, answers) {
      if (!run) return;
      run.a = copy(answers);
      go(screen, true);
    }
    // The page is on a guide address: work out which screen that is.
    function show() {
      var st = root.history.state;
      if (run && st && st.run === run.id && run.trail[st.guide]) run.at = st.guide;
      else {
        if (!run) fresh(); else { run.trail = [{ screen: 'care' }]; run.at = 0; run.painted = null; }
        root.history.replaceState(mark(), '', hash());
      }
      paint();
    }

    // ---- pieces -------------------------------------------------------------
    function choice(name, sub, on, pick, cls) {
      return h('button', { class: 'gd-choice' + (cls ? ' ' + cls : ''), type: 'button', 'aria-pressed': on ? 'true' : 'false', onclick: pick },
        h('span', { class: 'gd-name' }, name), sub ? h('span', { class: 'gd-sub' }, sub) : null);
    }
    function primary(text, pick) { return h('button', { class: 'gd-go', type: 'button', onclick: pick }, text); }
    // data-no-count: these are not calls to a practice, and no counter may say
    // that somebody needed them.
    function line(text, href) { return h('a', { class: 'gd-go gd-line', href: href, 'data-no-count': '1' }, text); }
    function skip(pick) { return run.trail[run.at].edit ? null : h('button', { class: 'gd-skip', type: 'button', onclick: pick }, 'Skip this question'); }
    function edited() { return run.trail[run.at].edit; }
    function unsure() {
      if (d.signedIn()) { d.onAsk(); return; }
      go('unsure', edited());
    }

    var SCREENS = {
      care: function (a) {
        return ['What kind of care do you need?', [
          h('p', { class: 'gd-911' }, 'In an emergency, call 911.'),
          h('div', { class: 'gd-grid' }, d.groups.map(function (g) {
            return choice(g, d.blurb[g], a.group === g, function () {
              if (a.group !== g) a.care = '';
              a.group = g;
              if (noticeFor(g)) go('notice', edited()); else afterCare();
            });
          }), choice('Not sure', 'We can help you pick', false, unsure))]];
      },
      notice: function (a) {
        var crisis = noticeFor(a.group) === '988';
        return [crisis ? 'Do you need to talk to someone now?' : 'Is this an emergency?', [
          h('p', { class: 'gd-text' }, crisis ? 'Call or text 988, the Suicide & Crisis Lifeline. It is free, confidential and open 24 hours a day.' : 'If it is, call 911 now. Do not wait for search results.'),
          crisis ? h('p', { class: 'gd-text' }, 'If someone is in danger, call 911.') : null,
          h('div', { class: 'gd-stack' }, crisis ? [line('Call 988', 'tel:988'), line('Text 988', 'sms:988')] : null, line('Call 911', 'tel:911'),
            h('button', { class: 'gd-choice gd-center', type: 'button', onclick: afterCare }, 'Continue my search'))]];
      },
      kind: function (a) {
        var list = kindsIn(a.group, d.labels);
        return ['Which of these is closest?', [
          h('p', { class: 'gd-text' }, a.group),
          h('div', { class: 'gd-grid' },
            a.group === DOCTORS ? null : choice('Everything in this group', null, a.care === a.group, function () { a.care = a.group; next('where'); }),
            list.map(function (l) { return choice(l, null, a.care === l, function () { a.care = l; next('where'); }); }),
            choice('Not sure', 'We can help you pick', false, unsure))]];
      },
      unsure: function (a) {
        return ['Start with primary care', [
          h('p', { class: 'gd-text' }, 'A family doctor can refer you to a specialist if you need one.'),
          h('div', { class: 'gd-stack' },
            primary('Search for primary care', function () { a.group = DOCTORS; a.care = PRIMARY; next('where'); }),
            h('a', { class: 'gd-link', href: '/signin' }, 'Have an account? Sign in to describe what you need'))]];
      },
      where: function (a) {
        var msg = h('p', { class: 'gd-msg', role: 'alert' });
        var zip = h('input', { id: 'gdZip', class: 'gd-input', inputmode: 'numeric', maxlength: '5', autocomplete: 'off', value: a.zip, 'aria-describedby': 'gdMsg' });
        msg.id = 'gdMsg';
        if (a.origin) zip.value = '';
        var mine = run.at, id = run.id;
        var loc = choice('Use my location', null, !!a.origin, function () {
          loc.disabled = true; msg.textContent = 'Finding your location…';
          d.locateMe().then(function (o) {
            if (run.id !== id || run.at !== mine || run.painted !== mine) return;
            a.origin = o; a.zip = o.zip || '';
            next('insurance');
          }, function () { loc.disabled = false; msg.textContent = 'We could not get your location. Enter your ZIP code instead.'; });
        }, 'gd-center');
        return ['Where should we look?', [
          h('form', { class: 'gd-stack', novalidate: 'novalidate', onsubmit: function (e) {
            e.preventDefault();
            var v = zip.value.trim();
            if (!v && a.origin) { next('insurance'); return; }
            if (!/^\d{5}$/.test(v)) { msg.textContent = 'Enter a 5-digit ZIP code.'; zip.setAttribute('aria-invalid', 'true'); zip.focus(); return; }
            a.zip = v; a.origin = null;
            next('insurance');
          } },
            h('label', { class: 'gd-label', for: 'gdZip' }, 'ZIP code'), zip, msg,
            h('button', { class: 'gd-go', type: 'submit' }, 'Next')),
          h('p', { class: 'gd-or' }, 'or'),
          h('div', { class: 'gd-stack' }, loc)]];
      },
      insurance: function (a) {
        var msg = h('p', { class: 'gd-msg', role: 'alert' });
        var plan = h('select', { id: 'gdPlan', class: 'gd-input' }, h('option', { value: '' }, 'Choose your plan'));
        function fill(names) {
          if (a.payer && a.payer !== SELF_PAY && names.indexOf(a.payer) === -1) names.unshift(a.payer);
          names.forEach(function (n) { plan.appendChild(h('option', { value: n, selected: a.plan !== 'none' && n === a.payer }, n)); });
        }
        d.loadPayers(a.zip).then(function (list) {
          fill(list.map(function (x) { return x.name; }).filter(function (n) { return n !== SELF_PAY; }));
          if (!list.length) msg.textContent = 'The list of plans did not load. You can skip this question.';
        });
        function set(payer, how) { return function () { a.payer = payer; a.plan = how; next('distance'); }; }
        return ['Do you have health insurance?', [
          h('form', { class: 'gd-stack', novalidate: 'novalidate', onsubmit: function (e) {
            e.preventDefault();
            if (!plan.value) { msg.textContent = 'Choose a plan, or pick one of the other answers.'; plan.focus(); return; }
            set(plan.value, 'plan')();
          } },
            h('label', { class: 'gd-label', for: 'gdPlan' }, 'My plan'), plan, msg,
            h('button', { class: 'gd-go', type: 'submit' }, 'Next')),
          h('p', { class: 'gd-or' }, 'or'),
          h('div', { class: 'gd-grid' },
            choice('No insurance', null, a.plan === 'none', set(SELF_PAY, 'none')),
            choice('Not sure', null, a.plan === 'unsure', set('', 'unsure'))),
          skip(function () { var b = d.defaults(); set(b.payer, '')(); })]];
      },
      distance: function (a) {
        return ['How far can you travel?', [
          h('div', { class: 'gd-grid' }, d.radii.map(function (m) {
            return choice('Within ' + m + ' miles', null, a.far && a.miles === m, function () { a.miles = m; a.far = true; finish(); });
          })),
          skip(function () { a.miles = d.defaults().miles; a.far = false; finish(); })]];
      }
    };
    // A group with nothing to choose inside it is itself the answer.
    function afterGroup() {
      if (kindsIn(run.a.group, d.labels).length) return 'kind';
      run.a.care = run.a.group;
      return 'where';
    }
    function afterCare() {
      var to = afterGroup();
      if (to === 'where') next('where'); else go('kind', edited());
    }

    function paint() {
      if (!el || run.painted === run.at) return;
      run.painted = run.at;
      var screen = run.trail[run.at].screen, made = SCREENS[screen](run.a);
      var title = h('h2', { id: 'gdTitle', class: 'gd-title', tabindex: '-1', 'aria-describedby': 'gdStep' }, made[0]);
      d.clear(el);
      el.appendChild(h('div', { class: 'gd-in' },
        h('p', { class: 'gd-step', id: 'gdStep' }, 'Step ' + STEPS[screen] + ' of 4'),
        title, made[1],
        h('div', { class: 'gd-foot' },
          run.at > 0 ? h('button', { class: 'gd-back', type: 'button', onclick: function () { root.history.back(); } }, 'Back') : null,
          h('button', { class: 'gd-link', type: 'button', onclick: d.onClose }, 'Use the search form instead'))));
      root.scrollTo(0, 0);
      title.focus({ preventScroll: true });
    }

    return {
      start: start, edit: edit, show: show,
      attach: function (node) { el = node; if (run) run.painted = null; },
      left: function () { if (run) run.painted = null; }
    };
  }

  var api = { create: create, rows: rows, kindsIn: kindsIn, noticeFor: noticeFor, blank: blank, STEPS: STEPS, SELF_PAY: SELF_PAY, FORM_GROUPS: FORM_GROUPS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GuidedSearch = api;
})(typeof window !== 'undefined' ? window : this);
