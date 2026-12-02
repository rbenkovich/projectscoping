import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { runSearch } from "../lib/tabsearch";
import type { Estimate, Project } from "../lib/model";
import { AppsStep } from "./apps";
import { BasicsStep } from "./basics";
import { Card } from "./controls";
import { DeliveryStep } from "./delivery";
import { ScopeStep } from "./scope";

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
      <Card
        title="Assumptions made for you"
      >
        <ul className="assumed">
          {est.assumptions.map((a) => (
            <li key={a.id}>{a.text}</li>
          ))}
        </ul>
      </Card>

      <Section title="Scoping details" open={open}>
        <ScopeStep project={project} est={est} set={set} />
      </Section>
      <Section title="Application details">
        <AppsStep project={project} set={set} />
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
