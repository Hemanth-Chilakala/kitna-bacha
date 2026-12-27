import { describe, expect, it } from "vitest";
import { simulate } from "../src/index.ts";
import { HDFC, makeScenario, SBI_PLUS, SBI_PRO, staysOf } from "./fixtures.ts";

// Timelines printed by the insurers in their policy documents.
describe("insurer-printed examples", () => {
  const sbiStays = staysOf(["2021-05-05", 100000], ["2021-11-30", 300000], ["2022-04-15", 200000], ["2022-06-27", 300000]);

  it("SBI Super Top-Up Plus: deductible returns every policy year", () => {
    const result = simulate(SBI_PLUS, makeScenario(SBI_PLUS, sbiStays));
    expect(result.stays.map((r) => r.payout)).toEqual([0, 200000, 0, 300000]);
    expect(result.totalPayout).toBe(500000);
  });

  it("SBI Super Top-Up Pro: deductible lasts the whole 3-year term", () => {
    const result = simulate(SBI_PRO, makeScenario(SBI_PRO, sbiStays));
    expect(result.stays.map((r) => r.payout)).toEqual([0, 200000, 200000, 300000]);
    expect(result.stays.map((r) => r.policyYear)).toEqual([0, 0, 1, 1]);
    expect(result.stays.map((r) => r.policyTerm)).toEqual([0, 0, 0, 0]);
    expect(result.totalPayout).toBe(700000);
  });

  it("HDFC Medisure: three claims in one policy year", () => {
    const scenario = makeScenario(
      HDFC,
      staysOf(["2023-06-10", 150000], ["2023-09-15", 300000], ["2024-01-20", 550000]),
      { start: "2023-04-01", sumInsured: 800000, deductible: 200000 },
    );
    const result = simulate(HDFC, scenario);
    expect(result.stays.map((r) => r.payout)).toEqual([0, 250000, 550000]);
    expect(result.stays.map((r) => r.coverAfter)).toEqual([800000, 550000, 0]);
    expect(result.stays.map((r) => r.deductibleAfter)).toEqual([50000, 0, 0]);
    expect(result.stays.map((r) => r.status)).toEqual(["below_deductible", "part_paid", "paid"]);
  });
});
