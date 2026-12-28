// The one visual idea: a single bar with a gate in it.
// Left of the gate is the deductible, paid by you or other cover; right of it is the base cover the super top-up can pay.
// Every bill pours in from the left. Whatever passes the gate is what the policy pays.
import type { Rupees } from "../types.ts";
import { grouped } from "../format.ts";

const sayExact = (n: number) => `${grouped(n)} rupees`;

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
  const parts = [`Deductible left: ${sayExact(m.dedLeft)} of ${sayExact(m.deductible)}, paid by you or other cover.`,
    `Base cover left: ${sayExact(m.coverLeft)} of ${sayExact(m.cover)}.`];
  if (m.bill !== undefined) parts.push(`A bill of ${sayExact(m.bill)}: ${sayExact(s.toDed)} goes towards the deductible, the super top-up pays ${sayExact(s.toCover)}${s.over ? `, ${sayExact(s.over)} is above the base cover` : ""}.`);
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
      <li><span className="sw sw-ded" aria-hidden="true" />Deductible: paid by you or other cover</li>
      <li><span className="sw sw-gate" aria-hidden="true" />The super top-up starts paying</li>
      <li><span className="sw sw-cov" aria-hidden="true" />The super top-up pays <small>(base cover)</small></li>
      <li><span className="sw sw-used" aria-hidden="true" />Used by earlier bills</li>
    </ul>
  );
}
