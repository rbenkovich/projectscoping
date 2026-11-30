import { customerFromTitle } from "../lib/branding";
import type { Estimate, Pace, Project } from "../lib/model";
import { AppsStep } from "./apps";
import { Card, Field, Q, YesNo } from "./controls";
import { ContextStep, type ContextDoc } from "./context";
import { REGION_LABELS } from "../data/regions";
import { suggestRegion } from "../lib/company";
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
  onImport: (f: File) => Promise<void>;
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

      <Card title="Quick questions" subtitle="Only these answers are required. Everything else is assumed from the worksheet defaults, and every assumption is listed so you can change it.">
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
          <Field label="Customer website (for the logo and colours)" hint="Optional. Only the domain is sent to a logo service.">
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
          <Q label="Is this a migration from SailPoint IdentityIQ to Identity Security Cloud?" hint="Changes the hour multipliers and uses the migration rate.">
            <YesNo value={project.migration} onChange={(v) => set((p) => ({ ...p, migration: v }))} />
          </Q>
          <Q label="Will the customer provide a project manager?" hint="If not, SailPoint Project Lead hours increase.">
            <YesNo value={project.clientPm} onChange={(v) => set((p) => ({ ...p, clientPm: v }))} />
          </Q>
          <Q label="Which country or region is this for?" hint="Sets the rate card and the currency of the quote and documents.">
            <div className="region-wrap">
              <RegionPicker project={project} set={set} />
              {!project.region && !P.rateLocation && suggested && (
                <button className="chip suggest-chip" onClick={() => applyRegion(set, suggested)}>
                  Website says {project.customer.country || "this region"}: use {REGION_LABELS[suggested] ?? suggested}
                </button>
              )}
            </div>
          </Q>
          <Q label="What project pace should we assume?" hint="Sets how many hours each architect and implementer delivers per week.">
            <PaceChoice value={P.pace} onChange={(v) => set((p) => ({ ...p, params: { ...p.params, pace: v } }))} />
          </Q>
        </div>
      </Card>

      <AppsStep project={project} set={set} compact />

      <Card title={est.ready ? "You have everything required" : "Still needed before documents"}>
        {est.ready ? (
          <p className="sub">The estimate is live on the right. Review it, or refine any assumption first.</p>
        ) : (
          <ul className="todo">
            {est.gaps.map((g) => (
              <li key={g.id}>{g.text}</li>
            ))}
          </ul>
        )}
        <div className="row">
          <button className="btn primary" onClick={() => go("review")}>
            {est.ready ? "Review estimate and create documents" : "Review estimate so far"}
          </button>
          <button className="btn" onClick={() => go("refine")}>Refine assumptions (optional)</button>
        </div>
      </Card>
    </>
  );
}
