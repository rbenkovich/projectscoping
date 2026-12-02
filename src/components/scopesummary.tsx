import { useMemo, useRef, useState } from "react";
import type { Estimate, Project } from "../lib/model";
import { buildNarrative, narrativeHtml, narrativeText } from "../lib/narrative";
import { buildTimeline } from "../lib/timeline";
import { Card } from "./controls";

export function ScopeSummaryStep({ project, est }: { project: Project; est: Estimate }) {
  const tl = useMemo(() => buildTimeline(project, est), [project, est]);
  const doc = useMemo(() => buildNarrative(project, est, tl), [project, est, tl]);
  const [note, setNote] = useState("");
  const article = useRef<HTMLElement>(null);

  const flash = (msg: string) => {
    setNote(msg);
    setTimeout(() => setNote(""), 2500);
  };

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(narrativeText(doc));
      flash("Copied as plain text");
    } catch {
      flash("Copy was blocked by the browser. Select the text and copy it instead.");
    }
  };

  const copyFormatted = async () => {
    try {
      const item = new ClipboardItem({
        "text/html": new Blob([narrativeHtml(doc)], { type: "text/html" }),
        "text/plain": new Blob([narrativeText(doc)], { type: "text/plain" }),
      });
      await navigator.clipboard.write([item]);
      flash("Copied with formatting. Paste into an email, Word or slides.");
    } catch {
      const el = article.current;
      if (!el) return;
      const range = document.createRange();
      range.selectNodeContents(el);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
      const ok = document.execCommand("copy");
      sel?.removeAllRanges();
      flash(ok ? "Copied with formatting" : "Copy was blocked by the browser. Select the text and copy it instead.");
    }
  };

  return (
    <Card
      title="Scope Summary"
      subtitle="A short summary in plain language for executives. Copy it into an email, a slide or a proposal."
      aside={
        <div className="row">
          <button className="btn small" disabled={!est.ready} onClick={() => void copyText()}>Copy as text</button>
          <button className="btn small primary" disabled={!est.ready} onClick={() => void copyFormatted()}>Copy with formatting</button>
        </div>
      }
    >
      {note && <div className="notice" role="status">{note}</div>}
      {!est.ready ? (
        <div className="empty">The summary appears once the scope is ready. Answer the open questions on the Start tab and add at least one application.</div>
      ) : (
        <article className="narrative" ref={article}>
          <h1>{doc.title}</h1>
          <p className="n-sub"><strong>{doc.subtitle}</strong></p>
          {doc.sections.map((s) => (
            <section key={s.title}>
              <h2>{s.title}</h2>
              {s.paragraphs?.map((t, i) => <p key={i}>{t}</p>)}
              {s.bullets && s.bullets.length > 0 && (
                <ul>
                  {s.bullets.map((b, i) => <li key={i}>{b}</li>)}
                </ul>
              )}
            </section>
          ))}
        </article>
      )}
    </Card>
  );
}
