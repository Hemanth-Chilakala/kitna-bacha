import { useRef } from "react";
import type { IsoDate, PolicyConfig, StayResult } from "../types.ts";

type Stay = { id: string; admission: IsoDate; eligible: number };
import { anniversary, fromDay, sayDate, showDate, toDay } from "../dates.ts";
import { rs } from "../format.ts";
import { sayExact } from "./labels.ts";

interface Props {
  policy: PolicyConfig;
  /** A second reading of the deductible reset, when the visitor is not sure. */
  altPolicy?: PolicyConfig;
  start: IsoDate;
  years: number;
  stays: Stay[];
  results: Map<string, StayResult>;
  next: { date: IsoDate; eligible: number } | null;
  onMove: (id: string, admission: IsoDate) => void;
}

export function Timeline({ policy, altPolicy, start, years, stays, results, next, onMove }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const d0 = toDay(start);
  const d1 = toDay(anniversary(start, years));
  const span = d1 - d0;
  const at = (iso: IsoDate) => ((toDay(iso) - d0) / span) * 100;
  const clamp = (n: number) => Math.max(d0, Math.min(d1 - 1, n));

  const resetsFor = (p: PolicyConfig) => (k: number) => p.deductibleReset === "policy_year" || k % p.termYears === 0;
  const resetsDeductible = resetsFor(policy);
  const periodsFor = (p: PolicyConfig) => {
    const resets = resetsFor(p);
    const out: { from: number; to: number }[] = [];
    for (let k = 0; k < years; ) {
      let e = k + 1;
      while (e < years && !resets(e)) e++;
      out.push({ from: k, to: e });
      k = e;
    }
    return out;
  };
  const dedRows = altPolicy
    ? [{ name: "Deductible starts again, if every year", periods: periodsFor(policy) }, { name: `Deductible starts again, if every ${altPolicy.termYears} years`, periods: periodsFor(altPolicy) }]
    : [{ name: "Deductible starts again", periods: periodsFor(policy) }];

  // Stagger markers that would overlap.
  const sorted = [...stays].sort((a, b) => (a.admission < b.admission ? -1 : 1));
  const lane = new Map<string, number>();
  const lastAt: number[] = [];
  for (const s of sorted) {
    const x = at(s.admission);
    let l = 0;
    while (lastAt[l] !== undefined && x - lastAt[l]! < 8) l++;
    lastAt[l] = x;
    lane.set(s.id, l);
  }
  // Every marker gets its own lane, so even many same-day stays never overlap; the track grows to fit.
  const lanes = Math.max(2, lastAt.length);
  const order = new Map(sorted.map((s, i) => [s.id, i + 1]));

  function dayFromPointer(clientX: number): number {
    const r = track.current!.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    return clamp(Math.round(d0 + f * span));
  }

  function onKey(e: React.KeyboardEvent, s: Stay) {
    const cur = toDay(s.admission);
    const step = e.shiftKey ? 7 : 1;
    const map: Record<string, number> = {
      ArrowLeft: cur - step, ArrowDown: cur - step, ArrowRight: cur + step, ArrowUp: cur + step,
      PageDown: cur - 30, PageUp: cur + 30, Home: d0, End: d1 - 1,
    };
    const to = map[e.key];
    if (to === undefined) return;
    e.preventDefault();
    onMove(s.id, fromDay(clamp(to)));
  }

  return (
    <div className="timeline">
      <div className="tl-track" ref={track} style={{ height: `${40 + lanes * 46}px` }}>
        {Array.from({ length: years }, (_, k) => (
          <div key={k} className={`tl-year${k % 2 ? " is-alt" : ""}`} style={{ left: `${(k / years) * 100}%`, width: `${100 / years}%` }}>
            <span className="tl-year-label">Year {k + 1}</span>
          </div>
        ))}
        {Array.from({ length: years - 1 }, (_, i) => i + 1).map((k) => (
          <div key={k} className={`tl-line${resetsDeductible(k) && (!altPolicy || resetsFor(altPolicy)(k)) ? " is-reset" : ""}`} style={{ left: `${at(anniversary(start, k))}%` }} aria-hidden="true" />
        ))}
        {next && next.date >= start && toDay(next.date) < d1 && (
          <div className="tl-next" style={{ left: `${at(next.date)}%` }} aria-hidden="true" title={`Next bill, ${showDate(next.date)}`}>
            <span>?</span>
          </div>
        )}
        {stays.map((s) => {
          const r = results.get(s.id);
          const n = order.get(s.id) ?? 0;
          const cls = !r || r.status === "cannot_say" ? "is-unknown" : (r.payout ?? 0) > 0 ? "is-paid" : "is-zero";
          const outcome = !r ? "" : r.status === "cannot_say" ? "cannot say" : `super top-up pays ${sayExact(r.payout ?? 0)}`;
          return (
            <div key={s.id} role="slider" tabIndex={0}
              className={`tl-stay ${cls}`} style={{ left: `${at(s.admission)}%`, bottom: `${6 + (lane.get(s.id) ?? 0) * 46}px` }}
              aria-label={`Stay ${n}, ${rs(s.eligible)}, ${outcome}. Admission date`}
              aria-valuemin={0} aria-valuemax={span - 1} aria-valuenow={toDay(s.admission) - d0}
              aria-valuetext={sayDate(s.admission)}
              onKeyDown={(e) => onKey(e, s)}
              onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); (e.currentTarget as HTMLElement).focus(); }}
              onPointerMove={(e) => {
                if (!(e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) return;
                const day = fromDay(dayFromPointer(e.clientX));
                if (day !== s.admission) onMove(s.id, day);
              }}>
              <span className="tl-dot">{n}</span>
            </div>
          );
        })}
      </div>
      <div className="tl-rows" aria-hidden="true">
        <div className="tl-row">
          <span className="tl-row-name">Cover refills</span>
          {Array.from({ length: years }, (_, k) => (
            <span key={k} className="tl-seg seg-cov" style={{ left: `${(k / years) * 100}%`, width: `${100 / years}%` }} />
          ))}
        </div>
        {dedRows.map((row) => (
          <div className="tl-row" key={row.name}>
            <span className="tl-row-name">{row.name}</span>
            {row.periods.map((p) => (
              <span key={p.from} className="tl-seg seg-ded" style={{ left: `${(p.from / years) * 100}%`, width: `${((p.to - p.from) / years) * 100}%` }} />
            ))}
          </div>
        ))}
      </div>
      <div className="tl-dates" aria-hidden="true">
        <span>{showDate(start)}</span>
        <span>{showDate(fromDay(d1 - 1))}</span>
      </div>
      <p className="hint">Drag a numbered stay along the line, or focus it and use the arrow keys (one day), Shift with arrows (a week), Page Up and Page Down (a month). Each stay’s date box below does the same.</p>
    </div>
  );
}
