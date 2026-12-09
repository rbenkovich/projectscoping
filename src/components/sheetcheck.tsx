import { applyStep3, compareStep3, settingDiffs, type Step3Check } from "../lib/sheetcheck";
import { money } from "../lib/format";
import type { Estimate, Project } from "../lib/model";
import { Card } from "./controls";

interface Props {
  check: Step3Check;
  est: Estimate;
  project: Project;
  set: (fn: (p: Project) => Project) => void;
}

export function SheetCheck({ check, est, project, set }: Props) {
  const t = check.totals;
  if (!t) return null;
  const { comparable, match } = compareStep3(est, check);
  const diffs = settingDiffs(project, check);
  const waiting = project.params.pace === null && check.settings.pace !== null;
  const usd = (n: number) => money(n, "USD");

  return (
    <Card title="Scoping Studio check">
      <p className="hint">Scope came from Step 1 and Step 2 of {check.fileName}. Step 3 is only used to compare.</p>
      <table className="tbl mini">
        <thead>
          <tr><th></th><th>Studio</th><th>Imported Step 3</th></tr>
        </thead>
        <tbody>
          <tr><td>Total hours</td><td>{est.totalHours.toLocaleString()}</td><td>{t.hours.toLocaleString()}</td></tr>
          <tr><td>Weeks</td><td>{est.weeks}</td><td>{t.weeks}</td></tr>
          <tr><td>Total cost</td><td>{money(est.totalCost, est.currency)}</td><td>{usd(t.cost)}</td></tr>
        </tbody>
      </table>
      {match && <p className="ok-line">Matches the imported Step 3.</p>}
      {!match && !comparable && <p className="needs">Studio is showing {est.currency}; the imported file is in USD, so totals will differ.</p>}
      {!match && waiting && <p className="hint">Choose a pace to complete the comparison.</p>}
      {!match && diffs.length > 0 && (
        <>
          <div className="chips-label">Step 3 settings that differ</div>
          <ul className="notes">{diffs.map((d) => <li key={d}>{d}</li>)}</ul>
        </>
      )}
      {!match && (diffs.length > 0 || !comparable) && (
        <div className="row">
          <button className="btn" onClick={() => set((p) => applyStep3(p, check))}>Use the imported Step 3 settings</button>
        </div>
      )}
    </Card>
  );
}
