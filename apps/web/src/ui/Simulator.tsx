import { useEffect, useMemo, useRef, useState } from "react";
import type { IsoDate, PolicyConfig, Rupees, Scenario, ScenarioResult, Stay, StayResult } from "../types.ts";
import { POLICIES, nextPayout, simulate, validate } from "../engine-adapter.ts";
import {
  CUSTOM_ID, MAX_STAYS, coverOptions, customPolicy, newStayId, switchPolicy, variants, withDeductible,
  type AppState, type CustomAnswers,
} from "../scenario.ts";
import { addDays, policyYearOf, showDate, toDay } from "../dates.ts";
import { rs, rsWords, say, words } from "../format.ts";
import { Bar, BarLegend } from "./Bar.tsx";
import { AmountField, DateField, SelectField } from "./Fields.tsx";
import { Timeline } from "./Timeline.tsx";
import { insurerName, policyName, productName, useProof } from "./Proof.tsx";
import { numbering, payText, payWords, plainReason, resetWords, statusLine } from "./labels.ts";
import { Share } from "./Share.tsx";
import { Advice } from "./Advice.tsx";

const L = 100_000;
const sortedPolicies = [...POLICIES].sort((a, b) => policyName(a).localeCompare(policyName(b)));

interface Computed { ok: true; policy: PolicyConfig; sim: ScenarioResult; next: StayResult; byId: Map<string, StayResult> }
type Outcome = Computed | { ok: false; policy: PolicyConfig; errors: string[] };
interface Run { label: string | null; policy: PolicyConfig; out: Outcome }

function compute(state: AppState, policy: PolicyConfig): Outcome {
  const v = validate(policy, state.scenario);
  if (!v.ok) return { ok: false, policy, errors: v.errors };
  if (state.next.date < state.scenario.start) return { ok: false, policy, errors: ["The next bill’s date is before the policy start."] };
  const sim = simulate(policy, state.scenario);
  const next = nextPayout(policy, state.scenario, state.next.eligible, state.next.date);
  return { ok: true, policy, sim, next, byId: new Map(sim.stays.map((r) => [r.stayId, r])) };
}

const lower = (s: string) => s.replace("At least", "at least");
const known = (r: StayResult | null | undefined): r is StayResult & { payout: number; deductibleBefore: number; coverBefore: number } =>
  !!r && r.status !== "cannot_say" && r.payout !== null && r.deductibleBefore !== null && r.coverBefore !== null;

/** Plain explanation of a move across an anniversary. */
function explainMove(policy: PolicyConfig, sc: Scenario, from: number, to: number): string {
  const per = (n: number) => (policy.deductibleReset === "policy_year" ? n : Math.floor(n / policy.termYears));
  if (policy.deductibleReset === "policy_year")
    return `A new policy year refills the cover to ${rs(sc.sumInsured)} and starts the deductible again from ${rs(sc.deductible)}, so bills in different years do not help each other.`;
  if (per(from) === per(to))
    return `The cover refills every policy year, but on this plan the deductible runs for the whole ${policy.termYears}-year period, so what bills counted towards it still counts.`;
  return `This is a different ${policy.termYears}-year period, so both the cover and the deductible start again.`;
}

function Choice<T extends string | number>({ name, legend, hint, value, options, onChange }: {
  name: string; legend: string; hint?: string; value: T; options: { value: T; label: React.ReactNode }[]; onChange: (v: T) => void;
}) {
  return (
    <fieldset className="ask">
      <legend>{legend}</legend>
      {hint && <p className="hint ask-hint">{hint}</p>}
      <div className="ask-opts">
        {options.map((o) => (
          <label key={String(o.value)} className={`ask-opt${o.value === value ? " is-on" : ""}`}>
            <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Simulator({ state, setState, notice }: { state: AppState; setState: (s: AppState) => void; notice: string | null }) {
  const proof = useProof();
  const runs: Run[] = useMemo(() => variants(state).map((v) => ({ ...v, out: compute(state, v.policy) })), [state]);
  const sc = state.scenario;
  const isCustom = sc.policyId === CUSTOM_ID;
  const stopped = runs.length === 0;
  const main = runs[0];
  const alt = runs[1];
  const out: Outcome = main?.out ?? { ok: false, policy: customPolicy(state.custom, "policy_year"), errors: [] };
  const policy = out.policy;
  const names = numbering(sc.stays);
  const [changed, setChanged] = useState<string[] | null>(null);
  const [live, setLive] = useState("");
  const prev = useRef<{ out: Outcome } | null>(null);
  const lastMove = useRef<{ id: string; from: IsoDate } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const secRef = useRef<HTMLElement>(null);
  const [panelVisible, setPanelVisible] = useState(true);
  const [simVisible, setSimVisible] = useState(false);

  // What changed, and why, after a stay moves across an anniversary.
  useEffect(() => {
    const before = prev.current;
    prev.current = { out };
    const mv = lastMove.current;
    lastMove.current = null;
    if (!before || !before.out.ok || !out.ok || !mv) return;
    const stay = sc.stays.find((s) => s.id === mv.id);
    if (!stay) return;
    const a = policyYearOf(sc.start, mv.from);
    const b = policyYearOf(sc.start, stay.admission);
    const lines: string[] = [];
    for (const r of out.sim.stays) {
      const old = before.out.byId.get(r.stayId);
      if (old && old.payout !== r.payout) {
        lines.push(`Stay ${names.get(r.stayId)}: ${r.payout === null ? "cannot say now" : `the policy now pays ${lower(payText(r))}`} (was ${old.payout === null ? "cannot say" : lower(payText(old))}).`);
      }
    }
    if (before.out.next.payout !== out.next.payout) {
      lines.push(`Next bill: ${out.next.payout === null ? "cannot say now" : `the policy would now pay ${lower(payText(out.next))}`} (was ${before.out.next.payout === null ? "cannot say" : lower(payText(before.out.next))}).`);
    }
    if (a !== b) {
      setChanged([`Stay ${names.get(mv.id)} moved from policy year ${a + 1} to policy year ${b + 1}.`, explainMove(policy, sc, a, b), ...(lines.length ? lines : ["No amount changed."])]);
    } else if (lines.length) {
      setChanged([`Stay ${names.get(mv.id)} moved within policy year ${b + 1}. The order of the bills changed what the policy pays on each.`, ...lines]);
    }
  }, [out]); // eslint-disable-line react-hooks/exhaustive-deps

  // One polite announcement when results settle.
  useEffect(() => {
    const id = setTimeout(() => {
      if (stopped) { setLive("This calculator does not cover a deductible that applies to each bill separately."); return; }
      if (!out.ok) { setLive("Results paused: fix the highlighted field."); return; }
      const head = changed ? `${changed.join(" ")} ` : "";
      const one = (r: StayResult) => (known(r)
        ? `the policy would pay ${r.mayAdd.length ? "at least " : ""}${say(r.payout)}. Left before it starts paying: ${say(r.deductibleBefore)}. Cover left: ${say(r.coverBefore)}.`
        : "cannot say.");
      setLive(alt?.out.ok
        ? `${head}On a next bill of ${say(state.next.eligible)}: ${main!.label}, ${one(out.next)} ${alt.label}, ${one(alt.out.next)}`
        : `${head}On a next bill of ${say(state.next.eligible)}, ${one(out.next)}`);
    }, 700);
    return () => clearTimeout(id);
  }, [runs, changed]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    // "Visible" means the payout itself is on screen, not just the panel's edge.
    const io = new IntersectionObserver(([e]) => setPanelVisible(!!e?.isIntersecting), { threshold: 0.9 });
    const pay = panelRef.current?.querySelector(".pay-big");
    if (pay) io.observe(pay);
    // The summary dock belongs to the calculator: shown while the calculator fills the screen.
    const io2 = new IntersectionObserver(([e]) => setSimVisible(!!e?.isIntersecting), { rootMargin: "0px 0px -40% 0px" });
    if (secRef.current) io2.observe(secRef.current);
    return () => { io.disconnect(); io2.disconnect(); };
  }, [stopped, !!alt]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (scenario: Scenario) => setState({ ...state, scenario });
  const setCustom = (patch: Partial<CustomAnswers>) => { setChanged(null); setState({ ...state, custom: { ...state.custom, ...patch } }); };
  const updateStay = (id: string, patch: { admission?: IsoDate; discharge?: IsoDate | undefined; eligible?: Rupees }, move = false) => {
    const cur = sc.stays.find((s) => s.id === id);
    if (!cur) return;
    if (move) lastMove.current = { id, from: cur.admission };
    else setChanged(null);
    set({ ...sc, stays: sc.stays.map((s) => {
      if (s.id !== id) return s;
      const n = { ...s, ...patch };
      if (n.discharge === undefined) delete n.discharge;
      return n as Stay;
    }) });
  };
  const moveStay = (id: string, admission: IsoDate) => {
    const cur = sc.stays.find((s) => s.id === id);
    if (!cur) return;
    const patch: { admission: IsoDate; discharge?: IsoDate } = { admission };
    if (cur.discharge) patch.discharge = addDays(cur.discharge, toDay(admission) - toDay(cur.admission));
    updateStay(id, patch, true);
  };

  const lastDate = [state.next.date, ...sc.stays.map((s) => s.discharge ?? s.admission)].sort().at(-1)!;
  const years = Math.min(10, Math.max(3, policyYearOf(sc.start, lastDate) + 1));

  const openProof = (p: PolicyConfig, r: StayResult, title: string, eligible: Rupees, admission: IsoDate) =>
    proof({ title, result: r, eligible, admission, policy: p, start: sc.start, sumInsured: sc.sumInsured, deductible: sc.deductible });
  const nextTitle = (r: StayResult) => (r.payout === null ? "Why we cannot say" : `What the policy pays on the next bill: ${lower(payText(r))}`);
  const openNext = (run: Run | undefined = main) => run?.out.ok && openProof(run.policy, run.out.next, nextTitle(run.out.next), state.next.eligible, state.next.date);
  const yr = policyYearOf(sc.start, state.next.date);
  const periodWord = (p: PolicyConfig) => (p.deductibleReset === "policy_year" ? "this policy year" : `this ${p.termYears}-year period`);
  const next = out.ok ? out.next : null;

  const amountFields = policy.options.complete && !isCustom ? (
    <>
      <SelectField label={<>Starts paying after <span className="term">deductible</span></>} value={sc.deductible} options={policy.options.deductible}
        show={(v) => rsWords(v)} onChange={(v) => { setChanged(null); setState(withDeductible(state, policy, v)); }} />
      <SelectField label={<>Cover <span className="term">sum insured</span></>} value={sc.sumInsured} options={coverOptions(policy, sc.deductible)}
        show={(v) => rsWords(v)} onChange={(v) => { setChanged(null); set({ ...sc, sumInsured: v }); }} />
    </>
  ) : (
    <>
      <AmountField label={<>Starts paying after <span className="term">deductible</span></>} value={sc.deductible} min={1}
        {...(isCustom ? {} : { suggestions: policy.options.deductible })} onChange={(v) => { setChanged(null); set({ ...sc, deductible: v }); }} />
      <AmountField label={<>Cover <span className="term">sum insured</span></>} value={sc.sumInsured} min={1}
        {...(isCustom ? {} : { suggestions: policy.options.sumInsured })} onChange={(v) => { setChanged(null); set({ ...sc, sumInsured: v }); }} />
    </>
  );

  /** The two balances and the payout for one reading of the policy. */
  const result = (run: Run, big: boolean) => {
    if (!run.out.ok) return <div className="cannot"><p className="cannot-title">Results paused</p>{run.out.errors.map((e, i) => <p key={i}>{plainReason(e, names)}</p>)}</div>;
    const r = run.out.next;
    const k = known(r);
    return (
      <div className={big ? "result" : "result result-alt"}>
        {run.label && <p className="result-label">{run.label}</p>}
        <div className="nums">
          <button type="button" className="num num-ded" onClick={() => openNext(run)}>
            <span className="num-label">Left before it pays</span>
            <span className="num-term">deductible · {periodWord(run.policy)}</span>
            <span className="num-val">{k ? rs(r.deductibleBefore) : "?"}</span>
            <span className="num-of">{k ? `of ${rs(sc.deductible)}` : "cannot say"}</span>
          </button>
          <button type="button" className="num num-cov" onClick={() => openNext(run)}>
            <span className="num-label">Cover left</span>
            <span className="num-term">sum insured · this policy year</span>
            <span className="num-val">{k ? rs(r.coverBefore) : "?"}</span>
            <span className="num-of">{k ? `of ${rs(sc.sumInsured)}` : "cannot say"}</span>
          </button>
        </div>
        <Bar size={big ? "lg" : "md"} model={{ deductible: sc.deductible, cover: sc.sumInsured, dedLeft: k ? r.deductibleBefore : null, coverLeft: k ? r.coverBefore : null, bill: state.next.eligible }} />
        <button type="button" className={`pay-big${k ? "" : " is-unknown"}${big ? "" : " pay-small"}`} onClick={() => openNext(run)}>
          <span className="pay-label">the policy would pay</span>
          {k && r.mayAdd.length > 0 && <span className="pay-least">at least</span>}
          <span className="pay-val">{k ? rs(r.payout) : "Cannot say"}</span>
          <span className="pay-sub">{k ? <>{r.payout ? `${words(r.payout)}${r.mayAdd.length ? " or more" : ""} · ` : ""}<u>see the working</u></> : <u>see why</u>}</span>
        </button>
        {k && r.mayAdd.map((m, i) => <p key={i} className="may-add">Could be more: {m.summary}</p>)}
        {!k && <p className="stay-status">{plainReason(r.reason, names)}</p>}
      </div>
    );
  };

  const nextFields = (
    <div className="next-fields">
      <AmountField compact label="If the next bill is" value={state.next.eligible} onChange={(v) => { setChanged(null); setState({ ...state, next: { ...state.next, eligible: v } }); }} />
      <DateField compact label="on" value={state.next.date} min={sc.start} onChange={(d) => { if (d) { setChanged(null); setState({ ...state, next: { ...state.next, date: d } }); } }} />
    </div>
  );

  const dockText = (r: StayResult | undefined) => (known(r) ? payWords(r) : "cannot say");

  return (
    <section className="sim" aria-labelledby="sim-title" ref={secRef}>
      <div className="sec-head">
        <p className="eyebrow">Your own bills</p>
        <h2 id="sim-title" tabIndex={-1}>What will the next bill pay?</h2>
        <p className="lede">Pick the policy, add the hospital stays so far, and see both balances. Amounts are the <a href="#plain-words" onClick={(e) => { e.preventDefault(); document.getElementById("plain-words")?.scrollIntoView(); }}>eligible amount</a>: the part of a bill the insurer accepts.</p>
        {notice && <p className="notice" role="status">{notice}</p>}
      </div>

      <div className="sim-grid">
        <div className="sim-setup">
          <fieldset className="plans">
            <legend>Policy <span className="muted">(insurers listed alphabetically; we do not rank plans)</span></legend>
            {sortedPolicies.map((p) => (
              <label key={p.id} className={`plan${p.id === sc.policyId ? " is-on" : ""}`}>
                <input type="radio" name="plan" value={p.id} checked={p.id === sc.policyId}
                  onChange={() => { setChanged(null); setState(switchPolicy(state, p)); }} />
                <span className="plan-text">
                  <span className="plan-name">{insurerName(p)}{p.plan ? ` · ${p.plan}` : ""}</span>
                  <span className="plan-prod">{productName(p)}</span>
                  <span className="plan-rule">{resetWords(p)}</span>
                </span>
              </label>
            ))}
            <label className={`plan plan-other${isCustom ? " is-on" : ""}`}>
              <input type="radio" name="plan" value={CUSTOM_ID} checked={isCustom}
                onChange={() => { setChanged(null); setState(switchPolicy(state, CUSTOM_ID)); }} />
              <span className="plan-text">
                <span className="plan-name">Another super top-up</span>
                <span className="plan-prod">Answer three questions from your policy papers</span>
              </span>
            </label>
          </fieldset>
          <p className="plan-detail" aria-hidden="true">{isCustom ? "Answer three questions from your policy papers." : `${productName(policy)}. ${resetWords(policy)}`}</p>

          {isCustom && (
            <div className="custom">
              <Choice name="term" legend="How long is the policy period?" hint="On the policy schedule: the years from the start date to the end date."
                value={state.custom.termYears} onChange={(v) => setCustom({ termYears: v })}
                options={[{ value: 1, label: "1 year" }, { value: 2, label: "2 years" }, { value: 3, label: "3 years" }]} />
              {state.custom.termYears > 1 && (
                <Choice name="reset" legend="When does the deductible start again?" value={state.custom.reset} onChange={(v) => setCustom({ reset: v })}
                  options={[
                    { value: "policy_year", label: "Every policy year" },
                    { value: "policy_term", label: `Once every ${state.custom.termYears} years, when the policy period ends` },
                    { value: "unsure", label: "I’m not sure" },
                  ]} />
              )}
              <Choice name="scope" legend="How does the deductible count bills?" value={state.custom.scope} onChange={(v) => setCustom({ scope: v })}
                options={[
                  { value: "aggregate", label: <>It adds up all the bills in the period <span className="term">aggregate deductible</span></> },
                  { value: "per_bill", label: <>It applies to each bill on its own <span className="term">per claim</span></> },
                ]} />
              <p className="custom-note">From your answers, not checked against a document. Bonuses, refills and other policy features are not counted.</p>
            </div>
          )}

          {!stopped && (
            <>
              <div className="row3">
                {amountFields}
                <DateField label={<>Policy start date</>} value={sc.start} onChange={(d) => { if (d) { setChanged(null); set({ ...sc, start: d }); } }} />
              </div>
              {isCustom ? <p className="hint">Type the amounts from your policy schedule.</p>
                : policy.options.complete
                  ? <p className="hint">{policy.options.pairs ? "Only the cover amounts this insurer sells with the chosen deductible are shown." : "These are all the amounts the insurer’s document lists."}</p>
                  : <p className="hint">The document prints only some amounts. Type the ones on your own policy schedule.</p>}
            </>
          )}
        </div>

        {stopped ? (
          <div className="sim-side">
            <div className="panel stop" role="status">
              <p className="cannot-title">This calculator does not cover that</p>
              <p>A deductible that applies to each bill on its own is usually called a <strong>plain top-up</strong>, not a super top-up. Each bill is checked separately, so earlier bills do not change what the policy pays on the next one. There is no second balance to track.</p>
              <p>If your papers say “aggregate”, or count all claims in a year or policy period, choose the first answer above.</p>
            </div>
          </div>
        ) : (
          <>
            <div className="sim-stays">
              <h3 className="h3">Hospital stays</h3>
              <Timeline policy={policy} {...(alt ? { altPolicy: alt.policy } : {})} start={sc.start} years={years} stays={sc.stays} results={out.ok ? out.byId : new Map()}
                next={state.next} onMove={moveStay} />

              {changed && (
                <div className="changed">
                  <p className="changed-title">What changed</p>
                  {changed.map((l, i) => <p key={i}>{l}</p>)}
                </div>
              )}

              <ol className="stays">
                {[...sc.stays].sort((a, b) => (names.get(a.id) ?? 0) - (names.get(b.id) ?? 0)).map((s) => {
                  const n = names.get(s.id)!;
                  const r = out.ok ? out.byId.get(s.id) : undefined;
                  const r2 = alt?.out.ok ? alt.out.byId.get(s.id) : undefined;
                  const differs = r2 && r && r2.payout !== r.payout;
                  return (
                    <li key={s.id} className="stay">
                      <div className="stay-head">
                        <span className="stay-n" aria-hidden="true">{n}</span>
                        <h4>Stay {n}</h4>
                        <button type="button" className="btn-plain" onClick={() => { setChanged(null); set({ ...sc, stays: sc.stays.filter((x) => x.id !== s.id) }); }}>
                          Remove<span className="sr-only"> stay {n}</span>
                        </button>
                      </div>
                      <div className="stay-fields">
                        <DateField compact label={<>Admitted <span className="term">admission</span></>} value={s.admission} min={sc.start}
                          onChange={(d) => d && updateStay(s.id, { admission: d }, true)} />
                        <DateField compact optional label={<>Went home <span className="term">optional</span></>} value={s.discharge} min={s.admission}
                          onChange={(d) => updateStay(s.id, { discharge: d })} />
                        <AmountField compact label={<>Eligible amount</>} value={s.eligible} onChange={(v) => updateStay(s.id, { eligible: v })} />
                      </div>
                      {r && (
                        <div className={`stay-result st-${r.status}`}>
                          <Bar size="sm" model={{ deductible: sc.deductible, cover: sc.sumInsured, dedLeft: r.deductibleBefore, coverLeft: r.coverBefore, bill: s.eligible }} />
                          <div className="stay-out">
                            <button type="button" className="pay-btn" onClick={() => openProof(policy, r, r.payout === null ? `Why we cannot say for stay ${n}` : `What the policy pays on stay ${n}: ${lower(payText(r))}`, s.eligible, s.admission)}>
                              {r.payout === null ? "Cannot say" : <>Pays {lower(payText(r))}{differs ? ` or ${lower(payText(r2))}` : ""}</>}<span className="pay-how">See the working<span className="sr-only"> for stay {n}</span></span>
                            </button>
                            <p className="stay-status">
                              {r.status === "cannot_say" ? plainReason(r.reason, names)
                                : differs ? `${main!.label}: ${lower(payText(r))}. ${alt!.label}: ${lower(payText(r2))}.`
                                  : statusLine(r, s.eligible)}
                            </p>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
              {sc.stays.length < MAX_STAYS ? (
                <button type="button" className="btn" onClick={() => {
                  setChanged(null);
                  const after = sc.stays.map((x) => x.admission).sort().at(-1);
                  const day = after ? addDays(after, 30) : addDays(sc.start, 60);
                  set({ ...sc, stays: [...sc.stays, { id: newStayId(sc.stays), admission: day, eligible: 1 * L }] });
                }}>Add a hospital stay</button>
              ) : <p className="muted">Up to {MAX_STAYS} stays.</p>}
              <Advice />
            </div>

            <aside className="sim-side" aria-label="Balances and next bill">
              <div className="panel" ref={panelRef}>
                <p className="panel-when">On {showDate(state.next.date)} · policy year {yr + 1} · {policyName(policy)}</p>
                {alt ? (
                  <>
                    <p className="unsure-head">You are not sure when the deductible starts again, so here are both answers.</p>
                    {nextFields}
                    {result(main!, false)}
                    {result(alt, false)}
                    {main!.out.ok && alt.out.ok && main!.out.next.payout === alt.out.next.payout && (
                      <p className="hint">Both readings give the same answer for a bill on this date. They differ for bills after the first anniversary, once the deductible would have started again under one reading but not the other.</p>
                    )}
                    <div className="look-for">
                      <p className="look-title">Words to look for</p>
                      <p>In your policy wording, find the definition of <strong>Deductible</strong> or <strong>Aggregate Deductible</strong>.</p>
                      <ul>
                        <li>“in a Policy Year”, “each policy year” or “Annual Aggregate Deductible”: it starts again every year.</li>
                        <li>“during the Policy Period” or “Long Term Aggregate Deductible”: it runs for the whole period.</li>
                      </ul>
                    </div>
                  </>
                ) : (
                  <>
                    {result(main!, true)}
                    <div className="next">{nextFields}</div>
                  </>
                )}
              </div>
              <p className="promise">The amounts are what you expect the insurer to accept as <strong>eligible</strong>. This is a calculation from {isCustom ? "your answers" : "the policy wording"}, not a promise of payment.</p>
              <BarLegend />
            </aside>
          </>
        )}
      </div>

      {out.ok && next && <Share state={state} policy={policy} next={next} {...(alt?.out.ok ? { alt: alt.out.next } : {})} />}

      {out.ok && next && !panelVisible && simVisible && (
        <button type="button" className="dock" onClick={() => panelRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })}>
          <Bar size="sm" label="" model={{ deductible: sc.deductible, cover: sc.sumInsured, dedLeft: known(next) ? next.deductibleBefore : null, coverLeft: known(next) ? next.coverBefore : null, bill: state.next.eligible }} />
          <span className="dock-nums">
            <span><b className="c-ded">{known(next) ? rsWords(next.deductibleBefore) : "?"}</b> left before it pays</span>
            <span><b className="c-cov">{known(next) ? rsWords(next.coverBefore) : "?"}</b> cover left</span>
            <span>Next bill: policy pays <b>{dockText(next)}{alt?.out.ok && alt.out.next.payout !== next.payout ? ` or ${dockText(alt.out.next)}` : ""}</b></span>
          </span>
        </button>
      )}
      <div className="sr-only" aria-live="polite" aria-atomic="true">{live}</div>
    </section>
  );
}
