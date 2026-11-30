import { DISCLAIMER } from "../lib/format";
import { buildClientPdf, buildInternalPdf } from "../lib/pdf";
import type { Estimate, Project } from "../lib/model";
import { Card } from "./controls";
import { SummaryView } from "./summary";

const slug = (s: string) => s.trim().replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "project";

export function Disclaimer() {
  return <p className="disclaimer">{DISCLAIMER}</p>;
}

export function ReviewStep({ project, est, goto }: { project: Project; est: Estimate; goto: (s: string) => void }) {
  const base = slug(project.customerName || project.projectName);
  const internal = () => buildInternalPdf(project, est).save(`${base}-in-house-budget.pdf`);
  const client = () => buildClientPdf(project, est).save(`${base}-client-budget.pdf`);

  return (
    <>
      {!est.ready && (
        <Card title={`Required answers left (${est.gaps.length})`} subtitle="These are the only questions the Studio cannot assume. Figures are provisional and documents stay locked until they are answered.">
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

      <Card title={est.ready ? "Estimate summary" : "Estimate summary (provisional)"} subtitle="The full Step 3 Summary from the worksheet. The same figures update live in the panel beside every step.">
        <SummaryView project={project} est={est} />
      </Card>

      <Card title="Generate documents" subtitle="Would you like the In-House Budget Document, the Client Budget Document, or both? Each is a separate PDF that includes the mandatory disclaimer.">
        <div className="row wrap">
          <button className="btn primary" disabled={!est.ready} onClick={internal}>In-House Budget Document</button>
          <button className="btn primary" disabled={!est.ready} onClick={client}>Client Budget Document</button>
          <button className="btn" disabled={!est.ready} onClick={() => { internal(); setTimeout(client, 500); }}>Download both</button>
        </div>
        {!est.ready && <p className="needs">Answer the {est.gaps.length} required question(s) above to unlock documents.</p>}
      </Card>
    </>
  );
}
