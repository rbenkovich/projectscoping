import { useEffect, useRef, useState, type ReactNode } from "react";
import { regionName } from "../data/regions";
import { DISCLAIMER, money, num } from "../lib/format";
import { FAST_HEADCOUNT_FACTOR } from "../lib/engine";
import type { Estimate, Project } from "../lib/model";
import { partnerSummary } from "../lib/partner";
import { FlagButtons } from "./flags";
import { WhatIfChip, useWhatIfReport } from "./whatifnote";

function Flash({ v, children }: { v: string | number; children: ReactNode }) {
  return (
    <span key={String(v)} className="flash">
      {children}
    </span>
  );
}

export function useDelta(value: number) {
  const prev = useRef(value);
  const [delta, setDelta] = useState(0);
  useEffect(() => {
    if (Math.abs(value - prev.current) > 0.5) {
      setDelta(value - prev.current);
      prev.current = value;
      const t = setTimeout(() => setDelta(0), 6000);
      return () => clearTimeout(t);
    }
  }, [value]);
  return delta;
}

interface Props {
  project: Project;
  est: Estimate;
  compact?: boolean;
  dense?: boolean;
  part?: "side" | "detail";
  onGaps?: () => void;
  onResolve?: (step: string) => void;
  onAck?: (id: string) => void;
}

function Section({ title, open, children, meta }: { title: string; open?: boolean; children: ReactNode; meta?: ReactNode }) {
  return (
    <details className="sum-sec" open={open}>
      <summary>
        <span>{title}</span>
        {meta && <span className="sum-meta">{meta}</span>}
      </summary>
      <div className="sum-body">{children}</div>
    </details>
  );
}

function zeroed(e: Estimate): Estimate {
  return {
    ...e,
    assumptions: [],
    hoursPerWeek: 0,
    perDay: 0,
    roles: e.roles.map((r) => ({ ...r, count: 0, perWeek: 0, rate: 0 })),
    ffp: { ...e.ffp, uplift: 0, baseRate: 0, upliftRate: 0, dailyRate: 0 },
  };
}

export function SummaryView({ project, est: live, compact = false, dense = false, part = "side", onGaps, onResolve, onAck }: Props) {
  const side = part === "side";
  const blank = !project.apps.some((a) => a.qty > 0);
  const est = blank ? zeroed(live) : live;
  const P = blank
    ? { ...project.params, testingPct: 0, overheadPct: 0, paceSaFast: 0, paceImpFast: 0, paceSaMed: 0, paceImpMed: 0, extraPmWeeks: 0, designWeeks: 0 }
    : project.params;
  const cur = est.currency;
  const open = !compact;
  const partner = blank ? null : partnerSummary(project, est);
  const wi = useWhatIfReport(project, live);
  const delta = useDelta(est.totalCost);
  const hoursDelta = useDelta(est.totalHours);
  const pl = est.roles.find((r) => r.key === "pl")!;
  const lead = est.roles.find((r) => r.key === "lead")!;
  const rateLabel = blank ? "-" : P.hourlyRate !== null ? `Custom hourly rate (${cur})` : P.rateLocation ? `${regionName(project)} (${cur})` : `${project.migration ? "Blended - migration" : "Blended - standard"} (${cur})`;
  const extraWeeks = P.extraPmWeeks + P.designWeeks;
  const paceLabel = P.pace === "fast" ? "Fast" : P.pace === "medium" ? "Medium" : "Not set";

  return (
    <div className={`sumview${dense ? " dense" : ""}`}>
      {side && (
      <div className="sum-head">
        {!dense && <div className="sum-title">{est.ready ? "Live estimate" : "Live estimate (provisional)"}</div>}
        <div className={`sum-big${money(est.totalCost, cur).length > 14 ? " xlong" : money(est.totalCost, cur).length > 10 ? " long" : ""}`}>
          <Flash v={Math.round(est.totalCost)}>{money(est.totalCost, cur)}</Flash>
          {delta !== 0 && <span className={`delta ${delta > 0 ? "up" : "down"}`}>{delta > 0 ? "+" : "-"}{money(Math.abs(delta), cur)}</span>}
        </div>
        {wi && side && <WhatIfChip report={wi} cur={cur} onOpen={onResolve ? () => onResolve("whatif") : undefined} />}
        <div className="sum-stats">
          <div><span>Total hours</span><strong><Flash v={est.totalHours}>{num(est.totalHours)}</Flash></strong>{hoursDelta !== 0 && <em className={hoursDelta > 0 ? "up" : "down"}>{hoursDelta > 0 ? "+" : ""}{num(hoursDelta)}</em>}</div>
          <div><span>Duration</span><strong><Flash v={est.weeks}>{est.weeks} wks</Flash></strong></div>
          <div><span>Rate / day</span><strong><Flash v={Math.round(est.perDay)}>{money(est.perDay, cur)}</Flash></strong></div>
        </div>
        {onGaps && !est.ready && (
          <button className="gapbtn" onClick={onGaps}>{est.gaps.length} required answer{est.gaps.length === 1 ? "" : "s"} left - figures are provisional</button>
        )}
        {est.warnings.filter((w) => w.level === "warn" && !(project.ackFlags ?? []).includes(w.id)).map((w) => (
          <div className="sum-flag" key={w.id}>
            <span>{w.text}</span>
            {(onResolve || onAck) && (
              <FlagButtons id={w.id} onResolve={onResolve} onAck={onAck} short />
            )}
          </div>
        ))}
      </div>
      )}

      {side && partner && (
      <Section title="Partner sub-contracting (internal)" open meta={money(partner.margin, cur)}>
        <table className="tbl mini">
          <tbody>
            <tr><td>Partner work at customer rates ({partner.rows.map((r) => r.label).join(", ")})</td><td className="r">{money(partner.atCustomerRates, cur)}</td></tr>
            <tr><td>Cost of the partner</td><td className="r">{money(partner.partnerCost, cur)}</td></tr>
            <tr className="tot"><td>SailPoint margin ({partner.marginPct}%)</td><td className="r">{money(partner.margin, cur)}</td></tr>
          </tbody>
        </table>
      </Section>
      )}

      {side && (
      <Section title="Resourcing and fees" open meta={`${num(est.totalHours)} hrs`}>
        <table className="tbl mini">
          <thead><tr><th>Role</th><th className="r">#</th><th className="r">Hrs/wk</th><th className="r">Wks</th><th className="r">Hours</th><th className="r">Rate</th><th className="r">Cost</th></tr></thead>
          <tbody>
            {est.roles.filter((r) => !dense || r.hours > 0 || est.roles.every((x) => x.hours === 0)).map((r) => (
              <tr key={r.key} className={r.hours === 0 ? "zero" : ""}>
                <td title={r.sku}>{r.name.replace(" (large projects)", "")}</td>
                <td className="r">{r.count}</td>
                <td className="r">{r.perWeek || "-"}</td>
                <td className="r">{r.weeks || "-"}</td>
                <td className="r"><Flash v={r.hours}>{num(r.hours)}</Flash></td>
                <td className="r">{money(r.rate, cur)}</td>
                <td className="r"><Flash v={Math.round(r.cost)}>{money(r.cost, cur)}</Flash></td>
              </tr>
            ))}
            {est.otherExpenses > 0 && <tr><td colSpan={6}>Expenses</td><td className="r">{money(est.otherExpenses, cur)}</td></tr>}
            {est.weekendCost > 0 && <tr><td colSpan={6}>Weekend go-live</td><td className="r">{money(est.weekendCost, cur)}</td></tr>}
            {est.skuLines.map((l) => (
              <tr key={l.sku}><td colSpan={6} title={l.name}>{l.sku}{l.qty > 1 ? ` x${l.qty}` : ""}</td><td className="r"><Flash v={Math.round(l.cost)}>{money(l.cost, cur)}</Flash></td></tr>
            ))}
          </tbody>
          <tfoot><tr><td colSpan={4}>Total</td><td className="r">{num(est.totalHours)}</td><td /><td className="r">{money(est.totalCost, cur)}</td></tr></tfoot>
        </table>
      </Section>
      )}

      {!side && <>
      <Section title="Summary estimate variables" open={open}>
        <table className="tbl mini">
          <tbody>
            <tr><td>Total implementation hours</td><td className="r"><Flash v={est.implHours}>{num(est.implHours)}</Flash></td></tr>
            <tr><td>Project pace</td><td className="r">{paceLabel}</td></tr>
            <tr><td>Project Lead hrs / week</td><td className="r"><Flash v={pl.perWeek}>{pl.perWeek}</Flash></td></tr>
            <tr><td>Leadership hrs / week</td><td className="r">{lead.perWeek}</td></tr>
            <tr><td>Rate basis</td><td className="r">{rateLabel}</td></tr>
            <tr><td>Testing / overhead allocation</td><td className="r">{P.testingPct}% / {P.overheadPct}%</td></tr>
            <tr><td>Contingency</td><td className="r">{blank ? 0 : Math.round((project.contingency ?? 0.2) * 100)}%</td></tr>
            <tr className="tot"><td>Total technical hours</td><td className="r"><Flash v={est.techHours}>{num(est.techHours)}</Flash></td></tr>
            <tr><td>Hours per week (resourcing)</td><td className="r">{est.hoursPerWeek}</td></tr>
            <tr><td>Additional weeks (PM + design)</td><td className="r">{extraWeeks}</td></tr>
            <tr className="tot"><td>Total weeks</td><td className="r"><Flash v={est.weeks}>{est.weeks}</Flash></td></tr>
          </tbody>
        </table>
      </Section>

      <Section title="SOW values" open={open}>
        <table className="tbl mini">
          <tbody>
            <tr><td>Hours for UAT</td><td className="r">{num(est.uatHours)}</td></tr>
            <tr><td>Hours for deployments</td><td className="r">{num(est.deployHours)}</td></tr>
            {est.expenses > 0 && <tr><td>Onsite kickoff expenses (not in total)</td><td className="r">{money(est.expenses, cur)}</td></tr>}
          </tbody>
        </table>
      </Section>

      <Section title="Project components" open meta={`${est.weeks} wks`}>
        <table className="tbl mini">
          <thead><tr><th>Component</th><th className="r">Hours</th><th className="r">Weeks</th></tr></thead>
          <tbody>
            {est.components.map((c) => (
              <tr key={c.label} className={c.hours === 0 ? "zero" : ""}>
                <td>{c.label}</td>
                <td className="r"><Flash v={c.hours}>{num(c.hours)}</Flash></td>
                <td className="r">{c.weeks ?? "N/A"}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td>Total</td><td className="r">{num(est.components.reduce((s, c) => s + c.hours, 0))}</td><td className="r">{est.weeks}</td></tr></tfoot>
        </table>
      </Section>

      <Section title="Connector onboarding summary" open={open}>
        <table className="tbl mini">
          <thead><tr><th>Source type</th><th className="r">Sources</th><th className="r">Avg hrs</th></tr></thead>
          <tbody>
            {est.sourcesSummary.map((s) => (
              <tr key={s.label} className={s.label === "Total" ? "tot" : s.count === 0 ? "zero" : ""}>
                <td>{s.label}</td><td className="r">{s.count}</td><td className="r">{num(s.avgHours)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {est.licensed.length > 0 && <p className="hint"><strong>License required:</strong> {est.licensed.join(", ")}.</p>}
        {est.vaMaybe.length > 0 && <p className="hint"><strong>May need a Virtual Appliance:</strong> {est.vaMaybe.join(", ")}.</p>}
      </Section>

      <Section title="Management time" open={open}>
        <table className="tbl mini">
          <thead><tr><th>Role</th><th className="r">Hours</th><th className="r">Cost</th></tr></thead>
          <tbody>
            <tr><td>Leadership oversight</td><td className="r">{num(lead.hours)}</td><td className="r">{money(lead.cost, cur)}</td></tr>
            <tr><td>Project Lead</td><td className="r">{num(pl.hours)}</td><td className="r">{money(pl.cost, cur)}</td></tr>
          </tbody>
          <tfoot><tr><td>Total</td><td className="r">{num(lead.hours + pl.hours)}</td><td className="r">{money(lead.cost + pl.cost, cur)}</td></tr></tfoot>
        </table>
      </Section>

      <Section title="Technical configuration by feature" open={open}>
        <table className="tbl mini">
          <thead><tr><th>Feature</th><th className="r">Req 15%</th><th className="r">Sol 15%</th><th className="r">Config 50%</th><th className="r">Test 20%</th><th className="r">Hrs</th><th className="r">Wks</th></tr></thead>
          <tbody>
            {est.features.map((f) => (
              <tr key={f.label} className={f.label === "Total" ? "tot" : f.hours === 0 ? "zero" : ""}>
                <td>{f.label.replace(" (foundation and advanced configuration)", "")}</td>
                <td className="r">{num(f.requirements)}</td><td className="r">{num(f.solution)}</td><td className="r">{num(f.config)}</td><td className="r">{num(f.unitTest)}</td>
                <td className="r"><Flash v={f.hours}>{num(f.hours)}</Flash></td><td className="r">{f.weeks}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title="Fixed-fee (FFP) guidance" open={open}>
        <table className="tbl mini">
          <tbody>
            <tr><td>Time and materials total</td><td className="r">{money(est.totalCost - est.skuCost, cur)}</td></tr>
            <tr><td>Fixed-price uplift</td><td className="r">{est.ffp.uplift}%</td></tr>
            <tr><td>Total hours</td><td className="r">{num(est.ffp.hours)}</td></tr>
            <tr><td>T&amp;M / fixed-price hourly rate</td><td className="r">{money(est.ffp.baseRate, cur, 2)} / {money(est.ffp.upliftRate, cur, 2)}</td></tr>
            <tr><td>Fixed-price daily rate</td><td className="r">{money(est.ffp.dailyRate, cur)}</td></tr>
            {est.skuCost > 0 && <tr><td>Fixed-fee packages (no uplift)</td><td className="r">{money(est.skuCost, cur)}</td></tr>}
            <tr className="tot"><td>Total FFP cost</td><td className="r"><Flash v={Math.round(est.ffp.cost)}>{money(est.ffp.cost, cur)}</Flash></td></tr>
          </tbody>
        </table>
      </Section>

      <Section title="Delivery assurance and pace" open={open}>
        <table className="tbl mini">
          <tbody>
            <tr><td>Additional Solution Architect hours (over 12 wks)</td><td className="r">{num(est.roles.find((r) => r.key === "asa")!.hours)}</td></tr>
            <tr><td>Architect / implementer hrs per week (each person)</td><td className="r">{P.paceSaMed} / {P.paceImpMed}</td></tr>
            <tr><td>Implementers at Fast pace</td><td className="r">{Math.ceil(P.impCount * FAST_HEADCOUNT_FACTOR)} (from {P.impCount})</td></tr>
          </tbody>
        </table>
      </Section>

      {project.migration && (
        <Section title="Migration Phase 0 recommendation" open={open}>
          <table className="tbl mini">
            <tbody>
              <tr><td>Application score</td><td className="r">{est.phase0.score}</td></tr>
              <tr><td>Recommendation (bulk hours)</td><td className="r">{est.phase0.hours === "NA" ? "NA" : `${est.phase0.hours} hrs`}</td></tr>
              <tr><td>Recommendation (advisory)</td><td className="r">{est.phase0.advisory}</td></tr>
            </tbody>
          </table>
        </Section>
      )}

      </>}

      <p className="disclaimer">{DISCLAIMER}</p>
    </div>
  );
}
