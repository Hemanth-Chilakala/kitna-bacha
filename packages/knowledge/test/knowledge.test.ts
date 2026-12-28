import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PolicyConfig } from "@kitna-bacha/engine";
import { Board } from "../src/board.ts";
import type { ItemReading, ReaderOutput } from "../src/format.ts";
import { addQuestions, challenge, compareRules, exportRules, ingest, recordResults, resolve, revise, withRules } from "../src/knowledge.ts";
import { parseInput } from "../src/text.ts";

const here = (name: string) => fileURLToPath(new URL(name, import.meta.url));
const json = (name: string) => JSON.parse(readFileSync(here(`fixtures/${name}`), "utf8"));
const pages = parseInput(readFileSync(here("fixtures/input.txt"), "utf8"));
const base = json("base.json") as PolicyConfig;
const scenarios = json("scenarios.json").cases;
const stores: string[] = [];
const newStore = () => {
  const dir = mkdtempSync(join(tmpdir(), "kb-test-"));
  stores.push(dir);
  return dir;
};
afterAll(() => stores.forEach((d) => rmSync(d, { recursive: true, force: true })));

describe("two readers who agree", () => {
  let board: Board;
  beforeAll(async () => {
    board = await Board.open(newStore());
  });
  afterAll(() => board.close());

  it("ingest keeps quotes found on their page and rejects the rest", async () => {
    const rep = await ingest(board, pages, json("reader.json") as ReaderOutput, "reader-1", base);
    expect(rep.readings).toHaveLength(9);
    const rejected = rep.quotes.filter((q) => !q.ok);
    expect(rejected.map((q) => [q.item, q.quote.page, q.reason])).toEqual([["coverLimit", 2, "not found on fx-wording page 2"]]);
    const state = await board.state(rep.board);
    expect(state.entries.filter((e) => e.tags.includes("kb:quote"))).toHaveLength(6);
    expect(state.openSignals.map((s) => s.type)).toEqual(["question"]);
    expect(state.documents.map((d) => d.read_status)).toEqual(["fully_read", "fully_read"]);
  });

  it("export refuses until a second reader has challenged", async () => {
    const exp = await exportRules(board, base);
    expect(exp.ok).toBe(false);
    expect(!exp.ok && exp.problems).toEqual(["No second reader has challenged these readings yet."]);
  });

  it("a second reader who agrees supports every reading, and the export matches the policy file", async () => {
    const rep = await challenge(board, pages, json("challenger-agree.json") as ReaderOutput, "challenger-1", base);
    expect(rep.items.every((i) => i.outcome === "agree")).toBe(true);
    const exp = await exportRules(board, base);
    if (!exp.ok) throw new Error(exp.problems.join("; "));
    expect(compareRules(exp.rules, base).filter((r) => !r.same)).toEqual([]);
    expect(exp.rules.deductibleReset).toBe("policy_term");
    expect(exp.rules.coverAdditions.map((a) => a.kind)).toEqual(["claim_free_bonus"]);
    expect(exp.evidence.deductibleReset!.readings).toHaveLength(2);
    // Both readers quoted the same sentence; the export lists it once.
    expect(exp.rules.clauses.deductibleReset).toEqual(base.clauses.deductibleReset);
    expect(exp.evidence.deductibleReset!.quotes).toHaveLength(2);
    expect(exp.openQuestions.map((q) => [q.reader, q.item])).toEqual([["reader-1", "claimDate"]]);
  });

  it("adds a reader's open questions to an older board once, and lists them in the export", async () => {
    const output = { ...(json("challenger-agree.json") as ReaderOutput), openQuestions: [{ rule: null, question: "Is the brochure part of the contract?" }] };
    const rep = await addQuestions(board, output, "challenger-1", base);
    expect(rep.entries).toHaveLength(1);
    await expect(addQuestions(board, output, "challenger-1", base)).rejects.toThrow(/already on the board/);
    await expect(addQuestions(board, output, "nobody", base)).rejects.toThrow(/No reading by nobody/);
    const exp = await exportRules(board, base);
    if (!exp.ok) throw new Error(exp.problems.join("; "));
    expect(exp.openQuestions.map((q) => q.reader)).toEqual(["reader-1", "challenger-1"]);
  });
});

describe("two readers who disagree, then a revision", () => {
  let board: Board;
  beforeAll(async () => {
    board = await Board.open(newStore());
    await ingest(board, pages, json("reader.json") as ReaderOutput, "reader-1", base);
  });
  afterAll(() => board.close());

  it("challenge records each conflict and leaves it open", async () => {
    const rep = await challenge(board, pages, json("challenger-conflict.json") as ReaderOutput, "challenger-1", base);
    expect(rep.items.filter((i) => i.outcome === "conflict").map((i) => i.item)).toEqual(["deductibleReset", "addition:recharge"]);
    expect(rep.quotes.filter((q) => !q.ok).map((q) => q.item)).toEqual(["coverLimit", "addition:recharge"]);
    const exp = await exportRules(board, base);
    expect(exp.ok).toBe(false);
    const problems = !exp.ok ? exp.problems : [];
    expect(problems[0]).toMatch(/^The board reports blockers: 2 critical signal\(s\) unresolved; 2 disputed entry\/entries/);
    expect(problems.some((p) => p.startsWith("deductibleReset: open conflict"))).toBe(true);
    expect(problems.some((p) => p.startsWith("addition:recharge: open conflict"))).toBe(true);
    // The challenger's own open question is recorded too.
    const state = await board.state(rep.board);
    expect(state.entries.filter((e) => e.tags.includes("kb:question")).map((e) => e.tags.find((t) => t.startsWith("reader:")))).toEqual(["reader:reader-1", "reader:challenger-1"]);
  });

  it("a resolution needs a quote found on its page", async () => {
    await expect(resolve(board, pages, json("resolve-unquoted.json") as ItemReading, base)).rejects.toThrow(/at least one quote/);
  });

  it("resolutions with evidence close the conflicts and the export goes through", async () => {
    const a = await resolve(board, pages, json("resolve-deductible.json") as ItemReading, base);
    expect(a.superseded).toHaveLength(2);
    expect(a.closed).toHaveLength(1);
    await resolve(board, pages, json("resolve-recharge.json") as ItemReading, base);
    const exp = await exportRules(board, base);
    if (!exp.ok) throw new Error(exp.problems.join("; "));
    expect(exp.rules.deductibleReset).toBe("policy_term");
    expect(exp.evidence.deductibleReset!.readings).toEqual([a.entry]);
    expect(compareRules(exp.rules, base).filter((r) => !r.same)).toEqual([]);
  });

  it("a later resolution can replace an earlier one, but only with every quote on its page", async () => {
    await expect(resolve(board, pages, json("resolve-bad-quote.json") as ItemReading, base)).rejects.toThrow(/Every quote in a resolution/);
    const before = (await exportRules(board, base)) as { ok: true; evidence: Record<string, { readings: string[] }> };
    const r = await resolve(board, pages, json("resolve-deductible-again.json") as ItemReading, base);
    expect(r.replaced).toBe(true);
    expect(r.closed).toEqual([]);
    expect(r.superseded).toEqual(before.evidence.deductibleReset!.readings);
    const exp = await exportRules(board, base);
    if (!exp.ok) throw new Error(exp.problems.join("; "));
    expect(exp.evidence.deductibleReset!.readings).toEqual([r.entry]);
    expect(exp.rules.clauses.deductibleReset).toHaveLength(2);
  });

  it("resolve refuses an item with neither a conflict nor an earlier resolution", async () => {
    await expect(resolve(board, pages, { ...(json("resolve-deductible.json") as ItemReading), item: "coverReset", value: "policy_year" }, base)).rejects.toThrow(/no open conflict or earlier resolution/);
  });

  it("revise refuses before changing the board when a recorded scenario is not given", async () => {
    await recordResults(board, base, scenarios);
    const before = (await board.state((await exportRules(board, base) as { board: string }).board)).entries.length;
    const err = await revise(board, pages, base, json("revise-deductible.json") as ItemReading, scenarios.slice(1), { verify: true }).catch((e) => e as Error);
    expect(String(err)).toMatch(/1 scenario\(s\) that were not given: one-year/);
    const state = await board.state((await exportRules(board, base) as { board: string }).board);
    expect(state.entries.length).toBe(before);
  });

  it("revise reruns only the results that used the changed reading", async () => {
    const extra = { id: "not-recorded", scenario: scenarios[0].scenario };
    const rep = await revise(board, pages, base, json("revise-deductible.json") as ItemReading, [...scenarios, extra], { verify: true });
    expect(rep.notRecorded).toEqual(["not-recorded"]);
    expect(rep.from).toBe("policy_period");
    expect(rep.to).toBe("policy_year");
    expect(rep.rechecked.map((r) => [r.scenario, r.changed])).toEqual([["two-years", true], ["new-term", false]]);
    expect(rep.leftAlone).toEqual(["one-year", "cover-out"]);
    expect(rep.verified).toEqual({ checked: 2, mismatches: [] });
    const state = await board.state(rep.board);
    expect(state.openSignals.filter((s) => s.type === "convergence_gap")).toEqual([]);
    const exp = await exportRules(board, base);
    if (!exp.ok) throw new Error(exp.problems.join("; "));
    const diffs = compareRules(exp.rules, base).filter((r) => !r.same);
    expect(diffs.map((d) => [d.item, d.data, d.exported])).toEqual([["deductibleReset", "policy_term", "policy_year"]]);
    expect(withRules(base, exp.rules).deductibleReset).toBe("policy_year");
  });
});

describe("command line", () => {
  it("ingests, reports status and refuses an early export", () => {
    const store = newStore();
    const cli = here("../src/cli.ts");
    const run = (args: string[]) => {
      try {
        return { code: 0, out: execFileSync(process.execPath, [cli, ...args], { encoding: "utf8", stdio: "pipe" }) };
      } catch (err: any) {
        return { code: err.status as number, out: `${err.stdout}${err.stderr}` };
      }
    };
    const common = ["--store", store, "--base", here("fixtures/base.json")];
    const ing = run(["ingest", ...common, "--input", here("fixtures/input.txt"), "--output", here("fixtures/reader.json")]);
    expect(ing.code).toBe(0);
    expect(ing.out).toContain("quotes: 6 accepted, 1 rejected");
    const exp = run(["export", ...common, "--policy", "fixture-plan"]);
    expect(exp.code).toBe(1);
    expect(exp.out).toContain("Refused");
    expect(run(["status", ...common, "--policy", "fixture-plan"]).out).toContain("deductibleReset            policy_period");
  });
});
