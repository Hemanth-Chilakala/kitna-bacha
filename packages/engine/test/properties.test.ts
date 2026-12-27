import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { anniversary, policyYearOf, simulate } from "../src/index.ts";
import type { PolicyConfig, Scenario, ScenarioResult, Stay, StayResult } from "../src/types.ts";
import { makePolicy } from "./fixtures.ts";

const DAY_MS = 86_400_000;

/** Independent of the engine's date code: UTC milliseconds, never local time. */
function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d) + days * DAY_MS).toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  const ms = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((ms(to) - ms(from)) / DAY_MS);
}

const policyArb = fc
  .record({ termYears: fc.constantFrom(1 as const, 2 as const, 3 as const), deductibleReset: fc.constantFrom("policy_year" as const, "policy_term" as const) })
  .map((p) => makePolicy(p));

const startArb = fc.constantFrom("2021-01-01", "2020-02-29", "2021-07-15", "2019-12-31");
const amountArb = fc.integer({ min: 0, max: 1_500_000 });

interface StaySpec {
  day: number;
  /** Negative means no discharge date. */
  stayDays: number;
  eligible: number;
}

const staySpecArb = (withDischarge: boolean): fc.Arbitrary<StaySpec> =>
  fc.record({
    day: fc.integer({ min: 0, max: 7 * 365 }),
    stayDays: withDischarge ? fc.integer({ min: -40, max: 40 }) : fc.constant(-1),
    eligible: amountArb,
  });

function toStays(start: string, specs: StaySpec[]): Stay[] {
  return specs.map((s, i) => {
    const admission = addDays(start, s.day);
    const stay: Stay = { id: `s${i}`, admission, eligible: s.eligible };
    if (s.stayDays >= 0) stay.discharge = addDays(admission, s.stayDays);
    return stay;
  });
}

function caseArb(withDischarge: boolean, maxStays = 12) {
  return fc
    .record({
      policy: policyArb,
      start: startArb,
      sumInsured: fc.integer({ min: 0, max: 2_000_000 }),
      deductible: fc.integer({ min: 0, max: 1_000_000 }),
      specs: fc.array(staySpecArb(withDischarge), { maxLength: maxStays }),
    })
    .map(({ policy, start, sumInsured, deductible, specs }) => ({
      policy,
      scenario: { policyId: policy.id, start, sumInsured, deductible, stays: toStays(start, specs) } as Scenario,
    }));
}

const certain = (results: StayResult[]) => results.filter((r) => r.status !== "cannot_say");
const eligibleOf = (scenario: Scenario) => new Map(scenario.stays.map((s) => [s.id, s.eligible]));

function deductiblePeriod(policy: PolicyConfig, year: number): number {
  return policy.deductibleReset === "policy_year" ? year : Math.floor(year / policy.termYears);
}

describe("properties", () => {
  it("payout never exceeds the eligible amount after deductible, nor the cover left", async () => {
    await fc.assert(
      fc.property(caseArb(true), ({ policy, scenario }) => {
        const eligible = eligibleOf(scenario);
        for (const r of certain(simulate(policy, scenario).stays)) {
          const e = eligible.get(r.stayId) as number;
          expect(r.payout).toBeLessThanOrEqual(e - (r.deductibleUsed as number));
          expect(r.payout).toBeLessThanOrEqual(r.coverBefore as number);
          expect(r.payout).toBeGreaterThanOrEqual(0);
        }
      }),
    );
  });

  it("every ledger balances", async () => {
    await fc.assert(
      fc.property(caseArb(false), ({ policy, scenario }) => {
        const result = simulate(policy, scenario);
        const eligible = eligibleOf(scenario);
        let previous: StayResult | null = null;
        const paidPerYear = new Map<number, number>();
        const usedPerPeriod = new Map<number, number>();

        for (const r of result.stays) {
          const e = eligible.get(r.stayId) as number;
          const values = [r.deductibleBefore, r.deductibleUsed, r.deductibleAfter, r.coverBefore, r.payout, r.coverAfter, r.notPaid];
          for (const v of values) expect(Number.isSafeInteger(v) && (v as number) >= 0).toBe(true);
          const year = r.policyYear as number;
          const period = deductiblePeriod(policy, year);
          expect(r.deductibleUsed).toBe(Math.min(e, r.deductibleBefore as number));
          expect(r.deductibleAfter).toBe((r.deductibleBefore as number) - (r.deductibleUsed as number));
          expect(r.coverAfter).toBe((r.coverBefore as number) - (r.payout as number));
          expect(r.notPaid).toBe(e - (r.payout as number));

          const prevYear = previous?.policyYear ?? null;
          const sameYear = prevYear === year;
          const samePeriod = prevYear !== null && deductiblePeriod(policy, prevYear) === period;
          expect(r.coverBefore).toBe(sameYear ? previous?.coverAfter : scenario.sumInsured);
          expect(r.deductibleBefore).toBe(samePeriod ? previous?.deductibleAfter : scenario.deductible);

          paidPerYear.set(year, (paidPerYear.get(year) ?? 0) + (r.payout as number));
          usedPerPeriod.set(period, (usedPerPeriod.get(period) ?? 0) + (r.deductibleUsed as number));
          previous = r;
        }
        for (const paid of paidPerYear.values()) expect(paid).toBeLessThanOrEqual(scenario.sumInsured);
        for (const used of usedPerPeriod.values()) expect(used).toBeLessThanOrEqual(scenario.deductible);
        const sum = (xs: (number | null)[]) => xs.reduce<number>((a, b) => a + (b as number), 0);
        expect(result.totalPayout).toBe(sum(result.stays.map((r) => r.payout)));
        expect(result.totalEligible).toBe(sum(scenario.stays.map((s) => s.eligible)));
      }),
    );
  });

  it("reordering input with distinct admission dates gives the same result for every stay", async () => {
    const arb = fc
      .record({
        policy: policyArb,
        start: startArb,
        specs: fc.uniqueArray(staySpecArb(true), { maxLength: 10, selector: (s) => s.day }),
      })
      .chain(({ policy, start, specs }) => {
        const scenario: Scenario = { policyId: policy.id, start, sumInsured: 500000, deductible: 200000, stays: toStays(start, specs) };
        return fc.record({
          policy: fc.constant(policy),
          scenario: fc.constant(scenario),
          shuffled: fc.shuffledSubarray(scenario.stays, { minLength: scenario.stays.length }),
        });
      });
    await fc.assert(
      fc.property(arb, ({ policy, scenario, shuffled }) => {
        expect(simulate(policy, { ...scenario, stays: shuffled })).toEqual(simulate(policy, scenario));
      }),
    );
  });

  it("reordering same-day stays changes no daily total and no end-of-day balance", async () => {
    // Within one day, which stay uses the deductible first depends on input order,
    // but the day's total payout and the balances after it do not.
    const arb = caseArb(false).chain(({ policy, scenario }) =>
      fc.record({
        policy: fc.constant(policy),
        scenario: fc.constant({ ...scenario, stays: scenario.stays.map((s, i) => ({ ...s, admission: addDays(scenario.start, (i % 4) * 200) })) }),
      }),
    ).chain(({ policy, scenario }) =>
      fc.record({
        policy: fc.constant(policy),
        scenario: fc.constant(scenario),
        shuffled: fc.shuffledSubarray(scenario.stays, { minLength: scenario.stays.length }),
      }),
    );
    const byDay = (scenario: Scenario, result: ScenarioResult) => {
      const admission = new Map(scenario.stays.map((s) => [s.id, s.admission]));
      const days = new Map<string, { payout: number; coverAfter: number | null; deductibleAfter: number | null }>();
      for (const r of result.stays) {
        const day = admission.get(r.stayId) as string;
        const d = days.get(day) ?? { payout: 0, coverAfter: null, deductibleAfter: null };
        days.set(day, { payout: d.payout + (r.payout as number), coverAfter: r.coverAfter, deductibleAfter: r.deductibleAfter });
      }
      return days;
    };
    await fc.assert(
      fc.property(arb, ({ policy, scenario, shuffled }) => {
        const reordered = { ...scenario, stays: shuffled };
        expect(byDay(reordered, simulate(policy, reordered))).toEqual(byDay(scenario, simulate(policy, scenario)));
      }),
    );
  });

  it("an earlier bill in the same deductible period lowers a later payout only down to the cover left", async () => {
    // Exact property: with E added before S in S's deductible period,
    //   payout'(S) >= min(payout(S), coverBefore'(S)).
    // The extra bill can only use up deductible (which never lowers S's payout)
    // or cover (which can cap S's payout at what is left).
    const arb = caseArb(false, 8).chain(({ policy, scenario }) =>
      fc.record({
        policy: fc.constant(policy),
        scenario: fc.constant(scenario),
        targetDay: fc.integer({ min: 1, max: 7 * 365 }),
        targetEligible: amountArb,
        extraFraction: fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }),
        extraEligible: amountArb,
      }),
    );
    await fc.assert(
      fc.property(arb, ({ policy, scenario, targetDay, targetEligible, extraFraction, extraEligible }) => {
        const targetDate = addDays(scenario.start, targetDay);
        const year = policyYearOf(scenario.start, targetDate);
        const firstYear = policy.deductibleReset === "policy_year" ? year : Math.floor(year / policy.termYears) * policy.termYears;
        const periodStart = anniversary(scenario.start, firstYear);
        const span = daysBetween(periodStart, targetDate);
        fc.pre(span > 0);
        const extraDate = addDays(periodStart, Math.floor(extraFraction * span));

        const base: Scenario = { ...scenario, stays: [...scenario.stays, { id: "target", admission: targetDate, eligible: targetEligible }] };
        const withExtra: Scenario = { ...base, stays: [...base.stays, { id: "extra", admission: extraDate, eligible: extraEligible }] };
        const before = simulate(policy, base).stays.find((r) => r.stayId === "target") as StayResult;
        const after = simulate(policy, withExtra).stays.find((r) => r.stayId === "target") as StayResult;

        expect(after.payout as number).toBeGreaterThanOrEqual(Math.min(before.payout as number, after.coverBefore as number));
        expect(after.deductibleBefore as number).toBeLessThanOrEqual(before.deductibleBefore as number);
      }),
    );
  });

  it("a bill in an earlier deductible period changes nothing later", async () => {
    const arb = caseArb(false, 8).chain(({ policy, scenario }) =>
      fc.record({ policy: fc.constant(policy), scenario: fc.constant(scenario), day: fc.integer({ min: 0, max: 7 * 365 }), eligible: amountArb }),
    );
    await fc.assert(
      fc.property(arb, ({ policy, scenario, day, eligible }) => {
        const extraDate = addDays(scenario.start, day);
        const extraPeriod = deductiblePeriod(policy, policyYearOf(scenario.start, extraDate));
        // Numbers only: the trace may say "reset" instead of "start" once an earlier stay exists.
        const later = (result: ScenarioResult) =>
          result.stays
            .filter((r) => r.stayId !== "extra" && deductiblePeriod(policy, r.policyYear as number) > extraPeriod)
            .map(({ trace: _trace, ...numbers }) => numbers);
        const withExtra = { ...scenario, stays: [...scenario.stays, { id: "extra", admission: extraDate, eligible }] };
        expect(later(simulate(policy, withExtra))).toEqual(later(simulate(policy, scenario)));
      }),
    );
  });

  it("numbers reported despite an uncertain stay hold wherever that stay is charged", async () => {
    // Soundness of cannot_say: try each uncertain stay at its admission date, at
    // every anniversary it crosses, and at its discharge date.
    await fc.assert(
      fc.property(caseArb(true, 8), ({ policy, scenario }) => {
        const result = simulate(policy, scenario);
        const crossing = scenario.stays.filter(
          (s) => s.discharge !== undefined && policyYearOf(scenario.start, s.discharge) > policyYearOf(scenario.start, s.admission),
        );
        fc.pre(crossing.length > 0 && crossing.length <= 3);

        const options = crossing.map((s) => {
          const from = policyYearOf(scenario.start, s.admission);
          const to = policyYearOf(scenario.start, s.discharge as string);
          const dates = [s.admission, s.discharge as string];
          for (let n = from + 1; n <= to; n++) dates.push(anniversary(scenario.start, n));
          return dates;
        });
        const assignments = options.reduce<string[][]>((acc, dates) => acc.flatMap((a) => dates.map((d) => [...a, d])), [[]]);

        for (const assignment of assignments) {
          const moved = new Map(crossing.map((s, i) => [s.id, assignment[i] as string]));
          const stays = scenario.stays.map((s) => (moved.has(s.id) ? { id: s.id, admission: moved.get(s.id) as string, eligible: s.eligible } : s));
          const alternative = new Map(simulate(policy, { ...scenario, stays }).stays.map((r) => [r.stayId, r]));
          for (const r of certain(result.stays)) {
            const alt = alternative.get(r.stayId) as StayResult;
            expect({ id: r.stayId, payout: alt.payout, cover: alt.coverBefore, deductible: alt.deductibleBefore }).toEqual({
              id: r.stayId,
              payout: r.payout,
              cover: r.coverBefore,
              deductible: r.deductibleBefore,
            });
          }
        }
      }),
      { numRuns: 300 },
    );
  });

  it("is deterministic and leaves its input untouched", async () => {
    await fc.assert(
      fc.property(caseArb(true), ({ policy, scenario }) => {
        const copy = structuredClone(scenario);
        const first = simulate(policy, scenario);
        expect(simulate(policy, scenario)).toEqual(first);
        expect(simulate(policy, copy)).toEqual(first);
        expect(scenario).toEqual(copy);
      }),
    );
  });
});
