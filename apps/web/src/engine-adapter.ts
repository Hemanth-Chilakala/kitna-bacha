/*
 * The only place the interface touches the engine and the policy data.
 *
 * Engine: the real @kitna-bacha/engine.
 * Policy data: TEMPORARY fixtures in ./temp/policies.ts until data/policies/*.json
 * and data/examples/*.json are merged. At that point, build POLICIES and PRINTED
 * from those files here, set USING_FIXTURES to false and delete ./temp/.
 * Nothing else in apps/web needs to change.
 */
import type { PolicyConfig } from "@kitna-bacha/engine";
import { POLICIES as FIXTURE_POLICIES, PRINTED as FIXTURE_PRINTED } from "./temp/policies.ts";

export { simulate, validate, nextPayout, balancesOn } from "@kitna-bacha/engine";

export const POLICIES: readonly PolicyConfig[] = FIXTURE_POLICIES;
export const PRINTED = FIXTURE_PRINTED;
export const USING_FIXTURES = true;

export function getPolicy(id: string): PolicyConfig | undefined {
  return POLICIES.find((p) => p.id === id);
}
