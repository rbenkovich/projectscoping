import { useMemo, useRef, useState } from "react";
import { extractText } from "../lib/extract";
import { SAMPLE_PROMPTS, applyFindings, detect, mergeFindings, type Finding } from "../lib/quickstart";
import type { Project } from "../lib/model";
import { Card } from "./controls";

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
  onImport: (f: File) => Promise<void>;
  importNotes: string[];
  applyNotes: string[];
  setApplyNotes: (n: string[]) => void;
}

const kb = (n: number) => (n > 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
const KIND_LABEL: Record<Finding["kind"], string> = {
  app: "Applications and systems",
  feature: "Functionality",
  integration: "Integrations",
  disconnected: "Disconnected applications",
  pace: "Pace",
  migration: "Migration",
  team: "Team",
};
const ORDER: Finding["kind"][] = ["app", "feature", "integration", "disconnected", "team", "pace", "migration"];

export function ContextStep({ project, docs, setDocs, applied, setApplied, setProject, onImport, importNotes, applyNotes, setApplyNotes }: Props) {
  const [over, setOver] = useState(false);
  const [paste, setPaste] = useState("");
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const addText = (name: string, text: string, note?: string) =>
    setDocs((d) => [...d, { id: Math.random().toString(36).slice(2), name, size: text.length, status: "done", text, note }]);

  const ingest = async (files: File[]) => {
    for (const file of files) {
      const id = Math.random().toString(36).slice(2);
      setDocs((d) => [...d, { id, name: file.name, size: file.size, status: "reading", text: "" }]);
      try {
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
  const selected = picked ?? new Set(open.map((f) => f.id));
  const chosen = open.filter((f) => selected.has(f.id));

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
      <Card
        title="Drop in anything that gives context"
        subtitle="Customer scoping call notes, emails, tender documents, RFPs, statements of work, spreadsheets. The Studio reads them in your browser, finds the applications, functionality and team hints, and suggests what to add to the scope. You decide what is applied."
      >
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
          <strong>Drag and drop files or emails here</strong>
          <span>or click to browse. PDF, DOCX, PPTX, XLSX, EML, MSG, TXT, MD, CSV. You can also drag selected text from a web page or email.</span>
          <input ref={input} type="file" multiple hidden onChange={(e) => { ingest(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
        </div>
        <p className="hint">Private by design: files are processed locally in this browser tab and are not uploaded or stored. Matching is keyword based, so always review the suggestions.</p>

        <details className="adv">
          <summary>Paste text instead (call notes, email body)</summary>
          <textarea rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Paste meeting notes or an email thread here" />
          <div className="row">
            <button className="btn" disabled={!paste.trim()} onClick={() => { addText("Pasted notes", paste.trim()); setPaste(""); }}>Add as context</button>
          </div>
          <div className="chips-label">Or try an example</div>
          <div className="chips">
            {SAMPLE_PROMPTS.map((s, i) => (
              <button key={i} className="chip" onClick={() => addText(`Example ${i + 1}`, s)} title={s}>{s.length > 72 ? s.slice(0, 70) + "..." : s}</button>
            ))}
          </div>
        </details>

        {docs.length > 0 && (
          <ul className="docs">
            {docs.map((d) => (
              <li key={d.id} className={d.status}>
                <span className="doc-name">{d.name}</span>
                <span className="doc-meta">
                  {d.status === "reading" && "Reading..."}
                  {d.status === "done" && `${kb(d.size)} - ${d.text.length.toLocaleString()} characters read`}
                  {d.status === "error" && <span className="needs">{d.error}</span>}
                </span>
                {d.note && <span className="doc-note">{d.note}</span>}
                <button className="icon-btn" title="Remove" onClick={() => setDocs((x) => x.filter((y) => y.id !== d.id))}>x</button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {docs.some((d) => d.status === "done") && (
        <Card
          title="Suggested from your documents"
          subtitle={open.length ? "Tick what is correct and add it to the scope. Evidence from the source text is shown under each item." : findings.length ? "All suggestions have been handled." : "Nothing recognised yet. Add the applications manually in the next steps, or drop more documents."}
          aside={
            open.length > 0 && (
              <button className="btn primary" disabled={chosen.length === 0} onClick={apply}>Add {chosen.length} selected to scope</button>
            )
          }
        >
          {ORDER.map((k) => {
            const list = open.filter((f) => f.kind === k);
            if (!list.length) return null;
            return (
              <div className="find-group" key={k}>
                <h3>{KIND_LABEL[k]}</h3>
                {list.map((f) => (
                  <div className="find" key={f.id}>
                    <label className="check">
                      <input type="checkbox" checked={selected.has(f.id)} onChange={() => toggle(f.id)} />
                      <span>
                        <strong>{f.label}</strong>
                        {f.detail && <span className="hint block">{f.detail}</span>}
                      </span>
                    </label>
                    <blockquote>{f.snippet}<cite>{f.sources.join(", ")}</cite></blockquote>
                    <button className="btn small ghost" onClick={() => setSkipped((s) => new Set([...s, f.id]))}>Dismiss</button>
                  </div>
                ))}
              </div>
            );
          })}
          {applied.size > 0 && <p className="hint">{applied.size} suggestion(s) already applied to the scope.</p>}
          {applyNotes.length > 0 && <ul className="notes">{applyNotes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
        </Card>
      )}

      <Card title="Already have a completed worksheet?" subtitle="Upload an ISC Services Estimation Worksheet (4.x). The Studio loads its application table, scoping answers and delivery settings, then recalculates with the same logic.">
        <div className="row">
          <label className={`btn primary ${busy ? "disabled" : ""}`}>
            {busy ? "Reading..." : "Import .xlsx worksheet"}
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
        </div>
        {importNotes.length > 0 && <ul className="notes">{importNotes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
      </Card>
    </>
  );
}
