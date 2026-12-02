import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { regionName } from "../data/regions";
import { drawCover, drawSailPointLogo } from "./cover";
import { loadPdfFonts, registerFonts } from "./pdffonts";
import { themeVars } from "./branding";
import { DISCLAIMER, STANDARD_ASSUMPTIONS, money, num } from "./format";
import type { AppLine, Estimate, Project } from "./model";

const BLUE: [number, number, number] = [31, 79, 216];
const INK: [number, number, number] = [26, 32, 44];
const MUTED: [number, number, number] = [95, 105, 125];
const MARGIN = 48;

class Doc {
  pdf = new jsPDF({ unit: "pt", format: "letter" });
  font = registerFonts(this.pdf);
  y = 0;
  w = this.pdf.internal.pageSize.getWidth();
  h = this.pdf.internal.pageSize.getHeight();
  textW = this.w - MARGIN * 2;
  coverPages = 0;

  constructor(
    public title: string,
    public subtitle: string,
    public meta: string[],
    public brand: [number, number, number] = BLUE,
    logo: { data: string; w: number; h: number } | null = null,
  ) {
    const p = this.pdf;
    p.setFillColor(...brand);
    p.rect(0, 0, this.w, 108, "F");
    const reserve = logo ? 84 : 0;
    p.setTextColor(255);
    p.setFont(this.font, "bold").setFontSize(20).text(p.splitTextToSize(title, this.textW - reserve)[0], MARGIN, 40);
    p.setFont(this.font, "normal").setFontSize(11).text(p.splitTextToSize(subtitle, this.textW - reserve)[0], MARGIN, 60);
    p.setFontSize(11).text((p.splitTextToSize(meta.join("   |   "), this.textW - reserve) as string[]).slice(0, 2), MARGIN, 78, { lineHeightFactor: 1.35 });
    if (logo) {
      const box = 62;
      const x = this.w - MARGIN - box;
      p.setFillColor(255, 255, 255).roundedRect(x, 12, box, box, 8, 8, "F");
      const scale = Math.min((box - 12) / logo.w, (box - 12) / logo.h);
      const lw = logo.w * scale;
      const lh = logo.h * scale;
      p.addImage(logo.data, "PNG", x + (box - lw) / 2, 12 + (box - lh) / 2, lw, lh);
    }
    p.setTextColor(...INK);
    this.y = 142;
  }

  ensure(space: number) {
    if (this.y + space > this.h - 56) {
      this.pdf.addPage();
      this.y = MARGIN;
    }
  }

  h1(text: string) {
    this.ensure(70);
    this.y += 10;
    this.pdf.setFont(this.font, "bold").setFontSize(20).setTextColor(...this.brand).text(text, MARGIN, this.y);
    this.pdf.setDrawColor(...this.brand).setLineWidth(1).line(MARGIN, this.y + 8, this.w - MARGIN, this.y + 8);
    this.pdf.setTextColor(...INK);
    this.y += 32;
  }

  h2(text: string) {
    this.ensure(30);
    this.pdf.setFont(this.font, "bold").setFontSize(11).setTextColor(...INK).text(text, MARGIN, this.y);
    this.y += 14;
  }

  para(text: string, opts: { muted?: boolean; italic?: boolean } = {}) {
    const p = this.pdf;
    p.setFont(this.font, opts.italic ? "italic" : "normal").setFontSize(11);
    p.setTextColor(...(opts.muted ? MUTED : INK));
    (p.splitTextToSize(text, this.textW) as string[]).forEach((l) => {
      this.ensure(17);
      p.text(l, MARGIN, this.y);
      this.y += 16.5;
    });
    this.y += 5;
    p.setTextColor(...INK);
  }

  bullets(items: string[]) {
    const p = this.pdf;
    p.setFont(this.font, "normal").setFontSize(11);
    items.forEach((it) => {
      (p.splitTextToSize(it, this.textW - 16) as string[]).forEach((l, i) => {
        this.ensure(17);
        if (i === 0) p.text("\u2022", MARGIN + 4, this.y);
        p.text(l, MARGIN + 16, this.y);
        this.y += 16.5;
      });
    });
    this.y += 5;
  }

  table(head: string[], body: (string | number)[][], opts: { foot?: (string | number)[][]; right?: number[] } = {}) {
    this.ensure(60);
    const columnStyles: Record<number, { halign: "right" }> = {};
    (opts.right ?? []).forEach((i) => (columnStyles[i] = { halign: "right" }));
    autoTable(this.pdf, {
      startY: this.y,
      head: [head],
      body,
      foot: opts.foot,
      margin: { left: MARGIN, right: MARGIN },
      styles: { font: this.font, fontSize: 11, cellPadding: 5, textColor: INK },
      headStyles: { fillColor: this.brand, textColor: 255 },
      footStyles: { fillColor: [232, 237, 250], textColor: INK, fontStyle: "bold" },
      alternateRowStyles: { fillColor: [247, 249, 253] },
      columnStyles,
    });
    this.y = (this.pdf as any).lastAutoTable.finalY + 16;
  }

  disclaimer() {
    const p = this.pdf;
    const lines = p.splitTextToSize(DISCLAIMER, this.textW - 20) as string[];
    const boxH = lines.length * 15.5 + 20;
    this.ensure(boxH + 10);
    p.setFillColor(243, 245, 250).setDrawColor(200, 208, 225).roundedRect(MARGIN, this.y, this.textW, boxH, 4, 4, "FD");
    p.setFont(this.font, "italic").setFontSize(11).setTextColor(...MUTED);
    lines.forEach((l, i) => p.text(l, MARGIN + 10, this.y + 18 + i * 15.5));
    p.setTextColor(...INK);
    this.y += boxH + 14;
  }

  finish(): jsPDF {
    const n = this.pdf.getNumberOfPages();
    for (let i = this.coverPages + 1; i <= n; i++) {
      this.pdf.setPage(i);
      this.pdf.setFont(this.font, "normal").setFontSize(11).setTextColor(...MUTED);
      this.pdf.text(`${this.title}  -  Page ${i - this.coverPages} of ${n - this.coverPages}`, this.w - MARGIN, this.h - 28, { align: "right" });
      drawSailPointLogo(this.pdf, this.font, MARGIN, this.h - 42, 84);
    }
    return this.pdf;
  }
}

const today = () => new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
const live = (p: Project) => p.apps.filter((a) => a.qty > 0);

function caps(a: AppLine) {
  const out = ["Base Connectivity"];
  if (a.lcm) out.push("Lifecycle Provisioning");
  if (a.ar) out.push("Access Request");
  if (a.certs) out.push("Access Certifications");
  if (a.pwd) out.push("Password Management");
  if (a.sod) out.push("SOD");
  return out;
}

function groups(p: Project) {
  const apps = live(p);
  const authoritative = apps.filter((a) => a.auth || a.type === "NELM");
  const authentication = apps.filter((a) => !authoritative.includes(a) && a.authSource);
  const data = apps.filter((a) => !authoritative.includes(a) && !authentication.includes(a));
  return [
    { title: "Authoritative Sources", apps: authoritative },
    { title: "Authentication Sources", apps: authentication },
    { title: "Original Data Sources", apps: data },
  ];
}

function sourceTables(d: Doc, p: Project, internal: boolean) {
  for (const g of groups(p)) {
    if (g.apps.length === 0) continue;
    d.h2(g.title);
    if (internal) {
      d.table(
        ["Qty", "Data source", "Connect type", "Write", "Features"],
        g.apps.map((a) => [a.qty, a.name || a.type, a.type, a.write, caps(a).join(", ")]),
        { right: [0] },
      );
    } else {
      d.table(
        ["Data source", "Connection type", "Capabilities"],
        g.apps.map((a) => [`${a.name || a.type}${a.qty > 1 ? ` (x${a.qty})` : ""}`, a.type, caps(a).join(", ")]),
      );
    }
  }
}

function customerSection(d: Doc, p: Project) {
  const c = p.customer;
  const details: [string, string][] = [
    ["Company", c.officialName || p.customerName],
    ["Head office", c.address],
    ["Main phone", c.phone],
    ["General email", c.email],
  ].filter(([, v]) => v) as [string, string][];
  const contacts = p.contacts.filter((x) => x.name || x.email);
  if (details.length <= 1 && contacts.length === 0) return;
  d.h1("Customer");
  d.table(["Detail", ""], details);
  if (contacts.length) d.table(["Contact", "Role", "Email", "Phone"], contacts.map((x) => [[x.name, x.title].filter(Boolean).join(", "), x.role, x.email, x.phone]));
}

function overview(p: Project, e: Estimate): string[] {
  const L = e.lines;
  const items = ["Foundation: project kickoff, requirements gathering, identity profile configuration, source connectivity, aggregation and data loading."];
  if ((L[52]?.e ?? 0) > 0 || (L[24]?.i ?? 0) + (L[26]?.i ?? 0) > 0)
    items.push(`Provisioning: lifecycle states${(L[53]?.e ?? 0) > 0 ? ` (${L[53].e} lifecycle event(s))` : ""}, identity attribute mappings, role importers and transformations${(L[59]?.e ?? 0) > 0 ? `, ${L[59].e} birthright role(s)` : ""}.`);
  if ((L[48]?.e ?? 0) > 0) items.push("Access Certifications: campaign configuration and data visibility sessions.");
  if ((L[61]?.e ?? 0) > 0) items.push(`Access Request: configuration, ${L[62]?.e ?? 0} requestable item(s)${(L[63]?.e ?? 0) > 0 ? " and an access request workshop" : ""}.`);
  if ((L[39]?.e ?? 0) > 0) items.push("Password Management: policy, reset methods and in-scope password sources.");
  if ((L[65]?.e ?? 0) > 0) items.push("Separation of Duties: detective and preventive policy configuration.");
  const adv = [69, 70, 71, 72, 73, 74, 75, 76, 78, 79, 80, 81, 82, 83, 84, 85].filter((r) => (L[r]?.e ?? 0) > 0);
  if (adv.length) items.push("Advanced modules, integrations and workflows as itemised in scope.");
  if ((L[35]?.e ?? 0) + (L[36]?.e ?? 0) + (L[37]?.e ?? 0) > 0) items.push("Service desk (ticketing) integration for disconnected application fulfilment.");
  items.push("User acceptance testing (UAT) support and production migration.");
  if ((L[87]?.e ?? 0) > 0) items.push("Soft go-live support.");
  if ((L[89]?.e ?? 0) > 0) items.push("Post go-live support / hypercare.");
  return items;
}

function feesTable(d: Doc, e: Estimate, discountedHeader: boolean) {
  const cur = e.currency;
  const rows = e.roles
    .filter((r) => r.hours > 0)
    .map((r) => [r.name, r.weeks > 0 ? `${r.weeks} weeks` : "-", num(r.hours), money(r.rate, cur), money(r.cost, cur)]);
  if (e.weekendCost > 0) rows.push(["Weekend go-live", "-", "-", "-", money(e.weekendCost, cur)]);
  d.table(["Resource Role", "Estimated Duration", "Hours", discountedHeader ? "Discounted Hourly Rate" : "Hourly Rate", `Cost (${cur})`], rows, {
    right: [2, 3, 4],
    foot: [["Total", `${e.weeks} weeks`, num(e.totalHours), "", money(e.totalCost, cur)]],
  });
}

function head(p: Project, e: Estimate): [string, string[]] {
  return [
    p.projectName || "Identity Security Cloud Implementation",
    [p.customerName ? `Prepared for ${p.customerName}` : "Budgetary quote", regionName(p), today(), e.currency],
  ];
}

export function buildInternalPdf(p: Project, e: Estimate): jsPDF {
  const [sub, meta] = head(p, e);
  const d = new Doc("In-House Budget Document", sub, meta);
  d.para("INTERNAL USE ONLY - not for distribution to the customer.", { muted: true, italic: true });
  customerSection(d, p);

  d.h1("Overview of Work - Phase 1");
  const L = e.lines;
  const sum = (a: number, b: number) => {
    let s = 0;
    for (let r = a; r <= b; r++) s += L[r]?.i ?? 0;
    return s;
  };
  d.table(
    ["Category", "Hours"],
    [
      ["Foundation", sum(8, 22)],
      ["Access Certifications", sum(48, 50)],
      ["Provisioning (incl. advanced provisioning integration, LCM)", sum(24, 37) + sum(52, 59)],
      ["Password Management", sum(39, 46)],
      ["Access Request", sum(61, 63)],
      ["Separation of Duties", sum(65, 67)],
      ["Extensibility", sum(78, 85)],
      ["Advanced Modules", sum(69, 76)],
      ["UAT support", e.testingHours],
      ["Production migration / go-live releases", L[88]?.i ?? 0],
      ["Soft Go Live", L[87]?.i ?? 0],
      ["Post Go Live Support", L[89]?.i ?? 0],
      ["Other (training, documentation, ad hoc)", sum(91, 96)],
      ["Contingency", L[98]?.i ?? 0],
      ["Technical administrative overhead", e.overheadHours],
    ].map(([a, b]) => [a as string, num(b as number)]),
    { right: [1], foot: [["Total technical hours", num(e.techHours)]] },
  );

  d.h1("Sources in Scope");
  sourceTables(d, p, true);

  d.h1("Resourcing and Fees");
  d.h2("Phase 1 Summary - Time and Materials");
  d.para(`Pace: ${p.params.pace === "fast" ? "Fast" : "Medium"}. Estimated duration: ${e.weeks} weeks. ${p.migration ? "Migration project rate card." : "Standard project rate card."}`);
  feesTable(d, e, true);
  d.table(
    ["Hour build-up", "Hours"],
    [
      ["Implementation hours (incl. contingency)", num(e.implHours)],
      [`Testing (${p.params.testingPct}%)`, num(e.testingHours)],
      [`Administrative overhead (${p.params.overheadPct}%)`, num(e.overheadHours)],
      ["Total technical hours", num(e.techHours)],
    ],
    { right: [1] },
  );

  d.h1("Assumptions");
  d.h2("Scope");
  const scope = [
    `Contingency of ${Math.round((p.contingency ?? 0) * 100)}% applied to implementation hours.`,
    `${p.clientPm === false ? "The customer is NOT providing a project manager; SailPoint PM time is increased." : "The customer provides a project manager."}`,
    `Go-live releases planned: ${L[88]?.e ?? 0}. Soft go-live support: ${(L[87]?.e ?? 0) > 0 ? "included" : "not included"}. Post go-live support: ${(L[89]?.e ?? 0) > 0 ? "included" : "not included"}.`,
  ];
  if (p.params.designWeeks > 0) scope.push(`Design weeks: ${p.params.designWeeks} extra discovery week(s) up front.`);
  scope.push(...e.assumptions.map((a) => a.text));
  if (p.paramNotes.trim()) scope.push(`Parameter notes: ${p.paramNotes.trim()}`);
  if (e.licensed.length) scope.push(`Licensed connectors in scope: ${e.licensed.join(", ")}.`);
  if (e.vaMaybe.length) scope.push(`Connectors that may require a Virtual Appliance: ${e.vaMaybe.join(", ")}.`);
  if (p.extraAssumptions.trim()) scope.push(...p.extraAssumptions.split("\n").filter((l) => l.trim()));
  d.bullets(scope);
  for (const a of STANDARD_ASSUMPTIONS) {
    d.h2(a.title);
    d.para(a.text);
  }
  d.disclaimer();
  return d.finish();
}

export function buildClientPdf(p: Project, e: Estimate): jsPDF {
  const [sub, meta] = head(p, e);
  const d = new Doc("Budgetary Quote", sub, meta);

  customerSection(d, p);
  d.h1("Overview of Work");
  d.para(
    p.legacySystem.trim()
      ? `This engagement covers the implementation of Identity Security Cloud, including migration from ${p.legacySystem.trim()}. Work is organised into the following phases.`
      : "This engagement covers the implementation of Identity Security Cloud. Work is organised into the following phases.",
  );
  d.bullets(overview(p, e));

  d.h1("Sources in Scope");
  sourceTables(d, p, false);

  d.h1("Assumptions");
  const items: string[] = [];
  if (p.legacySystem.trim()) items.push(`The goal is to match the legacy functionality of ${p.legacySystem.trim()} where it is supported by Identity Security Cloud.`);
  if (live(p).some((a) => a.write === "Ticketing")) items.push("A ticketing system (such as ServiceNow) will be the mechanism for provisioning to disconnected applications.");
  items.push(`${e.lines[88]?.e ?? 1} go-live release(s) are assumed.`);
  items.push(...e.assumptions.filter((a) => a.id.startsWith("row-") && a.id !== "row-88").map((a) => a.text));
  if (p.extraAssumptions.trim()) items.push(...p.extraAssumptions.split("\n").filter((l) => l.trim()));
  d.bullets(items);

  d.h1("Resourcing and Fees");
  d.para("We recommend a phased approach to deliver a quicker return on investment: establish the foundation first, then roll in functionality iteratively.");
  feesTable(d, e, false);
  d.para(`Estimate: ${num(e.totalHours)} hours for a total of ${money(e.totalCost, e.currency)} over ${e.weeks} weeks.`);
  d.disclaimer();

  d.h1("Standard Project Assumptions");
  for (const a of STANDARD_ASSUMPTIONS) {
    d.h2(`${a.id} ${a.title}`);
    d.para(a.text);
  }
  return d.finish();
}

export const fileSlug = (s: string) => s.trim().replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "project";

function hexToRgb(hex: string | null): [number, number, number] {
  const vars = themeVars(hex);
  const h = (vars["--blue"] ?? "").replace("#", "");
  if (h.length !== 6) return BLUE;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function logoToPng(src: string | null): Promise<{ data: string; w: number; h: number } | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, 256 / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        canvas.getContext("2d")!.drawImage(img, 0, 0, w, h);
        resolve({ data: canvas.toDataURL("image/png"), w, h });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

const yn = (v: boolean | null) => (v === null ? "Not answered" : v ? "Yes" : "No");

export async function buildSummaryPdf(p: Project, e: Estimate, sourceDocs: string[] = []): Promise<jsPDF> {
  await loadPdfFonts();
  const logo = await logoToPng(p.logo);
  const name = p.title.trim() || p.customerName.trim() || "Scoping project";
  const cur = e.currency;
  const d = new Doc(
    "Scoping Summary",
    name,
    [p.customerName ? `Prepared for ${p.customerName}` : "Budgetary scope", regionName(p), today(), cur, ...(p.preparedBy ? [`By ${p.preparedBy}`] : [])],
    hexToRgb(p.brandColor),
    logo,
  );
  const customerName = p.customer.officialName || p.customerName.trim() || name;
  d.pdf.insertPage(1);
  d.pdf.setPage(1);
  drawCover(d.pdf, {
    title: "Scope Summary",
    headerRight: `${customerName} scope summary`,
    customer: customerName,
    preparedBy: p.preparedBy,
    customerLogo: logo,
    font: d.font,
  });
  d.coverPages = 1;
  d.pdf.setPage(2);
  d.para("INTERNAL USE ONLY - contains hours, rates and assumptions. Not for distribution to the customer.", { muted: true, italic: true });

  const c = p.customer;
  const details: [string, string][] = [
    ["Company", c.officialName || p.customerName],
    ["Head office", c.address],
    ["Country", c.country],
    ["Main phone", c.phone],
    ["General email", c.email],
    ["Founded / employees", [c.founded, c.employees && `${c.employees} employees`].filter(Boolean).join(" / ")],
    ["LinkedIn", c.linkedin],
  ].filter(([, v]) => v) as [string, string][];
  d.h1("Customer");
  if (details.length) d.table(["Detail", ""], details);
  if (c.description) d.para(c.description, { muted: true });
  const contacts = p.contacts.filter((x) => x.name || x.email);
  if (contacts.length) d.table(["Contact", "Role", "Email", "Phone"], contacts.map((x) => [[x.name, x.title].filter(Boolean).join(", "), x.role, x.email, x.phone]));
  else d.para("No customer contacts recorded.", { muted: true });

  d.h1("Scope at a glance");
  d.table(
    ["Item", "Value"],
    [
      ["Project", p.projectName || "Identity Security Cloud implementation"],
      ["Migration from IdentityIQ", yn(p.migration)],
      ...(p.legacySystem.trim() ? [["Migrating from", p.legacySystem.trim()]] : []),
      ["Customer provides a project manager", yn(p.clientPm)],
      ["Pace", p.params.pace === "fast" ? "Fast" : p.params.pace === "medium" ? "Medium" : "Not set"],
      ["Region and currency", `${regionName(p)} (${cur})`],
      ["Applications and sources", String(live(p).reduce((n, a) => n + a.qty, 0))],
      ["Total hours", num(e.totalHours)],
      ["Duration", `${e.weeks} weeks`],
      ["Estimated total", money(e.totalCost, cur)],
      ["Fixed-fee guidance", money(e.ffp.cost, cur)],
    ],
  );

  d.h1("Applications and sources");
  sourceTables(d, p, true);

  d.h1("Functionality in scope");
  d.bullets(overview(p, e));

  d.h1("Resourcing and fees");
  feesTable(d, e, false);
  d.para(`Estimate: ${num(e.totalHours)} hours for a total of ${money(e.totalCost, cur)} over ${e.weeks} weeks (${money(e.perDay, cur)} per day).`);

  d.h1("Project components");
  d.table(
    ["Component", "Hours", "Weeks"],
    e.components.map((x) => [x.label, num(x.hours), x.weeks ?? "N/A"]),
    { right: [1, 2], foot: [["Total", num(e.components.reduce((n, x) => n + x.hours, 0)), e.weeks]] },
  );

  d.h1("Technical configuration by feature");
  d.table(
    ["Feature", "Hours", "Weeks"],
    e.features.filter((f) => f.hours > 0 || f.label === "Total").map((f) => [f.label.replace(" (foundation and advanced configuration)", ""), num(f.hours), f.weeks]),
    { right: [1, 2] },
  );

  d.h1("Connector onboarding");
  d.table(
    ["Source type", "Sources", "Average hours"],
    e.sourcesSummary.filter((x) => x.count > 0 || x.label === "Total").map((x) => [x.label, x.count, num(x.avgHours)]),
    { right: [1, 2] },
  );
  if (e.licensed.length) d.para(`Licensed connectors in scope: ${e.licensed.join(", ")}.`);
  if (e.vaMaybe.length) d.para(`Connectors that may require a Virtual Appliance: ${e.vaMaybe.join(", ")}.`);

  d.h1("Assumptions");
  const notes = [
    ...e.assumptions.map((a) => a.text),
    ...(p.paramNotes.trim() ? [`Parameter notes: ${p.paramNotes.trim()}`] : []),
    ...(p.extraAssumptions.trim() ? p.extraAssumptions.split("\n").filter((l) => l.trim()) : []),
  ];
  d.bullets(notes.length ? notes : ["No additional assumptions."]);

  const flags = [...e.warnings.map((w) => w.text), ...e.gaps.map((g) => `Open: ${g.text}`)];
  if (flags.length) {
    d.h1("Review flags");
    d.bullets(flags);
  }

  if (sourceDocs.length) {
    d.h1("Context documents used");
    d.bullets(sourceDocs);
  }

  d.disclaimer();
  return d.finish();
}
