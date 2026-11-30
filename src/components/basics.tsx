import type { Estimate, Project } from "../lib/model";
import { Card, Field, Q, YesNo } from "./controls";

interface Props {
  project: Project;
  est: Estimate;
  set: (fn: (p: Project) => Project) => void;
}

export function BasicsStep({ project, est, set }: Props) {
  return (
    <>
      <Card title="Project basics">
        <div className="grid2">
          <Field label="Customer name">
            <input value={project.customerName} onChange={(e) => set((p) => ({ ...p, customerName: e.target.value }))} placeholder="Acme Health" />
          </Field>
          <Field label="Project name">
            <input value={project.projectName} onChange={(e) => set((p) => ({ ...p, projectName: e.target.value }))} placeholder="Identity Security Cloud Implementation" />
          </Field>
          <Field label="Migrating from (optional)" hint="Shown in the client Overview of Work, e.g. Imprivata IDG.">
            <input value={project.legacySystem} onChange={(e) => set((p) => ({ ...p, legacySystem: e.target.value }))} />
          </Field>
          <Field label="Prepared by">
            <input value={project.preparedBy} onChange={(e) => set((p) => ({ ...p, preparedBy: e.target.value }))} />
          </Field>
        </div>
        <div className="qlist">
          <Q label="Is this an IIQ to IDN SaaS upgrade (migration)?" hint="Changes the per-line hour multipliers and uses the migration blended rate.">
            <YesNo value={project.migration} onChange={(v) => set((p) => ({ ...p, migration: v }))} />
          </Q>
          <Q label="Will the customer provide a project manager?" hint="If not, SailPoint Project Lead hours per week increase.">
            <YesNo value={project.clientPm} onChange={(v) => set((p) => ({ ...p, clientPm: v }))} />
          </Q>
        </div>
      </Card>
    </>
  );
}
