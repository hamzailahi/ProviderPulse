// The admin's "View as" switch (2026-10-25, the user's choice): one button on
// the patient app, the portal, the market dashboard and the review queue,
// shown only for the admin account (ADMIN_EMAILS; lib/auth.js isAdmin, which
// auth-login and auth-refresh report as `admin`). It only moves between
// pages. Every page's server checks still decide what the account may see or
// do, so a session edited to claim `admin` gains a menu and nothing else.
// Viewer accounts (VIEWER_EMAILS, 2026-11-10) get the same switch without
// the review queue.
// On a phone (2026-12-28) it is a slim strip at the top of the page instead of a
// button floating over it, where it covered whatever sat under it.
(function () {
  var VIEWS = [
    ['/', 'Homepage'],
    ['/find', 'Patient app'],
    ['/portal', 'Provider portal'],
    ['/dashboard', 'Market dashboard'],
    ['/admin-review.html', 'Review queue'],
    ['/status', 'Status']
  ];
  var s = null;
  try { s = JSON.parse(sessionStorage.getItem('pp.session.v1') || localStorage.getItem('pp.session.v1') || 'null'); } catch (e) { s = null; }
  if (!s || !(s.admin || s.viewer) || !s.access_token) return;
  if (!s.admin) VIEWS = VIEWS.filter(function (v) { return v[0] !== '/admin-review.html'; });
  // The status page is for staff and the admin, never a viewer (UX plan 3.3).
  if (!s.admin) VIEWS = VIEWS.filter(function (v) { return v[0] !== '/status'; });

  var path = location.pathname.replace(/\/+$/, '') || '/';
  var here = path === '/' || /\/home\.html$/.test(path) ? '/'
    : /\/(find|app\.html)$/.test(path) ? '/find'
    : /portal/.test(path) ? '/portal'
    : /dashboard|\/index\.html$/.test(path) ? '/dashboard'
    : /admin-review/.test(path) ? '/admin-review.html'
    : /\/status(\.html)?$/.test(path) ? '/status' : '';

  function el(tag, attrs, text) {
    var n = document.createElement(tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (text) n.textContent = text;
    return n;
  }
  var css = el('style', {});
  css.textContent =
    '#pp-admin{position:fixed;left:12px;bottom:12px;z-index:10000;font:600 13px/1.2 system-ui,-apple-system,"Segoe UI",sans-serif}' +
    '#pp-admin>button{background:#0f172a;color:#fff;border:1px solid rgba(255,255,255,.45);border-radius:999px;padding:10px 14px;min-height:40px;cursor:pointer;box-shadow:0 4px 14px rgba(15,23,42,.25)}' +
    '#pp-admin>button:focus-visible,#pp-admin a:focus-visible{outline:3px solid #2F4DEB;outline-offset:2px}' +
    '#pp-admin .menu{position:absolute;left:0;bottom:48px;background:#fff;color:#0f172a;border:1px solid #d5dde8;border-radius:12px;padding:6px;min-width:200px;box-shadow:0 10px 30px rgba(15,23,42,.18)}' +
    '#pp-admin .menu[hidden]{display:none}' +
    // Origin-aware (2026-12-17): the menu grows out of the button that opened
    // it; transform-origin is set from the button's position on each open.
    '#pp-admin .menu{opacity:0;transform:scale(.6);transition:opacity 140ms ease-out,transform 180ms cubic-bezier(.2,.9,.3,1.2)}' +
    '#pp-admin .menu.open{opacity:1;transform:none}' +
    '@media (prefers-reduced-motion:reduce){#pp-admin .menu{transition:none}}' +
    '#pp-admin .menu p{margin:4px 8px 6px;color:#64748b;font-weight:600;font-size:11.5px;text-transform:uppercase;letter-spacing:.06em}' +
    '#pp-admin a{display:block;padding:10px;border-radius:8px;color:#0f172a;text-decoration:none}' +
    '#pp-admin a:hover{background:#f1f5f9}' +
    '#pp-admin a[aria-current=page]{background:#E9EDFF;color:#1D2F9E}' +
    '@media (max-width:900px){#pp-admin{position:relative;left:auto;bottom:auto;flex:none;display:block;background:#1B2147}' +
    '#pp-admin>button{display:block;width:100%;min-height:44px;padding:0 16px;border:0;border-radius:0;background:none;text-align:left;box-shadow:none}' +
    '#pp-admin>button::after{content:"";display:inline-block;width:6px;height:6px;margin-left:8px;border:solid #fff;border-width:0 2px 2px 0;transform:translateY(-3px) rotate(45deg)}' +
    '#pp-admin>button:focus-visible{outline-color:#FFC83D;outline-offset:-4px}' +
    '#pp-admin .menu{left:12px;top:48px;bottom:auto}#pp-admin a{min-height:44px}}' +
    '@media print{#pp-admin{display:none}}';
  document.head.appendChild(css);

  var box = el('div', { id: 'pp-admin' });
  var btn = el('button', { type: 'button', 'aria-expanded': 'false', 'aria-controls': 'pp-admin-menu' }, s.admin ? 'Admin: view as' : 'Viewer: view as');
  var menu = el('div', { class: 'menu', id: 'pp-admin-menu', hidden: '' });
  menu.appendChild(el('p', {}, 'View as'));
  VIEWS.forEach(function (v) {
    var a = el('a', { href: v[0] }, v[1]);
    if (v[0] === here) a.setAttribute('aria-current', 'page');
    menu.appendChild(a);
  });
  // The point the menu grows from and shrinks back into: the middle of the
  // button, measured in the menu's own box.
  function originFromButton() {
    // Layout offsets, not getBoundingClientRect: they ignore the menu's own
    // scale, so a half-open menu still measures true.
    menu.style.transformOrigin = Math.round(btn.offsetLeft + btn.offsetWidth / 2 - menu.offsetLeft) + 'px ' +
      Math.round(btn.offsetTop + btn.offsetHeight / 2 - menu.offsetTop) + 'px';
  }
  var hideTimer = 0;
  function open() {
    clearTimeout(hideTimer);
    menu.hidden = false; btn.setAttribute('aria-expanded', 'true');
    originFromButton();
    void menu.offsetWidth;               // start from the closed state
    menu.classList.add('open');
  }
  function close() {
    if (menu.hidden) return;
    btn.setAttribute('aria-expanded', 'false');
    originFromButton();
    menu.classList.remove('open');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(function () { menu.hidden = true; }, 190);
  }
  btn.addEventListener('click', function () {
    if (btn.getAttribute('aria-expanded') === 'true') close(); else open();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  document.addEventListener('click', function (e) { if (!box.contains(e.target)) close(); });
  box.appendChild(menu); box.appendChild(btn);
  function mount() { document.body.insertBefore(box, document.body.firstChild); }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
