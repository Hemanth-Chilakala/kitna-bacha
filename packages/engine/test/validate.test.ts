import { describe, expect, it } from "vitest";
import { validate } from "../src/index.ts";
import type { PolicyConfig, Scenario, Stay } from "../src/types.ts";
import { makePolicy, makeScenario } from "./fixtures.ts";

const policy = makePolicy();

function errorsFor(scenario: Scenario, p: PolicyConfig = policy): string[] {
  const result = validate(p, scenario);
  return result.ok ? [] : result.errors;
}

function withStays(...stays: Partial<Stay>[]): Scenario {
  return makeScenario(policy, stays.map((s, i) => ({ id: `s${i + 1}`, admission: "2021-06-01", eligible: 1000, ...s }) as Stay));
}

describe("validate", () => {
  it("accepts good input", () => {
    expect(validate(policy, withStays({}, { discharge: "2021-06-01" }))).toEqual({ ok: true });
  });

  it.each([
    ["2021-02-30", "impossible day"],
    ["2021-02-29", "29 February in a common year"],
    ["2021-13-01", "month 13"],
    ["2021-6-1", "not zero-padded"],
    ["01-06-2021", "wrong order"],
    ["2021-06-01T00:00:00Z", "a timestamp"],
  ])("rejects the date %s (%s)", (admission) => {
    expect(errorsFor(withStays({ admission }))).toEqual([`Stay "s1": admission date must be a real calendar date written YYYY-MM-DD, got "${admission}".`]);
  });

  it("accepts 29 February in a leap year", () => {
    expect(errorsFor(withStays({ admission: "2024-02-29" }))).toEqual([]);
  });

  it("rejects a bad start date and a bad discharge date", () => {
    expect(errorsFor({ ...withStays(), start: "2021-04-31" })[0]).toMatch(/^Start date must be a real calendar date/);
    expect(errorsFor(withStays({ discharge: "2021-06-31" }))[0]).toMatch(/discharge date must be a real calendar date/);
  });

  it.each([
    [-1, "cannot be negative"],
    [1000.5, "must be whole rupees"],
    [2 ** 53, "too large to handle exactly"],
    [Number.NaN, "must be a number of rupees"],
    ["1000", "must be a number of rupees"],
  ])("rejects the eligible amount %s", (eligible, message) => {
    const errors = errorsFor(withStays({ eligible: eligible as number }));
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain(message);
  });

  it("rejects bad sum insured and deductible amounts", () => {
    const errors = errorsFor({ ...withStays(), sumInsured: -5, deductible: 0.25 });
    expect(errors).toEqual(["Sum insured cannot be negative, got -5.", "Deductible must be whole rupees, got 0.25."]);
  });

  it("rejects a total too large to add exactly", () => {
    const big = Number.MAX_SAFE_INTEGER - 1;
    expect(errorsFor(withStays({ eligible: big }, { eligible: big }))).toEqual(["The eligible amounts add up to more than can be handled exactly."]);
  });

  it("rejects stays before the start date", () => {
    expect(errorsFor(withStays({ admission: "2020-12-31" }))).toEqual(['Stay "s1": admission 2020-12-31 is before the policy start date 2021-01-01.']);
  });

  it("rejects a discharge before admission", () => {
    expect(errorsFor(withStays({ discharge: "2021-05-31" }))).toEqual(['Stay "s1": discharge 2021-05-31 is before admission 2021-06-01.']);
  });

  it("rejects duplicate and missing ids", () => {
    expect(errorsFor(withStays({ id: "a" }, { id: "a" }))).toEqual(['Stay "a": the id is used more than once.']);
    expect(errorsFor(withStays({ id: "" }))).toEqual(["Stay 1 needs a non-empty text id."]);
  });

  it("checks amounts against the options only when the policy lists them", () => {
    const listed = makePolicy({ options: { sumInsured: [500000, 1000000], deductible: [300000], complete: true } });
    expect(errorsFor(withStays(), listed)).toEqual([
      "Deductible ₹2,00,000 is not offered by this policy. Offered: ₹3,00,000.",
    ]);
    expect(errorsFor({ ...withStays(), sumInsured: 700000, deductible: 300000 }, listed)).toEqual([
      "Sum insured ₹7,00,000 is not offered by this policy. Offered: ₹5,00,000, ₹10,00,000.",
    ]);
    expect(errorsFor({ ...withStays(), sumInsured: 700000, deductible: 123 })).toEqual([]);
  });

  it("rejects a scenario for another policy", () => {
    expect(errorsFor({ ...withStays(), policyId: "other" })).toEqual(['Scenario is for policy "other" but the policy given is "test-policy".']);
  });

  it("lists every problem at once", () => {
    const errors = errorsFor({ ...withStays({ eligible: -1 }, { admission: "2021-02-30" }), sumInsured: 1.5 });
    expect(errors).toHaveLength(3);
  });
});

describe("amounts a policy is sold with", () => {
  const amounts = { sumInsured: [300000, 700000], deductible: [200000, 300000] };

  it("accepts other amounts when the document does not list them all", () => {
    const open = makePolicy({ options: { ...amounts, complete: false } });
    expect(validate(open, makeScenario(open, [], { sumInsured: 900000, deductible: 250000 }))).toEqual({ ok: true });
  });

  it("refuses a pair that is not sold together", () => {
    const paired = makePolicy({ options: { ...amounts, complete: true, pairs: [{ deductible: 200000, sumInsured: [300000] }] } });
    expect(validate(paired, makeScenario(paired, [], { sumInsured: 700000, deductible: 200000 }))).toEqual({
      ok: false,
      errors: ["Sum insured ₹7,00,000 is not offered with a deductible of ₹2,00,000. Offered with it: ₹3,00,000."],
    });
  });
});
