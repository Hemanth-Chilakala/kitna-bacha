import { useEffect, useId, useState } from "react";
import type { IsoDate, Rupees } from "../types.ts";
import { grouped, parseAmount, words } from "../format.ts";
import { isIsoDate, showDate } from "../dates.ts";
import { MAX_AMOUNT } from "../scenario.ts";

export function AmountField({ label, hint, value, onChange, min = 0, compact = false, suggestions }: {
  label: React.ReactNode; hint?: React.ReactNode; value: Rupees; onChange: (n: Rupees) => void; min?: number; compact?: boolean;
  /** Amounts printed in the document, offered as one-tap choices. */
  suggestions?: readonly Rupees[];
}) {
  const id = useId();
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(String(value));
  useEffect(() => { if (!focused) setDraft(String(value)); }, [value, focused]);
  const parsed = parseAmount(draft);
  const error = parsed === null ? "Type an amount in rupees, digits only." : parsed > MAX_AMOUNT ? "That is more than 10 crore." : parsed < min ? `At least ₹${grouped(min)}.` : null;
  return (
    <div className={`field${compact ? " field-compact" : ""}${error ? " has-error" : ""}`}>
      <label htmlFor={id}>{label}</label>
      <div className="amount-wrap">
        <span className="amount-sym" aria-hidden="true">₹</span>
        <input id={id} type="text" inputMode="numeric" autoComplete="off" spellCheck={false}
          value={focused ? draft : grouped(value)}
          aria-invalid={error ? true : undefined} aria-describedby={`${id}-h`}
          onFocus={() => { setFocused(true); setDraft(String(value)); }}
          onBlur={() => setFocused(false)}
          onChange={(e) => {
            setDraft(e.target.value);
            const n = parseAmount(e.target.value);
            if (n !== null && n <= MAX_AMOUNT && n >= min) onChange(n);
          }} />
      </div>
      <p id={`${id}-h`} className="field-hint">{error && focused ? <span className="err">{error}</span> : <>{words(value)}{hint ? <> · {hint}</> : null}</>}</p>
      {suggestions && suggestions.length > 0 && (
        <div className="chips" role="group" aria-label="Amounts printed in the document">
          <span className="chips-label">In the document:</span>
          {suggestions.map((v) => (
            <button type="button" key={v} className={`chip${v === value ? " is-on" : ""}`} aria-pressed={v === value} onClick={() => onChange(v)}>₹{words(v)}</button>
          ))}
        </div>
      )}
    </div>
  );
}

export function DateField({ label, value, onChange, min, optional = false, compact = false }: {
  label: React.ReactNode; value: IsoDate | undefined; onChange: (d: IsoDate | undefined) => void; min?: IsoDate; optional?: boolean; compact?: boolean;
}) {
  const id = useId();
  const [draft, setDraft] = useState(value ?? "");
  useEffect(() => setDraft(value ?? ""), [value]);
  const error = draft === "" ? (optional ? null : "Choose a date.") : !isIsoDate(draft) ? "Choose a real date." : min && draft < min ? `On or after ${showDate(min)}.` : null;
  return (
    <div className={`field${compact ? " field-compact" : ""}${error ? " has-error" : ""}`}>
      <label htmlFor={id}>{label}</label>
      <input id={id} type="date" value={draft} min={min} max="2100-12-31" required={!optional}
        aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-e` : undefined}
        onChange={(e) => {
          const v = e.target.value;
          setDraft(v);
          if (v === "" && optional) onChange(undefined);
          else if (isIsoDate(v) && (!min || v >= min)) onChange(v);
        }} />
      {error && <p id={`${id}-e`} className="field-hint err">{error}</p>}
    </div>
  );
}

export function SelectField<T extends string | number>({ label, value, options, onChange, show }: {
  label: React.ReactNode; value: T; options: readonly T[]; onChange: (v: T) => void; show: (v: T) => string;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={String(value)} onChange={(e) => {
        const v = options.find((o) => String(o) === e.target.value);
        if (v !== undefined) onChange(v);
      }}>
        {options.map((o) => <option key={String(o)} value={String(o)}>{show(o)}</option>)}
      </select>
    </div>
  );
}
