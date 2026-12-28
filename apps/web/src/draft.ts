// What the form holds, the one validator, and the share-link codec.
// The form, the calculation and the decoder all go through check(), with the same limits.
import type { IsoDate, PolicyConfig, Rupees, Scenario, Stay } from "./types.ts";
import { EXAMPLES, HDFC_ID, PRO_ID, getPolicy, lengthsOffered, policyFor, validate } from "./engine-adapter.ts";
import { addDays, anniversary, isIsoDate, policyYearOf, showDate, toDay } from "./dates.ts";

export type Answer = "yes" | "no" | "unsure";
export type Reset = "policy_year" | "policy_term";
export interface CustomAnswers { termYears: 1 | 2 | 3 | null; reset: Reset | "unsure" | null; scope: "aggregate" | "per_bill" | null }
/** Raw text as typed. Amounts are digit strings; dates are YYYY-MM-DD or "". */
export interface DraftStay { id: string; admission: string; discharge: string; eligible: string; stillIn: Answer | null }
export interface Draft {
  mode: "example" | "personal";
  policyId: string | null;
  proYears: 2 | 3 | null;
  custom: CustomAnswers;
  start: string;
  sumInsured: string;
  deductible: string;
  over80: Answer | null;
  earlier: Answer | null;
  stays: DraftStay[];
  next: { eligible: string; date: string; stillIn: Answer | null };
}

export const CUSTOM_ID = "other-super-top-up";
export const LIMITS = {
  minDate: "2000-01-01", maxDate: "2100-12-31",
  minAmount: 1, maxAmount: 100_000_000, maxStays: 12,
  /** Stays and the next bill must fall within this many years of the start. */
  yearsAhead: 10, maxStayDays: 365, nearAnniversaryDays: 30,
} as const;
const L = 100_000;

export const NO_CUSTOM: CustomAnswers = { termYears: null, reset: null, scope: null };

export function emptyDraft(): Draft {
  return {
    mode: "personal", policyId: null, proYears: null, custom: { ...NO_CUSTOM }, start: "", sumInsured: "", deductible: "",
    over80: null, earlier: null, stays: [], next: { eligible: "", date: "", stillIn: null },
  };
}

/** The opening question, as a scenario: HDFC ERGO's printed numbers, on our dates. */
export const QUIZ = {
  policyId: HDFC_ID, start: "2026-02-01", sumInsured: 8 * L, deductible: 2 * L,
  march: { id: "march", admission: "2026-03-10", eligible: 1.5 * L } as Stay,
  august: { id: "august", admission: "2026-08-14", eligible: 3 * L } as Stay,
};

export function exampleDraft(): Draft {
  return {
    mode: "example", policyId: QUIZ.policyId, proYears: null, custom: { ...NO_CUSTOM },
    start: QUIZ.start, sumInsured: String(QUIZ.sumInsured), deductible: String(QUIZ.deductible), over80: "no", earlier: "yes",
    stays: [QUIZ.march, QUIZ.august].map((s, i) => ({ id: `s${i + 1}`, admission: s.admission, discharge: "", eligible: String(s.eligible), stillIn: null })),
    next: { eligible: String(2 * L), date: "2026-12-10", stillIn: null },
  };
}

/** SBI General's printed example (page 20), always on a 3-year policy as printed. */
export function sbiExampleDraft(policyId: string): Draft {
  const ex = policyId === PRO_ID ? EXAMPLES.sbiPro : EXAMPLES.sbiPlus;
  const s = ex.scenario;
  return {
    mode: "example", policyId, proYears: policyId === PRO_ID ? 3 : null, custom: { ...NO_CUSTOM },
    start: s.start, sumInsured: String(s.sumInsured), deductible: String(s.deductible), over80: null, earlier: "yes",
    stays: s.stays.map((x, i) => ({ id: `s${i + 1}`, admission: x.admission, discharge: x.discharge ?? "", eligible: String(x.eligible), stillIn: null })),
    next: { eligible: String(2 * L), date: "2023-03-01", stillIn: null },
  };
}

// ---------- policies ----------

/** A PolicyConfig built from the visitor's answers. No document, so no clauses, quotes or insurer. */
export function customPolicy(termYears: 1 | 2 | 3, reset: Reset): PolicyConfig {
  return {
    id: CUSTOM_ID, insurer: "", product: "Other super top-up", plan: null, uin: "", sources: [],
    termYears, coverReset: "policy_year", deductibleScope: "aggregate",
    deductibleReset: termYears === 1 ? "policy_year" : reset,
    options: { sumInsured: [], deductible: [], complete: false },
    coverAdditions: [], clauses: { coverLimit: [], coverReset: [], deductibleScope: [], deductibleReset: [], claimDate: [] },
    notes: ["From your answers, not checked against a document. Bonuses, refills and other policy features are not counted."],
  };
}

export interface Variant { label: string | null; policy: PolicyConfig }

/** The readings to calculate: one, or two when the visitor is not sure how the deductible resets. */
export function variantsOf(d: Draft): Variant[] {
  if (d.policyId === CUSTOM_ID) {
    const { termYears: t, reset, scope } = d.custom;
    if (t === null || scope !== "aggregate" || (t > 1 && reset === null)) return [];
    if (t === 1 || reset !== "unsure") return [{ label: null, policy: customPolicy(t, reset === "policy_term" ? "policy_term" : "policy_year") }];
    return [
      { label: "If it starts again every policy year", policy: customPolicy(t, "policy_year") },
      { label: `If it starts again once every ${t} years`, policy: customPolicy(t, "policy_term") },
    ];
  }
  const p = d.policyId ? policyFor(d.policyId, d.proYears) : undefined;
  return p ? [{ label: null, policy: p }] : [];
}

/** Where the plan needs a length choice: SBI Pro. */
export const needsLength = (d: Draft) => d.policyId !== null && lengthsOffered(d.policyId) !== null;

/** Cover amounts sold with this deductible, when the document pairs them. */
export function coverOptions(policy: PolicyConfig, deductible: Rupees | null): readonly Rupees[] {
  return policy.options.pairs?.find((p) => p.deductible === deductible)?.sumInsured ?? policy.options.sumInsured;
}

// ---------- dates ----------

/** The anniversary that ends the policy year containing date. */
export function nextAnniversary(start: IsoDate, date: IsoDate): IsoDate {
  return anniversary(start, policyYearOf(start, date) + 1);
}

/** True when a date falls within 30 days before an anniversary, so a stay starting then may run across it. */
export function nearAnniversary(start: IsoDate, date: IsoDate): boolean {
  const days = toDay(nextAnniversary(start, date)) - toDay(date);
  return days > 0 && days <= LIMITS.nearAnniversaryDays;
}

/** Start of the deductible period that contains date. */
export function deductiblePeriodStart(policy: PolicyConfig, start: IsoDate, date: IsoDate): IsoDate {
  const n = Math.max(0, policyYearOf(start, date));
  const k = policy.deductibleReset === "policy_year" ? n : Math.floor(n / policy.termYears) * policy.termYears;
  return anniversary(start, k);
}

export const latestDate = (start: IsoDate) => anniversary(start, LIMITS.yearsAhead);

// ---------- the validator ----------

export type Field =
  | "plan" | "proYears" | "custom.termYears" | "custom.reset" | "custom.scope" | "start" | "sumInsured" | "deductible"
  | "over80" | "earlier" | "next.eligible" | "next.date" | "next.stillIn" | `stay.${string}.${"admission" | "discharge" | "eligible" | "stillIn"}`;
export interface Issue { field: Field; kind: "missing" | "invalid"; message: string }

export interface Ready {
  status: "ready";
  variants: Variant[];
  scenario: Scenario;
  next: { eligible: Rupees; date: IsoDate; crossesTo: IsoDate | null };
}
export type Checked =
  | { status: "incomplete"; issues: Issue[] }
  | { status: "stopped"; reason: "per_bill" | "over80" }
  | Ready;

/** Whole rupees from digits (commas and spaces ignored). null if not an amount at all. */
export function parseRupees(raw: string): number | null {
  const t = raw.replace(/[,\s₹]/g, "");
  if (!/^\d{1,12}$/.test(t)) return null;
  return Number(t);
}

function amount(raw: string, field: Field, what: string, issues: Issue[]): Rupees | null {
  if (raw.trim() === "") { issues.push({ field, kind: "missing", message: `Enter ${what}.` }); return null; }
  const n = parseRupees(raw);
  if (n === null || n < LIMITS.minAmount || n > LIMITS.maxAmount) {
    issues.push({ field, kind: "invalid", message: `Fix ${what}: whole rupees, from ₹1 to ₹10 crore.` });
    return null;
  }
  return n;
}

function date(raw: string, field: Field, what: string, min: IsoDate, max: IsoDate, issues: Issue[], optional = false): IsoDate | null {
  if (raw === "") { if (!optional) issues.push({ field, kind: "missing", message: `Enter ${what}.` }); return null; }
  if (!isIsoDate(raw) || raw < min || raw > max) {
    issues.push({ field, kind: "invalid", message: `Fix ${what}: a date from ${showDate(min)} to ${showDate(max)}.` });
    return null;
  }
  return raw;
}

function answered<T>(v: T | null, field: Field, message: string, issues: Issue[]): v is T {
  if (v === null) { issues.push({ field, kind: "missing", message }); return false; }
  return true;
}

export function check(d: Draft): Checked {
  const issues: Issue[] = [];
  // 1. Plan, and its length or rules.
  const known = d.policyId !== null && d.policyId !== CUSTOM_ID ? getPolicy(d.policyId) : undefined;
  if (d.policyId === null) issues.push({ field: "plan", kind: "missing", message: "Choose the policy." });
  else if (d.policyId !== CUSTOM_ID && !known) issues.push({ field: "plan", kind: "invalid", message: "Choose the policy again." });
  if (known && lengthsOffered(known.id)) {
    const ok = d.proYears !== null && lengthsOffered(known.id)!.includes(d.proYears);
    if (!ok) issues.push({ field: "proYears", kind: "missing", message: "Answer: how long is your policy period?" });
  }
  if (d.policyId === CUSTOM_ID) {
    const c = d.custom;
    if (answered(c.termYears, "custom.termYears", "Answer: how long is the policy period?", issues) && c.termYears > 1)
      answered(c.reset, "custom.reset", "Answer: when does the deductible start again?", issues);
    if (answered(c.scope, "custom.scope", "Answer: how does the deductible count bills?", issues) && c.scope === "per_bill" && !issues.length)
      return { status: "stopped", reason: "per_bill" };
  }
  // 2. Start date.
  const start = date(d.start, "start", "the policy start date", LIMITS.minDate, LIMITS.maxDate, issues);
  // 3. Cover and deductible, and the age question where the plan needs it.
  const ded = amount(d.deductible, "deductible", "the deductible", issues);
  const cover = amount(d.sumInsured, "sumInsured", "the cover", issues);
  if (known?.options.complete) {
    if (ded !== null && !known.options.deductible.includes(ded)) issues.push({ field: "deductible", kind: "invalid", message: "Choose a deductible this policy is sold with." });
    else if (cover !== null && !coverOptions(known, ded).includes(cover)) issues.push({ field: "sumInsured", kind: "invalid", message: "Choose a cover amount sold with this deductible." });
  }
  if (d.policyId === HDFC_ID && answered(d.over80, "over80", "Answer: is the patient above the age of 80?", issues) && d.over80 !== "no" && !issues.length)
    return { status: "stopped", reason: "over80" };
  // 4. Earlier stays.
  const stays: Stay[] = [];
  if (answered(d.earlier, "earlier", "Answer the question about earlier hospital stays.", issues) && d.earlier === "yes") {
    if (d.stays.length === 0) issues.push({ field: "earlier", kind: "missing", message: "Add the earlier stay, or answer No." });
    if (d.stays.length > LIMITS.maxStays) issues.push({ field: "earlier", kind: "invalid", message: `Up to ${LIMITS.maxStays} stays.` });
    d.stays.forEach((s, i) => {
      const n = i + 1;
      const max = start ? latestDate(start) : LIMITS.maxDate;
      const adm = date(s.admission, `stay.${s.id}.admission`, `the admission date of stay ${n}`, start ?? LIMITS.minDate, max, issues);
      const dis = date(s.discharge, `stay.${s.id}.discharge`, `the date stay ${n} ended`, adm ?? LIMITS.minDate, adm ? addDays(adm, LIMITS.maxStayDays) : LIMITS.maxDate, issues, true);
      const elig = amount(s.eligible, `stay.${s.id}.eligible`, `the eligible amount of stay ${n}`, issues);
      let discharge: IsoDate | null = dis;
      if (start && adm && !dis && nearAnniversary(start, adm)) {
        const anniv = nextAnniversary(start, adm);
        if (answered(s.stillIn, `stay.${s.id}.stillIn`, `Answer: was the patient in stay ${n} still in hospital on ${showDate(anniv)}?`, issues) && s.stillIn !== "no")
          discharge = anniv; // Yes or not sure: the stay may run across the anniversary.
      }
      if (adm && elig !== null) stays.push(discharge ? { id: s.id, admission: adm, discharge, eligible: elig } : { id: s.id, admission: adm, eligible: elig });
    });
  }
  // 5. Next bill.
  const nextElig = amount(d.next.eligible, "next.eligible", "the eligible amount of the next bill", issues);
  const nextDate = date(d.next.date, "next.date", "the date of the next bill", start ?? LIMITS.minDate, start ? latestDate(start) : LIMITS.maxDate, issues);
  let crossesTo: IsoDate | null = null;
  if (start && nextDate && nearAnniversary(start, nextDate)) {
    const anniv = nextAnniversary(start, nextDate);
    if (answered(d.next.stillIn, "next.stillIn", `Answer: will the patient still be in hospital on ${showDate(anniv)}?`, issues) && d.next.stillIn !== "no") crossesTo = anniv;
  }
  if (issues.length) return { status: "incomplete", issues };

  const variants = variantsOf(d);
  const scenario: Scenario = { policyId: variants[0]!.policy.id, start: start!, sumInsured: cover!, deductible: ded!, stays };
  for (const v of variants) {
    const r = validate(v.policy, scenario);
    if (!r.ok) return { status: "incomplete", issues: r.errors.map((message) => ({ field: "plan" as Field, kind: "invalid" as const, message })) };
  }
  return { status: "ready", variants, scenario, next: { eligible: nextElig!, date: nextDate!, crossesTo } };
}

/** The first thing to do before a result can show, in plain words. */
export function firstStep(c: Checked): string | null {
  if (c.status !== "incomplete") return null;
  const bad = c.issues.find((i) => i.kind === "invalid");
  if (bad) return bad.message.startsWith("Fix ") ? `${bad.message.replace(/:.*$/, "")} above to see the result.` : bad.message;
  return c.issues[0]?.message ?? null;
}

/** Only the parts of the draft that mean something for its plan and answers. */
export function canonical(d: Draft): Draft {
  const custom = d.policyId === CUSTOM_ID ? { ...d.custom, reset: d.custom.termYears === 1 ? null : d.custom.reset } : { ...NO_CUSTOM };
  const norm = (raw: string) => { const n = parseRupees(raw); return n === null ? raw : String(n); };
  const stays = d.earlier === "yes" ? d.stays.map((s, i) => ({
    id: `s${i + 1}`, admission: s.admission, discharge: s.discharge, eligible: norm(s.eligible),
    stillIn: d.start && s.admission && !s.discharge && isIsoDate(d.start) && isIsoDate(s.admission) && nearAnniversary(d.start, s.admission) ? s.stillIn : null,
  })) : [];
  const nextStill = isIsoDate(d.start) && isIsoDate(d.next.date) && nearAnniversary(d.start, d.next.date) ? d.next.stillIn : null;
  return {
    mode: d.mode, policyId: d.policyId, proYears: d.policyId && lengthsOffered(d.policyId) ? d.proYears : null, custom,
    start: d.start, sumInsured: norm(d.sumInsured), deductible: norm(d.deductible),
    over80: d.policyId === HDFC_ID ? d.over80 : null, earlier: d.earlier, stays,
    next: { eligible: norm(d.next.eligible), date: d.next.date, stillIn: nextStill },
  };
}

// ---------- share link ----------
// #s=<base64url(JSON)>. Version 2:
// {v:2, m:"e"|"p", p, s, c, d, e:"y"|"n"|"u", b:[[admission, discharge|"", eligible, stillIn]], n:[eligible, date, stillIn]}
// plus y:2|3 for a plan sold in several lengths, o:"y"|"n"|"u" for HDFC, a:[years, reset, scope] for other super top-ups.
// stillIn is "y"|"n"|"u"|"". Nothing else is carried.

const A2C = { yes: "y", no: "n", unsure: "u" } as const;
const C2A: Record<string, Answer> = { y: "yes", n: "no", u: "unsure" };
const R2C = { policy_year: "y", policy_term: "t", unsure: "u" } as const;
const C2R: Record<string, Reset | "unsure"> = { y: "policy_year", t: "policy_term", u: "unsure" };
const S2C = { aggregate: "a", per_bill: "b" } as const;
const C2S: Record<string, "aggregate" | "per_bill"> = { a: "aggregate", b: "per_bill" };

function b64urlEncode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecode(s: string): string | null {
  if (!/^[A-Za-z0-9_-]{1,3000}$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
    return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
  } catch {
    return null;
  }
}

/** Encode a draft the validator accepts. */
export function encodeDraft(draft: Draft): string {
  const d = canonical(draft);
  const num = (raw: string) => parseRupees(raw) ?? 0;
  const still = (a: Answer | null) => (a ? A2C[a] : "");
  const body: Record<string, unknown> = {
    v: 2, m: d.mode === "example" ? "e" : "p", p: d.policyId, s: d.start, c: num(d.sumInsured), d: num(d.deductible),
    e: d.earlier ? A2C[d.earlier] : "", b: d.stays.map((x) => [x.admission, x.discharge, num(x.eligible), still(x.stillIn)]),
    n: [num(d.next.eligible), d.next.date, still(d.next.stillIn)],
  };
  if (d.proYears !== null) body.y = d.proYears;
  if (d.over80 !== null) body.o = A2C[d.over80];
  if (d.policyId === CUSTOM_ID) body.a = [d.custom.termYears, d.custom.reset ? R2C[d.custom.reset] : "", d.custom.scope ? S2C[d.custom.scope] : ""];
  return `s=${b64urlEncode(JSON.stringify(body))}`;
}

export type Decoded = { ok: true; draft: Draft } | { ok: false; why: "old" | "bad" };

const isInt = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= 0;
const isStr = (x: unknown): x is string => typeof x === "string" && x.length <= 10;

/** Strict: anything that is not exactly what encodeDraft writes for a ready draft is refused. */
export function decodeDraft(hash: string): Decoded {
  const bad = { ok: false, why: "bad" } as const;
  const m = /^#?s=([A-Za-z0-9_-]+)$/.exec(hash);
  if (!m) return bad;
  const text = b64urlDecode(m[1]!);
  if (text === null || text.length > 4000) return bad;
  let o: unknown;
  try { o = JSON.parse(text); } catch { return bad; }
  if (typeof o !== "object" || o === null || Array.isArray(o)) return bad;
  const r = o as Record<string, unknown>;
  if (r.v === 1) return { ok: false, why: "old" };
  if (r.v !== 2 || typeof r.p !== "string") return bad;
  const keys = ["v", "m", "p", "s", "c", "d", "e", "b", "n"];
  if (lengthsOffered(r.p)) keys.push("y");
  if (r.p === HDFC_ID) keys.push("o");
  if (r.p === CUSTOM_ID) keys.push("a");
  const k = Object.keys(r).sort();
  if (k.length !== keys.length || ![...keys].sort().every((x, i) => x === k[i])) return bad;
  if ((r.m !== "e" && r.m !== "p") || !isStr(r.s) || !isInt(r.c) || !isInt(r.d) || typeof r.e !== "string" || !C2A[r.e]) return bad;
  if (!Array.isArray(r.b) || r.b.length > LIMITS.maxStays || !Array.isArray(r.n) || r.n.length !== 3) return bad;
  const stays: DraftStay[] = [];
  for (const [i, row] of r.b.entries()) {
    if (!Array.isArray(row) || row.length !== 4) return bad;
    const [adm, dis, elig, st] = row as unknown[];
    if (!isStr(adm) || !isStr(dis) || !isInt(elig) || typeof st !== "string" || (st !== "" && !C2A[st])) return bad;
    stays.push({ id: `s${i + 1}`, admission: adm, discharge: dis, eligible: String(elig), stillIn: st === "" ? null : C2A[st]! });
  }
  const [ne, nd, ns] = r.n as unknown[];
  if (!isInt(ne) || !isStr(nd) || typeof ns !== "string" || (ns !== "" && !C2A[ns])) return bad;
  let custom = { ...NO_CUSTOM };
  if (r.p === CUSTOM_ID) {
    if (!Array.isArray(r.a) || r.a.length !== 3) return bad;
    const [t, rc, sc] = r.a as unknown[];
    if ((t !== 1 && t !== 2 && t !== 3) || typeof rc !== "string" || typeof sc !== "string" || !C2S[sc]) return bad;
    if (t === 1 ? rc !== "" : !C2R[rc]) return bad;
    custom = { termYears: t, reset: t === 1 ? null : C2R[rc]!, scope: C2S[sc]! };
  }
  if ("y" in r && r.y !== 2 && r.y !== 3) return bad;
  if ("o" in r && (typeof r.o !== "string" || !C2A[r.o])) return bad;
  const draft: Draft = {
    mode: r.m === "e" ? "example" : "personal", policyId: r.p, proYears: "y" in r ? (r.y as 2 | 3) : null, custom,
    start: r.s, sumInsured: String(r.c), deductible: String(r.d),
    over80: "o" in r ? C2A[r.o as string]! : null, earlier: C2A[r.e]!, stays,
    next: { eligible: String(ne), date: nd, stillIn: ns === "" ? null : C2A[ns]! },
  };
  // Same validator as the form; and the link must be exactly what we would write.
  if (check(draft).status !== "ready") return bad;
  if (JSON.stringify(canonical(draft)) !== JSON.stringify(draft)) return bad;
  return { ok: true, draft };
}

