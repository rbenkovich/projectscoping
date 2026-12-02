import type { ReactNode } from "react";
import type { Estimate, Project } from "../lib/model";
import { AppsStep } from "./apps";
import { BasicsStep } from "./basics";
import { Card } from "./controls";
import { DeliveryStep } from "./delivery";
import { ParamsPanel } from "./params";
import { ScopeStep } from "./scope";

type SetFn = (fn: (p: Project) => Project) => void;

function Section({ title, hint, open, children }: { title: string; hint?: string; open?: boolean; children: ReactNode }) {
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
      >
        <ul className="assumed">
          {est.assumptions.map((a) => (
            <li key={a.id}>{a.text}</li>
          ))}
        </ul>
      </Card>

      <ParamsPanel project={project} est={est} set={set} />

      <Section title="Scoping details" open={open}>
        <ScopeStep project={project} est={est} set={set} />
      </Section>
      <Section title="Application details">
        <AppsStep project={project} set={set} />
      </Section>
      <Section title="Rates, risk and delivery">
        <DeliveryStep project={project} est={est} set={set} />
      </Section>
      <Section title="Details used in the documents">
        <BasicsStep project={project} est={est} set={set} />
      </Section>
    </>
  );
}
