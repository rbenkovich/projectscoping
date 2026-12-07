import { useState } from "react";
import type { Version } from "../lib/versions";

interface Props {
  versions: Version[];
  unsaved: boolean;
  published: Version | undefined;
  publishedMatches: boolean;
  onSave: () => void;
  onSaveWithNote: () => void;
  onPublish: () => void;
  onHistory: () => void;
}

const when = (t: number) => new Date(t).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
export const SAVE_SHORTCUT = isMac ? "\u2318S" : "Ctrl+S";

/** One control for saving, publishing and the version history. The label always shows where the scope stands. */
export function VersionControl({ versions, unsaved, published, publishedMatches, onSave, onSaveWithNote, onPublish, onHistory }: Props) {
  const [open, setOpen] = useState(false);
  const latest = versions[0];
  const state = unsaved ? "unsaved" : publishedMatches ? "published" : "saved";
  const label = unsaved ? "Save" : publishedMatches ? `Published v${published!.n}` : latest ? `Saved v${latest.n}` : "Saved";
  const run = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  const status = unsaved
    ? latest
      ? `Unsaved changes since version ${latest.n}`
      : "Not saved yet"
    : latest
      ? `Version ${latest.n} saved ${when(latest.savedAt)}`
      : "Nothing to save yet";
  const pubStatus = published
    ? `Published: version ${published.n}, ${publishedMatches ? "matches this scope" : "the scope has changed since"}`
    : "Nothing published yet";

  return (
    <div className="menu-wrap vc-wrap" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}>
      <div className={`vc ${state}`} role="group" aria-label="Save, publish and versions">
        <button
          type="button"
          className="vc-main"
          title={unsaved ? `Save a version (${SAVE_SHORTCUT})` : status}
          onClick={() => (unsaved ? onSave() : setOpen((v) => !v))}
        >
          {state !== "unsaved" && <span className="vc-tick" aria-hidden>{"\u2713"}</span>}
          {label}
        </button>
        <button type="button" className="vc-caret" aria-label="Save, publish and version history options" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <span aria-hidden>{"\u25BE"}</span>
        </button>
      </div>
      {open && (
        <div className="menu right vc-menu" role="menu">
          <div className="vc-status">
            <strong className={unsaved ? "warn" : ""}>{status}</strong>
            <span>{pubStatus}</span>
          </div>
          <button role="menuitem" className="menu-item" autoFocus disabled={!unsaved} onClick={run(onSave)}>
            <strong>Save version <kbd>{SAVE_SHORTCUT}</kbd></strong>
            <span>{unsaved ? "Keep a snapshot you can come back to" : "Nothing new to save"}</span>
          </button>
          <button role="menuitem" className="menu-item" onClick={run(onSaveWithNote)}>
            <strong>Save with a note...</strong>
            <span>Say what changed, and choose who it is recorded as</span>
          </button>
          <button role="menuitem" className="menu-item" disabled={publishedMatches} onClick={run(onPublish)}>
            <strong>Publish...</strong>
            <span>{publishedMatches ? `Version ${published!.n} is already published` : "Mark this scope as the final version sent to the customer"}</span>
          </button>
          <button role="menuitem" className="menu-item" onClick={run(onHistory)}>
            <strong>Version history{versions.length ? ` (${versions.length})` : ""}</strong>
            <span>Compare, add notes, restore or delete versions</span>
          </button>
        </div>
      )}
    </div>
  );
}
