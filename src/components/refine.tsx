import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { runSearch } from "../lib/tabsearch";
import type { AdjustItem, Estimate, Project } from "../lib/model";
import { BasicsStep } from "./basics";
import { Card, PaceChoice, Q, YesNo } from "./controls";
import { DeliveryStep } from "./delivery";
import { ScopeStep } from "./scope";
import { ReasonField, formatAdjust } from "./assumptions";

type SetFn = (fn: (p: Project) => Project) => void;

function Section({ title, hint, open, children }: { title: string; hint?: string; open?: boolean; children: ReactNode }) {
  return (
    <details className="refine-sec" open={open}>
      <summary>
        <span className="refine-title">{title}</span>
        <span className="refine-hint">{hint}</span>
      </summary>
      <div className="refine-body">{children}</div>
    </details>
  );
}

function applyAdjust(p: Project, id: string, v: number): Project {
  const setP = (patch: Partial<Project["params"]>) => ({ ...p, params: { ...p.params, ...patch } });
  if (id.startsWith("row-")) return { ...p, inputs: { ...p.inputs, [Number(id.slice(4))]: v } };
  switch (id) {
    case "sa": return setP({ saCount: v });
    case "imp": return setP({ impCount: v });
    case "pm": return setP({ pmOverride: v === (p.clientPm === false ? p.params.pmNoClient : p.params.pmWithClient) ? null : v });
    case "contingency": return { ...p, contingency: v / 100 };
    case "testing": return setP({ testingPct: v });
    case "overhead": return setP({ overheadPct: v });
    case "rate": return setP({ hourlyRate: v });
    case "third-tenant": return { ...p, thirdTenant: v === 1 };
    default: return p;
  }
}

function AssumptionRow({ item, project, set, onChange }: { item: AdjustItem; project: Project; set: SetFn; onChange: (v: number) => void }) {
  const { value, min = 0, max, step = 1 } = item;
  const clamp = (n: number) => Math.max(min, max !== undefined ? Math.min(max, n) : n);
  return (
    <li className={`assume-row${item.changed ? " changed" : ""}`}>
      <div className="assume-line">
        <span className="assume-text">{item.text}</span>
        {value !== null && (
          <span className="assume-ctl" role="group" aria-label={`Adjust: ${item.text}`}>
            <button type="button" className="btn small" aria-label="Decrease" disabled={value <= min} onClick={() => onChange(clamp(value - step))}>-</button>
            <span className="assume-val">{formatAdjust(item, value)}</span>
            <button type="button" className="btn small" aria-label="Increase" disabled={max !== undefined && value >= max} onClick={() => onChange(clamp(value + step))}>+</button>
          </span>
        )}
      </div>
      {item.changed && <ReasonField id={item.id} project={project} set={set} />}
    </li>
  );
}

export function RefineStep({ project, est, set }: { project: Project; est: Estimate; set: SetFn }) {
  const open = est.gaps.some((g) => g.step === "refine");
  const [query, setQuery] = useState("");
  const [count, setCount] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const searching = query.trim().length > 0;

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const n = runSearch(el, query);
    if (n !== count) setCount(n);
  });

  return (
    <div className="refine-root" ref={root}>
      <div className="refine-search" data-role="search" role="search">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search this tab: assumptions, parameters, rates, applications..."
          aria-label="Search this tab"
        />
        {searching && (
          <>
            <span className="refine-count" aria-live="polite">{count === 0 ? "No matches" : `${count} match${count === 1 ? "" : "es"}`}</span>
            <button type="button" className="linkbtn" onClick={() => setQuery("")}>Clear</button>
          </>
        )}
      </div>
      <Card title="Delivery assumptions" subtitle="The customer project manager and the pace are assumed. Change them here if they do not fit.">
        <div className="qlist">
          <Q label="Migration from IdentityIQ?" required missing={est.gaps.some((g) => g.id === "migration") ? "Required: choose Yes or No." : false} hint="Yes uses the migration multipliers and the migration blended rate.">
            <YesNo value={project.migration} onChange={(v) => set((p) => ({ ...p, migration: v }))} />
          </Q>
          <Q label="Customer provides a project manager?" hint="Assumed yes. Choose No if SailPoint has to cover project management; Project Lead hours go up.">
            <YesNo value={project.clientPm !== false} onChange={(v) => set((p) => ({ ...p, clientPm: v }))} />
          </Q>
          <Q label="Pace" hint="Assumed medium. Fast puts more people on each week for a shorter duration.">
            <PaceChoice value={project.params.pace ?? "medium"} onChange={(v) => set((p) => ({ ...p, params: { ...p.params, pace: v } }))} />
          </Q>
        </div>
      </Card>
      <Card
        title="Assumptions made for you"
      >
        <ul className="assumed adjustable">
          {est.adjustable.map((a) => (
            <AssumptionRow key={a.id} item={a} project={project} set={set} onChange={(v) => set((p) => applyAdjust(p, a.id, v - (a.offset ?? 0)))} />
          ))}
          {est.assumptions
            .filter((a) => a.id !== "team" && a.id !== "third-tenant" && !est.adjustable.some((x) => x.id === a.id))
            .map((a) => (
              <li key={a.id} className="assume-row"><span className="assume-text">{a.text}</span></li>
            ))}
        </ul>
      </Card>

      <Section title="Scoping details" open={open}>
        <ScopeStep project={project} est={est} set={set} />
      </Section>
      <Section title="Rates, risk and delivery">
        <DeliveryStep project={project} est={est} set={set} />
      </Section>
      <Section title="Details used in the documents">
        <BasicsStep project={project} est={est} set={set} />
      </Section>
    </div>
  );
}
