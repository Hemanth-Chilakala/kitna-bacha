/**
 * Scores the answers to the timeline questions.
 *
 * node eval/score.ts [RUNS_DIR]   (default eval/runs/questions)
 *
 * Refuses unless every hash in eval/FROZEN.json still matches. Answers are read
 * from RUNS_DIR/<tool>/<question>/first.txt and, when present, corrected.txt
 * (an answer given after any correction or second try). The two are scored
 * apart. A stay is right only when its payout equals the expected payout to
 * the rupee; a timeline is right only when every stay is. Raw answers are only
 * read; what was parsed from them goes to eval/results/.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { changes, current, repo } from "./frozen.ts";
import type { Frozen } from "./frozen.ts";

export interface Expected {
  id: string;
  stays: { id: string; payout: number }[];
  total: number;
}

export interface Parsed {
  ok: boolean;
  error: string | null;
  payouts: Record<string, number | null>;
  total: number | null;
  /** Amounts given as text, such as "4,80,000", that were read as numbers. */
  formatIssues: string[];
}

/** Finds the JSON answer in a raw reply: the whole text, a fenced block, or the outermost braces. */
export function parseAnswer(raw: string): Parsed {
  const fail = (error: string): Parsed => ({ ok: false, error, payouts: {}, total: null, formatIssues: [] });
  const tries = [raw.trim(), /```(?:json)?\s*([\s\S]*?)```/.exec(raw)?.[1]?.trim(), raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)];
  let data: any = undefined;
  for (const t of tries) {
    if (!t) continue;
    try {
      data = JSON.parse(t);
      break;
    } catch {
      /* next */
    }
  }
  if (data === undefined) return fail("no JSON found");
  if (!data || !Array.isArray(data.stays)) return fail("no stays list");
  const formatIssues: string[] = [];
  const num = (v: unknown, where: string): number | null => {
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string" && /^\s*(?:₹|rs\.?|inr)?\s*[\d,]+(?:\.0+)?\s*$/i.test(v)) {
      formatIssues.push(`${where}: "${v}"`);
      return Number(v.replace(/[^\d.]/g, ""));
    }
    return null;
  };
  const payouts: Record<string, number | null> = {};
  for (const s of data.stays) if (s && typeof s.id === "string") payouts[s.id] = num(s.payout, s.id);
  return { ok: true, error: null, payouts, total: num(data.total, "total"), formatIssues };
}

export interface QuestionScore {
  question: string;
  answered: boolean;
  staysRight: number;
  stays: number;
  timelineRight: boolean;
  totalRight: boolean;
  wrong: { stay: string; expected: number; got: number | null }[];
  error: string | null;
  formatIssues: string[];
}

export function scoreAnswer(expected: Expected, parsed: Parsed | null): QuestionScore {
  const wrong = expected.stays
    .map((s) => ({ stay: s.id, expected: s.payout, got: parsed?.payouts[s.id] ?? null }))
    .filter((w) => w.got !== w.expected);
  return {
    question: expected.id,
    answered: parsed !== null,
    staysRight: expected.stays.length - wrong.length,
    stays: expected.stays.length,
    timelineRight: parsed !== null && parsed.ok && wrong.length === 0,
    totalRight: parsed?.total === expected.total,
    wrong,
    error: parsed === null ? "no answer" : parsed.error,
    formatIssues: parsed?.formatIssues ?? [],
  };
}

export type Pass = "first" | "corrected";

export function scoreTool(dir: string, expected: Expected[], pass: Pass) {
  const perQuestion = expected.map((e) => {
    const file = join(dir, e.id, `${pass}.txt`);
    return { score: scoreAnswer(e, existsSync(file) ? parseAnswer(readFileSync(file, "utf8")) : null), parsed: existsSync(file) };
  });
  const answered = perQuestion.filter((q) => q.parsed).length;
  if (pass === "corrected" && answered === 0) return null;
  const qs = perQuestion.map((q) => q.score);
  return {
    answered,
    staysRight: qs.reduce((n, q) => n + q.staysRight, 0),
    stays: qs.reduce((n, q) => n + q.stays, 0),
    timelinesRight: qs.filter((q) => q.timelineRight).length,
    timelines: qs.length,
    questions: qs,
  };
}

if (import.meta.main) {
  const runs = process.argv[2] ?? join(repo, "eval/runs/questions");
  const frozenPath = join(repo, "eval/FROZEN.json");
  if (!existsSync(frozenPath)) {
    console.error("Refused: eval/FROZEN.json does not exist. Run eval/freeze.ts before any model session.");
    process.exit(1);
  }
  const frozen: Frozen = JSON.parse(readFileSync(frozenPath, "utf8"));
  const diff = changes(frozen, current());
  if (diff.length) {
    console.error(`Refused: ${diff.length} frozen file(s) changed since ${frozen.frozenAt}:`);
    for (const d of diff) console.error(`- ${d}`);
    process.exit(1);
  }
  const expected: Expected[] = JSON.parse(readFileSync(join(repo, "eval/questions/expected.json"), "utf8")).answers;
  const tools = existsSync(runs) ? readdirSync(runs, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort() : [];
  const results: Record<string, unknown> = {};
  console.log(`frozen ${frozen.frozenAt}; ${expected.length} timelines, ${expected.reduce((n, e) => n + e.stays.length, 0)} stays`);
  console.log("tool                 pass       answered  stays right   timelines right");
  for (const tool of tools) {
    const out: Record<string, unknown> = {};
    for (const pass of ["first", "corrected"] as Pass[]) {
      const s = scoreTool(join(runs, tool), expected, pass);
      out[pass] = s;
      if (s) console.log(`${tool.padEnd(20)} ${pass.padEnd(10)} ${String(s.answered).padStart(4)}/${s.timelines}  ${String(s.staysRight).padStart(5)}/${s.stays}  ${String(s.timelinesRight).padStart(9)}/${s.timelines}`);
    }
    results[tool] = out;
  }
  mkdirSync(join(repo, "eval/results"), { recursive: true });
  writeFileSync(join(repo, "eval/results/scores.json"), JSON.stringify({ scoredAt: new Date().toISOString(), frozenAt: frozen.frozenAt, runs, tools: results }, null, 2) + "\n");
  console.log("wrote eval/results/scores.json");
}
