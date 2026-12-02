import { useEffect, useRef, useState } from "react";
import { shareLink } from "../lib/share";
import type { Project } from "../lib/model";

export function ShareDialog({ project, onClose }: { project: Project; onClose: () => void }) {
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const name = project.title.trim() || project.customerName.trim() || "New scoping project";

  useEffect(() => {
    void shareLink(project).then(setLink);
  }, [project]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      input.current?.select();
      document.execCommand("copy");
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const mail = `mailto:?subject=${encodeURIComponent(`Scoping: ${name}`)}&body=${encodeURIComponent(`I've shared a scoping draft for ${name} with you. Open it in the SailPoint PS Scoping Studio:\n\n${link}`)}`;

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="share-title" onMouseDown={(e) => e.stopPropagation()}>
        <h2 id="share-title">Share {name}</h2>
        <p className="hint">Anyone with this link gets their own copy of the scope. Send it to colleagues only. Later edits are not synced.</p>
        <div className="share-row">
          <input ref={input} readOnly value={link || "Preparing link..."} onFocus={(e) => e.target.select()} aria-label="Share link" />
          <button className="btn primary" disabled={!link} onClick={() => void copy()}>{copied ? "Copied" : "Copy link"}</button>
        </div>
        {link.length > 1800 && <p className="hint warn">This is a long link. If the email button truncates it, use Copy link and paste it.</p>}
        <div className="modal-foot">
          <button className="btn ghost" onClick={onClose}>Close</button>
          <a className={`btn ${link ? "" : "disabled"}`} href={link ? mail : undefined}>Email it</a>
        </div>
      </div>
    </div>
  );
}
