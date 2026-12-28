/**
 * Which quotes in data/policies a reader can still find on the stated page of
 * its input. A quote that is not visible cannot be matched by any reader, so
 * a difference there comes from the cut or the text extraction, not the reader.
 *
 * node eval/inputs/visible.ts [INPUTS_DIR]
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkQuote, parseInput } from "../../packages/knowledge/src/text.ts";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const dir = process.argv[2] ?? join(process.env.HOME ?? "", "irys/eval-inputs");
const cuts = JSON.parse(readFileSync(join(repo, "eval/inputs/cuts.json"), "utf8"));
const fileFor = (sid: string) => Object.entries(cuts.files as Record<string, string[]>).find(([, ids]) => ids.includes(sid))![0];
let hidden = 0;
let total = 0;
for (const id of ["hdfc-medisure-super-top-up", "care-supreme-enhance-plan-a", "sbi-super-top-up-plus", "sbi-super-top-up-pro"]) {
  const p = JSON.parse(readFileSync(join(repo, `data/policies/${id}.json`), "utf8"));
  const pages = parseInput(readFileSync(join(dir, fileFor(p.sources[0].id)), "utf8"));
  const refs: [string, { sourceId: string; page: number; quote: string }][] = [];
  for (const [rule, list] of Object.entries(p.clauses as Record<string, never[]>)) for (const c of list) refs.push([rule, c]);
  for (const a of p.coverAdditions) for (const c of a.clauses) refs.push([`addition:${a.kind}`, c]);
  for (const [item, c] of refs) {
    total++;
    const r = checkQuote(pages, c.sourceId, c.page, c.quote);
    if (!r.ok) {
      hidden++;
      console.log(`NOT VISIBLE ${id} ${item} ${c.sourceId} p.${c.page}: ${r.reason}: "${c.quote.slice(0, 80)}"`);
    }
  }
}
console.log(`${total - hidden} of ${total} policy-file quotes are visible to readers; ${hidden} are not`);
