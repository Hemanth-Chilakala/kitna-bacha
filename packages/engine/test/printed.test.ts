import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { simulate } from "../src/index.ts";

const data = new URL("../../../data/", import.meta.url);
const read = (path: string) => JSON.parse(readFileSync(new URL(path, data), "utf8"));

/** Every example in data/examples, with the payouts the insurer printed. */
describe("insurer-printed examples from the data files", () => {
  for (const file of readdirSync(new URL("examples/", data))) {
    const policy = read(`policies/${file}`);
    for (const [i, ex] of read(`examples/${file}`).examples.entries()) {
      it(`${policy.id} ${i + 1}`, () => {
        const result = simulate(policy, ex.scenario);
        expect(Object.fromEntries(result.stays.map((s) => [s.stayId, s.payout]))).toMatchObject(ex.expectedPayouts);
        expect(result.totalPayout).toBe(ex.expectedTotal);
      });
    }
  }
});
