import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { simulate } from "../src/index.ts";
import type { PolicyConfig, Scenario, StayResult } from "../src/types.ts";

const data = new URL("../../../data/", import.meta.url);
const read = (path: string) => JSON.parse(readFileSync(new URL(path, data), "utf8"));
const policies = new Map<string, PolicyConfig>(
  readdirSync(new URL("policies/", data)).map((file) => {
    const policy = read(`policies/${file}`) as PolicyConfig;
    return [policy.id, policy];
  }),
);

type Expected = Omit<StayResult, "trace" | "reason" | "mayAdd">;
interface Case {
  id: string;
  title: string;
  scenario: Scenario;
  /** Features that could change a number, by stay, from the data author's own list. */
  caveats: Record<string, string[]>;
  expected: { stays: Expected[]; totalEligible: number; totalPayout: number | null };
}

const CAVEAT = {
  yearly_bonus: "care_cumulative_bonus",
  claim_free_bonus: "sbi_cumulative_bonus",
  recharge: "care_unlimited_automatic_recharge",
  optional_restore: "sbi_unlimited_restore_optional",
};

/**
 * The referee flags a Care recharge whenever cover limits a payout. The engine is
 * narrower: a single claim is capped at the sum insured plus bonus (General
 * Condition 4(II), wording p.8), so a recharge can only help a stay after an
 * earlier paid stay in the same policy year. Payouts are compared unchanged.
 */
function engineCaveats(stays: StayResult[], caveats: Record<string, string[]>): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const paidYears = new Set<number | null>();
  for (const s of stays) {
    const list = (caveats[s.stayId] ?? []).filter((c) => c !== CAVEAT.recharge || paidYears.has(s.policyYear));
    if (list.length > 0) out[s.stayId] = list;
    if ((s.payout ?? 0) > 0) paidYears.add(s.policyYear);
  }
  return out;
}

/** The expected answers were worked out separately from this engine, from the policy wordings. */
describe("referee cases", () => {
  for (const { id, title, scenario, expected, caveats } of read("referee/cases.json").cases as Case[]) {
    it(`${id}: ${title}`, () => {
      const policy = policies.get(scenario.policyId)!;
      const actual = simulate(policy, scenario);
      const pick = ({ trace: _t, reason: _r, mayAdd: _m, ...rest }: StayResult) => rest;
      const want = expected.stays.map((s) => pick(s as StayResult));
      expect(actual.stays.map(pick)).toEqual(want);
      expect(actual.totalEligible).toBe(expected.totalEligible);
      expect(actual.totalPayout).toBe(expected.totalPayout);
      const flagged = actual.stays.filter((s) => s.mayAdd.length > 0).map((s) => [s.stayId, s.mayAdd.map((a) => CAVEAT[a.kind]).sort()]);
      expect(Object.fromEntries(flagged)).toEqual(engineCaveats(actual.stays, caveats));
    });
  }
});
