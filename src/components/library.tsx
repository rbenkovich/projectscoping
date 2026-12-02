import { useMemo, useState } from "react";
import type { Connector } from "../data/connectors";
import { addConnector, deleteConnector, hasEdits, resetAllEdits, resetConnector, updateConnector, useConnectors } from "../lib/connectorstore";
import { Card } from "./controls";

const TIERS = ["-", "Low", "Med", "High", "Multi"];

const COLS: { key: "s" | "p" | "c" | "w" | "l" | "a"; label: string; title: string }[] = [
  { key: "s", label: "Source", title: "Connectivity (source) complexity" },
  { key: "p", label: "Provisioning", title: "Account provisioning complexity" },
  { key: "c", label: "Certs", title: "Access certification complexity" },
  { key: "w", label: "Password", title: "Password management complexity" },
  { key: "l", label: "LCM", title: "Lifecycle management complexity" },
  { key: "a", label: "Access Req", title: "Access request complexity" },
];

type Fields = Omit<Connector, "name" | "custom" | "edited">;

const BLANK: Fields = { s: 1, p: 1, c: 1, w: 1, l: 1, a: 1, lic: false, va: false, mig: null };

function Tier({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  return (
    <select className="tier" value={value} aria-label={label} onChange={(e) => onChange(Number(e.target.value))}>
      {TIERS.map((t, i) => <option key={t} value={i}>{t}</option>)}
    </select>
  );
}

function Mig({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  return (
    <input
      className="mig"
      type="number"
      min={0}
      placeholder="-"
      aria-label="Migration score"
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value === "" ? null : Math.max(0, Number(e.target.value)))}
    />
  );
}

export function LibraryView({ onClose }: { onClose: () => void }) {
  const connectors = useConnectors();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "custom" | "edited">("all");
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<Fields & { name: string }>({ name: "", ...BLANK });
  const [error, setError] = useState("");

  const list = useMemo(
    () =>
      connectors.filter(
        (c) => c.name.toLowerCase().includes(q.toLowerCase()) && (filter === "all" || (filter === "custom" ? c.custom : c.edited)),
      ),
    [connectors, q, filter],
  );
  const customN = connectors.filter((c) => c.custom).length;
  const editedN = connectors.filter((c) => c.edited).length;

  const submit = () => {
    const { name, ...rest } = draft;
    const err = addConnector({ name, ...rest });
    if (err) return setError(err);
    setError("");
    setAdding(false);
    setDraft({ name: "", ...BLANK });
    setQ(name.trim());
    setFilter("all");
  };

  const resetAll = () => {
    if (window.confirm("Put every built-in connector back to its original values? Custom connectors are kept.")) resetAllEdits();
  };

  const row = (c: Connector) => (
    <tr key={c.name} className={c.custom ? "lib-custom" : c.edited ? "lib-edited" : ""}>
      <td>
        <span className="lib-name">{c.name}</span>
        {c.custom && <span className="chip-on">Custom</span>}
        {c.edited && <span className="chip-on edited">Edited</span>}
      </td>
      {COLS.map((k) => (
        <td key={k.key}><Tier value={c[k.key]} label={`${c.name} ${k.title}`} onChange={(v) => updateConnector(c.name, { [k.key]: v })} /></td>
      ))}
      <td><input type="checkbox" aria-label={`${c.name} requires a license`} checked={c.lic} onChange={(e) => updateConnector(c.name, { lic: e.target.checked })} /></td>
      <td><input type="checkbox" aria-label={`${c.name} may need a Virtual Appliance`} checked={c.va} onChange={(e) => updateConnector(c.name, { va: e.target.checked })} /></td>
      <td><Mig value={c.mig} onChange={(v) => updateConnector(c.name, { mig: v })} /></td>
      <td className="lib-actions">
        {c.edited && <button className="link-btn" onClick={() => resetConnector(c.name)}>Reset</button>}
        {c.custom && (
          <button className="link-btn danger" onClick={() => window.confirm(`Delete the custom connector "${c.name}"? Scopes that use it will ask for a connector type again.`) && deleteConnector(c.name)}>Delete</button>
        )}
      </td>
    </tr>
  );

  return (
    <Card
      title="Connector library"
      subtitle="Complexity levels that drive the hours for each connector. Change any value and every estimate updates straight away. Edits are saved in this browser."
      aside={<button className="btn primary" onClick={onClose}>Back to scoping</button>}
    >
      <div className="lib-toolbar">
        <input className="search" placeholder="Search connectors" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="seg" role="group" aria-label="Filter connectors">
          <button className={filter === "all" ? "on" : ""} onClick={() => setFilter("all")}>All ({connectors.length})</button>
          <button className={filter === "custom" ? "on" : ""} onClick={() => setFilter("custom")}>Custom ({customN})</button>
          <button className={filter === "edited" ? "on" : ""} onClick={() => setFilter("edited")}>Edited ({editedN})</button>
        </div>
        <button className="btn" onClick={() => setAdding((a) => !a)}>{adding ? "Cancel" : "+ Add connector"}</button>
        <button className="btn" disabled={!hasEdits()} onClick={resetAll}>Reset edits</button>
      </div>

      {adding && (
        <div className="lib-add">
          <h3>New connector</h3>
          <div className="lib-add-grid">
            <label className="lib-add-name">
              <span className="field-label">Name</span>
              <input autoFocus value={draft.name} placeholder="e.g. Acme HR (REST)" onChange={(e) => setDraft({ ...draft, name: e.target.value })} onKeyDown={(e) => e.key === "Enter" && submit()} />
            </label>
            {COLS.map((k) => (
              <label key={k.key}>
                <span className="field-label" title={k.title}>{k.label}</span>
                <Tier value={draft[k.key]} label={k.title} onChange={(v) => setDraft({ ...draft, [k.key]: v })} />
              </label>
            ))}
            <label>
              <span className="field-label">Migration score</span>
              <Mig value={draft.mig} onChange={(v) => setDraft({ ...draft, mig: v })} />
            </label>
            <label className="check"><input type="checkbox" checked={draft.lic} onChange={(e) => setDraft({ ...draft, lic: e.target.checked })} /><span>Needs a license</span></label>
            <label className="check"><input type="checkbox" checked={draft.va} onChange={(e) => setDraft({ ...draft, va: e.target.checked })} /><span>May need a Virtual Appliance</span></label>
          </div>
          {error && <p className="needs">{error}</p>}
          <div className="row"><button className="btn primary" onClick={submit}>Add to library</button></div>
          <p className="hint">Use "-" when a connector does not support a capability. Once added, the connector appears in the connector list on the Applications tab. The name cannot be changed later, because scopes refer to it by name.</p>
        </div>
      )}

      <div className="tscroll">
        <table className="tbl lib">
          <thead>
            <tr>
              <th>Connector</th>
              {COLS.map((k) => <th key={k.key} title={k.title}>{k.label}</th>)}
              <th>License</th><th>VA?</th><th title="Score used for the IdentityIQ migration (phase 0) assessment">Migration</th><th />
            </tr>
          </thead>
          <tbody>
            {list.map(row)}
            {list.length === 0 && <tr><td colSpan={11} className="empty small">No connectors match.</td></tr>}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
