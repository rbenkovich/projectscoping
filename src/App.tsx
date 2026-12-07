import { useEffect, useMemo, useRef, useState } from "react";
import type { ContextDoc } from "./components/context";
import { LibraryView } from "./components/library";
import { SettingsView } from "./components/settings";
import { DetailStep } from "./components/charts";
import { newScopeProject } from "./lib/settings";
import { fetchFx, isConverted } from "./lib/currency";
import { ScopeSummaryStep } from "./components/scopesummary";
import { TimelineStep } from "./components/timeline";
import { ParamsPanel } from "./components/params";
import { RefineStep } from "./components/refine";
import { ReviewStep } from "./components/review";
import { Landing } from "./components/landing";
import { PublishDialog, VersionsDialog } from "./components/versions";
import { VersionControl } from "./components/versionmenu";
import { addVersionComment, deleteVersion, listVersions, publishedOf, publishVersion, removeScopeVersions, restoreProject, saveVersion, sameSnapshot, type Version } from "./lib/versions";
import { ScopeDialog, type ScopeMeta } from "./components/scopedialog";
import { countryForLegacyRegion } from "./data/countries";
import { ShareDialog } from "./components/share";
import { SfdcDialog } from "./components/sfdc";
import { HandoverDialog } from "./components/handover";
import { QuestionsDialog } from "./components/questions";
import { CertiniaPlanDialog } from "./components/certiniaplan";
import { ResourceRequestDialog } from "./components/resourcerequest";
import { decodeScope, payloadFromHash } from "./lib/share";
import { mergeSharedSkus, usePricebookVersion } from "./lib/pricebook";
import { PriceBookStep } from "./components/pricebook";
import { WhatIfStep } from "./components/whatif";
import { mergeSharedConnectors, useConnectorVersion } from "./lib/connectorstore";
import { buildOpportunity } from "./lib/salesforce";
import { Card } from "./components/controls";
import { AppsStep } from "./components/apps";
import { StartStep } from "./components/start";
import { SummaryView } from "./components/summary";
import { setAcknowledged } from "./lib/flags";
import { CustomerStep } from "./components/customer";
import { lookupCompany } from "./lib/company";
import { searchCompany } from "./lib/websearch";
import { countryCodeFromName, countryOfDomain } from "./lib/geo";
import { cleanDomain, customerFromTitle, imageSize, extractBrandColor, THEME_KEYS, themeVars } from "./lib/branding";
import { autoApplicable, bestLogoFor, findLogoMatches, logoKey, logoStatus, toCheck } from "./lib/logoverify";
import { newProject, uid } from "./lib/defaults";
import { money } from "./lib/format";
import { calculate } from "./lib/engine";
import type { Step3Check } from "./lib/sheetcheck";
import { importWorksheet } from "./lib/import";
import { buildSummaryPdf, fileSlug } from "./lib/pdf";
import type { Project } from "./lib/model";

const STEPS = [
  { id: "start", label: "Start" },
  { id: "apps", label: "Applications" },
  { id: "params", label: "Project parameters" },
  { id: "timeline", label: "Timeline" },
  { id: "refine", label: "Refine Assumptions" },
  { id: "detail", label: "Detailed Breakdown" },
  { id: "summary", label: "Scope Summary" },
  { id: "pricebook", label: "Price Book" },
  { id: "whatif", label: "What-If" },
  { id: "review", label: "Review and Documents" },
];

const FLOW = STEPS;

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
    migration: raw?.migration ?? false,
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
    return fresh(legacy ? hydrate(JSON.parse(legacy)) : newScopeProject());
  } catch {
    return fresh(newScopeProject());
  }
}

export default function App() {
  const [store, setStore] = useState<Store>(loadStore);
  const [step, setStep] = useState("start");
  const [panel, setPanel] = useState<"" | "library" | "settings">("");
  const [gearOpen, setGearOpen] = useState(false);
  const [dialog, setDialog] = useState<null | "edit">(null);
  const [sfdc, setSfdc] = useState(false);
  const [handover, setHandover] = useState(false);
  const [questions, setQuestions] = useState(false);
  const [resourceReq, setResourceReq] = useState(false);
  const [certinia, setCertinia] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishNote, setPublishNote] = useState("");
  const [moreMenu, setMoreMenu] = useState(false);
  const [versions, setVersions] = useState<Version[]>(() => listVersions(store.current));
  const [notice, setNotice] = useState("");
  const [naming, setNaming] = useState(false);
  const [landingFor, setLandingFor] = useState<string | null>(() => {
    const cur = store.list.find((s) => s.id === store.current)?.project;
    return cur && !cur.title.trim() && cur.apps.length === 0 ? store.current : null;
  });
  const [docs, setDocs] = useState<ContextDoc[]>([]);
  const [applied, setApplied] = useState<Set<string>>(new Set());
  const [importNotes, setImportNotes] = useState<string[]>([]);
  const [applyNotes, setApplyNotes] = useState<string[]>([]);
  const [sheetCheck, setSheetCheck] = useState<Step3Check | null>(null);

  const project = useMemo(
    () => store.list.find((s) => s.id === store.current)?.project ?? newProject(),
    [store],
  );
  const connectorRev = useConnectorVersion();
  const priceRev = usePricebookVersion();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const est = useMemo(() => calculate(project), [project, connectorRev, priceRev]);

  useEffect(() => setVersions(listVersions(store.current)), [store.current]);
  const refreshVersions = () => setVersions(listVersions(store.current));
  const unsaved = versions[0] ? !sameSnapshot(versions[0].project, project) : project.title.trim() !== "" || project.apps.length > 0;

  const publishedVersion = publishedOf(versions);
  const publishedMatches = !!publishedVersion && sameSnapshot(publishedVersion.project, project);

  const saveNow = (note = "") => {
    const r = saveVersion(store.current, project, { note });
    refreshVersions();
    if (!r.stored) setNotice("The version could not be stored because browser storage is full. Delete older versions and try again.");
  };

  const saveRef = useRef<() => void>(() => {});
  saveRef.current = () => {
    if (unsaved) saveNow();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);


  const publishNow = () => {
    const r = saveVersion(store.current, project, { note: "" });
    if (!r.stored) {
      setNotice("The version could not be stored because browser storage is full. Delete older versions and try again.");
      setPublishing(false);
      return;
    }
    publishVersion(store.current, r.version.id);
    if (publishNote.trim()) addVersionComment(store.current, r.version.id, publishNote);
    refreshVersions();
    setNotice(`Version ${r.version.n} is now the published version.`);
    setPublishing(false);
    setPublishNote("");
  };

  const restoreVersion = (v: Version) => {
    if (unsaved) saveVersion(store.current, project, { note: `Before restoring version ${v.n}`, auto: true });
    patchScope(store.current, (cur) => restoreProject(v, cur));
    refreshVersions();
    setShowVersions(false);
    setLandingFor(null);
    setNotice(`Restored version ${v.n}.${unsaved ? " Your unsaved changes were kept as an automatic version." : ""}`);
  };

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

  const flowIdx = FLOW.findIndex((s) => s.id === step);
  const go = (id: string) => {
    setPanel("");
    setStep(id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const gapsFor = (id: string) => est.gaps.filter((g) => g.step === id).length;

  useEffect(() => {
    const payload = payloadFromHash(window.location.hash);
    if (!payload) return;
    history.replaceState(null, "", window.location.pathname + window.location.search);
    decodeScope(payload)
      .then((shared) => {
        const id = uid();
        const added = mergeSharedConnectors(shared.customConnectors);
        const addedSkus = mergeSharedSkus(shared.customSkus);
        const { customConnectors: _cc, customSkus: _cs, ...clean } = shared;
        const p = hydrate(clean as Project);
        setStore((s) => ({ current: id, list: [{ id, project: p, updated: Date.now() }, ...s.list] }));
        setStep("start");
        setNotice(`Added a shared scope: ${p.title || p.customerName || "Untitled"}. It is your own copy.${added ? ` ${added} custom connector${added === 1 ? "" : "s"} added to your library.` : ""}${addedSkus ? ` ${addedSkus} custom SKU${addedSkus === 1 ? "" : "s"} added to your price book.` : ""}`);
      })
      .catch(() => setNotice("That share link could not be opened. Ask for a new one."));
  }, []);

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
    const key = logoKey(name, project.region);
    const knownDomain = project.customer.domain ? cleanDomain(project.customer.domain) : "";
    const checked = project.logoCheck;
    const upToDate = project.logoAuto === name && checked?.checkedFor === key && (checked.confidence === "verified" || !knownDomain || checked.domain === knownDomain || checked.knownDomain === knownDomain);
    if (name.length < 3 || (project.logo && !project.logoAuto) || checked?.status === "confirmed" || upToDate) return;
    const known = project.customer.domain ? { officialName: project.customer.officialName, domain: project.customer.domain, country: countryCodeFromName(project.customer.country) } : null;
    const timer = setTimeout(async () => {
      const best = (await findLogoMatches(name, project.region ?? null, known))[0];
      const found = autoApplicable(best) ? best : null;
      const color = found ? await extractBrandColor(found.logo) : null;
      patchScope(
        id,
        (p) => {
          if (customerFromTitle(p.title).trim() !== name || (p.logo && !p.logoAuto) || p.logoCheck?.status === "confirmed") return p;
          if (!found) return p.logoAuto ? { ...p, logo: null, logoAuto: undefined, logoCheck: null, brandColor: null } : p;
          return { ...p, logo: found.logo, logoAuto: name, logoCheck: { ...toCheck(found, name, p.region, "auto"), knownDomain }, brandColor: color ?? p.brandColor };
        },
        false,
      );
    }, 900);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.current, project.title, project.region, project.customer.domain]);

  useEffect(() => {
    const c = project.logoCheck;
    const current = project.logo;
    if (!current || !c || c.hires || !c.domain) return;
    const id = store.current;
    const domain = c.domain;
    let alive = true;
    void (async () => {
      const better = await bestLogoFor(domain);
      const [was, now] = await Promise.all([imageSize(current), better ? imageSize(better) : Promise.resolve(null)]);
      if (!alive) return;
      const sharper = !!better && !!now && (!was || Math.max(now.w, now.h) > Math.max(was.w, was.h) * 1.25);
      const color = sharper ? await extractBrandColor(better as string) : null;
      patchScope(
        id,
        (p) => (p.logo !== current || !p.logoCheck ? p : { ...p, logo: sharper ? (better as string) : p.logo, logoCheck: { ...p.logoCheck, hires: true }, brandColor: p.logoAuto && color ? color : p.brandColor }),
        false,
      );
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.current, project.logo, project.logoCheck?.domain, project.logoCheck?.hires]);

  const findCompany = async (id: string, name: string, force: boolean) => {
    patchScope(id, (p) => ({ ...p, customer: { ...p.customer, status: "fetching", lookedUpFor: logoKey(name, project.region) } }), false);
    const region = project.region ?? null;
    const raw = await searchCompany(name, region);
    const wrongCountry = !!raw.domain && !!region && !!countryOfDomain(raw.domain) && countryOfDomain(raw.domain) !== region;
    const found = wrongCountry ? { ...raw, domain: "" } : raw;
    const site = found.domain ? await lookupCompany(found.domain) : null;
    patchScope(
      id,
      (p) => {
        if (customerFromTitle(p.title).trim() !== name) return p;
        const c = p.customer;
        const pick = (cur: string, web?: string, web2?: string) => {
          const next = web || web2 || "";
          return (force || !cur) && next ? next : cur;
        };
        const officialName = pick(c.officialName, found.officialName, site?.officialName);
        const address = pick(c.address, found.address, site?.address);
        const phone = pick(c.phone, found.phone, site?.phone);
        const email = pick(c.email, site?.email);
        const got = [officialName, address, phone, email].filter(Boolean).length;
        const reached = found.searched || !!site;
        const addressTaken = (force || !c.address) && !!(site?.address || found.address);
        return {
          ...p,
          customer: {
            ...c,
            domain: found.domain || c.domain,
            status: !reached ? "error" : got === 0 ? "none" : got >= 3 ? "found" : "partial",
            sources: site?.sources ?? c.sources,
            fetchedAt: new Date().toISOString().slice(0, 10),
            foundEmails: site?.foundEmails ?? c.foundEmails,
            country: pick(c.country, found.country, site?.country),
            addressGuessed: addressTaken ? (found.address ? true : !!site?.addressGuessed) : c.addressGuessed,
            officialName,
            description: pick(c.description, site?.description, found.description),
            address,
            phone,
            email,
            founded: pick(c.founded, site?.founded),
            employees: pick(c.employees, site?.employees),
            linkedin: pick(c.linkedin, site?.linkedin, found.linkedin),
          },
        };
      },
      false,
    );
  };

  useEffect(() => {
    const id = store.current;
    const name = customerFromTitle(project.title).trim();
    if (name.length < 3 || project.customer.lookedUpFor === name || project.customer.lookedUpFor === logoKey(name, project.region)) return;
    const timer = setTimeout(() => void findCompany(id, name, !!project.customer.lookedUpFor), 1200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.current, project.title, project.region]);

  const lookupCompanyDetails = () => void findCompany(store.current, customerFromTitle(project.title).trim(), true);

  const createScope = (m: ScopeMeta) => {
    const id = uid();
    const p: Project = {
      ...newScopeProject(),
      title: m.title,
      logo: m.logo,
      logoCheck: m.logoCheck ?? null,
      brandColor: m.brandColor,
      customerName: customerFromTitle(m.title),
    };
    setStore((s) => ({ current: id, list: [{ id, project: p, updated: Date.now() }, ...s.list] }));
    if (isConverted(p.params)) {
      const code = p.params.currency;
      void fetchFx(code).then((r) => {
        if (r) patchScope(id, (x) => (x.params.currency === code ? { ...x, params: { ...x.params, fxRate: Math.round(r.rate * 10000) / 10000, fxDate: r.date } } : x), false);
      });
    }
    clearSession();
    setDialog(null);
    setStep("start");
    setPanel("");
    setLandingFor(m.title.trim() ? null : id);
  };

  const applyMeta = (m: ScopeMeta) =>
    patchScope(store.current, (p) => ({
      ...p,
      title: m.title,
      logo: m.logo,
      logoAuto: m.logo === p.logo ? p.logoAuto : undefined,
      logoCheck: m.logo ? (m.logoCheck ?? null) : null,
      brandColor: m.brandColor,
      customerName: p.customerName === customerFromTitle(p.title) ? customerFromTitle(m.title) : p.customerName,
    }));

  const editScope = (m: ScopeMeta) => {
    applyMeta(m);
    setDialog(null);
  };

  const openScope = (id: string) => {
    if (id === store.current) return;
    const target = store.list.find((x) => x.id === id)?.project;
    setLandingFor(target && !target.title.trim() && target.apps.length === 0 ? id : null);
    setStore((s) => ({ ...s, current: id }));
    clearSession();
    setStep("start");
    setPanel("");
  };

  const deleteScope = () => {
    if (!confirm(`Delete "${project.title || project.customerName || "this scope"}"? This cannot be undone.`)) return;
    removeScopeVersions(store.current);
    const rest = store.list.filter((x) => x.id !== store.current);
    const fresh = rest.length ? null : { id: uid(), project: newScopeProject(), updated: Date.now() };
    setStore(rest.length ? { list: rest, current: rest[0].id } : { list: [fresh!], current: fresh!.id });
    const next = rest.length ? rest[0].project : null;
    setLandingFor(fresh ? fresh.id : next && !next.title.trim() && next.apps.length === 0 ? rest[0].id : null);
    clearSession();
    setStep("start");
  };

  const clearScope = () => {
    const id = store.current;
    if (est.ready || project.apps.length > 0) saveVersion(id, project, { note: "Before clearing the scope", auto: true });
    setVersions(listVersions(id));
    const fresh = newScopeProject();
    const p: Project = {
      ...fresh,
      title: project.title,
      customerName: project.customerName,
      logo: project.logo,
      logoAuto: project.logoAuto,
      logoCheck: project.logoCheck,
      brandColor: project.brandColor,
      customer: project.customer,
      contacts: project.contacts,
    };
    patchScope(id, () => p);
    if (isConverted(p.params)) {
      const code = p.params.currency;
      void fetchFx(code).then((r) => {
        if (r) patchScope(id, (x) => (x.params.currency === code ? { ...x, params: { ...x.params, fxRate: Math.round(r.rate * 10000) / 10000, fxDate: r.date } } : x), false);
      });
    }
    clearSession();
    setConfirmClear(false);
    setStep("start");
    setPanel("");
    setLandingFor(null);
    setNotice("");
  };

  const finishLanding = (name: string, notes: string) => {
    patchScope(store.current, (p) => ({ ...p, title: name, customerName: p.customerName && p.customerName !== customerFromTitle(p.title) ? p.customerName : customerFromTitle(name) }));
    if (notes) setDocs((d) => [...d, { id: uid(), name: "Notes", size: notes.length, status: "done", text: notes }]);
    setLandingFor(null);
    setStep("start");
  };

  const onImport = async (f: File, quiet = false): Promise<boolean> => {
    try {
      const r = await importWorksheet(f);
      setProject((p) => ({
        ...r.project,
        title: p.title || r.project.customerName,
        logo: p.logo,
        logoAuto: p.logoAuto,
        logoCheck: p.logoCheck,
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

  const [summaryBusy, setSummaryBusy] = useState<"" | "pdf" | "docx">("");
  const [quoteMenu, setQuoteMenu] = useState(false);
  const downloadSummary = async (kind: "pdf" | "docx") => {
    setQuoteMenu(false);
    setSummaryBusy(kind);
    try {
      const names = docs.filter((d) => d.status === "done").map((d) => d.name);
      const base = `${fileSlug(project.title || project.customerName)}-budgetary-quote`;
      if (kind === "pdf") {
        (await buildSummaryPdf(project, est, names)).save(`${base}.pdf`);
      } else {
        const { buildQuoteDocx } = await import("./lib/docx");
        const { download } = await import("./lib/timelineexport");
        download(await buildQuoteDocx(project, est, names), `${base}.docx`);
      }
    } finally {
      setSummaryBusy("");
    }
  };

  const scopes = [...store.list].sort((a, b) => b.updated - a.updated);
  const headline = project.title.trim() || project.customerName.trim() || "New scoping project";
  const lstatus = logoStatus(project, customerFromTitle(project.title).trim());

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
          <button className="btn ghost danger" onClick={deleteScope}>Delete scope</button>
          <div className="menu-wrap" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setGearOpen(false); }}>
            <button
              className={`btn icon ${panel ? "primary" : ""}`}
              aria-label="Settings"
              title="Settings"
              aria-haspopup="menu"
              aria-expanded={gearOpen}
              onClick={() => setGearOpen((o) => !o)}
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
              </svg>
            </button>
            {gearOpen && (
              <div className="menu right" role="menu">
                <button role="menuitem" className="menu-item" autoFocus onClick={() => { setPanel("library"); setGearOpen(false); }}>
                  <strong>Connector library</strong>
                  <span>View, edit and add connectors</span>
                </button>
                <button role="menuitem" className="menu-item" onClick={() => { setPanel("settings"); setGearOpen(false); }}>
                  <strong>General settings</strong>
                  <span>Defaults for new scopes</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {panel === "library" ? (
        <main className="content solo"><LibraryView onClose={() => setPanel("")} /></main>
      ) : panel === "settings" ? (
        <main className="content solo"><SettingsView onClose={() => setPanel("")} /></main>
      ) : landingFor === store.current ? (
        <Landing
          project={project}
          docs={docs}
          setDocs={setDocs}
          applied={applied}
          setApplied={setApplied}
          setProject={setProject}
          onImport={onImport}
          onContinue={finishLanding}
        />
      ) : (
        <div className="page">
          {notice && (
            <div className="notice" role="status">
              <span>{notice}</span>
              <button className="icon-btn" aria-label="Dismiss" onClick={() => setNotice("")}>x</button>
            </div>
          )}
          <section className="titlecard">
            <div className="title-row">
              {project.logo && (
                <img
                  className="client-logo editable"
                  src={project.logo}
                  alt={`${headline} logo`}
                  title="Double-click to edit customer details"
                  onDoubleClick={() => setDialog("edit")}
                />
              )}
              {(lstatus === "unconfirmed" || lstatus === "stale") && (
                <button className="badge-pill warn" title="This logo was picked automatically and has not been confirmed" onClick={() => setDialog("edit")}>Confirm logo</button>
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
                <h1 className="editable" title="Double-click to edit customer details" onDoubleClick={() => setDialog("edit")}>{headline}</h1>
              )}
              <span className={`price-pill${est.ready ? "" : " provisional"}`} title={est.ready ? "Total time and materials" : "Provisional: required answers are still open"}>
                {!est.ready && <em>Provisional</em>}
                {money(est.totalCost, est.currency)}
              </span>
              <span className={`status ${est.ready ? "ready" : "draft"}`}>{est.ready ? "Ready for documents" : `${est.gaps.length} required answer${est.gaps.length === 1 ? "" : "s"} left`}</span>
              <div className="menu-wrap" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setQuoteMenu(false); }}>
                <button
                  className="btn small primary"
                  disabled={!est.ready || !!summaryBusy}
                  aria-haspopup="menu"
                  aria-expanded={quoteMenu}
                  title={est.ready ? "Download the budgetary quote as a PDF or a Word document" : `Answer the ${est.gaps.length} required question(s) first`}
                  onClick={() => setQuoteMenu((v) => !v)}
                >
                  {summaryBusy ? `Building ${summaryBusy === "pdf" ? "PDF" : "Word document"}...` : "Download Budgetary Quote"}
                </button>
                {quoteMenu && (
                  <div className="menu" role="menu">
                    <button role="menuitem" className="menu-item" autoFocus onClick={() => void downloadSummary("pdf")}>
                      <strong>PDF</strong>
                      <span>Best for sending to a customer</span>
                    </button>
                    <button role="menuitem" className="menu-item" onClick={() => void downloadSummary("docx")}>
                      <strong>Word (.docx)</strong>
                      <span>Editable, to adjust before sending</span>
                    </button>
                  </div>
                )}
              </div>
              <VersionControl
                versions={versions}
                unsaved={unsaved}
                published={publishedVersion}
                publishedMatches={publishedMatches}
                onSave={() => saveNow()}
                onSaveWithNote={() => setShowVersions(true)}
                onPublish={() => setPublishing(true)}
                onHistory={() => setShowVersions(true)}
              />
              <div className="menu-wrap" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setMoreMenu(false); }}>
                <button className="btn small" aria-haspopup="menu" aria-expanded={moreMenu} onClick={() => setMoreMenu((v) => !v)}>More</button>
                {moreMenu && (
                  <div className="menu right" role="menu">
                    <button role="menuitem" className="menu-item" autoFocus onClick={() => { setMoreMenu(false); setSharing(true); }}>
                      <strong>Share</strong>
                      <span>Send this scope to a colleague</span>
                    </button>
                    <button role="menuitem" className="menu-item" onClick={() => { setMoreMenu(false); setQuestions(true); }}>
                      <strong>Questions for the customer</strong>
                      <span>Generate questions to clarify what the documents leave unanswered</span>
                    </button>
                    <button
                      role="menuitem"
                      className="menu-item"
                      disabled={!est.ready}
                      onClick={() => { setMoreMenu(false); setSfdc(true); }}
                    >
                      <strong>Create Salesforce Opportunity</strong>
                      <span>{est.ready ? "Create an opportunity with quote lines" : "Answer the required questions first"}</span>
                    </button>
                    <button
                      role="menuitem"
                      className="menu-item"
                      disabled={!est.ready}
                      onClick={() => { setMoreMenu(false); setResourceReq(true); }}
                    >
                      <strong>Raise Resource Request</strong>
                      <span>{est.ready ? "Raise Certinia resource requests on the opportunity in Salesforce" : "Answer the required questions first"}</span>
                    </button>
                    <button
                      role="menuitem"
                      className="menu-item"
                      disabled={!est.ready}
                      onClick={() => { setMoreMenu(false); setCertinia(true); }}
                    >
                      <strong>Build project plan in Certinia</strong>
                      <span>{est.ready ? "Create the project, phase tasks and resource requests from this scope" : "Answer the required questions first"}</span>
                    </button>
                    <button
                      role="menuitem"
                      className="menu-item"
                      disabled={!est.ready}
                      onClick={() => { setMoreMenu(false); setHandover(true); }}
                    >
                      <strong>Create kickoff pack</strong>
                      <span>{est.ready ? "Hand the sold scope to delivery: Certinia files and a kickoff brief" : "Answer the required questions first"}</span>
                    </button>
                    <button role="menuitem" className="menu-item danger" onClick={() => { setMoreMenu(false); setConfirmClear(true); }}>
                      <strong>Clear scope</strong>
                      <span>Start this scope again from blank</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
            <nav className="tabs" aria-label="Scoping steps">
              {STEPS.map((s) => {
                const gaps = s.id === "start" || s.id === "apps" || s.id === "refine" || s.id === "pricebook" ? gapsFor(s.id) : 0;
                return (
                  <button key={s.id} data-id={s.id} className={`tab ${step === s.id ? "active" : ""}`} onClick={() => go(s.id)}>
                    {s.label}
                    {s.id === "start" && gaps === 0 && est.ready && <span className="badge ok">Done</span>}
                    {gaps > 0 && <span className="badge">{gaps}</span>}
                    {s.id === "pricebook" && est.skuLines.length > 0 && <span className="badge ok">{est.skuLines.length}</span>}
                  </button>
                );
              })}
            </nav>
          </section>
          <div className={`layout${step === "review" || step === "whatif" || step === "timeline" ? " wide" : ""}`}>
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
              {step === "detail" && <DetailStep project={project} est={est} />}
              {step === "timeline" && <TimelineStep project={project} est={est} set={set} />}
              {step === "params" && <ParamsPanel project={project} est={est} set={set} />}
              {step === "refine" && <RefineStep project={project} est={est} set={set} />}
              {step === "pricebook" && <PriceBookStep project={project} est={est} set={set} />}
              {step === "summary" && <ScopeSummaryStep project={project} est={est} />}
              {step === "whatif" && <WhatIfStep project={project} est={est} set={set} />}
              {step === "review" && <ReviewStep project={project} est={est} set={set} goto={go} onEditLogo={() => setDialog("edit")} onDownload={(k) => void downloadSummary(k)} busy={summaryBusy} />}
              {step !== "start" && (
                <div className="pager">
                  <button className="btn" onClick={() => go(FLOW[flowIdx - 1].id)}>Back</button>
                  {flowIdx < FLOW.length - 1 && <button className="btn primary" onClick={() => go(FLOW[flowIdx + 1].id)}>Continue</button>}
                </div>
              )}
            </main>

            {step !== "review" && step !== "whatif" && step !== "timeline" && (
              <aside className="summary">
                <SummaryView project={project} est={est} compact onGaps={() => go(est.ready ? "review" : est.gaps[0]?.step ?? "start")} onResolve={go} onAck={(id) => set((p) => setAcknowledged(p, id, true))} />
              </aside>
            )}
          </div>
        </div>
      )}

      {showVersions && (
        <VersionsDialog
          scopeId={store.current}
          versions={versions}
          current={project}
          unsaved={unsaved}
          onSave={(note) => { saveNow(note); }}
          onRestore={restoreVersion}
          onDelete={(v) => { deleteVersion(store.current, v.id); refreshVersions(); }}
          onRenamed={refreshVersions}
          onClose={() => setShowVersions(false)}
        />
      )}

      {publishing && (
        <PublishDialog
          title={project.title.trim() || project.customerName.trim() || "this scope"}
          open={est.gaps.length}
          note={publishNote}
          setNote={setPublishNote}
          onCancel={() => { setPublishing(false); setPublishNote(""); }}
          onPublish={publishNow}
        />
      )}

      {confirmClear && (
        <div className="modal-backdrop" onMouseDown={() => setConfirmClear(false)}>
          <div className="modal confirm" role="alertdialog" aria-modal="true" aria-labelledby="clear-title" aria-describedby="clear-desc" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === "Escape" && setConfirmClear(false)}>
            <h2 id="clear-title">Clear this scope?</h2>
            <p id="clear-desc">
              Are you sure? This wipes the contents of the scope for <strong>{project.title.trim() || project.customerName.trim() || "this scope"}</strong>: applications, answers, assumptions, adjusted hours, timeline edits, price book items and any dropped documents. The customer name, logo and details are kept. It cannot be undone.
            </p>
            <div className="row confirm-actions">
              <button className="btn" autoFocus onClick={() => setConfirmClear(false)}>Cancel</button>
              <button className="btn danger-solid" onClick={clearScope}>Yes, clear scope</button>
            </div>
          </div>
        </div>
      )}

      {sharing && <ShareDialog project={project} onClose={() => setSharing(false)} />}

      {certinia && <CertiniaPlanDialog project={project} est={est} set={set} onOpenSettings={() => { setCertinia(false); setPanel("settings"); }} onClose={() => setCertinia(false)} />}
      {resourceReq && <ResourceRequestDialog project={project} est={est} set={set} onOpenSettings={() => { setResourceReq(false); setPanel("settings"); }} onClose={() => setResourceReq(false)} />}
      {questions && <QuestionsDialog project={project} est={est} docs={docs} onClose={() => setQuestions(false)} />}
      {handover && <HandoverDialog project={project} est={est} set={set} onClose={() => setHandover(false)} />}
      {sfdc && <SfdcDialog opp={buildOpportunity(project, est)} onClose={() => setSfdc(false)} />}

      {dialog && (
        <ScopeDialog
          mode="edit"
          initial={{ title: project.title, logo: project.logo, brandColor: project.brandColor, logoCheck: project.logoCheck ?? null }}
          region={project.region ?? null}
          known={project.customer.domain ? { officialName: project.customer.officialName, domain: project.customer.domain } : null}
          onSave={editScope}
          live={applyMeta}
          extra={<CustomerStep project={project} set={set} onLookup={lookupCompanyDetails} />}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
