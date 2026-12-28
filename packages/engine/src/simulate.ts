import { anniversary, isValidIsoDate, policyYearOf } from "./dates.ts";
import type {
  ClauseRef,
  CoverAddition,
  IsoDate,
  PolicyConfig,
  RuleKey,
  Rupees,
  Scenario,
  ScenarioResult,
  Stay,
  StayResult,
  StayStatus,
  TraceStep,
} from "./types.ts";
import { assertValid } from "./validate.ts";

/** A stay with its position in admission order and its policy years. */
interface PlacedStay {
  stay: Stay;
  year: number;
  term: number;
  /** Policy year of discharge; equals year when there is no discharge date. */
  lastYear: number;
}

/** Balances after the most recent stay that was charged. */
interface Ledger {
  year: number;
  deductiblePeriod: number;
  cover: Rupees;
  deductible: Rupees;
}

function termOf(policy: PolicyConfig, year: number): number {
  return Math.floor(year / policy.termYears);
}

function deductiblePeriodOf(policy: PolicyConfig, year: number): number {
  return policy.deductibleReset === "policy_year" ? year : termOf(policy, year);
}

function step(policy: PolicyConfig, rule: RuleKey, name: string, amount: Rupees): TraceStep {
  const clauses: ClauseRef[] = policy.clauses?.[rule] ?? [];
  return { rule, step: name, amount, clauses };
}

function place(policy: PolicyConfig, start: IsoDate, stay: Stay): PlacedStay {
  const year = policyYearOf(start, stay.admission);
  const lastYear = stay.discharge === undefined ? year : policyYearOf(start, stay.discharge);
  return { stay, year, term: termOf(policy, year), lastYear };
}

function crossesAnniversary(placed: PlacedStay): boolean {
  return placed.lastYear > placed.year;
}

/**
 * An uncertain stay could be charged to any policy year from its admission to
 * its discharge. A later stay depends on it when the two could share a balance:
 * - the later stay is in one of those years, so it may share the cover; or
 * - its deductible period holds some but not all of those years, so the
 *   deductible it starts with may or may not include the uncertain stay.
 * When the deductible period holds all of those years, the uncertain stay is
 * counted against that deductible whichever year it lands in, and the cover has
 * reset since, so the later stay's balances are certain.
 */
function dependsOn(policy: PolicyConfig, later: PlacedStay, uncertain: PlacedStay): boolean {
  if (later.year <= uncertain.lastYear) return true;
  const period = deductiblePeriodOf(policy, later.year);
  const holdsFirst = deductiblePeriodOf(policy, uncertain.year) === period;
  const holdsLast = deductiblePeriodOf(policy, uncertain.lastYear) === period;
  return holdsFirst !== holdsLast;
}

function statusOf(eligible: Rupees, deductibleUsed: Rupees, payout: Rupees): StayStatus {
  if (eligible - deductibleUsed === 0) return "below_deductible";
  if (payout === 0) return "cover_exhausted";
  return payout === eligible - deductibleUsed ? "paid" : "part_paid";
}

/** Features that could have raised a payout limited by cover. */
function additionsFor(policy: PolicyConfig, year: number, paidYears: ReadonlySet<number>): CoverAddition[] {
  const claimFreeYearBefore = Array.from({ length: year }, (_, y) => y).some((y) => !paidYears.has(y));
  return policy.coverAdditions.filter(({ kind }) => {
    switch (kind) {
      case "yearly_bonus": return year > 0;
      // The wording does not say if a claim paid at zero ends a claim-free year, so assume it may not.
      case "claim_free_bonus": return claimFreeYearBefore;
      // A recharge refills cover only after it is used up, and a single claim is capped at the
      // sum insured plus bonus (Care General Condition 4(II), wording p.8; 3.1.4(i), p.11), so it
      // can only help a stay after an earlier paid stay in the same policy year.
      case "recharge": return paidYears.has(year);
      case "optional_restore": return paidYears.has(year);
    }
  });
}

/** Opening balances for a stay, with the trace steps that explain them. */
function openBalances(policy: PolicyConfig, scenario: Scenario, ledger: Ledger | null, placed: PlacedStay) {
  const trace: TraceStep[] = [];
  const period = deductiblePeriodOf(policy, placed.year);
  let cover: Rupees;
  let deductible: Rupees;

  if (ledger === null) {
    cover = scenario.sumInsured;
    trace.push(step(policy, "coverLimit", "cover_start", cover));
  } else if (ledger.year !== placed.year) {
    cover = scenario.sumInsured;
    trace.push(step(policy, "coverReset", "cover_reset", cover));
  } else {
    cover = ledger.cover;
    trace.push(step(policy, "coverLimit", "cover_carried_forward", cover));
  }

  if (ledger === null) {
    deductible = scenario.deductible;
    trace.push(step(policy, "deductibleScope", "deductible_start", deductible));
  } else if (ledger.deductiblePeriod !== period) {
    deductible = scenario.deductible;
    trace.push(step(policy, "deductibleReset", "deductible_reset", deductible));
  } else {
    deductible = ledger.deductible;
    // A new policy year began but the deductible did not start again: the reset rule explains why.
    if (ledger.year !== placed.year) trace.push(step(policy, "deductibleReset", "deductible_not_reset", deductible));
    trace.push(step(policy, "deductibleScope", "deductible_carried_forward", deductible));
  }

  return { cover, deductible, period, trace };
}

function cannotSay(placed: PlacedStay, reason: string, trace: TraceStep[], yearKnown: boolean): StayResult {
  return {
    stayId: placed.stay.id,
    status: "cannot_say",
    reason,
    policyYear: yearKnown ? placed.year : null,
    policyTerm: yearKnown ? placed.term : null,
    deductibleBefore: null,
    deductibleUsed: null,
    deductibleAfter: null,
    coverBefore: null,
    payout: null,
    coverAfter: null,
    notPaid: null,
    mayAdd: [],
    trace,
  };
}

function crossingReason(start: IsoDate, placed: PlacedStay): string {
  const { stay, year, lastYear } = placed;
  const anniversaries = [];
  for (let n = year + 1; n <= lastYear; n++) anniversaries.push(anniversary(start, n));
  return (
    `Admitted ${stay.admission} and discharged ${stay.discharge}, across the policy anniversary on ${anniversaries.join(" and ")}. ` +
    `It is not certain which policy year's cover and deductible the insurer will use, so the payout cannot be stated.`
  );
}

function dependentReason(policy: PolicyConfig, start: IsoDate, placed: PlacedStay, blockers: PlacedStay[]): string {
  const names = blockers.map((b) => `"${b.stay.id}"`).join(", ");
  const sharesCover = blockers.some((b) => placed.year <= b.lastYear);
  const termStart = anniversary(start, placed.term * policy.termYears);
  const why = sharesCover
    ? "may be charged to the same policy year as this stay"
    : `may or may not count against the deductible for the policy term that began ${termStart}`;
  const [noun, verb] = blockers.length === 1 ? ["stay", "runs"] : ["stays", "run"];
  return (
    `Depends on ${noun} ${names}, which ${verb} across a policy anniversary and ${why}. ` +
    `The cover and deductible left for this stay are therefore not certain.`
  );
}

/** Runs the ledger over every stay in admission order. Throws on invalid input. */
export function simulate(policy: PolicyConfig, scenario: Scenario): ScenarioResult {
  assertValid(policy, scenario);

  // Stable sort: stays admitted on the same day keep their input order.
  const ordered = scenario.stays
    .map((stay) => place(policy, scenario.start, stay))
    .sort((a, b) => (a.stay.admission < b.stay.admission ? -1 : a.stay.admission > b.stay.admission ? 1 : 0));

  const uncertain: PlacedStay[] = [];
  /** Policy years with a payout above zero that is certain. */
  const paidYears = new Set<number>();
  let ledger: Ledger | null = null;

  const stays = ordered.map((placed): StayResult => {
    const { stay } = placed;

    // Every stay is charged at its admission date. For an uncertain stay that
    // is one possible placement; stays whose balances would differ under
    // another placement are reported as cannot_say below, so the numbers that
    // are reported do not depend on this choice.
    const opening = openBalances(policy, scenario, ledger, placed);
    const deductibleUsed = Math.min(stay.eligible, opening.deductible);
    const excess = stay.eligible - deductibleUsed;
    const payout = Math.min(excess, opening.cover);
    ledger = {
      year: placed.year,
      deductiblePeriod: opening.period,
      cover: opening.cover - payout,
      deductible: opening.deductible - deductibleUsed,
    };

    if (crossesAnniversary(placed)) {
      uncertain.push(placed);
      return cannotSay(placed, crossingReason(scenario.start, placed), [step(policy, "claimDate", "crosses_anniversary", stay.eligible)], false);
    }

    const blockers = uncertain.filter((u) => dependsOn(policy, placed, u));
    if (blockers.length > 0) {
      const trace = blockers.map((b) => step(policy, "claimDate", "depends_on_uncertain_stay", b.stay.eligible));
      return cannotSay(placed, dependentReason(policy, scenario.start, placed, blockers), trace, true);
    }

    const trace = [...opening.trace, step(policy, "deductibleScope", "deductible_applied", deductibleUsed)];
    if (payout < excess) trace.push(step(policy, "coverLimit", "cover_limit_applied", excess - payout));
    trace.push(step(policy, "coverLimit", "payout", payout));
    const mayAdd = payout < excess ? additionsFor(policy, placed.year, paidYears) : [];
    if (payout > 0) paidYears.add(placed.year);

    return {
      stayId: stay.id,
      status: statusOf(stay.eligible, deductibleUsed, payout),
      reason: null,
      policyYear: placed.year,
      policyTerm: placed.term,
      deductibleBefore: opening.deductible,
      deductibleUsed,
      deductibleAfter: opening.deductible - deductibleUsed,
      coverBefore: opening.cover,
      payout,
      coverAfter: opening.cover - payout,
      notPaid: stay.eligible - payout,
      mayAdd,
      trace,
    };
  });

  const totalEligible = ordered.reduce((sum, p) => sum + p.stay.eligible, 0);
  const certain = stays.every((r) => r.payout !== null);
  const totalPayout = certain ? stays.reduce((sum, r) => sum + (r.payout ?? 0), 0) : null;

  return { policyId: policy.id, stays, totalEligible, totalPayout };
}

function freshId(stays: Stay[]): string {
  const taken = new Set(stays.map((s) => s.id));
  let id = "next";
  for (let n = 2; taken.has(id); n++) id = `next-${n}`;
  return id;
}

/** What one more bill, admitted on the given date, would be paid on top of the history. */
export function nextPayout(policy: PolicyConfig, scenario: Scenario, eligible: Rupees, admission: IsoDate): StayResult {
  assertValid(policy, scenario);
  const id = freshId(scenario.stays);
  const result = simulate(policy, { ...scenario, stays: [...scenario.stays, { id, admission, eligible }] });
  const next = result.stays.find((r) => r.stayId === id);
  if (!next) throw new Error("The new stay is missing from the result.");
  return next;
}

/**
 * Balances left on a date, after every stay admitted on or before that date.
 * Null before the start date, or when an uncertain stay makes them unknown.
 */
export function balancesOn(
  policy: PolicyConfig,
  scenario: Scenario,
  date: IsoDate,
): { cover: Rupees; deductible: Rupees; policyYear: number; policyTerm: number } | null {
  assertValid(policy, scenario);
  if (!isValidIsoDate(date)) throw new Error(`Not a valid calendar date: ${JSON.stringify(date)}`);
  if (date < scenario.start) return null;

  // A zero-rupee probe stay sees exactly the balances open on that date.
  const probe = nextPayout(policy, scenario, 0, date);
  if (probe.status === "cannot_say") return null;
  return {
    cover: probe.coverBefore as Rupees,
    deductible: probe.deductibleBefore as Rupees,
    policyYear: probe.policyYear as number,
    policyTerm: probe.policyTerm as number,
  };
}
