import type { PolicyConfig, Stay, StayResult } from "../types.ts";
import { rs, rsWords } from "../format.ts";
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

/** What happened to the rupees of one bill. Contract rule 8: "paid" is not "the whole bill was paid". */
export function statusLine(r: StayResult, eligible: number): string {
  const ded = r.deductibleUsed ?? 0;
  const notPaid = r.notPaid ?? 0;
  const more = r.mayAdd.length ? " It could be more: see the working." : "";
  switch (r.status) {
    case "paid":
      return ded > 0
        ? `${rs(ded)} went towards the deductible. The policy paid the other ${rs(eligible - ded)}.`
        : "The deductible was already used up, so the policy paid all of it.";
    case "part_paid":
      return `Cover ran out. ${ded > 0 ? `${rs(ded)} went towards the deductible and ` : ""}${rs(notPaid - ded)} was over the cover left.${more}`;
    case "below_deductible": return "Paid ₹0. All of it went towards the deductible, so it still counts for the next bill.";
    case "cover_exhausted": return `Paid ₹0. The cover for this policy year was already used up.${more}`;
    case "cannot_say": return "Cannot say.";
  }
}

/** "₹2,50,000", or "At least ₹2,50,000" when a bonus or refill could add to it (contract rule 9). */
export function payText(r: StayResult): string {
  if (r.payout === null) return "Cannot say";
  return r.mayAdd.length ? `At least ${rs(r.payout)}` : rs(r.payout);
}

export function payWords(r: StayResult): string {
  if (r.payout === null) return "cannot say";
  return r.mayAdd.length ? `at least ${rsWords(r.payout)}` : rsWords(r.payout);
}

/** Totals that include an "at least" payout are "at least" too. */
export function totalText(rs_: readonly StayResult[], total: number | null): string {
  if (total === null) return "Cannot say";
  return rs_.some((r) => r.mayAdd.length) ? `At least ${rs(total)}` : rs(total);
}

export function resetWords(p: PolicyConfig): string {
  return p.deductibleReset === "policy_year"
    ? "Deductible starts again every policy year."
    : `Deductible starts again every ${p.termYears} years; cover refills every year.`;
}
