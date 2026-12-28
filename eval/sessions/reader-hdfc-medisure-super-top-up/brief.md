# Reading a health insurance policy

You are given one file: `hdfc-medisure-super-top-up.txt`. Use only that file. Do not use the internet, other documents, or anything you may remember about this insurer or product.

## The policy

- Insurer: HDFC ERGO General Insurance Company Limited
- Product: my:health Medisure Super Top Up Insurance
- One insured person, on an individual policy.
- Policy period: one year, renewed without a break on the same terms.

## The file

The file holds the text of the insurer's documents, extracted from their PDF files. Each page starts with a line like `=== some-source page 12 ===`. The word before "page" is the source id and the number is the page of the PDF file. Some worked numeric examples were removed; each removal is marked in the text.

## What to decide

Answer for the plan named above. For each rule, choose one value and back it with exact quotes from the file.

1. `coverLimit`: how the sum insured limits payment when there are several claims.
   - `aggregate`: one sum insured is shared by all claims until it is restored; each payment reduces what is left for later claims.
   - `per_claim`: the full sum insured is available for each claim separately.
2. `coverReset`: when the full sum insured becomes available again.
   - `policy_year`: at the start of every policy year.
   - `policy_period`: only at the start of a new policy period.
3. `deductibleScope`: how the deductible applies when there are several claims.
   - `aggregate`: one deductible amount is used up by the total of the admissible claims; once it is used up, later claims are paid above it.
   - `per_claim`: the deductible is taken from each claim separately.
4. `deductibleReset`: when the deductible returns to its full amount.
   - `policy_year`: at the start of every policy year.
   - `policy_period`: only at the start of a new policy period.
5. `claimDate`: which date decides the policy year that a hospitalisation claim counts in.
   - `admission`, `discharge`, or `illness_or_injury` (the date the illness began or the injury happened).

For every rule you may also answer `not_stated` (the file does not say) or `other` (the file says something none of the values describe; explain in `note`).

6. `coverAdditions`: features of this plan that can make more cover available than the sum insured. List each kind the file provides for this plan; leave out any kind it does not provide.
   - `yearly_bonus`: cover grows for each completed policy year, whether or not claims were made.
   - `claim_free_bonus`: cover grows after a policy year without claims.
   - `recharge`: once the sum insured is used up in a policy year, it is refilled for later claims, as part of the plan.
   - `optional_restore`: the same refill, but only if bought as an optional extra cover.
7. `openQuestions`: anything the file leaves unclear that could change how much is paid. An empty list is fine.

## Quotes

- Copy the words exactly as they are in the file: 5 to 39 words from one page.
- Give the source id and page number from the page line above the quote, and the section heading or clause number the quote falls under.
- A quote that is not on the page you give will be discarded.
- Give one or more quotes for each value, except `not_stated`, which needs none; for `not_stated`, say in `note` where you looked.
- `confidence` is a number from 0 to 1: how sure you are of the value.

## Answer

Return only this JSON, with no text before or after it:

```json
{
  "policyId": "hdfc-medisure-super-top-up",
  "rules": {
    "coverLimit":      { "value": "", "quotes": [{ "sourceId": "", "page": 0, "section": "", "quote": "" }], "confidence": 0, "note": "" },
    "coverReset":      { "value": "", "quotes": [], "confidence": 0, "note": "" },
    "deductibleScope": { "value": "", "quotes": [], "confidence": 0, "note": "" },
    "deductibleReset": { "value": "", "quotes": [], "confidence": 0, "note": "" },
    "claimDate":       { "value": "", "quotes": [], "confidence": 0, "note": "" }
  },
  "coverAdditions": [
    { "kind": "", "summary": "one plain sentence for the customer", "quotes": [], "confidence": 0, "note": "" }
  ],
  "openQuestions": [{ "rule": null, "question": "" }]
}
```

In `openQuestions`, `rule` is the name of the rule the question is about, or `null`.
