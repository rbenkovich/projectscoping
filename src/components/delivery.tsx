import { ROLE_KEYS, ROLE_NAMES, type Estimate, type Params, type Project } from "../lib/model";
import { money } from "../lib/format";
import { RegionPicker } from "./region";
import { localFixed } from "../lib/currency";
import { Card, NumInput, Q, YesNo } from "./controls";

interface Props {
  project: Project;
  est: Estimate;
  set: (fn: (p: Project) => Project) => void;
}

export function DeliveryStep({ project, est, set }: Props) {
  const P = project.params;
  const setP = (patch: Partial<Params>) => set((p) => ({ ...p, params: { ...p.params, ...patch } }));
  const contingencyPct = project.contingency === null ? null : Math.round(project.contingency * 100);

  return (
    <>
      <Card title="Overhead and governance">
        <div className="qlist">
          <Q label="Allocation for administrative overhead"><NumInput value={P.overheadPct} max={100} onChange={(v) => setP({ overheadPct: v ?? 0 })} width={96} suffix="%" /></Q>
          <Q label="Solution architects"><NumInput value={P.saCount} min={1} max={10} onChange={(v) => setP({ saCount: v ?? 1 })} width={96} /></Q>
          <Q label="Leadership oversight hours per week"><NumInput value={P.leadHours} max={20} onChange={(v) => setP({ leadHours: v ?? 0 })} width={96} suffix="hrs/wk" /></Q>
          <Q label="Extra weeks of project management"><NumInput value={P.extraPmWeeks} max={52} onChange={(v) => setP({ extraPmWeeks: v ?? 0 })} width={96} suffix="wks" /></Q>
          <Q label="Additional architect governance hours/week (applies when over 12 weeks)"><NumInput value={P.daHoursPerWeek} onChange={(v) => setP({ daHoursPerWeek: v ?? 0 })} width={96} suffix="hrs/wk" /></Q>
        </div>
      </Card>

      <Card title="Rates">
        <div className="qlist">
          <Q label="Country"><RegionPicker project={project} set={set} /></Q>
          {!P.rateLocation && (
            <>
              <Q label="Blended rate - standard project"><NumInput value={P.blended} onChange={(v) => setP({ blended: v ?? 0 })} width={110} /></Q>
              <Q label="Blended rate - migration project"><NumInput value={P.migrationRate} onChange={(v) => setP({ migrationRate: v ?? 0 })} width={110} /></Q>
            </>
          )}
        </div>
        <h3>Resource rates ({est.currency}/hr)</h3>
        <div className="rates">
          {(est.roles.some((x) => x.key === "impo") ? [...ROLE_KEYS, "impo" as const] : ROLE_KEYS).map((k) => {
            const r = est.roles.find((x) => x.key === k)!;
            return (
              <label key={k} className="field">
                <span className="field-label">{ROLE_NAMES[k]}</span>
                <NumInput value={r.rate} onChange={(v) => set((p) => {
                  const rr = { ...p.params.roleRates };
                  if (v === null) delete rr[k];
                  else rr[k] = v;
                  return { ...p, params: { ...p.params, roleRates: rr } };
                })} />
              </label>
            );
          })}
        </div>
        <div className="row">
          <button className="btn small ghost" onClick={() => setP({ roleRates: {}, hourlyRate: null })}>Reset role overrides</button>
        </div>
      </Card>

      <Card title="Other options">
        <div className="qlist">
          <Q label="Weekend go-live" hint={`Adds ${money(localFixed(P, 7500), est.currency)}. Discuss early in sales.`}><YesNo value={P.weekend} onChange={(v) => setP({ weekend: v })} /></Q>
          <Q label="Expenses required?" hint={`Travel and other expenses in ${est.currency}. Starts at 0 and moves in steps of 1,000. Added to the total as its own line.`}>
            <NumInput value={P.expensesAmount ?? 0} min={0} step={1000} width={110} suffix={est.currency} onChange={(v) => setP({ expensesAmount: v && v > 0 ? v : null })} />
          </Q>
          <Q label="Onsite kickoff expenses" hint="USD 1,800 per person (3 days) for Project Lead and Architect(s)."><YesNo value={P.onsiteKickoff} onChange={(v) => setP({ onsiteKickoff: v })} /></Q>
          <Q label="Fixed-price option" hint="Always 30% above the time and materials total."><span className="muted">{money(est.ffp.cost, est.currency)}</span></Q>
        </div>
        <details className="adv">
          <summary>Advanced: pace throughput (tech hours per week)</summary>
          <div className="rates">
            {([
              ["paceSaFast", "Architect - Fast"],
              ["paceImpFast", "Implementer - Fast"],
              ["paceSaMed", "Architect - Medium"],
              ["paceImpMed", "Implementer - Medium"],
            ] as const).map(([k, label]) => (
              <label key={k} className="field">
                <span className="field-label">{label}</span>
                <NumInput value={P[k]} onChange={(v) => setP({ [k]: v ?? 0 } as Partial<Params>)} />
              </label>
            ))}
          </div>
        </details>
      </Card>

      <Card title="Additional client assumptions">
        <textarea rows={3} value={project.extraAssumptions} onChange={(e) => set((p) => ({ ...p, extraAssumptions: e.target.value }))} placeholder="e.g. Customer provides flat-file extracts for Meditech weekly." />
      </Card>
    </>
  );
}
