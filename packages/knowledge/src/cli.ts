#!/usr/bin/env node
/**
 * node packages/knowledge/src/cli.ts <command> [options]
 *
 *   ingest     --store DIR --input FILE --output READER.json [--reader NAME]
 *   challenge  --store DIR --input FILE --output CHALLENGER.json [--reader NAME] [--independent]
 *   resolve    --store DIR --input FILE --reading RESOLUTION.json --policy ID
 *   questions  --store DIR --output READER.json --reader NAME   (add a reader's open questions to an older board)
 *   export     --store DIR --policy ID [--out FILE] [--allow-unchallenged]
 *   compare    --export FILE [--data FILE]
 *   results    --store DIR --policy ID --scenarios FILE... [--allow-unchallenged]
 *   revise     --store DIR --input FILE --reading REVISION.json --policy ID --scenarios FILE... [--verify]
 *   html       --store DIR --policy ID --out FILE
 *   status     --store DIR --policy ID
 *
 * --base FILE replaces data/policies/<id>.json as the policy the rules belong to.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import type { PolicyConfig } from "@kitna-bacha/engine";
import { Board } from "./board.ts";
import { checkItemReading, checkOutput } from "./format.ts";
import type { ItemReading, ReaderOutput } from "./format.ts";
import {
  addQuestions, challenge, compareRules, currentReadings, exportRules, findBoard, ingest, openConflicts, recordResults, resolve, revise, tag,
} from "./knowledge.ts";
import type { NamedScenario, QuoteOutcome, RulePart } from "./knowledge.ts";
import { parseInput } from "./text.ts";

const { positionals, values: opt } = parseArgs({
  allowPositionals: true,
  options: {
    store: { type: "string" },
    input: { type: "string" },
    output: { type: "string" },
    reading: { type: "string" },
    reader: { type: "string" },
    policy: { type: "string" },
    base: { type: "string" },
    out: { type: "string" },
    export: { type: "string" },
    data: { type: "string" },
    scenarios: { type: "string", multiple: true },
    verify: { type: "boolean" },
    "allow-unchallenged": { type: "boolean" },
    independent: { type: "boolean" },
  },
});

const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const need = (name: keyof typeof opt): string => {
  const v = opt[name];
  if (typeof v !== "string") throw new Error(`--${name} is required.`);
  return v;
};
const dataPolicy = (id: string) => new URL(`../../../data/policies/${id}.json`, import.meta.url);
const baseFor = (id: string): PolicyConfig => readJson(opt.base ?? dataPolicy(id).pathname);
const requireChallenge = !opt["allow-unchallenged"];

function loadOutput(path: string, role: "reader" | "challenger"): ReaderOutput {
  const raw = readJson(path);
  const errors = checkOutput(raw, role);
  if (errors.length > 0) throw new Error(`${path} is not a valid ${role} output:\n- ${errors.join("\n- ")}`);
  return raw as ReaderOutput;
}

function loadReading(path: string): ItemReading {
  const raw = readJson(path);
  const errors = checkItemReading(raw);
  if (errors.length > 0) throw new Error(`${path} is not a valid reading:\n- ${errors.join("\n- ")}`);
  return raw as ItemReading;
}

function loadScenarios(paths: string[], policyId: string): NamedScenario[] {
  const out: NamedScenario[] = [];
  for (const p of paths) {
    const raw = readJson(p);
    const list = Array.isArray(raw) ? raw : (raw.questions ?? raw.cases ?? []);
    for (const x of list) if (x.scenario?.policyId === policyId) out.push({ id: x.id, scenario: x.scenario });
  }
  return out;
}

function printQuotes(quotes: QuoteOutcome[]) {
  const bad = quotes.filter((q) => !q.ok);
  console.log(`quotes: ${quotes.length - bad.length} accepted, ${bad.length} rejected`);
  for (const q of bad) console.log(`  rejected ${q.item} ${q.quote.sourceId} p.${q.quote.page}: ${q.reason}: "${q.quote.quote.slice(0, 70)}"`);
}

const ms = (n: number) => `${n.toFixed(1)} ms`;

async function main() {
  const command = positionals[0];
  if (command === "compare") {
    const exp = readJson(need("export"));
    const rules: RulePart = exp.rules ?? exp;
    const id = exp.policyId ?? opt.policy;
    const data: PolicyConfig = readJson(opt.data ?? dataPolicy(id).pathname);
    const rows = compareRules(rules, data, exp.evidence?.claimDate?.value);
    for (const r of rows) {
      const pages = r.item.startsWith("termYears") ? "" : `  data pages [${r.dataPages.join(", ")}]  export pages [${r.exportPages.join(", ")}]  shared quote: ${r.sharedQuote ? "yes" : "no"}`;
      const mark = r.kind === "compared" ? (r.same ? "SAME   " : "DIFF   ") : r.kind === "fixed" ? "FIXED  " : "CARRIED";
      console.log(`${mark}  ${r.item.padEnd(26)} data=${r.data}  export=${r.exported}${pages}`);
    }
    const compared = rows.filter((r) => r.kind === "compared");
    const diffs = compared.filter((r) => !r.same).length;
    console.log(`${data.id}: ${compared.length} compared (${compared.length - diffs} same, ${diffs} different); ${rows.length - compared.length} not compared (fixed by the export gate or carried from the configuration)`);
    process.exitCode = diffs > 0 ? 1 : 0;
    return;
  }

  const board = await Board.open(need("store"));
  try {
    switch (command) {
      case "ingest":
      case "challenge": {
        const role = command === "ingest" || opt.independent ? "reader" : "challenger";
        const output = loadOutput(need("output"), role);
        const name = opt.reader ?? output.reader ?? (command === "ingest" ? "reader" : "challenger");
        const pages = parseInput(readFileSync(need("input"), "utf8"));
        const base = baseFor(output.policyId);
        if (command === "ingest") {
          const rep = await ingest(board, pages, output, name, base);
          console.log(`board ${rep.board}: ${rep.readings.length} readings from ${name}, ${rep.questions} open questions`);
          for (const r of rep.readings) console.log(`  ${r.entry.padEnd(5)} ${r.item} = ${r.value}`);
          printQuotes(rep.quotes);
        } else {
          const rep = await challenge(board, pages, output, name, base);
          const conflicts = rep.items.filter((i) => i.outcome === "conflict");
          console.log(`board ${rep.board}: ${rep.items.length - conflicts.length} agree, ${conflicts.length} in conflict`);
          for (const i of rep.items) {
            const stated = i.stated && (i.stated === "agree") !== (i.outcome === "agree") ? `  (challenger said "${i.stated}")` : "";
            console.log(`  ${i.outcome.padEnd(8)} ${i.item}: ${i.first} / ${i.second}${i.signal ? `  signal ${i.signal}` : ""}${stated}`);
          }
          printQuotes(rep.quotes);
        }
        break;
      }
      case "resolve": {
        const base = baseFor(need("policy"));
        const rep = await resolve(board, parseInput(readFileSync(need("input"), "utf8")), loadReading(need("reading")), base);
        console.log(`resolved by ${rep.entry}: superseded ${rep.superseded.join(", ")}; ${rep.replaced ? "replaces an earlier resolution" : `closed ${rep.closed.join(", ")}`}`);
        printQuotes(rep.quotes);
        break;
      }
      case "questions": {
        const output = loadOutput(need("output"), "reader");
        const rep = await addQuestions(board, output, need("reader"), baseFor(output.policyId));
        console.log(`board ${rep.board}: added ${rep.entries.length} open questions (${rep.entries.join(", ") || "-"})`);
        break;
      }
      case "export": {
        const base = baseFor(need("policy"));
        const exp = await exportRules(board, base, { requireChallenge });
        if (!exp.ok) {
          console.error(`Refused: the board cannot give rules for ${base.id} yet.`);
          for (const p of exp.problems) console.error(`- ${p}`);
          process.exitCode = 1;
          break;
        }
        const doc = { policyId: base.id, board: exp.board, exportedAt: new Date().toISOString(), rules: exp.rules, evidence: exp.evidence, openQuestions: exp.openQuestions };
        const text = JSON.stringify(doc, null, 2) + "\n";
        if (opt.out) writeFileSync(opt.out, text);
        else process.stdout.write(text);
        if (opt.out) {
          console.log(`exported ${base.id} from board ${exp.board} to ${opt.out}`);
          for (const [item, e] of Object.entries(exp.evidence)) console.log(`  ${item.padEnd(26)} ${e.value.padEnd(14)} readings ${e.readings.join(",")}  quotes ${e.quotes.join(",") || "-"}`);
          console.log(`  open questions still on the board: ${exp.openQuestions.length}`);
        }
        break;
      }
      case "results": {
        const base = baseFor(need("policy"));
        const scenarios = loadScenarios(opt.scenarios ?? [], base.id);
        const rep = await recordResults(board, base, scenarios, { requireChallenge });
        console.log(`recorded ${rep.recorded.length} scenario results on board ${rep.board}`);
        for (const r of rep.recorded) console.log(`  ${r.entry.padEnd(5)} ${r.scenario}  uses ${r.uses.join(", ")}`);
        break;
      }
      case "revise": {
        const base = baseFor(need("policy"));
        const scenarios = loadScenarios(opt.scenarios ?? [], base.id);
        const rep = await revise(board, parseInput(readFileSync(need("input"), "utf8")), base, loadReading(need("reading")), scenarios, { verify: !!opt.verify, requireChallenge });
        const changed = rep.rechecked.filter((r) => r.changed).length;
        console.log(`revised ${rep.item}: "${rep.from}" -> "${rep.to}" (${rep.entry} supersedes ${rep.superseded.join(", ")})`);
        console.log(`rechecked ${rep.rechecked.length} of ${rep.rechecked.length + rep.leftAlone.length} scenarios; ${changed} changed`);
        for (const r of rep.rechecked) console.log(`  ${r.changed ? "changed  " : "unchanged"} ${r.scenario}  ${r.old} -> ${r.new}  ${ms(r.ms)}`);
        console.log(`left alone ${rep.leftAlone.length}: ${rep.leftAlone.join(", ") || "-"}`);
        if (rep.notRecorded.length) console.log(`given but with no result on the board (not run): ${rep.notRecorded.join(", ")}`);
        if (rep.verified) console.log(`verify: reran the ${rep.verified.checked} left alone with the new rules; ${rep.verified.mismatches.length} would change${rep.verified.mismatches.length ? ": " + rep.verified.mismatches.join(", ") : ""}`);
        console.log(`times: find dependents ${ms(rep.ms.lookup)}, mark stale ${ms(rep.ms.stale)}, engine ${ms(rep.ms.engine)}, write results ${ms(rep.ms.write)}, total ${ms(rep.ms.total)}`);
        if (rep.verified && rep.verified.mismatches.length) process.exitCode = 1;
        break;
      }
      case "html": {
        const bb = await findBoard(board, need("policy"));
        if (!bb) throw new Error("No board for that policy.");
        console.log(await board.exportHtml(bb, need("out")));
        break;
      }
      case "status": {
        const bb = await findBoard(board, need("policy"));
        if (!bb) throw new Error("No board for that policy.");
        const state = await board.state(bb);
        const conflicts = openConflicts(state);
        console.log(`board ${bb} iteration ${state.iteration}: ${state.entries.length} entries, ${state.openSignals.length} open signals`);
        for (const [item, list] of currentReadings(state)) {
          console.log(`  ${item.padEnd(26)} ${list.map((e) => `${tag(e, "value")} (${e.id} ${tag(e, "round")} ${e.status})`).join("; ")}${conflicts.has(item) ? "  OPEN CONFLICT" : ""}`);
        }
        console.log(await board.convergence(bb));
        break;
      }
      default:
        throw new Error(`Unknown command "${command}". See the top of packages/knowledge/src/cli.ts.`);
    }
  } finally {
    await board.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
