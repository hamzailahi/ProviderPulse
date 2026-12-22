# A trial of a new "Best match" order

*22 December 2026. A trial on paper. The live order has not changed.*

## In short

- **On today's listings the new score changes almost nothing.** Across 20 searches within 10 miles, each run with no plan and with Aetna, not one top 10 changed. Two of the 20 found no listings at all.
- **The reason is simple.** Only one practice has claimed its listing so far, and only claimed listings can earn the plan and new-patient points.
- **Claiming would matter later.** If one practice in five claimed, about 1 or 2 closer unclaimed doctors would drop out of each top 10. A half mile limit fixes the worst of that.
- **Recommendation: don't switch yet.** Fix a flaw in today's order first (see "A problem found on the way"), then run this again when more practices have claimed.

## How the order works today

A patient picks a kind of care, a place and a distance. The site then does this:

1. **It gathers the listings.** Every listing of that specialty inside the distance is kept, once per practice or clinician, at its nearest address.
2. **It sorts them into groups.** The code calls this step `tierOf`.
   - First: the specialty itself. That means its physicians, its clinics, and its main profession, such as counselors for mental health.
   - Second: nurse practitioners and physician assistants.
   - Third: everyone else filed under that specialty.
   - Last: places only some people can use, such as veterans' or tribal clinics.
3. **It puts the nearest first inside each group.** Distance is a straight line. The code calls this step `visibleResults`, and it also applies any filters the patient has turned on.
4. **It shows one card per building.** Others at the same address sit behind the first card. A page holds 25 cards.

A group always beats distance: a doctor 9 miles away comes before a nurse practitioner next door. Claiming, plans and new-patient answers do not affect the order at all. If the "Describe it" helper suggested a listing, that one goes on top. A search for a type of place, such as "Pharmacies", has one group, so it is simply nearest first, with the restricted places last.

**The procedure search is different.** A search such as "Colonoscopy" lists whoever billed Medicare for it most in 2024, with distance used only to break a tie.

## The trial score

| Part | Points | How it is scored |
|---|---|---|
| Specialty fit | 45 | 45 for the specialty itself, 30 for nurse practitioners and physician assistants, 15 for others filed under it |
| Distance | 25 | All 25 at the patient's own spot, falling evenly to 0 at the edge of the distance they chose |
| Takes the patient's plan | 15 | Only when a plan is chosen |
| Accepting new patients | 10 | |
| Details confirmed in the last 90 days | left out | See below |

Points are turned into a score out of 100. Places open only to some people still come last, whatever their score. Ties keep today's order.

**No plan chosen.** The 15 points are spread over the other parts in proportion.

**Unknown is not "no".** A practice that says yes earns the points. One that says no earns none. When we don't know, that part is left out for that listing and its points are spread over the rest, exactly as when no plan is chosen. The listing is judged on what we do know. Scoring unknown as zero would treat silence as a refusal, and nearly every listing is silent.

**One soft spot.** For plans, the only "no" we have is a practice that gave us a list without the patient's plan on it. That is not a refusal, and the card still says to call and confirm. It is the closest thing to a no that we hold.

**The "confirmed" part is left out.** We store no date on which a practice confirmed its details. We have the date an account was made, a yes or no for "verified", and `updated_at`, which any edit changes. None of them means "someone checked this". The part's 5 points are spread over the rest.

**Never used:** payment, enhanced status, views, leads, clicks, booking counts, callbacks, Medicare or Medicaid volume. A test changes each one and checks that the order stays the same. It also checks that the score reads only four facts: fit, distance, plan and new patients.

## Results on real listings

These are live public listings, read on 22 December 2026. The city ZIP is 60614 in Chicago. The plan is Aetna, because it is sold nationwide and covers all ages. As a check, the first 10 results for three of these searches were compared with the live site, and they matched exactly.

**Within 10 miles, the site's normal distance.** Results are cards, one per building. "New" is how many of the top 10 the trial replaced. Every figure is the same with and without the plan.

| ZIP | Care | Results | New in top 10 | Average miles today | Average miles, trial |
|---|---|---|---|---|---|
| 38017 | Primary care | 272 | 0 | 1.9 | 1.9 |
| 38017 | Cardiology | 14 | 0 | 7.5 | 7.5 |
| 38017 | Dermatology | 12 | 0 | 7.5 | 7.5 |
| 38017 | Pediatrics | 73 | 0 | 3.9 | 3.9 |
| 38017 | Mental health | 323 | 0 | 1.1 | 1.1 |
| 38063 | Primary care | 20 | 0 | 4.5 | 4.5 |
| 38063 | Cardiology | 0 | | | |
| 38063 | Dermatology | 0 | | | |
| 38063 | Pediatrics | 1 | 0 | 4.4 | 4.4 |
| 38063 | Mental health | 16 | 0 | 4.9 | 4.9 |
| 59601 | Primary care | 68 | 0 | 7.6 | 7.6 |
| 59601 | Cardiology | 1 | 0 | 9.8 | 9.8 |
| 59601 | Dermatology | 4 | 0 | 8.5 | 8.5 |
| 59601 | Pediatrics | 13 | 0 | 8.1 | 8.1 |
| 59601 | Mental health | 160 | 0 | 7.3 | 7.3 |
| 60614 | Primary care | 2,941 | 0 | 0.1 | 0.1 |
| 60614 | Cardiology | 230 | 0 | 0.4 | 0.4 |
| 60614 | Dermatology | 137 | 0 | 0.6 | 0.6 |
| 60614 | Pediatrics | 1,506 | 0 | 0.1 | 0.1 |
| 60614 | Mental health | 6,590 | 0 | 0.1 | 0.1 |

**Who moves, and why.** Nobody in a top 10 moved within 10 miles. Without claims, only fit and distance are left. A nurse practitioner would have to be more than 6 miles closer to pass a doctor, and a listing two groups down can never make up the gap.

Because the two smaller areas have few specialists, the same searches were also run at 25 miles for 38017, 38063 and 59601. No listing entered or left a top 10 there either. One of the 15 changed its order:

- **Pediatrics near 38063.** Listing I, a nurse practitioner 4.4 miles away, moves from 9th to 3rd. Listings C to H, six doctors' offices 20 to 22 miles away, each move down one place. The top 10 holds the same listings, so its average distance stays 18.6 miles.

That is arguably better for the patient. Today's order puts six offices 20 or more miles away ahead of one 4 miles away.

## Is it fair to doctors who haven't claimed?

Only claimed listings can earn the plan and new-patient points. So how big is the head start?

**A claimed doctor who says yes to both is ranked as if they were 26% closer.** Without a plan chosen, it is 12.5% closer. At 5 miles away, with a plan chosen, they rank like an unclaimed doctor at 3.7 miles. Nurse practitioners and physician assistants gain more, because they start with fewer points: one at 5 miles ranks like an unclaimed one at 2.1 miles.

One real claimed practice can't show what happens at scale. So the script pretended that real listings had claimed and said yes to everything, which is the most that claiming can do. It used the 15 searches above with more than 10 results.

| With a plan chosen | Unknown scored as zero (not proposed) | The trial score | Trial score, half mile limit |
|---|---|---|---|
| Listings ranked 11 to 60 that reach the top 10 just by claiming | 516 of 525 | 186 of 525 | 128 of 525 |
| Typical places gained | 33 | 11 | 8 |
| Most extra miles, compared with the listing in 10th place | 4.9 | 2.3 | 0.5 |
| *If one practice in five claims:* | | | |
| Claimed listings' share of the top 10 | 75% | 36% | 29% |
| Closer unclaimed listings pushed out of the top 10 | 5.8 | 1.6 | 0.9 |
| Of those, more than half a mile closer | 4.9 | 0.9 | 0 |
| Closer unclaimed listings pushed off the first page of 25 | 11.7 | 2.3 | 1.5 |

With no plan chosen, the trial score pushes out 1.1 from the top 10 and 1.6 from the first page. The limit brings those to 0.6 and 1.2.

**So yes, it does push closer unclaimed doctors off the first page.** The averages hide a wide spread. Near 59601, where many offices sit at almost the same distance, 4.1 of the top 10 and 6.9 of the first 25 are pushed off. In Chicago it is 1.0 and 1.3, and none of those in the top 10 was more than half a mile closer.

**Suggested limit: half a mile.** Whatever a practice tells us, it could never pass an equally suitable unclaimed doctor who is more than half a mile closer. A 1 mile limit was tried too and did little (1.3 pushed out instead of 1.6). The limit applies only to the lift. A practice that says it is not taking new patients still drops, by 6 places in a typical case.

## Risks

- **A penalty for honesty.** A practice that answers "not taking new patients", or gives a list without the patient's plan, ranks below one that stays silent. Some may learn to leave the answer blank.
- **Answers go stale.** With no confirmed date, a two-year-old "accepting new patients" counts as much as today's.
- **It can look like pay to play.** Claiming is free, but a claimed practice would rise. The page should say what affects the order.
- **The chosen distance changes the order.** One mile costs more points in a 10 mile search than in a 25 mile search, so widening a search can reshuffle the top. Today it only adds results at the end of each group.
- **Distances are rough.** They are straight lines from the middle of the ZIP, not driving times.
- **The claim figures are a simulation.** Real practices won't claim at random, and not all will say yes.

## A problem found on the way

**Today's order ranks our one claimed practice too low, because it claimed.** The public registry lists it as a family medicine clinic, which belongs in the first group. When a practice claims, it can add its own address. If that address is the nearer one, the site uses it, but it carries no specialty code. The site then treats the listing as second group, with the nurse practitioners.

In a 38017 primary care search, this practice sits behind a neighbor's card in 26th place. With its specialty code back and its own map spot, it would have its own card in 26th place. Under the trial score that card would be 24th, or 20th for a patient with Aetna.

**Fixed later the same day, in its own change.** The practice now keeps its registry code, and the registry's spot on the map when both addresses are the same. It is ranked exactly like the same practice unclaimed. That puts it back in the first group, but still behind a neighbor's card in 26th place, because 22 listings share its building. The card figures above used the practice's own map spot, which is slightly nearer. Run again after the fix, the trial score would put its card 25th, or 20th for a patient with Aetna.

In the trial itself this was left alone, because the live order must not change in this work. Leaving it would have meant claiming cost practices places.

## Recommendation

1. **Keep today's order for now.** The new score adds complexity and would change almost nothing patients see.
2. **Fix the missing specialty code** for claimed practices, in its own pull request. (Done, see above.)
3. **Start storing a real confirmed date**, set only when a practice presses something like "These details are still right".
4. **Run this trial again once more practices have claimed**, for example after the pilot. The script takes about a minute.
5. **If it goes live, use the half mile limit**, and tell patients in one line what the order is based on.

## The procedure search

Today it sorts by how many times each clinician or facility billed traditional Medicare for the procedure in 2024. That is a real sign of experience, but it has gaps. It leaves out patients with private insurance, Medicaid or Medicare Advantage, so someone who treats mostly younger people looks inexperienced. It favors facilities, which bill for many doctors. And it barely looks at distance.

Cataract surgery near 38017 shows it. These are the first four today, with billed counts rounded:

| Place today | Listing | Billed to Medicare | Miles |
|---|---|---|---|
| 1 | Listing A | about 3,050 | 8.2 |
| 2 | Listing B | about 1,000 | 2.9 |
| 3 | Listing C | about 1,000 | 2.9 |
| 4 | Listing D, a facility | about 650 | 8.9 |

**Alternative 1: nearest first, among those who do it regularly.** Anyone who billed it at least 50 times comes first, nearest at the top. The rest follow.
*Example:* Listings B and C, 2.9 miles away, come first. Third is Listing F, also 2.9 miles away, with about 60 billed. Listing A drops to 4th. This is easy to explain, but someone just over the line ranks above someone with fifty times the experience.

**Alternative 2: busiest third first, nearest inside it.** The list is split into three equal groups by volume, and each group is sorted by distance.
*Example:* Listings B and C come first, then A, then D. Listing F falls to 5th, because it is not in the busiest third. This keeps experience in charge and stops a small difference in volume from sending a patient 5 miles farther.

**Alternative 2 looks like the better fit**, because it keeps what the procedure search is for. Nothing has been changed. Neither one fixes the gap in Medicare data, so the page should keep saying where the counts come from.

## How to run it again

```bash
node scripts/ranking-trial/compare.mjs --moves
```

It only reads public listings, writes nothing, and prints "Listing A" in place of names. The score is in `scripts/ranking-trial/score.mjs`, and nothing on the site uses it.
