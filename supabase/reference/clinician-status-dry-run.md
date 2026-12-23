# Clinician status load: dry run

Run 2026-12-23 by scripts/dac-load.mjs. CMS Doctors and Clinicians file released 2026-12-04.

- File rows: 3,646,075; clinicians (NPIs): 1,646,970
- Directory clinicians read: 7,583,017
- Accepts Medicare's rates: 1,503,245 always (91.3%), 143,722 may charge more (8.7%), 3 not stated or contradictory (the page shows nothing).
- Supply weights: 50,081 clinicians would count differently than today.
- Site split: a clinician at one site counts 1; at several (the larger of the file's practice addresses and NPPES primary + secondary) the main address keeps 0.6. Not in the file: NPPES alone.
- Supply at risk: share of clinicians in the file with a graduation year who graduated in 1991 or earlier (35+ years). Provider side only.

| Specialty | Listings | After site split | Change | In CMS file | Graduated 35+ years ago |
|---|---|---|---|---|---|
| Primary care / family doctor | 1,061,187 | 898,600 | -15.3% | 52.9% | 7.5% |
| Pediatrics (children) | 262,263 | 246,531 | -6.0% | 10.0% | 13.7% |
| Women's health / OB-GYN | 124,306 | 110,628 | -11.0% | 36.9% | 14.3% |
| Mental health & counseling | 1,614,697 | 1,534,402 | -5.0% | 14.3% | 11.4% |
| Dental | 296,886 | 288,294 | -2.9% | 1.2% | 17.9% |
| Eye care | 103,899 | 91,780 | -11.7% | 53.3% | 19.8% |
| Chiropractic | 104,698 | 100,862 | -3.7% | 38.0% | 19.2% |
| Physical & occupational therapy | 649,875 | 615,461 | -5.3% | 19.1% | 7.2% |
| Orthopedics & sports injury | 91,616 | 81,711 | -10.8% | 32.6% | 18.1% |
| Heart / cardiology | 56,455 | 44,282 | -21.6% | 71.6% | 28.5% |
| Skin / dermatology | 19,207 | 15,891 | -17.3% | 73.7% | 18.1% |
| Allergy & immunology | 6,435 | 5,442 | -15.4% | 59.2% | 29.0% |
| Lung, breathing & sleep | 28,516 | 24,422 | -14.4% | 49.3% | 24.0% |
| Digestive / gastroenterology | 27,070 | 21,795 | -19.5% | 69.3% | 25.2% |
| Kidney / nephrology | 15,232 | 12,270 | -19.4% | 72.7% | 22.1% |
| Diabetes & hormones | 14,911 | 12,720 | -14.7% | 54.1% | 20.6% |
| Cancer care / oncology | 37,954 | 30,672 | -19.2% | 66.4% | 20.4% |
| Arthritis / rheumatology | 8,776 | 7,221 | -17.7% | 66.6% | 22.3% |
| Brain & nerves / neurology | 49,841 | 41,810 | -16.1% | 56.2% | 18.6% |
| Ear, nose & throat | 15,118 | 12,503 | -17.3% | 65.1% | 21.9% |
| Urology | 16,504 | 13,308 | -19.4% | 67.4% | 21.6% |
| Foot & ankle / podiatry | 24,629 | 20,592 | -16.4% | 67.9% | 20.0% |
| Pain management | 11,871 | 9,551 | -19.5% | 68.4% | 21.2% |
| Plastic & reconstructive surgery | 12,723 | 11,009 | -13.5% | 52.3% | 22.3% |
| Speech & language therapy | 219,612 | 213,493 | -2.8% | 3.9% | 5.0% |
| Nutrition & dietitian | 80,686 | 77,744 | -3.6% | 9.0% | 8.2% |
| Acupuncture, massage & naturopathy | 118,748 | 116,661 | -1.8% | 0.2% | 17.7% |
| Urgent care & emergency | 89,584 | 76,678 | -14.4% | 51.2% | 8.0% |
| Imaging & lab | 97,453 | 79,187 | -18.7% | 58.4% | 21.3% |
| Pharmacy | 346,565 | 342,256 | -1.2% | 0.0% | 4.1% |
| Home health & in-home care | 256,540 | 254,925 | -0.6% | 0.0% | 9.4% |
| Nursing & assisted living | 19,683 | 19,543 | -0.7% | 0.2% | 11.4% |
| Medical equipment & supplies | 10,995 | 10,861 | -1.2% | 0.1% | 27.3% |
| Hearing & audiology | 36,936 | 34,148 | -7.5% | 26.0% | 7.0% |
| Behavior therapy (ABA) | 740,053 | 728,570 | -1.6% | 0.0% | 1.9% |
| Care coordination & community health | 421,242 | 413,361 | -1.9% | 2.0% | 9.2% |
| General surgery | 83,844 | 69,638 | -16.9% | 56.3% | 15.6% |
| Infectious disease | 12,515 | 10,413 | -16.8% | 63.4% | 19.9% |
| Genetics & genetic counseling | 8,602 | 8,221 | -4.4% | 7.4% | 24.2% |
| Hospice & palliative care | 5,116 | 4,236 | -17.2% | 55.8% | 7.7% |

Specialties can share a code, so the column totals overlap and are not shown.

## Market scores: what this load would change

Checked 1,996 of the 21,545 scored ZIPs, picked at random (79,695 scores) in 19 minutes. Each was scored from one set of reads with today's weights and with the new ones, so nothing else differs. Nothing was written. 4 more ZIPs could not be checked and are left out.

The load itself moves no score. The first column is after the next weekly "Listing counts" job (Thursdays); the second is after the next "Build market benchmarks" job too (the 27th of January, April, July and October).

**Not included:** 85.9% of these scores take supply from stored drive-time figures, which this load does not touch. They would move only if the drive-time access job ("E2SFCA access dry run", run by hand for each state) were applied again, and that change cannot be worked out here.

| | After the weekly counts | After the national rates too |
|---|---|---|
| Scores that change | 0 (0.0%) | 146 (0.2%) |
| Across every ZIP, estimated | about 0 | about 1,576 |
| Up / down | 0 / 0 | 0 / 146 |
| By 1 point | 0 | 146 |
| By 2 points | 0 | 0 |
| By 3 to 5 points | 0 | 0 |
| By 6 or more | 0 | 0 |
| Biggest change | none | 61 to 60 (Pediatrics (children), 34761) |
| Market labels that change | 0 (0.0%) | 36 (under 0.1%) |

By specialty, after both:

| Specialty | Scores that change | Biggest change |
|---|---|---|
| Women's health / OB-GYN | 1.2% | 1 |
| General surgery | 1.1% | 1 |
| Skin / dermatology | 1.0% | 1 |
| Mental health & counseling | 0.7% | 1 |
| Orthopedics & sports injury | 0.6% | 1 |
| Foot & ankle / podiatry | 0.6% | 1 |
| Hearing & audiology | 0.6% | 1 |
| Pediatrics (children) | 0.4% | 1 |
| Physical & occupational therapy | 0.4% | 1 |
| Nutrition & dietitian | 0.4% | 1 |
| Eye care | 0.3% | 1 |
| Acupuncture, massage & naturopathy | 0.2% | 1 |
| Dental | 0.1% | 1 |
| Behavior therapy (ABA) | under 0.1% | 1 |

## Applied 2026-12-23

- 1646970 clinicians stored in clinician_status.
