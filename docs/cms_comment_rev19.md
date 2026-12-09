# CMS-4214-P comment, revision 19 (2026-12-09)

Final text with the four decisions applied (A1 all-clinicians table with a coverage caveat, A2 16 of 33, A3 number cut, A4 November 20 set, dated). No placeholders remain. The deposit DOI is 10.5281/zenodo.25019352 (version v1.0).

---

**Submitted electronically via Regulations.gov**

The Honorable Administrator
Centers for Medicare & Medicaid Services
U.S. Department of Health and Human Services

**Re: CMS-4214-P, RIN 0938-AV88, Docket ID CMS-2026-3533.** Medicare Program; Implementation of Sections 6219, 6220, and 6224 of the Consolidated Appropriations Act, 2026. Comments on the provider directory accuracy and accountability provisions of section 6220 (REAL Health Providers Act).

Date: December 9, 2026

## Interest and basis for these comments

I am an independent researcher and developer working on measurement of provider directory accuracy and spatial access to care using federal public data. I designed, developed and maintain a platform that integrates the National Plan and Provider Enumeration System, CMS Medicare utilization files, CDC PLACES, Census ACS and HRSA shortage designations into a national provider access dataset built from every active NPPES record, covering all 50 states, the District of Columbia and Puerto Rico.

My comments draw on two bodies of work. The first compares the practice addresses clinicians report to NPPES with the addresses Medicare has on file for them, and with Medicare billing at those addresses. The second measures how long it takes people to reach care. It applies the enhanced two-step floating catchment area method (Luo and Qi, 2009), with a continuous distance decay (Dai, 2010) and separate travel modes for households with and without a car (Mao and Nekorchuk, 2013). It covers 40 specialty groups built from national provider taxonomy codes, using real road-network drive times for 33,295 ZIP code areas in all 50 states, the District of Columbia and Puerto Rico. Trips start where people actually live, using population-weighted ZIP centers built from 2020 Census blocks. For households without a vehicle, travel is measured as walking time. I have also run a public transit pilot in five metropolitan areas; its results are described below and are not part of the cited figures.

I should disclose that I designed, developed and operate a platform in this field and may in future offer services related to directory accuracy measurement. The recommendations below are directed at the integrity of the measurement framework and would apply regardless of who performs the measurement. I have no client relationship with any Medicare Advantage organization.

## Summary of recommendations

1. **Verifying addresses (§ 422.123(b)(2) and (d)(3)(i)).** Do not treat a match to NPPES, by itself, as proof that an address is correct. Allow recent Medicare claims at the listed address, or agreement between NPPES and Medicare enrollment records, to count as verification.
2. **Choosing high-inaccuracy specialties (§ 422.123(d)(2)).** Use the mismatch between NPPES and Medicare enrollment records, measured each year by specialty, as one input. On that evidence, I support CMS adding cardiology and oncology.
3. **Accuracy and reachability (§ 422.123(d)(2)(iii)).** Sample listings by county type, and report accuracy in a way that can later be lined up with CMS's existing travel-time standards.

## Recommendation 1: A match to NPPES should not count as verification on its own

**What CMS proposed.** The proposed rule lets Medicare Advantage (MA) plans meet the new 90-day verification requirement using any of seven methods, one of which is data sources CMS maintains, including NPPES (proposed § 422.123(b)(2)(vi)). Today, under HPMS memoranda of January 3, 2020 and June 29, 2022, a directory error that matches NPPES does not count as an error for compliance purposes if the plan contacts the provider within 30 days. CMS says that if the proposal is finalized it would no longer need that discretion, and it intends to rescind both memoranda. For the annual accuracy score, claims data may confirm only network participation status and specialty, not the address (proposed § 422.123(d)(3)(i)(E)), and CMS has not proposed any directory element that may be verified for the accuracy score using data sources CMS maintains. CMS asks commenters, for purposes of the accuracy score, whether there are CMS-maintained data sources they recommend as reliable for any directory element.

**The problem.** NPPES and Medicare enrollment records often disagree about where a clinician practises. I compared each clinician's NPPES practice address with every practice address listed for that clinician in the CMS Doctors and Clinicians file (October 30, 2026 release), which comes from Medicare enrollment. The results for the 1,639,983 clinicians found in both sources (comparison run December 4, 2026):

| How the NPPES address compares with Medicare's addresses | Clinicians | Share |
|---|---|---|
| A Medicare address is in the same ZIP code | 973,125 | 59.3% |
| Medicare addresses are only in other ZIP codes in the same state | 528,011 | 32.2% |
| All Medicare addresses are in a different state | 138,847 | 8.5% |

The comparison also found 1,002,632 Medicare practice addresses outside the NPPES ZIP code for clinicians practising within the same state.

These figures do not show which record is right, since either one can be out of date. They do show that a directory entry is not proven correct just because it matches NPPES. When the two federal records disagree, at least one is wrong. When they agree, both can still be outdated.

Independent research points the same way. In a study that verified physician addresses by phone, NPPES had the correct address for 72 to 94 percent of physicians, depending on specialty, so between about 6 and 28 percent were wrong.

> **Source:** DesRoches et al., *Journal of General Internal Medicine*, 2015, Abstract. Verified by phone, the NPPES and SK&A files had correct address information for 72 to 94 percent and 79 to 92 percent of physicians across specialties, respectively. [Reference 1]

**Why phone calls and attestation are not enough.** Telephone calls, email and provider attestation all depend on the provider answering. A provider who has left a listed address is the least likely to answer. And when no one answers, the plan cannot tell whether the phone number is wrong or the office is simply busy.

> **Source:** Senate Finance Committee majority staff, secret shopper study, May 2023. Staff called 120 mental health listings across 12 MA plans in six states (p. 1). Of these, 39 (33%) were non-working or incorrect numbers or unreturned calls, and appointments were available for only 22 (18%) (p. 3). The report describes "a directory where 80% of the listed providers are inaccurate or unavailable" (pp. 1 and 5). [Reference 2]

**What claims data add.** Medicare claims give a signal that does not depend on anyone answering. Recent claims billed from the listed address are direct evidence that the clinician practises there. A lack of claims proves less. Of the 138,150 clinicians placed in the different-state group on November 20, 2026 with a usable Medicare address, 38 percent did not appear under their own NPI in the 2024 Medicare provider-level billing file, which happens when a clinician bills through a group or sees few traditional Medicare patients. So a lack of claims should be treated as a reason to check further, not as proof of an error.

**Recommendation.** For both the 90-day verification and the annual accuracy score:

- Finalize the rescission of the January 3, 2020 and June 29, 2022 memoranda, so that an error no longer stops counting because it matches NPPES.
- Treat a match to NPPES as verifying an address only when a second, independent source confirms it.
- Allow the address to be verified by (a) Medicare claims billed from the listed address within a set look-back period, or (b) agreement between NPPES and the Medicare enrollment address in the Doctors and Clinicians file.
- Treat a mismatch between NPPES and Medicare enrollment as a trigger for direct verification of that listing.
- Where neither (a) nor (b) is met, require phone, email or attestation verification as proposed. CMS could also consider other low-burden checks, such as a dated, location-tagged photo of the practice entrance or signage, similar to how online business listings verify a location, or the practice address on file with the state licensing board.

## Recommendation 2: Use NPPES and Medicare mismatches to help choose high-inaccuracy specialties

**What CMS proposed.** The REAL Health Providers Act requires each plan's annual accuracy sample to include specialties with high directory inaccuracy rates. CMS proposes a simple random sample in which 65 percent is drawn from all providers in the directory and 35 percent from provider specialty types with high directory inaccuracy rates, and it proposes one such group, mental health and substance use disorder treatment, to fill the 35 percent (proposed § 422.123(d)(2)). In its online directory reviews of June 2022 to June 2024, 44.29 percent of location listings contained at least one inaccuracy. CMS considered including specialty types with a deficiency rate of 45 percent or above, which would include primary care, cardiology and oncology, and says those three remain under active consideration (91 Fed. Reg. 66418-66419). CMS asks commenters for other methods and data sources it could use to identify specialty types with high inaccuracy rates, and whether other specialty types should be considered (91 Fed. Reg. 66419-66420).

**What the data show.** The same NPPES and Medicare comparison can be rerun every year, by specialty, at no cost to plans or providers, using public files. The table below shows, for each specialty, the clinicians whose NPPES state differs from every Medicare practice address, as a share of all the specialty's clinicians in NPPES (comparison run December 4, 2026).

| Specialty | Share of all the specialty's clinicians in NPPES |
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

**What this means for CMS's proposal.** First, these results support CMS's consideration of cardiology and oncology, which rank above primary care and well above mental health. Part of that gap reflects coverage: the comparison can check only clinicians enrolled in Medicare, and most mental health clinicians are not, so the mental health rate is low partly because most of that field cannot be checked this way.

Second, the low rate for mental health does not mean CMS is wrong to focus on it. This comparison only catches one kind of error: a provider listed in the wrong place. The main problem in mental health directories is a different one. Providers are often at the listed address but are inactive, not taking new patients, or do not respond. Public data cannot see that kind of error, which is why the statute's focus on behavioral health still matters.

> **Source:** HHS Office of Inspector General, OEI-02-23-00540, October 2, 2025. Many plans had limited behavioral health networks, further limited by inactive providers, and "most of these inactive providers should not have been listed as network providers by the plan." A companion OIG report (OEI-09-21-00410, June 2025) found that 45 percent of surveyed behavioral health providers were not available to treat new Medicare or Medicaid patients. A study of Oregon Medicaid found that 58.2 percent of directory listings were "phantom" providers who did not see Medicaid patients (Zhu et al., *Health Affairs*, 2022). [References 3, 4, 5]

**Recommendation.** Use the mismatch between NPPES and Medicare enrollment data, by specialty, as one annual input for choosing high-inaccuracy specialties. Use it alongside the response-rate data CMS is considering collecting from MA plans, because the two catch different kinds of errors. The full specialty table is in the public deposit cited below.

## Recommendation 3: Measure whether listed care can actually be reached

**What CMS proposed.** The rule proposes a simple random sample of listings and asks for comments on stratifying the sample by county type (for example, two groups: Large Metro, Metro and Micro counties in one, and Rural counties and Counties with Extreme Access Considerations in the other; CMS also describes three-group and five-strata options). CMS has not proposed this yet, citing added complexity and burden, and that a provider may serve enrollees in more than one county type, such as both a Rural and a Micro county (91 Fed. Reg. 66420).

**The problem.** A listing can be fully accurate and still describe care a patient cannot reach. The provider exists, practises at the listed address and is in the network, but is three hours away by road. A directory made up entirely of such listings would score perfectly under the proposed framework. CMS already measures this separately, through the travel-time and distance standards for MA network adequacy (42 CFR 422.116). The two measures answer two halves of the same question: is the listing right, and can the patient get there?

**What the data show.** Applying CMS's own MA time standards to every listing nationally, not just to one plan's network:

| Specialty | Adults living in ZIP code areas with no listing of that specialty within the CMS time limit for their county |
|---|---|
| Cardiology | 4,871,455 |
| Primary care | 3,186,447 |
| Psychiatry | 1,070,614 |

These figures cover 33,111 of the 33,295 ZIP code areas. The other 184 have no ZIP-to-county assignment in the data used, so no county time limit could be applied to them: all 131 in Puerto Rico, and 53 scattered across 26 states and the District of Columbia. A single plan's network is a subset of all listings, so within any one plan these gaps can only be as large or larger.

Three features of the calculation make these figures conservative or bound their scope:

- **Broad specialty definitions.** Cardiology counts 18 provider taxonomy codes, including cardiac technicians, sonographers, vascular surgeons and cardiac rehabilitation facilities. Primary care includes nurse practitioners, physician assistants and clinical nurse specialists. Psychiatry includes addiction medicine. Against physician-only counts the shortfall would be larger.
- **The trip modelled.** Driving only, at free-flow speeds, from the population-weighted center of each ZIP code area to the nearest practice locations. A ZIP code area with no reachable listing counts as over the limit.
- **Time limits only.** Only the minute limits were tested. CMS's distance limits were not applied.

How access is measured also matters. Across all 33,295 ZIP code areas, the ranking of areas by drive-time access agreed only moderately with a simple count of providers within 10 miles: Spearman's rho ranged from 0.60 to 0.86 by specialty.

Within individual states the agreement can be much weaker. Across the 52 state-level reports the lowest value was −0.17, for cardiology in Delaware (66 ZIP code areas), with a 95 percent interval of −0.40 to 0.08. It is not evidence of an inverse relationship. All nine negative state and specialty values fall in the three smallest jurisdictions (the District of Columbia, Delaware and Rhode Island), and every one of their intervals includes zero.

I also tested the drive-time measure against health outcomes. On preventable hospital stays (County Health Rankings, 2025 release), the measure tracked outcomes more closely than the federal shortage area designation in 16 of 33 specialties, with the whole 95 percent bootstrap interval of the difference above zero, across 2,874 counties (2,978 for three specialties). After adjusting for county population, income and age, its partial correlation was higher than the designation's in 31 of 33 specialties, across 2,871 counties (2,975 for three specialties); that adjusted comparison counts point estimates and was not tested for significance. The shortage designation did better at predicting readmissions.

The measure uses a continuous distance decay rather than fixed travel-time zones. Each clinician counts fully for people who can reach them with no travel, counts less along a smooth bell-shaped (Gaussian) curve as travel time grows, and counts not at all beyond the specialty's catchment limit of 30, 60 or 90 minutes. With *t* the travel time in minutes and *T* the catchment limit:

G(t) = [exp(−½(t/T)²) − exp(−½)] / [1 − exp(−½)] for t ≤ T, and 0 beyond.

For a 30-minute catchment the weight is 0.70 at 15 minutes. [References 6, 10, 11]

**Recommendation.**

- Adopt at least the two-group county-type stratification, with a minimum share of the sample from Rural and Extreme Access counties. In those counties, one wrong listing may be the only listing of that specialty within reach, so the same error does more harm.
- Resolve the multi-county problem simply. Under the proposed sampling frame, each record is a unique provider, address and phone number (proposed § 422.123(d)(2)(iii)), so each record has exactly one location. The county of that address can decide its group.
- Publish, with each letter grade, the sample size by county group and specialty, the response rate by verification method, and accuracy for each directory element, so that accuracy can later be compared with travel-time standards.

**One further consideration, for future rulemaking.** The travel-time standards in 42 CFR 422.116 are expressed in driving time, and the reachability figures above are computed for drivers. For enrollees in households without a vehicle, the same standard describes a trip they cannot make by car. My access measure scores these households on walking time. A public transit pilot in five metropolitan areas (Boston, Chicago, Washington, Philadelphia and New York) found that adding transit changed the ranking of areas little for everyday care: walking and transit rankings agreed at 0.90 or above in every specialty in Chicago, Washington and New York, with the changes concentrated in rare specialties. New York, where 52.6 percent of adults live in households without a vehicle, changed most. I have not measured how many enrollees without a vehicle live beyond the applicable standard by walking or transit. I would suggest CMS consider whether reachability standards, and the accuracy reporting aligned to them, should account for enrollees who do not drive.

## Closing

The proposed rule makes directory accuracy something that is measured rather than simply claimed. How useful those measurements are will depend on which sources can verify which information, how samples are drawn, and what is published with each grade.

In summary, I recommend that CMS:

1. Finalize the rescission of the 2020 and 2022 NPPES memoranda, require a second source before a match to NPPES counts as verification of an address, and allow recent Medicare claims or agreement with Medicare enrollment records to verify addresses.
2. Use NPPES and Medicare mismatches by specialty as one input for choosing high-inaccuracy specialties, and add cardiology and oncology.
3. Stratify samples by county type and publish results in enough detail to be compared with travel-time standards.

I appreciate the opportunity to comment. The data, code and state-level results behind every figure are public at the address below.

## Data and reproducibility

Every figure in this comment is produced by one command from a public deposit: Ilahi MHB, *hamzailahi/providerpulse-cms-2026: Deposit for CMS-4214-P public comment, December 2026*, version v1.0, Zenodo, 2026, doi:10.5281/zenodo.25019352, also at https://github.com/hamzailahi/providerpulse-cms-2026 (release v1.0) [Reference 12]. The command is `node scripts/figures/figure_sheet.mjs` (Node 22; no database, network or packages). Its output's SHA-256 is `7b13e5465546f063ad19ac82bb328949b7a18ff2b2d2e7b30b5971bc3d42093f`. The specialty definitions (which provider taxonomy codes make up each specialty) are in `v2/assets/taxonomy-map.js`, and each state's inputs and results, Puerto Rico's included, are in its report under `supabase/reference/access-e2sfca/`.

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
hamzailahi20@gmail.com

## References

1. DesRoches CM, Barrett KA, Harvey BE, et al. The Results Are Only as Good as the Sample: Assessing Three National Physician Sampling Frames. *Journal of General Internal Medicine*. 2015;30(Suppl 3):595-601. doi:10.1007/s11606-015-3380-9. https://pmc.ncbi.nlm.nih.gov/articles/PMC4512968/
2. U.S. Senate Committee on Finance, Majority Staff. Majority Study Findings: Medicare Advantage Plan Directories Haunted by Ghost Networks. May 3, 2023. https://www.finance.senate.gov/imo/media/doc/050323%20Ghost%20Network%20Hearing%20-%20Secret%20Shopper%20Study%20Report.pdf
3. U.S. Department of Health and Human Services, Office of Inspector General. Many Medicare Advantage and Medicaid Managed Care Plans Have Limited Behavioral Health Provider Networks and Inactive Providers. OEI-02-23-00540. October 2, 2025. https://oig.hhs.gov/reports/all/2025/many-medicare-advantage-and-medicaid-managed-care-plans-have-limited-behavioral-health-provider-networks-and-inactive-providers
4. U.S. Department of Health and Human Services, Office of Inspector General. Availability of Surveyed Behavioral Health Providers To Treat New Patients Enrolled in Medicare and Medicaid. OEI-09-21-00410. June 23, 2025. https://oig.hhs.gov/reports/all/2025/availability-of-surveyed-behavioral-health-providers-to-treat-new-patients-enrolled-in-medicare-and-medicaid
5. Zhu JM, Charlesworth CJ, Polsky D, McConnell KJ. Phantom Networks: Discrepancies Between Reported and Realized Mental Health Care Access in Oregon Medicaid. *Health Affairs*. 2022;41(7):1013-1022. doi:10.1377/hlthaff.2022.00052
6. Luo W, Qi Y. An Enhanced Two-Step Floating Catchment Area (E2SFCA) Method for Measuring Spatial Accessibility to Primary Care Physicians. *Health & Place*. 2009;15(4):1100-1107. doi:10.1016/j.healthplace.2009.06.002
7. Centers for Medicare & Medicaid Services. Medicare Program; Implementation of Sections 6219, 6220, and 6224 of the Consolidated Appropriations Act, 2026. Proposed rule, CMS-4214-P. 91 Fed. Reg., October 20, 2026 (provider directory provisions discussed at 66417-66420). FR Doc. 2026-21420. Docket CMS-2026-3533.
8. 42 CFR 422.116, Network adequacy.
9. County Health Rankings & Roadmaps. Preventable hospital stays (measure v005), 2025 release.
10. Dai D. Black residential segregation, disparities in spatial access to health care facilities, and late-stage breast cancer diagnosis in metropolitan Detroit. *Health & Place*. 2010;16(5):1038-1052. doi:10.1016/j.healthplace.2010.06.012
11. Mao L, Nekorchuk D. Measuring spatial accessibility to healthcare for populations with multiple transportation modes. *Health & Place*. 2013;24:115-122. doi:10.1016/j.healthplace.2013.08.008
12. Ilahi MHB. hamzailahi/providerpulse-cms-2026: Deposit for CMS-4214-P public comment, December 2026. Version v1.0. Zenodo; 2026. doi:10.5281/zenodo.25019352
