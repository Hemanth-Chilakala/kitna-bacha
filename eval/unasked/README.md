# The question nobody asks

The questions and the marking rules below were written and committed before any reply was collected. The result was added afterwards.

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

The plan was for two markers to label each reply separately, with disagreements reported. Twelve replies are far too few to compare tools, so results are given as totals, whatever they turn out to be.

## Result (28 December 2026)

| Message | Replies | Outcome |
| --- | --- | --- |
| p1 and p2: earlier bills not mentioned | 8 | in all 8 the first payout given for the super top-up is Rs 1 lakh; 5 mention that earlier bills could change it, 2 ask or work out both cases, 1 is silent |
| p3: earlier bill mentioned | 4 | 4 of 4 give Rs 2,50,000 |

The first marker was the project lead, the second Astra 6.3 with the tool names hidden. They agreed on all eight p1 and p2 labels. Astra also wrote two of those replies. Only the lead marked p3. In p3 the person never says the March bill was accepted as eligible, so Rs 2,50,000 is right on the condition that it was. The replies are in `replies/`, word for word.

So these tools mostly do know. Our reading, which this does not test: the caveat helps only a reader who gets past the first number and realises that a bill which paid nothing counts.

Noticed afterwards, not planned: SBI sells this product as Plus and Pro, whose deductibles start again at different times. None of the four p2 replies asks which one the person holds. The amount for a first bill is the same on both, so this would matter only once there is an earlier bill in another policy year.
