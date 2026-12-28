import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { changes, current, repo } from "../frozen.ts";
import { parseAnswer, scoreAnswer, scoreTool } from "../score.ts";
import type { Expected } from "../score.ts";

const tmp = mkdtempSync(join(tmpdir(), "kb-eval-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const expected: Expected[] = [
  { id: "t01", stays: [{ id: "stay-1", payout: 0 }, { id: "stay-2", payout: 140000 }], total: 140000 },
  { id: "t02", stays: [{ id: "stay-1", payout: 0 }, { id: "stay-2", payout: 450000 }], total: 450000 },
];

describe("reading answers", () => {
  it("finds the JSON alone, in a fenced block, or inside prose", () => {
    const json = '{"stays":[{"id":"stay-1","payout":0},{"id":"stay-2","payout":140000}],"total":140000}';
    for (const raw of [json, "Here:\n```json\n" + json + "\n```", `The answer is ${json}. Done.`]) {
      expect(parseAnswer(raw).payouts).toEqual({ "stay-1": 0, "stay-2": 140000 });
    }
    expect(parseAnswer("no idea").error).toBe("no JSON found");
  });

  it("reads amounts written as text but records it", () => {
    const p = parseAnswer('{"stays":[{"id":"stay-1","payout":"₹1,40,000"}],"total":"x"}');
    expect(p.payouts["stay-1"]).toBe(140000);
    expect(p.formatIssues).toEqual(['stay-1: "₹1,40,000"']);
    expect(p.total).toBeNull();
  });

  it("counts a stay right only to the rupee, and a timeline only when every stay is", () => {
    const s = scoreAnswer(expected[0]!, parseAnswer('{"stays":[{"id":"stay-1","payout":0},{"id":"stay-2","payout":140001}],"total":140001}'));
    expect([s.staysRight, s.timelineRight, s.wrong]).toEqual([1, false, [{ stay: "stay-2", expected: 140000, got: 140001 }]]);
  });

  it("keeps first answers and corrected answers apart", () => {
    const dir = join(tmp, "runs", "tool-a");
    mkdirSync(join(dir, "t01"), { recursive: true });
    mkdirSync(join(dir, "t02"), { recursive: true });
    writeFileSync(join(dir, "t01", "first.txt"), '{"stays":[{"id":"stay-1","payout":0},{"id":"stay-2","payout":140000}]}');
    writeFileSync(join(dir, "t02", "first.txt"), '{"stays":[{"id":"stay-1","payout":0},{"id":"stay-2","payout":480000}]}');
    writeFileSync(join(dir, "t02", "corrected.txt"), '{"stays":[{"id":"stay-1","payout":0},{"id":"stay-2","payout":450000}]}');
    const first = scoreTool(dir, expected, "first")!;
    const corrected = scoreTool(dir, expected, "corrected")!;
    expect([first.staysRight, first.timelinesRight]).toEqual([3, 1]);
    expect([corrected.answered, corrected.staysRight, corrected.timelinesRight]).toEqual([1, 2, 1]);
    expect(scoreTool(join(tmp, "runs", "none"), expected, "corrected")).toBeNull();
  });
});

describe("freeze check", () => {
  it("reports any frozen file that changed, went missing or was added", () => {
    const root = join(tmp, "repo");
    for (const p of ["data/policies", "data/referee", "eval/briefs", "eval/sessions", "eval/inputs", "eval/questions"]) mkdirSync(join(root, p), { recursive: true });
    for (const p of ["data/referee/referee.py", "eval/inputs/cuts.json", "eval/inputs/manifest.json", "eval/questions/timelines.json", "eval/questions/expected.json", "eval/frozen.ts", "eval/score.ts", "eval/briefs/reader.md"]) {
      cpSync(join(repo, p), join(root, p));
    }
    const inputs = join(tmp, "inputs");
    mkdirSync(inputs, { recursive: true });
    const now = current(root, inputs);
    const frozen = { frozenAt: "2026-12-28T00:00:00Z", ...now };
    expect(changes(frozen, current(root, inputs))).toEqual([]);
    writeFileSync(join(root, "eval/briefs/reader.md"), "changed");
    writeFileSync(join(root, "eval/briefs/new.md"), "new");
    rmSync(join(root, "eval/questions/expected.json"));
    expect(changes(frozen, current(root, inputs)).sort()).toEqual([
      "files eval/briefs/new.md: added after the freeze",
      "files eval/briefs/reader.md: changed",
      "files eval/questions/expected.json: missing",
    ]);
    // Inputs live outside the repository and are frozen too.
    expect(Object.values(now.inputs).every((h) => h === "missing")).toBe(true);
  });
});
