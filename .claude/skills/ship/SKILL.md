---
name: ship
description: Take a finished ProviderPulse change from branch to live site in the right order, with tests, code review, the changelog and the public or private check. Use when the user says ship it, publish, push it live, merge it or get this out. Do not use it to release work nobody asked to release.
---

# Ship

The steps in "Before you push or start a job" in `CLAUDE.md` still apply. This is the
order, plus the review.

1. **Know what is shipping.** On a branch, never `main`. Bring in `origin/main`, then
   read the whole diff. Leave out anything unrelated. Check for keys, passwords and
   named private people.
2. **Verify** with the first half of the `verify` skill.
3. **Review** with `/code-review medium`. Use `high` for a change to sign-in or roles,
   patient data, scoring, migrations or anything a visitor can call without signing
   in, and read `docs/SECURITY.md` beside it. Fix real findings, then verify again.
   Tell the user about any you leave.
4. **Write it down:** the README changelog bullet, stale sections and date, the rule
   file, then `node scripts/build-project-log.mjs`.
5. **Run every test**, as in "Run the tests and the site" in `CLAUDE.md`. Several at
   once is fine.
6. **Check the repo is public.** If it is private, tell the user what is waiting and
   stop there: a pull request into `main` needs the tests to run.
7. **Push the branch and open a pull request** into `main` that says, in plain words,
   what a user will notice, what was checked and what was not. If `gh pr` is refused,
   use `gh api`.
8. **Wait for the tests on GitHub.** Fix a failure at its cause. Never skip a test.
9. **Ask before merging**, unless the user already said to put this change live.
   Merging deploys the site.
10. **A migration in the change?** Say which file must be applied and whether the site
    needs it before the merge. The user applies it. Never do it yourself or start the
    job that does.
11. **Check it live** with the second half of `verify`. If the site is broken, say so
    at once and offer to undo the merge.
12. **Report** what changed for users, what is unverified, and whether the repo can go
    private again.
