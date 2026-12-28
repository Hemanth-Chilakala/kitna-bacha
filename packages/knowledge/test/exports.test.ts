import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compareRules } from "../src/knowledge.ts";

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const EXPECTED = ["care-supreme-enhance-plan-a.json", "hdfc-medisure-super-top-up.json", "sbi-super-top-up-plus.json", "sbi-super-top-up-pro.json"];

/** exports/ came off the board after two readers who had not seen data/policies or each other. */
describe("rules exported from the board", () => {
  it("are exactly the four configurations", () => {
    expect(readdirSync(new URL("../exports/", import.meta.url)).sort()).toEqual(EXPECTED);
  });

  for (const file of EXPECTED) {
    it(`${file} gives the same rules as data/policies on every compared row`, () => {
      const exp = read(`../exports/${file}`);
      const rows = compareRules(exp.rules, read(`../../../data/policies/${file}`), exp.evidence.claimDate.value);
      expect(rows.map((r) => [r.item, r.kind])).toEqual([
        ["coverLimit", "fixed"], ["coverReset", "fixed"], ["deductibleScope", "fixed"], ["deductibleReset", "compared"], ["claimDate", "compared"],
        ["termYears", "carried"], ["addition:yearly_bonus", "compared"], ["addition:claim_free_bonus", "compared"], ["addition:recharge", "compared"], ["addition:optional_restore", "compared"],
      ]);
      expect(rows.filter((r) => !r.same)).toEqual([]);
    });
  }
});
