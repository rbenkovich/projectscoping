import { useMemo } from "react";
import { money } from "../lib/format";
import type { Estimate, Project } from "../lib/model";
import { whatIfReport, type WhatIfReport } from "../lib/whatif";
import { Card } from "./controls";

const pct = (now: number, was: number) => (was === 0 ? "" : `${now - was >= 0 ? "+" : ""}${(((now - was) / was) * 100).toFixed(1)}%`);

export function useWhatIfReport(project: Project, est: Estimate): WhatIfReport | null {
  return useMemo(() => (project.whatIfBaseline ? whatIfReport(project, est) : null), [project, est]);
}

export function whatIfLines(r: WhatIfReport, cur: string): string[] {
  const out: string[] = [];
  if (r.deferred.length) out.push(`Deferred to Phase 2: ${r.deferred.join(", ")}.`);
  if (r.offshore > 0) out.push(`${r.offshore} implementer${r.offshore === 1 ? "" : "s"} offshore${r.offshoreRate !== null ? ` at ${money(r.offshoreRate, cur)}/hr` : ""}.`);
  if (r.rateCutPct > 0) out.push(`Hourly rates reduced by up to ${r.rateCutPct}%.`);
  return out;
}

export function WhatIfChip({ report, cur, onOpen }: { report: WhatIfReport; cur: string; onOpen?: () => void }) {
  return (
    <button type="button" className="wi-chip" onClick={onOpen} title="Open the What-If tab to undo or reset these changes">
      <strong>What-If applied</strong>
      <span>Was {money(report.originalPrice, cur)} ({pct(report.price, report.originalPrice)})</span>
    </button>
  );
}

export function WhatIfReviewCard({ report, cur, onOpen }: { report: WhatIfReport; cur: string; onOpen: () => void }) {
  const lines = whatIfLines(report, cur);
  return (
    <Card
      title="What-If changes are in this scope"
      subtitle="These changes are already included in the price, the timeline, the scope summary and every document you generate."
      aside={<button className="btn small" onClick={onOpen}>Open What-If</button>}
    >
      <table className="tbl wi-plan">
        <thead><tr><th>Measure</th><th className="r">Original</th><th className="r">Now</th><th className="r">Change</th></tr></thead>
        <tbody>
          <tr><td>Total price</td><td className="r">{money(report.originalPrice, cur)}</td><td className="r"><strong>{money(report.price, cur)}</strong></td><td className="r">{pct(report.price, report.originalPrice)}</td></tr>
          <tr><td>Effort</td><td className="r">{report.originalHours.toLocaleString()} hrs</td><td className="r">{report.hours.toLocaleString()} hrs</td><td className="r">{pct(report.hours, report.originalHours)}</td></tr>
          <tr><td>Duration</td><td className="r">{report.originalWeeks} wks</td><td className="r">{report.weeks} wks</td><td className="r" /></tr>
        </tbody>
      </table>
      {lines.length > 0 && <ul className="notes">{lines.map((l) => <li key={l}>{l}</li>)}</ul>}
    </Card>
  );
}
