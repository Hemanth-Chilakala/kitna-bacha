import { useEffect, useMemo, useRef, useState } from "react";
import type { IsoDate, PolicyConfig, Rupees, StayResult } from "../types.ts";
import { HDFC_ID, POLICIES, getPolicy } from "../engine-adapter.ts";
import {
  CUSTOM_ID, LIMITS, NO_CUSTOM, check, coverOptions, earlierStale, endedAnswer, endedNeeded, firstStep, latestDate, nearAnniversary, needsLength,
  nextStillAnswer, periodKey, periodStarts,
  nextAnniversary, parseRupees, variantsOf, type Answer, type Draft, type DraftStay, type Field,
} from "../draft.ts";
import { runAll, type Run } from "../compute.ts";
import { addDays, isIsoDate, policyYearOf, showDate, toDay } from "../dates.ts";
import { rs, rsWords, words } from "../format.ts";
import { Bar, BarLegend } from "./Bar.tsx";
import { AmountField, Choice, DateField, SelectField } from "./Fields.tsx";
import { Timeline } from "./Timeline.tsx";
import { ADMISSION_NOTE, insurerName, planLabel, policyName, productName, useProof } from "./Proof.tsx";
import { numbering, payText, plainReason, resetWords, sayExact, statusLine } from "./labels.ts";
import { Share } from "./Share.tsx";
import { Advice } from "./Advice.tsx";

const sortedPolicies = [...POLICIES].sort((a, b) => policyName(a).localeCompare(policyName(b)));
const YNU: { value: Answer; label: string }[] = [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }, { value: "unsure", label: "Not sure" }];
const lower = (s: string) => s.replace("Base calculation: ", "base calculation ");

/** The three sentences for "not sure about earlier stays": the estimate, how high, and how low. */
export function unsureText(none: StayResult, used: StayResult | null): string {
  if (none.payout === null) return "With no earlier stays we cannot say.";
  const high = used && used.payout !== null && used.payout > none.payout
    ? ` If the deductible is already met and cover remains, it could be ${rs(used.payout)}.` : "";
  return `With no earlier stays the estimate is ${rs(none.payout)}.${high} Earlier payouts could also leave less cover, even none.`;
}
const known = (r: StayResult | null | undefined): r is StayResult & { payout: number; deductibleBefore: number; coverBefore: number } =>
  !!r && r.status !== "cannot_say" && r.payout !== null && r.deductibleBefore !== null && r.coverBefore !== null;
const per = (p: PolicyConfig, n: number) => (p.deductibleReset === "policy_year" ? n : Math.floor(n / p.termYears));

let stayCounter = 0;
const newStay = (): DraftStay => ({ id: `n${Date.now().toString(36)}${stayCounter++}`, admission: "", discharge: "", eligible: "", ended: null, endedAt: "" });

function explainMove(policy: PolicyConfig, cover: Rupees, ded: Rupees, from: number, to: number): string {
  if (policy.deductibleReset === "policy_year")
    return `A new policy year refills the base cover to ${rs(cover)} and starts the deductible again from ${rs(ded)}, so bills in different years do not help each other.`;
  if (per(policy, from) === per(policy, to))
    return `The base cover refills every policy year, but here the deductible runs for the whole ${policy.termYears}-year period, so what bills counted towards it still counts.`;
  return `This is a different ${policy.termYears}-year period, so both the base cover and the deductible start again.`;
}

export function Calculator({ draft, setDraft, notice, onExample, onPersonal, onStartAgain }: {
  draft: Draft; setDraft: (d: Draft) => void; notice: string | null;
  onExample: () => void; onPersonal: () => void; onStartAgain: () => void;
}) {
  const proof = useProof();
  const checked = useMemo(() => check(draft), [draft]);
  const runs: Run[] = useMemo(() => (checked.status === "ready" ? runAll(checked, draft.earlier === "unsure") : []), [checked, draft.earlier]);
  const ready = checked.status === "ready";
  const unsureEarlier = draft.earlier === "unsure";
  const main = runs[0];
  const alt = runs[1];
  const isCustom = draft.policyId === CUSTOM_ID;
  const policyKnown = draft.policyId && !isCustom ? getPolicy(draft.policyId) : undefined;
  const variants = variantsOf(draft);
  const basePolicy = variants[0]?.policy;
  const startOk = isIsoDate(draft.start) && draft.start >= LIMITS.minDate && draft.start <= LIMITS.maxDate;
  const cover = parseRupees(draft.sumInsured);
  const ded = parseRupees(draft.deductible);
  const nextDate = isIsoDate(draft.next.date) ? draft.next.date : null;
  const err = (f: Field) => (checked.status === "incomplete" ? checked.issues.find((i) => i.field === f && i.kind === "invalid")?.message : undefined);
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const names = numbering(draft.stays.map((s) => ({ id: s.id, admission: s.admission || "9999-12-31" })));

  const [changed, setChanged] = useState<string[] | null>(null);
  const [live, setLive] = useState("");
  const lastMove = useRef<{ id: string; from: IsoDate } | null>(null);
  const prev = useRef<Run[]>([]);
  const panelRef = useRef<HTMLDivElement>(null);
  const secRef = useRef<HTMLElement>(null);
  const [panelVisible, setPanelVisible] = useState(true);
  const [simVisible, setSimVisible] = useState(false);

  // What changed, and why, after a stay moves. Every reading is reported, each labelled.
  useEffect(() => {
    // A move can pass through a paused state (a question to answer); compare with the last result shown.
    if (!runs.length) return;
    const before = prev.current;
    prev.current = runs;
    const mv = lastMove.current;
    lastMove.current = null;
    if (!mv || !before.length || !startOk || cover === null || ded === null) return;
    const stay = draft.stays.find((s) => s.id === mv.id);
    if (!stay || !isIsoDate(stay.admission)) return;
    const a = policyYearOf(draft.start, mv.from);
    const b = policyYearOf(draft.start, stay.admission);
    const lines: string[] = [];
    runs.forEach((run, i) => {
      const old = before[i];
      if (!old) return;
      const tag = run.label ? `${run.label}: ` : "";
      for (const r of run.sim.stays) {
        const o = old.byId.get(r.stayId);
        if (o && o.payout !== r.payout) lines.push(`${tag}stay ${names.get(r.stayId)}: the super top-up now pays ${r.payout === null ? "cannot say" : lower(payText(r))} (was ${o.payout === null ? "cannot say" : lower(payText(o))}).`);
      }
      if (old.next.payout !== run.next.payout) lines.push(`${tag}next bill: the super top-up would now pay ${run.next.payout === null ? "cannot say" : lower(payText(run.next))} (was ${old.next.payout === null ? "cannot say" : lower(payText(old.next))}).`);
    });
    const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
    if (a !== b) {
      const why = runs.map((r) => `${r.label ? `${r.label}: ` : ""}${explainMove(r.policy, cover, ded, a, b)}`);
      setChanged([`Stay ${names.get(mv.id)} moved from policy year ${a + 1} to policy year ${b + 1}.`, ...why, ...(lines.length ? lines.map(cap) : ["No amount changed."])]);
    } else if (lines.length) {
      setChanged([`Stay ${names.get(mv.id)} moved within policy year ${b + 1}. The order of the bills changed what the super top-up pays on each.`, ...lines.map(cap)]);
    }
  }, [runs]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const id = setTimeout(() => {
      if (checked.status === "stopped") { setLive("No result: see the note beside the questions."); return; }
      if (checked.status !== "ready") { setLive(`Result paused. ${firstStep(checked) ?? ""}`); return; }
      if (unsureEarlier) {
        setLive(runs.map((r) => `${r.label ? `${r.label}: ` : ""}${unsureText(r.next, r.ifDeductibleUsed)}`).join(" "));
        return;
      }
      const one = (r: StayResult) => (known(r)
        ? `the super top-up would pay ${r.mayAdd.length ? "on the base calculation " : ""}${sayExact(r.payout)}. Deductible left: ${sayExact(r.deductibleBefore)}. Base cover left: ${sayExact(r.coverBefore)}.`
        : "cannot say.");
      const head = changed ? `${changed.join(" ")} ` : "";
      setLive(alt ? `${head}${main!.label}, ${one(main!.next)} ${alt.label}, ${one(alt.next)}` : `${head}On the next bill, ${one(main!.next)}`);
    }, 700);
    return () => clearTimeout(id);
  }, [runs, checked, changed, unsureEarlier]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setPanelVisible(!!e?.isIntersecting), { threshold: 0.6 });
    const target = panelRef.current?.querySelector(".pay-big") ?? panelRef.current;
    if (target) io.observe(target);
    const io2 = new IntersectionObserver(([e]) => setSimVisible(!!e?.isIntersecting), { rootMargin: "0px 0px -40% 0px" });
    if (secRef.current) io2.observe(secRef.current);
    return () => { io.disconnect(); io2.disconnect(); };
  }, [ready, !!alt]); // eslint-disable-line react-hooks/exhaustive-deps

  const choosePlan = (id: string) => {
    setChanged(null);
    setDraft({ ...draft, policyId: id, proYears: null, custom: id === CUSTOM_ID ? draft.custom : { ...NO_CUSTOM }, over80: id === HDFC_ID ? draft.over80 : null });
  };
  const updateStay = (id: string, patch: Partial<DraftStay>, move = false) => {
    const cur = draft.stays.find((s) => s.id === id);
    if (!cur) return;
    if (move && isIsoDate(cur.admission)) { if (lastMove.current?.id !== id) lastMove.current = { id, from: cur.admission }; }
    else setChanged(null);
    set({ stays: draft.stays.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  };
  const moveStay = (id: string, admission: IsoDate) => {
    const cur = draft.stays.find((s) => s.id === id);
    if (!cur) return;
    const patch: Partial<DraftStay> = { admission };
    if (isIsoDate(cur.discharge) && isIsoDate(cur.admission)) patch.discharge = addDays(cur.discharge, toDay(admission) - toDay(cur.admission));
    updateStay(id, patch, true);
  };

  const openProof = (i: number, r: StayResult, other: StayResult | undefined, title: string, eligible: Rupees, admission: IsoDate) => {
    const run = runs[i]!;
    const o = runs[1 - i];
    proof({
      title, label: run.label, result: r, eligible, admission, policy: run.policy, start: draft.start, sumInsured: cover!, deductible: ded!,
      alt: alt && other && o ? { label: o.label!, result: other, policy: o.policy } : undefined,
    });
  };
  const nextTitle = "What the super top-up pays on the next bill";

  // The earlier-stays question asks about the deductible period the NEXT BILL falls in, never about today.
  const sinceText = periodStarts(draft)?.map((p) => ({
    from: p.from,
    what: p.policy.deductibleReset === "policy_year" ? "the policy year of the next bill" : `the ${p.policy.termYears}-year policy period of the next bill`,
  })) ?? null;
  const stale = earlierStale(draft);
  const answerEarlier = (v: Answer) => {
    setChanged(null);
    set({ earlier: v, earlierFor: periodKey(draft), stays: v === "yes" && draft.stays.length === 0 ? [newStay()] : draft.stays });
  };
  const sinceWords = sinceText ? sinceText.map((p) => showDate(p.from)).join(" (or since ") + (sinceText.length > 1 ? ")" : "") : null;
  const [sayOtherwise, setSayOtherwise] = useState(false);

  const visibleStays = draft.earlier === "yes" ? draft.stays : [];
  const timelineStays = startOk ? visibleStays.filter((s) => isIsoDate(s.admission) && s.admission >= draft.start).map((s) => ({ id: s.id, admission: s.admission, eligible: parseRupees(s.eligible) ?? 0 })) : [];
  const lastDate = [nextDate ?? draft.start, ...timelineStays.map((s) => s.admission)].sort().at(-1) ?? draft.start;
  const years = startOk ? Math.min(10, Math.max(3, policyYearOf(draft.start, lastDate) + 1)) : 3;

  const result = (run: Run, i: number, big: boolean) => {
    const r = run.next;
    const k = known(r);
    const other = runs[1 - i]?.next;
    return (
      <div className={big ? "result" : "result result-alt"} key={i}>
        {run.label && <p className="result-label">{run.label}</p>}
        {unsureEarlier && <p className="result-label">Balances with no earlier stays</p>}
        <button type="button" className={`pay-big${k ? "" : " is-unknown"}${big ? "" : " pay-small"}`} onClick={() => openProof(i, r, other, nextTitle, checked.status === "ready" ? checked.next.eligible : 0, draft.next.date)}>
          <span className="pay-label">{unsureEarlier ? "With no earlier stays, the super top-up would pay" : r.mayAdd.length ? "Base calculation: the super top-up would pay" : "the super top-up would pay"}</span>
          <span className="pay-val">{k ? rs(r.payout) : "Cannot say"}</span>
          <span className="pay-sub">{k ? <>{words(r.payout)} · <u>see the working</u></> : <u>see why</u>}</span>
        </button>
        <div className="nums">
          <button type="button" className="num num-ded" onClick={() => openProof(i, r, other, nextTitle, checked.status === "ready" ? checked.next.eligible : 0, draft.next.date)}>
            <span className="num-label">Deductible left</span>
            <span className="num-term">{run.policy.deductibleReset === "policy_year" ? "this policy year" : `this ${run.policy.termYears}-year period`}</span>
            <span className="num-val">{k ? rs(r.deductibleBefore) : "?"}</span>
            <span className="num-of">{k ? `of ${rs(ded ?? 0)}` : "cannot say"}</span>
          </button>
          <button type="button" className="num num-cov" onClick={() => openProof(i, r, other, nextTitle, checked.status === "ready" ? checked.next.eligible : 0, draft.next.date)}>
            <span className="num-label">Base cover left</span>
            <span className="num-term">this policy year</span>
            <span className="num-val">{k ? rs(r.coverBefore) : "?"}</span>
            <span className="num-of">{k ? `of ${rs(cover ?? 0)}` : "cannot say"}</span>
          </button>
        </div>
        <Bar size={big ? "lg" : "md"} model={{ deductible: ded ?? 0, cover: cover ?? 0, dedLeft: k ? r.deductibleBefore : null, coverLeft: k ? r.coverBefore : null, bill: checked.status === "ready" ? checked.next.eligible : 0 }} />
        {k && r.mayAdd.map((m, j) => <p key={j} className="may-add">Additional cover may apply: {m.summary}</p>)}
        {!k && <p className="stay-status">{plainReason(r.reason, names)}</p>}
        {draft.earlier === "unsure" && run.ifDeductibleUsed && known(run.ifDeductibleUsed) && k && (
          <p className="if-earlier">{unsureText(r, run.ifDeductibleUsed)}</p>
        )}
      </div>
    );
  };

  const stopNote = checked.status === "stopped" ? (checked.reason === "per_bill" ? (
    <div className="panel stop" role="status">
      <p className="cannot-title">This calculator does not cover that</p>
      <p>A deductible that applies to each bill on its own is usually called a <strong>plain top-up</strong>. Earlier bills do not reduce the deductible on the next one, but earlier payouts can still use up the cover. This calculator does not cover it.</p>
      <p>If your papers say “aggregate”, or count all claims in a year or policy period, choose the first answer above.</p>
    </div>
  ) : (
    <div className="panel stop" role="status">
      <p className="cannot-title">No amount shown</p>
      <p>For people above the age of 80 (age at last birthday) named on the schedule, this policy adds a 10% co-payment to every claim (wording, page 15). We do not calculate that, so we do not show an amount.</p>
    </div>
  )) : null;

  const dockText = (r: StayResult) => (known(r) ? `${r.mayAdd.length ? "base calculation " : ""}${rs(r.payout)}` : "cannot say");
  /** Not sure about earlier stays: never one unqualified number. */
  const unsureDock = (run: Run) => (known(run.next) && run.ifDeductibleUsed && known(run.ifDeductibleUsed)
    ? `with no earlier stays ${rs(run.next.payout)}; up to ${rs(run.ifDeductibleUsed.payout)}; earlier payouts could make it less, even ₹0`
    : dockText(run.next));
  const nextEligible = checked.status === "ready" ? checked.next.eligible : 0;

  return (
    <section className="sim band" aria-labelledby="sim-title" ref={secRef}>
      <div className="wrap">
      <div className="sec-head">
        <h2 id="sim-title" tabIndex={-1}>How much could my super top-up pay on the next bill?</h2>
        <div className="mode-bar" role="group" aria-label="Example or your own">
          <button type="button" className={`mode${draft.mode === "example" ? " is-on" : ""}`} aria-pressed={draft.mode === "example"} onClick={onExample}>Explore the example</button>
          <button type="button" className={`mode${draft.mode === "personal" ? " is-on" : ""}`} aria-pressed={draft.mode === "personal"} onClick={onPersonal}>Work out my own</button>
          {draft.mode === "personal" && <button type="button" className="btn-plain" onClick={onStartAgain}>Start again</button>}
        </div>
        {draft.mode === "example" && <p className="example-tag">This is an example, filled in for you. Change anything, or choose “Work out my own” to start empty.</p>}
        {notice && <p className="notice" role="status">{notice}</p>}
      </div>

      <div className={`sim-grid${draft.mode === "example" ? " is-example" : ""}`}>
        <div className="sim-setup">
          <div className="box">
          <fieldset className="plans">
            <legend><span className="step-no">1</span> Your super top-up <span className="muted">Insurers are listed alphabetically. We do not rank plans.</span></legend>
            {sortedPolicies.map((p) => (
              <label key={p.id} className={`plan${p.id === draft.policyId ? " is-on" : ""}`}>
                <input type="radio" name="plan" value={p.id} checked={p.id === draft.policyId} onChange={() => choosePlan(p.id)} />
                <span className="plan-text">
                  <span className="plan-name">{insurerName(p)}{p.plan ? ` · ${p.plan}` : ""}</span>
                  <span className="plan-prod">{productName(p)}</span>
                  <span className="plan-rule">{resetWords(p)}</span>
                </span>
              </label>
            ))}
            <label className={`plan plan-other${isCustom ? " is-on" : ""}`}>
              <input type="radio" name="plan" value={CUSTOM_ID} checked={isCustom} onChange={() => choosePlan(CUSTOM_ID)} />
              <span className="plan-text">
                <span className="plan-name">Other super top-ups</span>
                <span className="plan-prod">with yearly cover and an aggregate deductible</span>
              </span>
            </label>
          </fieldset>
          {policyKnown && <p className="plan-detail">{policyKnown.insurer}, {policyKnown.product}{policyKnown.plan ? `, ${policyKnown.plan}` : ""}{needsLength(draft) && draft.proYears ? `, ${draft.proYears}-year policy` : ""}. UIN {policyKnown.uin}. {resetWords(variants[0]?.policy ?? policyKnown)}</p>}
          {(needsLength(draft) || isCustom) && <div className="plan-more">
          {needsLength(draft) && (
            <Choice name="pro-years" legend="How long is your policy period?" hint="On your policy schedule: the years from the start date to the end date. This plan’s deductible runs for the whole period."
              value={draft.proYears} onChange={(v) => set({ proYears: v })}
              options={[{ value: 2, label: "2 years" }, { value: 3, label: "3 years" }]} />
          )}
          {isCustom && (
            <div className="custom">
              <Choice name="term" legend="How long is the policy period?" hint="On the policy schedule: the years from the start date to the end date."
                value={draft.custom.termYears} onChange={(v) => set({ custom: { ...draft.custom, termYears: v } })}
                options={[{ value: 1, label: "1 year" }, { value: 2, label: "2 years" }, { value: 3, label: "3 years" }]} />
              {draft.custom.termYears !== null && draft.custom.termYears > 1 && (
                <Choice name="reset" legend="When does the deductible start again?" value={draft.custom.reset} onChange={(v) => set({ custom: { ...draft.custom, reset: v } })}
                  options={[
                    { value: "policy_year", label: "Every policy year" },
                    { value: "policy_term", label: `Once every ${draft.custom.termYears} years, when the policy period ends` },
                    { value: "unsure", label: "I’m not sure" },
                  ]} />
              )}
              <Choice name="scope" legend="How does the deductible count bills?" value={draft.custom.scope} onChange={(v) => set({ custom: { ...draft.custom, scope: v } })}
                options={[
                  { value: "aggregate", label: <>It adds up all the bills in the period <span className="term">aggregate deductible</span></> },
                  { value: "per_bill", label: <>It applies to each bill on its own <span className="term">per claim</span></> },
                ]} />
              <p className="custom-note">From your answers, not checked against a document. Bonuses, refills and other policy features are not counted.</p>
            </div>
          )}
          </div>}
          </div>

          {checked.status !== "stopped" || checked.reason === "over80" ? (
            <>
              <div className="box">
              <h3 className="step-h"><span className="step-no">2</span> When did the policy start?</h3>
              <DateField label="Policy start date" value={draft.start} onChange={(v) => { setChanged(null); set({ start: v }); }} error={err("start")}
                min={LIMITS.minDate} max={LIMITS.maxDate} hint="On your policy schedule." />
              {startOk && draft.start.slice(5) === "02-29" && (
                <p className="hint">For a policy that started on 29 February, we treat 28 February as the anniversary in years without a 29th. This is our assumption.</p>
              )}

              </div>
              <div className="box">
              <h3 className="step-h"><span className="step-no">3</span> Cover and deductible</h3>
              <div className="row2">
                {policyKnown?.options.complete ? (
                  <>
                    <SelectField label={<>Deductible <span className="term">you or other cover</span></>} value={draft.deductible} options={policyKnown.options.deductible}
                      show={(v) => rsWords(v)} error={err("deductible")} onChange={(v) => { setChanged(null); set({ deductible: v }); }} />
                    <SelectField label={<>Base cover <span className="term">sum insured</span></>} value={draft.sumInsured} options={coverOptions(policyKnown, ded)}
                      show={(v) => rsWords(v)} error={err("sumInsured")} onChange={(v) => { setChanged(null); set({ sumInsured: v }); }} />
                  </>
                ) : (
                  <>
                    <AmountField label={<>Deductible <span className="term">you or other cover</span></>} value={draft.deductible} error={err("deductible")}
                      {...(policyKnown ? { suggestions: policyKnown.options.deductible } : {})} onChange={(v) => { setChanged(null); set({ deductible: v }); }} />
                    <AmountField label={<>Base cover <span className="term">sum insured</span></>} value={draft.sumInsured} error={err("sumInsured")}
                      {...(policyKnown ? { suggestions: policyKnown.options.sumInsured } : {})} onChange={(v) => { setChanged(null); set({ sumInsured: v }); }} />
                  </>
                )}
              </div>
              {policyKnown?.options.pairs && <p className="hint">Only the cover amounts this insurer sells with the chosen deductible are shown.</p>}
              {policyKnown && !policyKnown.options.complete && <p className="hint">The document prints only some amounts. Type the ones on your policy schedule.</p>}
              {draft.policyId === HDFC_ID && (
                <Choice name="over80" legend="Is the patient above the age of 80 (age at last birthday)?"
                  hint="This policy adds a 10% co-payment to every claim for people above 80 named on the schedule (wording, page 15). We do not calculate that. On a family floater, answer for everyone whose stays you enter."
                  value={draft.over80} onChange={(v) => set({ over80: v })} options={YNU} />
              )}
              </div>
            </>
          ) : null}
        </div>

        {checked.status === "stopped" && checked.reason === "per_bill" ? (
          <div className="sim-side">{stopNote}</div>
        ) : (
          <>
            <div className="sim-stays">
              <div className="box">
              <h3 className="step-h"><span className="step-no">4</span> The next bill</h3>
              <div className="row2">
                <AmountField label="Eligible amount of the next bill" value={draft.next.eligible} error={err("next.eligible")}
                  onChange={(v) => { setChanged(null); set({ next: { ...draft.next, eligible: v } }); }} />
                <DateField label="Admission date" value={draft.next.date} error={err("next.date")}
                  {...(startOk ? { min: draft.start, max: latestDate(draft.start) } : {})}
                  onChange={(v) => { setChanged(null); set({ next: { ...draft.next, date: v } }); }} />
              </div>
              {startOk && nextDate && nextDate >= draft.start && (() => {
                const anniv = nextAnniversary(draft.start, nextDate);
                const near = nearAnniversary(draft.start, nextDate);
                const a = nextStillAnswer(draft);
                const ask = near || sayOtherwise || a !== null;
                return (
                  <>
                    {!near && <p className="hint assume">We assume the patient goes home before {showDate(anniv)}, the next policy anniversary.{" "}
                      {!ask && <button type="button" className="btn-link inline" onClick={() => setSayOtherwise(true)}>Say otherwise</button>}</p>}
                    {ask && (
                      <Choice name="next-still" legend={`Will the patient still be in hospital on ${showDate(anniv)}?`}
                        hint="That is the policy anniversary. A stay that runs across it could count in either year."
                        value={a} onChange={(v) => set({ next: { ...draft.next, stillIn: v, stillAt: anniv } })} options={YNU} />
                    )}
                  </>
                );
              })()}
              </div>
              <div className="heart">
                <p className="heart-step"><span className="step-no">5</span> The bill that is easy to leave out</p>
                <Choice name="earlier" className="heart-q"
                  legend={<>Has anyone covered by this policy had an eligible hospital stay since {sinceWords ?? "the deductible last started again"}, even if the super top-up paid ₹0?</>}
                  hint={<>{sinceText ? <>That is when the deductible last started again: the start of {sinceText.map((p) => p.what).join(", or of ")}. </> : <>Enter the next bill’s date above and we will show the exact date. </>}A bill the super top-up paid ₹0 on still counts towards the deductible, so it changes what the next bill gets.</>}
                  value={stale ? null : draft.earlier}
                  onChange={answerEarlier}
                  options={YNU} />
                {stale && (
                  <p className="recheck" role="status">The period changed: this question now asks about stays since <strong>{sinceWords}</strong>. You had answered “{YNU.find((o) => o.value === draft.earlier)?.label}”. Answer again{draft.earlier === "yes" ? ", and check that the list below holds the stays since then" : ""}.</p>
                )}
                {!stale && draft.earlier === "no" && <p className="hint">Recorded: no earlier eligible stays in this period.</p>}
                {!stale && draft.earlier === "unsure" && <p className="hint">We show the result for no earlier stays, how much higher it could be, and that earlier payouts could also leave less cover.</p>}
              </div>

              {draft.earlier === "yes" && (
                <div className="box">
                  <h3 className="step-h">Earlier hospital stays</h3>
                  {startOk && basePolicy && (
                    <Timeline policy={basePolicy} {...(alt ? { altPolicy: alt.policy } : {})} start={draft.start} years={years} stays={timelineStays}
                      results={main ? main.byId : new Map()} next={nextDate && checked.status === "ready" ? { date: nextDate, eligible: nextEligible } : null} onMove={moveStay} />
                  )}
                  <p className="hint">{ADMISSION_NOTE}</p>
                  {changed && (
                    <div className="changed">
                      <p className="changed-title">What changed</p>
                      {changed.map((l, i) => <p key={i}>{l}</p>)}
                    </div>
                  )}
                  <ol className="stays">
                    {visibleStays.map((s) => {
                      const n = names.get(s.id)!;
                      const r = main?.byId.get(s.id);
                      const r2 = alt?.byId.get(s.id);
                      const differs = r && r2 && r.payout !== r2.payout;
                      const admOk = startOk && isIsoDate(s.admission);
                      const askEnded = endedNeeded(draft, s);
                      const afterNext = admOk && nextDate !== null && s.admission > nextDate;
                      const countsFor = (run: Run | undefined) => !!(run && nextDate && admOk && per(run.policy, policyYearOf(draft.start, s.admission)) === per(run.policy, policyYearOf(draft.start, nextDate)));
                      const counts = countsFor(main);
                      const countsSplit = !!alt && counts !== countsFor(alt);
                      return (
                        <li key={s.id} className="stay">
                          <div className="stay-head">
                            <span className="stay-n" aria-hidden="true">{n}</span>
                            <h4>Stay {n}</h4>
                            <button type="button" className="btn-plain" onClick={() => { setChanged(null); set({ stays: draft.stays.filter((x) => x.id !== s.id) }); }}>
                              Remove<span className="sr-only"> stay {n}</span>
                            </button>
                          </div>
                          <div className="stay-fields">
                            <DateField compact label={<>Admitted <span className="term">admission</span></>} value={s.admission} error={err(`stay.${s.id}.admission`)}
                              {...(startOk ? { min: draft.start, max: latestDate(draft.start) } : {})} onChange={(v) => updateStay(s.id, { admission: v, ended: null, endedAt: "" }, true)} />
                            <DateField compact label={<>Went home <span className="term">optional</span></>} value={s.discharge} error={err(`stay.${s.id}.discharge`)}
                              {...(isIsoDate(s.admission) ? { min: s.admission } : {})} onChange={(v) => updateStay(s.id, { discharge: v })} />
                            <AmountField compact label={<>Eligible amount</>} value={s.eligible} error={err(`stay.${s.id}.eligible`)} onChange={(v) => updateStay(s.id, { eligible: v })} />
                          </div>
                          {askEnded && (
                            <Choice name={`ended-${s.id}`} legend={`Did this stay end before ${showDate(nextAnniversary(draft.start, s.admission))}?`}
                              hint="That is the policy anniversary after the admission. A later bill falls after it, so it matters which policy year this stay counts in. If it ran across the anniversary, we cannot say."
                              value={endedAnswer(draft, s)} onChange={(v) => updateStay(s.id, { ended: v, endedAt: nextAnniversary(draft.start, s.admission) })} options={YNU} />
                          )}
                          {afterNext && <p className="warn">This stay is after the bill you are asking about, so it is not counted.</p>}
                          {r && (
                            <div className={`stay-result st-${r.status}`}>
                              {runs.map((run, i) => {
                                const x = run.byId.get(s.id);
                                if (!x) return null;
                                return (
                                  <div key={i} className="stay-bar">
                                    {alt && <p className="stay-bar-label">{run.label}</p>}
                                    <Bar size="sm" model={{ deductible: ded ?? 0, cover: cover ?? 0, dedLeft: x.deductibleBefore, coverLeft: x.coverBefore, bill: parseRupees(s.eligible) ?? 0 }} />
                                  </div>
                                );
                              })}
                              <div className="stay-out">
                                <button type="button" className="pay-btn" onClick={() => openProof(0, r, r2, `What the super top-up pays on stay ${n}`, parseRupees(s.eligible) ?? 0, s.admission)}>
                                  {r.payout === null ? "Cannot say" : <>Pays {lower(payText(r))}{differs ? ` or ${r2.payout === null ? "cannot say" : lower(payText(r2))}` : ""}</>}<span className="pay-how">See the working<span className="sr-only"> for stay {n}</span></span>
                                </button>
                                <p className="stay-status">
                                  {r.status === "cannot_say" ? plainReason(r.reason, names)
                                    : differs ? `${main!.label}: ${lower(payText(r))}. ${alt!.label}: ${r2.payout === null ? "cannot say" : lower(payText(r2))}.`
                                      : countsSplit && r.status === "below_deductible"
                                        ? `Paid ₹0. All of it went towards the deductible. It still counts for the next bill only ${countsFor(main) ? main!.label!.toLowerCase().replace(/^if/, "if") : alt!.label!.toLowerCase()}.`
                                        : statusLine(r, parseRupees(s.eligible) ?? 0, counts)}
                                </p>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                  {draft.stays.length < LIMITS.maxStays
                    ? <button type="button" className="btn" onClick={() => { setChanged(null); set({ stays: [...draft.stays, newStay()] }); }}>Add another stay</button>
                    : <p className="muted">Up to {LIMITS.maxStays} stays.</p>}
                </div>
              )}

              <Advice />
            </div>

            <aside className="sim-side" aria-label="Result">
              <div className="panel" ref={panelRef}>
                {draft.mode === "example" && <p className="example-badge">Example</p>}
                {checked.status === "stopped" ? stopNote
                  : checked.status === "incomplete" ? (
                    <div className="waiting" role="status">
                      <p className="waiting-title">No result yet</p>
                      <p>{firstStep(checked)}</p>
                    </div>
                  ) : (
                    <>
                      <p className="panel-when">Next bill on {showDate(checked.next.date)} · policy year {policyYearOf(draft.start, checked.next.date) + 1} · {planLabel(main!.policy)}</p>
                      {alt ? (
                        <>
                          <p className="unsure-head">You are not sure when the deductible starts again, so here are both answers.</p>
                          {runs.map((r, i) => result(r, i, false))}
                          {main!.next.payout === alt.next.payout && <p className="hint">Both readings give the same payout for this bill. Their remaining balances may differ.</p>}
                          <div className="look-for">
                            <p className="look-title">Words to look for</p>
                            <p>In your policy wording, find the definition of <strong>Deductible</strong> or <strong>Aggregate Deductible</strong>.</p>
                            <ul>
                              <li>“in a Policy Year”, “each policy year” or “Annual Aggregate Deductible”: it starts again every year.</li>
                              <li>“during the Policy Period” or “Long Term Aggregate Deductible”: it runs for the whole period.</li>
                            </ul>
                          </div>
                        </>
                      ) : result(main!, 0, true)}
                    </>
                  )}
                <div className="limits">
                  <p className="limits-title">What this does not count</p>
                  <ul>
                    <li>Base cover only: bonuses, refills and add-ons are not added.</li>
                    <li>Use <strong>eligible</strong> amounts: what the insurer accepts, not the full hospital bill. This is a calculation, not a promise of payment.</li>
                    <li>Family floater: include the stays of everyone covered.</li>
                    {draft.policyId === HDFC_ID && <li>A 10% co-payment for people above 80 (wording, page 15) is not calculated.</li>}
                  </ul>
                </div>
              </div>
              {ready && <BarLegend />}
            </aside>
          </>
        )}
      </div>

      {ready && main ? <Share draft={draft} policy={main.policy} next={main.next} date={checked.next.date} eligible={nextEligible}
        cover={cover!} deductible={ded!} {...(alt ? { alt: { label: alt.label!, result: alt.next, ...(alt.ifDeductibleUsed ? { ifUsed: alt.ifDeductibleUsed } : {}) }, label: main.label! } : {})}
        {...(unsureEarlier && main.ifDeductibleUsed ? { ifUsed: main.ifDeductibleUsed } : {})} />
        : <div className="share"><h3 className="h3">Share this</h3><p className="small muted">Sharing is off until there is a result.</p></div>}

      {ready && main && !panelVisible && simVisible && (
        <button type="button" className="dock" onClick={() => panelRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })}>
          {!alt && !unsureEarlier && <Bar size="sm" label="" model={{ deductible: ded!, cover: cover!, dedLeft: known(main.next) ? main.next.deductibleBefore : null, coverLeft: known(main.next) ? main.next.coverBefore : null, bill: nextEligible }} />}
          {alt || unsureEarlier ? (
            <span className="dock-nums dock-two">
              {runs.map((r, i) => <span key={i}>{r.label ? `${r.label}: ` : "Next bill: "}<b>{unsureEarlier ? unsureDock(r) : dockText(r.next)}</b></span>)}
            </span>
          ) : (
            <span className="dock-nums">
              <span><b className="c-ded">{known(main.next) ? rs(main.next.deductibleBefore) : "?"}</b> deductible left</span>
              <span><b className="c-cov">{known(main.next) ? rs(main.next.coverBefore) : "?"}</b> base cover left</span>
              <span>Next bill: super top-up pays <b>{dockText(main.next)}</b></span>
            </span>
          )}
        </button>
      )}
      <div className="sr-only" aria-live="polite" aria-atomic="true">{live}</div>
      </div>
    </section>
  );
}
