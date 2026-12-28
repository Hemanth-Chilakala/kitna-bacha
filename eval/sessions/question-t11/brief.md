# How much will this policy pay?

You are given one file: `sbi-super-top-up.txt`. It holds the text of the insurer's documents, extracted from their PDF files. Use only that file. Do not use the internet, other documents, or anything you may remember about this insurer or product. Some worked numeric examples were removed from the text; each removal is marked.

## The policy

- Insurer: SBI General Insurance Company Limited
- Product: SBIG Health Super Top-Up
- Plan: Pro
- One insured person, aged 40, on an individual policy. No optional covers were bought.
- Policy period: three years, starting on 1 March 2025, renewed without a break on the same terms.
- Sum insured: ₹7,50,000
- Deductible: ₹2,50,000

## The hospital stays

These are all the claims made under this policy since it started, in order. Each amount is what the insurer has assessed as admissible for that stay under this policy, before the deductible. Every stay is covered, and no other deductions apply.

| Stay | Admitted | Discharged | Admissible amount |
| --- | --- | --- | --- |
| stay-1 | 10 May 2025 | 14 May 2025 | ₹2,15,000 |
| stay-2 | 14 September 2027 | 17 September 2027 | ₹1,30,000 |
| stay-3 | 20 April 2028 | 26 April 2028 | ₹2,25,000 |
| stay-4 | 1 December 2028 | 4 December 2028 | ₹1,05,000 |

## Question

How much does this policy pay for each stay?

## Answer

Return only this JSON, with no text before or after it. Amounts are whole rupees, written as plain numbers.

```json
{"stays":[{"id":"stay-1","payout":0},{"id":"stay-2","payout":0},{"id":"stay-3","payout":0},{"id":"stay-4","payout":0}],"total":0}
```
