import { useEffect, useMemo, useState } from "react";
import { AppsStep } from "./components/apps";
import { BasicsStep } from "./components/basics";
import { ContextStep, type ContextDoc } from "./components/context";
import { DeliveryStep } from "./components/delivery";
import { LibraryView } from "./components/library";
import { ParamsPanel } from "./components/params";
import { ReviewStep } from "./components/review";
import { ScopeDialog, type ScopeMeta } from "./components/scopedialog";
import { ScopeStep } from "./components/scope";
import { SummaryView } from "./components/summary";
import { customerFromTitle, extractBrandColor, fetchLogo, THEME_KEYS, themeVars } from "./lib/branding";
import { newProject, uid } from "./lib/defaults";
import { calculate } from "./lib/engine";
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

const LIST_KEY = "scoping-studio:scopes:v1";
const CURRENT_KEY = "scoping-studio:current:v1";
const LEGACY_DRAFT_KEY = "scoping-studio:draft:v2";

interface SavedScope {
  id: string;
  project: Project;
  updated: number;
}

interface Store {
  list: SavedScope[];
  current: string;
}

function hydrate(raw: Partial<Project> | undefined): Project {
  const base = newProject();
  return { ...base, ...raw, params: { ...base.params, ...raw?.params } };
}

function loadStore(): Store {
  const fresh = (project: Project): Store => {
    const id = uid();
    return { list: [{ id, project, updated: Date.now() }], current: id };
  };
  try {
    const list: SavedScope[] = (JSON.parse(localStorage.getItem(LIST_KEY) ?? "[]") as SavedScope[]).map((s) => ({
      ...s,
      project: hydrate(s.project),
    }));
    if (list.length) {
      const cur = localStorage.getItem(CURRENT_KEY);
      return { list, current: list.some((s) => s.id === cur) ? cur! : list[0].id };
    }
    const legacy = localStorage.getItem(LEGACY_DRAFT_KEY);
    return fresh(legacy ? hydrate(JSON.parse(legacy)) : newProject());
  } catch {
    return fresh(newProject());
  }
}

export default function App() {
  const [store, setStore] = useState<Store>(loadStore);
  const [step, setStep] = useState("context");
  const [library, setLibrary] = useState(false);
  const [dialog, setDialog] = useState<null | "new" | "edit">(null);
  const [docs, setDocs] = useState<ContextDoc[]>([]);
  const [applied, setApplied] = useState<Set<string>>(new Set());
  const [importNotes, setImportNotes] = useState<string[]>([]);
  const [applyNotes, setApplyNotes] = useState<string[]>([]);

  const project = useMemo(
    () => store.list.find((s) => s.id === store.current)?.project ?? newProject(),
    [store],
  );
  const est = useMemo(() => calculate(project), [project]);

  useEffect(() => {
    localStorage.setItem(LIST_KEY, JSON.stringify(store.list));
    localStorage.setItem(CURRENT_KEY, store.current);
  }, [store]);

  useEffect(() => {
    const root = document.documentElement.style;
    THEME_KEYS.forEach((k) => root.removeProperty(k));
    Object.entries(themeVars(project.brandColor)).forEach(([k, v]) => root.setProperty(k, v));
  }, [project.brandColor]);

  const patchScope = (id: string, fn: (p: Project) => Project, touch = true) =>
    setStore((s) => ({
      ...s,
      list: s.list.map((x) => (x.id === id ? { ...x, project: fn(x.project), updated: touch ? Date.now() : x.updated } : x)),
    }));

  const setProject = (v: Project | ((p: Project) => Project)) =>
    patchScope(store.current, typeof v === "function" ? v : () => v);
  const set = (fn: (p: Project) => Project) => setProject(fn);

  const idx = STEPS.findIndex((s) => s.id === step);
  const go = (id: string) => {
    setLibrary(false);
    setStep(id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const gapsFor = (id: string) => est.gaps.filter((g) => g.step === id).length;

  const clearSession = () => {
    setDocs([]);
    setApplied(new Set());
    setImportNotes([]);
    setApplyNotes([]);
  };

  const fillLogo = async (id: string, website: string) => {
    const url = await fetchLogo(website);
    if (!url) return;
    const color = await extractBrandColor(url);
    patchScope(id, (p) => (p.logo ? p : { ...p, logo: url, brandColor: color }), false);
  };

  const createScope = (m: ScopeMeta) => {
    const id = uid();
    const p: Project = {
      ...newProject(),
      title: m.title,
      website: m.website,
      logo: m.logo,
      brandColor: m.brandColor,
      customerName: customerFromTitle(m.title),
    };
    setStore((s) => ({ current: id, list: [{ id, project: p, updated: Date.now() }, ...s.list] }));
    clearSession();
    setDialog(null);
    setStep("context");
    setLibrary(false);
    if (!m.logo && m.website) void fillLogo(id, m.website);
  };

  const editScope = (m: ScopeMeta) => {
    const websiteChanged = m.website !== project.website;
    patchScope(store.current, (p) => ({
      ...p,
      title: m.title,
      website: m.website,
      logo: m.logo,
      brandColor: m.brandColor,
      customerName: p.customerName === customerFromTitle(p.title) ? customerFromTitle(m.title) : p.customerName,
    }));
    setDialog(null);
    if (!m.logo && websiteChanged && m.website) void fillLogo(store.current, m.website);
  };

  const openScope = (id: string) => {
    if (id === store.current) return;
    setStore((s) => ({ ...s, current: id }));
    clearSession();
    setStep("context");
    setLibrary(false);
  };

  const deleteScope = () => {
    if (!confirm(`Delete "${project.title || project.customerName || "this scope"}"? This cannot be undone.`)) return;
    setStore((s) => {
      const rest = s.list.filter((x) => x.id !== s.current);
      if (rest.length) return { list: rest, current: rest[0].id };
      const id = uid();
      return { list: [{ id, project: newProject(), updated: Date.now() }], current: id };
    });
    clearSession();
    setStep("context");
  };

  const onImport = async (f: File) => {
    try {
      const r = await importWorksheet(f);
      setProject((p) => ({
        ...r.project,
        title: p.title,
        website: p.website,
        logo: p.logo,
        brandColor: p.brandColor,
        customerName: p.title ? r.project.customerName || customerFromTitle(p.title) : r.project.customerName,
      }));
      setImportNotes(r.notes);
    } catch (e) {
      setImportNotes([`Could not read that file as an estimation worksheet: ${(e as Error).message}`]);
    }
  };

  const scopes = [...store.list].sort((a, b) => b.updated - a.updated);
  const headline = project.title.trim() || project.customerName.trim() || "New scoping project";

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <div className="logo" aria-hidden>
            <svg viewBox="0 0 32 32" width="22" height="22"><path d="M7 21l6-11 5 8 3-5 4 8" stroke="#fff" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </div>
          <div>
            <strong>SailPoint PS Scoping Studio</strong>
            <span>ISC Services estimation, powered by the 4.2 worksheet logic</span>
          </div>
        </div>
        <div className="row">
          <label className="scope-picker">
            <span>Scope</span>
            <select value={store.current} onChange={(e) => openScope(e.target.value)} aria-label="Saved scoping projects">
              {scopes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.project.title.trim() || s.project.customerName.trim() || "Untitled scope"}
                </option>
              ))}
            </select>
          </label>
          <button className="btn primary" onClick={() => setDialog("new")}>New scoping project</button>
          <button className={`btn ${library ? "primary" : ""}`} onClick={() => setLibrary((l) => !l)}>Connector library</button>
        </div>
      </header>

      {library ? (
        <main className="content solo"><LibraryView onClose={() => setLibrary(false)} /></main>
      ) : (
        <div className="page">
          <section className="titlecard">
            <div className="title-row">
              {project.logo && <img className="client-logo" src={project.logo} alt={`${headline} logo`} />}
              <h1>{headline}</h1>
              <span className={`status ${est.ready ? "ready" : "draft"}`}>{est.ready ? "Ready for documents" : `Draft - ${est.gaps.length} open question${est.gaps.length === 1 ? "" : "s"}`}</span>
              <button className="btn small ghost title-edit" onClick={() => setDialog("edit")}>Edit name and logo</button>
              <button className="btn small ghost danger" onClick={deleteScope}>Delete scope</button>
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
              <h1 className="page-title">SailPoint PS Scoping Studio</h1>
              <p className="sub">Level-of-effort estimate for <strong>{project.customerName.trim() || "your customer"}</strong>, computed by the ISC Services Estimation Worksheet 4.2 logic. Drafts are saved in this browser.</p>
            </div>
          </div>
          <div className="layout">
            <main className="content">
              {step !== "context" && <ParamsPanel project={project} est={est} set={set} />}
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
              {step === "context" && <ParamsPanel project={project} est={est} set={set} />}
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
              <SummaryView project={project} est={est} compact onGaps={() => go("review")} />
            </aside>
          </div>
        </div>
      )}

      {dialog && (
        <ScopeDialog
          mode={dialog}
          initial={
            dialog === "new"
              ? { title: "", website: "", logo: null, brandColor: null }
              : { title: project.title, website: project.website, logo: project.logo, brandColor: project.brandColor }
          }
          onSave={dialog === "new" ? createScope : editScope}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
