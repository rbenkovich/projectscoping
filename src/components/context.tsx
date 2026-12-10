import { useMemo, useRef, useState } from "react";
import { extractText } from "../lib/extract";
import { applyFindings, detect, mergeFindings, type Finding } from "../lib/quickstart";
import type { Project } from "../lib/model";
import { Card, NumInput } from "./controls";

export interface ContextDoc {
  id: string;
  name: string;
  size: number;
  status: "reading" | "done" | "error";
  text: string;
  note?: string;
  error?: string;
}

interface Props {
  project: Project;
  docs: ContextDoc[];
  setDocs: React.Dispatch<React.SetStateAction<ContextDoc[]>>;
  applied: Set<string>;
  setApplied: React.Dispatch<React.SetStateAction<Set<string>>>;
  setProject: (p: Project) => void;
  onImport: (f: File, quiet?: boolean) => Promise<boolean>;
  importNotes: string[];
  applyNotes: string[];
  setApplyNotes: (n: string[]) => void;
  landing?: { notes: string; setNotes: (v: string) => void };
}

const kb = (n: number) => (n > 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
const KIND_LABEL: Record<Finding["kind"], string> = {
  app: "Applications and systems",
  feature: "Functionality",
  integration: "Integrations",
  disconnected: "Disconnected applications",
  pace: "Pace",
  migration: "Migration",
  profiles: "Identity profiles",
  rates: "Rates and resourcing",
};
const GROUPS: { key: string; kind: Finding["kind"]; label: string; auth?: boolean }[] = [
  { key: "auth", kind: "app", label: "Authoritative sources", auth: true },
  { key: "app", kind: "app", label: KIND_LABEL.app, auth: false },
  ...(["feature", "integration", "disconnected", "profiles", "rates", "pace", "migration"] as const).map((k) => ({ key: k, kind: k, label: KIND_LABEL[k] })),
];

function Wrap({ landing, children }: { landing: boolean; children: React.ReactNode }) {
  return landing ? <div className="landing-ctx">{children}</div> : <Card title="Drop in anything that gives context">{children}</Card>;
}

export function ContextStep({ project, docs, setDocs, applied, setApplied, setProject, onImport, importNotes, applyNotes, setApplyNotes, landing }: Props) {
  const [over, setOver] = useState(false);
  const [ownPaste, setOwnPaste] = useState("");
  const paste = landing ? landing.notes : ownPaste;
  const setPaste = landing ? landing.setNotes : setOwnPaste;
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [open_, setOpenQuote] = useState<Set<string>>(new Set());
  const toggleQuote = (id: string) => setOpenQuote((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const input = useRef<HTMLInputElement>(null);

  const addText = (name: string, text: string, note?: string) =>
    setDocs((d) => [...d, { id: Math.random().toString(36).slice(2), name, size: text.length, status: "done", text, note }]);

  const ingest = async (files: File[]) => {
    for (const file of files) {
      const id = Math.random().toString(36).slice(2);
      setDocs((d) => [...d, { id, name: file.name, size: file.size, status: "reading", text: "" }]);
      try {
        if (/\.(xlsx|xlsm|xltx)$/i.test(file.name) && (await onImport(file, true))) {
          setDocs((d) => d.map((x) => (x.id === id ? { ...x, status: "done", text: "", note: "Scoping Studio: Step 1 and Step 2 imported" } : x)));
          continue;
        }
        const r = await extractText(file);
        setDocs((d) => d.map((x) => (x.id === id ? { ...x, status: "done", text: r.text, note: r.note } : x)));
      } catch (e) {
        setDocs((d) => d.map((x) => (x.id === id ? { ...x, status: "error", error: (e as Error).message } : x)));
      }
    }
  };

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setOver(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length) return ingest(files);
    const html = e.dataTransfer.getData("text/html");
    const txt = e.dataTransfer.getData("text/plain");
    const text = html ? new DOMParser().parseFromString(html, "text/html").body.textContent ?? txt : txt;
    if (text.trim()) addText("Dropped text", text.trim());
  };

  const findings = useMemo(() => mergeFindings(docs.filter((d) => d.status === "done" && d.text).map((d) => detect(d.text, d.name))), [docs]);
  const open = findings.filter((f) => !applied.has(f.id) && !skipped.has(f.id));
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [qtys, setQtys] = useState<Record<string, number>>({});
  const qtyOf = (f: Finding) => qtys[f.id] ?? Number(f.payload.qty ?? 1);
  const selected = picked ?? new Set(open.map((f) => f.id));
  const chosen = open
    .filter((f) => selected.has(f.id))
    .map((f) => (f.kind === "app" ? { ...f, payload: { ...f.payload, qty: qtyOf(f) } } : f));

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
  };
  const apply = () => {
    const r = applyFindings(project, chosen);
    setProject(r.project);
    setApplyNotes(r.notes);
    setApplied((a) => new Set([...a, ...chosen.map((c) => c.id)]));
    setPicked(null);
  };

  return (
    <>
      {!landing && docs.some((d) => d.status === "done") && (
        <Card
          title="Suggested from your documents"
          subtitle={open.length ? undefined : findings.length ? "All handled." : "Nothing recognised. Add the applications below."}
          aside={
            open.length > 0 && (
              <button className="btn primary" disabled={chosen.length === 0} onClick={apply}>Add {chosen.length} selected to scope</button>
            )
          }
        >
          {GROUPS.map((g) => {
            const list = open.filter((f) => f.kind === g.kind && (g.auth === undefined || !!f.payload.auth === g.auth));
            if (!list.length) return null;
            const total = g.kind === "app" ? list.reduce((n, f) => n + qtyOf(f), 0) : list.length;
            return (
              <div className="find-group" key={g.key}>
                <h3>{g.label}{g.kind === "app" ? ` (${total})` : ""}</h3>
                {list.map((f) => (
                  <div className="find" key={f.id}>
                    <label className="check">
                      <input type="checkbox" checked={selected.has(f.id)} onChange={() => toggle(f.id)} />
                      <span>
                        <button
                          type="button"
                          className={`find-name ${open_.has(f.id) ? "open" : ""}`}
                          aria-expanded={open_.has(f.id)}
                          title="Show where this was found in your documents"
                          onClick={(e) => { e.preventDefault(); toggleQuote(f.id); }}
                        >
                          <span className="chev" aria-hidden>{open_.has(f.id) ? "\u25be" : "\u25b8"}</span>
                          <strong>{f.kind === "app" ? String(f.payload.label) : f.label}</strong>
                        </button>
                        {f.detail && <span className="hint block">{f.detail}</span>}
                      </span>
                    </label>
                    {f.kind === "app" && (
                      <label className="find-qty">
                        <span className="field-label">How many to onboard</span>
                        <NumInput value={qtyOf(f)} min={1} max={500} width={84} onChange={(v) => setQtys((q) => ({ ...q, [f.id]: v && v > 0 ? v : 1 }))} />
                      </label>
                    )}
                    {open_.has(f.id) && <blockquote>{f.snippet}<cite>{f.sources.join(", ")}</cite></blockquote>}
                    <button className="btn small ghost" onClick={() => setSkipped((s) => new Set([...s, f.id]))}>Dismiss</button>
                  </div>
                ))}
              </div>
            );
          })}
          
          {applyNotes.length > 0 && <ul className="notes">{applyNotes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
        </Card>
      )}

      <Wrap landing={!!landing}>
        <div
          className={`drop ${over ? "over" : ""}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
          onClick={() => input.current?.click()}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData.files);
            if (files.length) { e.preventDefault(); ingest(files); }
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
        >
          <div className="drop-icon" aria-hidden>
            <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4m0 0L7 9m5-5 5 5" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
          </div>
          <strong>Drag and drop files, Slack messages, Teams transcripts, or E-mails here</strong>
          <span>or click to browse</span>
          <input ref={input} type="file" multiple hidden onChange={(e) => { ingest(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
        </div>

        <textarea
          className="notes-box"
          rows={5}
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          placeholder="Or type or paste meeting notes, or a summary of what you want scoped"
        />
        {!landing && paste.trim() && (
          <div className="row">
            <button className="btn primary" onClick={() => { addText("Notes", paste.trim()); setPaste(""); }}>Add notes</button>
          </div>
        )}

        {!landing && <div className="import-row">
          <span>Already have a completed Scoping Studio estimate?</span>
          <label className={`link-btn ${busy ? "disabled" : ""}`}>
            {busy ? "Reading..." : "Import an .xlsx estimate"}
            <input
              type="file"
              accept=".xlsx,.xlsm"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setBusy(true);
                try { await onImport(f); } finally { setBusy(false); e.target.value = ""; }
              }}
            />
          </label>
        </div>}
        {!landing && importNotes.length > 0 && <ul className="notes">{importNotes.map((n, i) => <li key={i}>{n}</li>)}</ul>}

        {docs.length > 0 && (
          <ul className="docs">
            {docs.map((d) => (
              <li key={d.id} className={d.status}>
                <span className="doc-name">{d.name}</span>
                <span className="doc-meta">
                  {d.status === "reading" && "Reading..."}
                  {d.status === "done" && (d.text ? `${kb(d.size)} - ${d.text.length.toLocaleString()} characters read` : kb(d.size))}
                  {d.status === "error" && <span className="needs">{d.error}</span>}
                </span>
                {d.note && <span className="doc-note">{d.note}</span>}
                <button className="icon-btn" title="Remove" onClick={() => setDocs((x) => x.filter((y) => y.id !== d.id))}>x</button>
              </li>
            ))}
          </ul>
        )}
      </Wrap>
    </>
  );
}
