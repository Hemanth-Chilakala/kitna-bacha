/*
 * The only place the interface touches the engine and the policy data.
 * Engine: @kitna-bacha/engine. Policies: data/policies. Printed insurer examples: data/examples.
 */
import type { PolicyConfig, Rupees, Scenario } from "@kitna-bacha/engine";
import hdfc from "../../../data/policies/hdfc-medisure-super-top-up.json";
import care from "../../../data/policies/care-supreme-enhance-plan-a.json";
import sbiPlus from "../../../data/policies/sbi-super-top-up-plus.json";
import sbiPro from "../../../data/policies/sbi-super-top-up-pro.json";
import exHdfc from "../../../data/examples/hdfc-medisure-super-top-up.json";
import exSbiPlus from "../../../data/examples/sbi-super-top-up-plus.json";
import exSbiPro from "../../../data/examples/sbi-super-top-up-pro.json";

export { simulate, validate, nextPayout, balancesOn } from "@kitna-bacha/engine";

/** Contract order. The interface lists them alphabetically by insurer. */
export const POLICIES: readonly PolicyConfig[] = [hdfc, care, sbiPlus, sbiPro] as unknown as PolicyConfig[];

export function getPolicy(id: string): PolicyConfig | undefined {
  return POLICIES.find((p) => p.id === id);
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
