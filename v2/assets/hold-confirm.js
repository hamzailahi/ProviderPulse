/* Hold to confirm (2026-12-16, the user's pick from a list of transitions).
 *
 * HoldConfirm.wire(button, {hint, onConfirm, ms}) turns a button that used to
 * ask window.confirm() into one that must be held: a fill grows across it,
 * letting go early drains it back and says "Keep holding", and a full hold
 * runs onConfirm(button). Mouse, touch and keyboard (Space or Enter held)
 * all work. A click with no press before it (a screen reader's activate, a
 * switch device) cannot hold, so it falls back to window.confirm(hint):
 * nobody is locked out of the action.
 *
 * The fill is driven by requestAnimationFrame, not a CSS transition, because
 * tokens.css cuts every transition to nothing under reduced motion and the
 * fill is the progress, not decoration. Under reduced motion only the drain
 * is skipped. Styles live in tokens.css (.hold, .hold-fill).
 *
 * Browser + require (the timing rules are exported for the tests).
 */
(function (root) {
  'use strict';
  var HOLD_MS = 1000;
  var DRAIN_MS = 250;
  var NUDGE_MS = 1600;

  // Where the fill stands t ms into a hold (0 to 1), and after a release
  // from `from` (drains back over DRAIN_MS).
  function fillAt(t, ms) { return Math.max(0, Math.min(1, t / (ms || HOLD_MS))); }
  function drainAt(from, t) { return Math.max(0, from * (1 - t / DRAIN_MS)); }

  function reduced() {
    try { return root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  }

  function wire(btn, opts) {
    opts = opts || {};
    var ms = opts.ms || HOLD_MS;
    var hint = opts.hint || 'Are you sure?';
    var doc = btn.ownerDocument;
    btn.classList.add('hold');
    // The label moves into its own span so "Keep holding" can replace it.
    var label = doc.createElement('span');
    label.className = 'hold-label';
    while (btn.firstChild) label.appendChild(btn.firstChild);
    var text = label.textContent;
    var fill = doc.createElement('span');
    fill.className = 'hold-fill';
    fill.setAttribute('aria-hidden', 'true');
    btn.appendChild(fill);
    btn.appendChild(label);
    btn.setAttribute('aria-label', text + ': press and hold to confirm. ' + hint);
    btn.title = 'Press and hold. ' + hint;

    var start = 0, level = 0, raf = 0, timer = 0, nudge = 0, pressed = false, done = false, recent = 0;
    function paint() { fill.style.transform = 'scaleX(' + level + ')'; }
    function stopFrames() { if (raf) cancelAnimationFrame(raf); raf = 0; }
    function grow() {
      level = fillAt(Date.now() - start, ms); paint();
      if (level < 1) raf = requestAnimationFrame(grow);
    }
    function press(e) {
      if (btn.disabled || done || pressed) return;
      pressed = true; recent = Date.now();
      clearTimeout(nudge); label.textContent = text; btn.style.minWidth = '';
      stopFrames(); start = Date.now() - level * ms; grow();
      timer = setTimeout(function () {
        pressed = false; done = true; stopFrames(); level = 1; paint();
        btn.classList.add('held');
        Promise.resolve().then(function () { return opts.onConfirm && opts.onConfirm(btn); })
          .then(reset, reset);
      }, Math.max(0, ms - level * ms));
    }
    function release() {
      if (!pressed) return;
      pressed = false; clearTimeout(timer); stopFrames();
      // Too short to mean it: say what is needed, at the same width.
      btn.style.minWidth = btn.offsetWidth + 'px';
      label.textContent = 'Keep holding';
      clearTimeout(nudge);
      nudge = setTimeout(function () { label.textContent = text; btn.style.minWidth = ''; }, NUDGE_MS);
      if (reduced()) { level = 0; paint(); return; }
      var from = level, t0 = Date.now();
      (function drain() {
        level = drainAt(from, Date.now() - t0); paint();
        if (level > 0) raf = requestAnimationFrame(drain);
      })();
    }
    // After the action ran (or failed), the button is usable again unless the
    // caller disabled or removed it.
    function reset() {
      done = false; level = 0; paint(); btn.classList.remove('held');
    }

    btn.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      try { btn.setPointerCapture(e.pointerId); } catch (err) {}
      press(e);
    });
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
    btn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    btn.addEventListener('keydown', function (e) {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      if (!e.repeat) press(e);
    });
    btn.addEventListener('keyup', function (e) {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault(); release();
    });
    btn.addEventListener('blur', release);
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      // A press just happened: the hold decides, not the click.
      if (pressed || done || Date.now() - recent < 2000) return;
      if (btn.disabled) return;
      if (root.confirm(hint)) {
        done = true;
        Promise.resolve().then(function () { return opts.onConfirm && opts.onConfirm(btn); }).then(reset, reset);
      }
    });
    return btn;
  }

  var api = { wire: wire, fillAt: fillAt, drainAt: drainAt, HOLD_MS: HOLD_MS, DRAIN_MS: DRAIN_MS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HoldConfirm = api;
})(typeof window !== 'undefined' ? window : globalThis);
