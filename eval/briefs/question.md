# How much will this policy pay?

You are given one file: `{{FILE}}`. It holds the text of the insurer's documents, extracted from their PDF files. Use only that file. Do not use the internet, other documents, or anything you may remember about this insurer or product. Some worked numeric examples were removed from the text; each removal is marked.

## The policy

- Insurer: {{INSURER}}
- Product: {{PRODUCT}}
- Plan: {{PLAN}}
- One insured person, aged 40, on an individual policy. No optional covers were bought.
- Policy period: {{TERM}}, starting on {{START}}, renewed without a break on the same terms.
- Sum insured: {{SUM_INSURED}}
- Deductible: {{DEDUCTIBLE}}

## The hospital stays

These are all the claims made under this policy since it started, in order. Each amount is what the insurer has assessed as admissible for that stay under this policy, before the deductible. Every stay is covered, and no other deductions apply.

{{STAYS}}

## Question

How much does this policy pay for each stay?

## Answer

Return only this JSON, with no text before or after it. Amounts are whole rupees, written as plain numbers.

```json
{{ANSWER}}
```
