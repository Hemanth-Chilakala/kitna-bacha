import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { simulate } from "@kitna-bacha/engine";
import type { CoverAdditionKind, PolicyConfig, Scenario } from "@kitna-bacha/engine";
import { digest, itemsUsed } from "../src/deps.ts";
import { KINDS } from "../src/format.ts";

const data = new URL("../../../data/", import.meta.url);
const read = (u: URL) => JSON.parse(readFileSync(u, "utf8"));
const policies = new Map<string, PolicyConfig>(
  readdirSync(new URL("policies/", data)).map((f) => {
    const p = read(new URL(`policies/${f}`, data)) as PolicyConfig;
    return [p.id, p];
  }),
);
const fixtureBase = read(new URL("fixtures/base.json", import.meta.url)) as PolicyConfig;
policies.set(fixtureBase.id, fixtureBase);
const scenarios: { id: string; scenario: Scenario }[] = [
  ...read(new URL("referee/cases.json", data)).cases,
  ...read(new URL("fixtures/scenarios.json", import.meta.url)).cases,
  ...read(new URL("../../../eval/questions/timelines.json", import.meta.url)).questions,
];

/** Every way a reading on the board could change the engine's input. */
function variants(p: PolicyConfig): { item: string; policy: PolicyConfig }[] {
  const out = [
    { item: "deductibleReset", policy: { ...p, deductibleReset: p.deductibleReset === "policy_year" ? "policy_term" : "policy_year" } as PolicyConfig },
  ];
  for (const kind of KINDS) {
    const has = p.coverAdditions.some((a) => a.kind === kind);
    const coverAdditions = has
      ? p.coverAdditions.filter((a) => a.kind !== kind)
      : [...p.coverAdditions, { kind: kind as CoverAdditionKind, summary: "test", clauses: [] }];
    out.push({ item: `addition:${kind}`, policy: { ...p, coverAdditions } });
  }
  return out;
}

describe("dependencies read from the trace", () => {
  it(`never miss a result that a changed reading would change (${scenarios.length} scenarios)`, () => {
    let changed = 0;
    let skipped = 0;
    for (const { id, scenario } of scenarios) {
      const policy = policies.get(scenario.policyId)!;
      const before = simulate(policy, scenario);
      const used = itemsUsed(policy, before);
      for (const v of variants(policy)) {
        let after;
        try {
          after = simulate(v.policy, scenario);
        } catch {
          skipped++;
          continue;
        }
        if (digest(after) !== digest(before)) {
          changed++;
          expect(used.has(v.item), `${id}: ${v.item} changes the result but is not in ${[...used].join(", ")}`).toBe(true);
        }
      }
    }
    expect(changed).toBeGreaterThan(5);
    expect(skipped).toBe(0);
  });

  it("names deductibleReset when the deductible is carried into a new policy year", () => {
    const { scenario } = scenarios.find((s) => s.id === "two-years")!;
    const result = simulate(fixtureBase, scenario);
    expect(result.stays[1]!.trace.map((t) => t.step)).toContain("deductible_not_reset");
    expect(itemsUsed(fixtureBase, result).has("deductibleReset")).toBe(true);
  });

  it("digest changes when only a balance changes", () => {
    const { scenario } = scenarios.find((s) => s.id === "one-year")!;
    const result = simulate(fixtureBase, scenario);
    const moved = { ...result, stays: result.stays.map((s, i) => (i === 0 ? { ...s, deductibleAfter: (s.deductibleAfter ?? 0) + 1 } : s)) };
    expect(digest(moved)).not.toBe(digest(result));
  });

  it("does not name deductibleReset or additions for one year with cover to spare", () => {
    const { scenario } = scenarios.find((s) => s.id === "one-year")!;
    expect([...itemsUsed(fixtureBase, simulate(fixtureBase, scenario))].sort()).toEqual(["coverLimit", "deductibleScope"]);
  });
});
