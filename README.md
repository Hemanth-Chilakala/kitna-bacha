# Kitna Bacha?

*How much is left?* - **What will my next hospital bill cost me?**

**Insurance paid ₹0 on your last hospital bill. That bill could still save you ₹1.5 lakh on the next one.**

Live: <https://hemanth-chilakala.github.io/kitna-bacha/> (free, no login, nothing you type leaves your browser)

![A bar with a gate in it: what you pay first, then what the policy pays](apps/web/public/og.png)

## The problem

Many Indian families add a **super top-up** to their health cover. It starts paying only after the year's hospital bills cross a set amount, the deductible. People watch how much *cover* is left. The number that decides the next payout is how much *deductible* is left, and a bill that paid nothing has already used some of it.

An example built on HDFC ERGO's published illustration (₹8 lakh cover, ₹2 lakh deductible):

| Bills in one policy year | The ₹3 lakh August bill pays |
| --- | --- |
| August ₹3 lakh | ₹1,00,000 |
| March ₹1.5 lakh (paid ₹0), then August ₹3 lakh | **₹2,50,000** |

Whether that head start survives the policy anniversary depends on one clause. In SBI General's own printed example the same four bills pay ₹5 lakh on the Plus plan and ₹7 lakh on Pro, because Plus starts the deductible again every policy year and Pro only when the policy period ends.

## What it does

- Put your hospital stays on a timeline and see **cover left, deductible left and the next payout** together.
- Drag a stay across the anniversary and see which balance starts again.
- Tap any number for the working, the clause and the page of the insurer's document.
- Works for four configurations read from the insurers' documents (Care Supreme Enhance Plan A, HDFC ERGO my:health Medisure, SBI General Health Super Top-Up Plus and Pro) and for **any other super top-up** from three answers. Not sure when your deductible starts again? It shows both results and the words to look for in your policy.
- Says "cannot say" when a stay crosses the anniversary, and "at least" when a bonus or refill could add cover.

## How the policy rules got here

```
insurer PDF ──> two readers, blind to each other ──> Irys blackboard ──> reviewed export ──> engine ──> app
               quotes checked word for word         conflicts block         must equal
               against the stated page              the export              data/policies
```

The rules live on a blackboard from Irys's open-source [Stateful Swarms](https://github.com/dl1683/irys-stateful-swarms) (`@iqidis/blackboard-mcp`), through its real MCP server. See [packages/knowledge](packages/knowledge).

- **Two blind readings agreed on 34 of 36 items.** The two disagreements were the same one, on both SBI plans: which date places a hospital stay in a policy year. The wording does not say. The board refused to export until that was settled with evidence; the app states its assumption (the admission date) and refuses stays that cross an anniversary.
- **All 40 rule checks match** between the board's exports and the policy files the app uses.
- **Change one clause and only what depends on it is rechecked.** Switching SBI Pro's reset clause rechecked 9 of 11 scenarios. Rerunning the other 2 as well confirmed they would not have changed. The saving here is in review effort, not computing time: the arithmetic takes milliseconds either way.

## Checks

| Check | Result |
| --- | --- |
| Insurers' own printed examples | 7 timelines, all payouts match |
| Cases worked out separately from the engine | 35 of 35 match on every balance |
| Policy data against the source PDFs | 373 checks: hashes, pages and word-for-word quotes |
| AI tools given the policy and the full history | 4 tools, 12 timelines each, every payout right on the first try |
| The same tools asked the way a family member might, without the earlier bill | 8 replies, all start with the lower figure; 7 mention earlier bills somewhere, 1 does not |

The last two rows shaped the product. The sum is not hard once someone knows which facts matter. Most people do not know that a bill which paid nothing is one of them. The method, the raw answers and the limits are in [eval](eval).

Insurer illustrations are published reference examples. Matching them shows consistency with those examples, not complete policy correctness, legal entitlement or an actual settlement.

## Run it

Needs Node 26.

```sh
npm ci
npm run dev -w @kitna-bacha/web     # the app
npm test                            # engine, blackboard and evaluation tests
python3 data/check.py               # policy data; add a folder with the PDFs to check quotes too
npm run simulate -- packages/engine/examples/sbi-pro.policy.json packages/engine/examples/sbi-pro.scenario.json
```

| Folder | What is in it |
| --- | --- |
| [apps/web](apps/web) | the app |
| [packages/engine](packages/engine) | the calculation: pure functions, whole rupees, a trace for every number |
| [packages/knowledge](packages/knowledge) | policy readings on the blackboard: ingest, challenge, resolve, export, revise |
| [data](data) | policy rules with clauses and pages, printed examples, the separate reference model |
| [eval](eval) | questions, frozen answers, raw replies and scores |
| [docs/CONTRACT.md](docs/CONTRACT.md) | the ten rules everything follows |

## Limits

- Amounts are what the insurer accepts as **eligible**. Waiting periods, room-rent limits, co-payments and exclusions decide that first and are not modelled. [data/CHALLENGES.md](data/CHALLENGES.md) lists every feature we found that could make a real payout differ.
- An earlier bill counts only if the insurer accepts it as admissible. Our suggestion: tell your super top-up insurer about every hospital stay, even one it will not pay for, and keep the papers.
- Insurers revise their wording. Each policy file names the exact document, its hash and the date it was read.
- This is a calculator, not advice. It does not rank or recommend policies and has no link with any insurer.

Found something wrong? Open an issue with the policy name and the page.

## Licence

[MIT](LICENSE). Fonts: SIL Open Font License. Insurer documents belong to the insurers; this repository holds links, hashes and short quotes, not copies.
