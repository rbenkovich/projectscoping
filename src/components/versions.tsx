import { useMemo, useState } from "react";
import { calculate } from "../lib/engine";
import { money, num } from "../lib/format";
import type { Project } from "../lib/model";
import { addVersionComment, authorOrDefault, getAuthor, initials, publishedOf, renameVersion, setAuthor, type Version } from "../lib/versions";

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

function Avatar({ name }: { name: string }) {
  return <span className="avatar" aria-hidden>{initials(name)}</span>;
}

function Row({ v, latest, open, onToggle, scopeId, onRestore, onDelete, onRenamed }: { v: Version; latest: boolean; open: boolean; onToggle: () => void; scopeId: string; onRestore: (v: Version) => void; onDelete: (v: Version) => void; onRenamed: () => void }) {
  const est = useMemo(() => calculate(v.project), [v]);
  const [confirm, setConfirm] = useState(false);
  const [note, setNote] = useState(v.note);
  const [adding, setAdding] = useState(false);
  const [comment, setComment] = useState("");
  const apps = v.project.apps.reduce((n, a) => n + (a.qty > 0 ? a.qty : 0), 0);
  const by = v.author || "Unknown";
  const price = money(est.totalCost, est.currency);
  const addComment = () => {
    if (comment.trim()) addVersionComment(scopeId, v.id, comment);
    setComment("");
    setAdding(false);
    onRenamed();
  };
  return (
    <li className={`ver-row ${v.published ? "is-published" : ""} ${open ? "open" : ""}`}>
      <span className={`ver-dot ${latest ? "latest" : ""}`} aria-hidden />
      <div className="ver-main">
        <button className="ver-head" onClick={onToggle} aria-expanded={open}>
          <span className="ver-caret" aria-hidden>{open ? "▾" : "▸"}</span>
          <strong>Version {v.n}</strong>
          {latest && <span className="chip-on ver-chip">Latest</span>}
          {v.published && <span className="chip-on ver-chip pub">Published</span>}
          {v.auto && <span className="chip-on edited">Automatic</span>}
          <span className="ver-price">{price}</span>
        </button>
        {!open && (
          <div className="ver-sub">
            {by} · {when(v.savedAt)}{v.note ? ` · ${v.note}` : ""}
          </div>
        )}
        {open && (
          <div className="ver-body">
            <div className="ver-by"><Avatar name={by} /><span>Saved by <strong>{by}</strong> on {when(v.savedAt)}</span></div>
            {v.published && <div className="ver-publine">Published by <strong>{v.published.by}</strong> on {when(v.published.at)}</div>}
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
              <span className="pill">{apps} app{apps === 1 ? "" : "s"}</span>
              <span className="pill">{num(est.totalHours)} hrs</span>
              <span className="pill">{est.weeks} wks</span>
              <span className="pill blue">{price}</span>
            </div>
            {(v.comments ?? []).map((c) => (
              <div className="ver-comment" key={c.id}>
                <Avatar name={c.by} />
                <div><strong>{c.by}</strong> <span className="hint">{when(c.at)}</span><div>{c.text}</div></div>
              </div>
            ))}
            <div className="ver-foot">
              {adding ? (
                <span className="ver-add">
                  <input autoFocus value={comment} placeholder="Add a note" onChange={(e) => setComment(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addComment(); if (e.key === "Escape") setAdding(false); }} />
                  <button className="btn small primary" onClick={addComment}>Add</button>
                </span>
              ) : (
                <button className="link-btn" onClick={() => setAdding(true)}>Add another note</button>
              )}
              <span className="ver-actions">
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
              </span>
            </div>
          </div>
        )}
      </div>
    </li>
  );
}

export function VersionsDialog({ scopeId, versions, current, unsaved, onSave, onRestore, onDelete, onRenamed, onClose }: Props) {
  const [note, setNote] = useState("");
  const [name, setName] = useState(getAuthor());
  const [editingName, setEditingName] = useState(false);
  const [openId, setOpenId] = useState<string | null>(versions[0]?.id ?? null);
  const published = publishedOf(versions);
  const author = name.trim() || authorOrDefault();
  const saveName = () => {
    setAuthor(name);
    setEditingName(false);
  };
  const title = current.title.trim() || current.customerName.trim() || "this scope";
  const matches = published && versions[0]?.id === published.id && !unsaved;
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal versions" role="dialog" aria-modal="true" aria-labelledby="ver-title" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <div className="ver-title-row">
          <h2 id="ver-title">Version history</h2>
          <button className="icon-btn" aria-label="Close" onClick={onClose}>x</button>
        </div>
        <p className="hint">{title}. Each version is a snapshot of the whole scope. Restore one to go back to it. Your logo and colour are kept.</p>
        {published ? (
          <div className="ver-published">
            <span className="tick" aria-hidden>✓</span>
            <div>
              <strong>Published: Version {published.n}</strong>
              <div className="hint">{published.published!.by}, {when(published.published!.at)}. {matches ? "The scope matches this version." : "The scope has changed since."}</div>
            </div>
          </div>
        ) : (
          <div className="ver-published none">No version has been published yet. Use Publish when the final scope is sent to the customer.</div>
        )}
        <div className="ver-author">
          <Avatar name={author} />
          <div className="ver-author-main">
            <span className="hint">Changes will be recorded as</span>
            {editingName ? (
              <input autoFocus value={name} placeholder="Your name" aria-label="Your name" onChange={(e) => setName(e.target.value)} onBlur={saveName} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
            ) : (
              <strong>{author}</strong>
            )}
          </div>
          {!editingName && <button className="link-btn" onClick={() => setEditingName(true)}>Change</button>}
        </div>
        <div className="ver-new">
          <input value={note} placeholder="What changed? (optional)" onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (onSave(note), setNote(""))} />
          <button className="btn primary" onClick={() => { onSave(note); setNote(""); }}>{unsaved ? "Save new version" : "Save version"}</button>
        </div>
        {versions.length === 0 ? (
          <p className="empty small">No saved versions yet. Press Save to keep a snapshot you can come back to.</p>
        ) : (
          <ul className="ver-list">
            {versions.map((v, i) => (
              <Row key={v.id} v={v} latest={i === 0} open={openId === v.id} onToggle={() => setOpenId(openId === v.id ? null : v.id)} scopeId={scopeId} onRestore={onRestore} onDelete={onDelete} onRenamed={onRenamed} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

interface PublishProps {
  title: string;
  open: number;
  note: string;
  setNote: (v: string) => void;
  onCancel: () => void;
  onPublish: () => void;
}

export function PublishDialog({ title, open, note, setNote, onCancel, onPublish }: PublishProps) {
  const author = authorOrDefault();
  return (
    <div className="modal-backdrop" onMouseDown={onCancel}>
      <div className="modal confirm" role="dialog" aria-modal="true" aria-labelledby="pub-title" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === "Escape" && onCancel()}>
        <h2 id="pub-title">Publish this version?</h2>
        <p>
          This marks it as the <strong>published version</strong> of {title}, the final one finalised and sent to the customer. It will be recorded as published by <strong>{author}</strong>.
        </p>
        {open > 0 && <p><strong>{open} required question{open === 1 ? " is" : "s are"} still open, so the figures are provisional.</strong></p>}
        <input autoFocus value={note} aria-label="Publish note" placeholder="Add a note (optional), for example the quote number" onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === "Enter" && onPublish()} />
        <div className="row confirm-actions">
          <button className="btn" onClick={onCancel}>Cancel</button>
          <button className="btn primary" onClick={onPublish}>Publish</button>
        </div>
      </div>
    </div>
  );
}
