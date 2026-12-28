/** What is frozen, and how to check it. Shared by freeze.ts and score.ts. */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256 } from "../packages/knowledge/src/text.ts";

export const repo = fileURLToPath(new URL("../", import.meta.url));
export const inputsDir = process.env.KB_INPUTS ?? join(process.env.HOME ?? "", "irys/eval-inputs");

export interface Frozen {
  frozenAt: string;
  /** Repository path -> sha256. */
  files: Record<string, string>;
  /** Reader input file name (kept outside the repository) -> sha256. */
  inputs: Record<string, string>;
}

function walk(dir: string, keep: (p: string) => boolean): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = join(dir, d.name);
    return d.isDirectory() ? walk(p, keep) : keep(p) ? [p] : [];
  });
}

/** Rules, briefs, inputs, questions, expected answers, and the code that scores them. */
export function frozenPaths(root = repo): string[] {
  const under = (dir: string, keep: (p: string) => boolean) => walk(join(root, dir), keep).map((p) => relative(root, p));
  return [
    ...under("data/policies", (p) => p.endsWith(".json")),
    "data/referee/referee.py",
    ...under("eval/briefs", () => true),
    ...under("eval/sessions", () => true),
    ...under("eval/irys", () => true),
    "eval/inputs/cuts.json",
    "eval/inputs/manifest.json",
    "eval/questions/timelines.json",
    "eval/questions/expected.json",
    "eval/frozen.ts",
    "eval/score.ts",
  ].sort();
}

export function current(root = repo, inputs = inputsDir): Omit<Frozen, "frozenAt"> {
  const files: Record<string, string> = {};
  for (const p of frozenPaths(root)) files[p] = existsSync(join(root, p)) ? sha256(readFileSync(join(root, p))) : "missing";
  const manifest = JSON.parse(readFileSync(join(root, "eval/inputs/manifest.json"), "utf8"));
  const inputHashes: Record<string, string> = {};
  for (const name of Object.keys(manifest.files)) {
    inputHashes[name] = existsSync(join(inputs, name)) ? sha256(readFileSync(join(inputs, name))) : "missing";
  }
  return { files, inputs: inputHashes };
}

/** Every difference between the frozen hashes and the files now. */
export function changes(frozen: Frozen, now: Omit<Frozen, "frozenAt">): string[] {
  const out: string[] = [];
  for (const kind of ["files", "inputs"] as const) {
    const a = frozen[kind];
    const b = now[kind];
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!(k in a)) out.push(`${kind} ${k}: added after the freeze`);
      else if (!(k in b)) out.push(`${kind} ${k}: no longer frozen`);
      else if (a[k] !== b[k]) out.push(`${kind} ${k}: ${b[k] === "missing" ? "missing" : "changed"}`);
    }
  }
  return out;
}
