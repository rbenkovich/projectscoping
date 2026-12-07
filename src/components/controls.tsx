import type { ReactNode } from "react";
import type { Pace } from "../lib/model";

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

export function YesNo({ value, onChange, yes = "Yes", no = "No" }: { value: boolean | null; onChange: (v: boolean) => void; yes?: string; no?: string }) {
  return (
    <div className="seg" role="group">
      <button type="button" className={value === true ? "on" : ""} onClick={() => onChange(true)}>{yes}</button>
      <button type="button" className={value === false ? "on" : ""} onClick={() => onChange(false)}>{no}</button>
    </div>
  );
}

export function PaceChoice({ value, onChange }: { value: Pace; onChange: (v: Pace) => void }) {
  return (
    <div className="seg" role="group">
      <button type="button" className={value === "fast" ? "on" : ""} onClick={() => onChange("fast")}>Fast</button>
      <button type="button" className={value === "medium" ? "on" : ""} onClick={() => onChange("medium")}>Medium</button>
    </div>
  );
}

export function NumInput({
  value,
  onChange,
  min = 0,
  max,
  step,
  placeholder = "Enter",
  suffix,
  width,
  label,
}: {
  label?: string;
  value: number | null;
  onChange: (v: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  suffix?: string;
  width?: number;
}) {
  return (
    <div className="numwrap" style={width ? { width } : undefined}>
      <input
        type="number"
        inputMode="decimal"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value ?? ""}
        placeholder={placeholder}
        onChange={(e) => {
          const raw = e.target.value;
          if (raw === "") return onChange(null);
          const n = Number(raw);
          if (!Number.isFinite(n)) return onChange(null);
          onChange(Math.max(min, max !== undefined ? Math.min(max, n) : n));
        }}
      />
      {suffix && <span className="suffix">{suffix}</span>}
    </div>
  );
}

export function Card({ title, subtitle, children, aside }: { title?: string; subtitle?: string; children?: ReactNode; aside?: ReactNode }) {
  return (
    <section className="card">
      <header className={`card-head${title ? "" : " no-title"}`}>
        {title && (
          <div>
            <h2>{title}</h2>
            {subtitle && <p className="sub">{subtitle}</p>}
          </div>
        )}
        {aside}
      </header>
      {children}
    </section>
  );
}

export function AckBar({ title, hint, onRestore }: { title: string; hint: string; onRestore: () => void }) {
  return (
    <div className="ack-bar">
      <span className="ack-check" aria-hidden>&#10003;</span>
      <strong>{title}</strong>
      <span className="muted">{hint}</span>
      <button type="button" className="btn small" onClick={onRestore}>Restore</button>
    </div>
  );
}

export function Q({ label, hint, required, optional, missing, children }: { label: string; hint?: string; required?: boolean; optional?: boolean; missing?: string | false; children: ReactNode }) {
  return (
    <div className={`q${missing ? " q-missing" : ""}`} aria-invalid={missing ? true : undefined}>
      <div>
        <span>{label}</span>
        {required && <span className={`req-tag${missing ? " req-miss" : ""}`}>Required</span>}
        {optional && <span className="opt-tag">Optional</span>}
        {hint && <span className="hint block">{hint}</span>}
        {missing && <span className="q-msg block" role="alert">{missing}</span>}
      </div>
      {children}
    </div>
  );
}
