// A trial "Best match" score for patient search (2026-12-22, on paper only).
// Used by scripts/ranking-trial/compare.mjs and scripts/test-ranking-trial.mjs.
// Nothing under v2/ may load it: the live order is visibleResults() in patient.js.
// The write-up is docs/ranking-trial.md.

// The points asked for. Five more were for "details confirmed in the last 90
// days"; no date like that is stored, so the part is left out.
export const POINTS = { fit: 45, distance: 25, plan: 15, accepting: 10 };

// Specialty fit follows the live groups (tierOf): the specialty itself, nurse
// practitioners and physician assistants, everyone else filed under it. A place
// that only treats or tests (tier 1.5 live) counts as filed under it.
export const FIT = [1, 2 / 3, 1 / 3, 0];

// item: { tier, miles, takesPlan, accepting }. Nothing else is read.
// ctx: { radius, planChosen, claimBoostMiles }.
//
// Yes earns the points and no earns none. Unknown is neither: that part is left
// out and its points are spread over the rest in proportion, the same way as a
// plan nobody chose. Returns 0 to 100.
export function trialScore(item, ctx) {
  const near = Math.max(0, 1 - item.miles / ctx.radius);
  let got = POINTS.fit * FIT[Math.max(0, Math.ceil(item.tier))] + POINTS.distance * near;
  let of = POINTS.fit + POINTS.distance;
  const base = 100 * got / of;
  const add = (known, points) => {
    if (known !== true && known !== false) return;
    of += points;
    if (known) got += points;
  };
  if (ctx.planChosen) add(item.takesPlan, POINTS.plan);
  add(item.accepting, POINTS.accepting);
  const full = 100 * got / of;
  if (ctx.claimBoostMiles == null) return full;
  // The suggested limit: what a practice tells us can lift it by no more than
  // this many miles are worth. It never softens a "no".
  return Math.min(full, base + 100 * POINTS.distance * (ctx.claimBoostMiles / ctx.radius) / (POINTS.fit + POINTS.distance));
}

// Best first. Sites open only to some people (tier 3: veterans, military,
// tribal, students) stay last, as they do live. Equal scores keep the order they
// came in, so a tie is never reported as a change.
export function trialOrder(items, ctx) {
  return items.map((item, i) => ({ item, i, last: item.tier === 3 ? 1 : 0, score: trialScore(item, ctx) }))
    .sort((a, b) => a.last - b.last || (Math.abs(b.score - a.score) > 1e-9 ? b.score - a.score : a.i - b.i))
    .map(x => x.item);
}
