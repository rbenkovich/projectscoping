import { useMemo, useState } from "react";
import { money, num } from "../lib/format";
import { buildKickoffBrief } from "../lib/kickoffbrief";
import { buildPackZip, forecastRows, risksFor, wbsRows } from "../lib/handover";
import { fileSlug } from "../lib/pdf";
import type { Estimate, Handover, Project } from "../lib/model";
import { engagementAssumptions, outOfScope } from "../lib/sow";
import { buildTimeline, shortDate } from "../lib/timeline";
import { download } from "../lib/timelineexport";

interface Props {
  project: Project;
  est: Estimate;
  set: (fn: (p: Project) => Project) => void;
  onClose: () => void;
}

const EMPTY: Handover = { oppId: "", manager: "", closedOn: "", closedWon: false };

export function HandoverDialog({ project, est, set, onClose }: Props) {
  const ho = project.handover ?? EMPTY;
  const setHo = (patch: Partial<Handover>) => set((p) => ({ ...p, handover: { ...(p.handover ?? EMPTY), ...patch } }));
  const [busy, setBusy] = useState<"" | "brief" | "pack">("");
  const [error, setError] = useState("");
  const tl = useMemo(() => buildTimeline(project, est), [project, est]);
  const wbs = useMemo(() => wbsRows(project, tl), [project, tl]);
  const forecast = useMemo(() => forecastRows(est), [est]);
  const assumptions = engagementAssumptions(project, est);
  const oos = outOfScope(project, est);
  const risks = risksFor(est);
  const ready = est.ready && ho.closedWon;
  const slug = fileSlug(project.customerName || project.title) + "-kickoff";
  const weeks = Math.max(1, Math.round(est.weeks));

  const run = async (kind: "brief" | "pack") => {
    setBusy(kind);
    setError("");
    try {
      const brief = await buildKickoffBrief(project, est);
      if (kind === "brief") download(brief, `${slug}-brief.docx`);
      else download(await buildPackZip(project, est, brief), `${slug}-delivery-readiness-pack.zip`);
    } catch (e) {
      setError(`Could not build the ${kind === "brief" ? "kickoff brief" : "pack"}: ${(e as Error).message}`);
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal handover" role="dialog" aria-modal="true" aria-labelledby="ho-title" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <h2 id="ho-title">Post Sales Handover Tasks</h2>
        <p className="hint">Hand the sold scope to delivery: a Delivery Readiness Pack for your PSA tool and an internal kickoff brief for the Engagement Manager.</p>

        <section className="ho-sec">
          <h3><span className="ho-num">1</span> Opportunity</h3>
          <p className="hint">The Studio cannot see Salesforce yet, so confirm here once the opportunity reaches Closed Won. That unlocks the pack.</p>
          <div className="ho-grid">
            <label className="field"><span className="field-label">Salesforce Opportunity ID</span><input value={ho.oppId} placeholder="006..." onChange={(e) => setHo({ oppId: e.target.value })} /></label>
            <label className="field"><span className="field-label">Engagement Manager</span><input value={ho.manager} placeholder="Name" onChange={(e) => setHo({ manager: e.target.value })} /></label>
            <label className="field"><span className="field-label">Closed Won on</span><input type="date" value={ho.closedOn} onChange={(e) => setHo({ closedOn: e.target.value })} /></label>
            <label className="field"><span className="field-label">Planned start date</span><input type="date" value={project.startDate ?? ""} onChange={(e) => set((p) => ({ ...p, startDate: e.target.value || undefined }))} /></label>
          </div>
          <label className="ho-closed">
            <input type="checkbox" checked={ho.closedWon} onChange={(e) => setHo({ closedWon: e.target.checked })} />
            <strong>The opportunity is Closed Won</strong>
            <span className="hint">The scope below is what was sold.</span>
          </label>
          {!project.startDate && <p className="hint warn">No start date is set, so the week dates in the pack will be empty. Week numbers are still included.</p>}
        </section>

        <section className="ho-sec">
          <h3><span className="ho-num">2</span> Delivery tool</h3>
          <div className="ho-tool on">
            <strong>Certinia (FinancialForce) PSA</strong>
            <span className="hint">Project, project task and assignment files with pse__ field names for Data Loader.</span>
          </div>
        </section>

        <section className="ho-sec">
          <h3><span className="ho-num">3</span> What is in the pack</h3>
          <div className="ho-stats">
            <div><strong>{wbs.length}</strong><span>WBS items</span></div>
            <div><strong>{forecast.length}</strong><span>Roles forecast</span></div>
            <div><strong>{weeks}</strong><span>Weeks</span></div>
            <div><strong>{assumptions.length}</strong><span>Assumptions</span></div>
            <div><strong>{oos.length}</strong><span>Out of scope</span></div>
          </div>

          <details className="adv">
            <summary>Work breakdown structure</summary>
            <table className="tbl mini ho-wbs">
              <thead><tr><th>WBS</th><th>Work package</th><th className="r">Weeks</th><th className="r">Dates</th><th className="r">Hours</th></tr></thead>
              <tbody>
                {wbs.map((r) => (
                  <tr key={r.id} className={r.level === 1 ? "tot" : ""}>
                    <td>{r.id}</td>
                    <td>{r.level === 2 ? `\u00a0\u00a0\u00a0${r.name}` : r.name}</td>
                    <td className="r">{r.startWeek}-{r.endWeek}</td>
                    <td className="r">{r.start ? `${shortDate(new Date(`${r.start}T00:00:00`))} to ${shortDate(new Date(`${r.end}T00:00:00`))}` : "-"}</td>
                    <td className="r">{num(r.hours)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>

          <details className="adv">
            <summary>Resource forecast by role and week</summary>
            <div className="ho-scroll">
              <table className="tbl mini">
                <thead><tr><th>Role</th><th className="r">Total</th>{Array.from({ length: weeks }, (_, i) => <th key={i} className="r">{i + 1}</th>)}</tr></thead>
                <tbody>
                  {forecast.map((f) => (
                    <tr key={f.name}><td>{f.name}</td><td className="r">{num(f.hours)}</td>{f.weekly.map((h, i) => <td key={i} className="r">{h || "-"}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>

          <details className="adv">
            <summary>Key assumptions and out of scope</summary>
            <div className="ho-lists">
              <div>
                <strong>Key assumptions</strong>
                <ul>{assumptions.map((a) => <li key={a}>{a}</li>)}</ul>
              </div>
              <div>
                <strong>Out of scope</strong>
                <ul>{oos.map((a) => <li key={a}>{a}</li>)}</ul>
                {risks.length > 0 && (<><strong>Risks and watch-points</strong><ul>{risks.map((a) => <li key={a}>{a}</li>)}</ul></>)}
              </div>
            </div>
          </details>
          <p className="hint">The assumptions and out-of-scope items are the same clauses that go into the SOW.</p>
        </section>

        <p className="hint">The Certinia files are built for Data Loader or your usual CSV import. Pushing straight into Certinia needs a connection that is not set up yet, so nothing is sent. Check the pse__ field names against your own org before loading.</p>
        {error && <p className="hint warn" role="alert">{error}</p>}

        <div className="modal-foot">
          <span className="hint">{money(est.totalCost, est.currency)} over {est.weeks} weeks</span>
          <span className="ho-actions">
            <button className="btn ghost" onClick={onClose}>Close</button>
            <button className="btn" disabled={!est.ready || !!busy} onClick={() => void run("brief")}>{busy === "brief" ? "Building brief..." : "Kickoff brief (.docx)"}</button>
            <button className="btn primary" disabled={!ready || !!busy} title={ready ? "Download the Certinia files, the readiness JSON and the kickoff brief" : "Mark the opportunity as Closed Won to unlock the pack"} onClick={() => void run("pack")}>
              {busy === "pack" ? "Building pack..." : "Download Delivery Readiness Pack (.zip)"}
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}
