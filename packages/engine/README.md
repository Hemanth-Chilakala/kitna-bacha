# @kitna-bacha/engine

Works out what an Indian super top-up health policy pays on each hospital bill,
given the bills before it. Pure TypeScript, no runtime dependencies, whole rupees
only. The data shapes are in [`src/types.ts`](src/types.ts) and the rules in
[`docs/CONTRACT.md`](../../docs/CONTRACT.md).

## What it models

One ledger (one person, or one family floater) with two balances:

- **Cover left.** Starts at the sum insured and returns to it every policy year.
- **Deductible left.** Starts at the deductible and returns to it every policy
  year or every policy term (`deductibleReset`). It is aggregate: all bills in
  the period count towards it.

Bills are taken in admission order (same-day bills keep input order). For each
bill the deductible is used first, then the cover pays what remains, up to what
is left. Policy years start on the anniversaries of the start date; a
29 February start uses 28 February in common years. Dates are calendar dates
throughout, so the machine's time zone never matters.

Each result carries a `trace`: the opening balances and where they came from
(start, reset or carried forward), the deductible used, any cover limit, and the
payout, each with the rule and the insurer's clause.

**Cannot say.** A stay whose discharge falls in a later policy year than its
admission could be charged to either year, so it gets `cannot_say`. So does
every later stay that could share a balance with it: one in any year the
uncertain stay could land in, or one whose deductible period holds some but not
all of those years. Once both balances have fully reset, later stays are known
again. On a term deductible, an uncertain stay that crosses into a new term
keeps the whole new term unknown; one that crosses between two years of the
same term counts against that term's deductible either way, so later years of
the term are still known.

## What it does not model

Which bills are eligible (room rent caps, co-pay, sub-limits, waiting periods,
exclusions), the base policy, restoration or cumulative bonus, portability,
breaks in renewal, or a change of sum insured or deductible at renewal. The
timeline assumes unbroken renewal on the same terms. The `eligible` amount is
taken as given.

## API

```ts
simulate(policy, scenario)                    // ScenarioResult; throws on invalid input
validate(policy, scenario)                    // { ok: true } | { ok: false, errors }
nextPayout(policy, scenario, eligible, date)  // StayResult for one more bill
balancesOn(policy, scenario, date)            // balances after that day's admissions, or null
```

`balancesOn` returns null before the start date and when an uncertain stay makes
the balances unknown.

## Example

```ts
import { simulate } from "@kitna-bacha/engine";

const result = simulate(policy, {
  policyId: "sbi-super-top-up-pro",
  start: "2021-01-01",
  sumInsured: 500000,
  deductible: 200000,
  stays: [
    { id: "A", admission: "2021-05-05", eligible: 100000 },
    { id: "B", admission: "2021-11-30", eligible: 300000 },
  ],
});
result.stays.map((s) => s.payout); // [0, 200000]
```

From the repository root:

```sh
npm run simulate -- packages/engine/examples/sbi-pro.policy.json packages/engine/examples/sbi-pro.scenario.json
```

prints a table of every stay with balances before it, payout and status, then
the reasons for any `cannot_say`. The example policy file is a demo; real policy
files live in `data/policies/`.

## Tests

`npm test` runs the contract rules one by one, the insurers' printed timelines,
validation messages, the command, and property tests (fast-check).
