import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkQuestions } from "../questions/check.ts";

const stored = readFileSync(new URL("../questions/expected.json", import.meta.url), "utf8");

describe("timeline questions", () => {
  it("engine equals the referee on every stay, and each question has one defensible answer", () => {
    expect(checkQuestions()).toEqual([]);
  });

  it("expected answers are what the referee writes now", () => {
    execFileSync("python3", ["-I", new URL("../questions/referee_run.py", import.meta.url).pathname], { stdio: "pipe" });
    expect(readFileSync(new URL("../questions/expected.json", import.meta.url), "utf8")).toBe(stored);
  });
});
