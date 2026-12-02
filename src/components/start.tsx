import type { Estimate, Pace, Project } from "../lib/model";
import { Card, NumInput, Q, YesNo } from "./controls";
import { ContextStep, type ContextDoc } from "./context";
import { COUNTRY_BY_CODE } from "../data/countries";
import { suggestRegion } from "../lib/company";
import type { Step3Check } from "../lib/sheetcheck";
import { SheetCheck } from "./sheetcheck";
import { applyRegion, RegionPicker } from "./region";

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

function PaceChoice({ value, onChange }: { value: Pace | null; onChange: (v: Pace) => void }) {
  return (
    <div className="seg" role="group">
      <button type="button" className={value === "fast" ? "on" : ""} onClick={() => onChange("fast")}>Fast</button>
      <button type="button" className={value === "medium" ? "on" : ""} onClick={() => onChange("medium")}>Medium</button>
    </div>
  );
}

export function StartStep(props: Props) {
  const { project, est, set, go } = props;
  const P = project.params;
  const suggested = suggestRegion(project.customer);
  const gap = (...ids: string[]) => est.gaps.find((g) => ids.includes(g.id));
  const regionGap = gap("region", "fx");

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
                  <NumInput
                    value={P.hourlyRate}
                    width={110}
                    placeholder={String(est.roles.find((r) => r.key === "imp")?.rate ?? "")}
                    onChange={(v) => set((p) => ({ ...p, params: { ...p.params, hourlyRate: v && v > 0 ? v : null } }))}
                  />
                  <span className="cur-code">{est.currency}</span>
                </div>
              </div>
              {suggested && suggested !== project.region && (
                <button className="chip suggest-chip" onClick={() => applyRegion(set, suggested)}>
                  Company looks to be in {COUNTRY_BY_CODE[suggested]?.name ?? suggested}: use it
                </button>
              )}
            </div>
          </Q>
          <Q label="Migration from IdentityIQ?" required missing={gap("migration") ? "Required: choose Yes or No." : false}>
            <YesNo value={project.migration} onChange={(v) => set((p) => ({ ...p, migration: v }))} />
          </Q>
          <Q label="Customer provides a project manager?" required missing={gap("clientpm") ? "Required: choose Yes or No." : false}>
            <YesNo value={project.clientPm} onChange={(v) => set((p) => ({ ...p, clientPm: v }))} />
          </Q>
          <Q label="Pace" required missing={gap("pace") ? "Required: choose Fast or Medium." : false}>
            <PaceChoice value={P.pace} onChange={(v) => set((p) => ({ ...p, params: { ...p.params, pace: v } }))} />
          </Q>
          <Q label="How many Go-Lives?" optional hint="Planned go-live releases to production. One is usual.">
            <NumInput
              value={project.inputs[88] ?? null}
              min={0}
              width={110}
              placeholder={project.assumeDefaults ? String((est.lines[88]?.e ?? 1) - (project.thirdTenant ? 1 : 0)) : "Enter"}
              onChange={(v) => set((p) => ({ ...p, inputs: { ...p.inputs, 88: v } }))}
            />
          </Q>
          <Q label="Is there a 3rd tenant?" optional hint="For example development, test and production. Adds one extra go-live release for the additional tenant.">
            <YesNo value={project.thirdTenant ?? null} onChange={(v) => set((p) => ({ ...p, thirdTenant: v }))} />
          </Q>
        </div>
      </Card>
    </>
  );
}
