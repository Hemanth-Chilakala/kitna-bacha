/**
 * Writes one brief per model session to eval/sessions/<id>/brief.md and the
 * list of sessions, with the files each one needs, to eval/sessions/sessions.json.
 *
 * node eval/briefs/render.ts
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { formatRupees } from "@kitna-bacha/engine";
import type { PolicyConfig, Scenario } from "@kitna-bacha/engine";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const read = (p: string) => readFileSync(join(repo, p), "utf8");
const readJson = (p: string) => JSON.parse(read(p));

export const POLICY_IDS = ["hdfc-medisure-super-top-up", "care-supreme-enhance-plan-a", "sbi-super-top-up-plus", "sbi-super-top-up-pro"];
const NUMBER = ["", "one year", "two years", "three years"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const cuts = readJson("eval/inputs/cuts.json");
const manifest = readJson("eval/inputs/manifest.json");
export const inputFor = (p: PolicyConfig): string =>
  Object.entries(cuts.files as Record<string, string[]>).find(([, ids]) => ids.includes(p.sources[0]!.id))![0];

const longDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m! - 1]} ${y}`;
};

function fill(template: string, values: Record<string, string>): string {
  let out = template;
  if (values.PLAN === "") out = out.replace(/^- Plan: \{\{PLAN\}\}\n/m, "");
  out = out.replace(/\{\{([A-Z_]+)\}\}/g, (_, k: string) => {
    if (!(k in values)) throw new Error(`No value for {{${k}}}`);
    return values[k]!;
  });
  return out;
}

function policyValues(p: PolicyConfig): Record<string, string> {
  return { FILE: inputFor(p), INSURER: p.insurer, PRODUCT: p.product, PLAN: p.plan ?? "", TERM: NUMBER[p.termYears]!, POLICY_ID: p.id };
}

export function stayTable(s: Scenario): string {
  const rows = s.stays.map((x) => `| ${x.id} | ${longDate(x.admission)} | ${x.discharge ? longDate(x.discharge) : "-"} | ${formatRupees(x.eligible)} |`);
  return ["| Stay | Admitted | Discharged | Admissible amount |", "| --- | --- | --- | --- |", ...rows].join("\n");
}

export function answerShape(s: Scenario): string {
  return JSON.stringify({ stays: s.stays.map((x) => ({ id: x.id, payout: 0 })), total: 0 });
}

export interface Session {
  id: string;
  role: "reader" | "challenger" | "question";
  policyId: string;
  brief: string;
  /** Files to put in the session, besides the brief. */
  needs: { name: string; from: string; sha256?: string }[];
  /** Where the answer is saved, word for word. */
  saveAs: string;
}

export function render(): { sessions: Session[]; briefs: Record<string, string> } {
  const sessions: Session[] = [];
  const briefs: Record<string, string> = {};
  const add = (s: Session, text: string) => {
    sessions.push(s);
    briefs[s.id] = text;
  };
  const input = (p: PolicyConfig) => ({ name: inputFor(p), from: `~/irys/eval-inputs/${inputFor(p)}`, sha256: manifest.files[inputFor(p)].sha256 });
  for (const id of POLICY_IDS) {
    const p: PolicyConfig = readJson(`data/policies/${id}.json`);
    add(
      { id: `reader-${id}`, role: "reader", policyId: id, brief: `eval/sessions/reader-${id}/brief.md`, needs: [input(p)], saveAs: `eval/runs/readers/reader-${id}/first.txt` },
      fill(read("eval/briefs/reader.md"), policyValues(p)),
    );
    add(
      {
        id: `challenger-${id}`, role: "challenger", policyId: id, brief: `eval/sessions/challenger-${id}/brief.md`,
        needs: [input(p), { name: "reading.json", from: `the JSON in eval/runs/readers/reader-${id}/first.txt, unchanged` }],
        saveAs: `eval/runs/readers/challenger-${id}/first.txt`,
      },
      fill(read("eval/briefs/challenger.md"), { ...policyValues(p), READING: "reading.json" }),
    );
  }
  for (const q of readJson("eval/questions/timelines.json").questions as { id: string; scenario: Scenario }[]) {
    const p: PolicyConfig = readJson(`data/policies/${q.scenario.policyId}.json`);
    add(
      { id: `question-${q.id}`, role: "question", policyId: p.id, brief: `eval/sessions/question-${q.id}/brief.md`, needs: [input(p)], saveAs: `eval/runs/questions/<tool>/${q.id}/first.txt` },
      fill(read("eval/briefs/question.md"), {
        ...policyValues(p),
        START: longDate(q.scenario.start),
        SUM_INSURED: formatRupees(q.scenario.sumInsured),
        DEDUCTIBLE: formatRupees(q.scenario.deductible),
        STAYS: stayTable(q.scenario),
        ANSWER: answerShape(q.scenario),
      }),
    );
  }
  return { sessions, briefs };
}

if (import.meta.main) {
  const { sessions, briefs } = render();
  rmSync(join(repo, "eval/sessions"), { recursive: true, force: true });
  for (const s of sessions) {
    mkdirSync(join(repo, "eval/sessions", s.id), { recursive: true });
    writeFileSync(join(repo, s.brief), briefs[s.id]!);
  }
  writeFileSync(join(repo, "eval/sessions/sessions.json"), JSON.stringify({ about: "One clean session per entry. Give the session its brief and the files under needs, nothing else. Save the answer word for word under saveAs.", sessions }, null, 2) + "\n");
  console.log(`wrote ${sessions.length} briefs: ${sessions.filter((s) => s.role === "reader").length} reader, ${sessions.filter((s) => s.role === "challenger").length} challenger, ${sessions.filter((s) => s.role === "question").length} question`);
}
