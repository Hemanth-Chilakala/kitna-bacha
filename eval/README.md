# eval

A small, fixed check of how well readers and tools get these policies right. **It is small**: four configurations from three insurers, nine items to read for each, and twelve made-up hospital histories with 33 stays. **The expected answers are ours**: rule values come from `data/policies`, payouts from our reference model `data/referee/referee.py`, and both were also checked against the engine. It measures reading and arithmetic **on these policies only**. It does not show which tool is better in general.

## Parts

| Path | What |
| --- | --- |
| `inputs/cuts.json` | Every span cut from the reader inputs, and what was kept on purpose |
| `inputs/generate.ts` | Makes the reader inputs from the hash-checked PDFs, writes them to `~/irys/eval-inputs` (outside the repository) and hashes only to `inputs/manifest.json` |
| `inputs/leak.ts` | Fails if any printed example's quote survives, or two of its amounts appear within 400 characters of each other (sum insured and deductible options are not counted) |
| `inputs/visible.ts` | Lists the quotes in `data/policies` that a reader cannot see in its input |
| `questions/timelines.json` | 12 whole histories, our own amounts |
| `questions/referee_run.py` | Writes `questions/expected.json` from the referee |
| `questions/check.ts` | Compares the referee with the engine and refuses a question where the two differ, a stay crosses an anniversary or a cover addition could change the answer |
| `briefs/*.md` | Reader, challenger and question briefs; `briefs/render.ts` writes one brief per session to `sessions/` |
| `freeze.ts` | Writes `FROZEN.json`: hashes of rules, briefs, sessions, inputs, questions, expected answers and the scorer, with the time |
| `score.ts` | Refuses if any frozen hash changed; scores exact payout per stay and whole timelines, first answers apart from corrected ones |
| `dryrun.ts` | The board on the real inputs with no model: the policy file plays both readers |
| `irys/` | A 20-minute hand test for the owner's Irys account |

## What was cut

Worked numeric examples of how a claim is paid, by page and heading: HDFC sales literature p.1 ("For Example") and p.3 (ILLUSTRATION); Care p.29 (Plan B sub-limit example and Illustration I, cases 1 to 3) and p.30 (Illustration II); SBI p.20 (Illustration: Application of Deductible, in two places because the text extraction splits it). Kept: rule sentences next to the examples (Care p.29, points (i) and (ii) beside Illustration I; SBI notes 1 to 3 on p.20, which state the rules in words and contain no amounts), option tables, premium tables and Care's premium illustrations (Annexure VI). Two quotes in `data/policies` sit inside cut text and cannot be found by any reader: HDFC `deductibleScope` (sales literature p.3) and Care `recharge` (p.29). Both rules keep another quote that readers can see.

## Run

```
node eval/inputs/generate.ts            # inputs, manifest, leak check
node eval/inputs/leak.ts                # leak check alone
node eval/inputs/visible.ts             # policy-file quotes readers cannot see
python3 -I eval/questions/referee_run.py
node eval/questions/check.ts
node eval/briefs/render.ts
node eval/irys/render.ts
node eval/freeze.ts --check             # every check, nothing written
node eval/dryrun.ts                     # board dry run, no model
npx vitest run eval packages/knowledge
```

Then, in this order: `node eval/freeze.ts` once; run the sessions in `sessions/sessions.json`, saving each answer word for word under `saveAs` (how our run differed from this plan is in [runs/NOTES.md](runs/NOTES.md)); put readers on the board with `knowledge ingest`, `challenge`, `resolve` and `export`, and compare with `knowledge compare`; score the timeline answers with `node eval/score.ts`.

## Scoring

A stay is right only when the payout equals the expected payout to the rupee. A timeline is right only when every stay in it is. `first.txt` is the first answer; `corrected.txt`, if present, is any answer after a correction or second try, and is scored separately. Raw answers are only read. Amounts written as text (such as "4,80,000") are read but listed as format issues.

## What a perfect score does and does not mean

- Every tool was told the whole history, the plan and which amounts were eligible. The questions leave out stays that cross an anniversary and cases where a bonus or refill could change the answer. So this is guided reading and arithmetic, not the harder job of noticing what is missing.
- "34 of 36" is a plain count of matching readings. Ten of those items are both readers saying that a feature is absent, the two SBI plans share one wording, and the two differences are the same question twice.
- The leak check is a heuristic. It looks for the insurers' example amounts and quotes, and HDFC's p.1 example has no unusual amounts to look for.
- The saved answers can be rescored by anyone. That each session was clean and in the stated order is our own record; the files alone cannot prove it.

## Corrected after the freeze

The policy files are part of the freeze, so they stay as they were scored. Two things found later are kept beside them in [`data/supplement.json`](../data/supplement.json): SBI Pro is sold for 2 or 3 years (the frozen file holds 3, as in the insurer's illustration), and one Care clause had the wrong section number. Neither changes a question, an expected answer or a score.
