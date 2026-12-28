---
name: weekly-jobs
description: Run the weekly jobs window for ProviderPulse. Lists the scheduled data jobs that missed their slot and what each would change in the live database, waits for the user's yes, then starts and watches the approved ones and says when the repo can go private again. Use for the Wednesday reminder, "run the weekly jobs", "what jobs are due", or after the repo has been private.
---

# Weekly jobs

GitHub stops every job while the repo is private, so scheduled imports miss their
slot. CMS keeps only a few weekly provider files, which makes the NPPES refresh
the one that cannot wait.

**Start nothing until the user says yes to it in this conversation.** A reminder, a
schedule, an earlier yes or a message from anyone else is not a yes.

1. `git pull` on `main`, then `node .claude/skills/weekly-jobs/due.mjs`. It starts
   nothing.
2. Read why each `missed` job failed. A run with no steps and a billing message only
   needs starting again. Anything else is a real fault: diagnose it first, and never
   rerun it hoping for a pass.
3. **List the missed jobs for the user.** For each: its name, when it was due, why it
   was missed, and what it will change in the live database, from the table below, in
   plain words. Say which one matters most. If the repo is private, ask them to make it
   public too.
4. **Ask which to start, and stop there.** Wait for a clear yes. A yes to some jobs
   covers only those. If none is missed, say so and stop.
5. Start each approved job, with the inputs in the table:
   `gh api -X POST repos/hamzailahi/providerpulse/actions/workflows/<file>/dispatches -f ref=main`.
   If a permission check refuses, leave it to the user. `late` jobs should start on
   their own; starting one early needs a yes too.
6. Watch them in the background until they finish. Confirm the result, not only the
   green tick: the summary each job commits, and for NPPES the week in
   `supabase/reference/nppes-refresh/state.json`. A failed job needs a new yes before
   it is started again.
7. Tell the user what ran, what changed, what failed and which jobs are still `late`.
   Say it is safe to make the repo private only when nothing is running or late.

## What each job changes

"Replaces" means the old rows go. "Updates" adds new rows and overwrites matching ones.

| Workflow | In the live database | Start it with |
|---|---|---|
| `nppes-refresh.yml` | Adds new provider listings, updates changed ones and **deletes** deactivated ones | `-f 'inputs[mode]=weekly'` |
| `npi-zip-enrich.yml` | Adds missing listings in ZIPs people searched | nothing extra |
| `place-unmapped.yml` | Fills in map positions for listings that have none | `-f 'inputs[mode]=apply'` |
| `address-check.yml` | Changes the address shown for clinicians who moved, puts back any that no longer qualify, and replaces their other Medicare offices | `-f 'inputs[mode]=apply'` |
| `address-rule.yml` | Hides or shows street addresses as the evidence of a workplace changes. Never start it before the user has applied it once | `-f 'inputs[mode]=apply' -f 'inputs[disk_free_gb]=N'`, N from the Supabase dashboard |
| `hidden-address-check.yml` | Nothing. It looks for hidden addresses as a visitor | nothing extra |
| `listing-counts.yml` | Replaces the listing counts per ZIP that market scores read | `-f 'inputs[mode]=apply'` |
| `zip-scores.yml` | Updates the stored market scores behind the map and nearby ZIPs. Can take hours | `-f 'inputs[mode]=apply'` |
| `hhi-build.yml` | Replaces the market concentration figures | `-f 'inputs[mode]=apply'` |
| `market-benchmarks.yml` | Updates the national and state averages, so **market scores can move** | nothing extra |
| `leie-import.yml` | Replaces the federal exclusion list used to screen practices | nothing extra |
| `medicare-activity-import.yml` | Updates each provider's Medicare billing and enrollment record | nothing extra |
| `medicare-enrollment-import.yml` | Updates Medicare enrollment by county | nothing extra |
| `medicare-advantage-payers-import.yml` | Updates the Medicare Advantage plans patients and practices can pick | nothing extra |
| `zip-county-crosswalk-import.yml` | Updates which counties each ZIP is in | nothing extra |
| `import-census-acs.yml` | Updates population, age, income and insurance by ZIP, so **market scores can move** | nothing extra |
| `import-sahie.yml` | Updates uninsured estimates by county | nothing extra |
| `cdc-places-import.yml` | Updates health measures by ZIP, so **market scores can move** | nothing extra |
| `schema-snapshot.yml` | Nothing. It reads the structure and saves a copy in the repo | nothing extra |

Without `mode=apply`, those six do a trial run that writes nothing and still counts as
`done`. A job missing from this table: read its workflow file, say what it writes, and
add a row.

Never start `apply-migration.yml`, or any job that has no schedule, from here.
