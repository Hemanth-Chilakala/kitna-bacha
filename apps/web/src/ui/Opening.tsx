import { useMemo, useRef, useState } from "react";
import { getPolicy, simulate } from "../engine-adapter.ts";
import { QUIZ } from "../draft.ts";
import { rs, rsWords } from "../format.ts";
import { Bar, dedShare } from "./Bar.tsx";
import { useProof } from "./Proof.tsx";
import { Advice } from "./Advice.tsx";
import type { StayResult } from "../types.ts";

const L = 100_000;
const CHOICES = [0, 1 * L, 2.5 * L, 3 * L];
/** Width of the gate in the large picture, in pixels. Matches .q-pic .bar-gate. */
const GATE = 8;

export function prefersReducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

type Phase = "ask" | "august" | "without";

export function Opening({ onExample, onPersonal }: { onExample: () => void; onPersonal: () => void }) {
  const policy = getPolicy(QUIZ.policyId)!;
  const proof = useProof();
  const [pick, setPick] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>("ask");
  const stage = useRef<HTMLDivElement>(null);

  const base = { policyId: QUIZ.policyId, start: QUIZ.start, sumInsured: QUIZ.sumInsured, deductible: QUIZ.deductible };
  const both = useMemo(() => simulate(policy, { ...base, stays: [QUIZ.march, QUIZ.august] }), [policy]);
  const alone = useMemo(() => simulate(policy, { ...base, stays: [QUIZ.august] }), [policy]);
  const marchR = both.stays[0]!;
  const augR = both.stays[1]!;
  const aloneR = alone.stays[0]!;
  const answer = augR.payout ?? 0;
  const gain = answer - (aloneR.payout ?? 0);
  const revealed = phase !== "ask";
  const now = phase === "without" ? aloneR : augR;
  const pays = now.payout ?? 0;

  function choose(v: number) {
    setPick(v);
    setPhase("august");
    requestAnimationFrame(() => stage.current?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" }));
  }

  const full = { deductible: QUIZ.deductible, cover: QUIZ.sumInsured };
  // While asking, March is already in the bar: it is part of the story, and it paid ₹0.
  const model = revealed
    ? { ...full, dedLeft: now.deductibleBefore, coverLeft: now.coverBefore, bill: QUIZ.august.eligible }
    : { ...full, dedLeft: marchR.deductibleBefore, coverLeft: marchR.coverBefore, bill: QUIZ.march.eligible };

  // Where things sit along the picture: a share of the deductible part, or of the cover part after the gate.
  const share = dedShare(QUIZ.deductible, QUIZ.sumInsured);
  const inDed = (f: number) => `${share * f * 100}%`;
  const inCov = (f: number) => `calc(${(share + (1 - share) * f) * 100}% + ${GATE * (1 - f)}px)`;
  const marchEnd = inDed(QUIZ.march.eligible / QUIZ.deductible);
  const augStart = phase === "without" ? "0%" : marchEnd;

  const show = (r: StayResult, title: string, eligible: number, admission: string) =>
    proof({ title, result: r, eligible, admission, policy, start: QUIZ.start, sumInsured: QUIZ.sumInsured, deductible: QUIZ.deductible });

  return (
    <section className="opening" aria-labelledby="q-title">
      <div className="wrap q-grid">
        <div>
          <h2 id="q-title" className="headline">Your super top-up paid ₹0 on your last hospital bill. That bill could still add <span className="nb">{rsWords(gain)}</span> to the next payout.</h2>
          <p className="q-lead">Take <b>₹8 lakh</b> of cover that pays only after the first <b>₹2 lakh</b> of eligible bills in a policy year. Two eligible bills come in the same year.</p>
        </div>
        <div className="q-ask">
          <table className="q-story">
            <thead><tr><th scope="col">Month</th><th scope="col">Hospital bill</th><th scope="col">Super top-up pays</th></tr></thead>
            <tbody>
              <tr className={phase === "without" ? "is-struck" : ""}><th scope="row">March</th><td>₹1.5 lakh</td><td className="is-zero">₹0</td></tr>
              <tr><th scope="row">August</th><td>₹3 lakh</td><td className="is-pay">{revealed ? rsWords(pays) : "?"}</td></tr>
            </tbody>
          </table>
          <fieldset className="choices" disabled={revealed}>
            <legend>What does the super top-up pay in August?</legend>
            <div className="choice-row">
              {CHOICES.map((v) => (
                <button type="button" key={v} className={`choice${pick === v ? " is-picked" : ""}${revealed && v === answer ? " is-answer" : ""}`}
                  aria-pressed={pick === v} onClick={() => choose(v)}>
                  {v === 0 ? "₹0" : rsWords(v)}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="q-foot">
            {revealed ? (
              <div className="q-ctas">
                <button type="button" className="btn btn-primary" onClick={onPersonal}>Work out my own</button>
                <button type="button" className="btn" onClick={onExample}>Explore the example</button>
              </div>
            ) : <button type="button" className="btn-link" onClick={onExample}>Skip to the calculator</button>}
          </div>
        </div>
      </div>

      <div ref={stage} className="q-stage">
        <div className="q-pic">
          <div className="q-labels" aria-hidden="true">
            <span className="lab-ded" style={{ width: `calc(${share * 100}% + ${GATE}px)` }}><b>First ₹2 lakh</b>you or other cover</span>
            <span className="lab-cov"><b>Next ₹8 lakh</b>the super top-up pays</span>
          </div>
          <div className="q-bar">
            <Bar model={model} />
            {revealed && <span className={`q-amount${pays * 5 < QUIZ.sumInsured ? " is-small" : ""}`} aria-hidden="true" style={{ left: inCov(0) }}>{rsWords(pays)}</span>}
          </div>
          <div className="q-marks" aria-hidden="true">
            {phase !== "without" && <div className="q-mark" style={{ left: 0, width: marchEnd }}><b>March</b>₹1.5 lakh</div>}
            {revealed && <div className={`q-mark is-aug${phase === "without" ? " is-alone" : ""}`} style={{ left: augStart, width: `calc(${inCov(pays / QUIZ.sumInsured)} - ${augStart})` }}><b>August</b>₹3 lakh</div>}
          </div>
        </div>
        <div className="wrap" aria-live="polite">
          {!revealed && <p className="q-cap">Bills fill the orange part first. March filled ₹1.5 lakh of it, so the super top-up paid ₹0. Pick an answer to send August in.</p>}
          {revealed && (
            <div className="q-say">
              <div>
                {phase === "august"
                  ? <p className="q-verdict">{pick === answer ? "Right. " : "Not quite. "}The super top-up pays <strong className="big-inline">{rs(answer)}</strong>.</p>
                  : <p className="q-verdict">Without the March bill, the super top-up pays <strong className="big-inline">{rs(pays)}</strong>.</p>}
                <button type="button" className="btn" aria-pressed={phase === "without"} onClick={() => setPhase(phase === "without" ? "august" : "without")}>
                  {phase === "without" ? "Put the March bill back" : "Take away the March bill"}
                </button>
              </div>
              <div>
                {phase === "august"
                  ? <p className="q-cap">March left only {rs(augR.deductibleBefore ?? 0)} of the orange part to fill. August’s {rsWords(QUIZ.august.eligible)} fills that, and the super top-up pays the other {rsWords(answer)}.</p>
                  : <p className="q-cap">The super top-up paid ₹0 on the March bill, yet that bill added <strong>{rsWords(gain)}</strong> to the next payout. The deductible left is the balance to watch.</p>}
                <div className="q-actions">
                  <button type="button" className="btn-link" onClick={() => show(now, `What the super top-up pays in August: ${rs(pays)}`, QUIZ.august.eligible, QUIZ.august.admission)}>
                    See the working<span className="sr-only"> for {rs(pays)}</span>
                  </button>
                  <button type="button" className="btn-link" onClick={() => show(marchR, "Why the super top-up paid ₹0 in March", QUIZ.march.eligible, QUIZ.march.admission)}>Why it paid ₹0 in March</button>
                </div>
              </div>
            </div>
          )}
          {phase === "without" && <Advice label="Our suggestion, after the question" />}
          {revealed && <p className="source-line">Numbers from HDFC ERGO’s published illustration for my:health Medisure Super Top Up. The ₹1 lakh without the March bill is our calculation from the policy wording.</p>}
        </div>
      </div>
    </section>
  );
}
