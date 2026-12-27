// Usage: npm run simulate -- <policy.json> <scenario.json>
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { simulate } from "./simulate.ts";
import { renderTable } from "./table.ts";
import type { PolicyConfig, Scenario } from "./types.ts";
import { validate } from "./validate.ts";

function readJson(path: string): unknown {
  // npm runs scripts from the project root; resolve paths from where the command was typed.
  const full = resolve(process.env.INIT_CWD ?? process.cwd(), path);
  try {
    return JSON.parse(readFileSync(full, "utf8"));
  } catch (error) {
    throw new Error(`Could not read ${full}: ${(error as Error).message}`);
  }
}

function main(args: string[]): number {
  if (args.length !== 2) {
    console.error("Usage: npm run simulate -- <policy.json> <scenario.json>");
    return 2;
  }
  const policy = readJson(args[0] as string) as PolicyConfig;
  const scenario = readJson(args[1] as string) as Scenario;
  const check = validate(policy, scenario);
  if (!check.ok) {
    console.error(`The input has problems:\n- ${check.errors.join("\n- ")}`);
    return 1;
  }
  console.log(renderTable(policy, scenario, simulate(policy, scenario)));
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
