import { useMemo, useState } from "react";
import { money, num } from "../lib/format";
import type { Estimate, Project } from "../lib/model";
import { Card } from "./controls";
import { SummaryView } from "./summary";

const COLORS = ["#1f4fd8", "#e0932b", "#1f9d63", "#8d6fd1", "#d6409f", "#2aa7c9", "#7b8ba8", "#c8553d", "#9aa83a", "#4a5568"];

interface Slice {
  label: string;
  value: number;
}

function arc(cx: number, cy: number, r: number, r0: number, a0: number, a1: number) {
  const p = (rad: number, a: number) => [cx + rad * Math.sin(a), cy - rad * Math.cos(a)];
  const [x0, y0] = p(r, a0);
  const [x1, y1] = p(r, a1);
  const [x2, y2] = p(r0, a1);
  const [x3, y3] = p(r0, a0);
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${x0} ${y0} A${r} ${r} 0 ${large} 1 ${x1} ${y1} L${x2} ${y2} A${r0} ${r0} 0 ${large} 0 ${x3} ${y3} Z`;
}

function Donut({ title, subtitle, data, fmt, unit, total }: { title: string; subtitle: string; data: Slice[]; fmt: (n: number) => string; unit: string; total?: string }) {
  const slices = data.filter((d) => d.value > 0);
  const sum = slices.reduce((s, d) => s + d.value, 0);
  const [hot, setHot] = useState<number | null>(null);
  let angle = 0;
  const R = 78;
  const r0 = 46;
  const paths = slices.map((d, i) => {
    const a0 = angle;
    angle += (d.value / sum) * Math.PI * 2;
    const full = slices.length === 1;
    return { d, i, path: full ? "" : arc(90, 90, R, r0, a0, angle), full };
  });

  return (
    <section className="chart-card">
      <h3>{title}</h3>
      <p className="hint">{subtitle}</p>
      {sum === 0 ? (
        <div className="empty small">Nothing to show yet.</div>
      ) : (
        <div className="chart-body">
          <svg viewBox="0 0 180 180" width="190" height="190" role="img" aria-label={`${title}: ${slices.map((s) => `${s.label} ${Math.round((s.value / sum) * 100)}%`).join(", ")}`}>
            {paths.map(({ d, i, path, full }) =>
              full ? (
                <g key={d.label}>
                  <circle cx="90" cy="90" r={(R + r0) / 2} fill="none" stroke={COLORS[i % COLORS.length]} strokeWidth={R - r0} />
                </g>
              ) : (
                <path
                  key={d.label}
                  d={path}
                  fill={COLORS[i % COLORS.length]}
                  stroke="#fff"
                  strokeWidth="1.5"
                  opacity={hot === null || hot === i ? 1 : 0.35}
                  onMouseEnter={() => setHot(i)}
                  onMouseLeave={() => setHot(null)}
                >
                  <title>{`${d.label}: ${fmt(d.value)} ${unit} (${Math.round((d.value / sum) * 100)}%)`}</title>
                </path>
              ),
            )}
            <text x="90" y="86" textAnchor="middle" className="chart-total">{hot !== null ? fmt(slices[hot].value) : total ?? fmt(sum)}</text>
            <text x="90" y="104" textAnchor="middle" className="chart-unit">{hot !== null ? `${Math.round((slices[hot].value / sum) * 100)}%` : unit}</text>
          </svg>
          <ul className="chart-legend">
            {slices.map((d, i) => (
              <li key={d.label} onMouseEnter={() => setHot(i)} onMouseLeave={() => setHot(null)} className={hot === i ? "hot" : ""}>
                <i style={{ background: COLORS[i % COLORS.length] }} />
                <span className="lbl">{d.label}</span>
                <span className="val">{fmt(d.value)}</span>
                <span className="pct">{Math.round((d.value / sum) * 100)}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export function BreakdownCharts({ project, est }: { project: Project; est: Estimate }) {
  const cur = est.currency;
  const blank = !project.apps.some((a) => a.qty > 0);
  const charts = useMemo(() => {
    const roles: Slice[] = est.roles.filter((r) => r.cost > 0).map((r) => ({ label: r.name.replace(" (large projects)", ""), value: r.cost }));
    if (est.weekendCost > 0) roles.push({ label: "Weekend go-live", value: est.weekendCost });
    est.skuLines.forEach((l) => roles.push({ label: l.sku, value: l.cost }));
    const roleHours: Slice[] = est.roles.filter((r) => r.hours > 0).map((r) => ({ label: r.name.replace(" (large projects)", ""), value: r.hours }));
    const work: Slice[] = est.components.filter((c) => c.hours > 0 && c.label !== "Total").map((c) => ({ label: c.label, value: c.hours }));
    const features: Slice[] = est.features.filter((f) => f.label !== "Total" && f.hours > 0).map((f) => ({ label: f.label.replace(" (foundation and advanced configuration)", ""), value: f.hours }));
    const sources: Slice[] = est.sourcesSummary.filter((s) => s.label !== "Total" && s.count > 0).map((s) => ({ label: s.label, value: s.count }));
    return { roles, roleHours, work, features, sources };
  }, [est]);

  if (blank || !est.totalHours) {
    return <div className="empty">Charts appear once there is something in scope. Add at least one application on the Applications tab.</div>;
  }
  return (
    <div className="chart-grid">
      <Donut title="Cost by role" subtitle="How the total fees are shared between the people on the project and any price book packages." data={charts.roles} fmt={(n) => money(n, cur)} unit={cur} total={money(est.totalCost, cur)} />
      <Donut title="Hours by role" subtitle="The same split in hours of effort rather than money." data={charts.roleHours} fmt={num} unit="hours" total={num(est.totalHours)} />
      <Donut title="Effort by kind of work" subtitle="Where the hours go: connecting systems, configuring, testing, deploying and management." data={charts.work} fmt={num} unit="hours" />
      <Donut title="Hours by feature" subtitle="Technical configuration effort by what is being delivered." data={charts.features} fmt={num} unit="hours" />
      <Donut title="Systems by complexity" subtitle="How many connected systems fall into each level of connection effort." data={charts.sources} fmt={(n) => String(n)} unit="systems" />
    </div>
  );
}

export function DetailStep({ project, est }: { project: Project; est: Estimate }) {
  const [view, setView] = useState<"tables" | "charts">("tables");
  return (
    <Card
      title="Detailed Breakdown"
      aside={
        <div className="seg" role="group" aria-label="View">
          <button className={view === "tables" ? "on" : ""} onClick={() => setView("tables")}>Tables</button>
          <button className={view === "charts" ? "on" : ""} onClick={() => setView("charts")}>Charts</button>
        </div>
      }
    >
      {view === "tables" ? <SummaryView project={project} est={est} part="detail" /> : <BreakdownCharts project={project} est={est} />}
    </Card>
  );
}
