import type { PolicyConfig, Stay, StayResult } from "../types.ts";
import { rs } from "../format.ts";
import { isIsoDate, showDate } from "../dates.ts";

/** Stays are numbered in admission order, as the engine takes them. */
export function numbering(stays: readonly Stay[]): Map<string, number> {
  const sorted = stays.map((s, i) => ({ s, i })).sort((a, b) => (a.s.admission < b.s.admission ? -1 : a.s.admission > b.s.admission ? 1 : a.i - b.i));
  return new Map(sorted.map(({ s }, i) => [s.id, i + 1]));
}

/** Engine reasons name stays by id and dates in ISO form; make them readable. */
export function plainReason(reason: string | null, names: Map<string, number>): string {
  if (!reason) return "The documents do not settle this case.";
  return reason
    .replace(/"([^"]+)"/g, (m, id: string) => (names.has(id) ? `stay ${names.get(id)}` : id === "__next__" ? "the next bill" : m))
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, (d) => (isIsoDate(d) ? showDate(d) : d));
}

export function statusLine(r: StayResult, eligible: number): string {
  switch (r.status) {
    case "paid": return "Paid in full.";
    case "part_paid":
      return (r.deductibleUsed ?? 0) > 0
        ? `${rs(r.deductibleUsed ?? 0)} went towards the deductible first.`
        : `Cover ran short: ${rs(eligible - (r.payout ?? 0))} not paid.`;
    case "below_deductible": return "Paid ₹0. All of it went towards the deductible, so it still counts.";
    case "cover_exhausted": return "Paid ₹0. The cover for this policy year is used up.";
    case "cannot_say": return "Cannot say.";
  }
}

export function resetWords(p: PolicyConfig): string {
  return p.deductibleReset === "policy_year"
    ? "Deductible starts again every policy year."
    : `Deductible starts again every ${p.termYears} years; cover refills every year.`;
}
