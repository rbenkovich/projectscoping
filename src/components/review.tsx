import { DISCLAIMER, money, num } from "../lib/format";
import { buildClientPdf, buildInternalPdf } from "../lib/pdf";
import type { Estimate, Project } from "../lib/model";
import { Card } from "./controls";

const slug = (s: string) => s.trim().replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "project";

export function Disclaimer() {
  return <p className="disclaimer">{DISCLAIMER}</p>;
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="kpi">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

export function ReviewStep({ project, est, goto }: { project: Project; est: Estimate; goto: (s: string) => void }) {
  const base = slug(project.customerName || project.projectName);
  const internal = () => buildInternalPdf(project, est).save(`${base}-in-house-budget.pdf`);
  const client = () => buildClientPdf(project, est).save(`${base}-client-budget.pdf`);
  const cur = est.currency;
  const pl = est.roles.find((r) => r.key === "pl")!;

  return (
    <>
      {!est.ready && (
        <Card title={`Open questions (${est.gaps.length})`} subtitle="The Studio does not assume answers. Figures below are provisional until every item is resolved, and documents stay locked.">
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

      <Card title={est.ready ? "Estimate summary" : "Estimate summary (provisional)"} subtitle={`${project.customerName || "Customer"} - ${project.migration ? "Migration" : "Standard"} project - ${project.params.pace === "fast" ? "Fast" : project.params.pace === "medium" ? "Medium" : "pace not set"}`}>
        <div className="kpis">
          <Kpi label="Total hours" value={num(est.totalHours)} />
          <Kpi label={`Total cost (${cur})`} value={money(est.totalCost + est.expenses * 0, cur)} />
          <Kpi label="Duration" value={`${est.weeks} weeks`} />
          <Kpi label="Rate per day" value={money(est.perDay, cur)} />
        </div>
        <h3>Resourcing and fees</h3>
        <table className="tbl">
          <thead><tr><th>Role</th><th>SKU</th><th className="r">Resources</th><th className="r">Hrs / week</th><th className="r">Weeks</th><th className="r">Hours</th><th className="r">Rate</th><th className="r">Cost</th></tr></thead>
          <tbody>
            {est.roles.map((r) => (
              <tr key={r.key}>
                <td>{r.name}</td><td className="muted">{r.sku}</td><td className="r">{r.count}</td>
                <td className="r">{r.perWeek || "-"}</td><td className="r">{r.weeks || "-"}</td>
                <td className="r">{num(r.hours)}</td><td className="r">{money(r.rate, cur)}</td><td className="r">{money(r.cost, cur)}</td>
              </tr>
            ))}
            {est.weekendCost > 0 && <tr><td colSpan={7}>Weekend go-live</td><td className="r">{money(est.weekendCost, cur)}</td></tr>}
          </tbody>
          <tfoot><tr><td colSpan={5}>Total</td><td className="r">{num(est.totalHours)}</td><td /><td className="r">{money(est.totalCost, cur)}</td></tr></tfoot>
        </table>
        <p className="hint">
          Project Lead: {pl.perWeek} hrs/week for {pl.weeks} weeks. Implementation {num(est.implHours)} hrs + testing {num(est.testingHours)} + overhead {num(est.overheadHours)} = {num(est.techHours)} technical hours, delivered at {est.hoursPerWeek} hrs/week.
          {est.expenses > 0 ? ` Onsite kickoff expenses (not in total): ${money(est.expenses, "USD")}.` : ""}
        </p>

        <h3>Project components</h3>
        <table className="tbl">
          <thead><tr><th>Component</th><th className="r">Hours</th><th className="r">Weeks</th></tr></thead>
          <tbody>
            {est.components.map((c) => (
              <tr key={c.label}><td>{c.label}</td><td className="r">{num(c.hours)}</td><td className="r">{c.weeks ?? "N/A"}</td></tr>
            ))}
          </tbody>
          <tfoot><tr><td>Total</td><td className="r">{num(est.components.reduce((s, c) => s + c.hours, 0))}</td><td className="r">{est.weeks}</td></tr></tfoot>
        </table>
        <Disclaimer />
      </Card>

      <details className="card sect">
        <summary><h2>Technical configuration by feature</h2></summary>
        <table className="tbl">
          <thead><tr><th>Feature</th><th className="r">Requirements 15%</th><th className="r">Solution 15%</th><th className="r">Config 50%</th><th className="r">Test 20%</th><th className="r">Hours</th><th className="r">Weeks</th></tr></thead>
          <tbody>
            {est.features.map((f) => (
              <tr key={f.label} className={f.label === "Total" ? "tot" : ""}>
                <td>{f.label}</td><td className="r">{num(f.requirements)}</td><td className="r">{num(f.solution)}</td><td className="r">{num(f.config)}</td><td className="r">{num(f.unitTest)}</td><td className="r">{num(f.hours)}</td><td className="r">{f.weeks}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>

      <details className="card sect">
        <summary><h2>Connector onboarding summary</h2></summary>
        <table className="tbl">
          <thead><tr><th>Source type</th><th className="r">Sources</th><th className="r">Avg hrs / source</th></tr></thead>
          <tbody>
            {est.sourcesSummary.map((s) => <tr key={s.label}><td>{s.label}</td><td className="r">{s.count}</td><td className="r">{num(s.avgHours)}</td></tr>)}
          </tbody>
        </table>
        {est.licensed.length > 0 && <p className="hint"><strong>License required:</strong> {est.licensed.join(", ")}.</p>}
        {est.vaMaybe.length > 0 && <p className="hint"><strong>May require a Virtual Appliance:</strong> {est.vaMaybe.join(", ")}.</p>}
      </details>

      {project.migration && (
        <details className="card sect">
          <summary><h2>Migration Phase 0 recommendation</h2></summary>
          <p>Application score <strong>{est.phase0.score}</strong>. Recommended Phase 0: <strong>{est.phase0.hours === "NA" ? "Advisory Large" : `${est.phase0.hours} hours`}</strong> (bulk hours) or <strong>{est.phase0.advisory}</strong> (advisory). Advisory is preferred for the contract term where possible.</p>
        </details>
      )}

      <details className="card sect">
        <summary><h2>Fixed-fee guidance (FFP)</h2></summary>
        <table className="tbl">
          <tbody>
            <tr><td>Uplift</td><td className="r">{est.ffp.uplift}%</td></tr>
            <tr><td>Project weeks</td><td className="r">{est.ffp.weeks}</td></tr>
            <tr><td>PM hours (40 hrs/week)</td><td className="r">{num(est.ffp.pmHours)}</td></tr>
            <tr><td>Total hours</td><td className="r">{num(est.ffp.hours)}</td></tr>
            <tr><td>Base hourly rate (average)</td><td className="r">{money(est.ffp.baseRate, cur, 2)}</td></tr>
            <tr><td>FFP uplift rate</td><td className="r">{money(est.ffp.upliftRate, cur, 2)}</td></tr>
            <tr><td>FFP daily rate</td><td className="r">{money(est.ffp.dailyRate, cur)}</td></tr>
            <tr className="tot"><td>Total FFP cost</td><td className="r">{money(est.ffp.cost, cur)}</td></tr>
          </tbody>
        </table>
      </details>

      <Card title="Generate documents" subtitle="Would you like the In-House Budget Document, the Client Budget Document, or both? Each is a separate PDF that includes the mandatory disclaimer.">
        <div className="row wrap">
          <button className="btn primary" disabled={!est.ready} onClick={internal}>In-House Budget Document</button>
          <button className="btn primary" disabled={!est.ready} onClick={client}>Client Budget Document</button>
          <button className="btn" disabled={!est.ready} onClick={() => { internal(); setTimeout(client, 500); }}>Download both</button>
        </div>
        {!est.ready && <p className="needs">Resolve the {est.gaps.length} open question(s) above to unlock documents.</p>}
      </Card>
    </>
  );
}
