import { describe, expect, it } from "vitest";
import { anniversary, balancesOn, nextPayout, policyYearOf, simulate } from "../src/index.ts";
import type { Scenario, StayResult } from "../src/types.ts";
import { clauseFor, makePolicy, makeScenario, SBI_PLUS, SBI_PRO, staysOf } from "./fixtures.ts";

const yearly = makePolicy({ termYears: 1, deductibleReset: "policy_year" });
const termly = makePolicy({ termYears: 3, deductibleReset: "policy_term" });

function byId(results: StayResult[], id: string): StayResult {
  const found = results.find((r) => r.stayId === id);
  if (!found) throw new Error(`no result for ${id}`);
  return found;
}

describe("rule 1: policy years start on anniversaries", () => {
  it("counts anniversaries on or before the date", () => {
    expect(policyYearOf("2021-01-01", "2021-01-01")).toBe(0);
    expect(policyYearOf("2021-01-01", "2021-12-31")).toBe(0);
    expect(policyYearOf("2021-01-01", "2022-01-01")).toBe(1);
    expect(policyYearOf("2021-07-15", "2023-07-14")).toBe(1);
    expect(policyYearOf("2021-07-15", "2023-07-15")).toBe(2);
  });

  it("a 29 February start uses 28 February in common years", () => {
    expect(anniversary("2020-02-29", 1)).toBe("2021-02-28");
    expect(anniversary("2020-02-29", 4)).toBe("2024-02-29");
    expect(policyYearOf("2020-02-29", "2021-02-27")).toBe(0);
    expect(policyYearOf("2020-02-29", "2021-02-28")).toBe(1);
    expect(policyYearOf("2020-02-29", "2024-02-28")).toBe(3);
    expect(policyYearOf("2020-02-29", "2024-02-29")).toBe(4);
  });

  it("does not depend on the machine time zone", () => {
    // Pure calendar arithmetic: a date never shifts by a day.
    expect(policyYearOf("2021-03-31", "2022-03-31")).toBe(1);
    expect(policyYearOf("2021-03-31", "2022-03-30")).toBe(0);
  });
});

describe("rule 2: policy term is floor(year / termYears)", () => {
  it("groups policy years into terms", () => {
    const stays = staysOf(...[0, 1, 2, 3, 4, 5, 6].map((n): [string, number] => [`${2021 + n}-06-01`, 0]));
    const result = simulate(termly, makeScenario(termly, stays));
    expect(result.stays.map((r) => r.policyYear)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(result.stays.map((r) => r.policyTerm)).toEqual([0, 0, 0, 1, 1, 1, 2]);
  });
});

describe("rule 3: cover returns to the sum insured every policy year", () => {
  it("pays again after the cover was used up", () => {
    const stays = staysOf(["2021-03-01", 900000], ["2021-04-01", 100000], ["2022-01-01", 300000]);
    const result = simulate(yearly, makeScenario(yearly, stays));
    expect(result.stays.map((r) => r.payout)).toEqual([500000, 0, 100000]);
    expect(result.stays.map((r) => r.status)).toEqual(["part_paid", "cover_exhausted", "part_paid"]);
    const third = result.stays[2] as StayResult;
    expect(third.coverBefore).toBe(500000);
    expect(third.trace.find((s) => s.step === "cover_reset")).toMatchObject({ rule: "coverReset", amount: 500000 });
  });

  it("resets cover each year even when the deductible lasts the term", () => {
    const stays = staysOf(["2021-03-01", 900000], ["2022-03-01", 300000]);
    const result = simulate(termly, makeScenario(termly, stays));
    expect(result.stays.map((r) => r.coverBefore)).toEqual([500000, 500000]);
    expect(result.stays.map((r) => r.deductibleBefore)).toEqual([200000, 0]);
    expect(result.stays.map((r) => r.payout)).toEqual([500000, 300000]);
  });
});

describe("rule 4: deductible returns every policy year or every term", () => {
  const stays = staysOf(["2021-03-01", 150000], ["2022-03-01", 150000], ["2024-03-01", 150000]);

  it("policy_year: full deductible again each year", () => {
    const result = simulate(SBI_PLUS, makeScenario(SBI_PLUS, stays));
    expect(result.stays.map((r) => r.deductibleBefore)).toEqual([200000, 200000, 200000]);
    expect(result.stays.map((r) => r.payout)).toEqual([0, 0, 0]);
  });

  it("policy_term: carried across years, full again in the next term", () => {
    const result = simulate(SBI_PRO, makeScenario(SBI_PRO, stays));
    expect(result.stays.map((r) => r.deductibleBefore)).toEqual([200000, 50000, 200000]);
    expect(result.stays.map((r) => r.payout)).toEqual([0, 100000, 0]);
    const second = result.stays[1] as StayResult;
    expect(second.trace.map((s) => s.step)).toContain("deductible_carried_forward");
    const third = result.stays[2] as StayResult;
    expect(third.trace.find((s) => s.step === "deductible_reset")).toMatchObject({ rule: "deductibleReset", amount: 200000 });
  });
});

describe("rule 5: deductible first, then cover", () => {
  it("applies the formula stay by stay", () => {
    const stays = staysOf(["2021-02-01", 50000], ["2021-03-01", 250000], ["2021-04-01", 300000], ["2021-05-01", 200000]);
    const [a, b, c, d] = simulate(yearly, makeScenario(yearly, stays)).stays as StayResult[];
    expect(a).toMatchObject({ deductibleBefore: 200000, deductibleUsed: 50000, payout: 0, coverAfter: 500000, notPaid: 50000, status: "below_deductible" });
    expect(b).toMatchObject({ deductibleBefore: 150000, deductibleUsed: 150000, payout: 100000, coverAfter: 400000, notPaid: 150000, status: "part_paid" });
    expect(c).toMatchObject({ deductibleBefore: 0, deductibleUsed: 0, payout: 300000, coverAfter: 100000, notPaid: 0, status: "paid" });
    expect(d).toMatchObject({ coverBefore: 100000, payout: 100000, coverAfter: 0, notPaid: 100000, status: "part_paid" });
    expect(d?.trace.find((s) => s.step === "cover_limit_applied")).toMatchObject({ rule: "coverLimit", amount: 100000 });
  });

  it("a zero deductible pays from the first rupee", () => {
    const result = simulate(yearly, makeScenario(yearly, staysOf(["2021-02-01", 1000]), { deductible: 0 }));
    expect(result.stays[0]).toMatchObject({ payout: 1000, status: "paid" });
  });

  it("orders by admission; same-day stays keep input order", () => {
    const stays = [
      { id: "late", admission: "2021-09-01", eligible: 100000 },
      { id: "tie-1", admission: "2021-02-01", eligible: 150000 },
      { id: "tie-2", admission: "2021-02-01", eligible: 150000 },
    ];
    const result = simulate(yearly, makeScenario(yearly, stays));
    expect(result.stays.map((r) => r.stayId)).toEqual(["tie-1", "tie-2", "late"]);
    expect(result.stays.map((r) => r.payout)).toEqual([0, 100000, 100000]);
  });

  it("trace rebuilds every number with clauses", () => {
    const stays = staysOf(["2021-02-01", 150000], ["2021-03-01", 600000], ["2022-02-01", 50000]);
    const result = simulate(SBI_PRO, makeScenario(SBI_PRO, stays));
    for (const r of result.stays) {
      const amount = (name: RegExp) => r.trace.find((s) => name.test(s.step))?.amount;
      expect(amount(/^cover_(start|reset|carried_forward)$/)).toBe(r.coverBefore);
      expect(amount(/^deductible_(start|reset|carried_forward)$/)).toBe(r.deductibleBefore);
      expect(amount(/^deductible_applied$/)).toBe(r.deductibleUsed);
      expect(amount(/^payout$/)).toBe(r.payout);
      for (const s of r.trace) expect(s.clauses).toEqual([clauseFor(s.rule)]);
    }
  });
});

describe("rule 6: stays across an anniversary give cannot_say", () => {
  it("marks the crossing stay with a reason and no numbers", () => {
    const stays = [{ id: "x", admission: "2021-12-28", discharge: "2022-01-03", eligible: 300000 }];
    const result = simulate(yearly, makeScenario(yearly, stays));
    const x = result.stays[0] as StayResult;
    expect(x.status).toBe("cannot_say");
    expect(x.reason).toContain("2022-01-01");
    expect([x.policyYear, x.payout, x.coverBefore, x.deductibleBefore, x.notPaid]).toEqual([null, null, null, null, null]);
    expect(x.trace).toEqual([{ rule: "claimDate", step: "crosses_anniversary", amount: 300000, clauses: [clauseFor("claimDate")] }]);
    expect(result.totalPayout).toBeNull();
    expect(result.totalEligible).toBe(300000);
  });

  it("a discharge inside the same policy year is fine", () => {
    const stays = [{ id: "x", admission: "2021-12-20", discharge: "2021-12-31", eligible: 300000 }];
    expect(simulate(yearly, makeScenario(yearly, stays)).stays[0]?.payout).toBe(100000);
  });

  it("does not affect stays admitted before it", () => {
    const stays = [
      { id: "before", admission: "2021-06-01", eligible: 300000 },
      { id: "x", admission: "2021-12-28", discharge: "2022-01-03", eligible: 300000 },
    ];
    const result = simulate(yearly, makeScenario(yearly, stays));
    expect(byId(result.stays, "before").payout).toBe(100000);
  });

  it("policy_year deductible: later stays in either year are unknown, the year after is known", () => {
    const stays = [
      { id: "x", admission: "2021-12-28", discharge: "2022-01-03", eligible: 300000 },
      { id: "same-year", admission: "2021-12-30", eligible: 100000 },
      { id: "next-year", admission: "2022-05-01", eligible: 300000 },
      { id: "after-reset", admission: "2023-02-01", eligible: 300000 },
    ];
    const result = simulate(yearly, makeScenario(yearly, stays));
    expect(byId(result.stays, "same-year")).toMatchObject({ status: "cannot_say", policyYear: 0, payout: null });
    expect(byId(result.stays, "same-year").reason).toContain('"x"');
    expect(byId(result.stays, "next-year")).toMatchObject({ status: "cannot_say", policyYear: 1 });
    expect(byId(result.stays, "after-reset")).toMatchObject({ status: "part_paid", payout: 100000, coverBefore: 500000, deductibleBefore: 200000 });
  });

  it("policy_term deductible: crossing into a new term keeps the whole new term unknown", () => {
    // Term 0 is policy years 0-2; term 1 starts 2024-01-01.
    const stays = [
      { id: "x", admission: "2023-12-28", discharge: "2024-01-03", eligible: 300000 },
      { id: "year-4", admission: "2025-03-01", eligible: 300000 },
      { id: "year-5", admission: "2026-03-01", eligible: 300000 },
      { id: "next-term", admission: "2027-03-01", eligible: 300000 },
    ];
    const result = simulate(termly, makeScenario(termly, stays));
    expect(byId(result.stays, "year-4")).toMatchObject({ status: "cannot_say", policyTerm: 1 });
    expect(byId(result.stays, "year-4").reason).toContain("2024-01-01");
    expect(byId(result.stays, "year-5").status).toBe("cannot_say");
    expect(byId(result.stays, "next-term")).toMatchObject({ payout: 100000, deductibleBefore: 200000 });
  });

  it("policy_term deductible: crossing inside a term leaves a later year of that term known", () => {
    // Stay x lands in year 0 or year 1, both term 0: it counts against the
    // term-0 deductible either way, and the year-2 cover is fresh.
    const stays = [
      { id: "x", admission: "2021-12-28", discharge: "2022-01-03", eligible: 150000 },
      { id: "year-1", admission: "2022-03-01", eligible: 100000 },
      { id: "year-2", admission: "2023-03-01", eligible: 100000 },
    ];
    const result = simulate(termly, makeScenario(termly, stays));
    expect(byId(result.stays, "year-1").status).toBe("cannot_say");
    expect(byId(result.stays, "year-2")).toMatchObject({ status: "paid", deductibleBefore: 0, coverBefore: 500000, payout: 100000 });
    // Wherever x lands, the term-0 deductible has seen 1,50,000 + 1,00,000 before year-2.
  });

  it("a same-day stay listed after the crossing stay depends on it; one listed before does not", () => {
    const stays = [
      { id: "first", admission: "2021-12-28", eligible: 300000 },
      { id: "x", admission: "2021-12-28", discharge: "2022-01-03", eligible: 300000 },
      { id: "second", admission: "2021-12-28", eligible: 300000 },
    ];
    const result = simulate(yearly, makeScenario(yearly, stays));
    expect(result.stays.map((r) => r.status)).toEqual(["part_paid", "cannot_say", "cannot_say"]);
  });

  it("a stay spanning two anniversaries names both", () => {
    const stays = [{ id: "long", admission: "2021-12-01", discharge: "2023-01-05", eligible: 1000 }];
    const reason = simulate(yearly, makeScenario(yearly, stays)).stays[0]?.reason ?? "";
    expect(reason).toContain("2022-01-01 and 2023-01-01");
  });
});

describe("rule 7 and purity", () => {
  it("does not mutate its inputs and gives identical results each time", () => {
    const scenario: Scenario = makeScenario(SBI_PRO, staysOf(["2022-04-15", 200000], ["2021-05-05", 100000]));
    const snapshot = structuredClone(scenario);
    Object.freeze(scenario.stays);
    scenario.stays.forEach((s) => Object.freeze(s));
    Object.freeze(scenario);
    const first = simulate(SBI_PRO, scenario);
    expect(simulate(SBI_PRO, scenario)).toEqual(first);
    expect(scenario).toEqual(snapshot);
    for (const r of first.stays) for (const v of [r.payout, r.coverAfter, r.deductibleAfter]) expect(Number.isSafeInteger(v)).toBe(true);
  });

  it("simulate throws on invalid input", () => {
    expect(() => simulate(yearly, makeScenario(yearly, staysOf(["2021-02-30", 1])))).toThrow(/real calendar date/);
  });
});

describe("nextPayout", () => {
  const history = makeScenario(SBI_PRO, staysOf(["2021-05-05", 100000], ["2021-11-30", 300000]));

  it("prices one more bill on top of the history", () => {
    expect(nextPayout(SBI_PRO, history, 200000, "2022-04-15")).toMatchObject({
      stayId: "next",
      payout: 200000,
      deductibleBefore: 0,
      coverBefore: 500000,
      policyYear: 1,
      status: "paid",
    });
  });

  it("uses an id not already taken and leaves the history alone", () => {
    const taken = { ...history, stays: [...history.stays, { id: "next", admission: "2021-12-01", eligible: 10 }] };
    expect(nextPayout(SBI_PRO, taken, 10, "2021-12-02").stayId).toBe("next-2");
    expect(taken.stays).toHaveLength(3);
  });

  it("goes after same-day stays and rejects bad input", () => {
    expect(nextPayout(SBI_PRO, history, 100000, "2021-11-30").payout).toBe(100000);
    expect(() => nextPayout(SBI_PRO, history, -5, "2021-12-01")).toThrow(/negative/);
    expect(() => nextPayout(SBI_PRO, history, 5, "2020-12-01")).toThrow(/before the policy start/);
  });

  it("is cannot_say when an uncertain stay shares its balances", () => {
    const uncertain = { ...history, stays: [{ id: "x", admission: "2021-12-28", discharge: "2022-01-03", eligible: 1 }] };
    expect(nextPayout(SBI_PRO, uncertain, 1000, "2022-02-01").status).toBe("cannot_say");
  });
});

describe("balancesOn", () => {
  const history = makeScenario(SBI_PRO, staysOf(["2021-05-05", 100000], ["2021-11-30", 300000]));

  it("reports balances after the stays admitted on or before the date", () => {
    expect(balancesOn(SBI_PRO, history, "2021-05-04")).toEqual({ cover: 500000, deductible: 200000, policyYear: 0, policyTerm: 0 });
    expect(balancesOn(SBI_PRO, history, "2021-05-05")).toEqual({ cover: 500000, deductible: 100000, policyYear: 0, policyTerm: 0 });
    expect(balancesOn(SBI_PRO, history, "2021-12-31")).toEqual({ cover: 300000, deductible: 0, policyYear: 0, policyTerm: 0 });
    expect(balancesOn(SBI_PRO, history, "2022-01-01")).toEqual({ cover: 500000, deductible: 0, policyYear: 1, policyTerm: 0 });
    expect(balancesOn(SBI_PRO, history, "2024-01-01")).toEqual({ cover: 500000, deductible: 200000, policyYear: 3, policyTerm: 1 });
  });

  it("is null before the start or when uncertain, and throws on a bad date", () => {
    expect(balancesOn(SBI_PRO, history, "2020-12-31")).toBeNull();
    const uncertain = { ...history, stays: [{ id: "x", admission: "2021-12-28", discharge: "2022-01-03", eligible: 1 }] };
    expect(balancesOn(SBI_PRO, uncertain, "2022-06-01")).toBeNull();
    expect(balancesOn(SBI_PRO, uncertain, "2021-12-27")).not.toBeNull();
    expect(() => balancesOn(SBI_PRO, history, "2021-13-01")).toThrow(/valid calendar date/);
  });
});
