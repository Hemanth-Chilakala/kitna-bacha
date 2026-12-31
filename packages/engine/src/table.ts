import { formatRupees } from "./format.ts";
import type { PolicyConfig, Rupees, Scenario, ScenarioResult } from "./types.ts";

const STATUS_LABEL = {
  paid: "paid above deductible",
  part_paid: "cover ran out",
  below_deductible: "below deductible",
  cover_exhausted: "cover used up",
  cannot_say: "cannot say",
} as const;

function money(value: Rupees | null): string {
  return value === null ? "?" : formatRupees(value);
}

/** Plain-text report of a simulation: a header, one row per stay, totals, reasons. */
export function renderTable(policy: PolicyConfig, scenario: Scenario, result: ScenarioResult): string {
  const byId = new Map(scenario.stays.map((s) => [s.id, s]));
  const header = ["Stay", "Admitted", "Discharged", "Year", "Eligible", "Deductible left", "Deductible used", "Cover left", "Payout", "Not paid", "Status"];
  const rows = result.stays.map((r) => {
    const stay = byId.get(r.stayId);
    return [
      r.stayId,
      stay?.admission ?? "",
      stay?.discharge ?? "-",
      r.policyYear === null ? "?" : String(r.policyYear + 1),
      money(stay?.eligible ?? null),
      money(r.deductibleBefore),
      money(r.deductibleUsed),
      money(r.coverBefore),
      (r.mayAdd.length > 0 ? "base calc. " : "") + money(r.payout),
      money(r.notPaid),
      STATUS_LABEL[r.status],
    ];
  });

  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((row) => (row[i] ?? "").length)));
  const leftAligned = new Set([0, 1, 2, 10]);
  const line = (cells: string[]) =>
    cells.map((c, i) => (leftAligned.has(i) ? c.padEnd(widths[i] ?? 0) : c.padStart(widths[i] ?? 0))).join("  ").trimEnd();

  const resets =
    policy.deductibleReset === "policy_year"
      ? "every policy year"
      : `every policy term of ${policy.termYears} year${policy.termYears === 1 ? "" : "s"}`;
  const out = [
    `${policy.insurer} ${policy.product}${policy.plan ? ` (${policy.plan})` : ""}`,
    `Start ${scenario.start}, cover ${formatRupees(scenario.sumInsured)} each policy year, deductible ${formatRupees(scenario.deductible)} ${resets}.`,
    "",
    line(header),
    line(widths.map((w) => "-".repeat(w))),
    ...rows.map(line),
    "",
    `Total eligible ${formatRupees(result.totalEligible)}, total payout ${money(result.totalPayout)}.`,
    "Year counts from 1. Deductible left and cover left are the balances before each stay.",
  ];

  const reasons = result.stays.filter((r) => r.reason !== null);
  if (reasons.length > 0) {
    out.push("", "Why some stays cannot be stated:");
    for (const r of reasons) out.push(`- ${r.stayId}: ${r.reason}`);
  }
  const raised = result.stays.filter((r) => r.mayAdd.length > 0);
  if (raised.length > 0) {
    out.push("", "Why some payouts could be higher:");
    for (const r of raised) out.push(`- ${r.stayId}: ${r.mayAdd.map((a) => a.summary).join(" ")}`);
  }
  return out.join("\n");
}
