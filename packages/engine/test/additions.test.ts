import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { simulate } from "../src/index.ts";
import type { PolicyConfig, Scenario } from "../src/types.ts";

const policy = (id: string) => JSON.parse(readFileSync(new URL(`../../../data/policies/${id}.json`, import.meta.url), "utf8")) as PolicyConfig;
const care = policy("care-supreme-enhance-plan-a");
const kinds = (s: Scenario) => simulate(care, s).stays.map((r) => r.mayAdd.map((a) => a.kind));
const careScenario = (stays: [string, number][]): Scenario => ({
  policyId: care.id,
  start: "2025-04-01",
  sumInsured: 1000000,
  deductible: 200000,
  stays: stays.map(([admission, eligible], i) => ({ id: `s${i + 1}`, admission, eligible })),
});

describe("Care recharge flag (General Condition 4(II), wording p.8)", () => {
  it("is not raised for the first paid stay of a policy year, even when cover limits it", () => {
    expect(kinds(careScenario([["2025-05-01", 1500000]]))).toEqual([[]]);
  });

  it("is not raised when the earlier stay that year was paid nothing", () => {
    expect(kinds(careScenario([["2025-05-01", 150000], ["2025-08-01", 1500000]]))).toEqual([[], []]);
  });

  it("is raised for a later stay after an earlier paid stay in the same year", () => {
    expect(kinds(careScenario([["2025-05-01", 700000], ["2025-08-01", 900000]]))).toEqual([[], ["recharge"]]);
  });

  it("starts again each policy year; the yearly bonus flag is separate", () => {
    expect(kinds(careScenario([["2025-05-01", 700000], ["2026-05-01", 1500000]]))).toEqual([[], ["yearly_bonus"]]);
  });
});

describe("SBI Pro bought for two years or three (worked by hand, not by the referee)", () => {
  const pro = policy("sbi-super-top-up-pro");
  const scenario: Scenario = {
    policyId: pro.id,
    start: "2024-01-01",
    sumInsured: 500000,
    deductible: 200000,
    stays: [
      { id: "feb-2025", admission: "2025-02-10", eligible: 150000 },
      { id: "jan-2026", admission: "2026-01-01", eligible: 300000 },
    ],
  };
  const payouts = (termYears: 2 | 3) => simulate({ ...pro, termYears }, scenario).stays.map((s) => s.payout);

  it("two years: a new policy period starts on 1 January 2026, so the full deductible applies again", () => {
    // 3,00,000 - 2,00,000 = 1,00,000
    expect(payouts(2)).toEqual([0, 100000]);
  });

  it("three years: still the first period, so only the 50,000 left of the deductible applies", () => {
    // 3,00,000 - (2,00,000 - 1,50,000) = 2,50,000
    expect(payouts(3)).toEqual([0, 250000]);
  });
});
