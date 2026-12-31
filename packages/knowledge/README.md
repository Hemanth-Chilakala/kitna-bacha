# knowledge

Two independent readings of each policy are reconciled on a blackboard from [`@iqidis/blackboard-mcp`](https://www.npmjs.com/package/@iqidis/blackboard-mcp) 0.2.4 (MIT). This package starts the real server as a child process, talks to it over MCP on stdio, and keeps the board's files in a folder you choose (`--store`). The app reads its rules from `data/policies`; the reviewed values exported from the board are kept in `exports/`, and a test compares them with those files on every run.

## Commands

```
node packages/knowledge/src/cli.ts ingest    --store DIR --input FILE --output READER.json
node packages/knowledge/src/cli.ts challenge --store DIR --input FILE --output CHALLENGER.json [--independent]
node packages/knowledge/src/cli.ts resolve   --store DIR --input FILE --policy ID --reading RESOLUTION.json
node packages/knowledge/src/cli.ts questions --store DIR --output READER.json --reader NAME
node packages/knowledge/src/cli.ts export    --store DIR --policy ID --out RULES.json
node packages/knowledge/src/cli.ts compare   --export RULES.json
node packages/knowledge/src/cli.ts results   --store DIR --policy ID --scenarios FILE [FILE...]
node packages/knowledge/src/cli.ts revise    --store DIR --input FILE --policy ID --reading REVISION.json --scenarios FILE [--verify]
node packages/knowledge/src/cli.ts status    --store DIR --policy ID
node packages/knowledge/src/cli.ts html      --store DIR --policy ID --out FILE.html
```

`challenge` takes a challenger's answer (it saw the first reading and gives a verdict per rule) or, with `--independent`, a second reader's answer in the reader shape. Agreement or conflict is worked out from the values either way; a challenger's own verdict is only reported. `questions` adds the open questions of a reader already on the board, for boards made before `challenge` recorded them. `--input` is the text the reader was given (see `eval/inputs`). `--base FILE` replaces `data/policies/<id>.json` as the policy the rules belong to. Tests: `npx vitest run packages/knowledge`.

## What a reader records

A reader decides nine items for one configuration: the five `RuleKey` rules and whether each of the four cover-addition kinds exists. The JSON shape is in `eval/briefs/reader.md`; `src/format.ts` checks it.

| Item | Values |
| --- | --- |
| `coverLimit` | `aggregate`, `per_claim` |
| `coverReset` | `policy_year`, `policy_period` |
| `deductibleScope` | `aggregate`, `per_claim` |
| `deductibleReset` | `policy_year`, `policy_period` |
| `claimDate` | `admission`, `discharge`, `illness_or_injury` |
| `addition:<kind>` | `present` (with quotes and a summary), `absent` (not listed) |

Every rule may also be `not_stated` or `other`. Each value except `not_stated` and `absent` needs quotes: source id, PDF page, section, and 5 to 39 words copied exactly. Confidence is 0 to 1.

## How it maps to the board

| What | Board entry | Relationship |
| --- | --- | --- |
| A reading of one item | `analysis`, tags `kb:reading item:<item> value:<v> reader:<name> round:<r> conf:<c>` | |
| A quote | `observation` with `source` (document, section, evidence), tags `kb:quote item source page` | `supports_entries` → the reading |
| A second reader who agrees | `analysis` | `supports_entries` → the first reading |
| A second reader who disagrees | `analysis` and a critical `contradiction_resolution` signal | `contradicts_entries` → the first reading |
| A resolution | `analysis` | `supersedes_entries` → the readings it replaces, `addresses_signals` → the conflict, if one is open |
| An open question, from either reader | `gap` | `opens_questions` → a signal |
| A scenario result | `calculation`, tags `kb:result scenario digest uses:<item>` | `supports_entries` → the readings it used |
| A revision | `analysis` | `supersedes_entries` → the old reading; each result that used it gets a high `convergence_gap` signal ("stale") until a rerun `supersedes_entries` it and `addresses_signals` the signal |

Each source text is registered once with `bb_add_document`, named with a hash of its text, and marked read. Each step ends with `bb_iterate` (never expiring signals) and `bb_snapshot`.

## Gates

- **ingest** discards every quote not found, word for word, on the stated page of the text the reader was given (same matching as `data/check.py`). A reading left with no quote gets a high `source_gap` signal.
- **resolve** closes an open conflict on one item, or replaces an earlier resolution of that item (it supersedes it and closes nothing). Every quote it gives must be on its stated page, or nothing is written. A resolution to a quotable value needs at least one quote; a resolution to `not_stated` or `absent` needs none, but must say why in `note`.
- **export** refuses while `bb_convergence` reports blockers (critical signals, disputed entries), while any item has no reading, an open conflict, disputed or disagreeing readings, or a quotable value with no verified quote, while a value cannot be expressed in `PolicyConfig`, and, by default, until a second reader has challenged. Otherwise it writes the rule part of a `PolicyConfig` (`termYears` comes from the configuration the reader was told about), the ids of the readings and quotes behind every item, and every open question still on the board, from either reader. Open questions do not block the export, so they are listed instead of hidden.
- **compare** reports, row by row, an export against `data/policies/<id>.json`, with the pages each cites and whether they share a quote. It changes neither side. Of the ten rows per configuration, six are real comparisons: `deductibleReset`, `claimDate` (the board's value against the one implied by the policy file) and the four additions. `coverLimit`, `coverReset` and `deductibleScope` are marked FIXED: the export gate lets only one value through and `PolicyConfig` allows only that value, so they match by construction. `termYears` is marked CARRIED: it comes from the configuration, not from a reader. Across the four exports that is 24 compared rows, all the same, and 16 not compared.
- **revise** refuses, before writing anything, unless a scenario is given for every result recorded on the board. It then writes the new reading, finds the results whose `supports_entries` point at the old one, marks only those stale, reruns only them, and prints what it rechecked, what it left alone, counts and times. `--verify` also reruns the ones left alone and counts only the comparisons it made.

Which readings a result used comes from the engine's trace (`src/deps.ts`). The trace names `deductibleReset` when a deductible carries into a new policy year, so the one rule added is this: a payout limited by cover depends on every cover addition, because each decides whether the payout is marked as a base calculation that additional cover may raise. A result with any `cannot_say` stay depends on everything. `test/deps.test.ts` checks against all referee cases and evaluation timelines that no change to a reading can alter a result that is not marked as using it. A result's digest covers each stay's status, policy year and term, deductible before, used and after, cover before and after, payout, amount not paid and `mayAdd` kinds, and the total.

## What the blackboard package could not do, or did differently

Seen in its source (`src/logic.ts`, `src/index.ts`, `src/render/`) and confirmed by running 0.2.4:

- Relationships are set only when the newer entry is created, and point from it to older ones. There is no "depends on" relationship, so a result points at the readings it used with `supports_entries`, which also raises those readings' board confidence by 0.05 each. We keep the reader's own confidence in a `conf:` tag and never read the board's.
- `contradicts_entries` marks only the older entry as disputed and lowers its confidence by 0.15; the new entry stays active. The package's `SETUP.md` (line 111) says both become disputed.
- Nothing un-disputes an entry; only `supersedes_entries` clears a dispute. So a resolution supersedes both readings.
- There is no stale or invalid status, so stale results are marked with signals.
- `bb_get_state`, `bb_convergence` and `bb_synthesis` return only open signals, and `bb_get_state` returns documents without their text. Closed signals can still be seen: `bb_iterate` returns the ones it has just expired, and `bb_diagram` and `bb_export` draw every signal, open or closed. Document text can be searched with `bb_search`, which returns snippets around each match. No tool returns a whole document's text or a list of closed signals as data.
- `bb_iterate` expires low and medium signals older than three iterations unless `expire_stale` is false; we always pass false.
- Entry ids come from one counter per server process, so ids on one board can skip numbers. They are unique within a board.
- Tags, label and content cannot be changed after an entry is written; machine-readable fields therefore go into tags at creation.
