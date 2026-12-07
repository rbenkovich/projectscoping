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

function TargetInput({ value, cur, onChange, onCommit }: { value: number; cur: string; onChange: (v: number | null) => void; onCommit: () => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="numwrap wi-target-input">
      <input
        type="number"
        inputMode="decimal"
        min={0}
        aria-label="Target price"
        value={draft ?? String(value)}
        onChange={(e) => {
          setDraft(e.target.value);
          const n = Number(e.target.value);
          onChange(e.target.value === "" || !Number.isFinite(n) || n <= 0 ? null : Math.round(n));
        }}
        onBlur={() => {
          setDraft(null);
          onCommit();
        }}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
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
  const below = target !== null && target < lowest && lowest < current;
  const above = target !== null && target >= current;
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

      <Card title="What-If Simulator" subtitle="Type or drag to a target price. The Studio builds a plan to get there while keeping the effective hourly rate above your floor. Nothing changes in the scope until you apply the plan.">
        <div className="wi-target">
          <label className="field">
            <span className="field-label">Target price</span>
            <TargetInput value={target ?? current} cur={cur} onChange={setTarget} onCommit={() => setTarget((t) => (t === null ? null : Math.min(current, Math.max(lowest, t))))} />
          </label>
          <div className="wi-slider">
            <input type="range" aria-label="Target price slider" min={lowest} max={Math.max(current, lowest + 1)} step={Math.max(1, Math.round((current - lowest) / 500))} value={goal} onChange={(e) => setTarget(Number(e.target.value))} disabled={lowest >= current} />
            <div className="wi-scale"><span>Lowest {money(lowest, cur)}</span><span>Current {money(current, cur)}</span></div>
          </div>
        </div>
        <p className={`wi-status${below || above ? " warn" : ""}`} role="status">
          {lowest >= current
            ? "Nothing to simulate yet. Tag Phase 2 items below, add a second implementer, or allow a bigger rate cut to give the Studio something to work with."
            : target === null
              ? plan.deferred.length > 0
                ? `${plan.deferred.length} tagged Phase 2 item${plan.deferred.length === 1 ? " is" : "s are"} already in the plan, taking it to ${money(plan.est.totalCost, cur)}. Enter a target price or drag the slider to go lower.`
                : "Enter a target price or drag the slider to see a plan."
              : above
                ? `${money(target, cur)} is at or above the current price of ${money(current, cur)}, so there is nothing to change.`
                : below
                  ? `${money(target, cur)} is lower than this scope can reach with the settings below. The plan shows the lowest it can get, ${money(lowest, cur)}. Tag more Phase 2 items, shift implementers offshore or allow a bigger rate cut to go lower.`
                  : plan.reached
                    ? `Plan reaches ${money(plan.est.totalCost, cur)} against a target of ${money(target, cur)}. Review it below, then apply it to the scope.`
                    : `The floor stops the plan at ${money(plan.est.totalCost, cur)}, above the target of ${money(target, cur)}.`}
        </p>

        <div className="wi-levers">
          <div className={`wi-lever${opts.defer ? " on" : ""}`}>
            <label className="wi-lever-head"><input type="checkbox" checked={opts.defer} onChange={(e) => setOpts({ ...opts, defer: e.target.checked })} /><strong>Defer Phase 2 items</strong></label>
            <p className="hint">{list.some((c) => c.tagged) ? `${list.filter((c) => c.tagged).length} tagged. They move out first.` : "None tagged yet. Tag items below."}</p>
            <div className="wi-inline wi-spacer" aria-hidden />
          </div>
          <div className={`wi-lever${opts.offshore && canOffshore ? " on" : ""}`}>
            <label className="wi-lever-head"><input type="checkbox" checked={opts.offshore && canOffshore} disabled={!canOffshore} onChange={(e) => setOpts({ ...opts, offshore: e.target.checked })} /><strong>Shift implementers offshore</strong></label>
            <p className="hint">{canOffshore ? "Moves implementers offshore one at a time." : "Needs at least 2 implementers."}</p>
            <label className="wi-inline"><span>Offshore rate, % of onshore</span><NumInput label="Offshore rate percent" value={opts.offshoreRatePct} min={0} max={100} width={96} suffix="%" onChange={(v) => setOpts({ ...opts, offshoreRatePct: v ?? 60 })} /></label>
          </div>
          <div className={`wi-lever${opts.cut ? " on" : ""}`}>
            <label className="wi-lever-head"><input type="checkbox" checked={opts.cut} onChange={(e) => setOpts({ ...opts, cut: e.target.checked })} /><strong>Reduce hourly rates</strong></label>
            <p className="hint">A uniform cut across every role.</p>
            <label className="wi-inline"><span>Rate can fall by at most</span><NumInput label="Floor percent" value={opts.floorPct} min={0} max={50} width={96} suffix="%" onChange={(v) => setOpts({ ...opts, floorPct: v ?? 10 })} /></label>
          </div>
        </div>
        <p className="hint">Effective hourly rate today: <strong>{money(effectiveRate(est), cur)}</strong>. Floor: <strong>{money(floor, cur)}</strong>. The plan never takes the rate below this.</p>
      </Card>

      <Card title="Plan">
        <table className="tbl wi-plan">
          <thead><tr><th>Measure</th><th className="r">Now</th><th className="r">With plan</th><th className="r">Change</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label}><td>{r.label}</td><td className="r">{r.now}</td><td className={`r${r.strong ? " strong" : ""}`}>{r.strong ? <strong>{r.plan}</strong> : r.plan}</td><td className="r">{r.change}</td></tr>
            ))}
          </tbody>
        </table>
        {notes.length > 0 && <ul className="notes">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
                <div className="row wi-actions">
          <button className="btn primary" disabled={!plan.changed} onClick={() => { run(() => plan.project); setTarget(null); }}>{plan.changed ? `Apply plan to scope (saves ${money(est.totalCost - plan.est.totalCost, cur)})` : "Apply plan to scope"}</button>
          <button className="btn ghost" disabled={target === null} onClick={() => setTarget(null)}>Reset target</button>
        </div>
      </Card>

      <Card title="Phase 2 candidates" subtitle="Tag the applications and packages the customer could take in a later phase. The simulator defers tagged items first. Authoritative sources cannot be deferred.">
        {list.length === 0 ? (
          <div className="empty small">Nothing to tag yet.</div>
        ) : (
          <table className="tbl wi-cands">
            <thead><tr><th className="wi-check">Tag</th><th>Item</th><th>Type</th><th className="r">Saves if deferred</th></tr></thead>
            <tbody>
              {list.map((c) => (
                <tr key={`${c.kind}-${c.id}`} className={c.deferred ? "dim" : ""}>
                  <td className="wi-check">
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
