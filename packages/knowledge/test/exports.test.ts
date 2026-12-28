import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compareRules } from "../src/knowledge.ts";

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

/** exports/ came off the board after two readers who had not seen data/policies or each other. */
describe("rules exported from the board", () => {
  for (const file of readdirSync(new URL("../exports/", import.meta.url))) {
    it(`${file} gives the same rules as data/policies`, () => {
      const exp = read(`../exports/${file}`);
      const rows = compareRules(exp.rules, read(`../../../data/policies/${file}`), exp.evidence.claimDate.value);
      expect(rows).toHaveLength(10);
      expect(rows.filter((r) => !r.same)).toEqual([]);
    });
  }
});
