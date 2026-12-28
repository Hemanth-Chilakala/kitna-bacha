/**
 * What a reader returns about one policy configuration, and its checks.
 *
 * An "item" is one thing a reader decides: one of the five RuleKey rules, or
 * whether one kind of cover addition exists ("addition:<kind>").
 */
import type { CoverAdditionKind, RuleKey } from "@kitna-bacha/engine";

export const RULES: RuleKey[] = ["coverLimit", "coverReset", "deductibleScope", "deductibleReset", "claimDate"];
export const KINDS: CoverAdditionKind[] = ["yearly_bonus", "claim_free_bonus", "recharge", "optional_restore"];
export const ITEMS: string[] = [...RULES, ...KINDS.map((k) => `addition:${k}`)];

/** Allowed values per rule. "not_stated" and "other" keep the choice open. */
export const VALUES: Record<RuleKey, string[]> = {
  coverLimit: ["aggregate", "per_claim", "not_stated", "other"],
  coverReset: ["policy_year", "policy_period", "not_stated", "other"],
  deductibleScope: ["aggregate", "per_claim", "not_stated", "other"],
  deductibleReset: ["policy_year", "policy_period", "not_stated", "other"],
  claimDate: ["admission", "discharge", "illness_or_injury", "not_stated", "other"],
};
export const ADDITION_VALUES = ["present", "absent"];

/** Values that cannot be backed by a quote. */
export const UNQUOTABLE = new Set(["not_stated", "absent"]);

export interface Quote {
  sourceId: string;
  page: number;
  section: string;
  quote: string;
}

export interface RuleReading {
  value: string;
  quotes: Quote[];
  confidence: number;
  note?: string;
  /** Challenger only. */
  verdict?: "agree" | "disagree";
  reason?: string;
}

export interface AdditionReading {
  kind: string;
  summary: string;
  quotes: Quote[];
  confidence: number;
  note?: string;
}

export interface ReaderOutput {
  policyId: string;
  reader?: string;
  rules: Record<RuleKey, RuleReading>;
  coverAdditions: AdditionReading[];
  openQuestions: { rule: RuleKey | "coverAdditions" | null; question: string }[];
}

/** A single new reading of one item, from a resolution or a revision. */
export interface ItemReading {
  item: string;
  value: string;
  quotes: Quote[];
  note: string;
  by: string;
  confidence?: number;
  /** For an addition that is present: one plain sentence for the customer. */
  summary?: string;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function quoteErrors(where: string, v: unknown): string[] {
  if (!Array.isArray(v)) return [`${where}: quotes must be a list`];
  const out: string[] = [];
  v.forEach((q, i) => {
    const w = `${where}.quotes[${i}]`;
    if (!isObj(q)) return void out.push(`${w}: must be an object`);
    if (typeof q.sourceId !== "string" || q.sourceId === "") out.push(`${w}.sourceId: must be a non-empty string`);
    if (!Number.isInteger(q.page) || (q.page as number) < 1) out.push(`${w}.page: must be a whole number from 1`);
    if (typeof q.section !== "string") out.push(`${w}.section: must be a string`);
    if (typeof q.quote !== "string" || q.quote.trim() === "") out.push(`${w}.quote: must be a non-empty string`);
  });
  return out;
}

function confidenceError(where: string, v: unknown): string[] {
  return typeof v === "number" && v >= 0 && v <= 1 ? [] : [`${where}.confidence: must be a number from 0 to 1`];
}

/** Checks the shape of a reader's or challenger's output. Lists every problem. */
export function checkOutput(raw: unknown, role: "reader" | "challenger"): string[] {
  if (!isObj(raw)) return ["output must be a JSON object"];
  const errors: string[] = [];
  if (typeof raw.policyId !== "string") errors.push("policyId: must be a string");
  if (!isObj(raw.rules)) errors.push("rules: must be an object");
  else {
    for (const rule of RULES) {
      const r = raw.rules[rule];
      const w = `rules.${rule}`;
      if (!isObj(r)) {
        errors.push(`${w}: missing`);
        continue;
      }
      if (typeof r.value !== "string" || !VALUES[rule].includes(r.value)) errors.push(`${w}.value: must be one of ${VALUES[rule].join(", ")}`);
      errors.push(...quoteErrors(w, r.quotes), ...confidenceError(w, r.confidence));
      if (r.note !== undefined && typeof r.note !== "string") errors.push(`${w}.note: must be a string`);
      if (role === "challenger") {
        if (r.verdict !== "agree" && r.verdict !== "disagree") errors.push(`${w}.verdict: must be "agree" or "disagree"`);
        if (typeof r.reason !== "string") errors.push(`${w}.reason: must be a string`);
      }
    }
    for (const k of Object.keys(raw.rules)) if (!RULES.includes(k as RuleKey)) errors.push(`rules.${k}: not a known rule`);
  }
  if (!Array.isArray(raw.coverAdditions)) errors.push("coverAdditions: must be a list");
  else {
    const seen = new Set<string>();
    raw.coverAdditions.forEach((a, i) => {
      const w = `coverAdditions[${i}]`;
      if (!isObj(a)) return void errors.push(`${w}: must be an object`);
      if (typeof a.kind !== "string" || !KINDS.includes(a.kind as CoverAdditionKind)) errors.push(`${w}.kind: must be one of ${KINDS.join(", ")}`);
      else if (seen.has(a.kind)) errors.push(`${w}.kind: ${a.kind} is listed twice`);
      else seen.add(a.kind);
      if (typeof a.summary !== "string") errors.push(`${w}.summary: must be a string`);
      errors.push(...quoteErrors(w, a.quotes), ...confidenceError(w, a.confidence));
    });
  }
  if (!Array.isArray(raw.openQuestions)) errors.push("openQuestions: must be a list");
  else
    raw.openQuestions.forEach((q, i) => {
      const w = `openQuestions[${i}]`;
      if (!isObj(q) || typeof q.question !== "string") return void errors.push(`${w}: must be an object with a question`);
      if (q.rule !== null && q.rule !== undefined && q.rule !== "coverAdditions" && !RULES.includes(q.rule as RuleKey))
        errors.push(`${w}.rule: must be a rule name, coverAdditions or null`);
    });
  return errors;
}

export function checkItemReading(raw: unknown): string[] {
  if (!isObj(raw)) return ["must be a JSON object"];
  const errors: string[] = [];
  if (typeof raw.item !== "string" || !ITEMS.includes(raw.item)) errors.push(`item: must be one of ${ITEMS.join(", ")}`);
  else if (typeof raw.value !== "string" || !allowedValues(raw.item).includes(raw.value)) errors.push(`value: must be one of ${allowedValues(raw.item).join(", ")}`);
  errors.push(...quoteErrors("reading", raw.quotes));
  if (typeof raw.note !== "string" || raw.note.trim() === "") errors.push("note: must say why, in words");
  if (typeof raw.by !== "string" || raw.by === "") errors.push("by: must name who made this reading");
  if (raw.summary !== undefined && typeof raw.summary !== "string") errors.push("summary: must be a string");
  return errors;
}

export function allowedValues(item: string): string[] {
  return item.startsWith("addition:") ? ADDITION_VALUES : VALUES[item as RuleKey];
}
