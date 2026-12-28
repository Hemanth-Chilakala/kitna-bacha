import { createContext, useContext, useEffect, useRef } from "react";
import type { ClauseRef, IsoDate, PolicyConfig, Rupees, RuleKey, StayResult } from "../types.ts";
import { rs, rsWords } from "../format.ts";
import { addDays, anniversary, showDate } from "../dates.ts";
import { Bar } from "./Bar.tsx";
import { lengthsOffered } from "../engine-adapter.ts";

export interface ProofTarget {
  title: string;
  /** Which reading this is, when the visitor is not sure how the deductible resets. */
  label?: string | null;
  /** The other reading, shown beside it. */
  alt?: { label: string; result: StayResult; policy: PolicyConfig } | undefined;
  result: StayResult;
  eligible: Rupees;
  admission: IsoDate;
  policy: PolicyConfig;
  start: IsoDate;
  sumInsured: Rupees;
  deductible: Rupees;
}

export const ProofContext = createContext<(t: ProofTarget) => void>(() => {});
export const useProof = () => useContext(ProofContext);

/** "HDFC ERGO", "Care Health", "SBI General": the legal suffix dropped. */
export function insurerName(p: PolicyConfig): string {
  return p.insurer.replace(/ Insurance( Company)? Limited$/i, "").replace(/^HDFC ERGO General$/, "HDFC ERGO");
}

/** "my:health Medisure Super Top Up", "Health Super Top-Up" */
export function productName(p: PolicyConfig): string {
  return p.product.replace(/^SBIG /, "").replace(/ Insurance$/i, "");
}

export function policyName(p: PolicyConfig): string {
  return [insurerName(p), productName(p), p.plan ?? ""].filter(Boolean).join(" ");
}

/** The name with the policy length, where the visitor chose it (SBI Pro). */
export function planLabel(p: PolicyConfig): string {
  return lengthsOffered(p.id) ? `${policyName(p)}, ${p.termYears}-year policy` : policyName(p);
}

export const ADMISSION_NOTE = "We use the admission date to choose the policy year. Your policy wording may not settle this.";

/** A policy built from the visitor's answers has no document behind it. */
export const fromAnswers = (p: PolicyConfig) => p.sources.length === 0;

/** Clauses on the named trace steps; if none, the policy's clauses for the fallback rule. */
function clausesOfSteps(t: ProofTarget, names: string[], fallback: RuleKey): ClauseRef[] {
  const found = t.result.trace.filter((s) => names.includes(s.step));
  const list = found.length ? found.flatMap((s) => s.clauses) : t.policy.clauses[fallback] ?? [];
  const seen = new Set<string>();
  return list.filter((c) => { const k = `${c.sourceId}|${c.page}|${c.quote}`; return seen.has(k) ? false : (seen.add(k), true); });
}

function clausesFor(t: ProofTarget, rules: RuleKey[]): ClauseRef[] {
  const seen = new Set<string>();
  const out: ClauseRef[] = [];
  for (const rule of rules) {
    const fromTrace = t.result.trace.filter((s) => s.rule === rule).flatMap((s) => s.clauses);
    for (const c of fromTrace.length ? fromTrace : t.policy.clauses[rule] ?? []) {
      const k = `${c.sourceId}|${c.page}|${c.quote}`;
      if (!seen.has(k)) { seen.add(k); out.push(c); }
    }
  }
  return out;
}

export function Quote({ clause, policy }: { clause: ClauseRef; policy: PolicyConfig }) {
  const doc = policy.sources.find((s) => s.id === clause.sourceId);
  return (
    <blockquote className="quote">
      <p>“{clause.quote}”</p>
      <footer>
        {doc?.title ?? clause.sourceId}, page {clause.page}, {clause.section}.{" "}
        {doc?.url ? (
          <a href={`${doc.url}#page=${clause.page}`} target="_blank" rel="noopener noreferrer">Open the document<span className="sr-only"> (opens the insurer’s PDF in a new tab)</span></a>
        ) : (
          <span className="muted">Document link to be added.</span>
        )}
      </footer>
    </blockquote>
  );
}

function Step({ n, title, children, clauses, policy }: { n: number; title: React.ReactNode; children?: React.ReactNode; clauses: ClauseRef[]; policy: PolicyConfig }) {
  return (
    <li className="step">
      <span className="step-n" aria-hidden="true">{n}</span>
      <div>
        <p className="step-title">{title}</p>
        {children}
        {clauses.map((c, i) => <Quote key={i} clause={c} policy={policy} />)}
      </div>
    </li>
  );
}

export function Working({ t }: { t: ProofTarget }) {
  const r = t.result;
  const p = t.policy;
  const y = r.policyYear ?? 0;
  const yearStart = anniversary(t.start, y);
  const yearEnd = addDays(anniversary(t.start, y + 1), -1);
  const periodWord = p.deductibleReset === "policy_year" ? "policy year" : `${p.termYears}-year policy period`;
  const head = (
    <>
    {fromAnswers(p) && <p className="from-answers">From your answers, not checked against a document. Bonuses, refills and other policy features are not counted.</p>}
    <p className="proof-context">
      Bill of <strong>{rs(t.eligible)}</strong> <span className="muted">(eligible amount)</span>, admitted {showDate(t.admission)}, under {planLabel(p)}: base cover {rsWords(t.sumInsured)}, deductible {rsWords(t.deductible)}.
    </p>
    </>
  );
  if (r.status === "cannot_say" || r.payout === null || r.deductibleBefore === null || r.coverBefore === null || r.deductibleUsed === null) {
    return (
      <>
        {head}
        <div className="cannot">
          <p className="cannot-title">Cannot say</p>
          <p>{r.reason ?? "The documents do not settle this case."}</p>
        </div>
        <ol className="steps">
          <Step n={1} title="Which policy year counts the bill" clauses={clausesFor(t, ["claimDate"])} policy={p}>
            <p className="muted">{ADMISSION_NOTE}</p>
          </Step>
        </ol>
      </>
    );
  }
  const rest = t.eligible - r.deductibleUsed;
  const counted = t.deductible - r.deductibleBefore;
  const has = (name: string) => r.trace.some((s) => s.step === name);
  const notReset = has("deductible_not_reset");
  const didReset = has("deductible_reset");
  let n = 0;
  return (
    <>
      {head}
      {r.mayAdd.length > 0 && (
        <div className="may">
          <p className="may-title">Base calculation</p>
          <p>The base cover left limited this payout. This policy has features that can add cover, and we cannot tell from here whether they apply to you.</p>
          <ul className="may-list">
            {r.mayAdd.map((m, i) => (
              <li key={i}><p>Additional cover may apply: {m.summary}</p>{m.clauses.map((c, j) => <Quote key={j} clause={c} policy={p} />)}</li>
            ))}
          </ul>
        </div>
      )}
      <Bar size="md" model={{ deductible: t.deductible, cover: t.sumInsured, dedLeft: r.deductibleBefore, coverLeft: r.coverBefore, bill: t.eligible }} />
      <ol className="steps">
        <Step n={++n} title={<>It falls in policy year {y + 1}: {showDate(yearStart)} to {showDate(yearEnd)}.</>} clauses={clausesFor(t, ["claimDate"])} policy={p}>
          <p className="muted">{ADMISSION_NOTE}</p>
        </Step>
        {notReset && (
          <Step n={++n} title={<>A new policy year began, but this deductible runs for the whole policy period, so it did not start again.</>}
            clauses={clausesOfSteps(t, ["deductible_not_reset"], "deductibleReset")} policy={p}>
            <p>The cover refilled to {rs(t.sumInsured)} on the anniversary. The deductible did not: what earlier bills in this {p.termYears}-year period counted towards it still counts.</p>
          </Step>
        )}
        <Step n={++n} title={<>Left to pay before the policy pays: <strong>{rs(r.deductibleBefore)}</strong>.</>}
          clauses={notReset ? [] : clausesOfSteps(t, ["deductible_reset"], "deductibleReset")} policy={p}>
          {didReset && <p>A new {periodWord.replace("this ", "")} began on {showDate(yearStart)}, so the deductible started again from {rs(t.deductible)}.</p>}
          <p>{counted > 0
            ? <>Earlier eligible bills in this {periodWord} already counted {rs(counted)} towards the {rs(t.deductible)} deductible, even if the policy paid ₹0 on them.</>
            : <>No earlier bill in this {periodWord} has counted towards the {rs(t.deductible)} deductible.</>}</p>
        </Step>
        <Step n={++n} title={<>This bill uses <strong>{rs(r.deductibleUsed)}</strong> of that.</>} clauses={clausesOfSteps(t, ["deductible_applied"], "deductibleScope")} policy={p}>
          <p className="calc">smaller of {rs(t.eligible)} and {rs(r.deductibleBefore)} = {rs(r.deductibleUsed)}</p>
        </Step>
        <Step n={++n} title={<>Base cover left this policy year: <strong>{rs(r.coverBefore)}</strong>.</>} clauses={clausesFor(t, ["coverReset"])} policy={p} />
        <Step n={++n} title={r.mayAdd.length ? <>Base calculation: the super top-up pays <strong>{rs(r.payout)}</strong>.</> : <>The super top-up pays <strong>{rs(r.payout)}</strong>.</>} clauses={clausesFor(t, ["coverLimit"])} policy={p}>
          <p className="calc">smaller of ({rs(t.eligible)} − {rs(r.deductibleUsed)} = {rs(rest)}) and {rs(r.coverBefore)} = {rs(r.payout)}</p>
          {r.notPaid !== null && r.notPaid > 0 && <p>Not paid by this super top-up: {rs(r.notPaid)}. Your other cover or your own money would pay that.</p>}
        </Step>
      </ol>
    </>
  );
}

export function ProofDialog({ target, onClose }: { target: ProofTarget | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (target && !d.open) d.showModal();
    if (!target && d.open) d.close();
  }, [target]);
  return (
    <dialog ref={ref} className="proof" aria-labelledby="proof-title" onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {target && (
        <div className="proof-inner">
          <div className="proof-head">
            <h2 id="proof-title">{target.title}</h2>
            <button type="button" className="btn-plain proof-close" onClick={onClose} autoFocus>Close</button>
          </div>
          {target.alt ? (
            <>
              <section className="proof-reading" aria-label={target.label ?? "First reading"}>
                <p className="result-label">{target.label}</p>
                <Working t={target} />
              </section>
              <section className="proof-reading" aria-label={target.alt.label}>
                <p className="result-label">{target.alt.label}</p>
                <Working t={{ ...target, result: target.alt.result, policy: target.alt.policy, alt: undefined }} />
              </section>
            </>
          ) : <Working t={target} />}
          <p className="small muted">{fromAnswers(target.policy) ? "The working follows the rules you described." : "The working follows the policy wording quoted above."} A real claim also depends on what the insurer accepts as eligible.</p>
        </div>
      )}
    </dialog>
  );
}
