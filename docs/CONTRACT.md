# Shared contract

`packages/engine/src/types.ts` is the source of truth for data shapes. Change it only by agreement with the lead.

## Engine API

- `simulate(policy: PolicyConfig, scenario: Scenario): ScenarioResult`
- `validate(policy: PolicyConfig, scenario: Scenario): Validation` - `simulate` throws on invalid input
- `nextPayout(policy, scenario, eligible, admission): StayResult` - one more bill on top of the history
- `balancesOn(policy, scenario, date): { cover: Rupees; deductible: Rupees; policyYear: number; policyTerm: number } | null`

## Rules

1. Policy year `n` starts on the `n`-th anniversary of `start`. A 29 February start uses 28 February in common years.
2. Policy term `t = floor(n / termYears)`. The timeline assumes unbroken renewal on the same terms.
3. Cover returns to `sumInsured` at every policy year.
4. The deductible returns to full at every policy year or every policy term, as the policy says.
5. For each stay in admission order: `deductibleUsed = min(eligible, deductibleBefore)`, then `payout = min(eligible - deductibleUsed, coverBefore)`.
6. A stay whose discharge falls in a later policy year than its admission gives `cannot_say`, and so does every later stay whose balances depend on it.
7. Amounts are whole rupees. No floating-point money.
8. `paid` means everything above the deductible was paid. `part_paid` means cover ran out first. Neither says the whole bill was paid; `notPaid` does.
9. A bonus, recharge or restore can only add cover. When cover limits a payout and one of these could apply, the result lists it in `mayAdd` and the payout is shown as a base calculation to which additional cover may apply.
10. Amounts are checked against `options` only when `options.complete` is true.

## Policy ids

`hdfc-medisure-super-top-up`, `care-supreme-enhance-plan-a`, `sbi-super-top-up-plus`, `sbi-super-top-up-pro`

Policy files live in `data/policies/<id>.json` (type `PolicyConfig`). Printed insurer examples live in `data/examples/<id>.json`.
