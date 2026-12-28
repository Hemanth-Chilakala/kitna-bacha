/**
 * Makes the reader inputs from the insurer PDFs, with worked numeric examples cut.
 *
 * node eval/inputs/generate.ts [SOURCES_DIR] [OUT_DIR]
 *   SOURCES_DIR  holds <sourceId>.pdf (default ~/irys/sources)
 *   OUT_DIR      where the inputs are written, outside the repository (default ~/irys/eval-inputs)
 *
 * Checks each PDF against the sha256 in data/policies, extracts each page with
 * `pdftotext` (default reading order), removes the spans in eval/inputs/cuts.json,
 * writes one file per set of sources, runs the leak check, and writes
 * eval/inputs/manifest.json with hashes only. The policy text stays outside the repository.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { pageMarker, sha256 } from "../../packages/knowledge/src/text.ts";
import { checkFile, policiesFor } from "./leak.ts";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const readJson = (p: string) => JSON.parse(readFileSync(join(repo, p), "utf8"));
const home = process.env.HOME ?? "";
const args = import.meta.main ? process.argv.slice(2) : [];
export const sourcesDir = args[0] ?? join(home, "irys/sources");
const outDir = args[1] ?? join(home, "irys/eval-inputs");

interface Cut { sourceId: string; page: number; label: string; start: string; end: string | null }
const cutsDoc = readJson("eval/inputs/cuts.json");
const cuts: Cut[] = cutsDoc.cuts;
const MARKER: string = cutsDoc.marker;

const loose = (s: string) => new RegExp(s.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+"), "g");

/** Every source used by a policy file, with its expected hash and title. */
const sources = new Map<string, { title: string; sha256: string }>();
for (const id of ["hdfc-medisure-super-top-up", "care-supreme-enhance-plan-a", "sbi-super-top-up-plus", "sbi-super-top-up-pro"]) {
  const p = readJson(`data/policies/${id}.json`);
  for (const s of p.sources) sources.set(s.id, { title: s.title, sha256: s.sha256, insurer: p.insurer, product: p.product } as never);
}

function extract(sourceId: string): string[] {
  const pdf = join(sourcesDir, `${sourceId}.pdf`);
  const bytes = readFileSync(pdf);
  const want = sources.get(sourceId)!.sha256;
  if (sha256(bytes) !== want) throw new Error(`${pdf}: sha256 ${sha256(bytes)} is not ${want} from data/policies.`);
  const count = Number(/Pages:\s+(\d+)/.exec(execFileSync("pdfinfo", [pdf], { encoding: "utf8" }))![1]);
  const text = execFileSync("pdftotext", ["-q", "-enc", "UTF-8", pdf, "-"], { encoding: "utf8", maxBuffer: 64 << 20 });
  const pages = text.split("\f");
  if (pages.at(-1) === "") pages.pop();
  if (pages.length !== count) throw new Error(`${sourceId}: pdftotext gave ${pages.length} pages, pdfinfo says ${count}.`);
  return pages.map((p) => p.replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim());
}

interface Applied { sourceId: string; page: number; label: string; removedChars: number; removedSha256: string }

function applyCuts(sourceId: string, pages: string[]): Applied[] {
  const applied: Applied[] = [];
  for (const cut of cuts.filter((c) => c.sourceId === sourceId)) {
    const text = pages[cut.page - 1]!;
    const starts = [...text.matchAll(loose(cut.start))];
    if (starts.length !== 1) throw new Error(`${sourceId} p.${cut.page} "${cut.label}": start marker found ${starts.length} times, not once.`);
    const from = starts[0]!.index!;
    let to = text.length;
    if (cut.end !== null) {
      const re = loose(cut.end);
      re.lastIndex = from + starts[0]![0].length;
      const m = re.exec(text);
      if (!m) throw new Error(`${sourceId} p.${cut.page} "${cut.label}": end marker not found after the start.`);
      to = m.index;
    }
    const removed = text.slice(from, to);
    pages[cut.page - 1] = `${text.slice(0, from).trimEnd()}\n\n${MARKER}\n\n${text.slice(to).trimStart()}`.trim();
    applied.push({ sourceId, page: cut.page, label: cut.label, removedChars: removed.length, removedSha256: sha256(removed) });
  }
  return applied;
}

export function toolVersion(): string {
  return execFileSync("sh", ["-c", "pdftotext -v 2>&1 | head -1"], { encoding: "utf8" }).trim();
}

export interface Built {
  files: Record<string, string>;
  manifest: { tool: string; marker: string; sources: Record<string, unknown>; files: Record<string, { sources: string[]; sha256: string; bytes: number }>; cuts: Applied[] };
}

/** Builds every input file in memory. With cut false, nothing is removed (used to test the leak check). */
export function build(cut = true): Built {
  const manifest: Built["manifest"] = { tool: toolVersion(), marker: MARKER, sources: {}, files: {}, cuts: [] };
  const files: Record<string, string> = {};
  for (const [file, ids] of Object.entries(cutsDoc.files as Record<string, string[]>)) {
    const parts: string[] = [];
    const header: string[] = [];
    for (const sid of ids) {
      const pages = extract(sid);
      const applied = cut ? applyCuts(sid, pages) : [];
      manifest.cuts.push(...applied);
      const s = sources.get(sid)! as unknown as { title: string; sha256: string; insurer: string };
      manifest.sources[sid] = { pdfSha256: s.sha256, pages: pages.length, cuts: applied.length };
      header.push(`- ${sid}: ${s.insurer}, "${s.title}" (${pages.length} pages)`);
      pages.forEach((t, i) => parts.push(`${pageMarker(sid, i + 1)}\n${t}`));
    }
    const text = [
      "Insurer documents, as text.",
      "Sources in this file:",
      ...header,
      'The text was extracted from the insurer\'s PDF files. Each page starts with a line "=== <source id> page <n> ===", where n is the page of the PDF file; the number printed on the page itself may differ.',
      ...(cut ? [`Worked numeric examples were removed; each removal is marked "${MARKER}".`] : []),
      "",
      ...parts,
      "",
    ].join("\n");
    files[file] = text;
    manifest.files[file] = { sources: ids, sha256: sha256(text), bytes: Buffer.byteLength(text) };
  }
  return { files, manifest };
}

if (import.meta.main) {
  const { files, manifest } = build(true);
  mkdirSync(outDir, { recursive: true });
  let leaksFound = 0;
  for (const [file, text] of Object.entries(files)) {
    writeFileSync(join(outDir, file), text);
    const ids = manifest.files[file]!.sources;
    const { leaks, checked } = checkFile(file, text, policiesFor(ids));
    console.log(`${file}: sha256 ${sha256(text).slice(0, 16)}, ${Buffer.byteLength(text)} bytes, checked against ${checked.map((c) => c.example).join(", ")}`);
    for (const l of leaks) console.log(`  LEAK ${l.example}: ${l.why}`);
    leaksFound += leaks.length;
  }
  for (const c of manifest.cuts) console.log(`cut ${c.sourceId} p.${c.page}: ${c.label} (${c.removedChars} chars)`);
  writeFileSync(join(repo, "eval/inputs/manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  console.log(`wrote ${outDir} and eval/inputs/manifest.json`);
  if (leaksFound) {
    console.log(`leak check FAILED: ${leaksFound} leaks`);
    process.exitCode = 1;
  } else console.log("leak check passed: no printed example survives");
}
