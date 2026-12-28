import { useEffect, useMemo, useRef, useState } from "react";
import type { IsoDate, PolicyConfig, Rupees, Scenario, ScenarioResult, Stay, StayResult } from "../types.ts";
import { POLICIES, balancesOn, getPolicy, nextPayout, simulate, validate } from "../engine-adapter.ts";
import { MAX_STAYS, coverOptions, newStayId, switchPolicy, withDeductible, type AppState } from "../scenario.ts";
import { addDays, anniversary, policyYearOf, showDate, toDay } from "../dates.ts";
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

interface Computed {
  ok: true; policy: PolicyConfig; sim: ScenarioResult; next: StayResult;
  balances: ReturnType<typeof balancesOn>; byId: Map<string, StayResult>;
}
type Outcome = Computed | { ok: false; policy: PolicyConfig; errors: string[] };

function compute(state: AppState): Outcome {
  const policy = getPolicy(state.scenario.policyId) ?? POLICIES[0]!;
  const v = validate(policy, state.scenario);
  if (!v.ok) return { ok: false, policy, errors: v.errors };
  if (state.next.date < state.scenario.start) return { ok: false, policy, errors: ["The next bill’s date is before the policy start."] };
  const sim = simulate(policy, state.scenario);
  const next = nextPayout(policy, state.scenario, state.next.eligible, state.next.date);
  const balances = balancesOn(policy, state.scenario, state.next.date);
  return { ok: true, policy, sim, next, balances, byId: new Map(sim.stays.map((r) => [r.stayId, r])) };
}

/** Plain explanation of a move across an anniversary. */
function explainMove(policy: PolicyConfig, sc: Scenario, from: number, to: number): string {
  const per = (n: number) => (policy.deductibleReset === "policy_year" ? n : Math.floor(n / policy.termYears));
  if (policy.deductibleReset === "policy_year")
    return `A new policy year refills the cover to ${rs(sc.sumInsured)} and starts the deductible again from ${rs(sc.deductible)}, so bills in different years do not help each other.`;
  if (per(from) === per(to))
    return `The cover refills every policy year, but on this plan the deductible runs for the whole ${policy.termYears}-year period, so what bills counted towards it still counts.`;
  return `This is a different ${policy.termYears}-year period, so both the cover and the deductible start again.`;
}

export function Simulator({ state, setState, notice }: { state: AppState; setState: (s: AppState) => void; notice: string | null }) {
  const proof = useProof();
  const out = useMemo(() => compute(state), [state]);
  const sc = state.scenario;
  const policy = out.policy;
  const names = numbering(sc.stays);
  const [changed, setChanged] = useState<string[] | null>(null);
  const [live, setLive] = useState("");
  const prev = useRef<{ out: Outcome; state: AppState } | null>(null);
  const lastMove = useRef<{ id: string; from: IsoDate } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [panelVisible, setPanelVisible] = useState(true);
  const [simVisible, setSimVisible] = useState(false);
  const secRef = useRef<HTMLElement>(null);

  // What changed, and why, after a stay moves across an anniversary.
  useEffect(() => {
    const before = prev.current;
    prev.current = { out, state };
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
        lines.push(`Stay ${names.get(r.stayId)}: ${r.payout === null ? "cannot say now" : `now pays ${payText(r)}`} (was ${old.payout === null ? "cannot say" : payText(old)}).`);
      }
    }
    if (before.out.next.payout !== out.next.payout) {
      lines.push(`Next bill: ${out.next.payout === null ? "cannot say now" : `would now pay ${payText(out.next)}`} (was ${before.out.next.payout === null ? "cannot say" : payText(before.out.next)}).`);
    }
    if (a !== b) {
      setChanged([`Stay ${names.get(mv.id)} moved from policy year ${a + 1} to policy year ${b + 1}.`, explainMove(policy, sc, a, b), ...(lines.length ? lines : ["No amount changed."])]);
    } else if (lines.length) {
      setChanged([`Stay ${names.get(mv.id)} moved within policy year ${b + 1}. The order of the bills changed what each one pays.`, ...lines]);
    }
  }, [out]); // eslint-disable-line react-hooks/exhaustive-deps

  // One polite announcement when results settle.
  useEffect(() => {
    const id = setTimeout(() => {
      if (!out.ok) { setLive("Results paused: fix the highlighted field."); return; }
      const n = out.next;
      const head = changed ? `${changed.join(" ")} ` : "";
      setLive(n.status === "cannot_say" ? `${head}Next bill: cannot say.` :
        `${head}The next bill of ${say(state.next.eligible)} would pay ${n.mayAdd.length ? "at least " : ""}${say(n.payout ?? 0)}. Left before it starts paying: ${say(n.deductibleBefore ?? 0)}. Cover left: ${say(n.coverBefore ?? 0)}.`);
    }, 700);
    return () => clearTimeout(id);
  }, [out, changed]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = panelRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setPanelVisible(!!e?.isIntersecting), { threshold: 0.15 });
    io.observe(el);
    // The dock belongs to the calculator only: shown while its stays are on screen.
    const stays = secRef.current?.querySelector(".sim-stays");
    const io2 = new IntersectionObserver(([e]) => setSimVisible(!!e?.isIntersecting), { threshold: 0 });
    if (stays) io2.observe(stays);
    return () => { io.disconnect(); io2.disconnect(); };
  }, []);

  const set = (scenario: Scenario, next = state.next) => setState({ scenario, next });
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

  const openProof = (r: StayResult, title: string, eligible: Rupees, admission: IsoDate) =>
    proof({ title, result: r, eligible, admission, policy, start: sc.start, sumInsured: sc.sumInsured, deductible: sc.deductible });

  const next = out.ok ? out.next : null;
  const known = next && next.status !== "cannot_say" && next.deductibleBefore !== null && next.coverBefore !== null;
  const yr = policyYearOf(sc.start, state.next.date);
  const nextTitle = next ? (next.payout === null ? "Why we cannot say" : `How the next bill pays ${payText(next).replace("At least", "at least")}`) : "";
  const openNext = () => next && openProof(next, nextTitle, state.next.eligible, state.next.date);
  const periodWord = policy.deductibleReset === "policy_year" ? "this policy year" : `this ${policy.termYears}-year period`;

  return (
    <section className="sim" aria-labelledby="sim-title" ref={secRef}>
      <div className="sec-head">
        <p className="eyebrow">Your own bills</p>
        <h2 id="sim-title" tabIndex={-1}>What will the next bill pay?</h2>
        <p className="lede">Pick the policy, add the hospital stays so far this year, and see both balances. Amounts are the <a href="#plain-words" onClick={(e) => { e.preventDefault(); document.getElementById("plain-words")?.scrollIntoView(); }}>eligible amount</a>: the part of a bill the insurer accepts.</p>
        {notice && <p className="notice" role="status">{notice}</p>}
      </div>

      <div className="sim-grid">
        <div className="sim-setup">
          <fieldset className="plans">
            <legend>Policy <span className="muted">(listed alphabetically; we do not rank plans)</span></legend>
            {sortedPolicies.map((p) => (
              <label key={p.id} className={`plan${p.id === policy.id ? " is-on" : ""}`}>
                <input type="radio" name="plan" value={p.id} checked={p.id === policy.id}
                  onChange={() => { setChanged(null); setState(switchPolicy(state, p)); }} />
                <span className="plan-text">
                  <span className="plan-name">{insurerName(p)}{p.plan ? ` · ${p.plan}` : ""}</span>
                  <span className="plan-prod">{productName(p)}</span>
                  <span className="plan-rule">{resetWords(p)}</span>
                </span>
              </label>
            ))}
          </fieldset>

          <div className="row3">
            {policy.options.complete ? (
              <>
                <SelectField label={<>Starts paying after <span className="term">deductible</span></>} value={sc.deductible} options={policy.options.deductible}
                  show={(v) => rsWords(v)} onChange={(v) => { setChanged(null); setState(withDeductible(state, policy, v)); }} />
                <SelectField label={<>Cover <span className="term">sum insured</span></>} value={sc.sumInsured} options={coverOptions(policy, sc.deductible)}
                  show={(v) => rsWords(v)} onChange={(v) => { setChanged(null); set({ ...sc, sumInsured: v }); }} />
              </>
            ) : (
              <>
                <AmountField label={<>Starts paying after <span className="term">deductible</span></>} value={sc.deductible} min={1}
                  suggestions={policy.options.deductible} onChange={(v) => { setChanged(null); set({ ...sc, deductible: v }); }} />
                <AmountField label={<>Cover <span className="term">sum insured</span></>} value={sc.sumInsured} min={1}
                  suggestions={policy.options.sumInsured} onChange={(v) => { setChanged(null); set({ ...sc, sumInsured: v }); }} />
              </>
            )}
            <DateField label={<>Policy start date</>} value={sc.start} onChange={(d) => { if (d) { setChanged(null); set({ ...sc, start: d }); } }} />
          </div>
          {policy.options.complete
            ? <p className="hint">{policy.options.pairs ? "Only the cover amounts this insurer sells with the chosen deductible are shown." : "These are all the amounts the insurer’s document lists."}</p>
            : <p className="hint">The document prints only some amounts. Type the ones on your own policy schedule.</p>}
        </div>

        <div className="sim-stays">
          <h3 className="h3">Hospital stays</h3>
          <Timeline policy={policy} start={sc.start} years={years} stays={sc.stays} results={out.ok ? out.byId : new Map()}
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
                        <button type="button" className="pay-btn" onClick={() => openProof(r, r.payout === null ? `Why we cannot say for stay ${n}` : `How stay ${n} pays ${payText(r).replace("At least", "at least")}`, s.eligible, s.admission)}>
                          {r.payout === null ? "Cannot say" : <>Pays {payText(r).replace("At least", "at least")}</>}<span className="pay-how">See the working<span className="sr-only"> for stay {n}</span></span>
                        </button>
                        <p className="stay-status">{r.status === "cannot_say" ? plainReason(r.reason, names) : statusLine(r, s.eligible)}</p>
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
            {!out.ok ? (
              <div className="cannot"><p className="cannot-title">Results paused</p>{out.errors.map((e, i) => <p key={i}>{plainReason(e, names)}</p>)}</div>
            ) : (
              <>
                <p className="panel-when">On {showDate(state.next.date)} · policy year {yr + 1} · {policyName(policy)}</p>
                <div className="nums">
                  <button type="button" className="num num-ded" onClick={openNext}>
                    <span className="num-label">Left before it pays</span>
                    <span className="num-term">deductible · {periodWord}</span>
                    <span className="num-val">{known ? rs(next!.deductibleBefore!) : "?"}</span>
                    <span className="num-of">{known ? `of ${rs(sc.deductible)}` : "cannot say"}</span>
                  </button>
                  <button type="button" className="num num-cov" onClick={openNext}>
                    <span className="num-label">Cover left</span>
                    <span className="num-term">sum insured · this policy year</span>
                    <span className="num-val">{known ? rs(next!.coverBefore!) : "?"}</span>
                    <span className="num-of">{known ? `of ${rs(sc.sumInsured)}` : "cannot say"}</span>
                  </button>
                </div>
                <Bar model={{ deductible: sc.deductible, cover: sc.sumInsured, dedLeft: known ? next!.deductibleBefore : null, coverLeft: known ? next!.coverBefore : null, bill: state.next.eligible }} />
                <div className="next">
                  <div className="next-fields">
                    <AmountField compact label="If the next bill is" value={state.next.eligible} onChange={(v) => { setChanged(null); setState({ ...state, next: { ...state.next, eligible: v } }); }} />
                    <DateField compact label="on" value={state.next.date} min={sc.start} onChange={(d) => { if (d) { setChanged(null); setState({ ...state, next: { ...state.next, date: d } }); } }} />
                  </div>
                  <button type="button" className={`pay-big${known ? "" : " is-unknown"}`} onClick={openNext}>
                    <span className="pay-label">the policy would pay</span>
                    {known && next!.mayAdd.length > 0 && <span className="pay-least">at least</span>}
                    <span className="pay-val">{known ? rs(next!.payout!) : "Cannot say"}</span>
                    <span className="pay-sub">{known ? <>{words(next!.payout!)}{next!.mayAdd.length ? " or more" : ""} · <u>see the working</u></> : <u>see why</u>}</span>
                  </button>
                  {known && next!.mayAdd.map((m, i) => <p key={i} className="may-add">Could be more: {m.summary}</p>)}
                  {!known && next && <p className="stay-status">{plainReason(next.reason, names)}</p>}
                </div>
              </>
            )}
          </div>
          <p className="promise">The amounts are what you expect the insurer to accept as <strong>eligible</strong>. This is a calculation from the policy wording, not a promise of payment.</p>
          <BarLegend />
        </aside>
      </div>

      {out.ok && <Share state={state} policy={policy} next={out.next} />}

      {out.ok && !panelVisible && simVisible && (
        <button type="button" className="dock" onClick={() => panelRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })}>
          <Bar size="sm" label="" model={{ deductible: sc.deductible, cover: sc.sumInsured, dedLeft: known ? next!.deductibleBefore : null, coverLeft: known ? next!.coverBefore : null, bill: state.next.eligible }} />
          <span className="dock-nums">
            <span><b className="c-ded">{known ? rsWords(next!.deductibleBefore!) : "?"}</b> left before it pays</span>
            <span><b className="c-cov">{known ? rsWords(next!.coverBefore!) : "?"}</b> cover left</span>
            <span>Next bill pays <b>{known ? payWords(next!) : "cannot say"}</b></span>
          </span>
        </button>
      )}
      <div className="sr-only" aria-live="polite" aria-atomic="true">{live}</div>
    </section>
  );
}

