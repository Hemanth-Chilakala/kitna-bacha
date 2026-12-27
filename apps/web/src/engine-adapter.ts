/*
 * The only place the interface touches the engine and the policy data.
 *
 * TODAY: backed by temporary fixtures in ./temp/ (marked as such).
 * AT THE MERGE: replace the two imports below with
 *   export { simulate, validate, nextPayout, balancesOn } from "@kitna-bacha/engine";
 *   and build POLICIES / PRINTED from data/policies/*.json and data/examples/*.json,
 * then delete ./temp/. Nothing else in apps/web needs to change.
 */
import type { PolicyConfig } from "./types.ts";
import { POLICIES as FIXTURE_POLICIES, PRINTED as FIXTURE_PRINTED } from "./temp/policies.ts";

export { simulate, validate, nextPayout, balancesOn } from "./temp/engine.ts";

export const POLICIES: readonly PolicyConfig[] = FIXTURE_POLICIES;
export const PRINTED = FIXTURE_PRINTED;
export const USING_FIXTURES = true;

export function getPolicy(id: string): PolicyConfig | undefined {
  return POLICIES.find((p) => p.id === id);
}
