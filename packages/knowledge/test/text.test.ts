import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkOutput } from "../src/format.ts";
import { checkQuote, norm, parseInput } from "../src/text.ts";

const fixture = (name: string) => readFileSync(new URL(`fixtures/${name}`, import.meta.url), "utf8");
const pages = parseInput(fixture("input.txt"));

describe("reader input", () => {
  it("splits sources and pages and drops the header", () => {
    expect([...pages.keys()]).toEqual(["fx-wording", "fx-brochure"]);
    expect([...pages.get("fx-wording")!.keys()]).toEqual([1, 2, 3]);
    expect(pages.get("fx-wording")!.get(1)).not.toContain("Made-up policy text");
  });

  it("refuses a page that appears twice", () => {
    expect(() => parseInput("=== a page 1 ===\nx\n=== a page 1 ===\ny")).toThrow(/twice/);
  });
});

describe("quote check", () => {
  it("accepts a quote on its stated page, across line breaks and case", () => {
    expect(checkQuote(pages, "fx-wording", 2, "the deductible is restored at the start\nof each new policy period").ok).toBe(true);
  });

  it("rejects a real quote given with the wrong page", () => {
    const c = checkQuote(pages, "fx-wording", 2, "maximum total liability of the Company for all claims");
    expect(c).toEqual({ ok: false, reason: "not found on fx-wording page 2" });
  });

  it("rejects unknown sources and pages, and quotes that are too short", () => {
    expect(checkQuote(pages, "nope", 1, "one two three four five").reason).toMatch(/not in the input/);
    expect(checkQuote(pages, "fx-wording", 9, "one two three four five").reason).toMatch(/no page 9/);
    expect(checkQuote(pages, "fx-wording", 1, "Sum Insured").reason).toMatch(/at least 5/);
  });

  it("matches ligatures, unmapped glyphs and typographic quotes like data/check.py", () => {
    expect(norm("O\ufffdce “claim” – ﬁnal")).toBe(norm("Office \"claim\" - final"));
  });
});

describe("reader output shape", () => {
  it("accepts the fixture outputs", () => {
    expect(checkOutput(JSON.parse(fixture("reader.json")), "reader")).toEqual([]);
    expect(checkOutput(JSON.parse(fixture("challenger-conflict.json")), "challenger")).toEqual([]);
  });

  it("lists every problem", () => {
    const bad = JSON.parse(fixture("reader.json"));
    bad.rules.deductibleReset.value = "monthly";
    delete bad.rules.claimDate;
    bad.coverAdditions.push({ kind: "claim_free_bonus", summary: "", quotes: [], confidence: 2 });
    const errors = checkOutput(bad, "challenger");
    expect(errors).toContain("rules.deductibleReset.value: must be one of policy_year, policy_period, not_stated, other");
    expect(errors).toContain("rules.claimDate: missing");
    expect(errors).toContain("coverAdditions[1].kind: claim_free_bonus is listed twice");
    expect(errors).toContain("coverAdditions[1].confidence: must be a number from 0 to 1");
    expect(errors).toContain('rules.coverLimit.verdict: must be "agree" or "disagree"');
  });
});
