import { describe, expect, test } from "vitest";
import * as fc from "fast-check";
import { HDFC_ID, POLICIES, PRO_ID } from "./engine-adapter.ts";
import {
  CUSTOM_ID, LIMITS, canonical, check, decodeDraft, encodeDraft, emptyDraft, endedNeeded, exampleDraft, latestDate, nearAnniversary,
  nextAnniversary, periodKey, sbiExampleDraft, type Answer, type Draft,
} from "./draft.ts";
import { runAll } from "./compute.ts";
import { addDays, fromDay, toDay } from "./dates.ts";

const L = 100_000;
// The link body is plain ASCII JSON, so the browser's base64 helpers are enough here.
const toB64url = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s: string) => JSON.parse(atob(s.replace(/-/g, "+").replace(/_/g, "/")));
const answer = fc.constantFrom<Answer>("yes", "no", "unsure");
const dayBetween = (a: string, b: string) => fc.integer({ min: toDay(a), max: toDay(b) }).map(fromDay);
const amount = fc.integer({ min: LIMITS.minAmount, max: LIMITS.maxAmount }).map(String);

/** Confirm the earlier-stays answer for the period the draft now has, as the form does when it is answered. */
const confirmed = (d: Draft): Draft => ({ ...d, earlierFor: periodKey(d) });

/** A personal draft for one HDFC year starting in January. */
function hdfc(stays: Draft["stays"], next: { eligible: string; date: string }, extra: Partial<Draft> = {}): Draft {
  return confirmed({
    ...emptyDraft(), policyId: HDFC_ID, start: "2026-01-01", sumInsured: String(8 * L), deductible: String(2 * L), over80: "no",
    earlier: stays.length ? "yes" : "no", stays, next: { ...next, stillIn: null, stillAt: "" }, ...extra,
  });
}
const stay = (admission: string, eligible: number, discharge = ""): Draft["stays"][number] =>
  ({ id: `s${admission}`, admission, discharge, eligible: String(eligible), ended: null, endedAt: "" });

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
    next: fc.tuple(amount, fc.double({ min: 0, max: 1, noNaN: true }), fc.option(answer)),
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
    const nextDate = at(r.next[1]);
    const near = nearAnniversary(r.start, nextDate);
    const nextStill = near ? (r.next[2] ?? "no") : r.next[2];
    let d: Draft = {
      mode: r.mode, policyId: r.policyId, proYears: r.policyId === PRO_ID ? r.proYears : null,
      custom: r.policyId === CUSTOM_ID ? { termYears: r.termYears, reset: r.termYears === 1 ? null : r.reset, scope: "aggregate" } : { termYears: null, reset: null, scope: null },
      start: r.start, sumInsured: cover, deductible: ded, over80: r.policyId === HDFC_ID ? "no" : null, earlier: r.earlier,
      stays: r.earlier === "yes" ? r.seeds.slice(0, r.stayCount).map(([f, len, elig], i) => {
        const admission = at(f);
        const discharge = len === null ? "" : addDays(admission, len);
        return { id: `s${i + 1}`, admission, discharge: discharge > "2100-12-31" ? "" : discharge, eligible: elig, ended: null, endedAt: "" };
      }) : [],
      next: { eligible: r.next[0], date: nextDate, stillIn: nextStill, stillAt: nextStill ? nextAnniversary(r.start, nextDate) : "" },
      earlierFor: null,
    };
    // Answer every "did this stay end before…" question the form would ask.
    d = { ...d, stays: d.stays.map((s, i) => (endedNeeded(d, s) ? { ...s, ended: r.seeds[i]![3], endedAt: nextAnniversary(r.start, s.admission) } : s)) };
    return confirmed(d);
  });

describe("share link", () => {
  test("every draft the validator accepts encodes and decodes to the same draft", () => {
    fc.assert(fc.property(draftArb, (d) => {
      fc.pre(check(d).status === "ready");
      expect(decodeDraft(`#${encodeDraft(d)}`)).toEqual({ ok: true, draft: canonical(d) });
    }), { numRuns: 500 });
  });

  test("the date limits hold at both ends", () => {
    for (const start of [LIMITS.minDate, "2090-12-31"]) {
      const last = latestDate(start) > LIMITS.maxDate ? LIMITS.maxDate : latestDate(start);
      let d: Draft = { ...exampleDraft(), mode: "personal", start, stays: [stay(start, 1)], next: { eligible: "1", date: last, stillIn: null, stillAt: "" } };
      if (nearAnniversary(start, last)) d.next = { ...d.next, stillIn: "no", stillAt: nextAnniversary(start, last) };
      d = { ...d, stays: d.stays.map((s) => (endedNeeded(d, s) ? { ...s, ended: "yes", endedAt: nextAnniversary(start, s.admission) } : s)) };
      d = confirmed(d);
      expect(check(d).status).toBe("ready");
      expect(decodeDraft(`#${encodeDraft(d)}`)).toEqual({ ok: true, draft: canonical(d) });
      expect(check(confirmed({ ...d, stays: [{ ...d.stays[0]!, admission: addDays(start, -1) }] })).status).toBe("incomplete");
    }
  });

  test("anything else is refused; older links ask for the details again", () => {
    const body = fromB64url(encodeDraft(exampleDraft()).slice(2));
    const enc = (o: unknown) => `#s=${toB64url(o)}`;
    expect(decodeDraft(enc(body)).ok).toBe(true);
    expect(decodeDraft(enc({ ...body, v: 1 }))).toEqual({ ok: false, why: "old" });
    expect(decodeDraft(enc({ ...body, v: 2 }))).toEqual({ ok: false, why: "old" });
    for (const bad of [
      { ...body, x: 1 }, { ...body, c: 0 }, { ...body, c: LIMITS.maxAmount + 1 }, { ...body, s: "2026-02-30" },
      { ...body, b: [["2020-01-01", "", 1000, ""]] }, { ...body, e: "n" }, { ...body, o: "y" }, { ...body, y: 3 },
      { ...body, n: [0, "2026-12-10", ""] }, { ...body, b: [[body.b[0][0], "", 1.5, ""]] }, { ...body, b: [[body.b[0][0], "", 150000, "y"], body.b[1]] },
    ]) expect(decodeDraft(enc(bad)).ok, JSON.stringify(bad)).toBe(false);
  });

  test("Pro links must carry the policy length", () => {
    const body = fromB64url(encodeDraft(sbiExampleDraft(PRO_ID)).slice(2));
    expect(body.y).toBe(3);
    delete body.y;
    expect(decodeDraft(`#s=${toB64url(body)}`).ok).toBe(false);
  });

  test("the ended and still-in-hospital answers survive the link", () => {
    const d = hdfc([{ ...stay("2026-12-01", 1.5 * L), ended: "unsure", endedAt: "2027-01-01" }], { eligible: String(3 * L), date: "2027-02-10" });
    const withNext: Draft = { ...d, next: { ...d.next, stillIn: "unsure", stillAt: "2028-01-01" } };
    for (const x of [d, withNext]) {
      expect(check(x).status).toBe("ready");
      expect(decodeDraft(`#${encodeDraft(x)}`)).toEqual({ ok: true, draft: canonical(x) });
    }
  });
});

describe("the earlier-stays question follows the next bill", () => {
  test("a next bill in an earlier policy year asks about that year, whatever today is", () => {
    // Policy from Jan 2024; next bill Aug 2025: the question is about stays since 1 Jan 2025, not 2026.
    const d = confirmed({
      ...emptyDraft(), policyId: HDFC_ID, start: "2024-01-01", sumInsured: String(8 * L), deductible: String(2 * L), over80: "no",
      earlier: "yes", stays: [stay("2025-03-10", 1.5 * L)], next: { eligible: String(3 * L), date: "2025-08-14", stillIn: null, stillAt: "" },
    });
    expect(periodKey(d)).toBe("2025-01-01");
    const c = check(d);
    expect(c.status).toBe("ready");
    if (c.status === "ready") expect(runAll(c, false)[0]!.next.payout).toBe(2.5 * L);
  });

  test("moving the next bill into another period asks again, and Yes keeps the list", () => {
    const d = hdfc([stay("2026-03-10", 1.5 * L)], { eligible: String(3 * L), date: "2026-08-14" });
    expect(check(d).status).toBe("ready");
    const moved: Draft = { ...d, next: { ...d.next, date: "2027-03-01" } };
    const c = check(moved);
    expect(c.status).toBe("incomplete");
    if (c.status === "incomplete") expect(c.issues[0]!.message).toContain("since 1 Jan 2027");
    const again = confirmed(moved);
    expect(again.stays).toHaveLength(1);
    // The March 2026 stay now has a later bill in a later policy year, so its end is asked about too.
    const c2 = check(again);
    expect(c2.status === "incomplete" && c2.issues[0]!.field).toBe(`stay.${again.stays[0]!.id}.ended`);
    expect(check({ ...again, stays: [{ ...again.stays[0]!, ended: "yes", endedAt: "2027-01-01" }] }).status).toBe("ready");
    // Changing the plan length (SBI Pro) also moves the period.
    const pro = confirmed({ ...sbiExampleDraft(PRO_ID), mode: "personal", next: { eligible: String(2 * L), date: "2023-03-01", stillIn: null, stillAt: "" } });
    expect(check(pro).status).toBe("ready");
    expect(check({ ...pro, proYears: 2 }).status).toBe("incomplete");
  });
});

describe("a stay with no discharge date", () => {
  test("is asked about when a later bill falls in a later policy year, at any distance from the anniversary", () => {
    const blank = hdfc([stay("2026-12-01", 1.5 * L)], { eligible: String(3 * L), date: "2027-02-10" });
    const c = check(blank);
    expect(c.status === "incomplete" && c.issues[0]!.message).toContain("did stay 1 end before 1 Jan 2027");
    const pay = (ended: Answer) => {
      const r = check({ ...blank, stays: [{ ...blank.stays[0]!, ended, endedAt: "2027-01-01" }] });
      if (r.status !== "ready") throw new Error("not ready");
      return runAll(r, false)[0]!.next.payout;
    };
    expect(pay("yes")).toBe(1 * L);
    expect(pay("no")).toBeNull();
    expect(pay("unsure")).toBeNull();
    // With the discharge date on the other side of the anniversary it is cannot say too, without asking.
    const dated = check(hdfc([stay("2026-12-01", 1.5 * L, "2027-01-02")], { eligible: String(3 * L), date: "2027-02-10" }));
    expect(dated.status === "ready" && runAll(dated, false)[0]!.next.payout).toBeNull();
  });

  test("is not asked about when everything later is in the same policy year", () => {
    expect(check(hdfc([stay("2026-03-01", 1.5 * L)], { eligible: String(3 * L), date: "2026-08-10" })).status).toBe("ready");
  });

  test("an answer about one anniversary is dropped when the dates move to another", () => {
    const d = hdfc([{ ...stay("2026-12-01", 1.5 * L), ended: "no", endedAt: "2027-01-01" }], { eligible: String(3 * L), date: "2028-02-10" });
    expect(check(d).status).toBe("ready");
    const moved = confirmed({ ...d, stays: [{ ...d.stays[0]!, admission: "2027-12-01" }] });
    const c = check(moved);
    expect(c.status === "incomplete" && c.issues[0]!.message).toContain("end before 1 Jan 2028");
    expect(canonical(moved).stays[0]!.ended).toBeNull();
  });
});

describe("the next bill and the anniversary", () => {
  test("far from the anniversary we assume the patient goes home first, unless told otherwise", () => {
    const d = hdfc([], { eligible: String(3 * L), date: "2026-08-14" });
    const c = check(d);
    expect(c.status === "ready" && c.next.crossesTo).toBeNull();
    const told = check({ ...d, next: { ...d.next, stillIn: "unsure", stillAt: "2027-01-01" } });
    expect(told.status === "ready" && told.next.crossesTo).toBe("2027-01-01");
    // A stale answer, about another anniversary, is ignored.
    const stale = check({ ...d, next: { ...d.next, stillIn: "yes", stillAt: "2026-01-01" } });
    expect(stale.status === "ready" && stale.next.crossesTo).toBeNull();
  });
  test("within 30 days of the anniversary we ask", () => {
    const c = check(hdfc([], { eligible: String(3 * L), date: "2026-12-20" }));
    expect(c.status === "incomplete" && c.issues[0]!.field).toBe("next.stillIn");
  });
});

describe("SBI Pro policy length", () => {
  test("2-year and 3-year policies pay differently on the same bills", () => {
    const pay = (years: 2 | 3) => {
      const d = confirmed({
        ...emptyDraft(), policyId: PRO_ID, proYears: years, start: "2024-01-01", sumInsured: String(5 * L), deductible: String(2 * L), earlier: "yes",
        stays: [{ ...stay("2025-02-10", 1.5 * L), ended: "yes", endedAt: "2026-01-01" }],
        next: { eligible: String(3 * L), date: "2026-01-01", stillIn: null, stillAt: "" },
      });
      const c = check(d);
      if (c.status !== "ready") throw new Error(JSON.stringify(c));
      return runAll(c, false)[0]!.next.payout;
    };
    expect(pay(2)).toBe(1 * L);
    expect(pay(3)).toBe(2.5 * L);
  });
  test("no result until the length is chosen", () => {
    const c = check({ ...sbiExampleDraft(PRO_ID), mode: "personal", proYears: null });
    expect(c.status === "incomplete" && c.issues[0]!.field).toBe("proYears");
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
  test("the examples are ready as they open", () => {
    expect(check(exampleDraft()).status).toBe("ready");
    expect(check(sbiExampleDraft(PRO_ID)).status).toBe("ready");
  });
});
