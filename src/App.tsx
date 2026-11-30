import { useEffect, useMemo, useState } from "react";
import { AppsStep } from "./components/apps";
import { BasicsStep } from "./components/basics";
import { ContextStep, type ContextDoc } from "./components/context";
import { DeliveryStep } from "./components/delivery";
import { LibraryView } from "./components/library";
import { ParamsPanel } from "./components/params";
import { Disclaimer, ReviewStep } from "./components/review";
import { ScopeStep } from "./components/scope";
import { newProject } from "./lib/defaults";
import { calculate } from "./lib/engine";
import { money, num } from "./lib/format";
import { importWorksheet } from "./lib/import";
import type { Project } from "./lib/model";

const STEPS = [
  { id: "context", label: "Context and documents" },
  { id: "basics", label: "Basics and team" },
  { id: "apps", label: "Applications" },
  { id: "scope", label: "Scoping details" },
  { id: "delivery", label: "Rates and risk" },
  { id: "review", label: "Review and documents" },
];

const DRAFT_KEY = "scoping-studio:draft:v2";

function loadDraft(): Project {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      const base = newProject();
      return { ...base, ...d, params: { ...base.params, ...d.params } };
    }
  } catch {
    /* ignore corrupt draft */
  }
  return newProject();
}

export default function App() {
  const [project, setProject] = useState<Project>(loadDraft);
  const [step, setStep] = useState("context");
  const [library, setLibrary] = useState(false);
  const [docs, setDocs] = useState<ContextDoc[]>([]);
  const [applied, setApplied] = useState<Set<string>>(new Set());
  const [importNotes, setImportNotes] = useState<string[]>([]);
  const [applyNotes, setApplyNotes] = useState<string[]>([]);

  const est = useMemo(() => calculate(project), [project]);
  useEffect(() => localStorage.setItem(DRAFT_KEY, JSON.stringify(project)), [project]);

  const set = (fn: (p: Project) => Project) => setProject((p) => fn(p));
  const idx = STEPS.findIndex((s) => s.id === step);
  const go = (id: string) => {
    setLibrary(false);
    setStep(id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const gapsFor = (id: string) => est.gaps.filter((g) => g.step === id).length;
  const reset = () => {
    if (confirm("Start a new scope? The current draft and dropped documents will be cleared.")) {
      setProject(newProject());
      setDocs([]);
      setApplied(new Set());
      setImportNotes([]);
      setApplyNotes([]);
      go("context");
    }
  };
  const onImport = async (f: File) => {
    try {
      const r = await importWorksheet(f);
      setProject(r.project);
      setImportNotes(r.notes);
    } catch (e) {
      setImportNotes([`Could not read that file as an estimation worksheet: ${(e as Error).message}`]);
    }
  };

  const pl = est.roles.find((r) => r.key === "pl")!;
  const imp = est.roles.find((r) => r.key === "imp")!;

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <div className="logo" aria-hidden>
            <svg viewBox="0 0 32 32" width="22" height="22"><path d="M7 21l6-11 5 8 3-5 4 8" stroke="#fff" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </div>
          <div>
            <strong>PS Scoping Studio</strong>
            <span>ISC Services estimation, powered by the 4.2 worksheet logic</span>
          </div>
        </div>
        <div className="row">
          <button className="btn ghost" onClick={reset}>New scope</button>
          <button className={`btn ${library ? "primary" : ""}`} onClick={() => setLibrary((l) => !l)}>Connector library</button>
        </div>
      </header>

      {library ? (
        <main className="content solo"><LibraryView onClose={() => setLibrary(false)} /></main>
      ) : (
        <div className="page">
          <section className="titlecard">
            <div className="title-row">
              <h1>{project.customerName.trim() || "New scoping project"}</h1>
              <span className={`status ${est.ready ? "ready" : "draft"}`}>{est.ready ? "Ready for documents" : `Draft - ${est.gaps.length} open question${est.gaps.length === 1 ? "" : "s"}`}</span>
            </div>
            <nav className="tabs" aria-label="Scoping steps">
              {STEPS.map((s) => {
                const gaps = s.id === "review" ? est.gaps.length : gapsFor(s.id);
                return (
                  <button key={s.id} className={`tab ${step === s.id ? "active" : ""}`} onClick={() => go(s.id)}>
                    {s.label}
                    {s.id === "context" && docs.length > 0 && <span className="badge ok">{docs.length}</span>}
                    {s.id !== "context" && gaps > 0 && <span className="badge">{gaps}</span>}
                  </button>
                );
              })}
            </nav>
          </section>
          <div className="pagehead">
            <div>
              <h1 className="page-title">Project LOE Scoping</h1>
              <p className="sub">Level-of-effort estimate for <strong>{project.customerName.trim() || "your customer"}</strong>, computed by the ISC Services Estimation Worksheet 4.2 logic. Draft changes stay in this browser.</p>
            </div>
          </div>
        <div className="layout">
          <main className="content">
            <ParamsPanel project={project} est={est} set={set} />
            {step === "context" && (
              <ContextStep
                project={project}
                docs={docs}
                setDocs={setDocs}
                applied={applied}
                setApplied={setApplied}
                setProject={setProject}
                onImport={onImport}
                importNotes={importNotes}
                applyNotes={applyNotes}
                setApplyNotes={setApplyNotes}
              />
            )}
            {step === "basics" && <BasicsStep project={project} est={est} set={set} />}
            {step === "apps" && <AppsStep project={project} set={set} />}
            {step === "scope" && <ScopeStep project={project} est={est} set={set} />}
            {step === "delivery" && <DeliveryStep project={project} est={est} set={set} />}
            {step === "review" && <ReviewStep project={project} est={est} goto={go} />}
            <div className="pager">
              <button className="btn" disabled={idx === 0} onClick={() => go(STEPS[idx - 1].id)}>Back</button>
              {idx < STEPS.length - 1 && <button className="btn primary" onClick={() => go(STEPS[idx + 1].id)}>Continue</button>}
            </div>
          </main>

          <aside className="summary">
            <div className="sum-card">
              <div className="sum-title">{est.ready ? "Estimate" : "Estimate (provisional)"}</div>
              <div className="sum-big">{money(est.totalCost, est.currency)}</div>
              <div className="sum-rows">
                <div><span>Total hours</span><strong>{num(est.totalHours)}</strong></div>
                <div><span>Duration</span><strong>{est.weeks} wks</strong></div>
                <div><span>Implementers</span><strong>{project.params.impCount}</strong></div>
                <div><span>PM hours / week</span><strong>{pl.perWeek}</strong></div>
                <div><span>Implementer hrs</span><strong>{num(imp.hours)}</strong></div>
                <div><span>Applications</span><strong>{project.apps.reduce((s, a) => s + (a.qty || 0), 0)}</strong></div>
              </div>
              {!est.ready ? (
                <button className="gapbtn" onClick={() => go("review")}>{est.gaps.length} open question{est.gaps.length === 1 ? "" : "s"} - figures are provisional</button>
              ) : (
                <button className="btn primary full" onClick={() => go("review")}>Review and generate documents</button>
              )}
              {est.warnings.some((w) => w.level === "warn") && <div className="sum-warn">{est.warnings.filter((w) => w.level === "warn").length} review flag(s)</div>}
              <Disclaimer />
            </div>
          </aside>
        </div>
        </div>
      )}
    </div>
  );
}
