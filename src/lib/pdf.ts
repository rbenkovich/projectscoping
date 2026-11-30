import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { DISCLAIMER, STANDARD_ASSUMPTIONS, money, num } from "./format";
import type { AppLine, Estimate, Project } from "./model";

const BLUE: [number, number, number] = [31, 79, 216];
const INK: [number, number, number] = [26, 32, 44];
const MUTED: [number, number, number] = [95, 105, 125];
const MARGIN = 48;

class Doc {
  pdf = new jsPDF({ unit: "pt", format: "letter" });
  y = 0;
  w = this.pdf.internal.pageSize.getWidth();
  h = this.pdf.internal.pageSize.getHeight();
  textW = this.w - MARGIN * 2;

  constructor(public title: string, public subtitle: string, public meta: string[]) {
    const p = this.pdf;
    p.setFillColor(...BLUE);
    p.rect(0, 0, this.w, 86, "F");
    p.setTextColor(255);
    p.setFont("helvetica", "bold").setFontSize(21).text(title, MARGIN, 40);
    p.setFont("helvetica", "normal").setFontSize(11).text(subtitle, MARGIN, 60);
    p.setFontSize(9).text(meta.join("   |   "), MARGIN, 76);
    p.setTextColor(...INK);
    this.y = 116;
  }

  ensure(space: number) {
    if (this.y + space > this.h - 56) {
      this.pdf.addPage();
      this.y = MARGIN;
    }
  }

  h1(text: string) {
    this.ensure(50);
    this.pdf.setFont("helvetica", "bold").setFontSize(14).setTextColor(...BLUE).text(text, MARGIN, this.y);
    this.pdf.setDrawColor(...BLUE).setLineWidth(1).line(MARGIN, this.y + 6, this.w - MARGIN, this.y + 6);
    this.pdf.setTextColor(...INK);
    this.y += 24;
  }

  h2(text: string) {
    this.ensure(30);
    this.pdf.setFont("helvetica", "bold").setFontSize(10.5).setTextColor(...INK).text(text, MARGIN, this.y);
    this.y += 14;
  }

  para(text: string, opts: { muted?: boolean; italic?: boolean } = {}) {
    const p = this.pdf;
    p.setFont("helvetica", opts.italic ? "italic" : "normal").setFontSize(10);
    p.setTextColor(...(opts.muted ? MUTED : INK));
    (p.splitTextToSize(text, this.textW) as string[]).forEach((l) => {
      this.ensure(14);
      p.text(l, MARGIN, this.y);
      this.y += 13.5;
    });
    this.y += 5;
    p.setTextColor(...INK);
  }

  bullets(items: string[]) {
    const p = this.pdf;
    p.setFont("helvetica", "normal").setFontSize(10);
    items.forEach((it) => {
      (p.splitTextToSize(it, this.textW - 16) as string[]).forEach((l, i) => {
        this.ensure(14);
        if (i === 0) p.text("\u2022", MARGIN + 4, this.y);
        p.text(l, MARGIN + 16, this.y);
        this.y += 13.5;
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
      styles: { fontSize: 9, cellPadding: 5, textColor: INK },
      headStyles: { fillColor: BLUE, textColor: 255 },
      footStyles: { fillColor: [232, 237, 250], textColor: INK, fontStyle: "bold" },
      alternateRowStyles: { fillColor: [247, 249, 253] },
      columnStyles,
    });
    this.y = (this.pdf as any).lastAutoTable.finalY + 16;
  }

  disclaimer() {
    const p = this.pdf;
    const lines = p.splitTextToSize(DISCLAIMER, this.textW - 20) as string[];
    const boxH = lines.length * 12.5 + 18;
    this.ensure(boxH + 10);
    p.setFillColor(243, 245, 250).setDrawColor(200, 208, 225).roundedRect(MARGIN, this.y, this.textW, boxH, 4, 4, "FD");
    p.setFont("helvetica", "italic").setFontSize(9).setTextColor(...MUTED);
    lines.forEach((l, i) => p.text(l, MARGIN + 10, this.y + 16 + i * 12.5));
    p.setTextColor(...INK);
    this.y += boxH + 14;
  }

  finish(): jsPDF {
    const n = this.pdf.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      this.pdf.setPage(i);
      this.pdf.setFont("helvetica", "normal").setFontSize(8).setTextColor(...MUTED);
      this.pdf.text(`${this.title}  -  Page ${i} of ${n}`, this.w / 2, this.h - 26, { align: "center" });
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
    [p.customerName ? `Prepared for ${p.customerName}` : "Budgetary quote", p.params.rateLocation ?? "Blended rate", today(), e.currency],
  ];
}

export function buildInternalPdf(p: Project, e: Estimate): jsPDF {
  const [sub, meta] = head(p, e);
  const d = new Doc("In-House Budget Document", sub, meta);
  d.para("INTERNAL USE ONLY - not for distribution to the customer.", { muted: true, italic: true });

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
