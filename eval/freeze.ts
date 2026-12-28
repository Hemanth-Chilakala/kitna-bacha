/**
 * Freezes the evaluation: writes eval/FROZEN.json with the hash of every rule
 * file, brief, input, question and expected answer, and the time. Run once,
 * before any model session. Refuses if a freeze exists or a check fails.
 *
 * node eval/freeze.ts           freeze
 * node eval/freeze.ts --check   run every check, write nothing; if a freeze
 *                               exists, also fail on any file that differs from it
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sha256 } from "../packages/knowledge/src/text.ts";
import { render } from "./briefs/render.ts";
import { irysExpected, irysQuestions } from "./irys/render.ts";
import { changes, current, inputsDir, repo } from "./frozen.ts";
import type { Frozen } from "./frozen.ts";
import { checkFile, policiesFor } from "./inputs/leak.ts";
import { checkQuestions } from "./questions/check.ts";

const target = join(repo, "eval/FROZEN.json");
const checkOnly = process.argv.includes("--check");
const problems: string[] = [];
if (existsSync(target) && !checkOnly) problems.push("eval/FROZEN.json already exists. A freeze is made once.");
if (existsSync(target) && checkOnly) {
  const frozen: Frozen = JSON.parse(readFileSync(target, "utf8"));
  for (const d of changes(frozen, current())) problems.push(`differs from eval/FROZEN.json (${frozen.frozenAt}): ${d}`);
}
problems.push(...checkQuestions().map((p) => `question: ${p}`));
const manifest = JSON.parse(readFileSync(join(repo, "eval/inputs/manifest.json"), "utf8"));
for (const [name, info] of Object.entries(manifest.files as Record<string, { sha256: string; sources: string[] }>)) {
  const path = join(inputsDir, name);
  if (!existsSync(path)) {
    problems.push(`input ${path} is missing; run eval/inputs/generate.ts`);
    continue;
  }
  const text = readFileSync(path, "utf8");
  if (sha256(text) !== info.sha256) problems.push(`input ${name} differs from eval/inputs/manifest.json`);
  for (const l of checkFile(name, text, policiesFor(info.sources)).leaks) problems.push(`leak in ${name}: ${l.example}: ${l.why}`);
}
const { briefs, sessions } = render();
for (const s of sessions) {
  const path = join(repo, s.brief);
  if (!existsSync(path) || readFileSync(path, "utf8") !== briefs[s.id]) problems.push(`${s.brief} is not what eval/briefs/render.ts writes now`);
}
for (const [path, text] of [["eval/irys/questions.md", irysQuestions()], ["eval/irys/expected.md", irysExpected()]] as const) {
  if (!existsSync(join(repo, path)) || readFileSync(join(repo, path), "utf8") !== text) problems.push(`${path} is not what eval/irys/render.ts writes now`);
}
if (problems.length) {
  for (const p of problems) console.error(`- ${p}`);
  console.error(checkOnly ? "Checks failed." : "Not frozen.");
  process.exit(1);
}
if (checkOnly) {
  console.log(`all freeze checks pass${existsSync(target) ? "; every frozen file matches eval/FROZEN.json" : ""}; nothing written (--check)`);
  process.exit(0);
}
const frozen = { frozenAt: new Date().toISOString(), ...current() };
writeFileSync(target, JSON.stringify(frozen, null, 2) + "\n");
console.log(`frozen at ${frozen.frozenAt}: ${Object.keys(frozen.files).length} files and ${Object.keys(frozen.inputs).length} inputs`);
