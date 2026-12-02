import { useEffect, useMemo, useState } from "react";
import type { ContextDoc } from "./components/context";
import { LibraryView } from "./components/library";
import { RefineStep } from "./components/refine";
import { ReviewStep } from "./components/review";
import { ScopeDialog, type ScopeMeta } from "./components/scopedialog";
import { countryForLegacyRegion } from "./data/countries";
import { SfdcDialog } from "./components/sfdc";
import { buildOpportunity } from "./lib/salesforce";
import { Card } from "./components/controls";
import { AppsStep } from "./components/apps";
import { StartStep } from "./components/start";
import { SummaryView } from "./components/summary";
import { CustomerStep } from "./components/customer";
import { lookupCompany } from "./lib/company";
import { cleanDomain, customerFromTitle, extractBrandColor, findLogoByName, THEME_KEYS, themeVars } from "./lib/branding";
import { newProject, uid } from "./lib/defaults";
import { calculate } from "./lib/engine";
import type { Step3Check } from "./lib/sheetcheck";
import { importWorksheet } from "./lib/import";
import { buildSummaryPdf, fileSlug } from "./lib/pdf";
import type { Project } from "./lib/model";

const STEPS = [
  { id: "start", label: "Start" },
  { id: "apps", label: "Applications" },
  { id: "detail", label: "Detailed Breakdown" },
  { id: "customer", label: "Customer" },
  { id: "refine", label: "Refine assumptions (optional)" },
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
  const status = raw?.customer?.status === "fetching" ? "idle" : raw?.customer?.status;
  const params = { ...base.params, ...raw?.params };
  return {
    ...base,
    ...raw,
    region: countryForLegacyRegion(raw?.region ?? raw?.params?.rateLocation, params.currency),
    params,
    customer: { ...base.customer, ...raw?.customer, ...(status ? { status } : {}) },
    contacts: raw?.contacts ?? [],
  };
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
  const [step, setStep] = useState("start");
  const [library, setLibrary] = useState(false);
  const [dialog, setDialog] = useState<null | "edit">(null);
  const [sfdc, setSfdc] = useState(false);
  const [naming, setNaming] = useState(false);
  const [docs, setDocs] = useState<ContextDoc[]>([]);
  const [applied, setApplied] = useState<Set<string>>(new Set());
  const [importNotes, setImportNotes] = useState<string[]>([]);
  const [applyNotes, setApplyNotes] = useState<string[]>([]);
  const [sheetCheck, setSheetCheck] = useState<Step3Check | null>(null);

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
    setSheetCheck(null);
  };

  useEffect(() => {
    const id = store.current;
    const name = customerFromTitle(project.title).trim();
    if (name.length < 3 || (project.logo && !project.logoAuto) || project.logoAuto === name) return;
    const timer = setTimeout(async () => {
      const found = await findLogoByName(name);
      const color = found ? await extractBrandColor(found.logo) : null;
      patchScope(
        id,
        (p) => {
          if (customerFromTitle(p.title).trim() !== name || (p.logo && !p.logoAuto)) return p;
          if (!found) return p.logoAuto ? { ...p, logo: null, logoAuto: undefined, brandColor: null } : p;
          return { ...p, logo: found.logo, logoAuto: name, brandColor: color ?? p.brandColor };
        },
        false,
      );
      if (found) void findCompany(id, found.domain, true);
    }, 900);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.current, project.title]);

  const findCompany = async (id: string, website: string, force: boolean) => {
    const domain = cleanDomain(website);
    if (!domain.includes(".")) return;
    patchScope(id, (p) => ({ ...p, customer: { ...p.customer, domain, status: "fetching" } }), false);
    const r = await lookupCompany(domain);
    patchScope(
      id,
      (p) => {
        const c = p.customer;
        const take = (cur: string, next?: string) => ((force || !cur) && next ? next : cur);
        const addressTaken = (force || !c.address) && !!r.address;
        return {
          ...p,
          customer: {
            ...c,
            domain,
            status: r.status,
            sources: r.sources ?? c.sources,
            fetchedAt: r.fetchedAt ?? c.fetchedAt,
            foundEmails: r.foundEmails ?? c.foundEmails,
            country: take(c.country, r.country),
            addressGuessed: addressTaken ? !!r.addressGuessed : c.addressGuessed,
            officialName: take(c.officialName, r.officialName),
            description: take(c.description, r.description),
            address: take(c.address, r.address),
            phone: take(c.phone, r.phone),
            email: take(c.email, r.email),
            founded: take(c.founded, r.founded),
            employees: take(c.employees, r.employees),
            linkedin: take(c.linkedin, r.linkedin),
          },
        };
      },
      false,
    );
  };

  const lookupCompanyDetails = (domain: string, force: boolean) => void findCompany(store.current, domain, force);

  const createScope = (m: ScopeMeta) => {
    const id = uid();
    const p: Project = {
      ...newProject(),
      title: m.title,
      logo: m.logo,
      brandColor: m.brandColor,
      customerName: customerFromTitle(m.title),
    };
    setStore((s) => ({ current: id, list: [{ id, project: p, updated: Date.now() }, ...s.list] }));
    clearSession();
    setDialog(null);
    setStep("start");
    setLibrary(false);
  };

  const editScope = (m: ScopeMeta) => {
    patchScope(store.current, (p) => ({
      ...p,
      title: m.title,
      logo: m.logo,
      logoAuto: m.logo === p.logo ? p.logoAuto : undefined,
      brandColor: m.brandColor,
      customerName: p.customerName === customerFromTitle(p.title) ? customerFromTitle(m.title) : p.customerName,
    }));
    setDialog(null);
  };

  const openScope = (id: string) => {
    if (id === store.current) return;
    setStore((s) => ({ ...s, current: id }));
    clearSession();
    setStep("start");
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
    setStep("start");
  };

  const onImport = async (f: File, quiet = false): Promise<boolean> => {
    try {
      const r = await importWorksheet(f);
      setProject((p) => ({
        ...r.project,
        title: p.title || r.project.customerName,
        logo: p.logo,
        brandColor: p.brandColor,
        customerName: p.title ? r.project.customerName || customerFromTitle(p.title) : r.project.customerName,
      }));
      setImportNotes(r.notes);
      setSheetCheck(r.check);
      return true;
    } catch (e) {
      if (!quiet) setImportNotes([`Could not read that file as an estimation worksheet: ${(e as Error).message}`]);
      return false;
    }
  };

  const [summaryBusy, setSummaryBusy] = useState(false);
  const downloadSummary = async () => {
    setSummaryBusy(true);
    try {
      const pdf = await buildSummaryPdf(project, est, docs.filter((d) => d.status === "done").map((d) => d.name));
      pdf.save(`${fileSlug(project.title || project.customerName)}-scope-summary.pdf`);
    } finally {
      setSummaryBusy(false);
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
          <button className="btn primary" onClick={() => createScope({ title: "", logo: null, brandColor: null })}>New scoping project</button>
          <button className={`btn ${library ? "primary" : ""}`} onClick={() => setLibrary((l) => !l)}>Connector library</button>
        </div>
      </header>

      {library ? (
        <main className="content solo"><LibraryView onClose={() => setLibrary(false)} /></main>
      ) : (
        <div className="page">
          <section className="titlecard">
            <div className="title-row">
              {project.logo && (
                <img
                  className="client-logo editable"
                  src={project.logo}
                  alt={`${headline} logo`}
                  title="Double-click to edit name and logo"
                  onDoubleClick={() => setDialog("edit")}
                />
              )}
              {naming || !project.title.trim() ? (
                <input
                  className="name-input"
                  autoFocus
                  value={project.title}
                  placeholder="Enter customer name"
                  aria-label="Customer name"
                  onFocus={() => setNaming(true)}
                  onBlur={() => setNaming(false)}
                  onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                  onChange={(e) => {
                    const v = e.target.value;
                    set((p) => ({
                      ...p,
                      title: v,
                      customerName: p.customerName === customerFromTitle(p.title) ? customerFromTitle(v) : p.customerName,
                    }));
                  }}
                />
              ) : (
                <h1 className="editable" title="Double-click to edit name and logo" onDoubleClick={() => setDialog("edit")}>{headline}</h1>
              )}
              <span className={`status ${est.ready ? "ready" : "draft"}`}>{est.ready ? "Ready for documents" : `${est.gaps.length} required answer${est.gaps.length === 1 ? "" : "s"} left`}</span>
              <button
                className="btn small primary"
                disabled={!est.ready || summaryBusy}
                title={est.ready ? "Download a PDF summarising the whole scope" : `Answer the ${est.gaps.length} required question(s) on the Start tab first`}
                onClick={() => void downloadSummary()}
              >
                {summaryBusy ? "Building PDF..." : "Download scope summary (PDF)"}
              </button>
              <button
                className="btn small"
                disabled={!est.ready}
                title={est.ready ? "Create a Salesforce opportunity with quote lines" : `Answer the ${est.gaps.length} required question(s) on the Start tab first`}
                onClick={() => setSfdc(true)}
              >
                Create Salesforce Opportunity
              </button>
              <button className="btn small ghost danger" onClick={deleteScope}>Delete scope</button>
            </div>
            <nav className="tabs" aria-label="Scoping steps">
              {STEPS.map((s) => {
                const gaps = s.id === "start" || s.id === "apps" ? gapsFor(s.id) : 0;
                return (
                  <button key={s.id} className={`tab ${step === s.id ? "active" : ""}`} onClick={() => go(s.id)}>
                    {s.label}
                    {s.id === "start" && gaps === 0 && est.ready && <span className="badge ok">Done</span>}
                    {gaps > 0 && <span className="badge">{gaps}</span>}
                    {s.id === "customer" && project.contacts.length > 0 && <span className="badge ok">{project.contacts.length}</span>}
                  </button>
                );
              })}
            </nav>
          </section>
          <div className="layout">
            <main className="content">
              {step === "start" && (
                <StartStep
                  project={project}
                  est={est}
                  set={set}
                  setProject={setProject}
                  docs={docs}
                  setDocs={setDocs}
                  applied={applied}
                  setApplied={setApplied}
                  onImport={onImport}
                  sheetCheck={sheetCheck}
                  importNotes={importNotes}
                  applyNotes={applyNotes}
                  setApplyNotes={setApplyNotes}
                  go={go}
                />
              )}
              {step === "apps" && <AppsStep project={project} set={set} compact />}
              {step === "detail" && <Card title="Detailed Breakdown"><SummaryView project={project} est={est} part="detail" /></Card>}
              {step === "customer" && <CustomerStep project={project} set={set} onLookup={lookupCompanyDetails} />}
              {step === "refine" && <RefineStep project={project} est={est} set={set} />}
              {step === "review" && <ReviewStep project={project} est={est} goto={go} />}
              {step !== "start" && (
                <div className="pager">
                  <button className="btn" onClick={() => go(STEPS[idx - 1].id)}>Back</button>
                  {idx < STEPS.length - 1 && <button className="btn primary" onClick={() => go(STEPS[idx + 1].id)}>Continue</button>}
                </div>
              )}
            </main>

            <aside className="summary">
              <SummaryView project={project} est={est} compact onGaps={() => go(est.ready ? "review" : "start")} />
            </aside>
          </div>
        </div>
      )}

      {sfdc && <SfdcDialog opp={buildOpportunity(project, est)} onClose={() => setSfdc(false)} />}

      {dialog && (
        <ScopeDialog
          mode="edit"
          initial={{ title: project.title, logo: project.logo, brandColor: project.brandColor }}
          onSave={editScope}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
