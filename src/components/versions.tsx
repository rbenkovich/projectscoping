import { useMemo, useState } from "react";
import { calculate } from "../lib/engine";
import { money, num } from "../lib/format";
import type { Project } from "../lib/model";
import { renameVersion, type Version } from "../lib/versions";

interface Props {
  scopeId: string;
  versions: Version[];
  current: Project;
  unsaved: boolean;
  onSave: (note: string) => void;
  onRestore: (v: Version) => void;
  onDelete: (v: Version) => void;
  onRenamed: () => void;
  onClose: () => void;
}

const when = (t: number) => new Date(t).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

function Row({ v, scopeId, onRestore, onDelete, onRenamed }: { v: Version; scopeId: string; onRestore: (v: Version) => void; onDelete: (v: Version) => void; onRenamed: () => void }) {
  const est = useMemo(() => calculate(v.project), [v]);
  const [confirm, setConfirm] = useState(false);
  const [note, setNote] = useState(v.note);
  const apps = v.project.apps.reduce((n, a) => n + (a.qty > 0 ? a.qty : 0), 0);
  return (
    <li className="ver-row">
      <div className="ver-main">
        <div className="ver-head">
          <strong>Version {v.n}</strong>
          <span className="hint">{when(v.savedAt)}</span>
          {v.auto && <span className="chip-on edited">Automatic</span>}
        </div>
        <input
          className="ver-note"
          aria-label={`Note for version ${v.n}`}
          placeholder="Add a note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => note.trim() !== v.note && (renameVersion(scopeId, v.id, note), onRenamed())}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
        <div className="ver-stats">
          {apps} application{apps === 1 ? "" : "s"} · {num(est.totalHours)} hrs · {est.weeks} wks · {money(est.totalCost, est.currency)}
        </div>
      </div>
      <div className="ver-actions">
        {confirm ? (
          <>
            <button className="btn small primary" onClick={() => onRestore(v)}>Yes, restore</button>
            <button className="btn small" onClick={() => setConfirm(false)}>Cancel</button>
          </>
        ) : (
          <>
            <button className="btn small" onClick={() => setConfirm(true)}>Restore</button>
            <button className="link-btn danger" onClick={() => window.confirm(`Delete version ${v.n}?`) && onDelete(v)}>Delete</button>
          </>
        )}
      </div>
    </li>
  );
}

export function VersionsDialog({ scopeId, versions, current, unsaved, onSave, onRestore, onDelete, onRenamed, onClose }: Props) {
  const [note, setNote] = useState("");
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal versions" role="dialog" aria-modal="true" aria-labelledby="ver-title" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <h2 id="ver-title">Versions of {current.title.trim() || current.customerName.trim() || "this scope"}</h2>
        <p className="hint">Each saved version is a snapshot of the whole scope. Restore one to go back to it. Your logo and colour are kept.</p>
        <div className="ver-new">
          <input value={note} placeholder="Note for this version (optional)" onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (onSave(note), setNote(""))} />
          <button className="btn primary" onClick={() => { onSave(note); setNote(""); }}>{unsaved ? "Save new version" : "Save version"}</button>
        </div>
        {versions.length === 0 ? (
          <p className="empty small">No saved versions yet. Press Save to keep a snapshot you can come back to.</p>
        ) : (
          <ul className="ver-list">
            {versions.map((v) => (
              <Row key={v.id} v={v} scopeId={scopeId} onRestore={onRestore} onDelete={onDelete} onRenamed={onRenamed} />
            ))}
          </ul>
        )}
        <div className="row confirm-actions"><button className="btn" onClick={onClose}>Close</button></div>
      </div>
    </div>
  );
}
