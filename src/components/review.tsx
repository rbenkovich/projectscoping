import { DISCLAIMER } from "../lib/format";
import type { Estimate, Project } from "../lib/model";
import { Card } from "./controls";
import { PresentationStep } from "./presentation";
import { SummaryView } from "./summary";

export function Disclaimer() {
  return <p className="disclaimer">{DISCLAIMER}</p>;
}

export function ReviewStep({
  project,
  est,
  goto,
  onDownload,
  busy,
}: {
  project: Project;
  est: Estimate;
  goto: (s: string) => void;
  onDownload: (kind: "pdf" | "docx") => void;
  busy: "" | "pdf" | "docx";
}) {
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

      <div className="review-top">
      <Card
        title="Budgetary Quote"
        subtitle="Customer quote with executive summary, scope, timeline and fees."
      >
        <div className="row wrap">
          <button className="btn primary" disabled={!est.ready || !!busy} onClick={() => onDownload("pdf")}>
            {busy === "pdf" ? "Building PDF..." : "Download PDF"}
          </button>
          <button className="btn primary" disabled={!est.ready || !!busy} onClick={() => onDownload("docx")}>
            {busy === "docx" ? "Building Word document..." : "Download Word (.docx)"}
          </button>
        </div>
        {!est.ready && <p className="needs">Answer the {est.gaps.length} required question(s) above to unlock the quote.</p>}
      </Card>

        <PresentationStep project={project} est={est} />
      </div>

      <Card title={est.ready ? "Estimate summary" : "Estimate summary (provisional)"}>
        <SummaryView project={project} est={est} dense />
      </Card>

    </>
  );
}
