# CMS-4214-P comment, revision 18 (2026-12-09)

Revision 17 with every Part B fix from the audit applied. The four Part A decisions are left as marked placeholders (**[A1]** to **[A4]**). Each figure was checked against the figure sheet (commit `c954f8f`) and the committed reports.

## Read first: where this revision departs from the audit

1. **The national rho range is 0.60 to 0.86, not 0.60 to 0.81.** `access-national.md` lists behavior therapy (ABA) at 0.86 [0.86, 0.86]. The 0.81 came from my own `docs/validation_results.md`, which left ABA out; the audit copied it as a confirmed match. The validation file is now corrected.
2. **A1 is less of a forced change than the audit says.** On the draft's own denominator (moves as a share of all the specialty's clinicians), the Dec 4 run gives the **same nine values** at one decimal as Nov 20: 11.6, 8.5, 8.2, 5.7, 5.7, 5.7, 5.3, 3.6, 1.1. So nothing is stale. The real issue is the denominator, and the audit's comparison table mixes two numerators:
   - The draft counts moves (both different-state classes, with a usable Medicare address).
   - Figure sheet section C counts "other state only".

   The like-for-like alternative is moves over the clinicians Medicare can check:

   | Specialty | Moves / all clinicians (draft) | Moves / clinicians in Medicare |
   |---|---|---|
   | Urgent care & emergency | 11.6% | 21.2% |
   | Imaging & lab | 8.2% | 14.3% |
   | Hospital-based | 8.5% | 12.0% |
   | General surgery | 5.7% | 11.1% |
   | Neurology | 5.7% | 9.4% |
   | Oncology | 5.7% | 7.8% |
   | Mental health | 1.1% | 7.4% |
   | Cardiology | 5.3% | 7.3% |
   | Primary care | 3.6% | 6.3% |

   **Why it matters:** only Medicare-enrolled clinicians can be checked, and 85% of mental health clinicians (1,227,572 of 1,446,983) are not in the Medicare file. That makes mental health's 1.1% low by construction, not because its listings are more accurate. Among clinicians Medicare can check, mental health, oncology and cardiology sit within about half a point of each other (7.3% to 7.8%). So the data do not show cardiology and oncology ranking "well above" mental health.

   **My recommendation:** use the second column, and recast the argument as "the measure separates specialties, and the four CMS candidates are close to each other, while urgent care and emergency, imaging and hospital-based clinicians are well above all four."

   **Before citing it:** the second column is not in the figure sheet yet. If you choose it, I add it to `scripts/figures/figure_sheet.mjs`, which changes the pinned commit and checksum, and update the deposit.
3. **One claim in the draft is unsupported by any file.** Recommendation 3's last paragraph says "on either measure, the population living beyond the applicable standard is larger than a drive-time calculation implies." No job measured walking or transit times against the CMS limits. The reachability figures are car only. I rewrote the paragraph to say only what was measured.
4. **One causal claim is unsupported.** "Usually because they bill through a group or see few traditional Medicare patients": the billing check did not measure why. I changed it to "which happens when...".
5. **A risk to know about for A4.** `moved-billing.md` also shows that 93.9% of the moved clinicians found in the 2024 billing file billed at their **old NPPES address**. 2024 billing predates the 2026 moves, so this is not a fair test (the validation file says so). But an analyst who opens that report will see it. The comment uses only the 38% figure, so I left the text alone. If CMS reads the report, the date gap is the answer.
6. **"About 10.2 million listings" does have a source** (audit A3): `supabase/reference/taxonomy-inventory.csv`, the inventory of 2026-10-06, totals 10,175,703 rows. That is 1,901,933 organizations, 7,147,610 individual clinicians and 1,126,160 secondary practice locations. It is dated six weeks before the other figures, it counts secondary locations as listings, and it is not in the figure sheet or the deposit. A3 options are in the text below.

Everything else in the audit checked out against the files.

---

**Submitted electronically via Regulations.gov**

The Honorable Administrator
Centers for Medicare & Medicaid Services
U.S. Department of Health and Human Services

**Re: CMS-4214-P, RIN 0938-AV88.** Medicare Program; Implementation of Sections 6219, 6220, and 6224 of the Consolidated Appropriations Act, 2026. Comments on the provider directory accuracy and accountability provisions of section 6220 (REAL Health Providers Act).

Date: December 9, 2026

## Interest and basis for these comments

I am an independent researcher and developer working on measurement of provider directory accuracy and spatial access to care using federal public data. I designed, developed and maintain a platform that integrates the National Plan and Provider Enumeration System, CMS Medicare utilization files, CDC PLACES, Census ACS and HRSA shortage designations into a national provider access dataset **[A3: either "of about 10.2 million NPPES records (organizations, individual clinicians and their secondary practice locations, as of October 6, 2026)", or cut the figure: "built from every active NPPES record"]** across all 50 states, the District of Columbia and Puerto Rico.

My comments draw on two bodies of work. The first compares the practice addresses clinicians report to NPPES with the addresses Medicare has on file for them, and with Medicare billing at those addresses. The second measures how long it takes people to reach care. It applies the enhanced two-step floating catchment area method (Luo and Qi, 2009), with a continuous distance decay (Dai, 2010) and separate travel modes for households with and without a car (Mao and Nekorchuk, 2013). It covers 40 specialty groups built from national provider taxonomy codes, using real road-network drive times for 33,295 ZIP code areas in all 50 states, the District of Columbia and Puerto Rico. Trips start where people actually live, using population-weighted ZIP centers built from 2020 Census blocks. For households without a vehicle, travel is measured as walking time. I have also run a public transit pilot in five metropolitan areas; its results are described below and are not part of the cited figures.

I should disclose that I designed, developed and operate a platform in this field and may in future offer services related to directory accuracy measurement. The recommendations below are directed at the integrity of the measurement framework and would apply regardless of who performs the measurement. I have no client relationship with any Medicare Advantage organization.

## Summary of recommendations

1. **Verifying addresses (§ 422.123(b)(2) and (d)(3)(i)).** Do not treat a match to NPPES, by itself, as proof that an address is correct. Allow recent Medicare claims at the listed address, or agreement between NPPES and Medicare enrollment records, to count as verification.
2. **Choosing high-inaccuracy specialties (§ 422.123(d)(2)(ii)).** Use the mismatch between NPPES and Medicare enrollment records, measured each year by specialty, as one input. **[A1: the second sentence depends on the denominator. Draft: "On that evidence, I support CMS adding cardiology and oncology." If you use clinicians in Medicare: "On that evidence, the four specialties CMS has named show similar mismatch rates, and several others, led by urgent care and emergency medicine, show higher ones."]**
3. **Accuracy and reachability (§ 422.123(d)(2)(iv)).** Sample listings by county type, and report accuracy in a way that can later be lined up with CMS's existing travel-time standards.

## Recommendation 1: A match to NPPES should not count as verification on its own

**What CMS proposed.** The proposed rule lets Medicare Advantage (MA) plans meet the new 90-day verification requirement using several methods, including data sources CMS maintains, such as NPPES (proposed § 422.123(b)(2)). It also says CMS would stop using its current enforcement discretion for directory errors that match NPPES. For the annual accuracy score, the rule proposes that claims data may confirm only network participation and specialty, not the address, and that no directory element may be verified through CMS-maintained data alone (proposed § 422.123(d)(3)(i)). CMS asks commenters which CMS-maintained data sources are reliable enough to verify directory information.

**The problem.** NPPES and Medicare enrollment records often disagree about where a clinician practises. I compared each clinician's NPPES practice address with every practice address listed for that clinician in the CMS Doctors and Clinicians file (October 30, 2026 release), which comes from Medicare enrollment. The results for the 1,639,983 clinicians found in both sources (comparison run December 4, 2026):

| How the NPPES address compares with Medicare's addresses | Clinicians | Share |
|---|---|---|
| A Medicare address is in the same ZIP code | 973,125 | 59.3% |
| Medicare addresses are only in other ZIP codes in the same state | 528,011 | 32.2% |
| All Medicare addresses are in a different state | 138,847 | 8.5% |

The comparison also found 1,002,632 Medicare practice addresses outside the NPPES ZIP code for clinicians practising within the same state.

These figures do not show which record is right, since either one can be out of date. They do show that a directory entry is not proven correct just because it matches NPPES. When the two federal records disagree, at least one is wrong. When they agree, both can still be outdated.

Independent research points the same way. In a study that verified physician addresses by phone, NPPES had the correct address for 86 percent of confirmed physicians, so about one in seven was wrong.

> **Source:** DesRoches et al., *Journal of General Internal Medicine*, 2015, Results section, "Address Verification Via Phone Calls." The study reports that SK&A (85%) and "the NPPES (86%) had the highest rates" of correct address information, against 42% for the AMA Masterfile. [Reference 1]

**Why phone calls and attestation are not enough.** Telephone calls, email and provider attestation all depend on the provider answering. A provider who has left a listed address is the least likely to answer. And when no one answers, the plan cannot tell whether the phone number is wrong or the office is simply busy.

> **Source:** Senate Finance Committee majority staff, secret shopper study, May 2023, Findings, p. 3. Staff called 120 mental health listings across 12 MA plans in six states. Of these, 39 (33%) had wrong or non-working phone numbers or never returned the call, and staff could book appointments with only 22 (18%). The report concludes that "80% of the listed providers are inaccurate or unavailable" (p. 5). [Reference 2]

**What claims data add.** Medicare claims give a signal that does not depend on anyone answering. Recent claims billed from the listed address are direct evidence that the clinician practises there. A lack of claims proves less. **[A4: as written, or replace with a rerun on the December 4 set]** Of the 138,150 clinicians placed in the different-state group on November 20, 2026 with a usable Medicare address, 38 percent did not appear under their own NPI in the 2024 Medicare provider-level billing file, which happens when a clinician bills through a group or sees few traditional Medicare patients. So a lack of claims should be treated as a reason to check further, not as proof of an error.

**Recommendation.** For both the 90-day verification and the annual accuracy score:

- Treat a match to NPPES as verifying an address only when a second, independent source confirms it.
- Allow the address to be verified by (a) Medicare claims billed from the listed address within a set look-back period, or (b) agreement between NPPES and the Medicare enrollment address in the Doctors and Clinicians file.
- Treat a mismatch between NPPES and Medicare enrollment as a trigger for direct verification of that listing.
- Where neither (a) nor (b) is met, require phone, email or attestation verification as proposed. CMS could also consider other low-burden checks, such as a dated, location-tagged photo of the practice entrance or signage, similar to how online business listings verify a location, or the practice address on file with the state licensing board.

## Recommendation 2: Use NPPES and Medicare mismatches to help choose high-inaccuracy specialties

**What CMS proposed.** The REAL Health Providers Act requires each plan's annual accuracy sample to include specialties with high directory inaccuracy rates. CMS has proposed only one so far: mental health and substance use disorder treatment, which would make up 35 percent of each sample (proposed § 422.123(d)(2)(ii) and (iv)). CMS is also considering adding primary care, cardiology and oncology, each of which had inaccuracy rates of 45 percent or more in CMS's own directory reviews from 2022 to 2024. CMS asks commenters for other methods and data sources it could use to identify high-inaccuracy specialties.

**What the data show.** The same NPPES and Medicare comparison can be rerun every year, by specialty, at no cost to plans or providers, using public files. **[A1: pick one table and its header.]**

*Option 1 (draft; values unchanged in the December 4 run):*

| Specialty | Clinicians whose NPPES state differs from every Medicare address, as a share of all the specialty's clinicians in NPPES |
|---|---|
| Urgent care and emergency medicine | 11.6% |
| Hospital-based clinicians | 8.5% |
| Imaging and laboratory | 8.2% |
| General surgery | 5.7% |
| Neurology | 5.7% |
| Oncology | 5.7% |
| Cardiology | 5.3% |
| Primary care | 3.6% |
| Mental health | 1.1% |

*Option 2 (recommended; add to the figure sheet before citing):*

| Specialty | Clinicians whose NPPES state differs from every Medicare address, as a share of the specialty's clinicians enrolled in Medicare |
|---|---|
| Urgent care and emergency medicine | 21.2% |
| Imaging and laboratory | 14.3% |
| Hospital-based clinicians | 12.0% |
| General surgery | 11.1% |
| Neurology | 9.4% |
| Oncology | 7.8% |
| Mental health | 7.4% |
| Cardiology | 7.3% |
| Primary care | 6.3% |

**What this means for CMS's proposal.** **[A1: rewrite to match the table chosen.]**

- *With Option 2:* "Among clinicians whose records can be checked against Medicare enrollment, the four specialties CMS has named have similar mismatch rates, between 6 and 8 percent. Several specialties CMS has not named, led by urgent care and emergency medicine, imaging and hospital-based clinicians, have rates well above them. This comparison catches only one kind of error, a provider listed in the wrong place, and only for Medicare-enrolled clinicians: most mental health clinicians are not enrolled in Medicare, so the measure covers a small part of that field. The main problem in mental health directories is a different one. Providers are often at the listed address but are inactive, not taking new patients, or do not respond. Public data cannot see that kind of error, which is why the statute's focus on behavioral health still matters."
- *With Option 1:* keep the draft's two paragraphs, but add that the mental health rate is low partly because most mental health clinicians are not in the Medicare file and so cannot be checked.

> **Source:** HHS Office of Inspector General, OEI-02-23-00540, October 2025. In more than half of the MA plans reviewed, at least one-third of listed behavioral health providers were inactive, and most inactive providers should not have been listed at all. A companion OIG report (OEI-09-21-00410, 2025) found that 45 percent of surveyed behavioral health providers were not available to treat new Medicare or Medicaid patients. A study of Oregon Medicaid found that 58.2 percent of directory listings were "phantom" providers who saw no Medicaid patients (Zhu et al., *Health Affairs*, 2022). [References 3, 4, 5]

**Recommendation.** Use the mismatch between NPPES and Medicare enrollment data, by specialty, as one annual input for choosing high-inaccuracy specialties. Use it alongside the response-rate data CMS is considering collecting from MA plans, because the two catch different kinds of errors. The full specialty table is in the public deposit cited below.

## Recommendation 3: Measure whether listed care can actually be reached

**What CMS proposed.** The rule proposes a simple random sample of listings and asks for comments on stratifying the sample by county type (for example, separating Large Metro and Metro counties from Rural counties and Counties with Extreme Access Considerations). CMS has not proposed this yet, partly because one provider may serve patients in more than one county type.

**The problem.** A listing can be fully accurate and still describe care a patient cannot reach. The provider exists, practises at the listed address and is in the network, but is three hours away by road. A directory made up entirely of such listings would score perfectly under the proposed framework. CMS already measures this separately, through the travel-time and distance standards for MA network adequacy (42 CFR 422.116). The two measures answer two halves of the same question: is the listing right, and can the patient get there?

**What the data show.** Applying CMS's own MA time standards to every listing nationally, not just to one plan's network:

| Specialty | Adults living in ZIP code areas with no listing of that specialty within the CMS time limit for their county |
|---|---|
| Cardiology | 4,871,455 |
| Primary care | 3,186,447 |
| Psychiatry | 1,070,614 |

These figures cover the 33,111 ZIP code areas whose county could be matched to CMS's 2026 Health Service Delivery reference file. Puerto Rico's 131 ZIP code areas are not included, for want of a ZIP-to-county assignment. A single plan's network is a subset of all listings, so within any one plan these gaps can only be as large or larger.

Three features of the calculation make these figures conservative or bound their scope:

- **Broad specialty definitions.** Cardiology counts 18 provider taxonomy codes, including cardiac technicians, sonographers, vascular surgeons and cardiac rehabilitation facilities. Primary care includes nurse practitioners, physician assistants and clinical nurse specialists. Psychiatry includes addiction medicine. Against physician-only counts the shortfall would be larger.
- **The trip modelled.** Driving only, at free-flow speeds, from the population-weighted center of each ZIP code area to the nearest practice locations. A ZIP code area with no reachable listing counts as over the limit.
- **Time limits only.** Only the minute limits were tested. CMS's distance limits were not applied.

How access is measured also matters. Across all 33,295 ZIP code areas, the ranking of areas by drive-time access agreed only moderately with a simple count of providers within 10 miles: Spearman's rho ranged from 0.60 to 0.86 by specialty.

Within individual states the agreement can be much weaker. Across the 52 state-level reports the lowest value was −0.17, for cardiology in Delaware (66 ZIP code areas), with a 95 percent interval of −0.40 to 0.08. It is not evidence of an inverse relationship. All nine negative state and specialty values fall in the three smallest jurisdictions (the District of Columbia, Delaware and Rhode Island), and every one of their intervals includes zero.

I also tested the drive-time measure against health outcomes. On preventable hospital stays (County Health Rankings, 2025 release), the measure tracked outcomes more closely than the federal shortage area designation in **[A2: "16 of 33 specialties, with the whole 95 percent bootstrap interval of the difference above zero" or "21 of 33 specialties by point estimate"]**, across 2,874 counties (2,978 for three specialties). After adjusting for county population, income and age, its partial correlation was higher than the designation's in 31 of 33 specialties, across 2,871 counties (2,975 for three specialties); that adjusted comparison counts point estimates and was not tested for significance. The shortage designation did better at predicting readmissions.

The measure uses a continuous distance decay rather than fixed travel-time zones. Each clinician counts fully for people who can reach them with no travel, counts less along a smooth bell-shaped (Gaussian) curve as travel time grows, and counts not at all beyond the specialty's catchment limit of 30, 60 or 90 minutes. With *t* the travel time in minutes and *T* the catchment limit:

G(t) = [exp(−½(t/T)²) − exp(−½)] / [1 − exp(−½)] for t ≤ T, and 0 beyond.

For a 30-minute catchment the weight is 0.70 at 15 minutes. [References 6, 10, 11]

**Recommendation.**

- Adopt at least the two-group county-type stratification, with a minimum share of the sample from Rural and Extreme Access counties. In those counties, one wrong listing may be the only listing of that specialty within reach, so the same error does more harm.
- Resolve the multi-county problem simply. Under the proposed sampling frame, each record is a unique provider, address and phone number, so each record has exactly one location. The county of that address can decide its group.
- Publish, with each letter grade, the sample size by county group and specialty, the response rate by verification method, and accuracy for each directory element, so that accuracy can later be compared with travel-time standards.

**One further consideration, for future rulemaking.** The travel-time standards in 42 CFR 422.116 are expressed in driving time, and the reachability figures above are computed for drivers. For enrollees in households without a vehicle, the same standard describes a trip they cannot make by car. My access measure scores these households on walking time. A public transit pilot in five metropolitan areas (Boston, Chicago, Washington, Philadelphia and New York) found that adding transit changed the ranking of areas little for everyday care: walking and transit rankings agreed at 0.90 or above in every specialty in Chicago, Washington and New York, with the changes concentrated in rare specialties. New York, where 52.6 percent of adults live in households without a vehicle, changed most. I have not measured how many enrollees without a vehicle live beyond the applicable standard by walking or transit. I would suggest CMS consider whether reachability standards, and the accuracy reporting aligned to them, should account for enrollees who do not drive.

## Closing

The proposed rule makes directory accuracy something that is measured rather than simply claimed. How useful those measurements are will depend on which sources can verify which information, how samples are drawn, and what is published with each grade.

In summary, I recommend that CMS:

1. Require a second source before a match to NPPES counts as verification of an address, and allow recent Medicare claims or agreement with Medicare enrollment records to verify addresses.
2. Use NPPES and Medicare mismatches by specialty as one input for choosing high-inaccuracy specialties. **[A1: "and add cardiology and oncology" (Option 1), or "including specialties beyond the four CMS has named" (Option 2)]**
3. Stratify samples by county type and publish results in enough detail to be compared with travel-time standards.

I appreciate the opportunity to comment. The data, code and state-level results behind every figure are public at the address below.

## Data and reproducibility

Every figure in this comment is produced by one command from a public deposit: https://github.com/hamzailahi/providerpulse-cms-2026 **[DOI once Zenodo issues it]**, which reproduces commit `c954f8ffb08bac205187f8aeefb9dc04791d0446` of the analysis code. The command is `node scripts/figures/figure_sheet.mjs` (Node 22; no database, network or packages). Its output's SHA-256 is `74186c63d0cb2c62b37de10aec5698834456daf503072f792d05ee38c5f5b5f4`. **[If Option 2 under A1 is chosen, the commit and checksum change.]**

Data sources, with the version used:

- **NPPES:** `NPPES_Data_Dissemination_November_2026_V2.zip`, plus weekly updates through the week ending November 15, 2026 for the drive-time analysis and November 22, 2026 for the address comparison.
- **CMS Doctors and Clinicians** (National Downloadable File, `mj5m-pzi6`): release of October 30, 2026.
- **Medicare Physician & Other Practitioners, by Provider:** data year 2024.
- **CDC PLACES, ZCTA dataset `qnzd-25i4`:** measure years 2023 (most) and 2022 (five measures).
- **Census:** ACS 2020 to 2024 5-year estimates by ZCTA, and SAHIE 2024 county estimates.
- **Population-weighted ZIP centers:** TIGER/Line 2020 `TABBLOCK20` with the 2020 ZCTA-to-block relationship file.
- **Roads:** OpenStreetMap, Geofabrik state extracts of November 18, 2026, routed with OSRM v5.27.1 using its standard car and foot profiles, at free-flow speeds with no traffic data. © OpenStreetMap contributors.
- **NUCC Health Care Provider Taxonomy:** version 26.1.
- **County Health Rankings:** 2025 release, measure v005 (preventable hospital stays).
- **CMS network adequacy:** 2026 HSD Reference File (updated December 17, 2025), contract year 2026.

Respectfully submitted,

Muhammad Hamza Bashir Ilahi
Collierville, Tennessee
[email]

## References

1. DesRoches CM, Barrett KA, Harvey BE, et al. The Results Are Only as Good as the Sample: Assessing Three National Physician Sampling Frames. *Journal of General Internal Medicine*. 2015;30(Suppl 3):595-601. doi:10.1007/s11606-015-3380-9. https://pmc.ncbi.nlm.nih.gov/articles/PMC4512968/
2. U.S. Senate Committee on Finance, Majority Staff. Majority Study Findings: Medicare Advantage Plan Directories Haunted by Ghost Networks. May 3, 2023. https://www.finance.senate.gov/imo/media/doc/050323%20Ghost%20Network%20Hearing%20-%20Secret%20Shopper%20Study%20Report.pdf
3. U.S. Department of Health and Human Services, Office of Inspector General. Many Medicare Advantage and Medicaid Managed Care Plans Have Limited Behavioral Health Provider Networks and Inactive Providers. OEI-02-23-00540. October 2025. https://oig.hhs.gov/reports/all/2025/many-medicare-advantage-and-medicaid-managed-care-plans-have-limited-behavioral-health-provider-networks-and-inactive-providers
4. U.S. Department of Health and Human Services, Office of Inspector General. Availability of Surveyed Behavioral Health Providers To Treat New Patients Enrolled in Medicare and Medicaid. OEI-09-21-00410. 2025. https://oig.hhs.gov/reports/all/2025/availability-of-surveyed-behavioral-health-providers-to-treat-new-patients-enrolled-in-medicare-and-medicaid
5. Zhu JM, Charlesworth CJ, Polsky D, McConnell KJ. Phantom Networks: Discrepancies Between Reported and Realized Mental Health Care Access in Oregon Medicaid. *Health Affairs*. 2022;41(7):1013-1022. doi:10.1377/hlthaff.2022.00052
6. Luo W, Qi Y. An Enhanced Two-Step Floating Catchment Area (E2SFCA) Method for Measuring Spatial Accessibility to Primary Care Physicians. *Health & Place*. 2009;15(4):1100-1107. doi:10.1016/j.healthplace.2009.06.002 **[verify the DOI at doi.org]**
7. Centers for Medicare & Medicaid Services. Medicare Program; Implementation of Sections 6219, 6220, and 6224 of the Consolidated Appropriations Act, 2026. Proposed rule, CMS-4214-P. 91 Fed. Reg., October 20, 2026.
8. 42 CFR 422.116, Network adequacy.
9. County Health Rankings & Roadmaps. Preventable hospital stays (measure v005), 2025 release.
10. Dai D. Black residential segregation, disparities in spatial access to health care facilities, and late-stage breast cancer diagnosis in metropolitan Detroit. *Health & Place*. 2010;16(5):1038-1052. doi:10.1016/j.healthplace.2010.06.012
11. Mao L, Nekorchuk D. Measuring spatial accessibility to healthcare for populations with multiple transportation modes. *Health & Place*. 2013;24:115-122. doi:10.1016/j.healthplace.2013.08.008
