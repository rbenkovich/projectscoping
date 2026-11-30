import { LOCATION_RATES } from "../data/ratecard";
import { ROLE_KEYS, ROLE_NAMES, type Estimate, type Params, type Project } from "../lib/model";
import { money } from "../lib/format";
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
      <Card title="Overhead and governance" subtitle="Contingency, testing, PM hours, implementers, hourly rate and design weeks are set in the Project parameters panel above.">
        <div className="qlist">
          <Q label="Allocation for administrative overhead"><NumInput value={P.overheadPct} max={100} onChange={(v) => setP({ overheadPct: v ?? 0 })} width={96} suffix="%" /></Q>
          <Q label="Solution architects" hint="Together with implementers, sets weekly delivery capacity."><NumInput value={P.saCount} min={1} max={10} onChange={(v) => setP({ saCount: v ?? 1 })} width={96} /></Q>
          <Q label="Leadership oversight hours per week"><NumInput value={P.leadHours} max={20} onChange={(v) => setP({ leadHours: v ?? 0 })} width={96} suffix="hrs/wk" /></Q>
          <Q label="Extra weeks of project management" hint="Add weeks if PM support must run beyond delivery."><NumInput value={P.extraPmWeeks} max={52} onChange={(v) => setP({ extraPmWeeks: v ?? 0 })} width={96} suffix="wks" /></Q>
          <Q label="Additional architect governance hours/week (applies when over 12 weeks)"><NumInput value={P.daHoursPerWeek} onChange={(v) => setP({ daHoursPerWeek: v ?? 0 })} width={96} suffix="hrs/wk" /></Q>
        </div>
      </Card>

      <Card title="Rates" subtitle="Use the blended rate or pick a delivery location from the rate card. Individual roles can be overridden.">
        <div className="qlist">
          <Q label="Rate basis">
            <select value={P.rateLocation ?? ""} onChange={(e) => {
              const loc = e.target.value || null;
              const cur = loc ? LOCATION_RATES.find((l) => l.location === loc)!.currency : "USD";
              setP({ rateLocation: loc, currency: cur, roleRates: {}, hourlyRate: null });
            }}>
              <option value="">Blended rate (per project type)</option>
              {LOCATION_RATES.map((l) => <option key={l.location} value={l.location}>{l.location} ({l.currency})</option>)}
            </select>
          </Q>
          {!P.rateLocation && (
            <>
              <Q label="Blended rate - standard project" hint="Currency below"><NumInput value={P.blended} onChange={(v) => setP({ blended: v ?? 0 })} width={110} /></Q>
              <Q label="Blended rate - migration project" hint="Should stay at 225 unless otherwise approved"><NumInput value={P.migrationRate} onChange={(v) => setP({ migrationRate: v ?? 0 })} width={110} /></Q>
              <Q label="Currency label">
                <select value={P.currency} onChange={(e) => setP({ currency: e.target.value })}>
                  {["USD", "AUD", "CAD", "EUR", "GBP", "NZD", "SGD", "CHF"].map((c) => <option key={c}>{c}</option>)}
                </select>
              </Q>
            </>
          )}
        </div>
        <h3>Resource rates ({est.currency}/hr)</h3>
        <div className="rates">
          {ROLE_KEYS.map((k) => {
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
          <Q label="Weekend go-live" hint={`Adds ${money(7500, est.currency)}. Discuss early in sales.`}><YesNo value={P.weekend} onChange={(v) => setP({ weekend: v })} /></Q>
          <Q label="Onsite kickoff expenses" hint="USD 1,800 per person (3 days) for Project Lead and Architect(s)."><YesNo value={P.onsiteKickoff} onChange={(v) => setP({ onsiteKickoff: v })} /></Q>
          <Q label="FFP uplift (guidance only)" hint="30% is the minimum uplift, 35% is the default."><NumInput value={P.ffpUplift} onChange={(v) => setP({ ffpUplift: v ?? 35 })} width={96} suffix="%" /></Q>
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

      <Card title="Additional client assumptions" subtitle="One per line. Added to the Assumptions section of both documents.">
        <textarea rows={3} value={project.extraAssumptions} onChange={(e) => set((p) => ({ ...p, extraAssumptions: e.target.value }))} placeholder="e.g. Customer provides flat-file extracts for Meditech weekly." />
      </Card>
    </>
  );
}
