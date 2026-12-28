import { useEffect, useMemo, useState } from "react";
import { getPolicy, simulate } from "../engine-adapter.ts";
import { QUIZ } from "../scenario.ts";
import { rs, rsWords } from "../format.ts";
import { Bar } from "./Bar.tsx";
import { useProof } from "./Proof.tsx";
import type { StayResult } from "../types.ts";

const L = 100_000;
const CHOICES = [0, 1 * L, 2.5 * L, 3 * L];

export function prefersReducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

type Phase = "ask" | "march" | "august" | "without";

export function Opening({ onDone }: { onDone: () => void }) {
  const policy = getPolicy(QUIZ.policyId)!;
  const proof = useProof();
  const [pick, setPick] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>("ask");

  const base = { policyId: QUIZ.policyId, start: QUIZ.start, sumInsured: QUIZ.sumInsured, deductible: QUIZ.deductible };
  const both = useMemo(() => simulate(policy, { ...base, stays: [QUIZ.march, QUIZ.august] }), [policy]);
  const alone = useMemo(() => simulate(policy, { ...base, stays: [QUIZ.august] }), [policy]);
  const marchR = both.stays[0]!;
  const augR = both.stays[1]!;
  const aloneR = alone.stays[0]!;
  const answer = augR.payout ?? 0;
  const gain = answer - (aloneR.payout ?? 0);

  useEffect(() => {
    if (phase !== "march") return;
    const id = setTimeout(() => setPhase("august"), 1300);
    return () => clearTimeout(id);
  }, [phase]);

  function choose(v: number) {
    setPick(v);
    setPhase(prefersReducedMotion() ? "august" : "march");
  }

  const full = { deductible: QUIZ.deductible, cover: QUIZ.sumInsured };
  const model =
    phase === "ask" ? { ...full, dedLeft: QUIZ.deductible, coverLeft: QUIZ.sumInsured }
    : phase === "march" ? { ...full, dedLeft: QUIZ.deductible, coverLeft: QUIZ.sumInsured, bill: QUIZ.march.eligible }
    : phase === "august" ? { ...full, dedLeft: augR.deductibleBefore, coverLeft: augR.coverBefore, bill: QUIZ.august.eligible }
    : { ...full, dedLeft: aloneR.deductibleBefore, coverLeft: aloneR.coverBefore, bill: QUIZ.august.eligible };

  const show = (r: StayResult, title: string, eligible: number, admission: string) =>
    proof({ title, result: r, eligible, admission, policy, start: QUIZ.start, sumInsured: QUIZ.sumInsured, deductible: QUIZ.deductible });

  const revealed = phase !== "ask";
  const shownPayout = phase === "without" ? aloneR.payout ?? 0 : phase === "august" ? answer : null;

  return (
    <section className="opening" aria-labelledby="q-title">
      <p className="eyebrow">One question first</p>
      <h2 id="q-title" className="q-title">Your top-up policy has <span className="hl-cov">₹8 lakh</span> of cover. It starts paying only after <span className="hl-ded">₹2 lakh</span> of bills in the policy year.</h2>
      <ol className="q-story">
        <li className={phase === "without" ? "is-struck" : ""}>
          <span className="q-when">March</span>
          <span>A hospital bill of <strong>₹1.5 lakh</strong>. The policy pays <strong>₹0</strong>.</span>
        </li>
        <li>
          <span className="q-when">August</span>
          <span>Same policy year. A bill of <strong>₹3 lakh</strong>.</span>
        </li>
      </ol>

      <fieldset className="choices" disabled={revealed}>
        <legend>What does the policy pay in August?</legend>
        <div className="choice-row">
          {CHOICES.map((v) => (
            <button type="button" key={v} className={`choice${pick === v ? " is-picked" : ""}${revealed && v === answer ? " is-answer" : ""}`}
              aria-pressed={pick === v} onClick={() => choose(v)}>
              {v === 0 ? "₹0" : rsWords(v)}
            </button>
          ))}
        </div>
      </fieldset>

      <div className={`q-stage${revealed ? " is-on" : ""}`}>
        <div className="q-bar-labels" aria-hidden="true">
          <span className="lab-ded">You pay first: ₹2 lakh</span>
          <span className="lab-cov">Policy pays: up to ₹8 lakh</span>
        </div>
        <Bar model={model} />
        <div aria-live="polite" className="q-live">
          {phase === "march" && <p className="q-cap">March: the ₹1.5 lakh bill goes towards the ₹2 lakh. Nothing passes the gate, so it pays ₹0. But now only <strong>₹50,000</strong> is left to cross.</p>}
          {phase === "august" && (
            <>
              <p className="q-verdict">{pick === answer ? "Right. " : "Not quite. "}It pays <strong className="big-inline">{rs(answer)}</strong>.</p>
              <p className="q-cap">March left only {rs(augR.deductibleBefore ?? 0)} to cross. August’s {rsWords(QUIZ.august.eligible)} fills that, and the other {rsWords(answer)} passes the gate.</p>
            </>
          )}
          {phase === "without" && (
            <>
              <p className="q-verdict">Without the March bill, August pays <strong className="big-inline">{rs(aloneR.payout ?? 0)}</strong>.</p>
              <p className="q-cap">The bill that paid you ₹0 was worth <strong>{rsWords(gain)}</strong> on the next one. That second balance, the deductible left, is the one to watch.</p>
            </>
          )}
        </div>
        {(phase === "august" || phase === "without") && (
          <div className="q-actions">
            <button type="button" className="btn" aria-pressed={phase === "without"}
              onClick={() => setPhase(phase === "without" ? "august" : "without")}>
              {phase === "without" ? "Put the March bill back" : "Take away the March bill"}
            </button>
            <button type="button" className="btn-link" onClick={() =>
              phase === "without" ? show(aloneR, `How August pays ${rs(aloneR.payout ?? 0)}`, QUIZ.august.eligible, QUIZ.august.admission)
                : show(augR, `How August pays ${rs(answer)}`, QUIZ.august.eligible, QUIZ.august.admission)}>
              See the working{shownPayout !== null && <span className="sr-only"> for {rs(shownPayout)}</span>}
            </button>
            <button type="button" className="btn-link" onClick={() => show(marchR, "How March pays ₹0", QUIZ.march.eligible, QUIZ.march.admission)}>Why March paid ₹0</button>
          </div>
        )}
        {revealed && <p className="source-line">Numbers from HDFC ERGO’s published illustration for my:health Medisure Super Top Up. The ₹1 lakh without the March bill is our calculation from the policy wording.</p>}
      </div>

      <div className="q-foot">
        <button type="button" className={revealed ? "btn btn-primary" : "btn-link"} onClick={onDone}>
          {revealed ? "Try it with your own bills" : "Skip to the calculator"}
        </button>
      </div>
    </section>
  );
}
