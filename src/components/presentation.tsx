import { useEffect, useMemo, useState } from "react";
import type { Estimate, Project } from "../lib/model";
import { download } from "../lib/timelineexport";
import { Card } from "./controls";

const slug = (s: string) => s.trim().replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "project";

export function PresentationStep({ project, est }: { project: Project; est: Estimate }) {
  const [pricing, setPricing] = useState(true);
  const [hours, setHours] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [outline, setOutline] = useState<string[]>([]);

  const opts = useMemo(() => ({ pricing, hours }), [pricing, hours]);

  useEffect(() => {
    if (!est.ready) {
      setOutline([]);
      return;
    }
    void import("../lib/pptx").then(({ planDeck }) => setOutline(planDeck(project, est, opts).map((s) => s.title)));
  }, [project, est, opts]);

  const generate = async () => {
    setBusy(true);
    setError("");
    try {
      const { buildDeck } = await import("../lib/pptx");
      const blob = await buildDeck(project, est, opts);
      download(blob, `${slug(project.customerName || project.projectName)}-proposal.pptx`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The presentation could not be built");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title="PowerPoint presentation"
      subtitle="Build a customer-ready PowerPoint deck for a sales conversation, using the SailPoint template."
      aside={
        <button className="btn small primary" disabled={!est.ready || busy} onClick={() => void generate()}>
          {busy ? "Building deck..." : "Download PowerPoint (.pptx)"}
        </button>
      }
    >
      {error && <div className="notice" role="alert">{error}</div>}
      {!est.ready ? (
        <div className="empty">The presentation is available once the scope is ready. Answer the open questions on the Start tab and add at least one application.</div>
      ) : (
        <div className="deck">
          <div className="deck-opts">
            <label className="check">
              <input type="checkbox" checked={pricing} onChange={(e) => setPricing(e.target.checked)} />
              <span>
                <strong>Include pricing</strong>
                <span className="muted"> Investment slide with fees by role and the total. Contingency detail and internal margins are never shown.</span>
              </span>
            </label>
            <label className="check">
              <input type="checkbox" checked={hours} onChange={(e) => setHours(e.target.checked)} />
              <span>
                <strong>Include effort by area</strong>
                <span className="muted"> Hours and weeks for each part of the work.</span>
              </span>
            </label>
          </div>
          <h3 className="deck-h">Slides in this deck ({outline.length})</h3>
          <ol className="deck-outline">
            {outline.map((t, i) => (
              <li key={`${t}-${i}`}>{t}</li>
            ))}
          </ol>
          <p className="muted">
            The deck opens in PowerPoint with the SailPoint theme, fonts and layouts. Review it before sharing: the timeline is an indicative plan, and the figures are budgetary.
          </p>
        </div>
      )}
    </Card>
  );
}
