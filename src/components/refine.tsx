import type { ReactNode } from "react";
import type { Estimate, Project } from "../lib/model";
import { AppsStep } from "./apps";
import { BasicsStep } from "./basics";
import { Card } from "./controls";
import { DeliveryStep } from "./delivery";
import { ParamsPanel } from "./params";
import { ScopeStep } from "./scope";

type SetFn = (fn: (p: Project) => Project) => void;

function Section({ title, hint, open, children }: { title: string; hint: string; open?: boolean; children: ReactNode }) {
  return (
    <details className="refine-sec" open={open}>
      <summary>
        <span className="refine-title">{title}</span>
        <span className="refine-hint">{hint}</span>
      </summary>
      <div className="refine-body">{children}</div>
    </details>
  );
}

export function RefineStep({ project, est, set }: { project: Project; est: Estimate; set: SetFn }) {
  const open = est.gaps.some((g) => g.step === "refine");
  return (
    <>
      <Card
        title="Assumptions made for you"
        subtitle="Nothing here was asked. These values come from the worksheet defaults and guidance. Change any of them below and the estimate updates straight away."
      >
        <ul className="assumed">
          {est.assumptions.map((a) => (
            <li key={a.id}>{a.text}</li>
          ))}
        </ul>
      </Card>

      <ParamsPanel project={project} est={est} set={set} />

      <Section title="Scoping details" hint="Quantities for lifecycle, access request, certifications, password management, SOD and go-live" open={open}>
        <ScopeStep project={project} est={est} set={set} />
      </Section>
      <Section title="Application details" hint="Names for the SOW table and extra flags">
        <AppsStep project={project} set={set} />
      </Section>
      <Section title="Rates, risk and delivery" hint="Rate card, governance, weekend go-live, kickoff, fixed-fee uplift">
        <DeliveryStep project={project} est={est} set={set} />
      </Section>
      <Section title="Details used in the documents" hint="Customer and project names, migrating from, prepared by">
        <BasicsStep project={project} est={est} set={set} />
      </Section>
    </>
  );
}
