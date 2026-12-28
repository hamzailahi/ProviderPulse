---
name: verify
description: Check that ProviderPulse really works after a change, by opening the pages on a desktop and a phone, running the tests for what changed and reading live results. Use before saying a site, function or data change is finished, when asked to check, test or look at the site, and after a deploy.
---

# Verify

Several of the worst bugs here passed every test. Look at the real thing.

## Before it ships

1. **Tests** for what changed, listed in `.claude/rules/testing.md`.
2. **Pages**, for any change under `v2/`:
   `node .claude/skills/verify/page-check.mjs <outdir> [page ...]`, about 20 seconds.
   Pages: home, patient, providers, signin, join, portal, dashboard, status, review,
   notfound. Use a folder outside the repo. Every data call fails on purpose, so a
   page saying "none" or "0" here is a bug: it should say it could not load.
3. **Open the screenshots** of the pages the change touches. Compare them with
   `docs/DESIGN.md`. The script cannot see ugly, cramped or wrong.
4. **Use the changed part** as the person it is for. The script only loads pages. For
   a button, form or search, write a short Playwright script in the scratchpad that
   clicks through it with invented data, on a phone size too. Try the empty, wrong
   and failed cases.

## After it is live

Needs the repo public and the site deployed. These jobs only read.

- Patient side: `live-patient-audit.yml`. Dashboard: `live-dashboard-audit.yml`.
- One ZIP's score: `market-score-check.yml` with `inputs[zips]` and `inputs[specialty]`.

Start one with
`gh api -X POST repos/hamzailahi/providerpulse/actions/workflows/<file>/dispatches -f ref=main`,
and read its log or summary. A finished audit is not a pass: it records problems
without failing, so read what it found. No audit covers the signed-in portal. Say so
when the change is there.

## Rules

- Never sign in as a real person or enter real patient details.
- Never send a form to the live site: some write to the database.

## Report

Say what you opened, what worked, what broke and what you could not check. Share a
screenshot when the change is visible.
