import { useId, useState } from "react";
import type { Rupees } from "../types.ts";
import { grouped, words } from "../format.ts";
import { isIsoDate, showDate } from "../dates.ts";
import { parseRupees } from "../draft.ts";

/** Typed amount. The text is kept as typed; the validator decides what it means. */
export function AmountField({ label, value, onChange, error, suggestions, compact = false, hint }: {
  label: React.ReactNode; value: string; onChange: (raw: string) => void; error?: string | undefined;
  /** Amounts printed in the document, offered as one-tap choices. */
  suggestions?: readonly Rupees[]; compact?: boolean; hint?: React.ReactNode;
}) {
  const id = useId();
  const [focused, setFocused] = useState(false);
  const n = parseRupees(value);
  const shown = !focused && n !== null ? grouped(n) : value;
  return (
    <div className={`field${compact ? " field-compact" : ""}${error ? " has-error" : ""}`}>
      <label htmlFor={id}>{label}</label>
      <div className="amount-wrap">
        <span className="amount-sym" aria-hidden="true">₹</span>
        <input id={id} type="text" inputMode="numeric" autoComplete="off" spellCheck={false} value={shown}
          aria-invalid={error ? true : undefined} aria-describedby={`${id}-h`}
          onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
          onChange={(e) => onChange(e.target.value.replace(/[,\s₹]/g, ""))} />
      </div>
      <p id={`${id}-h`} className="field-hint">{error ? <span className="err">{error}</span> : n !== null ? <>{words(n)}{hint ? <> · {hint}</> : null}</> : hint ?? null}</p>
      {suggestions && suggestions.length > 0 && (
        <div className="chips" role="group" aria-label="Amounts printed in the document">
          <span className="chips-label">In the document:</span>
          {suggestions.map((v) => (
            <button type="button" key={v} className={`chip${v === n ? " is-on" : ""}`} aria-pressed={v === n} onClick={() => onChange(String(v))}>₹{words(v)}</button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Native date input, with the date written out beside it ("1 Feb 2026") whatever the phone's format. */
export function DateField({ label, value, onChange, error, min, max, compact = false, hint }: {
  label: React.ReactNode; value: string; onChange: (raw: string) => void; error?: string | undefined;
  min?: string; max?: string; compact?: boolean; hint?: React.ReactNode;
}) {
  const id = useId();
  return (
    <div className={`field${compact ? " field-compact" : ""}${error ? " has-error" : ""}`}>
      <label htmlFor={id}>{label}</label>
      <input id={id} type="date" value={value} min={min} max={max ?? "2100-12-31"}
        aria-invalid={error ? true : undefined} aria-describedby={`${id}-h`}
        onChange={(e) => onChange(e.target.value)} />
      <p id={`${id}-h`} className="field-hint">
        {error ? <span className="err">{error}</span> : isIsoDate(value) ? <span className="written-date">{showDate(value)}</span> : hint ?? null}
      </p>
    </div>
  );
}

export function SelectField({ label, value, options, onChange, show, error }: {
  label: React.ReactNode; value: string; options: readonly number[]; onChange: (raw: string) => void; show: (v: number) => string; error?: string | undefined;
}) {
  const id = useId();
  const has = options.some((o) => String(o) === value);
  return (
    <div className={`field${error ? " has-error" : ""}`}>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={has ? value : ""} onChange={(e) => onChange(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={`${id}-h`}>
        <option value="" disabled>Choose</option>
        {options.map((o) => <option key={o} value={String(o)}>{show(o)}</option>)}
      </select>
      <p id={`${id}-h`} className="field-hint">{error ? <span className="err">{error}</span> : null}</p>
    </div>
  );
}

/** A labelled group of radio buttons. Nothing is chosen until the visitor chooses. */
export function Choice<T extends string | number>({ name, legend, hint, value, options, onChange, className = "" }: {
  name: string; legend: React.ReactNode; hint?: React.ReactNode; value: T | null;
  options: { value: T; label: React.ReactNode }[]; onChange: (v: T) => void; className?: string;
}) {
  const hintId = useId();
  return (
    <fieldset className={`ask ${className}`} {...(hint ? { "aria-describedby": hintId } : {})}>
      <legend>{legend}</legend>
      {hint && <p id={hintId} className="hint ask-hint">{hint}</p>}
      <div className="ask-opts">
        {options.map((o) => (
          <label key={String(o.value)} className={`ask-opt${o.value === value ? " is-on" : ""}`}>
            <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
