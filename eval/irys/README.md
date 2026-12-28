# Hand test in Irys (about 20 minutes)

The owner runs this by hand in the Irys web app with their own account. Nothing here is automated, and nothing is sent anywhere by our code.

## 1. The document (2 minutes)

Upload one file: the SBIG Health Super Top-Up policy wording, from the insurer's public link:

https://content.sbigeneral.in/uploads/SBIG_Health_Super_Top_Up_PW_26101401_54c69b79fd.pdf

It should be 22 pages. Our copy has SHA-256 `075d04b6e1395ad03788a6b3bc491922be71503d752e976cfdac5b795ace29b6`. On Windows, `Get-FileHash <file>` in PowerShell shows the hash; write on the form whether it matches.

This one document covers both plans the questions ask about: Plus (deductible every policy year) and Pro (deductible over the whole policy period).

**The printed example is present.** Unlike the files for the other evaluations, this upload is the whole PDF, so it includes the insurer's worked example on PDF page 20 (sum insured 5 lakhs, deductible 2 lakhs, four claims in 2021 and 2022) and the notes under it. The questions use other amounts and dates (sum insured ₹7,50,000, deductible ₹2,50,000, claims from 2025), so copying the printed figures does not give the right answers. A tool can still learn the method from the example; read the results with that in mind.

## 2. The questions (15 minutes)

Paste each block from [questions.md](questions.md) exactly as written, in order Q1 to Q6. If the app lets you start a fresh chat on the same document, do so for each question; Q3 and Q4 describe the same stays on different plans, so an answer to one could carry into the other. Do not correct, hint or ask follow-up questions before recording the first answer.

## 3. Recording (as you go)

Fill in [form.md](form.md): copy each answer word for word, including any clauses and pages it cites. If you ask a follow-up, record it and its answer apart from the first answer.

Only then open [expected.md](expected.md) and mark each answer. Expected answers are ours: rule answers from `data/policies`, payouts from `data/referee/referee.py`.

## What this shows and does not show

Six questions on one document, asked once. It shows whether Irys read these clauses and did this arithmetic correctly on this policy on that day. It is not a benchmark and says nothing about Irys in general.
