/**
 * The board as the source of what we know about each policy.
 *
 * Mapping to blackboard entry types and relationships:
 * - a reading of one item (a rule or a cover addition) is an `analysis`;
 * - each verified quote is an `observation` with its source, and
 *   `supports_entries` points at the reading it backs;
 * - a challenger who agrees writes a reading that `supports_entries` the first;
 *   one who disagrees writes a reading that `contradicts_entries` it, and a
 *   critical `contradiction_resolution` signal stays open until a resolution
 *   reading `supersedes_entries` both and `addresses_signals` the signal;
 * - an open question is a `gap` whose `opens_questions` becomes a signal;
 * - a scenario result is a `calculation` whose `supports_entries` lists the
 *   readings it used (the board has no "depends on" relationship);
 * - a revision supersedes a reading; each result that used it gets a high
 *   `convergence_gap` signal ("stale") until a rerun supersedes it.
 * Machine-readable fields live in tags such as `item:deductibleReset`.
 */
import { formatRupees, simulate } from "@kitna-bacha/engine";
import type { ClauseRef, CoverAddition, CoverAdditionKind, PolicyConfig, RuleKey, Scenario, ScenarioResult } from "@kitna-bacha/engine";
import type { Board, BoardEntry, BoardSignal, BoardState, NewEntry } from "./board.ts";
import { digest, itemsUsed } from "./deps.ts";
import { ITEMS, KINDS, RULES, UNQUOTABLE } from "./format.ts";
import type { ItemReading, Quote, ReaderOutput } from "./format.ts";
import { checkQuote, norm, sha256, sourceText } from "./text.ts";
import type { Pages } from "./text.ts";

export type Round = "reader" | "challenger" | "resolution" | "revision";

interface Reading {
  item: string;
  value: string;
  quotes: Quote[];
  confidence: number;
  note: string;
  summary: string;
  reader: string;
  round: Round;
}

interface Links {
  supports?: string[];
  contradicts?: string[];
  supersedes?: string[];
  addresses?: string[];
}

export interface QuoteOutcome {
  item: string;
  reader: string;
  quote: Quote;
  ok: boolean;
  reason: string | null;
}

export const taskFor = (policyId: string) => `Policy rules: ${policyId}`;

export function tag(e: BoardEntry, key: string): string | undefined {
  const p = `${key}:`;
  return e.tags.find((t) => t.startsWith(p))?.slice(p.length);
}

const isKind = (e: BoardEntry, kind: string) => e.tags.includes(`kb:${kind}`);
const live = (e: BoardEntry) => e.status === "active" || e.status === "disputed";

export async function findBoard(board: Board, policyId: string): Promise<string | null> {
  const found = (await board.list()).filter((b) => b.task === taskFor(policyId));
  if (found.length > 1) throw new Error(`More than one board for ${policyId} in ${board.store}.`);
  return found[0]?.blackboard_id ?? null;
}

async function needBoard(board: Board, policyId: string): Promise<string> {
  const bb = await findBoard(board, policyId);
  if (!bb) throw new Error(`No board for ${policyId} in ${board.store}. Run ingest first.`);
  return bb;
}

/** Readings that are neither superseded nor retracted, by item. */
export function currentReadings(state: BoardState): Map<string, BoardEntry[]> {
  const out = new Map<string, BoardEntry[]>();
  for (const e of state.entries) {
    if (!isKind(e, "reading") || !live(e)) continue;
    const item = tag(e, "item")!;
    out.set(item, [...(out.get(item) ?? []), e]);
  }
  return out;
}

/** Open conflict signals, by the item of the reading that raised them. */
export function openConflicts(state: BoardState): Map<string, BoardSignal[]> {
  const byId = new Map(state.entries.map((e) => [e.id, e]));
  const out = new Map<string, BoardSignal[]>();
  for (const s of state.openSignals) {
    if (s.type !== "contradiction_resolution") continue;
    const origin = byId.get(s.origin_entry);
    const item = origin ? tag(origin, "item") : undefined;
    if (!item) continue;
    out.set(item, [...(out.get(item) ?? []), s]);
  }
  return out;
}

/** Registers each source of the input once, named with a hash of its text. */
async function ensureDocuments(board: Board, bb: string, pages: Pages, state: BoardState): Promise<Map<string, string>> {
  const docs = new Map<string, string>();
  for (const [sid, byPage] of pages) {
    const text = sourceText(pages, sid);
    const name = `${sid} sha256:${sha256(text).slice(0, 16)}`;
    const existing = state.documents.filter((d) => d.name.split(" ")[0] === sid);
    const same = existing.find((d) => d.name === name);
    if (same) {
      docs.set(sid, same.id);
      continue;
    }
    if (existing.length > 0) throw new Error(`The input text for ${sid} differs from the text already on the board (${existing[0]!.name}).`);
    const id = await board.addDocument(bb, name, text, [...byPage.keys()].map((n) => `page ${n}`));
    // The reader is given the whole file.
    await board.markRead(bb, id);
    docs.set(sid, id);
  }
  return docs;
}

function content(r: Reading): string {
  const main = r.item.startsWith("addition:")
    ? r.value === "present"
      ? r.summary
      : `${r.reader} found no ${r.item.slice("addition:".length)}.`
    : `${r.reader} reads ${r.item} as "${r.value}".`;
  return r.note ? `${main}\nNote: ${r.note}` : main;
}

const mainText = (e: BoardEntry) => e.content.split("\nNote: ")[0]!;
const noteText = (e: BoardEntry) => e.content.split("\nNote: ")[1] ?? "";

/** Writes readings, then the quotes that pass the page check as observations supporting them. */
async function writeReadings(
  board: Board,
  bb: string,
  pages: Pages,
  docs: Map<string, string>,
  list: { reading: Reading; links: Links; tags?: string[] }[],
): Promise<{ entries: BoardEntry[]; outcomes: QuoteOutcome[] }> {
  const entries = await board.addEntries(
    bb,
    list.map(({ reading: r, links, tags = [] }): NewEntry => ({
      type: "analysis",
      label: `${r.item}: ${r.value}`,
      content: content(r),
      confidence: r.confidence,
      tags: ["kb:reading", `item:${r.item}`, `value:${r.value}`, `reader:${r.reader}`, `round:${r.round}`, `conf:${r.confidence}`, ...tags],
      supports_entries: links.supports ?? [],
      contradicts_entries: links.contradicts ?? [],
      supersedes_entries: links.supersedes ?? [],
      addresses_signals: links.addresses ?? [],
    })),
    list[0]?.reading.reader ?? "reader",
  );
  const outcomes: QuoteOutcome[] = [];
  const observations: NewEntry[] = [];
  list.forEach(({ reading: r }, i) => {
    for (const q of r.quotes) {
      const check = checkQuote(pages, q.sourceId, q.page, q.quote);
      outcomes.push({ item: r.item, reader: r.reader, quote: q, ok: check.ok, reason: check.reason });
      if (!check.ok) continue;
      observations.push({
        type: "observation",
        label: `${r.item} quote p.${q.page}`,
        content: q.quote,
        source: { document: docs.get(q.sourceId)!, section: q.section, evidence: q.quote },
        confidence: 1,
        tags: ["kb:quote", `item:${r.item}`, `source:${q.sourceId}`, `page:${q.page}`, `reader:${r.reader}`],
        supports_entries: [entries[i]!.id],
      });
    }
  });
  await board.addEntries(bb, observations, list[0]?.reading.reader ?? "reader");
  for (const [i, { reading: r }] of list.entries()) {
    if (UNQUOTABLE.has(r.value)) continue;
    if (!outcomes.some((o) => o.ok && o.item === r.item && o.reader === r.reader)) {
      await board.addSignal(bb, "source_gap", `No quote for ${r.item} (${r.reader}) was found on its stated page.`, "high", entries[i]!.id);
    }
  }
  return { entries, outcomes };
}

function readingsFrom(output: ReaderOutput, reader: string, round: Round): Reading[] {
  const rules = RULES.map((rule): Reading => {
    const r = output.rules[rule];
    return { item: rule, value: r.value, quotes: r.quotes, confidence: r.confidence, note: r.note ?? "", summary: "", reader, round };
  });
  const additions = KINDS.map((kind): Reading => {
    const a = output.coverAdditions.find((x) => x.kind === kind);
    return a
      ? { item: `addition:${kind}`, value: "present", quotes: a.quotes, confidence: a.confidence, note: a.note ?? "", summary: a.summary, reader, round }
      : { item: `addition:${kind}`, value: "absent", quotes: [], confidence: 0.5, note: "", summary: "", reader, round };
  });
  return [...rules, ...additions];
}

/** Records a reader's open questions as gaps; each question also becomes an open signal. */
async function writeQuestions(board: Board, bb: string, questions: ReaderOutput["openQuestions"], reader: string): Promise<BoardEntry[]> {
  return board.addEntries(
    bb,
    questions.map((q) => ({
      type: "gap",
      label: `Open question${q.rule ? `: ${q.rule}` : ""}`,
      content: q.question,
      confidence: 0.5,
      tags: ["kb:question", ...(q.rule ? [`item:${q.rule}`] : []), `reader:${reader}`],
      opens_questions: [q.question],
    })),
    reader,
  );
}

export interface IngestReport {
  board: string;
  readings: { item: string; value: string; entry: string }[];
  quotes: QuoteOutcome[];
  questions: number;
}

/** Writes the first reader's output to the board, keeping only quotes found on their stated page. */
export async function ingest(board: Board, pages: Pages, output: ReaderOutput, reader: string, base: PolicyConfig): Promise<IngestReport> {
  if (output.policyId !== base.id) throw new Error(`The output is for ${output.policyId}, not ${base.id}.`);
  const bb = (await findBoard(board, base.id)) ?? (await board.create(taskFor(base.id), { policyId: base.id, termYears: base.termYears }));
  const state = await board.state(bb);
  if (state.entries.some((e) => isKind(e, "reading") && tag(e, "round") === "reader")) {
    throw new Error(`The board for ${base.id} already has a first reading. Use challenge for a second reader.`);
  }
  const docs = await ensureDocuments(board, bb, pages, state);
  const { entries, outcomes } = await writeReadings(board, bb, pages, docs, readingsFrom(output, reader, "reader").map((reading) => ({ reading, links: {} })));
  await writeQuestions(board, bb, output.openQuestions, reader);
  await board.iterate(bb);
  await board.snapshot(bb, `after-reader-${reader}`);
  return {
    board: bb,
    readings: entries.map((e) => ({ item: tag(e, "item")!, value: tag(e, "value")!, entry: e.id })),
    quotes: outcomes,
    questions: output.openQuestions.length,
  };
}

export interface ChallengeReport {
  board: string;
  items: { item: string; first: string; second: string; outcome: "agree" | "conflict"; stated: string | null; entry: string; signal: string | null }[];
  quotes: QuoteOutcome[];
  questions: number;
}

/** Brings in a second reading and records agreement or conflict for every item. */
export async function challenge(board: Board, pages: Pages, output: ReaderOutput, challenger: string, base: PolicyConfig): Promise<ChallengeReport> {
  if (output.policyId !== base.id) throw new Error(`The output is for ${output.policyId}, not ${base.id}.`);
  const bb = await needBoard(board, base.id);
  const state = await board.state(bb);
  if (state.entries.some((e) => isKind(e, "reading") && tag(e, "round") === "challenger")) {
    throw new Error(`The board for ${base.id} has already been challenged.`);
  }
  const current = currentReadings(state);
  const docs = await ensureDocuments(board, bb, pages, state);
  const list = readingsFrom(output, challenger, "challenger").map((reading) => {
    const first = current.get(reading.item) ?? [];
    if (first.length === 0) throw new Error(`The board has no reading of ${reading.item} to challenge.`);
    const agree = first.every((e) => tag(e, "value") === reading.value);
    const ids = first.map((e) => e.id);
    const stated = reading.item.startsWith("addition:") ? null : output.rules[reading.item as RuleKey].verdict ?? null;
    return {
      reading,
      links: agree ? { supports: ids } : { contradicts: ids },
      tags: [`verdict:${agree ? "agree" : "conflict"}`, ...(stated ? [`stated:${stated}`] : [])],
      first: first.map((e) => tag(e, "value")!).join("/"),
      agree,
      stated,
    };
  });
  const { entries, outcomes } = await writeReadings(board, bb, pages, docs, list);
  const items: ChallengeReport["items"] = [];
  for (const [i, x] of list.entries()) {
    const entry = entries[i]!;
    let signal: string | null = null;
    if (!x.agree) {
      const s = await board.addSignal(
        bb,
        "contradiction_resolution",
        `Conflict on ${base.id} ${x.reading.item}: first reading "${x.first}", ${challenger} reads "${x.reading.value}".`,
        "critical",
        entry.id,
      );
      signal = s?.id ?? null;
    }
    items.push({ item: x.reading.item, first: x.first, second: x.reading.value, outcome: x.agree ? "agree" : "conflict", stated: x.stated, entry: entry.id, signal });
  }
  await writeQuestions(board, bb, output.openQuestions, challenger);
  await board.iterate(bb);
  await board.snapshot(bb, `after-challenger-${challenger}`);
  return { board: bb, items, quotes: outcomes, questions: output.openQuestions.length };
}

/**
 * Adds the open questions of a reader whose readings are already on the board
 * but whose questions are not (boards made before challenge recorded them).
 * Writes nothing else.
 */
export async function addQuestions(board: Board, output: ReaderOutput, reader: string, base: PolicyConfig) {
  if (output.policyId !== base.id) throw new Error(`The output is for ${output.policyId}, not ${base.id}.`);
  const bb = await needBoard(board, base.id);
  const state = await board.state(bb);
  if (!state.entries.some((e) => isKind(e, "reading") && tag(e, "reader") === reader)) throw new Error(`No reading by ${reader} is on the board for ${base.id}.`);
  if (state.entries.some((e) => isKind(e, "question") && tag(e, "reader") === reader)) throw new Error(`The questions of ${reader} are already on the board for ${base.id}.`);
  const entries = await writeQuestions(board, bb, output.openQuestions, reader);
  await board.snapshot(bb, `after-questions-${reader}`);
  return { board: bb, entries: entries.map((e) => e.id) };
}

export interface OpenQuestion {
  entry: string;
  signal: string;
  reader: string;
  item: string | null;
  question: string;
}

/** Questions still open on the board, one row per reader who asked them. */
export function openQuestions(state: BoardState): OpenQuestion[] {
  const open = new Map(state.openSignals.filter((s) => s.type === "question").map((s) => [s.content.toLowerCase(), s.id]));
  return state.entries
    .filter((e) => isKind(e, "question") && e.status === "active" && open.has(e.content.toLowerCase()))
    .map((e) => ({ entry: e.id, signal: open.get(e.content.toLowerCase())!, reader: tag(e, "reader") ?? "", item: tag(e, "item") ?? null, question: e.content }));
}

function itemReading(r: ItemReading, round: Round): Reading {
  return { item: r.item, value: r.value, quotes: r.quotes, confidence: r.confidence ?? 0.9, note: r.note, summary: r.summary ?? "", reader: r.by, round };
}

function verifiedOrThrow(pages: Pages, r: ItemReading, what: string): QuoteOutcome[] {
  const outcomes = r.quotes.map((q) => ({ item: r.item, reader: r.by, quote: q, ...checkQuote(pages, q.sourceId, q.page, q.quote) }));
  if (!UNQUOTABLE.has(r.value) && !outcomes.some((o) => o.ok)) {
    const why = outcomes.map((o) => `"${o.quote.quote.slice(0, 50)}": ${o.reason}`).join("; ");
    throw new Error(`A ${what} needs at least one quote found on its stated page. ${why || "No quotes were given."}`);
  }
  if (r.item.startsWith("addition:") && r.value === "present" && !r.summary) throw new Error(`A ${what} that adds ${r.item} needs a summary.`);
  return outcomes;
}

/**
 * Closes the open conflict on one item with a reading backed by evidence, or
 * replaces an earlier resolution of that item (it then supersedes that
 * resolution and closes nothing). Every quote given must be on its page; a
 * resolution to not_stated or absent may give none.
 */
export async function resolve(board: Board, pages: Pages, r: ItemReading, base: PolicyConfig) {
  const bb = await needBoard(board, base.id);
  const state = await board.state(bb);
  const conflicts = openConflicts(state).get(r.item) ?? [];
  const current = currentReadings(state).get(r.item) ?? [];
  const replacing = conflicts.length === 0 && current.length > 0 && current.every((e) => tag(e, "round") === "resolution");
  if (conflicts.length === 0 && !replacing) throw new Error(`There is no open conflict or earlier resolution on ${r.item} for ${base.id}.`);
  const outcomes = verifiedOrThrow(pages, r, "resolution");
  const bad = outcomes.filter((o) => !o.ok);
  if (bad.length > 0) throw new Error(`Every quote in a resolution must be on its stated page. ${bad.map((o) => `"${o.quote.quote.slice(0, 50)}": ${o.reason}`).join("; ")}`);
  const docs = await ensureDocuments(board, bb, pages, state);
  const old = (currentReadings(state).get(r.item) ?? []).map((e) => e.id);
  const { entries } = await writeReadings(board, bb, pages, docs, [
    { reading: itemReading(r, "resolution"), links: { supersedes: old, addresses: conflicts.map((s) => s.id) } },
  ]);
  await board.iterate(bb);
  await board.snapshot(bb, `after-resolution-${r.item}`);
  return { board: bb, entry: entries[0]!.id, superseded: old, closed: conflicts.map((s) => s.id), replaced: replacing, quotes: outcomes };
}

export type RulePart = Pick<PolicyConfig, "termYears" | "coverReset" | "deductibleScope" | "deductibleReset" | "coverAdditions" | "clauses" | "notes">;

export interface Evidence {
  value: string;
  readings: string[];
  quotes: string[];
}

export type ExportResult =
  | { ok: true; board: string; rules: RulePart; evidence: Record<string, Evidence>; openQuestions: OpenQuestion[] }
  | { ok: false; board: string | null; problems: string[] };

function mapValue(item: string, value: string, termYears: number): { value?: string; problem?: string } {
  const bad = (why: string) => ({ problem: `${item} is "${value}", which ${why}` });
  switch (item) {
    case "coverLimit":
      return value === "aggregate" ? {} : bad("the engine cannot model (it shares one sum insured across claims)");
    case "coverReset":
      if (value === "policy_year" || (value === "policy_period" && termYears === 1)) return { value: "policy_year" };
      return bad("the engine cannot model (cover resets every policy year)");
    case "deductibleScope":
      return value === "aggregate" ? { value: "aggregate" } : bad("the engine cannot model (aggregate deductible only)");
    case "deductibleReset":
      if (value === "policy_year") return { value: "policy_year" };
      if (value === "policy_period") return { value: "policy_term" };
      return bad("does not say when the deductible returns");
    case "claimDate":
      return value === "admission" || value === "not_stated" ? {} : bad("the engine cannot model (it places a stay by its admission date)");
    default:
      return {};
  }
}

function clauseKey(c: ClauseRef): string {
  return `${c.sourceId}|${c.page}|${norm(c.quote)}`;
}

/** Builds the rule part of a PolicyConfig from the board, or lists why it cannot. */
export async function exportRules(board: Board, base: PolicyConfig, opts: { requireChallenge?: boolean } = {}): Promise<ExportResult> {
  const bb = await findBoard(board, base.id);
  if (!bb) return { ok: false, board: null, problems: [`No board for ${base.id}.`] };
  const state = await board.state(bb);
  const conv = await board.convergence(bb);
  const current = currentReadings(state);
  const conflicts = openConflicts(state);
  const problems: string[] = [];
  if (!conv.converged) problems.push(`The board reports blockers: ${conv.blockers.join("; ")}.`);
  if ((opts.requireChallenge ?? true) && !state.entries.some((e) => isKind(e, "reading") && tag(e, "round") === "challenger")) {
    problems.push("No second reader has challenged these readings yet.");
  }

  const evidence: Record<string, Evidence> = {};
  const clauses = {} as Record<RuleKey, ClauseRef[]>;
  const mapped: Record<string, string | undefined> = {};
  const notes: string[] = [];
  const coverAdditions: CoverAddition[] = [];

  for (const item of ITEMS) {
    const readings = current.get(item) ?? [];
    if (readings.length === 0) {
      problems.push(`${item}: no reading.`);
      continue;
    }
    if (conflicts.has(item)) problems.push(`${item}: open conflict (${conflicts.get(item)!.map((s) => s.id).join(", ")}).`);
    if (readings.some((e) => e.status === "disputed")) problems.push(`${item}: a reading is disputed.`);
    const values = [...new Set(readings.map((e) => tag(e, "value")!))];
    if (values.length > 1) {
      problems.push(`${item}: readings disagree (${values.join(" vs ")}).`);
      continue;
    }
    const value = values[0]!;
    const ids = new Set(readings.map((e) => e.id));
    const quotes = state.entries.filter((e) => isKind(e, "quote") && e.status === "active" && e.supports_entries.some((id) => ids.has(id)));
    const refs: ClauseRef[] = [];
    const seen = new Set<string>();
    for (const q of quotes) {
      const ref = { sourceId: tag(q, "source")!, page: Number(tag(q, "page")), section: q.source?.section ?? "", quote: q.content };
      if (seen.has(clauseKey(ref))) continue;
      seen.add(clauseKey(ref));
      refs.push(ref);
    }
    evidence[item] = { value, readings: [...ids], quotes: quotes.map((q) => q.id) };
    if (!UNQUOTABLE.has(value) && refs.length === 0) problems.push(`${item}: "${value}" has no verified quote.`);
    for (const n of new Set(readings.map(noteText).filter(Boolean))) notes.push(`${item}: ${n}`);

    if (item.startsWith("addition:")) {
      if (value === "present") {
        const kind = item.slice("addition:".length) as CoverAdditionKind;
        coverAdditions.push({ kind, summary: mainText(readings[0]!), clauses: refs });
      }
      continue;
    }
    const m = mapValue(item, value, base.termYears);
    if (m.problem) problems.push(m.problem);
    mapped[item] = m.value;
    clauses[item as RuleKey] = refs;
    if (refs.length === 0) notes.push(`${item}: the readers found no clause that states this ("${value}").`);
  }

  if (problems.length > 0) return { ok: false, board: bb, problems };
  const rules: RulePart = {
    termYears: base.termYears,
    coverReset: mapped.coverReset as "policy_year",
    deductibleScope: mapped.deductibleScope as "aggregate",
    deductibleReset: mapped.deductibleReset as "policy_year" | "policy_term",
    coverAdditions,
    clauses,
    notes,
  };
  return { ok: true, board: bb, rules, evidence, openQuestions: openQuestions(state) };
}

export function withRules(base: PolicyConfig, rules: RulePart): PolicyConfig {
  return { ...base, ...rules };
}

export interface NamedScenario {
  id: string;
  scenario: Scenario;
}

function describe(result: ScenarioResult): string {
  const pays = result.stays.map((s) => `${s.stayId} ${s.payout === null ? "cannot say" : formatRupees(s.payout)}`).join(", ");
  return `Payouts: ${pays}. Total ${result.totalPayout === null ? "cannot say" : formatRupees(result.totalPayout)}.`;
}

function resultEntry(id: string, result: ScenarioResult, used: Set<string>, evidence: Record<string, Evidence>, links: Links): NewEntry {
  const readings = [...used].flatMap((item) => evidence[item]?.readings ?? []);
  return {
    type: "calculation",
    label: `Scenario ${id}`,
    content: describe(result),
    confidence: 1,
    tags: ["kb:result", `scenario:${id}`, `digest:${digest(result)}`, ...[...used].sort().map((i) => `uses:${i}`)],
    supports_entries: readings,
    supersedes_entries: links.supersedes ?? [],
    addresses_signals: links.addresses ?? [],
  };
}

async function mustExport(board: Board, base: PolicyConfig, requireChallenge: boolean) {
  const exp = await exportRules(board, base, { requireChallenge });
  if (!exp.ok) throw new Error(`The board cannot give rules for ${base.id} yet:\n- ${exp.problems.join("\n- ")}`);
  return exp;
}

/** Runs scenarios with the rules on the board and records each result with the readings it used. */
export async function recordResults(board: Board, base: PolicyConfig, scenarios: NamedScenario[], opts: { requireChallenge?: boolean } = {}) {
  const exp = await mustExport(board, base, opts.requireChallenge ?? true);
  const policy = withRules(base, exp.rules);
  const state = await board.state(exp.board);
  const old = new Map(state.entries.filter((e) => isKind(e, "result") && e.status === "active").map((e) => [tag(e, "scenario")!, e.id]));
  const entries = scenarios.map(({ id, scenario }) => {
    const result = simulate(policy, scenario);
    const prior = old.get(id);
    return resultEntry(id, result, itemsUsed(policy, result), exp.evidence, prior ? { supersedes: [prior] } : {});
  });
  const created = await board.addEntries(exp.board, entries, "engine");
  return { board: exp.board, recorded: created.map((e) => ({ scenario: tag(e, "scenario")!, entry: e.id, uses: e.tags.filter((t) => t.startsWith("uses:")).map((t) => t.slice(5)) })) };
}

export interface ReviseReport {
  board: string;
  item: string;
  from: string;
  to: string;
  entry: string;
  superseded: string[];
  rechecked: { scenario: string; old: string; new: string; changed: boolean; ms: number }[];
  leftAlone: string[];
  /** Scenarios given that have no recorded result on the board; not rerun. */
  notRecorded: string[];
  verified: { checked: number; mismatches: string[] } | null;
  ms: { lookup: number; stale: number; engine: number; write: number; total: number };
}

/**
 * Changes one reading, finds the results that used it through the board's
 * relationships, marks only those stale and reruns only them.
 */
export async function revise(
  board: Board,
  pages: Pages,
  base: PolicyConfig,
  r: ItemReading,
  scenarios: NamedScenario[],
  opts: { verify?: boolean; requireChallenge?: boolean } = {},
): Promise<ReviseReport> {
  const t0 = performance.now();
  const bb = await needBoard(board, base.id);
  const state = await board.state(bb);
  if (openConflicts(state).has(r.item)) throw new Error(`${r.item} has an open conflict; resolve it before revising.`);
  const old = currentReadings(state).get(r.item) ?? [];
  if (old.length === 0) throw new Error(`There is no reading of ${r.item} to revise.`);
  verifiedOrThrow(pages, r, "revision");
  // Every recorded result must be rerunnable or checkable, so refuse before writing anything.
  const given = new Set(scenarios.map((s) => s.id));
  const recorded = state.entries.filter((e) => isKind(e, "result") && e.status === "active").map((e) => tag(e, "scenario")!);
  const missing = recorded.filter((id) => !given.has(id));
  if (missing.length > 0) throw new Error(`The board has results for ${missing.length} scenario(s) that were not given: ${missing.join(", ")}. Give every scenario file; nothing was changed.`);
  const notRecorded = scenarios.map((s) => s.id).filter((id) => !recorded.includes(id));
  const docs = await ensureDocuments(board, bb, pages, state);
  const oldIds = old.map((e) => e.id);
  const { entries } = await writeReadings(board, bb, pages, docs, [{ reading: itemReading(r, "revision"), links: { supersedes: oldIds } }]);
  const entry = entries[0]!;

  const t1 = performance.now();
  const after = await board.state(bb);
  const results = after.entries.filter((e) => isKind(e, "result") && e.status === "active");
  const dependents = results.filter((e) => e.supports_entries.some((id) => oldIds.includes(id)));
  const leftAlone = results.filter((e) => !dependents.includes(e));
  const t2 = performance.now();

  const stale = new Map<string, string>();
  for (const d of dependents) {
    const s = await board.addSignal(bb, "convergence_gap", `Stale: scenario ${tag(d, "scenario")} used ${r.item} reading ${oldIds.join(", ")}, now revised by ${entry.id}.`, "high", d.id);
    if (s) stale.set(d.id, s.id);
  }
  const t3 = performance.now();

  const exp = await mustExport(board, base, opts.requireChallenge ?? true);
  const policy = withRules(base, exp.rules);
  const byId = new Map(scenarios.map((s) => [s.id, s.scenario]));
  let engineMs = 0;
  const rechecked: ReviseReport["rechecked"] = [];
  const fresh: NewEntry[] = [];
  for (const d of dependents) {
    const id = tag(d, "scenario")!;
    const scenario = byId.get(id);
    if (!scenario) throw new Error(`Scenario ${id} is on the board but was not given.`);
    const s0 = performance.now();
    const result = simulate(policy, scenario);
    const used = itemsUsed(policy, result);
    const ms = performance.now() - s0;
    engineMs += ms;
    fresh.push(resultEntry(id, result, used, exp.evidence, { supersedes: [d.id], addresses: stale.has(d.id) ? [stale.get(d.id)!] : [] }));
    rechecked.push({ scenario: id, old: tag(d, "digest")!, new: digest(result), changed: tag(d, "digest") !== digest(result), ms });
  }
  const w0 = performance.now();
  await board.addEntries(bb, fresh, "engine");
  const writeMs = performance.now() - w0;

  let verified: ReviseReport["verified"] = null;
  if (opts.verify) {
    const mismatches: string[] = [];
    let checked = 0;
    for (const e of leftAlone) {
      const id = tag(e, "scenario")!;
      const scenario = byId.get(id)!;
      checked++;
      if (digest(simulate(policy, scenario)) !== tag(e, "digest")) mismatches.push(id);
    }
    verified = { checked, mismatches };
  }
  await board.iterate(bb);
  await board.snapshot(bb, `after-revision-${r.item}`);
  return {
    board: bb,
    item: r.item,
    from: [...new Set(old.map((e) => tag(e, "value")!))].join("/"),
    to: r.value,
    entry: entry.id,
    superseded: oldIds,
    rechecked,
    leftAlone: leftAlone.map((e) => tag(e, "scenario")!),
    notRecorded,
    verified,
    ms: { lookup: t2 - t1, stale: t3 - t2, engine: engineMs, write: writeMs, total: performance.now() - t0 },
  };
}

/**
 * - compared: both values could differ, and they are compared;
 * - fixed: the export gate lets only one value through and PolicyConfig allows
 *   only that value, so the row matches by construction;
 * - carried: copied from the configuration (termYears), not read by anyone.
 */
export type CompareKind = "compared" | "fixed" | "carried";

export interface CompareRow {
  item: string;
  kind: CompareKind;
  data: string;
  exported: string;
  same: boolean;
  dataPages: string[];
  exportPages: string[];
  sharedQuote: boolean;
}

const pagesOf = (refs: ClauseRef[]) => [...new Set(refs.map((c) => `${c.sourceId} p.${c.page}`))];

function sharesQuote(a: ClauseRef[], b: ClauseRef[]): boolean {
  return a.some((x) => b.some((y) => x.sourceId === y.sourceId && x.page === y.page && (norm(x.quote).includes(norm(y.quote)) || norm(y.quote).includes(norm(x.quote)))));
}

/** Compares an exported rule part with a policy file, rule by rule. Reports; never changes either side. */
export function compareRules(exported: RulePart, data: PolicyConfig, boardClaimDate?: string): CompareRow[] {
  // A PolicyConfig has no claimDate value, only clauses, so without the board's own value a quoted clause is taken to mean admission.
  const claimDate = (p: RulePart) => (p.clauses.claimDate.length > 0 ? "admission" : "not_stated");
  const value = (p: RulePart, rule: RuleKey): string => {
    switch (rule) {
      case "coverLimit": return "aggregate";
      case "coverReset": return p.coverReset;
      case "deductibleScope": return p.deductibleScope;
      case "deductibleReset": return p.deductibleReset;
      case "claimDate": return claimDate(p);
    }
  };
  const rows: CompareRow[] = RULES.map((rule) => {
    const d = value(data, rule);
    const e = rule === "claimDate" && boardClaimDate ? boardClaimDate : value(exported, rule);
    const kind: CompareKind = rule === "deductibleReset" || rule === "claimDate" ? "compared" : "fixed";
    return { item: rule, kind, data: d, exported: e, same: d === e, dataPages: pagesOf(data.clauses[rule]), exportPages: pagesOf(exported.clauses[rule]), sharedQuote: sharesQuote(data.clauses[rule], exported.clauses[rule]) };
  });
  rows.push({ item: "termYears", kind: "carried", data: String(data.termYears), exported: String(exported.termYears), same: data.termYears === exported.termYears, dataPages: [], exportPages: [], sharedQuote: false });
  for (const kind of KINDS) {
    const d = data.coverAdditions.find((a) => a.kind === kind);
    const e = exported.coverAdditions.find((a) => a.kind === kind);
    rows.push({
      item: `addition:${kind}`,
      kind: "compared",
      data: d ? "present" : "absent",
      exported: e ? "present" : "absent",
      same: !!d === !!e,
      dataPages: pagesOf(d?.clauses ?? []),
      exportPages: pagesOf(e?.clauses ?? []),
      sharedQuote: sharesQuote(d?.clauses ?? [], e?.clauses ?? []),
    });
  }
  return rows;
}
