import { DISCLAIMER, money, num } from "../lib/format";
import type { Estimate, Project } from "../lib/model";
import { customerFromTitle } from "../lib/branding";
import { logoKey, logoStatus } from "../lib/logoverify";
import { Card } from "./controls";
import { FlagsCard } from "./flags";
import { setAcknowledged } from "../lib/flags";
import { ReasonField, changedAssumptions, formatAdjust } from "./assumptions";
import { PresentationStep } from "./presentation";
import { SowStep } from "./sow";
import { SummaryView } from "./summary";
import { WhatIfReviewCard, useWhatIfReport } from "./whatifnote";

export function Disclaimer() {
  return <p className="disclaimer">{DISCLAIMER}</p>;
}

export function ReviewStep({
  project,
  est,
  set,
  goto,
  onDownload,
  busy,
  onEditLogo,
}: {
  project: Project;
  est: Estimate;
  set: (fn: (p: Project) => Project) => void;
  goto: (s: string) => void;
  onDownload: (kind: "pdf" | "docx") => void;
  busy: "" | "pdf" | "docx";
  onEditLogo: () => void;
}) {
  const customer = customerFromTitle(project.title).trim() || project.customerName.trim();
  const status = logoStatus(project, customer);
  const check = project.logoCheck;
  const wi = useWhatIfReport(project, est);
  return (
    <>
      {wi && <WhatIfReviewCard report={wi} cur={est.currency} onOpen={() => goto("whatif")} />}
      {project.logo && (status === "unconfirmed" || status === "stale") && check && (
        <Card title="Check the customer logo">
          <div className="logo-check">
            <div className="logo-box"><img src={project.logo} alt="" /></div>
            <div>
              <p>
                {status === "stale"
                  ? `The customer name or region changed after this logo was picked. Check it still belongs to ${customer}.`
                  : `This logo was picked automatically and has not been confirmed. It will appear on the documents you generate. Check it belongs to ${customer}`}
                {status === "unconfirmed" && <> (matched to {check.domain}), as businesses with similar names are easy to mix up.</>}
              </p>
              <div className="row">
                <button className="btn small primary" onClick={() => set((p) => (p.logoCheck ? { ...p, logoCheck: { ...p.logoCheck, status: "confirmed", checkedFor: logoKey(customer, p.region) } } : p))}>Yes, this is the right logo</button>
                <button className="btn small" onClick={onEditLogo}>Review matches or replace</button>
              </div>
            </div>
          </div>
        </Card>
      )}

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

      {est.warnings.length > 0 && <FlagsCard project={project} est={est} set={set} goto={goto} />}

      {(() => {
        const changed = changedAssumptions(est);
        const ackKey = changed.length ? `assumptions-changed:${changed.map((a) => a.id).join("|")}` : "";
        const acked = ackKey !== "" && (project.ackFlags ?? []).includes(ackKey);
        if (acked)
          return (
            <Card
              title={`Assumptions changed (${changed.length}) - acknowledged`}
              subtitle="Collapsed for now. Restore to review the changes and edit their reasons."
              aside={<button type="button" className="btn small" onClick={() => set((p) => setAcknowledged(p, ackKey, false))}>Restore</button>}
            />
          );
        return (
          <Card
            title={`Assumptions changed (${changed.length})`}
            subtitle={changed.length === 0 ? "No assumptions have been changed from the recommended values." : "Assumptions you moved away from the recommended value, and why. Edit a reason here or on the Refine Assumptions tab."}
            aside={changed.length > 0 ? <button type="button" className="btn small" onClick={() => set((p) => setAcknowledged(p, ackKey, true))}>Acknowledge</button> : undefined}
          >
            {changed.length > 0 && (
              <ul className="changed-list">
                {changed.map((a) => (
                  <li key={a.id}>
                    <span className="changed-text">{a.text}</span>
                    <span className="changed-diff">Recommended {formatAdjust(a, a.base ?? 0)}, now {formatAdjust(a, a.value ?? 0)}.</span>
                    <ReasonField id={a.id} project={project} set={set} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        );
      })()}

      <div className="review-docs">
      <Card
        title="Budgetary Quote"
        subtitle="Customer quote with executive summary, scope, timeline and fees."
      >
        <dl className="quote-facts">
          <div><dt>Customer</dt><dd>{project.customerName.trim() || "Not set"}</dd></div>
          <div><dt>Applications</dt><dd>{num(project.apps.reduce((n, a) => n + (a.qty > 0 ? a.qty : 0), 0))}</dd></div>
          <div><dt>Duration</dt><dd>{est.weeks} wks</dd></div>
          <div><dt>Hours</dt><dd>{num(est.totalHours)}</dd></div>
          <div><dt>Time and materials</dt><dd>{money(est.totalCost, est.currency)}</dd></div>
          {project.includeFixedPrice && <div><dt>Fixed price</dt><dd>{money(est.ffp.cost, est.currency)}</dd></div>}
        </dl>
        <p className="quote-includes"><strong>Includes:</strong> executive summary, scope of work, assumptions, timeline and fees.</p>
        <label className="check quote-ffp">
          <input type="checkbox" checked={!!project.includeFixedPrice} onChange={(e) => set((p) => ({ ...p, includeFixedPrice: e.target.checked }))} />
          <span>Include a fixed-price option <span className="muted">(30% above time and materials). Only add if the customer asks.</span></span>
        </label>
        {!est.ready && <p className="needs">Answer the {est.gaps.length} required question(s) above to unlock the quote.</p>}
        <div className="card-actions">
          <button className="btn primary" disabled={!est.ready || !!busy} onClick={() => onDownload("pdf")}>
            {busy === "pdf" ? "Building PDF..." : "Download PDF"}
          </button>
          <button className="btn primary" disabled={!est.ready || !!busy} onClick={() => onDownload("docx")}>
            {busy === "docx" ? "Building Word document..." : "Download Word (.docx)"}
          </button>
        </div>
      </Card>

        <PresentationStep project={project} est={est} />
        <SowStep project={project} est={est} />
      </div>

      <Card title={est.ready ? "Estimate summary" : "Estimate summary (provisional)"}>
        <SummaryView project={project} est={est} dense />
      </Card>

    </>
  );
}
