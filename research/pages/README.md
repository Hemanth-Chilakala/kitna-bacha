# Result: what public pages tell a super top-up holder

28 December 2026. The method was committed first: [PROTOCOL.md](PROTOCOL.md). Every page, mark and quote is in [marks.json](marks.json); the search lists are in [searches.json](searches.json) and what was left out, with reasons, in [sample.json](sample.json).

| 23 guides, one per site | Yes |
| --- | --- |
| G1 has an example with two or more bills | 14 |
| G3 says or shows that bills below the deductible add up towards it | 12 |
| G2 shows an earlier bill getting nothing and a later one being paid | **4** |
| G6 tells the reader to keep, add up or report such bills | **5** |
| G4 names the policy year or period the deductible covers | 20 (2 mention it starting again or resetting) |
| G5 says this can differ between plans, or run for more than a year | **1** |

| 4 calculators (2 found, 2 linked from one of them) | Yes |
| --- | --- |
| C1 shows a claim payout | 2 |
| C2 has a place for earlier bills | **0** |
| C3 shows the deductible left | 0 |
| C4 asks for dates | 0 |

**In one line:** about half the guides explain that bills add up; few carry that to the earlier bill that paid nothing, and no calculator we could open asks for it.

## The two markers disagreed on something important

They gave the same mark on 140 of 154 decisions. Nine of the 14 differences are one question, G3. The first marker wanted words about a bill that was below the deductible or paid nothing, and found 3 pages. The second also accepted pages that say or show smaller bills adding up, and found 12. The lead read the quotes and used the wider reading, **which makes our own argument weaker**, because several of those pages do show it. Both marks are kept in `marks.json`.

## Limits

- One day's results from one US-based search tool. An earlier attempt with public search engines from our server was refused or returned unusable lists and was not used.
- 9 of 32 guide sites are missing: they refused automated visits, had moved, needed a login or were not in English. Two pages titled as a top-up premium calculator (ICICI Lombard) could not be opened.
- Four calculators are very few. Another 20 addresses had quote forms that ask for a name or phone number; those were not used.
- Most pages were read as saved text. Pictures and content that loads on a click were not read.
- Both markers are AI tools (Claude Opus 5.5, then GPT-6.3 Astra without the first marks). The lead searched all 23 texts for missed wording and settled the differences.
- A page that leaves this out may not have been written to answer it. We did not check the pages against the policies, and we do not rank them.
