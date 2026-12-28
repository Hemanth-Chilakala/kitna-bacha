/**
 * Dry run of the board on the real reader inputs, with no model: the policy
 * file itself plays both readers. It shows which policy-file quotes survive
 * the page check, that export reproduces the policy file, and what a revision
 * reruns. Board state goes to STORE (outside the repository).
 *
 * node eval/dryrun.ts [STORE]   (default: a new temporary folder; an existing
 *                               folder must be empty, and is never deleted)
 */
import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PolicyConfig, RuleKey } from "@kitna-bacha/engine";
import { Board } from "../packages/knowledge/src/board.ts";
import { RULES } from "../packages/knowledge/src/format.ts";
import type { ReaderOutput } from "../packages/knowledge/src/format.ts";
import { challenge, compareRules, exportRules, ingest, recordResults, revise } from "../packages/knowledge/src/knowledge.ts";
import type { NamedScenario } from "../packages/knowledge/src/knowledge.ts";
import { parseInput } from "../packages/knowledge/src/text.ts";
import { inputFor, POLICY_IDS } from "./briefs/render.ts";
import { inputsDir, repo } from "./frozen.ts";

const store = process.argv[2] ?? mkdtempSync(join(tmpdir(), "kb-dryrun-"));
if (existsSync(store) && readdirSync(store).length > 0) {
  console.error(`Refused: ${store} is not empty. Give an empty or new folder, or none for a temporary one.`);
  process.exit(1);
}
const readJson = (p: string) => JSON.parse(readFileSync(join(repo, p), "utf8"));

function asReader(p: PolicyConfig, name: string, challenger: boolean): ReaderOutput {
  const value = (rule: RuleKey): string => {
    switch (rule) {
      case "coverLimit": return "aggregate";
      case "coverReset": return p.coverReset;
      case "deductibleScope": return p.deductibleScope;
      case "deductibleReset": return p.deductibleReset === "policy_term" ? "policy_period" : "policy_year";
      case "claimDate": return p.clauses.claimDate.length ? "admission" : "not_stated";
    }
  };
  const rules = Object.fromEntries(
    RULES.map((r) => [r, { value: value(r), quotes: p.clauses[r], confidence: 0.9, ...(challenger ? { verdict: "agree", reason: "Same file." } : {}) }]),
  ) as ReaderOutput["rules"];
  return { policyId: p.id, reader: name, rules, coverAdditions: p.coverAdditions.map((a) => ({ kind: a.kind, summary: a.summary, quotes: a.clauses, confidence: 0.9 })), openQuestions: [] };
}

const board = await Board.open(store);
const scenarios: NamedScenario[] = [...readJson("eval/questions/timelines.json").questions, ...readJson("data/referee/cases.json").cases];
try {
  for (const id of POLICY_IDS) {
    const base: PolicyConfig = readJson(`data/policies/${id}.json`);
    const pages = parseInput(readFileSync(join(inputsDir, inputFor(base)), "utf8"));
    const ing = await ingest(board, pages, asReader(base, "policy-file-a", false), "policy-file-a", base);
    const rejected = ing.quotes.filter((q) => !q.ok);
    await challenge(board, pages, asReader(base, "policy-file-b", true), "policy-file-b", base);
    const exp = await exportRules(board, base);
    console.log(`\n${id}: board ${ing.board}; quotes ${ing.quotes.length - rejected.length} accepted, ${rejected.length} rejected`);
    for (const q of rejected) console.log(`  rejected ${q.item} ${q.quote.sourceId} p.${q.quote.page}: ${q.reason}`);
    if (!exp.ok) {
      console.log(`  export refused: ${exp.problems.join("; ")}`);
      continue;
    }
    const rows = compareRules(exp.rules, base);
    console.log(`  export vs policy file: ${rows.filter((r) => r.same).length} same, ${rows.filter((r) => !r.same).length} different`);
    for (const r of rows.filter((r) => r.dataPages.join() !== r.exportPages.join())) console.log(`  ${r.item}: pages data [${r.dataPages.join(", ")}] export [${r.exportPages.join(", ")}]`);
    const mine = scenarios.filter((s) => s.scenario.policyId === id);
    const rec = await recordResults(board, base, mine);
    console.log(`  recorded ${rec.recorded.length} scenario results`);
  }

  const base: PolicyConfig = readJson("data/policies/sbi-super-top-up-pro.json");
  const pages = parseInput(readFileSync(join(inputsDir, inputFor(base)), "utf8"));
  const mine = scenarios.filter((s) => s.scenario.policyId === base.id);
  const rep = await revise(
    board,
    pages,
    base,
    {
      item: "deductibleReset",
      value: "policy_year",
      by: "dry-run",
      note: "A deliberately wrong reading (the Plus clause applied to Pro), to show what a revision reruns.",
      quotes: [{ sourceId: "sbi-super-top-up", page: 2, section: "Section 2, 15) Deductible (i)", quote: "Deductible applicable under this Policy for Plus plan is Annual Aggregate Deductible." }],
    },
    mine,
    { verify: true },
  );
  console.log(`\nMUTATION TEST, not a reading: the Plus deductible clause was put on the Pro board on purpose, to show what a revision reruns.`);
  console.log(`revise ${base.id} ${rep.item}: "${rep.from}" -> "${rep.to}"`);
  console.log(`  rechecked ${rep.rechecked.length} of ${rep.rechecked.length + rep.leftAlone.length}: ${rep.rechecked.map((r) => `${r.scenario}${r.changed ? " (changed)" : ""}`).join(", ")}`);
  console.log(`  left alone ${rep.leftAlone.length}: ${rep.leftAlone.join(", ")}`);
  console.log(`  verify: ${rep.verified!.mismatches.length} of the ${rep.verified!.checked} left alone would change`);
  console.log(`  times: find dependents ${rep.ms.lookup.toFixed(1)} ms, mark stale ${rep.ms.stale.toFixed(1)} ms, engine ${rep.ms.engine.toFixed(2)} ms, write ${rep.ms.write.toFixed(1)} ms, total ${rep.ms.total.toFixed(1)} ms`);
  console.log(`\n${board.calls} board tool calls; store ${store}`);
} finally {
  await board.close();
}
