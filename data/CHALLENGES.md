# Where a real payout can differ from the model

The model (docs/CONTRACT.md) keeps two balances per ledger: cover per policy year and an aggregate deductible per year or per term. This file lists every feature in the four source documents that can make a real payout differ, with what the app should do. Page numbers are PDF pages. "Changes our numbers" means it can change a result in `data/referee/cases.json` or `data/examples/`.

## Contract rules that conflict with a document

| Rule | Document | Conflict |
|---|---|---|
| 3. Cover returns to `sumInsured` every year | Care Supreme Enhance 3.1.3 Cumulative Bonus, p.11 (a **base** benefit of Plan A) | Sum Insured is enhanced "by 10% flat, on a cumulative basis" for each completed Policy Year, and "In the event of a Claim there is no impact on the accrual of Cumulative Bonus". From policy year 1 the real cover is larger than `sumInsured`. |
| 3. Same | SBI Super Top-Up 3.25 Cumulative Bonus, p.11 (base renewal benefit) | +10% of Sum Insured after each claim-free Policy Year, up to 100%. Applies whenever an earlier year had no claim. |
| 5. `payout = min(eligible - used, coverBefore)` | Care 3.1.4 Unlimited Automatic Recharge, p.11-12 (base benefit) | Once the base Sum Insured is exhausted in a year it is reinstated "unlimited times in a policy year". The printed Illustration I, case 3 (p.29) still says "Claim not payable as Sum Insured is exhausted". We could not establish from the illustration how the recharge conditions apply to that claim; the model follows the illustration. |

The other rules (1, 2, 4, 6, 7) are consistent with the documents. Rule 1's 28 February choice is a convention; no document mentions a 29 February start.

## Feature list

| # | Feature | Clause, page | Changes our numbers? | App should |
|---|---|---|---|---|
| 1 | Cumulative bonus, Care | 3.1.3, p.11; single-claim maximum is "Sum Insured, Cumulative Bonus", p.8 (II) | Yes, when cover limits a payout in year 1 or later (caveat `care_cumulative_bonus`) | Refuse (`cannot_say`) when cover binds in year >= 1, or ask for the bonus shown on the renewal schedule |
| 2 | Cumulative bonus, SBI | 3.25, p.11 | Yes, when cover binds after a year with no paid claim (`sbi_cumulative_bonus`). Unclear whether a claim wholly inside the deductible counts as "a claim" | Same as 1 |
| 3 | Unlimited Automatic Recharge, Care (base) | 3.1.4, p.11-12 | Yes, when cover binds in a year (`care_unlimited_automatic_recharge`) | Refuse when cover binds, and say that the illustration shows no recharge |
| 4 | Unlimited Restore, SBI (optional cover) | 3.18, p.10; schedule p.20 | Yes if opted, for later claims in a year after a settled claim (`sbi_unlimited_restore_optional`) | Ask whether opted; refuse if yes and cover binds |
| 5 | Co-payment 10% above age 80, HDFC | Specific Exclusion 2, wording p.15 | Yes, every paid stay for such a person; order against the deductible not stated | Ask age band; refuse above 80 |
| 6 | Family floater | HDFC Def 3 and Def 8, p.9; SBI 21) Sum Insured, p.5; Care p.8 notes 4 and 9 | Yes if family stays are split across scenarios | Note: one scenario holds every family member's stays |
| 7 | Multi-year terms | SBI Section 7, p.19 (Plus 1/2/3 years, Pro 2/3 years); HDFC sales literature p.1 and Def 6, p.9; Care 3.1.3 (xi), p.11 | SBI Pro with a 2-year period: yes, deductible resets every 2 years. Others: no | Done: the app asks for 2 or 3 years (`supplement.json`) |
| 8 | Which date places a bill in a year | None in HDFC or SBI. Care 6.1.7(d), p.29 (insured event) and 6.1.2(b)(v), p.27 (Date of Loss is the Date of Admission) | Yes, for stays near an anniversary | Keep rule 6; say the documents are silent for HDFC and SBI |
| 9 | Pre- and post-hospitalisation expenses | HDFC sales literature p.2 (30/60 days); SBI Section 7, p.19 (60, 90/180 days) | Yes, these can fall in another policy year | Note: include them in the stay's eligible amount |
| 10 | Waiting periods (30 days, specific diseases, pre-existing diseases) | HDFC p.11-12; SBI Section 4, p.11-12; Care 4.1, p.15-16 | Yes, they decide whether a bill is eligible at all | Note; warn on stays in the first 30 days |
| 11 | Room category pro-rating, sub-limits | SBI 12) Proportionate Deduction, p.19; road ambulance limit, p.19; Care 6.1.6(i), p.28 and 6.1.7(h), p.29 | They change the eligible amount, not the ledgers | Note: the amount entered must already reflect them |
| 12 | Benefits outside the deductible or over and above the Sum Insured | SBI Personal Accident, Recovery Benefit, Hospital Daily Cash, health check-up, p.10-11 and p.20 | No, if kept out of `eligible` | Note: keep them out |
| 13 | Bills below the deductible must reach the super top-up insurer | HDFC claim notification, p.24; SBI 15) Deductible (i), p.2 counts "admissible claims under the Policy"; Care 6.1.6(ii), p.28 counts claims "paid or payable" | Yes. The product's main point (a Rs 0 bill lowers the next bill's deductible) holds only if the insurer accepts that bill as admissible | Say plainly: check the notice deadlines and which records the insurer wants, and keep the other insurer's settlement papers |
| 14 | Other policies and settlement order | SBI Multiple Policies, p.14; HDFC p.17 | No for the ledgers; affects who pays the deductible part | Note |
| 15 | Instalment premiums deducted from claims | SBI p.15; HDFC p.17 | Yes, the cheque is smaller | Note |
| 16 | Break in renewal, grace period, change of Sum Insured at renewal | SBI p.15 (no cover in grace period), p.16; HDFC p.19 | Yes; the timeline assumes unbroken renewal on the same terms | Note; refuse if the user reports a break or a change |
| 17 | Option combinations | HDFC sales literature p.2-3: each deductible is offered only with certain sums insured | No, but `options` lets the app offer pairs that are not sold | Contract change or app-side pair list |
| 18 | Care Plan B | Care p.8 note 2, p.29-30 | Different design (per-claim deductible) | Not supported |

## Decisions taken

Questions 1 and 2: a bonus or recharge can only add cover, so the payout is shown as a base calculation, "additional cover may apply", with the clause, instead of being refused. Question 3: see rules 8 to 10 in `docs/CONTRACT.md`; for a stay that is `cannot_say` only because of an earlier stay, `policyYear` is given.

## Questions raised

1. **Care Plan A recharge and bonus.** Both are base benefits and break rules 3 and 5. The printed illustration shows no further payout, and we could not establish how the recharge conditions apply to it. Either refuse whenever cover limits a Care payout (my recommendation), or extend the contract.
2. **SBI cumulative bonus after a claim-free year** (also Care from year 1). Recommend `cannot_say` when cover binds and the bonus may apply, since the wording does not say whether a Rs 0 claim counts.
3. **Conventions the contract does not fix:** the meaning of `part_paid` against `paid`, `policyYear` on stays that are `cannot_say` only by dependence, and termYears for SBI Plus (set to 3 to match the illustration). See `data/referee/cases.json` meta.
