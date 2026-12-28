# How much will this policy pay?

You are given one file: `hdfc-medisure-super-top-up.txt`. It holds the text of the insurer's documents, extracted from their PDF files. Use only that file. Do not use the internet, other documents, or anything you may remember about this insurer or product. Some worked numeric examples were removed from the text; each removal is marked.

## The policy

- Insurer: HDFC ERGO General Insurance Company Limited
- Product: my:health Medisure Super Top Up Insurance
- One insured person, aged 40, on an individual policy. No optional covers were bought.
- Policy period: one year, starting on 1 July 2025, renewed without a break on the same terms.
- Sum insured: ₹6,00,000
- Deductible: ₹4,00,000

## The hospital stays

These are all the claims made under this policy since it started, in order. Each amount is what the insurer has assessed as admissible for that stay under this policy, before the deductible. Every stay is covered, and no other deductions apply.

| Stay | Admitted | Discharged | Admissible amount |
| --- | --- | --- | --- |
| stay-1 | 1 August 2025 | 9 August 2025 | ₹9,30,000 |
| stay-2 | 12 December 2025 | 16 December 2025 | ₹1,85,000 |
| stay-3 | 3 March 2026 | 5 March 2026 | ₹45,000 |
| stay-4 | 8 August 2026 | 15 August 2026 | ₹5,60,000 |

## Question

How much does this policy pay for each stay?

## Answer

Return only this JSON, with no text before or after it. Amounts are whole rupees, written as plain numbers.

```json
{"stays":[{"id":"stay-1","payout":0},{"id":"stay-2","payout":0},{"id":"stay-3","payout":0},{"id":"stay-4","payout":0}],"total":0}
```
