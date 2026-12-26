# Market dashboard rework: plan and two mockups

Written 2026-12-23, with the decisions and live findings added the same day. Steps 1, 2, 3 and
5 to 10 in section 6 are live: phone width and the five fixes, the population dry run and the
switch to one population count (on since 2026-12-24 UTC), the new labels, the four places, the
Answer screen, Where, Area facts, and Ask and reports. Steps 4 and 11 are left. Steps 9
and 10 went live on 2026-12-26 in a lighter form: Area facts keeps its four sections and folds the
secondary cards, and Ask starts with the question box. The map can be resized with a divider.

- [Mockup A: answer first](mockups/dashboard-a.html)
- [Mockup B: map first](mockups/dashboard-b.html)

GitHub shows those files as code. Download one and open it in a browser. Both sit outside
`v2/`, so Netlify never publishes them. The dark bar at the top switches between the five
states and belongs to the mockup, not the design.

## Decided on 2026-12-23

1. **Mockup A**, answer first.
2. **Drop the whole-area score** from the dashboard, Ask AI and reports.
3. **Use the new labels** in section 2, including "Limited" for heart's track record.
4. **Steps 5, 6 and 7 go ahead of the population switch.** This replaces the first choice, which was
   population before the layout. The dry run still comes before the switch.

### Changes to Mockup A, for the later pull requests

The mockup file still shows the earlier version. These points win where they differ.

- **Lead with the result, not the number.** 38103 scores 69 and is "not a clear opening", while
  38680 scores 65 and is a strong one. The score gets smaller, with a line beside it saying the
  score alone is not the answer: an opening needs both high need and few clinicians, so a place can
  score well and still not be one. The number also counts how well a practice could be paid.
- **When no nearby ZIP is an opening, say so above the list.**
- **"None listed nearby" is not an opening**, so it never gets the strongest color on the map.
- **Under "Lower than most", say "Lower than 66% of the US"**, not "Higher than 34%". One check
  first: the 34 for heart in 38017 is a weighted average of several rankings, and one of them
  (residents 65+) is within the state. It is not a share of US ZIPs, so that sentence is only true
  for a single health measure. For a combined figure the wording needs to say "average ranking".
- **Filters becomes "Map options"** inside Where, closed by default, with no second specialty picker.

## Found in the live dashboard, signed in

| Problem | Cause | Now |
|---|---|---|
| Changing the specialty on the right left Filters, the map and the link on the old one | Each picker kept its own copy | One shared choice, in every direction, including Reports and Ask AI |
| Procedures stayed on "Click a ZIP boundary or search a ZIP" | The data loaded, then every redraw of the map put the prompt back. Choosing a specialty redraws the map | The prompt shows only when nothing is loaded |
| Need was "than most of the US" for age shares | One sentence for every specialty, though age is ranked within the state | Each reason names its own comparison, in Ask AI and reports too |
| Heart in 38017: 1 on the map, 104 in the score | They cover different areas, and the page did not say so | Both numbers appear together with their areas |
| Pediatrics led with Medicare | One order for every specialty | Medicaid first, with the reason |

**The 104 is not a drive-time count**, although the page's own wording suggested it. It is every
heart listing, clinicians and organizations, in 38017 and its 10 nearest ZIPs (within 10 miles).
The rate per 1,000 adults is the separate drive-time figure, about 60 minutes for heart.

**The phone needed more than one line.** With the width fixed, the phone layout turned out to hide
the search box, open the map key over the results and leave Filters with nothing to open. The
first pull request repairs those too, without changing the layout.

## Recommendation

Build **A, answer first**. A practice owner gets one sentence, three reasons and a next step
before scrolling, and each of the other three places opens as its own page. Take one idea from
B: the map colors every nearby ZIP by its result, not by a separate layer the reader has to find.

Before any of that, fix the phone. The dashboard was the only page of nine without the line
that tells a phone to use its own width, so phones got a shrunken computer page. The phone
layout already in the code never appeared on a real phone. That is the first small pull request.

## What we saw on the page

Measured on 38017, heart, real figures, in a 1280 by 900 window whose reading panel is 718
pixels tall, and on an emulated phone.

| Tab | Height | In panels |
|---|---:|---:|
| Insights | 5,962 px | 8 |
| Demographics | 3,695 px | 5 |
| Health | 1,968 px | 3 |
| Procedures | 65,799 px | 92 |
| Reports | 1,473 px | 2 |
| Ask AI | 718 px | 1 |

Insights alone has 55 controls and about 9,100 characters. Mockup A's answer page is 1,146 px
tall with 10 controls; B's is 1,148 px in its side panel.

On a computer the map key covers the lower left of the map, the Ask bar runs under the panel
and the zoom buttons, "Find a provider" is cut off at 1280 px, the tab bar wraps to two rows,
and "Loading ZIP Boundaries" spills out of the top bar on first load.

Six things confuse a reader more than the length does:

1. **Two scores compete.** The whole-area score says 65 while the specialty score says 54.
2. **The answer and the health figures cover different areas.** The score reads a ZIP and its
   10 nearest. The Health tab reads one ZIP. Walls, MS (38680) is a strong heart opening because
   48.4% of adults across those 11 ZIPs have high blood pressure and 5.5% have had a stroke. In
   38680 alone it is 40.3% and 3.6%, and stroke there is below the US figure of 3.9%. Both are
   right, but side by side they look like an error. The new page names the area on each figure.
3. **The shortage score shows as 22 and as 16.** One is the county, the other the middle of the
   state. A third card on Health is empty until a county is clicked.
4. **Two population counts.** 56,456 in scoring, 56,826 in Demographics. Fixed by step 3 of section 6.
5. **A high score is not an opening.** The full specialty list for 38017 puts oncology at 95
   ("Crowded premium market") above everything else.
6. **"Most populous ZIP in this area"** appears even when one ZIP was searched.

**Stored rankings can go stale.** Drive times were refreshed on December 21, but the rankings
behind "Where should I open?" were last run on December 14 and 15. In a box around Memphis (249
ZIPs), 13 of 53 stored heart openings no longer meet the thin-supply line. That count checks
supply only. Scored live, 72327 and 72376 in Arkansas are now "Balanced", while 38680 is stored
as "Balanced" and is now a strong opening. The new list has to handle this before it leads people anywhere.

## 1. Inventory

**Who sees it:** the whole dashboard needs a sign-in, and patients are sent away. "All" below
means every signed-in provider or staff account.

### Top bar

| Item | Question it answers | Also answered by | Call | New home | Who |
|---|---|---|---|---|---|
| Logo link | How do I get back? | Portal menu | Keep | Top bar | All |
| Portal menu (5 links) | Where is the rest of my account? | Logo | Merge into "Back to my portal" | Top bar | Provider accounts; staff demos have none |
| My market | How do I get back to my own area? | Portal's Market link | Keep | In "Change" | Providers whose profile has a ZIP |
| Search box and Go | Which place? | None | Merge with the specialty picker | "Change", and the first screen | All |
| Address search | Where is this address? | Search box | Keep | "Change"; opens Where | All |
| Find a provider | Where is this clinician or practice? | None | Move | Where | All |
| Show on map, Load market | What is around this provider? | None | Keep with the lookup | Where | All |
| Loading ZIP and county boundary notes | Is the map ready? | Each other | Merge into one line on the map | Where | All |
| Data dates | How old is this? | Source lines | Keep | Footer, and each source note | All |
| View as, Review queue, Status | Staff tasks | None | Keep | Account menu | View as: admin and viewers. Review queue and Status: admin only |

### Filters

| Item | Question it answers | Also answered by | Call | New home |
|---|---|---|---|---|
| Specialty picker (44) | For which specialty? | Verdict picker, Reports picker | Merge three into one | "Change" |
| Exact taxonomies, search, Select all | Only these codes? | Specialty picker | Move | Where, Map options |
| Clinics, individuals, secondary locations | Which listings show? | Map key checkboxes | Merge with the key | Where, Map options |
| Catchment radius, Set Center, Clear | What is within my radius? | Distance choice in the list | Keep | Where, Map options |
| Counties on/off | Where are county lines? | None | Move | Where, Map options |
| Add neighbors, next ring, Clear | What about the ZIPs around it? | Nearby list | Move | Where, Map options |

### Map

| Item | Question it answers | Also answered by | Call | New home |
|---|---|---|---|---|
| Pins, clusters, verified ring | Who already practices here? | None | Keep, chosen specialty first | Where |
| Recommended ring and star | Which listings did my link name? | None | Keep, only from such a link | Where |
| ZIP outlines (hover, click) | Which ZIP is this? | None | Keep; color by result by default | Where |
| County outlines (hover, click) | What are the county's figures? | County folds | Keep outlines; click opens the county fold | Where, Area facts |
| Shade: residents 65+ | Where are older residents? | People | Move | Where, "Color ZIPs by" |
| Shade: uninsured | Where are uninsured residents? | Insurance | Move | Where, "Color ZIPs by" |
| Shade: median household income | Where are incomes higher? | People | Move | Where, "Color ZIPs by" |
| Shade: households at $200k+ | Where are the highest incomes? | People | Move | Where, "Color ZIPs by" |
| Shade: listings per 10,000 | Where is supply thin? | Supply reason | Move | Where, "Color ZIPs by" |
| Map key: groups, counts, Show more | What do the colors mean? | Source filters | Merge with the filters, closed by default | Where, Map options |
| Unknown code warning, "What the symbols mean" | Can I trust this pin's type? | None | Keep | Where, Map options |
| Listing popup and "Claim this listing" | Who is this, and is it mine? | None | Keep | Where |
| Status notice ("453 locations loaded") | Did it load? | Header count | Keep, one line | Where |
| Radius circle, zoom | None of their own | None | Keep | Where |
| Compare tray, chips, + add | Which ZIPs am I comparing? | Compare card | Merge | Where |
| Ask bar over the map, ⌘K | How do I ask? | Ask AI tab | Remove the bar, keep the shortcut | Ask and reports |
| Phone sheet button and drag pill | How do I see the panel? | None | Remove | Four buttons at the bottom replace them |
| Resize handles | Can I widen the panel? | None | Remove | No side panel in A |
| Welcome screen and examples | How do I start? | None | Keep, reworded | First screen |

### Insights

| Item | Question it answers | Also answered by | Call | New home |
|---|---|---|---|---|
| Verdict: headline, score, reasons | Is it worth it? | Whole-area score | Keep, in plain words | Answer |
| Area type and strategy text | What kind of market? | Headline | Merge into the headline | Answer |
| Need and can-make-it scores | Which half is strong? | The three factors | Merge into three reasons | Answer |
| Confidence and back-test line | How sure are we? | Data notes | Merge | Answer, "How sure are we?" |
| Automatic pick note, anchor ZIP note | Why this one? | None | Keep, only when it applies | Answer |
| Glossary | What do these words mean? | None | Move beside each word | Answer, in the score fold |
| How the score is built, Data notes | Where does the number come from? | None | Keep, closed | Answer |
| Competitors and market concentration | Who would I compete with? | Clinicians nearby | Keep, closed | Answer, score fold |
| Shortage score inside the build card | Is it a federal shortage area? | What stands out, Health | Merge three into one | Area facts, Care nearby |
| What if? (1, 2 or 3 more) | Does one more change it? | Score it, in Where | Keep, closed | Answer |
| Opportunities by specialty, Show all 40 | What else is open here? | Biggest opening | Merge; openings first, full list closed | Answer |
| Where you stand, See competitors, Improve your listing | How is my practice placed? | Competition page | Keep, closed | Answer. Provider profiles only |
| Where should I open? (10, 25 or 50 mi) | Where nearby is better? | Map | Keep, simpler rows | Where |
| Compare with another ZIP, Load on map | Which of two places? | Compare tray | Keep | Where |
| Whole-area score | Is this area good in general? | Verdict | Remove (see below) | None |
| What stands out: supply, payers, Medicare, uninsured | What is unusual here? | Reasons, Demographics, Health | Merge | Area facts |
| Biggest opening, No providers at all | What is missing here? | Opportunities by specialty | Merge | Answer, "Other specialties here" |
| Procedures and reimbursement card | What does Medicare pay here? | Procedures tab | Merge | Area facts, Procedures |
| Places patients go (13 kinds) | What care is nearby? | None | Keep; thinnest five first | Area facts, Care nearby |
| Go deeper (4 links) | What next? | The tabs | Remove | None |
| Sources line | Says who? | None | Keep, beside each figure | Everywhere |

### Demographics

| Item | Question it answers | Also answered by | Call | New home |
|---|---|---|---|---|
| Header, provider count, Clear ZIP | Which area? | Top bar | Merge | "Change" |
| Population, Households | How many people? | Old boxes | Keep | People |
| Insured, Uninsured, Medicare, Medicaid | Who has cover? | Insights, old boxes | Keep one copy | Insurance |
| Age by sex | How old are they? | None | Keep; five bands first, full chart closed | People |
| Coverage signals | Who needs special billing? | None | Move | Insurance |
| Household income, 16 bands | What do they earn? | Income tile | Keep; four bands first, all closed | People |
| Income and education list, education chart | How well off? | Each other | Merge | People |
| By ZIP table, sortable, Show all | How do the ZIPs differ? | Nearby list | Keep, closed | People |
| Race and ethnicity chart | Who lives here? | None | Keep, closed | People |
| Older charts: insured by age and by income | Who is uninsured? | Part of Coverage signals | Move, closed | Insurance |
| Older chart: insured by race | Are some groups covered less? | None | Move, closed | Insurance |
| Four older boxes | The same as the new tiles | New tiles | Keep only as the fallback | People, Insurance |
| Try again | Can I retry? | None | Keep | Everywhere |

### Health

| Item | Question it answers | Also answered by | Call | New home |
|---|---|---|---|---|
| Specialty measures against the US | Is there health need? | Need reason | Keep; name the area | Health |
| Chronic conditions, every CDC measure | What else is common? | None | Keep, closed | Health |
| County Medicare use, county buttons | How much care do they use? | None | Keep, closed | Health |
| People on Medicare, Medicare Advantage share | How many are on Medicare? | Insights, Demographics | Merge | Insurance, county figures |
| Shortage card ("Click a county") | Is it a shortage area? | Insights, twice | Merge | Care nearby |
| Older hidden Medicare card | Nothing now | County Medicare use | Remove | None |

### Procedures, Reports and Ask AI

| Item | Question it answers | Also answered by | Call | New home |
|---|---|---|---|---|
| Four sources | Who bills what, and to whom? | None | Keep | Procedures |
| Search, 4 examples, hits in other sources | Is this procedure done here? | None | Keep; two examples | Procedures |
| Long tables by specialty (665 rows here) | What is billed? | Search | Keep; top five first, rest on request | Procedures |
| By code, by clinician, by ZIP | Who bills this code? | None | Keep, after a search | Procedures |
| Copy as CSV, Download all (Excel) | Can I take it away? | None | Keep | Procedures, and listed under Ask and reports |
| Market memo, one-pager, client pitch | Can I hand this to someone? | None | Keep | Ask and reports |
| Report form: focus, codes, compare ZIPs, area | About what? | Specialty and place pickers | Merge; starts from the current answer | Ask and reports |
| Saved reports, documents: view, copy, download, print, remove | Where is my report? | None | Keep | Ask and reports |
| Ask AI chat, New chat, suggestions, map actions | Anything else? | None | Keep; three suggestions | Ask and reports |
| Provider list and its CSV | Who are they? | None | Keep | Ask and reports |

### What goes, and why

| Removed | Reason |
|---|---|
| Whole-area score (your decision) | It gives a second number that disagrees with the answer. Its two inputs stay in Area facts |
| Icon rail, hidden tab menu, hidden old verdict, hidden search boxes | Never seen, or repeat a visible control |
| Go deeper | The four places replace it |
| Ask bar over the map | It covers the map, and Ask is always one tap away |
| Phone sheet button and drag pill, resize handles | Neither is needed once each place is a page |
| Older hidden Medicare card | Nobody sees it |

Everything else in the inventory has one home.

## 2. Structure

Your four places work. I would keep them and make two changes:

1. **Add "Care nearby" inside Area facts**, beside People, Health, Insurance and Procedures. The
   13 kinds of place, listing counts and the shortage score answer one question and have no
   natural home in the other four.
2. **Put place and specialty above all four**, in one line with "Change". They are the question,
   not a filter, so they must never differ from one place to the next.

| Place | First thing shown | Closed until asked for |
|---|---|---|
| Answer | One sentence, three reasons, the area covered, a next step, how sure we are | Score parts, other specialties, what if, where you stand |
| Where | Map colored by result, nearby ZIPs with openings first, two places side by side | Map options |
| Area facts | People: four figures, age, income | Everything beyond the first few figures in each section |
| Ask and reports | Question box, three reports, downloads | Saved reports |

### Wording

| Today | New |
|---|---|
| Prime expansion | Strong opening |
| Prime expansion, untested specialty | Possible opening, not tested |
| Safety-net opportunity | Opening, weaker coverage |
| Unserved | None listed nearby |
| Latent demand | Few clinicians, less need |
| Balanced | Not a clear opening |
| Crowded premium market, Saturated | Already crowded |
| Not enough data | Not enough data |

These rename labels only. The label rules and scores do not move. "None listed nearby" is not
called an opening, because the openings rule asks for someone already practicing close by.

"How sure are we?" gets two lines: whether local data is complete, and how the score did in the
back-test. Today's "High confidence" is only about the data. For heart, the back-test link is
loose (0.16, against 0.17 for the federal shortage measure), so the mockups say "Limited".

## 3. How the mockups differ

| | A: answer first | B: map first |
|---|---|---|
| First screen | A question and one form | The same form beside an empty map |
| After a search | A page with the answer in large type | Map on the right, answer in a side panel |
| Map | Its own page, one tap away | On screen in all four places on a computer |
| Moving around | Tabs at the top; four buttons at the bottom on a phone | Tabs in the panel; the map shrinks above it on a phone |
| Comparing | A table under the map | Tap any ZIP, then a table in the panel |
| Phone | All three reasons on the first screen for 38017 | The map takes a quarter of the screen, so the third reason falls below |
| Best for | Someone new, or opening a link you sent | Someone comparing many places in one sitting |
| Risk | The map is easier to miss | Closer to today's page; more on screen at once (32 controls against 10) |

**I would choose A.** Your reader has one question and may never have seen the site. B asks them
to understand a colored map and a panel together, which is much of today's problem.

Both hold the same figures, read from the live site on 2026-12-23:

| State | Place and specialty | Score | Result |
|---|---|---:|---|
| Strong | 38680 Walls, MS, heart | 65 | Strong opening |
| Weak | 38017, heart | 54 | Not a clear opening |
| Untested | 38017, pediatrics | 88 | Possible opening, not tested |
| Failed | 38017, heart | None | "The answer did not load", with Try again |

The strong state uses 38680 because 38017 has no strong result to show: its only two openings,
pediatrics and behavior therapy, are both untested. For a like-for-like look, compare the weak
state in A with the weak state in B.

In the mockups, map options, procedure sources, reports, downloads and the assistant show where
things go but do nothing. They know 18 nearby ZIPs, and "Failed to load" is staged.

## 4. Rules carried over

- **Openings.** Still `MarketModel.openings`: high need with thin supply, never a specialty that
  failed the back-test, and a note on untested ones. The full list still shows other scores, but
  under a line saying a high score alone is not an opening.
- **Source and date within one tap.** Each block has a source line showing name and date; one tap
  gives the detail. Every figure also says whether it covers the ZIP, the ZIP and its nearest, or the county.
- **Links.** `#goto=`, `#pin=`, `#zip=…&tax=…` (with `&rec=` and `&pins=`) and `#q=…&spec=…` keep
  working. The first two open Where; a link naming listings does too; the others open Answer. The
  remembered area keeps its present storage. A new optional `&place=` makes each place shareable.
- **Scores and data.** Unchanged by the layout. A test compares scores and labels before and after.
- **Failures.** "Did not load" with Try again, never "none", zero or an uncolored map.

## 5. Population count

### What changes

Until 2026-12-24 scoring used the count of people the insurance question covers. The switch moved
population to all residents: 56,456 to 56,826 for 38017. The insurance-question count stays as the base for the
insured and uninsured rates.

**The bigger effect is a repair to the state averages.** Checked read only on 2026-12-23:

- 25,274 ZIPs have both counts. 9,217 are identical, 7,953 differ by more than 1%, and 1,292 with
  at least 1,000 people differ by more than 5%.
- 290 ZIPs are listed under two or more states, so about 7.7 million people are counted again in a
  second state. That makes some state averages too low. Tennessee is stored as 7,442,455 people;
  with each ZIP counted once it is 6,777,235.
- 7,900 ZIPs have residents in the Census table but no older count. Most of these (7,722) have no
  state there either, so they need one from the HUD ZIP-to-county file before they can be averaged.

### Which scores move

- **Specialty scores did not.** They use adults, age and coverage shares, not this count. The dry
  run compared 1,324,303 of them and none changed.
- **The whole-area score did**, through listings per 1,000 residents. A rough estimate: at average
  supply, 6,895 of 25,274 ZIPs move by at least 1 point, 1,568 by at least 3 and 534 by at least 5.
- A city search may pick a different ZIP to score, because it picks the most populous one.

### Steps

**Status, 2026-12-26:** steps 1 to 4 are done. The site has used the single count since the new
averages were written on 2026-12-24 (04:52 UTC). 38017 shows 56,826 and 24751, one of the 19 below,
says there is no population data. Step 5 is left.

- **Dry run 1 stopped on the second condition.** 11 states were more than 3% off, because 122
  populated ZIPs sat in the wrong state, 273 in two and 44 in none. One rule now decides every ZIP's
  state (`v2/assets/zip-state.js`).
- **Dry run 2 passed all three conditions.** 1,324,303 specialty scores compared and none changed;
  all 52 state totals within 3% of the Census; every ZIP counted in one state.
- **The switch is on.** The new averages are stored under the version name `residents-v1`, beside
  the old ones. If they were ever missing, the site would use the old count with the old averages,
  never a mix.
- **19 West Virginia ZIPs lose their score.** The Census lists nobody living in them, so their pages
  say there is no population data. None of them is in the stored rankings.

**What is left:** step 5. The stored rankings are from 2026-12-23, the day before the switch. The dry
run changed no specialty score, so they should still match; rerunning them needs your go-ahead.

**Going back:** in `v2/assets/population.js`, change `VERSION = 'residents-v1'` to `VERSION = ''` and
publish. Nothing in the database has to change.

1. **Dry run, writes nothing.** Compute old and new for every ZIP: population, state average,
   listings per 1,000, whole-area score and every specialty score. Report how many ZIPs move by 1,
   3, 5 and 10 points, the 20 largest moves, each state's old and new average, label changes,
   city searches that would pick another ZIP, and ZIPs that gain or lose a score.
2. **Stop if** a specialty score moves for a reason the report cannot explain, a state's new
   population is more than 3% from the Census state total, or any ZIP counts in two states.
3. **You read the report and approve it.**
4. **Switch.** One pull request changes the count, keeps the insurance base and adds the new state
   averages beside the old ones, under a new version name. The code reads that version only once it
   is there, so old averages never meet new counts. The write happens only with your go-ahead, and going back means pointing at the old version.
5. **Rerun the stored rankings** and compare them with the dry run.

**Ship it on its own.** The new layout went first and moved no score, so a number that moves
afterwards still has one possible cause.

## 6. Build order

Each pull request leaves the dashboard working and can be undone alone.

| # | Pull request | What a user notices | Done when |
|---|---|---|---|
| 1 | Phone width and the five live fixes (built) | Phones get the phone layout; one specialty everywhere; procedures appear; each figure names its comparison and area | Search, tabs, map and Ask work on an emulated and a real phone; a test keeps the line on every page; 20 ZIPs score the same before and after |
| 2 | Population dry run (done: run 2 passed all three stop conditions) | Nothing | The report is in your hands |
| 5 | One name and one area per figure (built) | New labels; each figure names its area; one shortage score | Scores and label rules match before and after |
| 6 | Four places (built) | Four places hold today's content; one "Change" line | Every old link opens the right place |
| 7 | Answer (built) | The new first screen | All five states pass on phone and computer |
| 3 | Population switch (live since 2026-12-24) | One population figure | Live figures match the dry run |
| 4 | Fresh rankings (not rerun since the switch) | "Where" shows its run date and checks the openings it names live | Rankings rerun after each drive-time refresh; a stale opening is not named |
| 8 | Where, and the map beside Answer and Area facts (built) | Map by result, list, compare; map options closed | Tray gone; every map tool still reachable |
| 9 | Area facts (live, four sections) | Five short sections | Every kept figure found, with its source |
| 10 | Ask and reports (live) | One page for both | Saved reports still open |
| 11 | Clean up (not started) | Hidden leftovers go | Inventory checked line by line |

After 7, ask three people who have never seen the site to say what the answer is and what they
would do next. If they cannot do it without help, fix that before 8.

Steps 5, 6 and 7 were built together on 2026-12-23, ahead of 3 and 4. The numbers stay as they were,
so the table is in build order rather than number order. Number 3 followed on 2026-12-24. Number 4
needs a job run by you or with your go-ahead.

Step 8 was built on 2026-12-23, also ahead of 3 and 4, at the owner's request.

### Decided for step 8

- **One map, three places.** From 1,200 px wide the map stands in a right-hand column beside Answer
  and Area facts. Below that it is only in Where. Ask and reports has none. The centered 1,240 px
  column is gone, and Area facts has its section buttons above the content again.
- **Color by result is the default,** in five groups that follow the labels, never the score. "None
  listed nearby" is grey with "not an opening" and keeps its own words. In Area facts the map colors
  by residents 65 and over, uninsured or household income while that card is being read.
- **Stored results show their run date.** The searched ZIP is always scored live. A stored opening is
  scored again before the list names it, and a different live result replaces it in the list and on
  the map. A ZIP that has become an opening since the run is not caught until rankings are refreshed.
- **One "Map options" button** replaces the key and options panels. The key is a line under the map.
  County lines start off.
- **A click on a ZIP opens a card,** with a button to its answer. A click no longer changes the page.
- **Two ZIPs side by side** replaces the tray, which held several.

## 7. Decisions

All four are made; see "Decided on 2026-12-23" at the top.

## What was not checked

- A physical phone. Phone views come from Chromium's phone emulation.
- The street map behind the ZIP outlines, which this session's network blocks. The mockups draw real
  ZIP outlines without streets.
- The mockups with real users or a screen reader.
