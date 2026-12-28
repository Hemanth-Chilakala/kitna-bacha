import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const cli = here("../src/cli.ts");
const policy = here("../examples/sbi-pro.policy.json");
const scenario = here("../examples/sbi-pro.scenario.json");

describe("simulate command", () => {
  it("prints a table for the example", () => {
    const out = execFileSync(process.execPath, [cli, policy, scenario], { encoding: "utf8" });
    expect(out).toContain("Stay  Admitted");
    expect(out).toMatch(/^C\s+2022-04-15\s+-\s+2\s+₹2,00,000\s+₹0\s+₹0\s+₹5,00,000\s+₹2,00,000\s+₹0\s+paid above deductible$/m);
    expect(out).toContain("total payout ?");
    expect(out).toContain('- F: Depends on stay "E"');
  });

  it("explains invalid input and exits with an error", () => {
    const run = spawnSync(process.execPath, [cli, policy, policy], { encoding: "utf8" });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("The input has problems");
  });
});
