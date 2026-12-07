import { useEffect, useState } from "react";
import type { Estimate, Project } from "../lib/model";
import { download } from "../lib/timelineexport";
import { Card } from "./controls";

const slug = (s: string) => s.trim().replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "project";

export function SowStep({ project, est }: { project: Project; est: Estimate }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [counts, setCounts] = useState<{ assumptions: number; outOfScope: number } | null>(null);

  useEffect(() => {
    if (!est.ready) {
      setCounts(null);
      return;
    }
    void import("../lib/sow").then(({ sowStats }) => setCounts(sowStats(project, est)));
  }, [project, est]);

  const generate = async () => {
    setBusy(true);
    setError("");
    try {
      const { buildSowDocx } = await import("../lib/sow");
      download(await buildSowDocx(project, est), `${slug(project.customerName || project.projectName)}-sow.docx`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The statement of work could not be built");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title="Statement of work"
      subtitle="On the SailPoint SOW template: sources, services, resourcing and fees, assumptions, change management and signatures."
    >
      {error && <div className="notice" role="alert">{error}</div>}
      {!est.ready ? (
        <div className="empty">The statement of work is available once the scope is ready. Answer the open questions and add at least one application.</div>
      ) : (
        <p className="muted">
          Word format. Includes {counts?.assumptions ?? "..."} assumptions and {counts?.outOfScope ?? "..."} out-of-scope clauses built from your calculator settings. Open it in Word and accept the prompt to update fields so the contents page numbers fill in.
        </p>
      )}
      <div className="card-actions">
        <button className="btn primary" disabled={!est.ready || busy} onClick={() => void generate()}>
          {busy ? "Building SOW..." : "Download SOW (.docx)"}
        </button>
      </div>
    </Card>
  );
}
