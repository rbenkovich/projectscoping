import { useState } from "react";
import type { Estimate, Project } from "../lib/model";
import { Card, NumInput, Q, YesNo } from "./controls";
import { ContextStep, type ContextDoc } from "./context";
import type { Step3Check } from "../lib/sheetcheck";
import { SheetCheck } from "./sheetcheck";
import { RegionPicker } from "./region";
import { money } from "../lib/format";
import { DEFAULT_PARTNER_MARGIN, PARTNER_ROLES, partnerSummary } from "../lib/partner";
import type { Partner, PartnerRole } from "../lib/model";

function currencySymbol(code: string): string {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency: code, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((x) => x.type === "currency")?.value ?? code;
  } catch {
    return code;
  }
}

type SetFn = (fn: (p: Project) => Project) => void;

interface Props {
  project: Project;
  est: Estimate;
  set: SetFn;
  setProject: (p: Project) => void;
  docs: ContextDoc[];
  setDocs: React.Dispatch<React.SetStateAction<ContextDoc[]>>;
  applied: Set<string>;
  setApplied: React.Dispatch<React.SetStateAction<Set<string>>>;
  onImport: (f: File, quiet?: boolean) => Promise<boolean>;
  sheetCheck: Step3Check | null;
  importNotes: string[];
  applyNotes: string[];
  setApplyNotes: (n: string[]) => void;
  go: (step: string) => void;
}

function RateInput({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="numwrap" style={{ width: 110 }}>
      <input
        type="number"
        inputMode="decimal"
        aria-label="Hourly rate"
        min={0}
        value={draft ?? (value === null ? "" : String(value))}
        onChange={(e) => {
          setDraft(e.target.value);
          const n = Number(e.target.value);
          onChange(e.target.value !== "" && Number.isFinite(n) && n > 0 ? n : null);
        }}
        onBlur={() => setDraft(null)}
      />
    </div>
  );
}

export function StartStep(props: Props) {
  const { project, est, set, go } = props;
  const P = project.params;
  const gap = (...ids: string[]) => est.gaps.find((g) => ids.includes(g.id));
  const regionGap = gap("region", "fx");
  const setPartner = (patch: Partial<Partner>) =>
    set((p) => ({ ...p, partner: { on: false, roles: ["pm", "arch"] as PartnerRole[], margin: DEFAULT_PARTNER_MARGIN, ...p.partner, ...patch } }));

  return (
    <>
      <ContextStep
        project={project}
        docs={props.docs}
        setDocs={props.setDocs}
        applied={props.applied}
        setApplied={props.setApplied}
        setProject={props.setProject}
        onImport={props.onImport}
        importNotes={props.importNotes}
        applyNotes={props.applyNotes}
        setApplyNotes={props.setApplyNotes}
      />

      {props.sheetCheck && <SheetCheck check={props.sheetCheck} est={est} project={project} set={set} />}

      <Card title="Quick questions">
        <div className="qlist">
          <Q label="Country and hourly rate" required={!!(regionGap || project.assumeDefaults)} missing={regionGap ? (regionGap.id === "fx" ? regionGap.text : "Required: choose the country. It sets the currency and rate card.") : false}>
            <div className="region-wrap">
              <div className="country-rate">
                <RegionPicker project={project} set={set} />
                <div className="rate-field">
                  <span className="cur-sym">{currencySymbol(est.currency)}</span>
                  <RateInput
                    value={P.hourlyRate ?? est.roles.find((r) => r.key === "imp")?.rate ?? null}
                    onChange={(v) => set((p) => ({ ...p, params: { ...p.params, hourlyRate: v } }))}
                  />
                  <span className="cur-code">{est.currency}</span>
                </div>
              </div>
            </div>
          </Q>
          <Q label="Project management" optional hint="PM Light is about 4 hours a week of Project Lead time. PM Heavy is about 20. Leave it blank to use the default for whether the customer provides a PM.">
            <div className="seg pm" role="group" aria-label="Project management level">
              {([["PM Light (~4 hrs/wk)", 4], ["PM Heavy (~20 hrs/wk)", 20]] as const).map(([label, hrs]) => (
                <button
                  key={hrs}
                  type="button"
                  className={P.pmOverride === hrs ? "on" : ""}
                  onClick={() => set((p) => ({ ...p, params: { ...p.params, pmOverride: p.params.pmOverride === hrs ? null : hrs } }))}
                >
                  {label}
                </button>
              ))}
            </div>
          </Q>
          <Q label="How many Go-Lives?" optional hint="Planned go-live releases to production. One is usual.">
            <NumInput
              value={project.inputs[88] ?? null}
              min={0}
              width={110}
              placeholder={project.assumeDefaults ? String(est.lines[88]?.e ?? 1) : "Enter"}
              onChange={(v) => set((p) => ({ ...p, inputs: { ...p.inputs, 88: v } }))}
            />
          </Q>
          <Q label="Is there a 3rd tenant?" optional hint="For example development, test and production. Adds 80 hours of effort, spread across the team and shown as its own line.">
            <YesNo value={project.thirdTenant ?? null} onChange={(v) => set((p) => ({ ...p, thirdTenant: v }))} />
          </Q>
          <Q label="Partner sub-contracting?" optional hint="A SailPoint partner delivers some of the work. SailPoint keeps a margin on it (about 30%). The customer price does not change.">
            <YesNo value={project.partner?.on ?? null} onChange={(v) => setPartner({ on: v })} />
          </Q>
        </div>
        {project.partner?.on && <PartnerPanel project={project} est={est} setPartner={setPartner} />}
      </Card>
    </>
  );
}

function PartnerPanel({ project, est, setPartner }: { project: Project; est: Estimate; setPartner: (patch: Partial<Partner>) => void }) {
  const partner = project.partner!;
  const sum = partnerSummary(project, est);
  const cur = est.currency;
  const toggle = (k: PartnerRole) => setPartner({ roles: partner.roles.includes(k) ? partner.roles.filter((r) => r !== k) : [...partner.roles, k] });
  return (
    <div className="partner-panel">
      <strong>What is the partner doing?</strong>
      <div className="flags">
        {PARTNER_ROLES.map((r) => (
          <button key={r.key} type="button" role="checkbox" aria-checked={partner.roles.includes(r.key)} className={`flag ${partner.roles.includes(r.key) ? "on" : ""}`} onClick={() => toggle(r.key)}>
            {partner.roles.includes(r.key) ? "\u2713 " : ""}{r.label}
          </button>
        ))}
      </div>
      <label className="field">
        <span className="field-label">SailPoint margin on the partner's work</span>
        <NumInput value={partner.margin} max={100} width={96} suffix="%" onChange={(v) => setPartner({ margin: v ?? 0 })} />
      </label>
      {sum && (
        <>
          <table className="tbl mini">
            <thead><tr><th>Partner does</th><th className="r">Hours</th><th className="r">At customer rates</th></tr></thead>
            <tbody>
              {sum.rows.map((r) => <tr key={r.key}><td>{r.label}</td><td className="r">{Math.round(r.hours)}</td><td className="r">{money(r.value, cur)}</td></tr>)}
            </tbody>
          </table>
          <div className="partner-tiles">
            <div><span>Partner work at customer rates</span><strong>{money(sum.atCustomerRates, cur)}</strong><em>{Math.round(sum.hours)} hrs</em></div>
            <div><span>Cost of the partner</span><strong>{money(sum.partnerCost, cur)}</strong></div>
            <div className="good"><span>SailPoint margin</span><strong>{money(sum.margin, cur)}</strong><em>{sum.marginPct}% of the partner work, {sum.shareOfTotal.toFixed(1)}% of the project total</em></div>
          </div>
        </>
      )}
      <p className="hint">Internal only. This never appears in the quote, Word document or PowerPoint.</p>
    </div>
  );
}
