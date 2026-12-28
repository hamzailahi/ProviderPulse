/* home.js: the homepage's search (home.html, 2026-12-27).
   It searches nothing itself. It hands the words to patient search at /find,
   which puts them in its own form and presses Search (firstRender in
   patient.js). The words can be a symptom, so they travel in this tab's
   sessionStorage, are used once, and never go in the address bar. */
(function () {
  'use strict';
  var need = document.getElementById('need'), near = document.getElementById('near'), msg = document.getElementById('msg');
  if (window.Track) Track.view('home');

  var list = document.getElementById('needList');
  SPECIALTIES.forEach(function (x) {
    var o = document.createElement('option');
    o.value = x[0];
    list.appendChild(o);
  });

  function send(what, step) {
    if (window.Track) Track.step('home', step);
    try {
      sessionStorage.setItem('pp.lang.search', JSON.stringify({ at: Date.now(), typed: true, what: what, near: near.value.trim() }));
    } catch (e) { /* private mode: patient search opens empty */ }
    location.href = '/find';
  }

  document.getElementById('find').addEventListener('submit', function (e) {
    e.preventDefault();
    var what = need.value.trim();
    msg.textContent = what ? '' : 'Tell us what you need, such as a dentist, back pain or an MRI.';
    need.setAttribute('aria-invalid', String(!what));
    if (!what) { need.focus(); return; }
    send(what, 'search_run');
  });
  document.getElementById('kinds').addEventListener('click', function (e) {
    var b = e.target.closest('[data-kind]');
    if (b) send(b.getAttribute('data-kind'), 'kind_open');
  });
})();
