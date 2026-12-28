import { lengthsOffered } from "../engine-adapter.ts";
import type { PolicyConfig, Stay, StayResult } from "../types.ts";
import { grouped, rs } from "../format.ts";
import { isIsoDate, showDate } from "../dates.ts";

/** Stays are numbered in admission order, as the engine takes them. */
export function numbering(stays: readonly { id: string; admission: string }[]): Map<string, number> {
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

/**
 * What happened to the rupees of one bill. Contract rule 8: "paid" is not "the whole bill was paid".
 * countsForNext: whether the same deductible period is still running on the next bill's date.
 */
export function statusLine(r: StayResult, eligible: number, countsForNext: boolean): string {
  const ded = r.deductibleUsed ?? 0;
  const notPaid = r.notPaid ?? 0;
  const more = r.mayAdd.length ? " Additional cover may apply: see the working." : "";
  switch (r.status) {
    case "paid":
      return ded > 0
        ? `${rs(ded)} went towards the deductible. The super top-up paid the other ${rs(eligible - ded)}.`
        : "The deductible was already used up, so the super top-up paid all of it.";
    case "part_paid":
      return `Base cover ran out. ${ded > 0 ? `${rs(ded)} went towards the deductible and ` : ""}${rs(notPaid - ded)} was over the base cover left.${more}`;
    case "below_deductible":
      return countsForNext
        ? "Paid ₹0. All of it went towards the deductible, which is still running on the next bill’s date, so it counts for the next bill."
        : "Paid ₹0. All of it went towards the deductible for its period. That period has ended by the next bill’s date.";
    case "cover_exhausted": return `Paid ₹0. The base cover for this policy year was already used up.${more}`;
    case "cannot_say": return "Cannot say.";
  }
}

/** "₹2,50,000", or "Base calculation: ₹2,50,000" when a bonus or refill could add to it (contract rule 9). */
export function payText(r: StayResult): string {
  if (r.payout === null) return "Cannot say";
  return r.mayAdd.length ? `Base calculation: ${rs(r.payout)}` : rs(r.payout);
}

/** Exact rupees for screen readers and the dock: "2,50,000 rupees". */
export function sayExact(n: number): string {
  return `${grouped(n)} rupees`;
}

/** Totals that include a base-calculation payout say so too. */
export function totalText(results: readonly StayResult[], total: number | null): string {
  if (total === null) return "Cannot say";
  return results.some((r) => r.mayAdd.length) ? `Base calculation: ${rs(total)}` : rs(total);
}

export function resetWords(p: PolicyConfig): string {
  return p.deductibleReset === "policy_year"
    ? "Deductible starts again every policy year."
    : `Deductible starts again when the policy period ends (${(lengthsOffered(p.id) ?? [p.termYears]).join(" or ")} years); cover refills every year.`;
}

export function hasDischarge(s: Stay): boolean {
  return s.discharge !== undefined;
}
