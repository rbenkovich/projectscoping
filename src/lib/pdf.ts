import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { regionName } from "../data/regions";
import { drawCover, drawSailPointLogo } from "./cover";
import { loadPdfFonts, registerFonts } from "./pdffonts";
import { themeVars } from "./branding";
import { DISCLAIMER, STANDARD_ASSUMPTIONS, money, num } from "./format";
import { TRACK_LABEL, buildTimeline, shortDate, weekDate, type Timeline, type Track } from "./timeline";
import type { AppLine, Estimate, Project } from "./model";

const BLUE: [number, number, number] = [31, 79, 216];
const INK: [number, number, number] = [26, 32, 44];
const MUTED: [number, number, number] = [95, 105, 125];
const MARGIN = 48;

const tint = (c: [number, number, number], k: number): [number, number, number] => c.map((v) => Math.round(v + (255 - v) * k)) as [number, number, number];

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
    this.ensure(170);
    this.y += 10;
    this.pdf.setFont(this.font, "bold").setFontSize(20).setTextColor(...this.brand).text(text, MARGIN, this.y);
    this.pdf.setDrawColor(...this.brand).setLineWidth(1).line(MARGIN, this.y + 8, this.w - MARGIN, this.y + 8);
    this.pdf.setTextColor(...INK);
    this.y += 32;
  }

  h2(text: string) {
    this.ensure(80);
    this.y += 8;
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

  table(head: string[], body: (string | number)[][], opts: { foot?: (string | number)[][]; right?: number[]; widths?: number[] } = {}) {
    this.ensure(90);
    const right = new Set(opts.right ?? []);
    const columnStyles: Record<number, { halign: "left" | "right"; cellWidth?: number }> = {};
    head.forEach((_, i) => {
      columnStyles[i] = { halign: right.has(i) ? "right" : "left" };
      if (opts.widths) columnStyles[i].cellWidth = opts.widths[i] * this.textW;
    });
    autoTable(this.pdf, {
      startY: this.y,
      head: [head],
      body,
      foot: opts.foot,
      margin: { left: MARGIN, right: MARGIN, top: MARGIN, bottom: 60 },
      tableWidth: this.textW,
      styles: { font: this.font, fontSize: 11, cellPadding: { top: 6, bottom: 6, left: 6, right: 6 }, textColor: INK, valign: "middle" },
      headStyles: { fillColor: this.brand, textColor: 255, fontStyle: "bold" },
      footStyles: { fillColor: [232, 237, 250], textColor: INK, fontStyle: "bold" },
      alternateRowStyles: { fillColor: [247, 249, 253] },
      rowPageBreak: "avoid",
      columnStyles,
      didParseCell: (data) => {
        if ((data.section === "head" || data.section === "foot") && right.has(data.column.index)) data.cell.styles.halign = "right";
      },
    });
    this.y = (this.pdf as any).lastAutoTable.finalY + 18;
  }

  intro(text: string) {
    const p = this.pdf;
    p.setFont(this.font, "normal").setFontSize(11).setTextColor(...INK);
    const lines = p.splitTextToSize(text, this.textW) as string[];
    this.ensure(lines.length * 16.5 + 110);
    lines.forEach((l) => {
      p.text(l, MARGIN, this.y);
      this.y += 16.5;
    });
    this.y += 6;
  }

  callout(text: string) {
    const p = this.pdf;
    p.setFont(this.font, "normal").setFontSize(11);
    const lines = p.splitTextToSize(text, this.textW - 28) as string[];
    const boxH = lines.length * 16.5 + 18;
    this.ensure(boxH + 10);
    p.setFillColor(...tint(this.brand, 0.9)).roundedRect(MARGIN, this.y, this.textW, boxH, 5, 5, "F");
    p.setFillColor(...this.brand).rect(MARGIN, this.y, 4, boxH, "F");
    p.setTextColor(...INK);
    lines.forEach((l, i) => p.text(l, MARGIN + 16, this.y + 20 + i * 16.5));
    this.y += boxH + 14;
  }

  kpis(items: { label: string; value: string }[]) {
    const p = this.pdf;
    const gap = 10;
    const w = (this.textW - gap * (items.length - 1)) / items.length;
    const h = 62;
    this.ensure(h + 16);
    items.forEach((it, i) => {
      const x = MARGIN + i * (w + gap);
      p.setFillColor(...tint(this.brand, 0.92)).roundedRect(x, this.y, w, h, 6, 6, "F");
      p.setFont(this.font, "normal").setFontSize(11).setTextColor(...MUTED);
      p.text(it.label, x + 10, this.y + 20);
      p.setFont(this.font, "bold").setFontSize(20).setTextColor(...this.brand);
      p.text(p.splitTextToSize(it.value, w - 16)[0], x + 10, this.y + 47);
    });
    p.setTextColor(...INK);
    this.y += h + 18;
  }

  gantt(tl: Timeline, startIso?: string) {
    const p = this.pdf;
    const labelW = 190;
    const gridW = this.textW - labelW;
    const col = gridW / tl.weeks;
    const rowH = 30;
    const headH = startIso ? 44 : 24;
    const height = headH + tl.items.length * rowH;
    this.ensure(height + 40);
    const x0 = MARGIN + labelW;
    const y0 = this.y;
    const colors: Record<Track, [number, number, number]> = {
      plan: [123, 139, 168],
      build: this.brand,
      test: [224, 147, 43],
      live: [31, 157, 99],
      support: [141, 111, 209],
    };

    p.setFillColor(246, 248, 252).rect(MARGIN, y0, this.textW, headH, "F");
    p.setFont(this.font, "normal").setFontSize(11).setTextColor(...MUTED);
    const step = Math.max(1, Math.ceil(30 / col));
    const weekY = y0 + headH - 8;
    p.text("Week", MARGIN + 6, weekY);
    for (let w = 1; w <= tl.weeks; w += step) p.text(String(w), x0 + (w - 1) * col + col / 2, weekY, { align: "center" });
    if (startIso) {
      let lastX = -999;
      for (let w = 1; w <= tl.weeks; w++) {
        const d = weekDate(startIso, w)!;
        const prev = w > 1 ? weekDate(startIso, w - 1)! : null;
        if (prev && prev.getMonth() === d.getMonth()) continue;
        const x = x0 + (w - 1) * col;
        const label = d.toLocaleDateString("en-GB", { month: "short", year: "2-digit" }).replace("Sept", "Sep");
        if (x - lastX < 46 || x + 2 + p.getTextWidth(label) > MARGIN + this.textW) continue;
        lastX = x;
        p.text(label, x + 2, y0 + 15);
      }
    }

    p.setDrawColor(238, 241, 247).setLineWidth(0.5);
    for (let w = 0; w <= tl.weeks; w += step) p.line(x0 + w * col, y0 + headH, x0 + w * col, y0 + height);
    p.setDrawColor(226, 231, 241);
    p.line(x0, y0, x0, y0 + height);
    tl.items.forEach((it, i) => {
      const y = y0 + headH + i * rowH;
      p.line(MARGIN, y, MARGIN + this.textW, y);
      p.setFont(this.font, "normal").setFontSize(11).setTextColor(...INK);
      const lines = (p.splitTextToSize(it.label, labelW - 12) as string[]).slice(0, 2);
      const lh = 12.5;
      const top = y + rowH / 2 - (lines.length * lh) / 2 + 9.5;
      lines.forEach((l, j) => p.text(l, MARGIN + 6, top + j * lh));
      const bx = x0 + (it.start - 1) * col + 0.5;
      const bw = it.weeks * col - 1;
      p.setFillColor(...colors[it.track]).roundedRect(bx, y + 6, bw, rowH - 12, 3, 3, "F");
      const t = `${it.weeks} wk${it.weeks === 1 ? "" : "s"}`;
      if (bw > p.getTextWidth(t) + 10) {
        p.setTextColor(255).setFont(this.font, "bold").text(t, bx + bw / 2, y + rowH / 2 + 4, { align: "center" });
      }
    });
    const yEnd = y0 + height;
    p.line(MARGIN, yEnd, MARGIN + this.textW, yEnd);
    this.y = yEnd + 14;

    let lx = MARGIN;
    p.setFont(this.font, "normal").setFontSize(11).setTextColor(...MUTED);
    (Object.keys(TRACK_LABEL) as Track[]).forEach((t) => {
      const label = TRACK_LABEL[t];
      const w = p.getTextWidth(label) + 24;
      if (lx + w > MARGIN + this.textW) {
        lx = MARGIN;
        this.y += 18;
      }
      p.setFillColor(...colors[t]).roundedRect(lx, this.y - 8, 10, 10, 2, 2, "F");
      p.text(label, lx + 16, this.y);
      lx += w + 8;
    });
    p.setTextColor(...INK);
    this.y += 26;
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
    widths: [0.3, 0.2, 0.12, 0.18, 0.2],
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

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function names(list: string[], max = 4) {
  const u = Array.from(new Set(list.filter(Boolean)));
  if (u.length === 0) return "";
  if (u.length === 1) return u[0];
  if (u.length <= max) return `${u.slice(0, -1).join(", ")} and ${u[u.length - 1]}`;
  return `${u.slice(0, max).join(", ")} and ${u.length - max} more`;
}

const WRITE_PLAIN: Record<string, string> = {
  NA: "Read only",
  Auto: "Automatic",
  Manual: "Manual tasks",
  Ticketing: "Via ticket",
};

function monthsText(weeks: number) {
  const m = Math.round(weeks / 4.345);
  return m <= 1 ? "about a month" : `about ${m} months`;
}

function includedItems(p: Project, e: Estimate): [string, string][] {
  const L = e.lines;
  const apps = live(p);
  const sys = apps.reduce((n, a) => n + a.qty, 0);
  const auth = apps.filter((a) => a.auth || a.type === "NELM");
  const items: [string, string][] = [];
  items.push([
    "Connecting your systems",
    `We set up Identity Security Cloud and connect ${plural(sys, "system")}${auth.length ? `, including ${plural(auth.reduce((n, a) => n + a.qty, 0), "authoritative source")} (${names(auth.map((a) => a.name || a.type))}), which tell it who works for you` : ""}. This is the foundation everything else builds on.`,
  ]);
  if ((L[52]?.e ?? 0) > 0 || (L[24]?.i ?? 0) + (L[26]?.i ?? 0) > 0)
    items.push([
      "Automatic joiner, mover and leaver handling",
      `Accounts and access are created, changed and removed automatically as people join, move or leave${(L[53]?.e ?? 0) > 0 ? ` (${plural(L[53].e, "lifecycle event")} configured)` : ""}${(L[59]?.e ?? 0) > 0 ? `, with ${plural(L[59].e, "standard access role")} granted by default` : ""}.`,
    ]);
  if ((L[61]?.e ?? 0) > 0)
    items.push(["Self-service access requests", `Staff can ask for access themselves and have it approved, covering ${plural(L[62]?.e ?? 0, "requestable item")}${(L[63]?.e ?? 0) > 0 ? ", with a workshop to design the request process" : ""}.`]);
  if ((L[48]?.e ?? 0) > 0) items.push(["Access reviews", "Managers can regularly review who has access to what and remove anything that is not needed, which supports audits."]);
  if ((L[39]?.e ?? 0) > 0) items.push(["Password management", "Staff can reset and sync passwords across the connected systems in a controlled way."]);
  if ((L[65]?.e ?? 0) > 0) items.push(["Separation of duties", "Rules that stop one person holding access combinations that create risk, such as raising and approving the same payment."]);
  const adv = [69, 70, 71, 72, 73, 74, 75, 76, 78, 79, 80, 81, 82, 83, 84, 85].filter((r) => (L[r]?.e ?? 0) > 0);
  if (adv.length) items.push(["Integrations and extra features", "The advanced integrations and custom workflows itemised in the scope."]);
  if ((L[35]?.e ?? 0) + (L[36]?.e ?? 0) + (L[37]?.e ?? 0) > 0) items.push(["Ticketing integration", "Access for systems that cannot be updated directly is handled by raising tickets in your service desk."]);
  items.push(["Testing and go-live", "We support your team through user acceptance testing, fix what is found, then move the solution into production."]);
  if ((L[87]?.e ?? 0) > 0 || (L[89]?.e ?? 0) > 0)
    items.push(["Support after go-live", `${(L[87]?.e ?? 0) > 0 ? "Close support while your users start using the system" : ""}${(L[87]?.e ?? 0) > 0 && (L[89]?.e ?? 0) > 0 ? ", followed by " : ""}${(L[89]?.e ?? 0) > 0 ? "extra support (hypercare) until things settle" : ""}.`]);
  return items;
}

export async function buildSummaryPdf(p: Project, e: Estimate, sourceDocs: string[] = []): Promise<jsPDF> {
  await loadPdfFonts();
  const logo = await logoToPng(p.logo);
  const name = p.title.trim() || p.customerName.trim() || "Scoping project";
  const cur = e.currency;
  const customerName = p.customer.officialName || p.customerName.trim() || name;
  const d = new Doc(
    "Budgetary Quote",
    name,
    [p.customerName ? `Prepared for ${p.customerName}` : "Budgetary quote", regionName(p), today(), cur, ...(p.preparedBy ? [`By ${p.preparedBy}`] : [])],
    hexToRgb(p.brandColor),
    logo,
  );
  d.pdf.insertPage(1);
  d.pdf.setPage(1);
  drawCover(d.pdf, {
    title: "Budgetary Quote",
    headerRight: `${customerName} budgetary quote`,
    customer: customerName,
    preparedBy: p.preparedBy,
    customerLogo: logo,
    font: d.font,
  });
  d.coverPages = 1;
  d.pdf.setPage(2);

  const apps = live(p);
  const sys = apps.reduce((n, a) => n + a.qty, 0);
  const tl = buildTimeline(p, e);
  const grp = groups(p);
  const authN = grp[0].apps.reduce((n, a) => n + a.qty, 0);
  const goal = p.migration
    ? `move from ${p.legacySystem.trim() || "SailPoint IdentityIQ"} to`
    : "put in place";

  d.h1("Executive summary");
  d.para(
    `${customerName} plans to ${goal} SailPoint Identity Security Cloud. This is a cloud service that makes sure the right people have the right access to the right systems at the right time, and that you can show an auditor why.`,
  );
  d.para(
    `This budgetary quote sets out the work SailPoint Professional Services expects to do to get it running. It covers ${plural(sys, "connected system")}${authN ? `, ${plural(authN, "of them an authoritative source", "of them authoritative sources")} that hold your master list of people` : ""}. We estimate ${e.weeks} weeks of work (${monthsText(e.weeks)}) for a total of ${money(e.totalCost, cur)}.`,
  );
  d.kpis([
    { label: "Estimated total", value: money(e.totalCost, cur) },
    { label: "Duration", value: `${e.weeks} weeks` },
    { label: "Total effort", value: `${num(e.totalHours)} hrs` },
    { label: "Systems connected", value: String(sys) },
  ]);

  d.h2("What is included");
  d.para("Here is what the project delivers, in plain terms.", { muted: true });
  const items = includedItems(p, e);
  d.bullets(items.map(([t, text]) => `${t}: ${text}`));

  d.h2("How the work is organised");
  if (tl.weeks > 0) {
    const by = (id: string) => tl.items.find((i) => i.id === id);
    const build = tl.items.filter((i) => i.track === "build");
    const bEnd = build.length ? Math.max(...build.map((i) => i.start + i.weeks - 1)) : 0;
    const uat = by("uat");
    const gl = by("golive");
    const parts = [
      `Weeks ${tl.milestones[0].week} to ${bEnd}: kickoff, then building and configuring the solution in stages`,
      uat ? `Weeks ${uat.start} to ${uat.start + uat.weeks - 1}: your team tests it` : "",
      gl ? `Week ${gl.start}: go-live` : "",
      tl.weeks > (gl ? gl.start : bEnd) ? `Weeks ${(gl ? gl.start : bEnd) + 1} to ${tl.weeks}: support after go-live` : "",
    ].filter(Boolean);
    const dsg = by("design");
    d.para(`${dsg ? `The project starts with ${plural(dsg.weeks, "week")} of design and discovery. ` : ""}The plan runs for ${tl.weeks} weeks in total. A full chart follows later in this document.`);
    d.bullets(parts);
  }

  d.h2("What it costs");
  d.para(
    `The estimate is ${num(e.totalHours)} hours for ${money(e.totalCost, cur)} over ${e.weeks} weeks, which works out at about ${money(e.perDay, cur)} per working day. It is based on time and materials, so you pay for the effort used. A fixed-price option would be about ${money(e.ffp.cost, cur)}.`,
  );
  d.callout("This is a budgetary quote: a reliable planning figure, not a final price. It will be firmed up in a detailed Statement of Work after further discovery. This document is for internal use, as it shows hours and rates.");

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
  const contacts = p.contacts.filter((x) => x.name || x.email);
  d.h1("About the customer");
  d.intro("These are the details we hold for the customer and the people we will work with. Please check they are right.");
  if (details.length) d.table(["Detail", "Information"], details, { widths: [0.3, 0.7] });
  if (c.description) d.para(c.description, { muted: true });
  if (contacts.length)
    d.table(
      ["Contact", "Role on the project", "Email", "Phone"],
      contacts.map((x) => [[x.name, x.title].filter(Boolean).join(", "), x.role, x.email, x.phone]),
      { widths: [0.28, 0.24, 0.28, 0.2] },
    );
  else d.para("No customer contacts have been recorded yet.", { muted: true });

  d.h1("Project details");
  d.intro("The main choices this quote is based on. If any of these change, the estimate changes too.");
  d.table(
    ["Item", "Detail"],
    [
      ["Project", p.projectName || "Identity Security Cloud implementation"],
      ["Moving from a previous product", p.migration ? `Yes${p.legacySystem.trim() ? ` (${p.legacySystem.trim()})` : ""}` : yn(p.migration)],
      ["Customer provides a project manager", yn(p.clientPm)],
      ["Delivery pace", p.params.pace === "fast" ? "Fast" : p.params.pace === "medium" ? "Medium" : "Not set"],
      ["Country and currency", `${regionName(p)} (${cur})`],
      ["Systems connected", String(sys)],
      ["Total effort", `${num(e.totalHours)} hours`],
      ["Duration", `${e.weeks} weeks`],
      ["Estimated total", money(e.totalCost, cur)],
      ["Fixed-price option (guidance)", money(e.ffp.cost, cur)],
    ],
    { widths: [0.4, 0.6] },
  );

  d.h1("Systems in scope");
  d.intro("These are the systems the project connects to. They are grouped by the role each plays. The last column shows what we set up for each system.");
  const groupText: Record<string, string> = {
    "Authoritative Sources": "Authoritative sources are where your trusted list of people comes from, such as an HR system or a directory.",
    "Authentication Sources": "Authentication sources are the systems people use to sign in.",
    "Original Data Sources": "These are the applications and systems that Identity Security Cloud reads from and, where shown, updates.",
  };
  for (const g of grp) {
    if (g.apps.length === 0) continue;
    d.h2(g.title);
    d.para(groupText[g.title] ?? "", { muted: true });
    d.table(
      ["Qty", "System", "Connection type", "Account changes", "What we set up"],
      g.apps.map((a) => [a.qty, a.name || a.type, a.type, WRITE_PLAIN[a.write] ?? a.write, caps(a).join(", ")]),
      { right: [0], widths: [0.07, 0.2, 0.23, 0.15, 0.35] },
    );
  }

  if (tl.weeks > 0) {
    d.h1("Project timeline");
    d.intro(
      `This chart shows when each part of the work is expected to happen across the ${tl.weeks} weeks. Longer bars are bigger pieces of work, and some run side by side. It is a guide, and the detailed plan will confirm the dates${p.startDate ? "" : ". No start date has been set, so weeks are counted from the start of the project"}.`,
    );
    d.gantt(tl, p.startDate);
    d.h2("Key dates");
    d.para("The points to plan around.", { muted: true });
    d.table(
      ["Milestone", "Week", "Date"],
      tl.milestones.map((m) => [m.label, m.week, p.startDate ? shortDate(weekDate(p.startDate, m.week)) : "Set a start date"]),
      { right: [1, 2], widths: [0.5, 0.2, 0.3] },
    );
    d.h2("Phase by phase");
    d.para("Each phase with when it runs, how long it takes and the effort behind it.", { muted: true });
    d.table(
      ["Phase", "Starts", "Ends", "Weeks", "Hours"],
      tl.items.map((i) => [
        i.label,
        p.startDate ? shortDate(weekDate(p.startDate, i.start)) : `Week ${i.start}`,
        p.startDate ? shortDate(weekDate(p.startDate, i.start + i.weeks - 1, true)) : `Week ${i.start + i.weeks - 1}`,
        i.weeks,
        i.hours > 0 ? num(i.hours) : "-",
      ]),
      { right: [1, 2, 3, 4], widths: [0.38, 0.19, 0.19, 0.12, 0.12] },
    );
  }

  d.h1("Resourcing and fees");
  d.intro(
    "This table shows who works on the project, for how long and at what cost. Hours are multiplied by the hourly rate for each role to give the cost. The total at the bottom is the estimate for the whole project.",
  );
  feesTable(d, e, false);

  d.h1("How the effort is split");
  d.intro("This table groups the hours by the main kinds of work, so you can see where the effort goes. Weeks show how long each kind of work would take on its own.");
  d.table(
    ["Kind of work", "Hours", "Weeks"],
    e.components.map((x) => [x.label, num(x.hours), x.weeks ?? "N/A"]),
    { right: [1, 2], widths: [0.6, 0.2, 0.2], foot: [["Total", num(e.components.reduce((n, x) => n + x.hours, 0)), e.weeks]] },
  );

  d.h2("Hours by feature");
  d.para("The same effort grouped by what is being delivered, such as connecting systems, access requests or access reviews.", { muted: true });
  d.table(
    ["Feature", "Hours", "Weeks"],
    e.features.filter((f) => f.hours > 0 || f.label === "Total").map((f) => [f.label.replace(" (foundation and advanced configuration)", ""), num(f.hours), f.weeks]),
    { right: [1, 2], widths: [0.6, 0.2, 0.2] },
  );

  d.h2("Connecting your systems");
  d.para("Connecting each system takes a different amount of effort depending on how complex it is. This table shows how many systems fall into each level and the average hours for each.", { muted: true });
  d.table(
    ["Complexity of connection", "Systems", "Average hours each"],
    e.sourcesSummary.filter((x) => x.count > 0 || x.label === "Total").map((x) => [x.label, x.count, num(x.avgHours)]),
    { right: [1, 2], widths: [0.6, 0.2, 0.2] },
  );
  if (e.licensed.length) d.para(`Licensed connectors in scope: ${e.licensed.join(", ")}.`);
  if (e.vaMaybe.length) d.para(`Connectors that may need a Virtual Appliance (a small server in your network): ${e.vaMaybe.join(", ")}.`);

  d.h1("Assumptions");
  d.intro("This quote is based on the points below. If any of them turn out not to be true, the effort and cost may change.");
  const notes = [
    ...e.assumptions.map((a) => a.text),
    ...(p.paramNotes.trim() ? [`Parameter notes: ${p.paramNotes.trim()}`] : []),
    ...(p.extraAssumptions.trim() ? p.extraAssumptions.split("\n").filter((l) => l.trim()) : []),
  ];
  d.bullets(notes.length ? notes : ["No additional assumptions."]);

  const flags = [...e.warnings.map((w) => w.text), ...e.gaps.map((g) => `Open: ${g.text}`)];
  if (flags.length) {
    d.h2("Things to check");
    d.para("These points need attention before the quote is final.", { muted: true });
    d.bullets(flags);
  }

  if (sourceDocs.length) {
    d.h2("Documents used");
    d.para("The scoping was informed by these documents.", { muted: true });
    d.bullets(sourceDocs);
  }

  d.disclaimer();
  return d.finish();
}
