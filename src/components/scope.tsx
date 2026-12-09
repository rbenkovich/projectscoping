import { useState } from "react";
import { LINES, type LineDef } from "../data/lines";
import { ASSUMED_LINES } from "../lib/defaults";
import { PROFILE_LIFECYCLE_EVENTS, PROFILE_MAPPING_SETS, PROFILE_ROW } from "../lib/engine";
import type { Estimate, Project } from "../lib/model";
import { Card, NumInput } from "./controls";

const SUGGEST: Record<number, { v: number; label?: string }[]> = {
  53: [{ v: 2, label: "2 simple JML" }, { v: 5, label: "5 full JML" }, { v: 9, label: "9 multi-type" }],
  54: [{ v: 1 }],
  59: [{ v: 4, label: "4 (teach to fish)" }],
  62: [{ v: 5, label: "5 (teach to fish)" }],
  63: [{ v: 1 }],
  87: [{ v: 0 }, { v: 1, label: "1 (3 days)" }],
  88: [{ v: 1 }],
  89: [{ v: 0 }, { v: 1, label: "1 (5 days)" }],
  44: [{ v: 0 }],
  45: [{ v: 0 }, { v: 1 }],
  46: [{ v: 0 }, { v: 1 }],
  49: [{ v: 0 }, { v: 1 }, { v: 2 }],
  50: [{ v: 0 }, { v: 1 }],
  66: [{ v: 0 }],
  67: [{ v: 0 }],
};

const HIDDEN = new Set([8, 94, 98]);

interface Props {
  project: Project;
  est: Estimate;
  set: (fn: (p: Project) => Project) => void;
}

export function ScopeStep({ project, est, set }: Props) {
  const groups: string[] = [];
  LINES.forEach((l) => {
    if (!groups.includes(l.group) && l.group !== "Contingency, Management") groups.push(l.group);
  });
  const gapRows = new Set(est.gaps.filter((g) => g.id.startsWith("row-")).map((g) => Number(g.id.slice(4))));
  const [onlyHours, setOnlyHours] = useState(false);
  const editedCount = Object.values(est.lines).filter((l) => l.hEdited).length;
  const hiddenRequired = [...gapRows].filter((r) => (est.lines[r]?.i ?? 0) <= 0).length;

  return (
    <>
      <Card
        title="Scoping details"
        aside={
          <label className="check">
            <input type="checkbox" checked={onlyHours} onChange={(e) => setOnlyHours(e.target.checked)} />
            Only show lines with hours
          </label>
        }
      >
        <div className="row">
          <span className="hint">Each line is quantity x hours per unit. Change the hours per unit if the standard value is too low; every total updates straight away.</span>
          {editedCount > 0 && (
            <button className="btn small" onClick={() => set((p) => ({ ...p, hourOverrides: {} }))}>Reset {editedCount} hour edit{editedCount === 1 ? "" : "s"}</button>
          )}
        </div>
        {onlyHours && hiddenRequired > 0 && (
          <p className="hint">Only lines with hours above 0 are shown. {hiddenRequired} line{hiddenRequired === 1 ? "" : "s"} still needing an answer {hiddenRequired === 1 ? "is" : "are"} hidden; turn this option off to answer {hiddenRequired === 1 ? "it" : "them"}.</p>
        )}
      </Card>
      {est.lines[PROFILE_ROW] && (
        <details className="card sect" open>
          <summary>
            <h2>Additional identity profiles</h2>
            <span className="sect-hours">{est.lines[PROFILE_ROW].i} hrs</span>
          </summary>
          <div className="lines">
            <div className="line">
              <div className="line-main">
                <div className="line-label">
                  <span className="line-no">{PROFILE_ROW}</span>
                  Identity profiles beyond the first on each authoritative source
                  <span className="tag auto">From Applications</span>
                </div>
                <p className="hint">Set on each authoritative source on the Applications tab. Not a separate line in Scoping Studio. When lifecycle management is in scope, each extra profile also adds lifecycle events to line 53 and an identity attribute mapping set to line 54.</p>
              </div>
              <div className="line-ctl">
                <strong className="hrs">{est.lines[PROFILE_ROW].e} x {est.lines[PROFILE_ROW].h} hrs = {est.lines[PROFILE_ROW].i} hrs</strong>
              </div>
            </div>
          </div>
        </details>
      )}
      {groups.map((g) => {
        const members = LINES.filter((l) => l.group === g && !HIDDEN.has(l.row));
        const defs = members.filter((l) => !l.header);
        const shown = defs.filter((l) => !onlyHours || (est.lines[l.row]?.i ?? 0) > 0);
        if (shown.length === 0) return null;
        const hours = defs.reduce((s, l) => s + (est.lines[l.row]?.i ?? 0), 0);
        const open = hours > 0 || defs.some((l) => gapRows.has(l.row));
        const title = LINES.find((l) => l.group === g && l.header)?.label ?? g;
        return (
          <details className="card sect" key={g} open={open}>
            <summary>
              <h2>{title}</h2>
              <span className="sect-hours">{hours > 0 ? `${hours} hrs` : "-"}</span>
              {defs.some((l) => gapRows.has(l.row)) && <span className="badge">Answer needed</span>}
            </summary>
            <div className="lines">
              {members.map((l, idx) => {
                if (l.header) {
                  if (idx === 0 || !shown.some((x) => x.row > l.row && !members.some((m) => m.header && m.row > l.row && m.row <= x.row))) return null;
                  return <h3 key={l.row} className="line-sub">{l.label}</h3>;
                }
                return shown.includes(l) ? <LineRow key={l.row} def={l} project={project} est={est} set={set} required={gapRows.has(l.row)} /> : null;
              })}
            </div>
          </details>
        );
      })}
    </>
  );
}

function HoursInput({ value, base, onChange }: { value: number; base: number; onChange: (v: number | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      className="hrs-input"
      type="number"
      inputMode="decimal"
      min={0}
      step={0.5}
      aria-label="Hours per unit"
      title={`Hours per unit. Standard value is ${base}.`}
      value={draft ?? String(value)}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value !== "" && Number.isFinite(n) && n >= 0) onChange(Math.round(n * 100) / 100);
      }}
      onBlur={() => {
        if (draft === "") onChange(null);
        setDraft(null);
      }}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    />
  );
}

function LineRow({ def, project, est, set, required }: { def: LineDef; project: Project; est: Estimate; set: Props["set"]; required: boolean }) {
  const res = est.lines[def.row];
  const overridden = project.overrides[def.row] !== undefined;
  const value = def.auto ? res.e : project.inputs[def.row] ?? null;
  const assumed = !def.auto && !!project.assumeDefaults && value === null && res.e > 0 && !!ASSUMED_LINES[def.row];
  const baseH = res.baseH ?? res.h;
  const setHours = (v: number | null) =>
    set((p) => {
      const hourOverrides = { ...(p.hourOverrides ?? {}) };
      if (v === null || v === baseH) delete hourOverrides[def.row];
      else hourOverrides[def.row] = v;
      return { ...p, hourOverrides };
    });
  const setValue = (v: number | null) =>
    set((p) => {
      if (def.auto) {
        const overrides = { ...p.overrides };
        if (v === null) delete overrides[def.row];
        else overrides[def.row] = v;
        return { ...p, overrides };
      }
      return { ...p, inputs: { ...p.inputs, [def.row]: v } };
    });

  return (
    <div className={`line ${required && value === null ? "need" : ""}`}>
      <div className="line-main">
        <div className="line-label">
          <span className="line-no">{def.row}</span>
          {def.label}
          {def.auto && <span className="tag auto">Calculated</span>}
          {overridden && <span className="tag ovr">Overridden</span>}
          {res.hEdited && <span className="tag ovr" title={`Standard value is ${baseH} hrs per unit`}>Hours edited</span>}
          {assumed && <span className="tag auto">Assumed</span>}
          {def.row === 53 && est.lines[PROFILE_ROW] && (est.lines[52]?.e ?? 0) > 0 && (
            <span className="tag auto" title="Each extra identity profile on an authoritative source adds lifecycle events">+{est.lines[PROFILE_ROW].e * PROFILE_LIFECYCLE_EVENTS} from identity profiles</span>
          )}
          {def.row === 54 && est.lines[PROFILE_ROW] && (est.lines[52]?.e ?? 0) > 0 && (
            <span className="tag auto" title="Each extra identity profile on an authoritative source adds an identity attribute mapping set (Scoping Studio: personas or multiple authoritative sources add 1)">+{est.lines[PROFILE_ROW].e * PROFILE_MAPPING_SETS} from identity profiles</span>
          )}
          {required && value === null && <span className="tag req">Required</span>}
        </div>
        {def.guidance && (
          <details className="guide">
            <summary>Guidance</summary>
            <p>{def.guidance}</p>
            {def.link && <a href={def.link} target="_blank" rel="noreferrer">Documentation</a>}
          </details>
        )}
      </div>
      <div className="line-ctl">
        {!def.auto && SUGGEST[def.row] && (
          <div className="suggest">
            {SUGGEST[def.row].map((s) => (
              <button key={s.v} type="button" className={value === s.v ? "on" : ""} onClick={() => setValue(s.v)}>
                {s.label ?? s.v}
              </button>
            ))}
          </div>
        )}
        <NumInput value={value} onChange={setValue} step={def.row === 98 ? 0.01 : 1} width={96} placeholder={assumed ? String(res.e) : def.auto ? "0" : "Qty"} />
        <span className="mult">x <HoursInput value={res.h} base={baseH} onChange={setHours} /> hrs</span>
        {res.hEdited && <button className="btn small ghost" title={`Back to ${baseH} hrs per unit`} onClick={() => setHours(null)}>Reset hrs</button>}
        <strong className="hrs">{res.i} hrs</strong>
        {def.auto && overridden && (
          <button className="btn small ghost" onClick={() => setValue(null)}>Reset</button>
        )}
      </div>
    </div>
  );
}
