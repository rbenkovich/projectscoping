import { useMemo, useState } from "react";
import { buildQuestions, defaultIntro, groupQuestions, questionsText, type Question, type QuestionBasis } from "../lib/questions";
import { questionsDoc } from "../lib/questionsdoc";
import { fileSlug } from "../lib/pdf";
import { customerOf } from "../lib/sow";
import { download } from "../lib/timelineexport";
import type { Estimate, Project } from "../lib/model";
import type { ContextDoc } from "./context";

const BASIS: Record<QuestionBasis, { label: string; help: string }> = {
  missing: { label: "Not found", help: "Nothing in the documents or notes answers this." },
  assumed: { label: "Assumed", help: "The estimate uses an assumption that nobody has confirmed." },
  confirm: { label: "Confirm", help: "A figure from the documents or the scope that should be checked with the customer." },
};

interface Props {
  project: Project;
  est: Estimate;
  docs: ContextDoc[];
  onClose: () => void;
}

export function QuestionsDialog({ project, est, docs, onClose }: Props) {
  const sourceText = useMemo(() => docs.filter((d) => d.status === "done").map((d) => d.text).join("\n"), [docs]);
  const set = useMemo(() => buildQuestions(project, est, sourceText), [project, est, sourceText]);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [custom, setCustom] = useState<Question[]>([]);
  const [draft, setDraft] = useState("");
  const [includeWhy, setIncludeWhy] = useState(false);
  const [intro, setIntro] = useState(() => defaultIntro(project));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [showCovered, setShowCovered] = useState(false);
  const [again, setAgain] = useState<string[]>([]);

  const all = useMemo(
    () => [...set.questions, ...set.covered.filter((c) => again.includes(c.id)).map((c) => c.question)].map((q) => ({ ...q, text: edits[q.id] ?? q.text })).concat(custom),
    [set, edits, custom, again],
  );
  const chosen = all.filter((q) => !off.has(q.id) && q.text.trim());
  const groups = groupQuestions(all);
  const high = chosen.filter((q) => q.priority === "high").length;
  const opts = { includeWhy, intro };
  const text = () => questionsText(project, chosen, opts);
  const slug = `${fileSlug(customerOf(project))}-scoping-questions`;

  const toggle = (id: string) => setOff((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const flash = (m: string) => { setNote(m); setTimeout(() => setNote(""), 2500); };
  const setGroup = (ids: string[], on: boolean) => setOff((s) => { const n = new Set(s); ids.forEach((i) => (on ? n.delete(i) : n.add(i))); return n; });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text());
      flash("Copied. Paste it into an email.");
    } catch {
      flash("Could not copy. Use the Word file instead.");
    }
  };
  const word = async () => {
    setBusy(true);
    try {
      download(await questionsDoc(project, chosen, opts), `${slug}.docx`);
    } finally {
      setBusy(false);
    }
  };
  const mail = `mailto:?subject=${encodeURIComponent(`Questions to finalise the scope for ${customerOf(project)}`)}&body=${encodeURIComponent(text().split("\n").slice(2).join("\n"))}`;
  const addCustom = () => {
    const t = draft.trim();
    if (!t) return;
    setCustom((c) => [...c, { id: `custom-${c.length + 1}-${Date.now()}`, category: "commercial", text: t, why: "", basis: "confirm", priority: "normal" }]);
    setDraft("");
  };

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal questions" role="dialog" aria-modal="true" aria-labelledby="qs-title" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <h2 id="qs-title">Questions for the customer</h2>
        <p className="hint">
          Questions about what the documents and the scope so far do not answer, written so you can send them to {customerOf(project)}. Untick, reword or add questions, then copy them or download a Word file with a column for the answers.
        </p>
        {!set.hadSources && <p className="hint warn">No documents or notes were found to check against, so these cover the usual gaps for this kind of project. Add the customer documents on the Start screen to cut the list down.</p>}

        <div className="qs-stats">
          <div><strong>{chosen.length}</strong><span>Selected</span></div>
          <div><strong>{high}</strong><span>High impact</span></div>
          <div><strong>{set.covered.length - again.length}</strong><span>Found in your material</span></div>
        </div>

        <label className="field">
          <span className="field-label">Opening message</span>
          <textarea className="qs-intro" rows={3} value={intro} onChange={(e) => setIntro(e.target.value)} />
        </label>

        {groups.map((g) => {
          const ids = g.items.map((q) => q.id);
          const allOn = ids.every((i) => !off.has(i));
          return (
            <section className="qs-group" key={g.id}>
              <div className="qs-group-head">
                <h3>{g.title}</h3>
                <span className="hint">{g.blurb}</span>
                <button className="btn ghost small" onClick={() => setGroup(ids, !allOn)}>{allOn ? "Untick all" : "Tick all"}</button>
              </div>
              <ul className="qs-list">
                {g.items.map((q) => (
                  <li key={q.id} className={off.has(q.id) ? "off" : ""}>
                    <input type="checkbox" aria-label="Include this question" checked={!off.has(q.id)} onChange={() => toggle(q.id)} />
                    <div className="qs-body">
                      <textarea
                        aria-label="Question"
                        rows={Math.max(2, Math.ceil(q.text.length / 95))}
                        value={q.text}
                        onChange={(e) => (q.id.startsWith("custom-") ? setCustom((c) => c.map((x) => (x.id === q.id ? { ...x, text: e.target.value } : x))) : setEdits((s) => ({ ...s, [q.id]: e.target.value })))}
                      />
                      <div className="qs-meta">
                        <span className={`qs-tag ${q.basis}`} title={BASIS[q.basis].help}>{BASIS[q.basis].label}</span>
                        {q.priority === "high" && <span className="qs-tag high" title="The answer can change the price or timeline noticeably.">High impact</span>}
                        {q.why && <span className="hint">{q.why}</span>}
                        {q.id.startsWith("custom-") && <button className="btn ghost small" onClick={() => setCustom((c) => c.filter((x) => x.id !== q.id))}>Remove</button>}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        {groups.length === 0 && <p className="hint">Nothing is unclear from what was provided. You can still add your own questions below.</p>}

        <div className="qs-add">
          <input value={draft} placeholder="Add your own question" onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addCustom()} />
          <button className="btn" disabled={!draft.trim()} onClick={addCustom}>Add</button>
        </div>

        {set.covered.length > 0 && (
          <div className="qs-covered">
            <button className="btn ghost small" onClick={() => setShowCovered((v) => !v)}>{showCovered ? "Hide" : "Show"} {set.covered.length} topics found in your material</button>
            {showCovered && (
              <>
                <p className="hint">These were left out because the documents or notes mention them. Check the wording and ask anyway if it does not really answer the question.</p>
                <ul>
                  {set.covered.filter((c) => !again.includes(c.id)).map((c) => (
                    <li key={c.id}>
                      <div><strong>{c.topic}</strong><em>{c.evidence}</em></div>
                      <button className="btn ghost small" onClick={() => setAgain((a) => [...a, c.id])}>Ask anyway</button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}

        <label className="ho-closed">
          <input type="checkbox" checked={includeWhy} onChange={(e) => setIncludeWhy(e.target.checked)} />
          <strong>Explain why each question matters</strong>
          <span className="hint">Adds a short reason under each question.</span>
        </label>

        <div className="modal-foot">
          <span className="hint" role="status">{note || `${chosen.length} question${chosen.length === 1 ? "" : "s"} selected`}</span>
          <span className="ho-actions">
            <button className="btn ghost" onClick={onClose}>Close</button>
            <a className={`btn ${chosen.length ? "" : "disabled"}`} href={chosen.length ? mail : undefined}>Email</a>
            <button className="btn" disabled={!chosen.length || busy} onClick={() => void word()}>{busy ? "Building..." : "Word (.docx)"}</button>
            <button className="btn primary" disabled={!chosen.length} onClick={() => void copy()}>Copy as text</button>
          </span>
        </div>
      </div>
    </div>
  );
}
