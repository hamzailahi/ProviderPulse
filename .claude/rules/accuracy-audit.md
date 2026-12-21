---
paths:
  - "v2/netlify/functions/{audit-run,audit-narrate,report-generate,listing-self-check,npi-activity}.js"
  - "v2/netlify/functions/lib/{accuracy-signals,audit-report}.js"
  - "scripts/import-medicare-activity.mjs"
  - "scripts/test-{accuracy-signals,self-check}.mjs"
---

## Accuracy scoring (`lib/accuracy-signals.js`)

Hand-weighted and explainable: every number must survive "why did you flag my
provider?". Evidence combines through a **logistic**, not a clamped sum (a
clamped sum discarded most evidence and let a deactivated NPI move the score
not at all).

**Unknown is never clean.** A missing input contributes zero weight and is
listed in `signals` as `unknown`.

**Patient reports** (signal 7, 2026-10-25): `audit-run` counts the last
365 days of `listing_reports` per NPI. Two or more closed/moved reports are
moderate negative, one is weak, two wrong-detail reports are weak; none
weighs nothing (most listings are never reported) and a missing table is
`unknown`. Reports are anonymous taps, so they never decide a verdict alone.

**Two findings override the arithmetic**: a deactivated NPI forces
`likely_inactive`; an open OIG name+state flag forces `unverifiable`.

**`Number(null)` is `0` and `Number.isFinite(0)` is `true`.** Check presence
*before* coercion. Getting this backwards aged every NULL claims year 2026
years and graded 43% of `npi_activity` `likely_inactive`. Tests were green
throughout.

## NPI-1 vs NPI-2 decides whether the accuracy engine can say anything

`clinics` is entirely NPI-2 organizations. The behavioral sources (PUF
`Rndrng_NPI`, PECOS O&R) are individuals, and **organizations do not render
services**, so `npi_activity` never joins to an organizational NPI.

| Input | Mean confidence | Verdicts |
|---|---|---|
| Organizations from `clinics` | 0.35 | 5/5 `unverifiable` |
| Individuals from NPPES | 0.66 | 4 `likely_accurate`, 1 `likely_inactive` |

An all-`unverifiable` audit almost always means the wrong **input**. That's why
`audit-run.js` takes explicit `npis[]` only; a sampling mode that drew from
`clinics` was removed.
