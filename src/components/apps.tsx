import { useState, type ReactNode } from "react";
import { useConnectors } from "../lib/connectorstore";
import { newApp } from "../lib/defaults";
import { MAX_APP_LINES, PROFILE_HOURS, PROFILE_LIFECYCLE_EVENTS, PROFILE_MAPPING_SETS, appComplexity } from "../lib/engine";
import { WRITE_TYPES, type AppLine, type Project } from "../lib/model";
import { AUTH_SOURCE_GROUPS, AUTH_SOURCE_OTHER, isKnownAuthSource } from "../data/authsources";
import { AUTH_CONFIG_HOURS } from "../lib/engine";
import { Field, NumInput } from "./controls";

const FLAGS: { key: keyof AppLine; label: string; title: string }[] = [
  { key: "auth", label: "Authoritative", title: "Authoritative source (identity data origin)" },
  { key: "certs", label: "Certs", title: "Access certifications" },
  { key: "pwd", label: "Pwd Mgmt", title: "Password management" },
  { key: "lcm", label: "Auto LCM", title: "Automated lifecycle management / provisioning" },
  { key: "ar", label: "Access Req", title: "Access request" },
  { key: "sod", label: "SOD", title: "Separation of duties" },
];

const MATRIX: { key: keyof AppLine; label: string; title: string }[] = [
  { key: "certs", label: "Cert", title: "Access certifications" },
  { key: "pwd", label: "Pwd", title: "Password management" },
  { key: "lcm", label: "LCM", title: "Automated lifecycle management / provisioning" },
  { key: "ar", label: "Req", title: "Access request" },
  { key: "sod", label: "SOD", title: "Separation of duties" },
];

const EXTRA_FLAGS: { key: keyof AppLine; label: string; title: string }[] = [
  { key: "preImpl", label: "Pre-implemented", title: "Already implemented: adds features to an existing source without foundation hours" },
  { key: "prevWS", label: "Prior WS build", title: "Previously Services-built WebServices connector: reduces complexity" },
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
  const connectors = useConnectors();
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggleOpen = (id: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const add = (patch: Partial<AppLine> = {}) => set((p) => ({ ...p, apps: [...p.apps, newApp({ ...p.appDefaults, ...patch })] }));

  const globals = compact ? FLAGS : [...FLAGS, ...EXTRA_FLAGS];
  const live = project.apps;
  const state = (key: keyof AppLine): "all" | "some" | "none" => {
    if (live.length === 0) return project.appDefaults?.[key] ? "all" : "none";
    const n = live.filter((a) => a[key]).length;
    return n === 0 ? "none" : n === live.length ? "all" : "some";
  };
  const setAll = (key: keyof AppLine) => {
    const on = state(key) !== "all";
    set((p) => ({
      ...p,
      appDefaults: key === "auth" ? p.appDefaults : { ...p.appDefaults, [key]: on },
      apps: p.apps.map((a) => {
        const provisions = on && (key === "pwd" || key === "lcm" || key === "ar") && a.write === "NA";
        return { ...a, [key]: on, ...(compact && provisions ? { write: "Auto" as const } : {}) };
      }),
    }));
  };
  const writeValues = new Set(live.map((a) => a.write));
  const allWrite = writeValues.size === 1 ? [...writeValues][0] : live.length === 0 ? (project.appDefaults?.write ?? "NA") : "";
  const setAllWrite = (w: AppLine["write"]) => set((p) => ({ ...p, appDefaults: { ...p.appDefaults, write: w }, apps: p.apps.map((a) => ({ ...a, write: w })) }));
  const remove = (id: string) => set((p) => ({ ...p, apps: p.apps.filter((a) => a.id !== id) }));
  const dup = (a: AppLine) =>
    set((p) => {
      const { id: _id, ...rest } = a;
      return { ...p, apps: p.apps.flatMap((x) => (x.id === a.id ? [x, newApp({ ...rest, qty: 1 })] : [x])) };
    });

  const sources = project.apps.filter((a) => a.auth);
  const targets = project.apps.filter((a) => !a.auth);

  const authName = project.authSourceName ?? "";
  const authOther = authName !== "" && !isKnownAuthSource(authName);
  const [otherOpen, setOtherOpen] = useState(false);
  const authSelect = authOther || otherOpen ? AUTH_SOURCE_OTHER : authName;
  const chooseAuth = (v: string) => {
    if (v === AUTH_SOURCE_OTHER) {
      setOtherOpen(true);
      set((p) => ({ ...p, authSourceName: isKnownAuthSource(p.authSourceName ?? "") || !p.authSourceName ? "Other authentication source" : p.authSourceName }));
      return;
    }
    setOtherOpen(false);
    set((p) => ({ ...p, authSourceName: v || null }));
  };

  const toggleFlag = (a: AppLine, key: keyof AppLine) => {
    const next = !a[key];
    const provisions = next && (key === "pwd" || key === "lcm" || key === "ar") && a.write === "NA";
    update(a.id, { [key]: next, ...(compact && provisions ? { write: "Auto" } : {}) } as Partial<AppLine>);
  };
  const noteFlags = EXTRA_FLAGS;

  const renderApp = (a: AppLine, n: number) => {
    const cx = appComplexity(a);
    const unknown = a.qty > 0 && (!a.type || !cx);
    const isOpen = open.has(a.id);
    const notes = compact ? [] : noteFlags.filter((f) => a[f.key]);
    return (
      <div className={`app ${a.qty === 0 ? "dim" : ""}`} key={a.id}>
        <div className={`app-row ${compact ? "compact" : ""}`}>
          <span className="num">{n}</span>
          <NumInput value={a.qty} onChange={(v) => update(a.id, { qty: v ?? 0 })} width={56} />
          <input value={a.name} aria-label="Application name" placeholder="Application name" onChange={(e) => update(a.id, { name: e.target.value })} />
          <input list="connectors" className={unknown ? "invalid" : ""} value={a.type} placeholder="Connector type (start typing)" onChange={(e) => update(a.id, { type: e.target.value })} />
          <select value={a.write} onChange={(e) => update(a.id, { write: e.target.value as AppLine["write"] })} title={WRITE_TYPES.find((w) => w.value === a.write)?.help}>
            {WRITE_TYPES.map((w) => <option key={w.value} value={w.value} title={w.help}>{w.label}</option>)}
          </select>
          <div className="flag-grid" role="group" aria-label="Options for this application">
            {MATRIX.map((f) => (
              <button
                key={f.key}
                type="button"
                role="checkbox"
                aria-checked={!!a[f.key]}
                aria-label={f.title}
                title={f.key === "lcm" && !a.lcm && a.ar ? "LCM is off, but Access Req is on, so this application is still priced as lifecycle management" : f.title}
                className={`dcell ${a[f.key] ? "on" : ""} ${f.key === "lcm" && !a.lcm && a.ar ? "implied" : ""}`}
                onClick={() => toggleFlag(a, f.key)}
              >
                <span className="dot">{a[f.key] ? "\u2713" : ""}</span>
                <span className="dlabel">{f.label}</span>
              </button>
            ))}
          </div>
          <div className="app-actions">
            <button type="button" className="link-btn" onClick={() => toggleOpen(a.id)}>{isOpen ? "Done" : "Edit"}</button>
            <button className="icon-btn" title="Duplicate" onClick={() => dup(a)}>+</button>
            <button className="icon-btn" title="Remove" onClick={() => remove(a.id)}>x</button>
          </div>
        </div>
        {a.auth && (
          <div className="profile-row">
            <div className="profile-line">
              <button
                type="button"
                role="switch"
                aria-checked={(a.profiles ?? 1) > 1}
                className={`flag ${(a.profiles ?? 1) > 1 ? "on" : ""}`}
                onClick={() => update(a.id, { profiles: (a.profiles ?? 1) > 1 ? undefined : 2 })}
              >
                More than one identity profile
              </button>
              {(a.profiles ?? 1) > 1 ? (
                <span className="assume-ctl" role="group" aria-label="Number of identity profiles">
                  <button type="button" className="btn small" aria-label="Fewer profiles" disabled={(a.profiles ?? 2) <= 2} onClick={() => update(a.id, { profiles: Math.max(2, (a.profiles ?? 2) - 1) })}>-</button>
                  <span className="assume-val">{a.profiles} profiles</span>
                  <button type="button" className="btn small" aria-label="More profiles" onClick={() => update(a.id, { profiles: (a.profiles ?? 2) + 1 })}>+</button>
                </span>
              ) : (
                <span className="hint">For example staff and contractors.</span>
              )}
            </div>
            {(a.profiles ?? 1) > 1 && (
              <p className="profile-note">
                Each extra profile adds {PROFILE_HOURS} setup hours. With lifecycle management it also adds {PROFILE_LIFECYCLE_EVENTS} lifecycle events and {PROFILE_MAPPING_SETS} identity attribute mapping set. See Refine Assumptions.
              </p>
            )}
          </div>
        )}
        {a.qty === 0 && (a.parkedQty ?? 0) > 0 && (
          <div className="row-notes"><span className="deferred-tag" title="Moved out of the plan by the What-If simulator. Undo or reset it on the What-If tab.">Deferred to Phase 2 (was {a.parkedQty})</span></div>
        )}
        {notes.length > 0 && !isOpen && (
          <div className="row-notes">{notes.map((f) => <span key={f.key} className="chip-on subtle" title={f.title}>{f.label}</span>)}</div>
        )}
        {isOpen && (
          <div className="app-bottom">
            <div className="flags">
              {FLAGS.map((f) => (
                <button key={f.key} type="button" title={f.title} className={`flag ${a[f.key] ? "on" : ""}`} onClick={() => toggleFlag(a, f.key)}>
                  {f.label}
                </button>
              ))}
              {!compact && <span className="sep" />}
              {!compact && EXTRA_FLAGS.map((f) => (
                <button key={f.key} type="button" className={`flag subtle ${a[f.key] ? "on" : ""}`} title={f.title} onClick={() => update(a.id, { [f.key]: !a[f.key] } as Partial<AppLine>)}>
                  {f.label}
                </button>
              ))}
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
        )}
      </div>
    );
  };

  const group = (title: string, hint: string, list: AppLine[], addLabel: string, onAdd: () => void, required = false, extra?: ReactNode) => (
    <section className="card app-card">
      <header className="card-head">
        <div>
          <h2>{title}{required && <span className="req-tag">Required</span>}</h2>
          <p className="sub">{hint}</p>
        </div>
        <button className={`btn ${list.length === 0 ? "primary" : ""}`} onClick={onAdd}>{addLabel}</button>
      </header>
      {required && !list.some((a) => a.qty > 0) && <p className="needs" role="alert">At least one authoritative source is required. Add one with a quantity of 1 or more.</p>}
      {extra}
      {(() => {
        const implied = list.filter((a) => a.qty > 0 && !a.lcm && a.ar);
        return implied.length > 0 && (
          <p className="hint-bar" role="note">
            {implied.length === 1 ? `${implied[0].name || "One application"} has` : `${implied.length} applications have`} LCM off but Access Req on, so {implied.length === 1 ? "it is" : "they are"} still priced as lifecycle management (the worksheet counts an application there when LCM or Access Req is selected). Turn Access Req off as well to remove the lifecycle price.
          </p>
        );
      })()}
      {list.length === 0 ? <div className="empty small">None yet.</div> : <div className="apps"><div className={`app-head ${compact ? "compact" : ""}`}><span /><span>Qty</span><span>Name</span><span>Connector</span><span>Write type</span><span className="opt-head">{MATRIX.map((f) => <span key={f.key} title={f.title}>{f.label}</span>)}</span><span /></div>{list.map((a, i) => renderApp(a, i + 1))}</div>}
    </section>
  );

  return (
    <>
      <datalist id="connectors">{connectors.map((c) => <option key={c.name} value={c.name} />)}</datalist>
      <section className="card app-card global-card">
    <div className="global-bar">
      <div className="global-head">
        <div>
          <h3>Settings for all applications</h3>
          <span className="hint">Click an option to turn it on or off for every application at once. New applications start with these settings. Fine-tune any single application below with Edit options.</span>
        </div>
        <label className="global-write">
          <span>Write type</span>
          <select value={allWrite} onChange={(e) => setAllWrite(e.target.value as AppLine["write"])}>
            {allWrite === "" && <option value="" disabled>Mixed</option>}
            {WRITE_TYPES.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
          </select>
        </label>
      </div>
      <div className="flags">
        {globals.map((f) => {
          const st = state(f.key);
          return (
            <button key={f.key} type="button" title={`${f.title}. ${st === "some" ? "Set on some applications." : ""}`} className={`flag ${st === "all" ? "on" : st === "some" ? "partial" : ""}`} onClick={() => setAll(f.key)}>
              {f.label}{st === "some" ? " (some)" : ""}
            </button>
          );
        })}
      </div>
    </div>
      </section>
      {group("Authoritative sources", "Where identity data originates, such as HR systems or directories.", sources, "+ Authoritative source", () => add({ auth: true }), true, project.apps.length === 0 ? <div className="empty">Nothing scoped yet. Add an authoritative source or application below, or drop documents and add what the Studio finds.</div> : undefined)}
    <section className="card app-card auth-source">
        <header className="card-head">
          <div>
            <h2>Authentication source</h2>
            <p className="sub">Where users sign in. Choose one. Adds {AUTH_CONFIG_HOURS} hours of configuration.</p>
          </div>
          <select value={authSelect} aria-label="Authentication source" onChange={(e) => chooseAuth(e.target.value)}>
            <option value="">None selected</option>
            {AUTH_SOURCE_GROUPS.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.options.map((o) => <option key={o} value={o}>{o}</option>)}
              </optgroup>
            ))}
            <option value={AUTH_SOURCE_OTHER}>Other...</option>
          </select>
        </header>
        {authSelect === AUTH_SOURCE_OTHER && (
          <input
            className="auth-other"
            aria-label="Authentication source name"
            placeholder="Name of the system people sign in with"
            value={authName === "Other authentication source" ? "" : authName}
            onChange={(e) => set((p) => ({ ...p, authSourceName: e.target.value.trim() ? e.target.value : "Other authentication source" }))}
          />
        )}
      </section>
      {group(compact ? "Applications and what they do" : "Applications", "Target applications and systems that identities are provisioned to or governed in.", targets, "+ Application", () => add())}
      {project.apps.length > MAX_APP_LINES && <p className="needs">The worksheet supports up to {MAX_APP_LINES} lines. Enter repeated apps of the same type as a quantity instead.</p>}
      {!compact && (
      <p className="hint">
        Patterned connectors: for many apps of the same type that reuse work, enter one line with quantity 1 and all use cases, then a second line with the remaining quantity and no use cases.
        An application can differ by feature (Active Directory is often Low for connectivity but High for LCM) - those complexities come from the connector library.
      </p>
      )}
    </>
  );
}
