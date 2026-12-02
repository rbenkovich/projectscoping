import { customerFromTitle } from "../lib/branding";
import type { Estimate, Pace, Project } from "../lib/model";
import { AppsStep } from "./apps";
import { Card, Field, Q, YesNo } from "./controls";
import { ContextStep, type ContextDoc } from "./context";
import { REGION_LABELS } from "../data/regions";
import { suggestRegion } from "../lib/company";
import type { Step3Check } from "../lib/sheetcheck";
import { SheetCheck } from "./sheetcheck";
import { applyRegion, RegionPicker } from "./region";

type SetFn = (fn: (p: Project) => Project) => void;

interface Props {
  project: Project;
  est: Estimate;
  set: SetFn;
  setProject: (p: Project) => void;
  docs: ContextDoc[];
  setDocs: React.Dispatch<React.SetStateAction<ContextDoc[]>>;
  applied: Set<string>;
  setApplied: React.Dispatch<React.SetStateAction<Set<string>>>;
  onImport: (f: File, quiet?: boolean) => Promise<boolean>;
  sheetCheck: Step3Check | null;
  importNotes: string[];
  applyNotes: string[];
  setApplyNotes: (n: string[]) => void;
  onLookupLogo: (website: string) => void;
  go: (step: string) => void;
}

function PaceChoice({ value, onChange }: { value: Pace | null; onChange: (v: Pace) => void }) {
  return (
    <div className="seg" role="group">
      <button type="button" className={value === "fast" ? "on" : ""} onClick={() => onChange("fast")}>Fast</button>
      <button type="button" className={value === "medium" ? "on" : ""} onClick={() => onChange("medium")}>Medium</button>
    </div>
  );
}

export function StartStep(props: Props) {
  const { project, est, set, go, onLookupLogo } = props;
  const P = project.params;
  const suggested = suggestRegion(project.customer);

  return (
    <>
      <ContextStep
        project={project}
        docs={props.docs}
        setDocs={props.setDocs}
        applied={props.applied}
        setApplied={props.setApplied}
        setProject={props.setProject}
        onImport={props.onImport}
        importNotes={props.importNotes}
        applyNotes={props.applyNotes}
        setApplyNotes={props.setApplyNotes}
      />

      {props.sheetCheck && <SheetCheck check={props.sheetCheck} est={est} project={project} set={set} />}

      <Card title="Quick questions">
        <div className="grid2">
          <Field label="Scoping name">
            <input
              value={project.title}
              placeholder="CustomerX Scoping"
              onChange={(e) =>
                set((p) => ({
                  ...p,
                  title: e.target.value,
                  customerName: p.customerName === customerFromTitle(p.title) ? customerFromTitle(e.target.value) : p.customerName,
                }))
              }
            />
          </Field>
          <Field label="Customer website">
            <input
              value={project.website}
              placeholder="customerx.com"
              onChange={(e) => set((p) => ({ ...p, website: e.target.value }))}
              onBlur={(e) => e.target.value.trim() && onLookupLogo(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && project.website.trim() && onLookupLogo(project.website)}
            />
          </Field>
        </div>
        <div className="qlist">
          <Q label="Migration from IdentityIQ?">
            <YesNo value={project.migration} onChange={(v) => set((p) => ({ ...p, migration: v }))} />
          </Q>
          <Q label="Customer provides a project manager?">
            <YesNo value={project.clientPm} onChange={(v) => set((p) => ({ ...p, clientPm: v }))} />
          </Q>
          <Q label="Country or region">
            <div className="region-wrap">
              <RegionPicker project={project} set={set} />
              {!project.region && !P.rateLocation && suggested && (
                <button className="chip suggest-chip" onClick={() => applyRegion(set, suggested)}>
                  Website says {project.customer.country || "this region"}: use {REGION_LABELS[suggested] ?? suggested}
                </button>
              )}
            </div>
          </Q>
          <Q label="Pace">
            <PaceChoice value={P.pace} onChange={(v) => set((p) => ({ ...p, params: { ...p.params, pace: v } }))} />
          </Q>
        </div>
      </Card>

      <AppsStep project={project} set={set} compact />

      {!est.ready && (
        <Card title="Still needed">
          <ul className="todo">
            {est.gaps.map((g) => (
              <li key={g.id}>{g.text}</li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
