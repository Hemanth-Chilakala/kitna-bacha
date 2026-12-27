import { useCallback, useEffect, useRef, useState } from "react";
import { USING_FIXTURES } from "./engine-adapter.ts";
import { decodeState, defaultState, type AppState } from "./scenario.ts";
import { Opening } from "./ui/Opening.tsx";
import { Simulator } from "./ui/Simulator.tsx";
import { TwoPlans } from "./ui/TwoPlans.tsx";
import { ProofContext, ProofDialog, type ProofTarget } from "./ui/Proof.tsx";

type Theme = "light" | "dark" | null;

function readHash(): { state: AppState | null; bad: boolean } {
  const h = location.hash;
  if (!h.startsWith("#s=")) return { state: null, bad: false };
  const state = decodeState(h);
  return { state, bad: state === null };
}

export function App() {
  const first = useRef(readHash());
  const [state, setState] = useState<AppState>(first.current.state ?? defaultState());
  const [notice, setNotice] = useState<string | null>(
    first.current.state ? "Opened from a shared link. Change anything you like; nothing is saved or sent."
      : first.current.bad ? "That link could not be read, so the standard example is shown." : null);
  const [showQuiz, setShowQuiz] = useState(!first.current.state);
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
    if (first.current.state) toSim();
    const onHash = () => {
      const r = readHash();
      if (r.state) { setState(r.state); setNotice("Opened from a shared link. Change anything you like; nothing is saved or sent."); toSim(); }
      else if (r.bad) setNotice("That link could not be read, so nothing was changed.");
    };
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, [toSim]);

  const dark = theme === "dark" || (theme === null && matchMedia("(prefers-color-scheme: dark)").matches);
  function flipTheme() {
    const t: Theme = dark ? "light" : "dark";
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem("kb-theme", t); } catch { /* private mode */ }
    setTheme(t);
  }

  return (
    <ProofContext.Provider value={setProof}>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>Skip to content</a>
      <header className="top">
        <div className="wrap top-in">
          <div className="brand">
            <h1><span className="brand-name">Kitna Bacha?</span> <span className="brand-hi" lang="hi">कितना बचा?</span></h1>
            <p className="brand-sub">What will my next hospital bill cost me?</p>
          </div>
          <button type="button" className="btn-plain theme" aria-pressed={dark} onClick={flipTheme}>Dark</button>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        <div className="wrap">
          {showQuiz ? <Opening onDone={toSim} /> : (
            <p className="quiz-again"><button type="button" className="btn-link" onClick={() => setShowQuiz(true)}>Try the 20-second question</button></p>
          )}
          <div ref={simRef} className="sim-anchor" onFocus={() => undefined}>
            <Simulator state={state} setState={(s) => { setState(s); }} notice={notice} />
          </div>
          <TwoPlans onOpen={(s) => { setState(s); setNotice("Loaded SBI General’s printed example. Try moving the third bill."); toSim(); }} />
          <PlainWords />
        </div>
      </main>
      <footer className="foot">
        <div className="wrap">
          <p><strong>Not advice.</strong> Not affiliated with, or endorsed by, any insurer. The results match the insurers’ own published examples, but a real claim can differ: the insurer decides what is eligible, and other terms of your policy apply.</p>
          <p>No login, no server, no trackers. Everything you type stays in this browser tab.</p>
          {USING_FIXTURES && <p className="muted">Preview: the cover and deductible lists on offer are placeholders until the checked policy files are added.</p>}
        </div>
      </footer>
      <ProofDialog target={proof} onClose={() => setProof(null)} />
    </ProofContext.Provider>
  );
}

function PlainWords() {
  return (
    <section className="plain" id="plain-words" aria-labelledby="pw-title">
      <div className="sec-head">
        <p className="eyebrow">Plain words</p>
        <h2 id="pw-title">What the words mean here</h2>
      </div>
      <dl className="defs">
        <div><dt>Left before it starts paying <span className="term">deductible</span></dt>
          <dd>A super top-up pays nothing until the eligible bills in the period add up to this amount. Your base policy or your own money covers that part. Every eligible bill counts towards it, even one that the top-up pays ₹0 on.</dd></div>
        <div><dt>It can still pay <span className="term">cover, sum insured</span></dt>
          <dd>The most the top-up pays in one policy year. It refills at each policy anniversary.</dd></div>
        <div><dt>Eligible amount</dt>
          <dd>The part of the hospital bill the insurer accepts under the policy, before the deductible. It is usually less than the bill: items such as some consumables, room-rent limits, co-pay or waiting periods can reduce it. Type the amount you expect the insurer to accept. All results here are eligible amounts, not cash promised.</dd></div>
        <div><dt>Policy year</dt>
          <dd>From the policy start date up to the day before its anniversary. We assume the policy is renewed every year on the same terms.</dd></div>
        <div><dt>Cannot say</dt>
          <dd>Some cases the documents do not settle. The main one: a stay that starts before an anniversary and ends after it, because it could count in either year. We then say “cannot say” and why, for that stay and for later bills that depend on it, rather than guess.</dd></div>
      </dl>
    </section>
  );
}
