# Product principles

What ProviderPulse is for and how it decides. Read this before designing or changing
a feature. Exact rules live in `.claude/rules/`; where they differ, those win and this
page needs fixing.

## Who it serves

1. **Practices**, first. They claim a listing, see the leads the site sent them and
   learn whether a place is good for their specialty. They are the paying side.
2. **Patients.** They find care near them and act on it. No account is needed to
   search.
3. **The operator.** One person runs all of this, so anything that needs daily
   attention costs too much.

## What we are doing now

A pilot with about 50 physicians. It works if each one can see the leads the site sent
them. Work that helps that comes first. No real patient data is stored until an attorney
approves it.

## Principles

1. **Be right before being complete.** Say "could not load", "not enough data" or "at
   least 40" instead of a confident wrong number. Unknown is never zero, average or
   clean.
2. **Claim only what the data shows.** Listings are not patient demand. A match against
   the federal exclusion list is a screen, not a guarantee. A plan we have not
   listed is not a plan the doctor refuses.
3. **Answer first, evidence underneath.** Lead with the result in plain words, then the
   reasons, then the figures. A high score alone is not an opening.
4. **Nobody buys or claims their way up.** Claiming a listing neither raises nor lowers
   where it ranks for patients.
5. **Speak like a practice owner, not an analyst.** If a word needs a glossary, use a
   different word.
6. **Say how sure we are.** A score that has been tested against what really happened
   says so. So does one that has not, or that did badly.
7. **Ask for as little as possible.** Every field, account and stored record has to earn
   its place.
8. **The AI explains, it does not decide.** It sees only what it needs, its figures are
   checked against the data, and nothing it writes changes the database.

## What we do not do

- Promise patients, or show made-up demand or trends.
- Give medical advice, or present the care helper as a clinician.
- Show patients the market data meant for practices.
- Add a feature because a competitor has it.

## When principles collide

Patient safety and privacy come first, then accuracy, then the practice's time, then
looks and speed. Product choices and scoring changes are the owner's call: bring two
options and a recommendation.
