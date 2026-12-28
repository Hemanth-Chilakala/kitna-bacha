/** Which board items a scenario result depends on, read from the engine's trace. */
import type { PolicyConfig, ScenarioResult } from "@kitna-bacha/engine";
import { ITEMS, KINDS } from "./format.ts";
import { sha256 } from "./text.ts";

/**
 * The rules named in the trace, plus two that the trace leaves implicit:
 * - a deductible carried into a new policy year depends on deductibleReset,
 *   although the trace step names only deductibleScope;
 * - a payout limited by cover depends on every cover addition, because each
 *   one decides whether the payout is marked "at least".
 * A result with any cannot_say stay is treated as depending on everything.
 */
export function itemsUsed(_policy: PolicyConfig, result: ScenarioResult): Set<string> {
  if (result.stays.some((s) => s.status === "cannot_say")) return new Set(ITEMS);
  const used = new Set<string>();
  let lastYear: number | null = null;
  for (const stay of result.stays) {
    for (const t of stay.trace) used.add(t.rule);
    if (stay.trace.some((t) => t.step === "cover_limit_applied")) for (const k of KINDS) used.add(`addition:${k}`);
    const carried = stay.trace.some((t) => t.step === "deductible_carried_forward");
    if (carried && lastYear !== null && stay.policyYear !== lastYear) used.add("deductibleReset");
    lastYear = stay.policyYear;
  }
  return used;
}

/** A short fingerprint of what a result says: status, payout and mayAdd of each stay. */
export function digest(result: ScenarioResult): string {
  const stays = result.stays.map((s) => [s.stayId, s.status, s.payout, s.mayAdd.map((a) => a.kind)]);
  return sha256(JSON.stringify([stays, result.totalPayout])).slice(0, 12);
}
