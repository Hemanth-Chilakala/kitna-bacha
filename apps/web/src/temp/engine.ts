/*
 * TEMPORARY STAND-IN for @kitna-bacha/engine, used only until the real engine is merged.
 * It follows docs/CONTRACT.md closely enough to drive the interface and nothing more.
 * Do not import this file anywhere except src/engine-adapter.ts. Delete it at the merge.
 */
import type {
  ClauseRef, IsoDate, PolicyConfig, Rupees, RuleKey, Scenario, Stay, StayResult, ScenarioResult, TraceStep, Validation,
} from "../types.ts";
import { isIsoDate, policyYearOf, showDate } from "../dates.ts";

const NEXT_ID = "__next__";
const money = (n: unknown): n is Rupees => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;

export function validate(policy: PolicyConfig, s: Scenario): Validation {
  const errors: string[] = [];
  if (s.policyId !== policy.id) errors.push("policyId does not match the policy");
  if (!isIsoDate(s.start)) errors.push("start is not a valid date");
  if (!money(s.sumInsured) || !policy.options.sumInsured.includes(s.sumInsured)) errors.push("sumInsured is not offered");
  if (!money(s.deductible) || !policy.options.deductible.includes(s.deductible)) errors.push("deductible is not offered");
  const ids = new Set<string>();
  for (const st of s.stays) {
    if (ids.has(st.id)) errors.push(`duplicate stay id ${st.id}`);
    ids.add(st.id);
    if (!isIsoDate(st.admission) || st.admission < s.start) errors.push(`stay ${st.id}: admission is invalid or before the start`);
    if (st.discharge !== undefined && (!isIsoDate(st.discharge) || st.discharge < st.admission)) errors.push(`stay ${st.id}: discharge is invalid`);
    if (!money(st.eligible)) errors.push(`stay ${st.id}: eligible must be whole rupees`);
  }
  return errors.length ? { ok: false, errors } : { ok: true };
}

function clauses(policy: PolicyConfig, rule: RuleKey): ClauseRef[] {
  return policy.clauses[rule] ?? [];
}

function run(policy: PolicyConfig, s: Scenario): ScenarioResult {
  const order = s.stays.map((stay, i) => ({ stay, i }))
    .sort((a, b) => (a.stay.admission < b.stay.admission ? -1 : a.stay.admission > b.stay.admission ? 1 : a.i - b.i));
  const period = (n: number) => (policy.deductibleReset === "policy_year" ? n : Math.floor(n / policy.termYears));
  const coverUsed = new Map<number, Rupees>();
  const dedUsed = new Map<number, Rupees>();
  const unknownYears = new Set<number>();
  const unknownPeriods = new Set<number>();
  const out: StayResult[] = [];

  for (const { stay } of order) {
    const n = policyYearOf(s.start, stay.admission);
    const term = Math.floor(n / policy.termYears);
    const p = period(n);
    const blank = {
      stayId: stay.id, policyYear: n, policyTerm: term,
      deductibleBefore: null, deductibleUsed: null, deductibleAfter: null,
      coverBefore: null, payout: null, coverAfter: null, notPaid: null,
    };
    const nd = stay.discharge ? policyYearOf(s.start, stay.discharge) : n;
    if (nd > n) {
      for (let k = n; k <= nd; k++) { unknownYears.add(k); unknownPeriods.add(period(k)); }
      out.push({
        ...blank, status: "cannot_say",
        reason: `This stay runs across a policy anniversary (in ${showDate(stay.admission)}, out ${showDate(stay.discharge!)}). The document does not settle which policy year counts it, so we cannot place it.`,
        trace: [{ rule: "claimDate", step: "crosses_anniversary", amount: stay.eligible, clauses: clauses(policy, "claimDate") }],
      });
      continue;
    }
    if (unknownYears.has(n) || unknownPeriods.has(p)) {
      out.push({
        ...blank, status: "cannot_say",
        reason: "An earlier stay in the same period could not be placed, so the balances before this bill are not known.",
        trace: [{ rule: "claimDate", step: "depends_on_unknown", amount: stay.eligible, clauses: clauses(policy, "claimDate") }],
      });
      continue;
    }
    const deductibleBefore = s.deductible - (dedUsed.get(p) ?? 0);
    const coverBefore = s.sumInsured - (coverUsed.get(n) ?? 0);
    const deductibleUsed = Math.min(stay.eligible, deductibleBefore);
    const rest = stay.eligible - deductibleUsed;
    const payout = Math.min(rest, coverBefore);
    dedUsed.set(p, (dedUsed.get(p) ?? 0) + deductibleUsed);
    coverUsed.set(n, (coverUsed.get(n) ?? 0) + payout);
    const status = rest === 0 ? "below_deductible" : payout === 0 ? "cover_exhausted" : payout === stay.eligible ? "paid" : "part_paid";
    const trace: TraceStep[] = [
      { rule: "claimDate", step: "policy_year_found", amount: 0, clauses: clauses(policy, "claimDate") },
      { rule: "deductibleReset", step: "deductible_before", amount: deductibleBefore, clauses: clauses(policy, "deductibleReset") },
      { rule: "deductibleScope", step: "deductible_applied", amount: deductibleUsed, clauses: clauses(policy, "deductibleScope") },
      { rule: "coverReset", step: "cover_before", amount: coverBefore, clauses: clauses(policy, "coverReset") },
      { rule: "coverLimit", step: "payout", amount: payout, clauses: clauses(policy, "coverLimit") },
    ];
    out.push({
      ...blank, status, reason: null,
      deductibleBefore, deductibleUsed, deductibleAfter: deductibleBefore - deductibleUsed,
      coverBefore, payout, coverAfter: coverBefore - payout, notPaid: stay.eligible - payout, trace,
    });
  }
  const totalEligible = s.stays.reduce((a, b) => a + b.eligible, 0);
  const totalPayout = out.some((r) => r.payout === null) ? null : out.reduce((a, r) => a + (r.payout ?? 0), 0);
  return { policyId: policy.id, stays: out, totalEligible, totalPayout };
}

export function simulate(policy: PolicyConfig, s: Scenario): ScenarioResult {
  const v = validate(policy, s);
  if (!v.ok) throw new Error(v.errors.join("; "));
  return run(policy, s);
}

export function nextPayout(policy: PolicyConfig, s: Scenario, eligible: Rupees, admission: IsoDate): StayResult {
  const next: Stay = { id: NEXT_ID, admission, eligible };
  const r = simulate(policy, { ...s, stays: [...s.stays, next] });
  return r.stays.find((x) => x.stayId === NEXT_ID)!;
}

export function balancesOn(policy: PolicyConfig, s: Scenario, date: IsoDate) {
  const r = nextPayout(policy, s, 0, date);
  if (r.status === "cannot_say" || r.coverBefore === null || r.deductibleBefore === null) return null;
  return { cover: r.coverBefore, deductible: r.deductibleBefore, policyYear: r.policyYear ?? 0, policyTerm: r.policyTerm ?? 0 };
}
