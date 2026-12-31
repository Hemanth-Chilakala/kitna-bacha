import { useCallback, useEffect, useRef, useState } from "react";
import { decodeDraft, emptyDraft, exampleDraft, type Draft } from "./draft.ts";
import { Opening } from "./ui/Opening.tsx";
import { Calculator } from "./ui/Calculator.tsx";
import { TwoPlans } from "./ui/TwoPlans.tsx";
import { ProofContext, ProofDialog, type ProofTarget } from "./ui/Proof.tsx";
import { PRIVACY } from "./ui/Share.tsx";

type Theme = "light" | "dark" | null;

const OPENED = "Opened from a shared link. Change anything you like; the calculator does not save your entries.";
const OLD = "That link was made by an earlier version of this calculator, which did not ask every question this one needs. Please enter the details again.";
const BAD = "That link could not be read, so nothing from it was used.";

function readHash(): { draft: Draft | null; notice: string | null } {
  const h = location.hash;
  if (!h.startsWith("#s=")) return { draft: null, notice: null };
  const r = decodeDraft(h);
  return r.ok ? { draft: r.draft, notice: OPENED } : { draft: null, notice: r.why === "old" ? OLD : BAD };
}

function clearHash() {
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);
}

export function App() {
  const first = useRef(readHash());
  const fromLink = first.current.draft;
  /** The answer pages link here: straight to an empty calculator. */
  const ownFirst = useRef(location.hash === "#my-own").current;
  const [mode, setMode] = useState<"example" | "personal">(fromLink?.mode ?? (ownFirst ? "personal" : "example"));
  const [example, setExample] = useState<Draft>(fromLink?.mode === "example" ? fromLink : exampleDraft());
  const [personal, setPersonal] = useState<Draft>(fromLink?.mode === "personal" ? fromLink : emptyDraft());
  const [notice, setNotice] = useState<string | null>(first.current.notice);
  const [showQuiz, setShowQuiz] = useState(!fromLink && !ownFirst);
  const [proof, setProof] = useState<ProofTarget | null>(null);
  const [theme, setTheme] = useState<Theme>(() => {
    const t = document.documentElement.dataset.theme;
    return t === "light" || t === "dark" ? t : null;
  });
  const simRef = useRef<HTMLDivElement>(null);

  const toSim = useCallback(() => {
    requestAnimationFrame(() => {
      const el = simRef.current;
      el?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      el?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
    });
  }, []);

  useEffect(() => {
    if (first.current.draft || first.current.notice || ownFirst) toSim();
    const onHash = () => {
      const r = readHash();
      if (r.draft) {
        setMode(r.draft.mode);
        (r.draft.mode === "example" ? setExample : setPersonal)(r.draft);
        setNotice(OPENED);
        toSim();
      } else if (r.notice) setNotice(r.notice);
    };
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, [toSim, ownFirst]);

  const dark = theme === "dark" || (theme === null && matchMedia("(prefers-color-scheme: dark)").matches);
  function flipTheme() {
    const t: Theme = dark ? "light" : "dark";
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem("kb-theme", t); } catch { /* private mode */ }
    setTheme(t);
  }

  const draft = mode === "example" ? example : personal;
  const setDraft = (d: Draft) => (d.mode === "example" ? setExample : setPersonal)(d);

  return (
    <ProofContext.Provider value={setProof}>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>Skip to content</a>
      <header className="top">
        <div className="wrap top-in">
          <div className="brand">
            <h1><span className="brand-name">Kitna Bacha?</span> <span className="brand-hi" lang="hi">कितना बचा?</span></h1>
          </div>
          <nav className="nav" aria-label="On this page">
            <a href="#calculator">Calculator</a>
            <a href="#two-plans">Two plans</a>
            <a href="#plain-words">Plain words</a>
          </nav>
          <button type="button" className="btn-plain theme" aria-pressed={dark} onClick={flipTheme}>Dark</button>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
          {showQuiz ? <Opening onExample={() => { setMode("example"); toSim(); }} onPersonal={() => { setMode("personal"); toSim(); }} /> : (
            <p className="quiz-again wrap"><button type="button" className="btn-link" onClick={() => setShowQuiz(true)}>Try the 20-second question</button></p>
          )}
          <div ref={simRef} className="sim-anchor" id="calculator">
            <Calculator draft={draft} setDraft={setDraft} notice={notice}
              onExample={() => { setMode("example"); setNotice(null); }}
              onPersonal={() => { setMode("personal"); setNotice(null); }}
              onStartAgain={() => { setPersonal(emptyDraft()); setNotice(null); clearHash(); }} />
          </div>
          <TwoPlans onOpen={(d) => { setExample(d); setMode("example"); setNotice("Loaded SBI General’s printed example, a 3-year policy. Try moving the third bill."); toSim(); }} />
          <PlainWords />
      </main>
      <footer className="foot">
        <div className="wrap">
          <p className="foot-big" lang="hi">कितना बचा?</p>
          <div className="foot-text">
          <p><strong>Not advice.</strong> Not affiliated with, or endorsed by, any insurer. The results match the insurers’ own published examples, but a real claim can differ: the insurer decides what is eligible, and other terms of your policy apply.</p>
          <p><a href="./answers/zero-rupee-claim/">Does a hospital bill that paid ₹0 count towards the deductible?</a> The short answer, with the clauses.</p>
          <p>{PRIVACY} No login, no calculation server, no trackers.</p>
          </div>
        </div>
      </footer>
      <ProofDialog target={proof} onClose={() => setProof(null)} />
    </ProofContext.Provider>
  );
}

function PlainWords() {
  return (
    <section className="plain band" id="plain-words" aria-labelledby="pw-title">
      <div className="wrap">
      <div className="sec-head">
        <h2 id="pw-title">What the words mean here</h2>
      </div>
      <dl className="defs">
        <div><dt>Deductible <span className="term">paid by you or other cover</span></dt>
          <dd>A super top-up pays nothing until the eligible bills in the period add up to this amount. Your base policy, your employer’s cover or your own money pays that part. Every eligible bill counts towards it, even one the super top-up pays ₹0 on.</dd></div>
        <div><dt>Base cover <span className="term">sum insured</span></dt>
          <dd>The most the super top-up pays in one policy year, before any bonus, refill or add-on. It refills at each policy anniversary.</dd></div>
        <div><dt>Eligible amount</dt>
          <dd>The part of the hospital bill the insurer accepts under the policy, before the deductible. It is usually less than the bill: items such as some consumables, room-rent limits, co-pay or waiting periods can reduce it. Type the amount you expect the insurer to accept. All results here are calculations on eligible amounts, not a promise of payment.</dd></div>
        <div><dt>Policy year</dt>
          <dd>From the policy start date up to the day before its anniversary. We assume the policy is renewed on the same terms. We use the admission date to choose the policy year; your policy wording may not settle this.</dd></div>
        <div><dt>Cannot say</dt>
          <dd>Some cases the documents do not settle. The main one: a stay that may run across a policy anniversary, because it could count in either year. If its discharge date is after the anniversary, or you tell us it did not end, or may not have ended, before the anniversary, we say “cannot say” and why, for that stay and for later bills that depend on it. When a later bill falls in a later policy year, we ask about any stay with no discharge date. For the next bill, close to an anniversary we ask; further away we say that we assume the patient goes home first, and you can say otherwise.</dd></div>
      </dl>
      </div>
    </section>
  );
}
