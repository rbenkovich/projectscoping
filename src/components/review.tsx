import { DISCLAIMER } from "../lib/format";
import type { Estimate, Project } from "../lib/model";
import { Card } from "./controls";
import { PresentationStep } from "./presentation";
import { SummaryView } from "./summary";

export function Disclaimer() {
  return <p className="disclaimer">{DISCLAIMER}</p>;
}

export function ReviewStep({ project, est, goto }: { project: Project; est: Estimate; goto: (s: string) => void }) {
  return (
    <>
      {!est.ready && (
        <Card title={`Required answers left (${est.gaps.length})`}>
          <ul className="gaps">
            {est.gaps.map((g) => (
              <li key={g.id}>
                <span>{g.text}</span>
                <button className="btn small" onClick={() => goto(g.step)}>Answer</button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {est.warnings.length > 0 && (
        <Card title="Review flags">
          <ul className="warns">
            {est.warnings.map((w) => <li key={w.id} className={w.level}>{w.text}</li>)}
          </ul>
        </Card>
      )}

      <Card title={est.ready ? "Estimate summary" : "Estimate summary (provisional)"}>
        <SummaryView project={project} est={est} />
      </Card>

      <PresentationStep project={project} est={est} />
    </>
  );
}
