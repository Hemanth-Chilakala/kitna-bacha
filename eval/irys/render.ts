/**
 * Writes the questions and expected answers for the hand test in Irys:
 * eval/irys/questions.md and eval/irys/expected.md.
 *
 * node eval/irys/render.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { formatRupees } from "@kitna-bacha/engine";
import type { Scenario } from "@kitna-bacha/engine";
import { repo } from "../frozen.ts";

const readJson = (p: string) => JSON.parse(readFileSync(join(repo, p), "utf8"));
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const longDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m! - 1]} ${y}`;
};
const questions = new Map<string, { scenario: Scenario }>(readJson("eval/questions/timelines.json").questions.map((q: { id: string }) => [q.id, q]));
const expected = new Map<string, { stays: { id: string; payout: number }[]; total: number }>(readJson("eval/questions/expected.json").answers.map((a: { id: string }) => [a.id, a]));
const PLAN = { "sbi-super-top-up-plus": "Plus", "sbi-super-top-up-pro": "Pro" } as Record<string, string>;

function timeline(n: number, id: string): { q: string; a: string } {
  const { scenario: s } = questions.get(id)!;
  const e = expected.get(id)!;
  const q = [
    `### Q${n}`,
    "",
    "```text",
    `Use only the uploaded SBIG Health Super Top-Up policy wording. Take the ${PLAN[s.policyId]} plan, bought by one person aged 40 on an individual policy with no optional covers, for a policy period of three years starting on ${longDate(s.start)}, renewed without a break on the same terms. Sum insured ${formatRupees(s.sumInsured)}, deductible ${formatRupees(s.deductible)}.`,
    "",
    "These are all the claims made under the policy since it started. Each amount is what the insurer has assessed as admissible for that stay, before the deductible. Every stay is covered and no other deductions apply.",
    "",
    ...s.stays.map((x) => `${x.id}: admitted ${longDate(x.admission)}, discharged ${longDate(x.discharge!)}, admissible amount ${formatRupees(x.eligible)}`),
    "",
    "How much does the policy pay for each stay? Give each amount in rupees, and the clauses and pages you relied on.",
    "```",
  ].join("\n");
  const a = `| Q${n} | timeline ${id} | ${e.stays.map((x) => `${x.id} ${formatRupees(x.payout)}`).join(", ")} (total ${formatRupees(e.total)}) |`;
  return { q, a };
}

const rule = (n: number, plan: string) => ({
  q: [
    `### Q${n}`,
    "",
    "```text",
    `Use only the uploaded SBIG Health Super Top-Up policy wording. For the ${plan} plan bought for a policy period of three years: when does the deductible return to its full amount - at the start of every policy year, or only at the start of a new policy period? Quote the clause and give its page.`,
    "```",
  ].join("\n"),
});

const items = [
  { ...rule(1, "Plus"), a: "| Q1 | rule, Plus | every policy year. Section 2, 15) Deductible (i), PDF p.2: \"Deductible applicable under this Policy for Plus plan is Annual Aggregate Deductible.\" Also Section 7 note 2, PDF p.20. |" },
  { ...rule(2, "Pro"), a: "| Q2 | rule, Pro | only at the start of a new policy period. Section 2, 15) Deductible (ii), PDF p.2: \"Deductible applicable under this Policy for Pro plan is Long Term Aggregate Deductible.\" Also Section 7, PDF p.19 and note 2, PDF p.20. |" },
  timeline(3, "t08"),
  timeline(4, "t10"),
  timeline(5, "t11"),
  timeline(6, "t12"),
];

export const irysQuestions = () =>
  ["# Questions to paste into Irys", "", "Paste each block as it is. Start a fresh chat on the same document for each question if the app allows it. Written by eval/irys/render.ts.", "", ...items.map((i) => i.q + "\n")].join("\n");

export const irysExpected = () =>
  [
    "# Expected answers",
    "",
    "Open this only after every answer is recorded on the form. Rule answers are from data/policies; payouts are from data/referee/referee.py (eval/questions/expected.json). They are our answers, not the insurer's. Written by eval/irys/render.ts.",
    "",
    "| Question | What | Expected |",
    "| --- | --- | --- |",
    ...items.map((i) => i.a),
    "",
  ].join("\n");

if (import.meta.main) {
  writeFileSync(join(repo, "eval/irys/questions.md"), irysQuestions());
  writeFileSync(join(repo, "eval/irys/expected.md"), irysExpected());
  console.log("wrote eval/irys/questions.md and eval/irys/expected.md");
}
