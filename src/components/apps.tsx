import { CONNECTORS } from "../data/connectors";
import { newApp } from "../lib/defaults";
import { MAX_APP_LINES, appComplexity } from "../lib/engine";
import { WRITE_TYPES, type AppLine, type Project } from "../lib/model";
import { Card, Field, NumInput } from "./controls";

const FLAGS: { key: keyof AppLine; label: string; title: string }[] = [
  { key: "auth", label: "Authoritative", title: "Authoritative source (identity data origin)" },
  { key: "certs", label: "Certs", title: "Access certifications" },
  { key: "pwd", label: "Pwd Mgmt", title: "Password management" },
  { key: "lcm", label: "Auto LCM", title: "Automated lifecycle management / provisioning" },
  { key: "ar", label: "Access Req", title: "Access request" },
  { key: "sod", label: "SOD", title: "Separation of duties" },
];

const TIER = ["", "Low", "Med", "High", "Multi"];

function Badge({ label, v }: { label: string; v: number }) {
  if (!v) return null;
  return (
    <span className={`badge-c c${v}`} title={`${label} complexity`}>
      {label} {TIER[v] ?? v}
    </span>
  );
}

export function AppsStep({ project, set, compact = false }: { project: Project; set: (fn: (p: Project) => Project) => void; compact?: boolean }) {
  const update = (id: string, patch: Partial<AppLine>) =>
    set((p) => ({ ...p, apps: p.apps.map((a) => (a.id === id ? { ...a, ...patch } : a)) }));
  const add = (patch: Partial<AppLine> = {}) => set((p) => ({ ...p, apps: [...p.apps, newApp(patch)] }));
  const remove = (id: string) => set((p) => ({ ...p, apps: p.apps.filter((a) => a.id !== id) }));
  const dup = (a: AppLine) =>
    set((p) => {
      const { id: _id, ...rest } = a;
      return { ...p, apps: p.apps.flatMap((x) => (x.id === a.id ? [x, newApp({ ...rest, qty: 1 })] : [x])) };
    });

  return (
    <Card
      title={compact ? "Applications and what they do" : "Application details"}
      subtitle={compact ? "Add each application or system, its connector type and the functionality it provides. Complexity and hours come from the connector library." : "Names for the SOW table, extra flags and patterned connectors. Complexity and hours come from the connector library."}
      aside={
        <div className="row">
          <button className="btn" onClick={() => add({ auth: true })}>+ Authoritative source</button>
          <button className="btn primary" onClick={() => add()}>+ Application</button>
        </div>
      }
    >
      <datalist id="connectors">{CONNECTORS.map((c) => <option key={c.name} value={c.name} />)}</datalist>
      {project.apps.length === 0 && <div className="empty">No applications yet. Add one above, or drop documents and add what the Studio finds.</div>}
      <div className="apps">
        {project.apps.map((a, i) => {
          const cx = appComplexity(a);
          const unknown = a.qty > 0 && (!a.type || !cx);
          return (
            <div className={`app ${a.qty === 0 ? "dim" : ""}`} key={a.id}>
              <div className="app-top">
                <span className="num">{i + 1}</span>
                <div className={`grid-app ${compact ? "compact" : ""}`}>
                  <Field label="Qty">
                    <NumInput value={a.qty} onChange={(v) => update(a.id, { qty: v ?? 0 })} width={80} />
                  </Field>
                  {!compact && (
                    <Field label="Name (for the SOW table)">
                      <input value={a.name} placeholder="e.g. Workday - Employees" onChange={(e) => update(a.id, { name: e.target.value })} />
                    </Field>
                  )}
                  <Field label="Connector type">
                    <input list="connectors" className={unknown ? "invalid" : ""} value={a.type} placeholder="Start typing to search 148 connectors" onChange={(e) => update(a.id, { type: e.target.value })} />
                  </Field>
                  <Field label="Write type">
                    <select value={a.write} onChange={(e) => update(a.id, { write: e.target.value as AppLine["write"] })} title={WRITE_TYPES.find((w) => w.value === a.write)?.help}>
                      {WRITE_TYPES.map((w) => <option key={w.value} value={w.value}>{w.label} - {w.help}</option>)}
                    </select>
                  </Field>
                </div>
                <div className="app-actions">
                  <button className="icon-btn" title="Duplicate" onClick={() => dup(a)}>+</button>
                  <button className="icon-btn" title="Remove" onClick={() => remove(a.id)}>x</button>
                </div>
              </div>
              <div className="app-bottom">
                <div className="flags">
                  {FLAGS.map((f) => (
                    <button key={f.key} type="button" title={f.title} className={`flag ${a[f.key] ? "on" : ""}`} onClick={() => {
                      const on = !a[f.key];
                      const provisions = on && (f.key === "pwd" || f.key === "lcm" || f.key === "ar") && a.write === "NA";
                      update(a.id, { [f.key]: on, ...(compact && provisions ? { write: "Auto" } : {}) } as Partial<AppLine>);
                    }}>
                      {f.label}
                    </button>
                  ))}
                  {!compact && <span className="sep" />}
                  {!compact && <button type="button" className={`flag subtle ${a.authSource ? "on" : ""}`} title="Authentication source (shown in documents only, no hours)" onClick={() => update(a.id, { authSource: !a.authSource })}>
                    Authentication src
                  </button>}
                  {!compact && <button type="button" className={`flag subtle ${a.preImpl ? "on" : ""}`} title="Already implemented: adds features to an existing source without foundation hours" onClick={() => update(a.id, { preImpl: !a.preImpl })}>
                    Pre-implemented
                  </button>}
                  {!compact && <button type="button" className={`flag subtle ${a.prevWS ? "on" : ""}`} title="Previously Services-built WebServices connector: reduces complexity" onClick={() => update(a.id, { prevWS: !a.prevWS })}>
                    Prior WS build
                  </button>}
                </div>
                {cx && (
                  <div className="badges">
                    <Badge label="Source" v={cx.source} />
                    {a.write !== "NA" && <Badge label="Prov" v={cx.prov} />}
                    {a.certs && <Badge label="Cert" v={cx.cert} />}
                    {a.pwd && <Badge label="Pwd" v={cx.pwd} />}
                    {a.lcm && <Badge label="LCM" v={cx.lcm} />}
                    {a.ar && <Badge label="AR" v={cx.ar} />}
                    {cx.lic && <span className="badge-c lic" title="Connector requires a license">Licensed</span>}
                    {cx.va && <span className="badge-c va" title="Connector may require a Virtual Appliance">VA?</span>}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {project.apps.length > MAX_APP_LINES && <p className="needs">The worksheet supports up to {MAX_APP_LINES} lines. Enter repeated apps of the same type as a quantity instead.</p>}
      {compact ? (
        <p className="hint">Choosing Password Mgmt, Auto LCM or Access Req sets the write type to Auto. You can change it under Refine.</p>
      ) : (
      <p className="hint">
        Patterned connectors: for many apps of the same type that reuse work, enter one line with quantity 1 and all use cases, then a second line with the remaining quantity and no use cases.
        An application can differ by feature (Active Directory is often Low for connectivity but High for LCM) - those complexities come from the connector library.
      </p>
      )}
    </Card>
  );
}
