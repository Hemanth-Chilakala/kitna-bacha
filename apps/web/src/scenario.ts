// App state, defaults and the share-link codec (strictly validated).
import type { IsoDate, PolicyConfig, Rupees, Scenario, Stay } from "./types.ts";
import { POLICIES, PRINTED, getPolicy, validate } from "./engine-adapter.ts";
import { addDays, anniversary, isIsoDate } from "./dates.ts";

export interface NextBill { eligible: Rupees; date: IsoDate }
export interface AppState { scenario: Scenario; next: NextBill }

export const MAX_STAYS = 12;
export const MAX_AMOUNT: Rupees = 100_000_000; // 10 crore
const L = 100_000;

export const HDFC_ID = "hdfc-medisure-super-top-up";

/** The opening question, as a scenario: HDFC ERGO's printed numbers, on our dates. */
export const QUIZ = {
  policyId: HDFC_ID, start: "2026-01-01", sumInsured: 8 * L, deductible: 2 * L,
  march: { id: "march", admission: "2026-03-10", eligible: 1.5 * L } as Stay,
  august: { id: "august", admission: "2026-08-14", eligible: 3 * L } as Stay,
};

export function defaultState(): AppState {
  return {
    scenario: {
      policyId: QUIZ.policyId, start: QUIZ.start, sumInsured: QUIZ.sumInsured, deductible: QUIZ.deductible,
      stays: [{ ...QUIZ.march, id: "s1" }, { ...QUIZ.august, id: "s2" }],
    },
    next: { eligible: 2 * L, date: "2026-11-20" },
  };
}

export function sbiState(policyId: string): AppState {
  const p = PRINTED.sbiPage20;
  return {
    scenario: {
      policyId, start: p.start, sumInsured: p.sumInsured, deductible: p.deductible,
      stays: p.claims.map((c, i) => ({ id: `s${i + 1}`, admission: c.admission, eligible: c.eligible })),
    },
    next: { eligible: 2 * L, date: "2023-03-01" },
  };
}

/** Pick the offered option closest to the wanted amount. */
export function nearest(options: readonly Rupees[], want: Rupees): Rupees {
  let best = options[0] ?? want;
  for (const o of options) if (Math.abs(o - want) < Math.abs(best - want)) best = o;
  return best;
}

export function switchPolicy(state: AppState, policy: PolicyConfig): AppState {
  const s = state.scenario;
  return {
    ...state,
    scenario: {
      ...s, policyId: policy.id,
      sumInsured: nearest(policy.options.sumInsured, s.sumInsured),
      deductible: nearest(policy.options.deductible, s.deductible),
    },
  };
}

export function newStayId(stays: readonly Stay[]): string {
  let n = stays.length + 1;
  while (stays.some((s) => s.id === `s${n}`)) n++;
  return `s${n}`;
}

// ---------- share link ----------
// #s=<base64url(JSON)>, JSON = {v:1,p,s,c,d,b:[[admission,discharge|"",eligible]],n:[eligible,date]}

function b64urlEncode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecode(s: string): string | null {
  if (!/^[A-Za-z0-9_-]{1,2000}$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
    return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
  } catch {
    return null;
  }
}

export function encodeState(st: AppState): string {
  const s = st.scenario;
  const body = {
    v: 1, p: s.policyId, s: s.start, c: s.sumInsured, d: s.deductible,
    b: s.stays.map((x) => [x.admission, x.discharge ?? "", x.eligible]),
    n: [st.next.eligible, st.next.date],
  };
  return `s=${b64urlEncode(JSON.stringify(body))}`;
}

const isAmount = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= 0 && x <= MAX_AMOUNT;
const hasExactKeys = (o: object, keys: string[]) => {
  const k = Object.keys(o).sort();
  return k.length === keys.length && [...keys].sort().every((x, i) => x === k[i]);
};

/** Returns null for anything that is not exactly a valid scenario. */
export function decodeState(hash: string): AppState | null {
  const m = /^#?s=([A-Za-z0-9_-]+)$/.exec(hash);
  if (!m) return null;
  const text = b64urlDecode(m[1]!);
  if (text === null || text.length > 3000) return null;
  let o: unknown;
  try { o = JSON.parse(text); } catch { return null; }
  if (typeof o !== "object" || o === null || Array.isArray(o)) return null;
  const r = o as Record<string, unknown>;
  if (!hasExactKeys(r, ["v", "p", "s", "c", "d", "b", "n"]) || r.v !== 1) return null;
  if (typeof r.p !== "string") return null;
  const policy = getPolicy(r.p);
  if (!policy || !isIsoDate(r.s) || !isAmount(r.c) || !isAmount(r.d)) return null;
  if (!policy.options.sumInsured.includes(r.c) || !policy.options.deductible.includes(r.d)) return null;
  const latest = anniversary(r.s, 10);
  if (!Array.isArray(r.b) || r.b.length > MAX_STAYS) return null;
  const stays: Stay[] = [];
  for (const [i, row] of r.b.entries()) {
    if (!Array.isArray(row) || row.length !== 3) return null;
    const [adm, dis, amt] = row as unknown[];
    if (!isIsoDate(adm) || adm < r.s || adm > latest || !isAmount(amt)) return null;
    if (dis !== "" && (!isIsoDate(dis) || dis < adm || dis > addDays(adm, 365))) return null;
    stays.push(dis === "" ? { id: `s${i + 1}`, admission: adm, eligible: amt } : { id: `s${i + 1}`, admission: adm, discharge: dis as IsoDate, eligible: amt });
  }
  if (!Array.isArray(r.n) || r.n.length !== 2) return null;
  const [ne, nd] = r.n as unknown[];
  if (!isAmount(ne) || !isIsoDate(nd) || nd < r.s || nd > latest) return null;
  const scenario: Scenario = { policyId: policy.id, start: r.s, sumInsured: r.c, deductible: r.d, stays };
  if (!validate(policy, scenario).ok) return null;
  return { scenario, next: { eligible: ne, date: nd } };
}

export { POLICIES };
