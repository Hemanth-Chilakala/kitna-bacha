import { isValidIsoDate } from "./dates.ts";
import { formatRupees } from "./format.ts";
import type { PolicyConfig, Scenario, Validation } from "./types.ts";

function amountError(label: string, value: unknown): string | null {
  if (typeof value !== "number" || Number.isNaN(value)) return `${label} must be a number of rupees, got ${JSON.stringify(value)}.`;
  if (value < 0) return `${label} cannot be negative, got ${value}.`;
  if (!Number.isInteger(value)) return `${label} must be whole rupees, got ${value}.`;
  if (!Number.isSafeInteger(value)) return `${label} is too large to handle exactly, got ${value}.`;
  return null;
}

function dateError(label: string, value: unknown): string | null {
  if (isValidIsoDate(value)) return null;
  return `${label} must be a real calendar date written YYYY-MM-DD, got ${JSON.stringify(value)}.`;
}

/** Checks the inputs. Every problem found is listed, not just the first. */
export function validate(policy: PolicyConfig, scenario: Scenario): Validation {
  const errors: string[] = [];
  const push = (error: string | null) => {
    if (error) errors.push(error);
  };

  if (![1, 2, 3].includes(policy.termYears)) push(`Policy termYears must be 1, 2 or 3, got ${JSON.stringify(policy.termYears)}.`);
  if (policy.deductibleReset !== "policy_year" && policy.deductibleReset !== "policy_term") {
    push(`Policy deductibleReset must be "policy_year" or "policy_term", got ${JSON.stringify(policy.deductibleReset)}.`);
  }
  if (scenario.policyId !== policy.id) push(`Scenario is for policy "${scenario.policyId}" but the policy given is "${policy.id}".`);

  const startError = dateError("Start date", scenario.start);
  push(startError);

  const sumInsuredError = amountError("Sum insured", scenario.sumInsured);
  push(sumInsuredError);
  const offeredSums = policy.options.complete ? policy.options.sumInsured : [];
  if (!sumInsuredError && offeredSums.length > 0 && !offeredSums.includes(scenario.sumInsured)) {
    push(`Sum insured ${formatRupees(scenario.sumInsured)} is not offered by this policy. Offered: ${offeredSums.map(formatRupees).join(", ")}.`);
  }

  const deductibleError = amountError("Deductible", scenario.deductible);
  push(deductibleError);
  const offeredDeductibles = policy.options.complete ? policy.options.deductible : [];
  if (!deductibleError && offeredDeductibles.length > 0 && !offeredDeductibles.includes(scenario.deductible)) {
    push(`Deductible ${formatRupees(scenario.deductible)} is not offered by this policy. Offered: ${offeredDeductibles.map(formatRupees).join(", ")}.`);
  }

  const pair = policy.options.pairs?.find((p) => p.deductible === scenario.deductible);
  if (pair && offeredSums.includes(scenario.sumInsured) && !pair.sumInsured.includes(scenario.sumInsured)) {
    push(
      `Sum insured ${formatRupees(scenario.sumInsured)} is not offered with a deductible of ${formatRupees(scenario.deductible)}. ` +
        `Offered with it: ${pair.sumInsured.map(formatRupees).join(", ")}.`,
    );
  }

  if (!Array.isArray(scenario.stays)) {
    push("Stays must be a list.");
    return { ok: false, errors };
  }

  const seenIds = new Set<string>();
  let total = 0;
  scenario.stays.forEach((stay, index) => {
    const name = typeof stay?.id === "string" && stay.id !== "" ? `Stay "${stay.id}"` : `Stay ${index + 1}`;
    if (typeof stay?.id !== "string" || stay.id === "") {
      push(`${name} needs a non-empty text id.`);
    } else if (seenIds.has(stay.id)) {
      push(`${name}: the id is used more than once.`);
    } else {
      seenIds.add(stay.id);
    }

    const eligibleError = amountError(`${name}: eligible amount`, stay?.eligible);
    push(eligibleError);
    if (!eligibleError) total += stay.eligible;

    const admissionError = dateError(`${name}: admission date`, stay?.admission);
    push(admissionError);
    if (!admissionError && !startError && stay.admission < scenario.start) {
      push(`${name}: admission ${stay.admission} is before the policy start date ${scenario.start}.`);
    }

    if (stay?.discharge !== undefined) {
      const dischargeError = dateError(`${name}: discharge date`, stay.discharge);
      push(dischargeError);
      if (!dischargeError && !admissionError && stay.discharge < stay.admission) {
        push(`${name}: discharge ${stay.discharge} is before admission ${stay.admission}.`);
      }
    }
  });

  if (!Number.isSafeInteger(total)) push("The eligible amounts add up to more than can be handled exactly.");

  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}

export function assertValid(policy: PolicyConfig, scenario: Scenario): void {
  const result = validate(policy, scenario);
  if (!result.ok) throw new Error(`Invalid input:\n- ${result.errors.join("\n- ")}`);
}
