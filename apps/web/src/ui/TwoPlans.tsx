import { useMemo } from "react";
import { EXAMPLES, PRO_ID, policyFor, simulate } from "../engine-adapter.ts";
import { sbiExampleDraft, type Draft } from "../draft.ts";
import { rs, rsWords } from "../format.ts";
import { showDate } from "../dates.ts";
import { Bar } from "./Bar.tsx";
import { useProof } from "./Proof.tsx";
import { payText, totalText } from "./labels.ts";

const IDS = ["sbi-super-top-up-plus", "sbi-super-top-up-pro"] as const;
const printedScenario = (id: string) => (id === EXAMPLES.sbiPro.scenario.policyId ? EXAMPLES.sbiPro : EXAMPLES.sbiPlus).scenario;

export function TwoPlans({ onOpen }: { onOpen: (d: Draft) => void }) {
  const proof = useProof();
  const runs = useMemo(() => IDS.map((id) => {
    const policy = policyFor(id, id === PRO_ID ? 3 : null)!;
    const st = sbiExampleDraft(id);
    const printed = id === EXAMPLES.sbiPro.scenario.policyId ? EXAMPLES.sbiPro : EXAMPLES.sbiPlus;
    return { id, policy, st, printed, res: simulate(policy, printedScenario(id)) };
  }), []);
  const ex = { ...runs[0]!.printed, ...runs[0]!.printed.scenario, claims: runs[0]!.printed.scenario.stays };
  const third = ex.claims[2]!;
  const pick = (i: number) => runs[i]!.res.stays[2]!;
  const plus = pick(0), pro = pick(1);
  const matches = runs.every((r) => r.res.stays.every((s) => s.payout === r.printed.expectedPayouts[s.stayId]) && r.res.totalPayout === r.printed.expectedTotal);
  const doc = runs[0]!.policy.sources.find((s) => s.id === ex.sourceId);

  return (
    <section className="two" aria-labelledby="two-title">
      <div className="sec-head">
        <p className="eyebrow">Same bill, two plans</p>
        <h2 id="two-title">The same {rsWords(third.eligible)} bill: Plus pays <span className="hl-ded">₹0</span>, Pro pays <span className="hl-cov">{rsWords(pro.payout ?? 0)}</span>.</h2>
        <p className="lede">SBI General prints this example in its Health Super Top-Up wording: {rsWords(ex.sumInsured)} cover, {rsWords(ex.deductible)} deductible, a 3-year policy, four bills. Plus starts the deductible again every policy year. Pro starts it again only when the 3 years end.</p>
      </div>
      <div className="two-grid">
        {runs.map((r, idx) => {
          const res = r.res;
          const s3 = idx === 0 ? plus : pro;
          return (
            <div className="two-col" key={r.id}>
              <h3 className="h3">{r.policy.plan}</h3>
              <p className="small muted">{idx === 0 ? "Deductible starts again every policy year." : "Deductible runs for the whole 3 years."}</p>
              <p className="two-moment">Before the {showDate(third.admission)} bill: <strong>{rs(s3.deductibleBefore ?? 0)}</strong> left to cross.</p>
              <Bar size="md" model={{ deductible: ex.deductible, cover: ex.sumInsured, dedLeft: s3.deductibleBefore, coverLeft: s3.coverBefore, bill: third.eligible }} />
              <button type="button" className="btn-link two-why" onClick={() => proof({ title: `${r.policy.plan}: the ${showDate(third.admission)} bill`, result: s3, eligible: third.eligible, admission: third.admission, policy: r.policy, start: ex.start, sumInsured: ex.sumInsured, deductible: ex.deductible })}>
                Why {r.policy.plan} pays {rs(s3.payout ?? 0)} on this bill: the clause and the working
              </button>
              <ol className="two-list">
                {ex.claims.map((c, i) => {
                  const sr = res.stays[i]!;
                  return (
                    <li key={i} className={i === 2 ? "is-key" : ""}>
                      <span className="tw-date">{showDate(c.admission)}<span className="tw-year"> · year {(sr.policyYear ?? 0) + 1}</span></span>
                      <span className="tw-bill">{rsWords(c.eligible)} bill</span>
                      <button type="button" className="tw-pay" onClick={() => proof({ title: `${r.policy.plan}: the ${showDate(c.admission)} bill`, result: sr, eligible: c.eligible, admission: c.admission, policy: r.policy, start: ex.start, sumInsured: ex.sumInsured, deductible: ex.deductible })}>
                        pays {payText(sr).replace("Base calculation: ", "base calculation ")}<span className="sr-only">, see the working</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
              <p className="two-total">Total paid: <strong>{totalText(res.stays, res.totalPayout)}</strong></p>
              <button type="button" className="btn" onClick={() => onOpen(r.st)}>Open {r.policy.plan} in the calculator</button>
            </div>
          );
        })}
      </div>
      <p className={`check${matches ? "" : " is-bad"}`}>
        {matches ? "Every payout above matches the insurer’s printed table" : "These payouts do not match the insurer’s printed table"}
        {" "}(page {ex.page}{doc?.title ? `, ${doc.title}` : ""}). Claim amounts are read as eligible amounts.{" "}
        {doc?.url ? <a href={`${doc.url}#page=${ex.page}`} target="_blank" rel="noopener noreferrer">Open the document</a> : <span className="muted">Document link to be added.</span>}
      </p>
      <p className="small muted">This shows how one rule works, not which plan is better. Premiums and other terms differ, and we do not rank or recommend plans.</p>
    </section>
  );
}
