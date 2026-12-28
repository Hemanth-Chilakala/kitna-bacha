# knowledge

What we know about each policy lives on a blackboard from [`@iqidis/blackboard-mcp`](https://www.npmjs.com/package/@iqidis/blackboard-mcp) 0.2.4 (MIT). This package starts the real server as a child process, talks to it over MCP on stdio, and keeps the board's files in a folder you choose (`--store`). Policy rules for the engine are exported from the board, not typed in by hand.

## Commands

```
node packages/knowledge/src/cli.ts ingest    --store DIR --input FILE --output READER.json
node packages/knowledge/src/cli.ts challenge --store DIR --input FILE --output CHALLENGER.json [--independent]
node packages/knowledge/src/cli.ts resolve   --store DIR --input FILE --policy ID --reading RESOLUTION.json
node packages/knowledge/src/cli.ts export    --store DIR --policy ID --out RULES.json
node packages/knowledge/src/cli.ts compare   --export RULES.json
node packages/knowledge/src/cli.ts results   --store DIR --policy ID --scenarios FILE [FILE...]
node packages/knowledge/src/cli.ts revise    --store DIR --input FILE --policy ID --reading REVISION.json --scenarios FILE [--verify]
node packages/knowledge/src/cli.ts status    --store DIR --policy ID
node packages/knowledge/src/cli.ts html      --store DIR --policy ID --out FILE.html
```

`challenge` takes a challenger's answer (it saw the first reading and gives a verdict per rule) or, with `--independent`, a second reader's answer in the reader shape. Agreement or conflict is worked out from the values either way; a challenger's own verdict is only reported. `--input` is the text the reader was given (see `eval/inputs`). `--base FILE` replaces `data/policies/<id>.json` as the policy the rules belong to. Tests: `npx vitest run packages/knowledge`.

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
| A resolution | `analysis` with its own verified quotes | `supersedes_entries` → both readings, `addresses_signals` → the conflict |
| An open question | `gap` | `opens_questions` → a signal |
| A scenario result | `calculation`, tags `kb:result scenario digest uses:<item>` | `supports_entries` → the readings it used |
| A revision | `analysis` | `supersedes_entries` → the old reading; each result that used it gets a high `convergence_gap` signal ("stale") until a rerun `supersedes_entries` it and `addresses_signals` the signal |

Each source text is registered once with `bb_add_document`, named with a hash of its text, and marked read. Each step ends with `bb_iterate` (never expiring signals) and `bb_snapshot`.

## Gates

- **ingest** discards every quote not found, word for word, on the stated page of the text the reader was given (same matching as `data/check.py`). A reading left with no quote gets a high `source_gap` signal.
- **export** refuses while `bb_convergence` reports blockers (critical signals, disputed entries), while any item has no reading, an open conflict, disputed or disagreeing readings, or a quotable value with no verified quote, while a value cannot be expressed in `PolicyConfig`, and, by default, until a second reader has challenged. Otherwise it writes the rule part of a `PolicyConfig` (`termYears` comes from the configuration the reader was told about) and, for every item, the ids of the readings and quotes behind it.
- **compare** reports, rule by rule, whether an export and `data/policies/<id>.json` give the same value, which pages each cites and whether they share a quote. It changes neither side.
- **revise** writes the new reading, finds the results whose `supports_entries` point at the old one, marks only those stale, reruns only them, and prints what it rechecked, what it left alone, counts and times. `--verify` also reruns the ones left alone and reports any that would have changed.

Which readings a result used comes from the engine's trace (`src/deps.ts`), with two additions the trace leaves implicit: a deductible carried into a new policy year depends on `deductibleReset`, and a payout limited by cover depends on every cover addition. `test/deps.test.ts` checks against all referee cases and evaluation timelines that no change to a reading can alter a result that is not marked as using it.

## What the blackboard package could not do, or did differently

Seen in its source (`src/logic.ts`, `src/index.ts`) and confirmed by running it:

- Relationships are set only when the newer entry is created, and point from it to older ones. There is no "depends on" relationship, so a result points at the readings it used with `supports_entries`, which also raises those readings' board confidence by 0.05 each. We keep the reader's own confidence in a `conf:` tag and never read the board's.
- `contradicts_entries` marks only the older entry as disputed and lowers its confidence by 0.15; the new entry stays active. The README says both become disputed.
- Nothing un-disputes an entry; only `supersedes_entries` clears a dispute. So a resolution supersedes both readings.
- There is no stale or invalid status, so stale results are marked with signals.
- `bb_get_state` returns only open signals, and no tool returns closed signals or document text.
- `bb_iterate` expires low and medium signals older than three iterations unless `expire_stale` is false; we always pass false.
- Entry ids come from one counter per server process, so ids on one board can skip numbers. They are unique within a board.
- Tags, label and content cannot be changed after an entry is written; machine-readable fields therefore go into tags at creation.
