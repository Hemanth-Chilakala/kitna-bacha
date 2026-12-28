import { describe, expect, test } from "vitest";
import * as fc from "fast-check";
import { HDFC_ID, POLICIES, PRO_ID } from "./engine-adapter.ts";
import { CUSTOM_ID, LIMITS, canonical, check, decodeDraft, encodeDraft, emptyDraft, exampleDraft, latestDate, nearAnniversary, sbiExampleDraft, type Answer, type Draft } from "./draft.ts";
import { runAll } from "./compute.ts";
import { addDays, fromDay, toDay } from "./dates.ts";

const L = 100_000;
// The link body is plain ASCII JSON, so the browser's base64 helpers are enough here.
const toB64url = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s: string) => JSON.parse(atob(s.replace(/-/g, "+").replace(/_/g, "/")));
const answer = fc.constantFrom<Answer>("yes", "no", "unsure");
const dayBetween = (a: string, b: string) => fc.integer({ min: toDay(a), max: toDay(b) }).map(fromDay);
const amount = fc.integer({ min: LIMITS.minAmount, max: LIMITS.maxAmount }).map(String);

/** Drafts the form can hold, across every plan, answer and date limit. */
const draftArb: fc.Arbitrary<Draft> = fc
  .record({
    mode: fc.constantFrom<"example" | "personal">("example", "personal"),
    policyId: fc.constantFrom(...POLICIES.map((p) => p.id), CUSTOM_ID),
    proYears: fc.constantFrom<2 | 3>(2, 3),
    termYears: fc.constantFrom<1 | 2 | 3>(1, 2, 3),
    reset: fc.constantFrom<"policy_year" | "policy_term" | "unsure">("policy_year", "policy_term", "unsure"),
    start: dayBetween(LIMITS.minDate, "2090-12-31"),
    pick: fc.nat(),
    cover: amount, ded: amount,
    earlier: answer,
    stayCount: fc.integer({ min: 1, max: 4 }),
    seeds: fc.array(fc.tuple(fc.double({ min: 0, max: 1, noNaN: true }), fc.option(fc.integer({ min: 0, max: LIMITS.maxStayDays })), amount, answer), { minLength: 4, maxLength: 4 }),
    next: fc.tuple(amount, fc.double({ min: 0, max: 1, noNaN: true }), answer),
  })
  .map((r) => {
    const p = POLICIES.find((x) => x.id === r.policyId);
    let ded = r.ded, cover = r.cover;
    if (p?.options.complete) {
      const pair = p.options.pairs![r.pick % p.options.pairs!.length]!;
      ded = String(pair.deductible);
      cover = String(pair.sumInsured[r.pick % pair.sumInsured.length]!);
    }
    const span = toDay(latestDate(r.start)) - toDay(r.start);
    const at = (f: number) => fromDay(toDay(r.start) + Math.floor(f * span));
    const stays = r.earlier === "yes" ? r.seeds.slice(0, r.stayCount).map(([f, len, elig, still], i) => {
      const admission = at(f);
      const discharge = len === null ? "" : addDays(admission, len);
      return { id: `s${i + 1}`, admission, discharge: discharge > "2100-12-31" ? "" : discharge, eligible: elig, stillIn: !discharge && nearAnniversary(r.start, admission) ? still : null };
    }) : [];
    const nextDate = at(r.next[1]);
    const d: Draft = {
      mode: r.mode, policyId: r.policyId, proYears: r.policyId === PRO_ID ? r.proYears : null,
      custom: r.policyId === CUSTOM_ID ? { termYears: r.termYears, reset: r.termYears === 1 ? null : r.reset, scope: "aggregate" } : { termYears: null, reset: null, scope: null },
      start: r.start, sumInsured: cover, deductible: ded, over80: r.policyId === HDFC_ID ? "no" : null, earlier: r.earlier, stays,
      next: { eligible: r.next[0], date: nextDate, stillIn: nearAnniversary(r.start, nextDate) ? r.next[2] : null },
    };
    return d;
  });

describe("share link", () => {
  test("every draft the validator accepts encodes and decodes to the same draft", () => {
    fc.assert(fc.property(draftArb, (d) => {
      fc.pre(check(d).status === "ready");
      const back = decodeDraft(`#${encodeDraft(d)}`);
      expect(back).toEqual({ ok: true, draft: canonical(d) });
    }), { numRuns: 400 });
  });

  test("the date limits hold at both ends", () => {
    const base = { ...exampleDraft(), mode: "personal" as const };
    for (const start of [LIMITS.minDate, "2090-12-31"]) {
      const last = latestDate(start) > LIMITS.maxDate ? LIMITS.maxDate : latestDate(start);
      const d: Draft = { ...base, start, stays: [{ id: "s1", admission: start, discharge: "", eligible: "1", stillIn: null }], next: { eligible: "1", date: last, stillIn: null } };
      if (nearAnniversary(start, last)) d.next.stillIn = "no";
      expect(check(d).status).toBe("ready");
      expect(decodeDraft(`#${encodeDraft(d)}`)).toEqual({ ok: true, draft: canonical(d) });
      const before: Draft = { ...d, stays: [{ ...d.stays[0]!, admission: addDays(start, -1) }] };
      expect(check(before).status).toBe("incomplete");
    }
  });

  test("anything else is refused", () => {
    const good = exampleDraft();
    const body = fromB64url(encodeDraft(good).slice(2));
    const enc = (o: unknown) => `#s=${toB64url(o)}`;
    expect(decodeDraft(enc(body)).ok).toBe(true);
    expect(decodeDraft(enc({ ...body, v: 1 }))).toEqual({ ok: false, why: "old" });
    for (const bad of [
      { ...body, x: 1 }, { ...body, c: 0 }, { ...body, c: LIMITS.maxAmount + 1 }, { ...body, s: "2026-02-30" },
      { ...body, b: [["2020-01-01", "", 1000, ""]] }, { ...body, e: "n" }, { ...body, o: "y" }, { ...body, y: 3 },
      { ...body, n: [0, "2027-01-15", ""] }, { ...body, b: [[body.b[0][0], "", 1.5, ""]] },
    ]) expect(decodeDraft(enc(bad)).ok, JSON.stringify(bad)).toBe(false);
  });

  test("Pro links must carry the policy length", () => {
    const d = sbiExampleDraft(PRO_ID);
    const body = fromB64url(encodeDraft(d).slice(2));
    expect(body.y).toBe(3);
    delete body.y;
    expect(decodeDraft(`#s=${toB64url(body)}`).ok).toBe(false);
  });
});

describe("SBI Pro policy length", () => {
  test("2-year and 3-year policies pay differently on the same bills", () => {
    const pay = (years: 2 | 3) => {
      const d: Draft = {
        ...emptyDraft(), policyId: PRO_ID, proYears: years, start: "2024-01-01", sumInsured: String(5 * L), deductible: String(2 * L), earlier: "yes",
        stays: [{ id: "s1", admission: "2025-02-10", discharge: "", eligible: String(1.5 * L), stillIn: null }],
        next: { eligible: String(3 * L), date: "2026-01-01", stillIn: null },
      };
      const c = check(d);
      if (c.status !== "ready") throw new Error(JSON.stringify(c));
      return runAll(c, false)[0]!.next.payout;
    };
    expect(pay(2)).toBe(1 * L);
    expect(pay(3)).toBe(2.5 * L);
  });

  test("no result until the length is chosen", () => {
    const d: Draft = { ...sbiExampleDraft(PRO_ID), mode: "personal", proYears: null };
    const c = check(d);
    expect(c.status).toBe("incomplete");
    if (c.status === "incomplete") expect(c.issues[0]!.field).toBe("proYears");
  });
});

describe("validator", () => {
  test("an empty personal draft asks for the plan first", () => {
    const c = check(emptyDraft());
    expect(c.status === "incomplete" && c.issues[0]!.field).toBe("plan");
  });
  test("HDFC above 80 shows no amount", () => {
    expect(check({ ...exampleDraft(), over80: "yes" })).toEqual({ status: "stopped", reason: "over80" });
    expect(check({ ...exampleDraft(), over80: "unsure" })).toEqual({ status: "stopped", reason: "over80" });
  });
  test("a still-in-hospital answer of yes or not sure makes the stay cross the anniversary", () => {
    for (const stillIn of ["yes", "unsure"] as const) {
      const d: Draft = { ...exampleDraft(), stays: [{ id: "s1", admission: "2027-01-20", discharge: "", eligible: String(L), stillIn }], next: { eligible: String(L), date: "2027-03-01", stillIn: null } };
      const c = check(d);
      expect(c.status).toBe("ready");
      if (c.status === "ready") {
        expect(c.scenario.stays[0]!.discharge).toBe("2027-02-01");
        expect(runAll(c, false)[0]!.sim.stays[0]!.status).toBe("cannot_say");
      }
    }
  });
});
