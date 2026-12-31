/** Which board items a scenario result depends on, read from the engine's trace. */
import type { PolicyConfig, ScenarioResult } from "@kitna-bacha/engine";
import { ITEMS, KINDS } from "./format.ts";
import { sha256 } from "./text.ts";

/**
 * The rules named in the trace, plus one that the trace leaves implicit: a
 * payout limited by cover depends on every cover addition, because each one
 * decides whether the payout is marked as a base calculation that additional cover may raise.
 * A result with any cannot_say stay is treated as depending on everything.
 */
export function itemsUsed(_policy: PolicyConfig, result: ScenarioResult): Set<string> {
  if (result.stays.some((s) => s.status === "cannot_say")) return new Set(ITEMS);
  const used = new Set<string>();
  for (const stay of result.stays) {
    for (const t of stay.trace) used.add(t.rule);
    if (stay.trace.some((t) => t.step === "cover_limit_applied")) for (const k of KINDS) used.add(`addition:${k}`);
  }
  return used;
}

/**
 * A short fingerprint of what a result says. For each stay: status, policy
 * year and term, every balance (deductible before, used and after; cover
 * before and after), payout, not paid, and the kinds in mayAdd; then the
 * total payout. Reasons and trace steps are left out.
 */
export function digest(result: ScenarioResult): string {
  const stays = result.stays.map((s) => [
    s.stayId, s.status, s.policyYear, s.policyTerm,
    s.deductibleBefore, s.deductibleUsed, s.deductibleAfter, s.coverBefore, s.payout, s.coverAfter, s.notPaid,
    s.mayAdd.map((a) => a.kind),
  ]);
  return sha256(JSON.stringify([stays, result.totalPayout])).slice(0, 12);
}
