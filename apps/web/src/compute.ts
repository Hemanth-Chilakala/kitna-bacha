// Runs the engine on a ready draft: one run per reading of the policy.
import type { PolicyConfig, Rupees, ScenarioResult, StayResult } from "./types.ts";
import { nextPayout, simulate } from "./engine-adapter.ts";
import { deductiblePeriodStart, type Ready } from "./draft.ts";

export const NEXT_ID = "__next__";

export interface Run {
  label: string | null;
  policy: PolicyConfig;
  sim: ScenarioResult;
  byId: Map<string, StayResult>;
  next: StayResult;
  /** When earlier stays are "not sure": the next payout if the deductible was already fully used. */
  ifDeductibleUsed: StayResult | null;
}

function nextFor(policy: PolicyConfig, r: Ready, extra: { id: string; admission: string; eligible: Rupees }[] = []): StayResult {
  const sc = { ...r.scenario, stays: [...r.scenario.stays, ...extra] };
  if (!r.next.crossesTo && !extra.length) return nextPayout(policy, sc, r.next.eligible, r.next.date);
  // A next bill that may run across an anniversary is placed with a discharge on that anniversary.
  const stay = r.next.crossesTo
    ? { id: NEXT_ID, admission: r.next.date, discharge: r.next.crossesTo, eligible: r.next.eligible }
    : { id: NEXT_ID, admission: r.next.date, eligible: r.next.eligible };
  return simulate(policy, { ...sc, stays: [...sc.stays, stay] }).stays.find((s) => s.stayId === NEXT_ID)!;
}

export function runAll(r: Ready, earlierUnsure: boolean): Run[] {
  return r.variants.map(({ label, policy }) => {
    const sim = simulate(policy, r.scenario);
    const next = nextFor(policy, r);
    let ifDeductibleUsed: StayResult | null = null;
    if (earlierUnsure) {
      const from = deductiblePeriodStart(policy, r.scenario.start, r.next.date);
      ifDeductibleUsed = nextFor(policy, r, [{ id: "__earlier__", admission: from, eligible: r.scenario.deductible }]);
    }
    return { label, policy, sim, byId: new Map(sim.stays.map((x) => [x.stayId, x])), next, ifDeductibleUsed };
  });
}
