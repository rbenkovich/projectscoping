import { localBlended } from "../lib/currency";
import { calculate } from "../lib/engine";
import { DEFAULT_CONTINGENCY, DEFAULT_PARAMS } from "../lib/defaults";
import { NumInput } from "./controls";
import { money, num } from "../lib/format";
import type { Estimate, Params, Project } from "../lib/model";

interface Props {
  project: Project;
  est: Estimate;
  set: (fn: (p: Project) => Project) => void;
}

interface Tile {
  id: string;
  label: string;
  help?: string;
  value: number | null;
  def: number | null;
  placeholder?: string;
  suffix: string;
  step?: number;
  max?: number;
  min?: number;
  onChange: (v: number | null) => void;
  reset: () => void;
  changed: boolean;
}

export function ParamsPanel({ project, est, set }: Props) {
  const P = project.params;
  const setP = (patch: Partial<Params>) => set((p) => ({ ...p, params: { ...p.params, ...patch } }));
  const pmDefault = project.clientPm === false ? P.pmNoClient : P.pmWithClient;
  const pmValue = P.pmOverride ?? pmDefault;
  const contingencyPct = Math.round((project.contingency ?? DEFAULT_CONTINGENCY) * 100);
  const rateDefault = localBlended(P, !!project.migration);
  const mixedRates = !!P.rateLocation;
  const rateValue = P.hourlyRate ?? (mixedRates ? null : rateDefault);

  const tiles: Tile[] = [
    {
      id: "contingency",
      label: "Contingency %",
      help: "Risk buffer on implementation hours. Minimum 20% - lower needs Director approval.",
      value: contingencyPct,
      def: 20,
      suffix: "%",
      max: 100,
      onChange: (v) => set((p) => ({ ...p, contingency: v === null ? DEFAULT_CONTINGENCY : v / 100 })),
      reset: () => set((p) => ({ ...p, contingency: DEFAULT_CONTINGENCY })),
      changed: contingencyPct !== 20,
    },
    {
      id: "pm",
      label: "PM hours / week",
      help: `Project Lead time charged for every project week. Default ${pmDefault} (${project.clientPm === false ? "no customer PM" : "customer PM provided"}).`,
      value: pmValue,
      def: pmDefault,
      suffix: "hrs",
      max: 60,
      onChange: (v) => setP({ pmOverride: v === null || v === pmDefault ? null : v }),
      reset: () => setP({ pmOverride: null }),
      changed: P.pmOverride !== null,
    },
    {
      id: "testing",
      label: "Internal unit testing %",
      help: "Hours for unit testing, as a share of implementation hours. Customer UAT support sits under Deployments.",
      value: P.testingPct,
      def: DEFAULT_PARAMS.testingPct,
      suffix: "%",
      max: 100,
      onChange: (v) => setP({ testingPct: v ?? DEFAULT_PARAMS.testingPct }),
      reset: () => setP({ testingPct: DEFAULT_PARAMS.testingPct }),
      changed: P.testingPct !== DEFAULT_PARAMS.testingPct,
    },
    {
      id: "impl",
      label: "Implementers",
      help: "Implementation engineers on the project. Each adds weekly delivery capacity and shortens the timeline.",
      value: P.impCount,
      def: 1,
      suffix: "",
      min: 1,
      max: 20,
      onChange: (v) => setP({ impCount: v ?? 1 }),
      reset: () => setP({ impCount: 1 }),
      changed: P.impCount !== 1,
    },
    {
      id: "rate",
      label: "Hourly rate",
      help: mixedRates ? `Using the ${P.rateLocation} rate card (rate varies by role). Enter a rate to override every role.` : `Blended rate for ${project.migration ? "migration" : "standard"} projects.`,
      value: rateValue,
      def: mixedRates ? null : rateDefault,
      placeholder: mixedRates ? "by role" : undefined,
      suffix: `/hr`,
      onChange: (v) => setP({ hourlyRate: v === null || (!mixedRates && v === rateDefault) ? null : v }),
      reset: () => setP({ hourlyRate: null }),
      changed: P.hourlyRate !== null,
    },
    {
      id: "design",
      label: "Design weeks",
      help: `Extra discovery weeks up front (default 0). Each week adds PM hours/week (currently ${pmValue}) plus a flat ${P.designSaHoursPerWeek} hours/week of Solution Architect time.`,
      value: P.designWeeks,
      def: 0,
      suffix: "wks",
      max: 26,
      onChange: (v) => setP({ designWeeks: v ?? 0 }),
      reset: () => setP({ designWeeks: 0 }),
      changed: P.designWeeks !== 0,
    },
  ];

  const changedTiles = tiles.filter((t) => t.changed);
  const offshore = Math.min(P.impCount, P.offshoreImp ?? 0);
  const onshore = P.impCount - offshore;
  const onRate = est.roles.find((r) => r.key === "imp")?.rate ?? 0;
  const offRate = P.roleRates.impo ?? onRate;
  const setRoleRate = (key: "imp" | "impo", v: number | null) =>
    set((p) => {
      const rr = { ...p.params.roleRates };
      if (v === null) delete rr[key];
      else rr[key] = v;
      return { ...p, params: { ...p.params, roleRates: rr } };
    });
  const pl = est.roles.find((r) => r.key === "pl")!;
  const what = [1, 2, 3, 4].map((n) => {
    const e = calculate({ ...project, params: { ...P, impCount: n } });
    return { n, weeks: e.weeks, hours: e.totalHours, cost: e.totalCost, cur: e.currency };
  });

  return (
    <section className="card params">
      <header className="card-head">
        <div>
          <h2>Project parameters</h2>
          <p className="sub">Every value here is editable. Click a box and type to change it; the estimate updates straight away. Values marked Default can be overridden at any time.</p>
        </div>
        <div className="row">
          <div className="seg pace" title="Fast: architect 15 + implementer 30 tech hrs/week each. Medium: 10 + 20.">
            <button type="button" className={P.pace === "fast" ? "on" : ""} onClick={() => setP({ pace: "fast" })}>Fast</button>
            <button type="button" className={P.pace === "medium" ? "on" : ""} onClick={() => setP({ pace: "medium" })}>Medium</button>
          </div>
          {P.pace === null && <span className="needs">Pick a pace</span>}
        </div>
      </header>

      <div className="tiles">
        {tiles.map((t) => (
          <div key={t.id} className={`tile ${t.changed ? "changed" : ""}`}>
            <label htmlFor={`p-${t.id}`}>
              {t.label}
              <span className={`tile-tag ${t.changed ? "edited" : ""}`}>{t.changed ? "Edited" : "Default"}</span>
            </label>
            {t.help && <p>{t.help}</p>}
            <div className="tile-input">
              <input
                id={`p-${t.id}`}
                type="number"
                className={t.changed ? "edited" : ""}
                value={t.value ?? ""}
                placeholder={t.placeholder ?? "0"}
                min={t.min ?? 0}
                max={t.max}
                step={t.step}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw === "") return t.onChange(null);
                  const n = Number(raw);
                  if (Number.isFinite(n)) t.onChange(Math.max(t.min ?? 0, t.max !== undefined ? Math.min(t.max, n) : n));
                }}
              />
              {t.suffix && <span className="unit">{t.suffix}</span>}
              {t.changed && <button type="button" className="linkbtn" onClick={t.reset}>Reset to default</button>}
            </div>
          </div>
        ))}
      </div>

      <div className="mix">
        <h3>Implementers: onshore and offshore</h3>
        <p className="hint">Split the implementers between an onshore and an offshore team, each with its own hourly rate. The implementer hours are shared by headcount. The offshore rate matches onshore until you change it.</p>
        <div className="mix-grid">
          <div className="mix-col">
            <strong>Onshore</strong>
            <label className="field">
              <span className="field-label">Implementers</span>
              <NumInput value={onshore} min={offshore > 0 ? 0 : 1} max={20} width={96} onChange={(v) => setP({ impCount: Math.max(1, (v ?? 0) + offshore) })} />
            </label>
            <label className="field">
              <span className="field-label">Hourly rate ({est.currency})</span>
              <NumInput value={onRate} width={110} onChange={(v) => setRoleRate("imp", v)} />
            </label>
          </div>
          <div className="mix-col">
            <strong>Offshore</strong>
            <label className="field">
              <span className="field-label">Implementers</span>
              <NumInput value={offshore} min={0} max={20} width={96} onChange={(v) => setP({ offshoreImp: v ?? 0, impCount: Math.max(1, onshore + (v ?? 0)) })} />
            </label>
            <label className="field">
              <span className="field-label">Hourly rate ({est.currency})</span>
              <NumInput value={offRate} width={110} onChange={(v) => setRoleRate("impo", v)} />
              {P.roleRates.impo === undefined && <span className="hint">Same as onshore. Enter the offshore rate.</span>}
            </label>
          </div>
        </div>
      </div>

      <div className="effect">
        <span><strong>{est.weeks}</strong> weeks</span>
        <span><strong>{num(est.totalHours)}</strong> hours</span>
        <span>Project Lead <strong>{pl.perWeek}</strong> hrs/wk x {pl.weeks} wks</span>
        <span className="effect-cost">{money(est.totalCost, est.currency)}</span>
      </div>

      {changedTiles.length > 0 && (
        <div className="differs">
          <strong>Adjusted from defaults:</strong>{" "}
          {changedTiles.map((t) => `${t.label} ${t.value ?? "-"}${t.suffix === "%" ? "%" : t.suffix ? ` ${t.suffix}` : ""} (default ${t.def ?? "by role"})`).join(" - ")}
          <button type="button" className="linkbtn" onClick={() => { tiles.forEach((t) => t.reset()); }}>Reset all</button>
        </div>
      )}

      <details className="adv">
        <summary>Compare implementer counts</summary>
        {P.pace === null ? (
          <p className="hint">Choose a pace first.</p>
        ) : (
          <table className="tbl what">
            <thead><tr><th>Implementers</th><th className="r">Duration</th><th className="r">Total hours</th><th className="r">Total cost</th></tr></thead>
            <tbody>
              {what.map((w) => (
                <tr key={w.n} className={w.n === P.impCount ? "cur" : ""} onClick={() => setP({ impCount: w.n })}>
                  <td>{w.n}{w.n === P.impCount ? " (selected)" : ""}</td>
                  <td className="r">{w.weeks} wks</td>
                  <td className="r">{num(w.hours)}</td>
                  <td className="r">{money(w.cost, w.cur)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </details>

      <label className="notes-field">
        <span className="field-label">Notes</span>
        <textarea
          rows={3}
          value={project.paramNotes}
          onChange={(e) => set((p) => ({ ...p, paramNotes: e.target.value }))}
          placeholder="Notes for this scope"
        />
      </label>
    </section>
  );
}
