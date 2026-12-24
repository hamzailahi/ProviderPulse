---
name: weekly-jobs
description: Run the weekly jobs window for ProviderPulse. Finds scheduled data jobs that missed their slot, starts them, watches them and says when the repo can go private again. Use for the Wednesday reminder, "run the weekly jobs", "what jobs are due", or after the repo has been private.
---

# Weekly jobs

GitHub stops every job while the repo is private, so scheduled imports miss their
slot. CMS keeps only a few weekly provider files, which makes the NPPES refresh
the one that cannot wait.

1. `git pull` on `main`, then `node .claude/skills/weekly-jobs/due.mjs`. It starts
   nothing.
2. **Private?** Tell the user which jobs are due, ask them to make the repo public,
   and stop.
3. **Public:** read the failure of each `missed` job before starting it. A run with
   no steps and a billing message only needs starting again. Anything else is a real
   fault: diagnose it first, and never rerun it hoping for a pass.
4. Start each `missed` job:
   `gh api -X POST repos/hamzailahi/providerpulse/actions/workflows/<file>/dispatches -f ref=main`.
   For `nppes-refresh.yml` add `-f 'inputs[mode]=weekly'`. If a permission check
   refuses, leave the decision to the user. `late` jobs should start on their own;
   leave them unless the user wants the repo private soon.
5. Watch them in the background until they finish. Confirm the result, not only the
   green tick: the summary each job commits, and for NPPES the week in
   `supabase/reference/nppes-refresh/state.json`.
6. Tell the user what ran, what failed and which jobs are still `late`. Say it is
   safe to make the repo private only when nothing is running or late.

Never start `apply-migration.yml`, or any job that has no schedule, from here.
