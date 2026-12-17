/* Button to progress (2026-12-17, the user's pick from a list of transitions).
 *
 * ProgressButton.start(button, {label, expectMs}) turns a button into its own
 * progress bar while slow work runs: the label changes, a fill grows across
 * it and the button stops taking clicks. The fill is honest about not
 * knowing the end: it eases toward 90% over about expectMs and then crawls,
 * so it never reaches the end before the work does. handle.set(fraction)
 * raises it when the caller knows real progress (a step finished).
 * handle.done(ok) fills it to the end (ok) or empties it (failed), then turns
 * it back into the button it was, label and disabled state included.
 *
 * Driven by requestAnimationFrame: tokens.css cuts transitions to nothing
 * under reduced motion, and the fill is the progress, not decoration.
 * Styles live in tokens.css (.pbusy, .pb-fill). Browser + require.
 */
(function (root) {
  'use strict';
  var CAP = 0.9, FINISH_MS = 260, HOLD_MS = 380;

  // Where the fill stands t ms in, for work expected to take expectMs.
  function fillAt(t, expectMs) {
    var x = Math.max(0, t) / Math.max(1, expectMs || 15000);
    // Eases to about 81% at expectMs, then creeps toward 95%.
    var crawl = x > 1 ? 0.05 * (1 - Math.exp(-(x - 1) / 3)) : 0;
    return CAP * (1 - Math.exp(-2.3 * x)) + crawl;
  }

  function raf(f) { return (root.requestAnimationFrame || function (g) { return setTimeout(g, 16); })(f); }
  function caf(id) { (root.cancelAnimationFrame || clearTimeout)(id); }

  function start(btn, opts) {
    opts = opts || {};
    var doc = btn.ownerDocument;
    if (btn._pb) btn._pb.done(false, true);
    var before = { html: [], disabled: btn.disabled, label: btn.getAttribute('aria-label'), minWidth: btn.style.minWidth };
    while (btn.firstChild) { before.html.push(btn.firstChild); btn.removeChild(btn.firstChild); }
    btn.style.minWidth = btn.offsetWidth ? btn.offsetWidth + 'px' : '';
    var fill = doc.createElement('span'); fill.className = 'pb-fill'; fill.setAttribute('aria-hidden', 'true');
    var text = doc.createElement('span'); text.className = 'pb-label'; text.textContent = opts.label || 'Working…';
    btn.appendChild(fill); btn.appendChild(text);
    btn.classList.add('pbusy');
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    var t0 = Date.now(), floor = 0, level = 0, frame = 0, finished = false;
    function paint() { fill.style.transform = 'scaleX(' + level + ')'; }
    function tick() {
      level = Math.max(level, floor, fillAt(Date.now() - t0, opts.expectMs));
      level = Math.min(level, 0.97); paint();
      frame = raf(tick);
    }
    tick();
    function restore() {
      caf(frame);
      while (btn.firstChild) btn.removeChild(btn.firstChild);
      before.html.forEach(function (n) { btn.appendChild(n); });
      btn.classList.remove('pbusy');
      btn.removeAttribute('aria-busy');
      btn.disabled = before.disabled;
      btn.style.minWidth = before.minWidth;
      if (before.label == null) btn.removeAttribute('aria-label'); else btn.setAttribute('aria-label', before.label);
      btn._pb = null;
    }
    var handle = {
      set: function (fraction) { if (!finished && fraction > floor) floor = Math.min(0.97, fraction); },
      label: function (s) { if (!finished) text.textContent = s; },
      // done(ok): ok fills to the end and holds a moment; a failure empties
      // at once. Resolves once the button is itself again.
      done: function (ok, now) {
        if (finished) return Promise.resolve();
        finished = true; caf(frame);
        if (!ok || now) { restore(); return Promise.resolve(); }
        return new Promise(function (resolve) {
          var from = level, s = Date.now();
          (function fin() {
            var k = Math.min(1, (Date.now() - s) / FINISH_MS);
            level = from + (1 - from) * k; paint();
            if (k < 1) { frame = raf(fin); return; }
            setTimeout(function () { restore(); resolve(); }, HOLD_MS);
          })();
        });
      }
    };
    btn._pb = handle;
    return handle;
  }

  var api = { start: start, fillAt: fillAt, CAP: CAP };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ProgressButton = api;
})(typeof window !== 'undefined' ? window : globalThis);
