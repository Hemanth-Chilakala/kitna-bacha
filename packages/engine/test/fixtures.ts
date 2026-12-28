import type { ClauseRef, PolicyConfig, RuleKey, Scenario, Stay } from "../src/types.ts";

const RULES: RuleKey[] = ["coverLimit", "coverReset", "deductibleScope", "deductibleReset", "claimDate"];

export function clauseFor(rule: RuleKey): ClauseRef {
  return { sourceId: "test-doc", page: 1, section: `section for ${rule}`, quote: `quote for ${rule}` };
}

export function makePolicy(overrides: Partial<PolicyConfig> = {}): PolicyConfig {
  return {
    id: "test-policy",
    insurer: "Test Insurer",
    product: "Test Super Top-Up",
    plan: null,
    uin: "TEST",
    sources: [],
    termYears: 1,
    coverReset: "policy_year",
    deductibleScope: "aggregate",
    deductibleReset: "policy_year",
    options: { sumInsured: [], deductible: [], complete: false },
    coverAdditions: [],
    clauses: Object.fromEntries(RULES.map((r) => [r, [clauseFor(r)]])) as Record<RuleKey, ClauseRef[]>,
    notes: [],
    ...overrides,
  };
}

export const SBI_PLUS = makePolicy({ id: "sbi-super-top-up-plus", termYears: 3, deductibleReset: "policy_year" });
export const SBI_PRO = makePolicy({ id: "sbi-super-top-up-pro", termYears: 3, deductibleReset: "policy_term" });
export const HDFC = makePolicy({ id: "hdfc-medisure-super-top-up", termYears: 1, deductibleReset: "policy_year" });

export function makeScenario(policy: PolicyConfig, stays: Stay[], overrides: Partial<Scenario> = {}): Scenario {
  return { policyId: policy.id, start: "2021-01-01", sumInsured: 500000, deductible: 200000, stays, ...overrides };
}

/** Stays from [admission, eligible] pairs, with ids s1, s2, ... */
export function staysOf(...pairs: [string, number][]): Stay[] {
  return pairs.map(([admission, eligible], i) => ({ id: `s${i + 1}`, admission, eligible }));
}
