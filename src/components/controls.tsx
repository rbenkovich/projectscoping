import type { ReactNode } from "react";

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

export function NumInput({
  value,
  onChange,
  min = 0,
  max,
  step,
  placeholder = "Enter",
  suffix,
  width,
}: {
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

export function Card({ title, subtitle, children, aside }: { title: string; subtitle?: string; children?: ReactNode; aside?: ReactNode }) {
  return (
    <section className="card">
      <header className="card-head">
        <div>
          <h2>{title}</h2>
          {subtitle && <p className="sub">{subtitle}</p>}
        </div>
        {aside}
      </header>
      {children}
    </section>
  );
}

export function Q({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="q">
      <div>
        <span>{label}</span>
        {hint && <span className="hint block">{hint}</span>}
      </div>
      {children}
    </div>
  );
}
