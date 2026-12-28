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
| `questions/check.ts` | Compares the referee with the engine and refuses any question without one defensible answer |
| `briefs/*.md` | Reader, challenger and question briefs; `briefs/render.ts` writes one brief per session to `sessions/` |
| `freeze.ts` | Writes `FROZEN.json`: hashes of rules, briefs, sessions, inputs, questions, expected answers and the scorer, with the time |
| `score.ts` | Refuses if any frozen hash changed; scores exact payout per stay and whole timelines, first answers apart from corrected ones |
| `dryrun.ts` | The board on the real inputs with no model: the policy file plays both readers |
| `irys/` | A 20-minute hand test for the owner's Irys account |

## What was cut

Worked numeric examples of how a claim is paid, by page and heading: HDFC sales literature p.1 ("For Example") and p.3 (ILLUSTRATION); Care p.29 (Plan B sub-limit example and Illustration I, cases 1 to 3) and p.30 (Illustration II); SBI p.20 (Illustration: Application of Deductible, in two places because the text extraction splits it). Kept: rule sentences next to the examples (Care 6.1.6 (i) and (ii); SBI notes 1 to 3 on p.20, which state the rules in words and contain no amounts), option tables, premium tables and Care's premium illustrations (Annexure VI). Two quotes in `data/policies` sit inside cut text and cannot be found by any reader: HDFC `deductibleScope` (sales literature p.3) and Care `recharge` (p.29). Both rules keep another quote that readers can see.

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

Then, in this order: `node eval/freeze.ts` once; run the sessions in `sessions/sessions.json`, each in a clean session with only its brief and the files under `needs`, saving each answer word for word under `saveAs`; put readers on the board with `knowledge ingest`, `challenge`, `resolve` and `export`, and compare with `knowledge compare`; score the timeline answers with `node eval/score.ts`.

## Scoring

A stay is right only when the payout equals the expected payout to the rupee. A timeline is right only when every stay in it is. `first.txt` is the first answer; `corrected.txt`, if present, is any answer after a correction or second try, and is scored separately. Raw answers are only read. Amounts written as text (such as "4,80,000") are read but listed as format issues.
