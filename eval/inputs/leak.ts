/**
 * Leak check for reader inputs: fails if a printed insurer example survives.
 *
 * For every example in data/examples/<policyId>.json whose source is in the
 * file, it fails when
 * - the example's own quote is still in the text, or
 * - two different amounts printed in the example appear within WINDOW
 *   characters of each other, counting only amounts that are not sum insured
 *   or deductible options of the policy (those also appear in option tables).
 *
 * node eval/inputs/leak.ts [INPUTS_DIR]
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { norm } from "../../packages/knowledge/src/text.ts";
import { parseInput } from "../../packages/knowledge/src/text.ts";

export const WINDOW = 400;
const repo = fileURLToPath(new URL("../../", import.meta.url));
const readJson = (p: string) => JSON.parse(readFileSync(join(repo, p), "utf8"));

/** Amounts written as 12,50,000, 550000, Rs 2 lakhs or 8 lacs. Dates are skipped. */
export function amounts(text: string): { value: number; at: number }[] {
  const out: { value: number; at: number }[] = [];
  const clean = text.replace(/\b\d{1,2}-\d{1,2}-\d{4}\b/g, (m) => " ".repeat(m.length));
  const re = /(\d+(?:\.\d+)?)\s*(?:lakhs?|lacs?)\b|\b\d{1,3}(?:,\d{2,3})+\b|\b\d{4,}\b/gi;
  for (const m of clean.matchAll(re)) {
    const value = m[1] !== undefined ? Math.round(Number(m[1]) * 100000) : Number(m[0].replaceAll(",", ""));
    if (value >= 1000) out.push({ value, at: m.index! });
  }
  return out;
}

function strings(v: unknown): string[] {
  if (typeof v === "string") return [v];
  if (Array.isArray(v)) return v.flatMap(strings);
  if (v && typeof v === "object") return Object.values(v).flatMap(strings);
  return [];
}

export interface Leak {
  file: string;
  example: string;
  why: string;
}

export function checkFile(file: string, text: string, policyIds: string[]): { leaks: Leak[]; checked: { example: string; distinctive: number[] }[] } {
  const pages = parseInput(text);
  const body = [...pages.values()].flatMap((m) => [...m.values()]).join("\n");
  const flat = norm(body);
  const found = amounts(body);
  const leaks: Leak[] = [];
  const checked: { example: string; distinctive: number[] }[] = [];
  for (const pid of policyIds) {
    const policy = readJson(`data/policies/${pid}.json`);
    const options = new Set<number>([...policy.options.sumInsured, ...policy.options.deductible]);
    for (const ex of readJson(`data/examples/${pid}.json`).examples) {
      if (!pages.has(ex.sourceId)) continue;
      const printed = new Set(strings([ex.printedInputs, ex.printedOutputs]).flatMap((s) => amounts(s).map((a) => a.value)));
      const distinctive = [...printed].filter((v) => !options.has(v)).sort((a, b) => a - b);
      checked.push({ example: ex.id, distinctive });
      if (flat.includes(norm(ex.quote))) leaks.push({ file, example: ex.id, why: `its quote is still in the text: "${ex.quote}"` });
      const hits = found.filter((a) => distinctive.includes(a.value));
      for (const a of hits) {
        const near = hits.find((b) => b.value !== a.value && Math.abs(b.at - a.at) <= WINDOW);
        if (near) {
          leaks.push({ file, example: ex.id, why: `${a.value} and ${near.value} appear ${Math.abs(near.at - a.at)} characters apart` });
          break;
        }
      }
    }
  }
  return { leaks, checked };
}

/** Which configurations' examples to check against each input file. */
export function policiesFor(sources: string[]): string[] {
  const ids = ["hdfc-medisure-super-top-up", "care-supreme-enhance-plan-a", "sbi-super-top-up-plus", "sbi-super-top-up-pro"];
  return ids.filter((id) => readJson(`data/policies/${id}.json`).sources.some((s: { id: string }) => sources.includes(s.id)));
}

if (import.meta.main) {
  const dir = process.argv[2] ?? join(process.env.HOME ?? "", "irys/eval-inputs");
  const cuts = readJson("eval/inputs/cuts.json");
  let failed = 0;
  for (const [file, sources] of Object.entries(cuts.files as Record<string, string[]>)) {
    const { leaks, checked } = checkFile(file, readFileSync(join(dir, file), "utf8"), policiesFor(sources));
    for (const c of checked) console.log(`checked ${file} against ${c.example}: distinctive amounts ${c.distinctive.join(", ") || "none (quote check only)"}`);
    for (const l of leaks) console.log(`LEAK ${l.file} ${l.example}: ${l.why}`);
    failed += leaks.length;
  }
  console.log(failed ? `leak check FAILED: ${failed} leaks` : "leak check passed: no printed example survives");
  process.exitCode = failed ? 1 : 0;
}
