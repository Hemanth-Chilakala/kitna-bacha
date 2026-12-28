/*
 * The only place the interface touches the engine and the policy data.
 * Engine: @kitna-bacha/engine. Policies: data/policies (frozen). Printed examples: data/examples.
 * data/supplement.json adds facts found after the freeze; they are applied here, not in the files.
 */
import type { ClauseRef, PolicyConfig, Rupees, Scenario } from "@kitna-bacha/engine";
import hdfc from "../../../data/policies/hdfc-medisure-super-top-up.json" with { type: "json" };
import care from "../../../data/policies/care-supreme-enhance-plan-a.json" with { type: "json" };
import sbiPlus from "../../../data/policies/sbi-super-top-up-plus.json" with { type: "json" };
import sbiPro from "../../../data/policies/sbi-super-top-up-pro.json" with { type: "json" };
import exHdfc from "../../../data/examples/hdfc-medisure-super-top-up.json" with { type: "json" };
import exSbiPlus from "../../../data/examples/sbi-super-top-up-plus.json" with { type: "json" };
import exSbiPro from "../../../data/examples/sbi-super-top-up-pro.json" with { type: "json" };
import supplement from "../../../data/supplement.json" with { type: "json" };

export { simulate, validate, nextPayout, balancesOn } from "@kitna-bacha/engine";

interface Correction { policyId: string; rule: string; page: number; was: string; is: string }
interface Supplement {
  termYearsOffered: Record<string, { years: number[]; clause: ClauseRef }>;
  corrections: Correction[];
}
const SUP = supplement as unknown as Supplement;

/** Apply the corrected section labels. The page and quote are unchanged. */
function corrected(p: PolicyConfig): PolicyConfig {
  const fixes = SUP.corrections.filter((c) => c.policyId === p.id);
  if (!fixes.length) return p;
  const clauses = { ...p.clauses };
  for (const f of fixes) {
    const key = f.rule as keyof PolicyConfig["clauses"];
    clauses[key] = (clauses[key] ?? []).map((c) => (c.page === f.page && c.section === f.was ? { ...c, section: f.is } : c));
  }
  return { ...p, clauses };
}

/** Contract order. The interface lists them alphabetically by insurer. */
export const POLICIES: readonly PolicyConfig[] = ([hdfc, care, sbiPlus, sbiPro] as unknown as PolicyConfig[]).map(corrected);

export const PRO_ID = "sbi-super-top-up-pro";
export const HDFC_ID = "hdfc-medisure-super-top-up";

/** Policy lengths a plan is sold in, when the length changes payouts and the visitor must choose. */
export function lengthsOffered(id: string): (2 | 3)[] | null {
  const t = SUP.termYearsOffered[id];
  return t ? (t.years.filter((y) => y === 2 || y === 3) as (2 | 3)[]) : null;
}

export function getPolicy(id: string): PolicyConfig | undefined {
  return POLICIES.find((p) => p.id === id);
}

/** The policy as calculated: for a plan sold in several lengths, the visitor's length replaces termYears. */
export function policyFor(id: string, years: 2 | 3 | null): PolicyConfig | undefined {
  const p = getPolicy(id);
  const t = SUP.termYearsOffered[id];
  if (!p || !t || years === null) return p;
  const reset = p.clauses.deductibleReset ?? [];
  const has = reset.some((c) => c.page === t.clause.page && c.quote === t.clause.quote);
  return { ...p, termYears: years, clauses: { ...p.clauses, deductibleReset: has ? reset : [...reset, t.clause] } };
}

/** A numeric example printed in an insurer document, replayable as a scenario. */
export interface PrintedExample {
  id: string;
  sourceId: string;
  page: number;
  section: string;
  title: string;
  scenario: Scenario;
  expectedPayouts: Record<string, Rupees>;
  expectedTotal: Rupees;
  inferred: string[];
}

interface ExampleFile { policyId: string; examples: PrintedExample[] }

function example(file: unknown, id: string): PrintedExample {
  const found = (file as ExampleFile).examples.find((e) => e.id === id);
  if (!found) throw new Error(`Printed example ${id} is missing from data/examples.`);
  return found;
}

export const EXAMPLES = {
  sbiPlus: example(exSbiPlus, "sbi-p20-plus"),
  sbiPro: example(exSbiPro, "sbi-p20-pro"),
  hdfcThreeClaims: example(exHdfc, "hdfc-faq-p3"),
};
