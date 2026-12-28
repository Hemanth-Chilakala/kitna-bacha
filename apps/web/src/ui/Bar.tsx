// The one visual idea: a single bar with a gate in it.
// Left of the gate is what you pay first (the deductible); right of it is what the policy can pay (the cover).
// Every bill pours in from the left. Whatever passes the gate is what the policy pays.
import type { Rupees } from "../types.ts";
import { say } from "../format.ts";

export interface BarModel {
  deductible: Rupees;
  cover: Rupees;
  /** Before the bill. null: not known. */
  dedLeft: Rupees | null;
  coverLeft: Rupees | null;
  /** The bill being poured in, if any. */
  bill?: Rupees;
}

export function split(m: BarModel) {
  const dedLeft = m.dedLeft ?? 0;
  const coverLeft = m.coverLeft ?? 0;
  const bill = m.bill ?? 0;
  const toDed = Math.min(bill, dedLeft);
  const toCover = Math.min(bill - toDed, coverLeft);
  return {
    dedUsed: m.deductible - dedLeft, toDed,
    coverUsed: m.cover - coverLeft, toCover,
    over: bill - toDed - toCover,
  };
}

/** Share of the bar given to the deductible: proportional, but never too thin to see or too wide. */
export function dedShare(deductible: Rupees, cover: Rupees): number {
  const raw = deductible / Math.max(1, deductible + cover);
  return Math.min(0.5, Math.max(0.26, raw));
}

const pct = (part: number, whole: number) => `${whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0}%`;

export function describe(m: BarModel): string {
  if (m.dedLeft === null || m.coverLeft === null) return "Balances not known.";
  const s = split(m);
  const parts = [`${say(m.dedLeft)} left to pay before the policy starts paying, out of ${say(m.deductible)}.`,
    `${say(m.coverLeft)} of cover left, out of ${say(m.cover)}.`];
  if (m.bill !== undefined) parts.push(`A bill of ${say(m.bill)}: ${say(s.toDed)} goes towards the deductible, the policy pays ${say(s.toCover)}${s.over ? `, ${say(s.over)} is above the cover` : ""}.`);
  return parts.join(" ");
}

export function Bar({ model, size = "lg", label }: { model: BarModel; size?: "lg" | "md" | "sm"; label?: string }) {
  const unknown = model.dedLeft === null || model.coverLeft === null;
  const s = split(model);
  const share = dedShare(model.deductible, model.cover);
  return (
    <div className={`bar bar-${size}${unknown ? " is-unknown" : ""}`}
      {...(label === "" ? { "aria-hidden": true } : { role: "img", "aria-label": label ?? describe(model) })}>
      <div className="bar-ded" style={{ flexBasis: `${share * 100}%` }}>
        {!unknown && (
          <>
            <span className="fill fill-used" style={{ width: pct(s.dedUsed, model.deductible) }} />
            <span className="fill fill-new" style={{ left: pct(s.dedUsed, model.deductible), width: pct(s.toDed, model.deductible) }} />
          </>
        )}
      </div>
      <div className="bar-gate" aria-hidden="true"><span /></div>
      <div className="bar-cov">
        {!unknown && (
          <>
            <span className="fill fill-used" style={{ width: pct(s.coverUsed, model.cover) }} />
            <span className="fill fill-new" style={{ left: pct(s.coverUsed, model.cover), width: pct(s.toCover, model.cover) }} />
          </>
        )}
      </div>
      {!unknown && s.over > 0 && <div className="bar-over" aria-hidden="true" />}
      {unknown && <span className="bar-q" aria-hidden="true">?</span>}
    </div>
  );
}

export function BarLegend() {
  return (
    <ul className="legend" aria-label="How to read the bar">
      <li><span className="sw sw-ded" aria-hidden="true" />You pay first <small>(deductible)</small></li>
      <li><span className="sw sw-gate" aria-hidden="true" />The policy starts paying</li>
      <li><span className="sw sw-cov" aria-hidden="true" />The policy pays <small>(cover)</small></li>
      <li><span className="sw sw-used" aria-hidden="true" />Used by earlier bills</li>
    </ul>
  );
}
