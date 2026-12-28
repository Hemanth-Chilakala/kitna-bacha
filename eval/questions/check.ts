/**
 * Checks the timeline questions: compares the referee's expected answers with
 * the engine, and refuses any question without one defensible answer
 * (cannot_say, a non-empty mayAdd, a referee caveat, a stay crossing an
 * anniversary, or an amount printed in an insurer example).
 *
 * node eval/questions/check.ts
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { policyYearOf, simulate } from "@kitna-bacha/engine";
import type { PolicyConfig, Scenario } from "@kitna-bacha/engine";
import { amounts } from "../inputs/leak.ts";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const readJson = (p: string) => JSON.parse(readFileSync(join(repo, p), "utf8"));

function strings(v: unknown): string[] {
  if (typeof v === "string") return [v];
  if (Array.isArray(v)) return v.flatMap(strings);
  if (v && typeof v === "object") return Object.values(v).flatMap(strings);
  return [];
}

export function checkQuestions(): string[] {
  const problems: string[] = [];
  const questions: { id: string; scenario: Scenario }[] = readJson("eval/questions/timelines.json").questions;
  const expected = new Map<string, { stays: { id: string; status: string; payout: number | null; sensitiveTo: string[] }[]; total: number | null }>(
    readJson("eval/questions/expected.json").answers.map((a: { id: string }) => [a.id, a]),
  );
  for (const { id, scenario } of questions) {
    const policy: PolicyConfig = readJson(`data/policies/${scenario.policyId}.json`);
    const printed = new Set(readJson(`data/examples/${scenario.policyId}.json`).examples.flatMap((e: object) => strings([(e as any).printedInputs, (e as any).printedOutputs]).flatMap((s) => amounts(s).map((a) => a.value))));
    for (const v of [scenario.sumInsured, scenario.deductible, ...scenario.stays.map((s) => s.eligible)]) {
      if (printed.has(v)) problems.push(`${id}: ${v} is printed in an insurer example`);
    }
    for (const s of scenario.stays) {
      if (s.discharge && policyYearOf(scenario.start, s.discharge) !== policyYearOf(scenario.start, s.admission)) problems.push(`${id}/${s.id}: crosses an anniversary`);
    }
    const result = simulate(policy, scenario);
    const want = expected.get(id);
    if (!want) {
      problems.push(`${id}: no expected answer; run eval/questions/referee_run.py`);
      continue;
    }
    result.stays.forEach((r, i) => {
      const w = want.stays[i];
      if (!w || w.id !== r.stayId) return void problems.push(`${id}: stay order differs at ${i}`);
      if (r.status === "cannot_say") problems.push(`${id}/${r.stayId}: engine says cannot_say`);
      if (r.mayAdd.length > 0) problems.push(`${id}/${r.stayId}: mayAdd ${r.mayAdd.map((a) => a.kind).join(", ")}`);
      if (w.sensitiveTo.length > 0) problems.push(`${id}/${r.stayId}: referee caveats ${w.sensitiveTo.join(", ")}`);
      if (r.payout !== w.payout || r.status !== w.status) problems.push(`${id}/${r.stayId}: engine ${r.status} ${r.payout}, referee ${w.status} ${w.payout}`);
    });
    if (result.totalPayout !== want.total) problems.push(`${id}: engine total ${result.totalPayout}, referee ${want.total}`);
  }
  return problems;
}

if (import.meta.main) {
  const problems = checkQuestions();
  for (const p of problems) console.log(`PROBLEM ${p}`);
  console.log(problems.length ? `${problems.length} problems` : "questions ok: engine equals referee on every stay; one defensible answer each");
  process.exitCode = problems.length ? 1 : 0;
}
