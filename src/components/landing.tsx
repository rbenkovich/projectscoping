import { useEffect, useState } from "react";
import type { Project } from "../lib/model";
import { ContextStep, type ContextDoc } from "./context";
import { applyRegion, RegionPicker } from "./region";
import { COUNTRY_BY_CODE, DEFAULT_COUNTRY } from "../data/countries";

function localeCountry(): string | null {
  try {
    const region = new Intl.Locale(navigator.language).maximize().region;
    return region && COUNTRY_BY_CODE[region] ? region : null;
  } catch {
    return null;
  }
}

interface Props {
  project: Project;
  docs: ContextDoc[];
  setDocs: React.Dispatch<React.SetStateAction<ContextDoc[]>>;
  applied: Set<string>;
  setApplied: React.Dispatch<React.SetStateAction<Set<string>>>;
  setProject: (v: Project | ((p: Project) => Project)) => void;
  onImport: (f: File, quiet?: boolean) => Promise<boolean>;
  onContinue: (name: string, notes: string) => void;
}

export function Landing({ project, docs, setDocs, applied, setApplied, setProject, onImport, onContinue }: Props) {
  const [name, setName] = useState(project.title);
  const [notes, setNotes] = useState("");
  const ready = name.trim().length > 0;
  const set = (fn: (p: Project) => Project) => setProject(fn);

  useEffect(() => {
    const guess = localeCountry();
    if (guess && (project.region ?? DEFAULT_COUNTRY) === DEFAULT_COUNTRY && !project.title.trim() && guess !== DEFAULT_COUNTRY) applyRegion(set, guess);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (project.title && !name) setName(project.title);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.title]);

  const submit = () => ready && onContinue(name.trim(), notes.trim());

  return (
    <main className="landing">
      <div className="landing-card">
        <h1>New Scoping Project</h1>
        <p className="landing-sub">Who is this for? Add anything you already have that gives context, and we will pick out the details for you.</p>

        <div className="landing-top">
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
          <div className="landing-country">
            <span className="field-label">Country</span>
            <RegionPicker project={project} set={set} />
          </div>
        </div>
        <p className="hint landing-country-hint">The country finds the right business and its logo and colours, and sets the currency and rates.</p>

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
