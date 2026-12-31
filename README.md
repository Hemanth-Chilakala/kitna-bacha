# Kitna Bacha?

*How much is left?* - **How much could my super top-up pay on the next bill?**

**Your super top-up paid ₹0 on your last hospital bill. That bill could still add ₹1.5 lakh to the next payout.**

Live: <https://hemanth-chilakala.github.io/kitna-bacha/> (free, no login; calculations run in your browser)

![A bar with a gate in it: the deductible first, then what the super top-up pays](apps/web/public/og.png)

## The problem

A **super top-up** is extra health cover used alongside a base or employer policy. It starts paying once the eligible hospital bills in a period add up to more than a set amount, the deductible. Two balances decide the next payout: how much **cover** is left, and how much **deductible** is left. A bill that paid nothing has already used some of the second one.

An example built on HDFC ERGO's published illustration (₹8 lakh cover, ₹2 lakh deductible, both bills eligible):

| Bills in one policy year | The ₹3 lakh August bill pays |
| --- | --- |
| August ₹3 lakh | ₹1,00,000 |
| March ₹1.5 lakh (paid ₹0), then August ₹3 lakh | **₹2,50,000** |

Whether that head start survives the policy anniversary depends on one clause. In SBI General's own printed example the same four bills pay ₹5 lakh on the Plus plan and ₹7 lakh on Pro, because Plus starts the deductible again every policy year and Pro only when the policy period ends.

## What it does

- **Asks for the fact people may leave out:** has anyone covered had an eligible hospital stay since the deductible last started, *even if the super top-up paid ₹0?* If you are not sure, it shows how much that could change the answer.
- Shows **deductible left, base cover left and the next payout** together, with the working, the clause and the page behind each stay.
- Lets you move a stay across the anniversary and see which balance starts again.
- Covers four plans read from the insurers' documents (Care Supreme Enhance Plan A, HDFC ERGO my:health Medisure, SBI General Health Super Top-Up Plus and Pro, 2 or 3 years) and **other super top-ups with yearly cover and one deductible for all bills**. Not sure when your deductible starts again? It shows both results and the words to look for in your policy.
- Stops instead of guessing: "cannot say" when a stay crosses, or may cross, the anniversary; no amount where a rule is not modelled, and "additional cover may apply" where a bonus or refill could raise a payout.

## How it uses Irys

```
insurer PDF ──> two readers, blind to each other ──> Irys blackboard ──> reviewed export
               quotes checked word for word         conflicts block           │
               against the stated page              the export                │ CI compares
                                                                              ▼
                                     app  <──  engine  <──  data/policies (the rules used)
```

Two separate readings of each policy are recorded and reconciled on a blackboard from Irys's open-source [Stateful Swarms](https://github.com/dl1683/irys-stateful-swarms) (`@iqidis/blackboard-mcp`), through its real MCP server. See [packages/knowledge](packages/knowledge).

- **The two readings matched on 34 of 36 items.** The two differences are one question, on both SBI plans: which date places a hospital stay in a policy year. The board refused to export until it was dealt with. The wording does not settle it, so it stays recorded as an open question, and the app says that it uses the admission date.
- **24 of 24 compared rule values match** between the board's exports and the policy files the app uses. Another 16 rows cannot differ by design and are not counted. This covers the frozen rule values; the app also reads [data/supplement.json](data/supplement.json), which adds that SBI Pro is sold for 2 or 3 years.
- **Change one clause and only what depends on it is rechecked.** As a deliberate mutation test we put the wrong reset clause on SBI Pro: the board picked 9 of 11 recorded scenarios to recheck, and rerunning the other 2 found neither changed. The saving is in review effort, not computing time.

## Checks

| Check | Result |
| --- | --- |
| Insurers' own printed examples | 6 payout sequences match, and 1 single-claim case we built from a described example |
| Cases worked out separately from the engine | 35 of 35 match on every balance |
| Policy data | 384 checks of consistency, file hashes, pages and word-for-word quotes |
| AI tools given the policy and the full history | 4 tools, 12 histories and 33 payouts each, all right on the first try. Unclear cases were left out |
| The same tools asked the way a family member might, without the earlier bill | 8 replies: the first payout given is always the lower one; 7 mention earlier bills somewhere, 1 does not |
| Public guides and calculators, marked by two separate readers | 23 guides: 4 show a ₹0 bill leading to a later payout, 5 say what to do with such bills. 4 tools from 2 sites: none has a place for earlier bills |

The last rows shaped the product. With the whole history, every tool we tried got the sum right. Our hypothesis is that the fact most easily left out is a bill that paid nothing, so the calculator asks for it. We have not tested that with real policyholders. Methods, raw answers and limits are in [eval](eval) and [research/pages](research/pages).

Insurer illustrations are published reference examples. Matching them shows consistency with those examples, not complete policy correctness, legal entitlement or an actual settlement.

## Run it

Needs Node 26.

```sh
npm ci
npm run dev -w @kitna-bacha/web        # the app
npm test                               # engine, blackboard, evaluation and app tests
npm run test:e2e -w @kitna-bacha/web   # browser tests, needs Chrome (set CHROME_PATH)
python3 data/check.py                  # policy data; add a folder with the PDFs to check quotes too
npm run simulate -- packages/engine/examples/sbi-pro.policy.json packages/engine/examples/sbi-pro.scenario.json
```

| Folder | What is in it |
| --- | --- |
| [apps/web](apps/web) | the app, and plain answer pages built from the same data |
| [packages/engine](packages/engine) | the calculation: pure functions, whole rupees, a trace for every stay |
| [packages/knowledge](packages/knowledge) | policy readings on the blackboard: ingest, challenge, resolve, export, revise |
| [data](data) | policy rules with clauses and pages, printed examples, the separate reference model |
| [eval](eval) | questions, frozen answers, raw replies and scores |
| [research/pages](research/pages) | what public guides and calculators say, with every quote |
| [docs/CONTRACT.md](docs/CONTRACT.md) | the ten rules everything follows |

**Adding a plan** starts with one JSON file in `data/policies` with a quote and page for each rule. It must also be registered in the contract and the app. With the PDFs supplied, `data/check.py` fails if a quote is not on its page.

## Limits

- It estimates what the **super top-up** pays, not the hospital bill, the base policy or cashless approval.
- Amounts are what the insurer accepts as **eligible**. Waiting periods, room-rent limits, co-payments and exclusions decide that first and are not modelled. [data/CHALLENGES.md](data/CHALLENGES.md) lists every feature we found that could make a real payout differ.
- An earlier bill counts only if the insurer accepts it as admissible. Check your policy's notice deadlines and which records the insurer wants for earlier stays, even ones that paid ₹0.
- We do not collect what you enter. A shared link contains your answers, amounts and hospital dates, including age and hospital-stay answers; anyone with it can read them.
- Insurers revise their wording. Each policy file names the exact document, its hash and the date it was read.
- This is a calculator, not advice. It does not rank or recommend policies and has no link with any insurer.

Found something wrong? Open an issue with the policy name and the page.

## Licence

[MIT](LICENSE). Fonts: SIL Open Font License. Insurer documents belong to the insurers; this repository holds links, hashes and short quotes, not copies.
