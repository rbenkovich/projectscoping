import { useEffect, useState } from "react";
import type { Project } from "../lib/model";
import { ContextStep, type ContextDoc } from "./context";

interface Props {
  project: Project;
  docs: ContextDoc[];
  setDocs: React.Dispatch<React.SetStateAction<ContextDoc[]>>;
  applied: Set<string>;
  setApplied: React.Dispatch<React.SetStateAction<Set<string>>>;
  setProject: (p: Project) => void;
  onImport: (f: File, quiet?: boolean) => Promise<boolean>;
  onContinue: (name: string, notes: string) => void;
}

export function Landing({ project, docs, setDocs, applied, setApplied, setProject, onImport, onContinue }: Props) {
  const [name, setName] = useState(project.title);
  const [notes, setNotes] = useState("");
  const ready = name.trim().length > 0;

  useEffect(() => {
    if (project.title && !name) setName(project.title);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.title]);

  const submit = () => ready && onContinue(name.trim(), notes.trim());

  return (
    <main className="landing">
      <div className="landing-card">
        <h1>New scoping project</h1>
        <p className="landing-sub">Who is this for? Add anything you already have that gives context, and we will pick out the details for you.</p>

        <label className="landing-name">
          <span className="field-label">Customer name</span>
          <input
            autoFocus
            value={name}
            placeholder="e.g. Water Corp"
            aria-label="Customer name"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()}
          />
        </label>

        <ContextStep
          project={project}
          docs={docs}
          setDocs={setDocs}
          applied={applied}
          setApplied={setApplied}
          setProject={setProject}
          onImport={onImport}
          importNotes={[]}
          applyNotes={[]}
          setApplyNotes={() => {}}
          landing={{ notes, setNotes }}
        />

        <div className="landing-actions">
          <button className="btn primary big" disabled={!ready} onClick={submit}>Continue</button>
          {!ready && <span className="hint">Enter the customer name to continue.</span>}
        </div>
      </div>
    </main>
  );
}
