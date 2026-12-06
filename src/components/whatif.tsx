import { useMemo, useState } from "react";
import { money } from "../lib/format";
import type { Estimate, Project } from "../lib/model";
import {
  applySimFields,
  buildPlan,
  candidates,
  captureSim,
  changeWhatIf,
  DEFAULT_PLAN_OPTIONS,
  effectiveRate,
  floorRate,
  hasWhatIfChanges,
  lowestPrice,
  resetWhatIf,
  whatIfChanged,
  type PlanOptions,
} from "../lib/whatif";
import { Card, NumInput } from "./controls";

type SetFn = (fn: (p: Project) => Project) => void;
type Snap = ReturnType<typeof captureSim>;

function TargetInput({ value, lo, hi, cur, onChange }: { value: number; lo: number; hi: number; cur: string; onChange: (v: number | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="numwrap" style={{ width: 150 }}>
      <input
        type="number"
        inputMode="decimal"
        aria-label="Target price"
        value={draft ?? String(value)}
        onChange={(e) => {
          setDraft(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value !== "" && Number.isFinite(n) && n >= lo && n <= hi) onChange(Math.round(n));
        }}
        onBlur={() => {
          if (draft !== null) {
            const n = Number(draft);
            onChange(draft === "" || !Number.isFinite(n) ? null : Math.round(Math.min(hi, Math.max(lo, n))));
          }
          setDraft(null);
        }}
      />
      <span className="suffix">{cur}</span>
    </div>
  );
}

const pct = (now: number, was: number) => (was === 0 ? "" : `${now - was >= 0 ? "+" : ""}${(((now - was) / was) * 100).toFixed(1)}%`);

export function WhatIfStep({ project, est, set }: { project: Project; est: Estimate; set: SetFn }) {
  const cur = est.currency;
  const [target, setTarget] = useState<number | null>(null);
  const [opts, setOpts] = useState<PlanOptions>(DEFAULT_PLAN_OPTIONS);
  const [undo, setUndo] = useState<Snap[]>([]);

  const current = Math.round(est.totalCost);
  const lowest = useMemo(() => (est.ready ? Math.min(current, lowestPrice(project, { ...opts, offshoreRatePct: Math.max(1, opts.offshoreRatePct) })) : current), [project, opts, est.ready, current]);
  const goal = Math.min(current, Math.max(lowest, target ?? current));
  const planOpts = useMemo(() => ({ ...opts, offshoreRatePct: Math.max(1, opts.offshoreRatePct) }), [opts]);
  const plan = useMemo(() => (est.ready ? buildPlan(project, goal, planOpts) : null), [project, goal, planOpts, est.ready]);
  const list = useMemo(() => (est.ready ? candidates(project, est) : []), [project, est]);

  const changed = hasWhatIfChanges(project);
  const baseline = project.whatIfBaseline;

  const run = (fn: (p: Project) => Project) => {
    setUndo((u) => [...u, captureSim(project)]);
    set((p) => changeWhatIf(p, fn));
  };

  const undoLast = () => {
    const snap = undo[undo.length - 1];
    if (!snap) return;
    setUndo((u) => u.slice(0, -1));
    set((p) => {
      const back = applySimFields(p, snap);
      return p.whatIfBaseline && !whatIfChanged(back, p.whatIfBaseline) ? { ...back, whatIfBaseline: null } : back;
    });
  };

  const reset = () => {
    setUndo([]);
    setTarget(null);
    set(resetWhatIf);
  };

  if (!est.ready || !plan) {
    return (
      <Card title="What-If Simulator">
        <div className="empty">The simulator is available once the scope is ready. Answer the open questions and add at least one application.</div>
      </Card>
    );
  }

  const baseEst = est;
  const floor = floorRate(baseEst, opts.floorPct);
  const canOffshore = project.params.impCount >= 2;
  const rows: { label: string; now: string; plan: string; change: string; strong?: boolean }[] = [
    { label: "Total price", now: money(est.totalCost, cur), plan: money(plan.est.totalCost, cur), change: pct(plan.est.totalCost, est.totalCost), strong: true },
    { label: "Effort", now: `${est.totalHours.toLocaleString()} hrs`, plan: `${plan.est.totalHours.toLocaleString()} hrs`, change: pct(plan.est.totalHours, est.totalHours) },
    { label: "Duration", now: `${est.weeks} wks`, plan: `${plan.est.weeks} wks`, change: "" },
    { label: "Effective hourly rate", now: money(effectiveRate(est), cur), plan: money(effectiveRate(plan.est), cur), change: pct(effectiveRate(plan.est), effectiveRate(est)) },
    { label: "Offshore implementers", now: `${Math.floor(project.params.offshoreImp ?? 0)} of ${project.params.impCount}`, plan: `${plan.offshore} of ${project.params.impCount}`, change: "" },
  ];
  const notes: string[] = [];
  if (plan.deferred.length > 0) notes.push(`Defers ${plan.deferred.join(", ")} to Phase 2.`);
  if (plan.offshore > Math.floor(project.params.offshoreImp ?? 0)) notes.push(`Moves ${plan.offshore - Math.floor(project.params.offshoreImp ?? 0)} implementer(s) offshore at ${opts.offshoreRatePct}% of the onshore rate.`);
  if (plan.cutPct > 0) notes.push(`Cuts every hourly rate by ${plan.cutPct}%.`);

  return (
    <>
      {changed && baseline && (
        <div className="wi-banner" role="status">
          <p>
            <strong>Simulator changes are in the scope.</strong> Original price {money(baseline.price, cur)}, now {money(est.totalCost, cur)} ({pct(est.totalCost, baseline.price)}). Reset puts the deferrals, Phase 2 tags, offshore split and rates back to how they were before the first change.
          </p>
          <div className="row">
            <button className="btn small" disabled={undo.length === 0} onClick={undoLast}>Undo last change</button>
            <button className="btn small primary" onClick={reset}>Reset everything to original</button>
          </div>
        </div>
      )}

      <Card title="What-If Simulator" subtitle="Drag the slider to a target price. The Studio builds a plan to get there while keeping the effective hourly rate above your floor. Nothing changes in the scope until you apply the plan.">
        <div className="wi-target">
          <label className="field">
            <span className="field-label">Target price</span>
            <TargetInput value={goal} lo={lowest} hi={current} cur={cur} onChange={setTarget} />
          </label>
          <div className="wi-slider">
            <input type="range" aria-label="Target price" min={lowest} max={Math.max(current, lowest + 1)} step={Math.max(1, Math.round((current - lowest) / 500))} value={goal} onChange={(e) => setTarget(Number(e.target.value))} disabled={lowest >= current} />
            <div className="wi-scale"><span>{money(lowest, cur)}</span><span>Current {money(current, cur)}</span></div>
            {lowest >= current && <p className="hint">Nothing to simulate yet. Tag Phase 2 items below, or add a second implementer, to give the Studio something to work with.</p>}
          </div>
        </div>

        <div className="wi-levers">
          <div className={`wi-lever${opts.defer ? " on" : ""}`}>
            <label><input type="checkbox" checked={opts.defer} onChange={(e) => setOpts({ ...opts, defer: e.target.checked })} /> <strong>Defer Phase 2 items</strong></label>
            <p className="hint">{list.some((c) => c.tagged) ? `${list.filter((c) => c.tagged).length} tagged. They move out first.` : "None tagged yet. Tag items below."}</p>
          </div>
          <div className={`wi-lever${opts.offshore && canOffshore ? " on" : ""}`}>
            <label><input type="checkbox" checked={opts.offshore && canOffshore} disabled={!canOffshore} onChange={(e) => setOpts({ ...opts, offshore: e.target.checked })} /> <strong>Shift implementers offshore</strong></label>
            <p className="hint">{canOffshore ? "Moves implementers offshore one at a time." : "Needs at least 2 implementers."}</p>
            <label className="wi-inline"><span>Offshore rate, % of onshore</span><NumInput label="Offshore rate percent" value={opts.offshoreRatePct} min={0} max={100} width={90} suffix="%" onChange={(v) => setOpts({ ...opts, offshoreRatePct: v ?? 60 })} /></label>
          </div>
          <div className={`wi-lever${opts.cut ? " on" : ""}`}>
            <label><input type="checkbox" checked={opts.cut} onChange={(e) => setOpts({ ...opts, cut: e.target.checked })} /> <strong>Reduce hourly rates</strong></label>
            <p className="hint">A uniform cut across every role.</p>
            <label className="wi-inline"><span>Floor: effective rate can fall by at most</span><NumInput label="Floor percent" value={opts.floorPct} min={0} max={50} width={90} suffix="%" onChange={(v) => setOpts({ ...opts, floorPct: v ?? 10 })} /></label>
          </div>
        </div>
        <p className="hint">Effective hourly rate today: <strong>{money(effectiveRate(est), cur)}</strong>. Floor: <strong>{money(floor, cur)}</strong>. The plan never takes the rate below this.</p>
      </Card>

      <Card title="Plan">
        <table className="tbl wi-plan">
          <thead><tr><th /><th className="r">Now</th><th className="r">With plan</th><th className="r">Change</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label}><td>{r.label}</td><td className="r">{r.now}</td><td className={`r${r.strong ? " strong" : ""}`}>{r.strong ? <strong>{r.plan}</strong> : r.plan}</td><td className="r">{r.change}</td></tr>
            ))}
          </tbody>
        </table>
        {notes.length > 0 && <ul className="notes">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
        {plan.changed && !plan.reached && <p className="needs">The floor stops the plan at {money(plan.est.totalCost, cur)}. Tag more Phase 2 items or lower the floor to go further.</p>}
        <div className="row">
          <button className="btn primary" disabled={!plan.changed} onClick={() => { run(() => plan.project); setTarget(null); }}>Apply plan to scope</button>
          <button className="btn ghost" disabled={target === null} onClick={() => setTarget(null)}>Reset target</button>
        </div>
      </Card>

      <Card title="Phase 2 candidates" subtitle="Tag the applications and packages the customer could take in a later phase. The simulator defers tagged items first. Authoritative sources cannot be deferred.">
        {list.length === 0 ? (
          <div className="empty small">Nothing to tag yet.</div>
        ) : (
          <table className="tbl">
            <thead><tr><th>Phase 2 candidate</th><th>Item</th><th>Type</th><th className="r">Saves if deferred</th></tr></thead>
            <tbody>
              {list.map((c) => (
                <tr key={`${c.kind}-${c.id}`} className={c.deferred ? "dim" : ""}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Phase 2 candidate: ${c.label}`}
                      checked={c.tagged}
                      onChange={(e) =>
                        run((p) =>
                          c.kind === "app"
                            ? { ...p, apps: p.apps.map((a) => (a.id === c.id ? { ...a, phase2: e.target.checked } : a)) }
                            : { ...p, phase2Skus: e.target.checked ? [...new Set([...(p.phase2Skus ?? []), c.id])] : (p.phase2Skus ?? []).filter((x) => x !== c.id) },
                        )
                      }
                    />
                  </td>
                  <td>{c.label}{c.deferred && <span className="chip-on edited"> Deferred</span>}</td>
                  <td>{c.type}</td>
                  <td className="r">{c.deferred ? "Deferred" : money(c.saving, cur)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
