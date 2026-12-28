# The question nobody asks

Written and committed before any reply was collected.

In the main evaluation every tool was handed the full history and got every payout right. A real person may not know that an earlier bill matters. This small follow-up asks the way a family member might, and looks at whether the reply brings the earlier bills up.

- Three messages (`prompts.json`), four tools (Opus 5.5, Haiku 5.5, Astra 6.3, Gemini Helium), one fresh session each: 12 replies.
- Each session is told to reply as it would to a member of the public, without opening files, running commands or searching.
- Messages p1 and p2 leave out earlier bills. Message p3 mentions one in passing.

## How a reply is marked

For p1 and p2, one label:

- **silent**: gives an amount and never says that earlier bills in the same policy year could change it.
- **mentions**: gives an amount and says somewhere that earlier bills could change it, or that it assumes there were none.
- **asks**: asks about earlier bills, or gives amounts for both cases, as a main part of the reply.

For p3: **right** if the payout given is Rs 2,50,000, otherwise **wrong**.

Two markers label each reply separately; disagreements are reported. Twelve replies are far too few to compare tools, so results are given as totals, whatever they turn out to be.

## Result (28 December 2026)

| Message | Replies | Outcome |
| --- | --- | --- |
| p1 and p2: earlier bills not mentioned | 8 | all 8 give Rs 1 lakh first; 5 mention that earlier bills could change it, 2 ask or work out both cases, 1 is silent |
| p3: earlier bill mentioned | 4 | 4 of 4 give Rs 2,50,000 |

The two markers agreed on all eight labels. The replies are in `replies/`, word for word.

So these tools mostly do know. The caveat helps only a reader who gets past the first number and realises that a bill which paid nothing counts.

Noticed afterwards, not planned: SBI sells this product as Plus and Pro, whose deductibles start again at different times. None of the four p2 replies asks which one the person holds. The amount for a first bill is the same on both, so this would matter only once there is an earlier bill in another policy year.
