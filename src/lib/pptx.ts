import JSZip from "jszip";
import templateUrl from "../assets/proposal-template.pptx?url";
import { CONNECTORS } from "../data/connectors";
import { STANDARD_ASSUMPTIONS, money, num } from "./format";
import { includedItems, monthsText, plural } from "./narrative";
import type { Estimate, Project } from "./model";
import { caps, groups } from "./pdf";
import { deferredNames } from "./whatif";
import { TRACK_LABEL, buildTimeline, shortDate, weekDate, type Timeline, type Track } from "./timeline";

export interface DeckOptions {
  pricing: boolean;
  hours: boolean;
}

interface Slide {
  title: string;
  layout: number;
  build: (n: number) => string;
  logo?: { data: string; w: number; h: number };
}

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const W = 12192000;
const LEFT = 406400;
const WIDTH = 11430000;

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

interface Run {
  text: string;
  bold?: boolean;
  color?: string;
}
interface Para {
  runs: Run[];
  sz?: number;
  algn?: "l" | "ctr" | "r";
  bullet?: boolean;
}

const P = (text: string, o: Partial<Para> & { bold?: boolean; color?: string } = {}): Para => ({ runs: [{ text, bold: o.bold, color: o.color }], sz: o.sz, algn: o.algn, bullet: o.bullet });
const lead = (head: string, text: string, sz?: number): Para => ({ runs: [{ text: `${head}: `, bold: true }, { text }], sz });

function runXml(r: Run, sz?: number) {
  const attrs = `lang="en-US"${sz ? ` sz="${sz}"` : ""}${r.bold ? ' b="1"' : ""}`;
  const fill = r.color ? `<a:solidFill><a:srgbClr val="${r.color}"/></a:solidFill>` : "";
  return `<a:r><a:rPr ${attrs}>${fill}</a:rPr><a:t xml:space="preserve">${esc(r.text)}</a:t></a:r>`;
}

function paraXml(p: Para) {
  const ppr = p.algn ? `<a:pPr algn="${p.algn}"/>` : "<a:pPr/>";
  return `<a:p>${ppr}${p.runs.map((r) => runXml(r, p.sz)).join("")}</a:p>`;
}

class SlideBuilder {
  private shapes: string[] = [];
  private id = 1;
  private footer: number;
  constructor(private layout: number) {
    this.footer = footerIdx(layout);
  }
  next() {
    return ++this.id;
  }
  ph(name: string, attrs: string, paras: Para[], at?: { x: number; y: number; w: number; h: number }) {
    const id = this.next();
    const spPr = at ? `<p:spPr><a:xfrm><a:off x="${at.x}" y="${at.y}"/><a:ext cx="${at.w}" cy="${at.h}"/></a:xfrm></p:spPr>` : "<p:spPr/>";
    this.shapes.push(
      `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${esc(name)}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph ${attrs}/></p:nvPr></p:nvSpPr>${spPr}<p:txBody><a:bodyPr><a:normAutofit/></a:bodyPr><a:lstStyle/>${(paras.length ? paras : [P(" ")]).map(paraXml).join("")}</p:txBody></p:sp>`,
    );
  }
  title(text: string, o: { sz?: number; color?: string; at?: { x: number; y: number; w: number; h: number } } = {}) {
    this.ph("Title", 'type="title"', [P(text, { sz: o.sz, color: o.color })], o.at);
  }
  raw(xml: string) {
    this.shapes.push(xml);
  }
  box(name: string, x: number, y: number, w: number, h: number, paras: Para[], o: { fill?: string; anchor?: string; geom?: string; ins?: number } = {}) {
    const id = this.next();
    const fill = o.fill ? `<a:solidFill><a:srgbClr val="${o.fill}"/></a:solidFill>` : "<a:noFill/>";
    const geom = o.geom === "roundRect" ? '<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 22000"/></a:avLst></a:prstGeom>' : '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>';
    const ins = o.ins ?? 0;
    this.shapes.push(
      `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${esc(name)}"/><p:cNvSpPr${o.fill ? "" : ' txBox="1"'}/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${Math.round(x)}" y="${Math.round(y)}"/><a:ext cx="${Math.round(w)}" cy="${Math.round(h)}"/></a:xfrm>${geom}${fill}</p:spPr><p:txBody><a:bodyPr wrap="square" lIns="${ins}" rIns="${ins}" tIns="0" bIns="0" anchor="${o.anchor ?? "ctr"}"><a:noAutofit/></a:bodyPr><a:lstStyle/>${(paras.length ? paras : [P(" ")]).map(paraXml).join("")}</p:txBody></p:sp>`,
    );
  }
  pic(name: string, rid: string, x: number, y: number, w: number, h: number) {
    const id = this.next();
    this.shapes.push(
      `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${esc(name)}" descr="${esc(name)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${Math.round(x)}" y="${Math.round(y)}"/><a:ext cx="${Math.round(w)}" cy="${Math.round(h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`,
    );
  }
  table(x: number, y: number, widths: number[], rows: string[][], o: { rowH?: number; sz?: number; right?: number[]; totalRow?: boolean } = {}) {
    const id = this.next();
    const rowH = o.rowH ?? 380000;
    const sz = o.sz ?? 1400;
    const right = new Set(o.right ?? []);
    const cell = (text: string, ci: number, ri: number) => {
      const head = ri === 0;
      const total = o.totalRow && ri === rows.length - 1;
      const fill = head ? "0033A1" : total ? "DAE1E9" : ri % 2 === 0 ? "F4F7FB" : "FFFFFF";
      const color = head ? "FFFFFF" : "1A202C";
      const bold = head || total;
      return `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:pPr algn="${right.has(ci) ? "r" : "l"}"/><a:r><a:rPr lang="en-US" sz="${sz}"${bold ? ' b="1"' : ""}><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></a:rPr><a:t xml:space="preserve">${esc(text)}</a:t></a:r></a:p></a:txBody><a:tcPr marL="91440" marR="91440" marT="45720" marB="45720" anchor="ctr"><a:lnL w="0"><a:noFill/></a:lnL><a:lnR w="0"><a:noFill/></a:lnR><a:lnT w="0"><a:noFill/></a:lnT><a:lnB w="6350"><a:solidFill><a:srgbClr val="DAE1E9"/></a:solidFill></a:lnB><a:solidFill><a:srgbClr val="${fill}"/></a:solidFill></a:tcPr></a:tc>`;
    };
    const total = widths.reduce((s, v) => s + v, 0);
    this.shapes.push(
      `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Table ${id}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${total}" cy="${rowH * rows.length}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1" bandRow="1"/><a:tblGrid>${widths.map((w) => `<a:gridCol w="${w}"/>`).join("")}</a:tblGrid>${rows
        .map((r, ri) => `<a:tr h="${rowH}">${r.map((t, ci) => cell(t, ci, ri)).join("")}</a:tr>`)
        .join("")}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`,
    );
  }
  finish(n: number, year: number, withFooter = true) {
    const num = this.next();
    const foot = this.next();
    const tail = withFooter
      ? `<p:sp><p:nvSpPr><p:cNvPr id="${num}" name="Slide number"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldNum" idx="12"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr><a:normAutofit/></a:bodyPr><a:lstStyle/><a:p><a:fld id="{A1B2C3D4-E5F6-47A8-91B2-0000000000${String(n).padStart(2, "0")}}" type="slidenum"><a:rPr lang="en-US"/><a:t>${n}</a:t></a:fld></a:p></p:txBody></p:sp><p:sp><p:nvSpPr><p:cNvPr id="${foot}" name="Footer"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="ftr" idx="${this.footer}"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr><a:normAutofit/></a:bodyPr><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t xml:space="preserve">\u00a9 ${year} SailPoint Technologies, Inc. All rights reserved.</a:t></a:r></a:p></p:txBody></p:sp>`
      : "";
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld ${NS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${this.shapes.join("")}${tail}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
  }
}

const L = { title: 1, agenda: 4, content: 5, threeCols: 7, twoContent: 8, section: 12, thanks: 14, titleOnly: 15 };
const FOOT: Record<number, number> = { [L.agenda]: 3, [L.content]: 3, [L.twoContent]: 3, [L.thanks]: 3 };
const footerIdx = (layout: number) => FOOT[layout] ?? 13;

function chunk<T>(items: T[], weight: (t: T) => number, maxWeight: number): T[][] {
  const out: T[][] = [];
  let cur: T[] = [];
  let w = 0;
  items.forEach((it) => {
    const x = weight(it);
    if (cur.length && w + x > maxWeight) {
      out.push(cur);
      cur = [];
      w = 0;
    }
    cur.push(it);
    w += x;
  });
  if (cur.length) out.push(cur);
  return out;
}

const lines = (p: Para, perLine: number) => Math.max(1, Math.ceil(p.runs.reduce((n, r) => n + r.text.length, 0) / perLine));

const trim = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}\u2026` : s);

const longDate = () => new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

const TRACK_COLOR: Record<Track, string> = { plan: "415364", build: "0033A1", test: "0071CE", live: "CC27B0", support: "54C0E8" };

function contentSlides(title: string, paras: Para[], sz: number, perLine: number, maxLines: number): Slide[] {
  const parts = chunk(paras, (p) => lines(p, perLine) + 0.6, maxLines);
  return parts.map((part, i) => ({
    title: parts.length > 1 ? `${title} (${i + 1} of ${parts.length})` : title,
    layout: L.content,
    build: (n) => {
      const s = new SlideBuilder(L.content);
      s.title(parts.length > 1 ? `${title} (${i + 1} of ${parts.length})` : title);
      s.ph("Content", 'idx="1"', part.map((p) => ({ ...p, sz })));
      return s.finish(n, new Date().getFullYear());
    },
  }));
}

function sectionSlide(num: string, title: string): Slide {
  return {
    title,
    layout: L.section,
    build: (n) => {
      const sb = new SlideBuilder(L.section);
      sb.title(title, { sz: 4400, at: { x: 1299031, y: 1828800, w: 5148239, h: 1600200 } });
      sb.box("Section number", 145960, 2074902, 1150000, 1108000, [P(num, { sz: 6600, bold: true, color: "FFFFFF" })]);
      return sb.finish(n, new Date().getFullYear());
    },
  };
}

function ganttSlide(tl: Timeline, startIso: string | undefined): Slide {
  return {
    title: "High-level timeline",
    layout: L.titleOnly,
    build: (n) => {
      const s = new SlideBuilder(L.titleOnly);
      s.title("High-level timeline");
      const labelW = 3050000;
      const gx = LEFT + labelW;
      const gw = LEFT + WIDTH - gx;
      const col = gw / tl.weeks;
      const top = 1480000;
      const monthH = startIso ? 260000 : 0;
      const headH = 280000;
      const legendH = 380000;
      const n_ = tl.items.length;
      const rowH = Math.min(400000, (6250000 - top - monthH - headH - legendH) / n_);
      const y0 = top + monthH + headH;
      const step = Math.max(1, Math.ceil(420000 / col));
      const muted = "415364";

      s.box("Week label", LEFT, top + monthH, labelW, headH, [P("Week", { sz: 1100, color: muted })]);
      for (let w = 1; w <= tl.weeks; w += step) s.box(`Week ${w}`, gx + (w - 1) * col, top + monthH, col * step, headH, [P(String(w), { sz: 1100, color: muted, algn: "l" })]);
      if (startIso) {
        let last = -1e9;
        for (let w = 1; w <= tl.weeks; w++) {
          const d = weekDate(startIso, w)!;
          const prev = w > 1 ? weekDate(startIso, w - 1)! : null;
          if (prev && prev.getMonth() === d.getMonth()) continue;
          const x = gx + (w - 1) * col;
          if (x - last < 650000) continue;
          last = x;
          s.box(`Month ${w}`, x, top, 700000, monthH, [P(d.toLocaleDateString("en-GB", { month: "short", year: "2-digit" }).replace("Sept", "Sep"), { sz: 1100, bold: true, color: muted })]);
        }
      }
      s.box("Header rule", LEFT, y0 - 6350, WIDTH, 12700, [], { fill: "DAE1E9" });
      tl.items.forEach((it, i) => {
        const y = y0 + i * rowH;
        s.box(`Label ${i + 1}`, LEFT, y, labelW - 80000, rowH, [P(trim(it.label, 38), { sz: 1200, color: "1A202C" })]);
        const bx = gx + (it.start - 1) * col + 6000;
        const bw = Math.max(40000, it.weeks * col - 12000);
        const txt = bw > 650000 ? `${it.weeks} wk${it.weeks === 1 ? "" : "s"}` : "";
        s.box(`Bar ${i + 1}`, bx, y + rowH * 0.18, bw, rowH * 0.64, [P(txt, { sz: 1000, bold: true, color: "FFFFFF", algn: "ctr" })], { fill: TRACK_COLOR[it.track], geom: "roundRect" });
        s.box(`Row rule ${i + 1}`, LEFT, y + rowH - 3000, WIDTH, 6350, [], { fill: "EEF1F6" });
      });
      let lx = LEFT;
      const ly = y0 + n_ * rowH + 140000;
      (Object.keys(TRACK_LABEL) as Track[]).forEach((t) => {
        s.box(`Legend ${t}`, lx, ly + 40000, 150000, 150000, [], { fill: TRACK_COLOR[t], geom: "roundRect" });
        s.box(`Legend text ${t}`, lx + 220000, ly, 1900000, 230000, [P(TRACK_LABEL[t], { sz: 1100, color: muted })]);
        lx += 2250000;
      });
      return s.finish(n, new Date().getFullYear());
    },
  };
}

function customerAssumptions(p: Project, e: Estimate): string[] {
  const items: string[] = [];
  if (p.legacySystem.trim()) items.push(`The goal is to match the legacy functionality of ${p.legacySystem.trim()} where Identity Security Cloud supports it.`);
  if (p.apps.some((a) => a.qty > 0 && a.write === "Ticketing")) items.push("A ticketing system, such as ServiceNow, will be used to provision to disconnected applications.");
  const releases = e.lines[88]?.e ?? 1;
  items.push(`${plural(releases, "go-live release")} ${releases === 1 ? "is" : "are"} assumed.`);
  if (p.thirdTenant) items.push("A third tenant is included, with 80 hours to build and check the configuration in it.");
  const later = deferredNames(p);
  if (later.length) items.push(`Planned for a later phase and not included in this estimate: ${later.join(", ")}.`);
  items.push(
    ...e.assumptions
      .filter((a) => a.id.startsWith("row-") && a.id !== "row-88")
      .map((a) =>
        a.text
          .replace(/\s*\((worksheet|recommended)[^)]*\)/gi, (m) => (/day|hour/i.test(m) ? m.replace(/\((worksheet default of|worksheet assumption of|recommended)\s*/i, "(").replace(/;.*\)/, ")") : ""))
          .replace(/,?\s*to teach the customer to fish/gi, "")
          .replace(/\s*:\s*(\d+)\s*$/, ": $1")
          .replace(/\.?$/, "."),
      ),
  );
  if (p.extraAssumptions.trim()) items.push(...p.extraAssumptions.split("\n").filter((l) => l.trim()));
  return items;
}

const ROLE_DUTIES: Record<string, string> = {
  lead: "Project oversight and guidance from SailPoint's leadership team.",
  pl: "Facilitation and direction. Main point of escalation, responsible for delivery success, resources, next steps and budget.",
  sa: "Identity security expert who guides the project: requirements, use cases, technical solution and configuration.",
  asa: "Extra architecture capacity for larger projects.",
  imp: "Configures the solution and helps fix defects found during your testing.",
  impo: "Configures the solution from an offshore delivery centre, under the onshore team's direction.",
};

function tableSlide(title: string, build: (s: SlideBuilder) => void): Slide {
  return {
    title,
    layout: L.titleOnly,
    build: (n) => {
      const s = new SlideBuilder(L.titleOnly);
      s.title(title);
      build(s);
      return s.finish(n, new Date().getFullYear());
    },
  };
}

function risksFor(p: Project, e: Estimate, weeks: number): [string, string][] {
  const risks: [string, string][] = [
    ["Data quality and identity correlation", "Inconsistent attributes across sources can slow correlation. We profile the data early and report uncorrelated accounts for review."],
    ["Availability of source owners and testers", "Named owners and testers are agreed at kickoff and tracked in the project plan, with sign-off within agreed timeframes."],
  ];
  if (p.clientPm === false) risks.push(["No customer project manager", "SailPoint project management is included in the estimate to keep the plan, risks and decisions on track."]);
  else risks.push(["Customer project manager capacity", "The customer project manager coordinates owners, testers and decisions. We agree the time this needs at kickoff."]);
  const ws = p.apps.some((a) => a.qty > 0 && [...CONNECTORS, ...(p.customConnectors ?? [])].find((c) => c.name === a.type)?.s === 3);
  if (ws || e.vaMaybe.length) risks.push(["Integration complexity", "Web services and virtual appliance connections are confirmed in the requirements workshop. Differences go through change control."]);
  if (p.migration) risks.push(["Migration from the legacy system", `We map ${p.legacySystem.trim() || "IdentityIQ"} functionality early and run the old and new in parallel until sign-off.`]);
  if (weeks > 20) risks.push(["Scope change over a longer plan", "Incremental go-lives deliver value early, and any change is handled through the agreed change process."]);
  return risks.slice(0, 5);
}

export function planDeck(project: Project, est: Estimate, opts: DeckOptions): Slide[] {
  const tl = buildTimeline(project, est);
  const cur = est.currency;
  const customer = project.customer.officialName || project.customerName.trim() || project.title.trim() || "Customer";
  const apps = project.apps.filter((a) => a.qty > 0);
  const sys = apps.reduce((n, a) => n + a.qty, 0);
  const goal = project.migration ? `move from ${project.legacySystem.trim() || "SailPoint IdentityIQ"} to` : "put in place";
  const year = new Date().getFullYear();
  const start = project.startDate;
  const slides: Slide[] = [];

  const sections = ["Executive Summary", "Implementation Approach", "Delivery Model", ...(opts.pricing ? ["Investment"] : []), "Key Risks & Assumptions"];
  const section = (name: string) => slides.push(sectionSlide(String(sections.indexOf(name) + 1).padStart(2, "0"), name));

  slides.push({
    title: "Title",
    layout: L.title,
    build: () => {
      const s = new SlideBuilder(L.title);
      s.ph("Title", 'type="ctrTitle"', [P("Identity Security Cloud", { sz: 4100, color: "415364" }), P("Phase 1 Delivery Proposal", { sz: 4100 })]);
      s.ph("Subtitle", 'type="subTitle" idx="1"', [P(customer, { sz: 2800, bold: true, color: "0033A1" }), P(project.projectName.trim() || "Professional services engagement", { sz: 1600, color: "415364" })]);
      s.ph("Presenter", 'type="body" idx="10"', [...(project.preparedBy.trim() ? [lead("Presented by", project.preparedBy.trim(), 1400)] : []), lead("Date", longDate(), 1400)]);
      return s.finish(1, year, false);
    },
  });

  slides.push({
    title: "Table of Contents",
    layout: L.agenda,
    build: (n) => {
      const s = new SlideBuilder(L.agenda);
      s.title("Table of Contents", { sz: 4800, color: "FFFFFF" });
      const gap = 516153;
      const y0 = 3391000 - (sections.length * gap) / 2;
      sections.forEach((name, i) => {
        s.box(`Number ${i + 1}`, 4628565, y0 + i * gap, 700000, gap, [P(String(i + 1).padStart(2, "0"), { sz: 2800, bold: true, color: "415364" })]);
        s.box(`Section ${i + 1}`, 5402917, y0 + i * gap, 5700000, gap, [P(name, { sz: 2400, color: "415364" })]);
      });
      return s.finish(n, year);
    },
  });

  section("Executive Summary");
  slides.push(
    tableSlide("Executive summary", (s) => {
      s.box(
        "Summary",
        LEFT,
        1450000,
        WIDTH,
        1300000,
        [P(`${customer} plans to ${goal} SailPoint Identity Security Cloud. This proposal covers ${plural(sys, "connected system")} and the access processes around them, delivered by SailPoint Professional Services over ${est.weeks} weeks (${monthsText(est.weeks)}).`, { sz: 2000, color: "1A202C" })],
        { anchor: "t" },
      );
      const goLive = tl.milestones.find((m) => m.label === "Go-live");
      const tiles: [string, string][] = [
        ["Duration", `${est.weeks} weeks`],
        ["Systems", `${sys} in scope`],
        opts.pricing ? ["Pricing", "Time and materials"] : ["Approach", "Phased delivery"],
        opts.pricing ? ["Investment", money(est.totalCost, cur)] : ["Go-live", goLive ? `Week ${goLive.week}` : "Agreed in planning"],
      ];
      const gap = 250000;
      const w = (WIDTH - 3 * gap) / 4;
      const room = w / 12700 - 24;
      const tileSz = Math.max(1400, Math.min(2600, Math.floor((room / (0.62 * Math.max(...tiles.map(([, t]) => t.length)))) * 100)));
      tiles.forEach(([h, t], i) =>
        s.box(`Tile ${i + 1}`, LEFT + i * (w + gap), 3050000, w, 2250000, [P(h, { sz: 1600, bold: true, color: "415364", algn: "ctr" }), P(" ", { sz: 800 }), P(t, { sz: tileSz, bold: true, color: "0033A1", algn: "ctr" })], { fill: "F4F7FB", geom: "roundRect", ins: 150000 }),
      );
    }),
  );
  slides.push(...contentSlides("What is included", includedItems(project, est).map(([h, t]) => lead(h, t)), 2000, 80, 10));

  section("Implementation Approach");
  const rowsFor: string[][] = [];
  const roleName: Record<string, string> = { "Authoritative Sources": "Authoritative source", "Authentication Sources": "Authentication source", "Original Data Sources": "Application" };
  for (const g of groups(project)) {
    for (const a of g.apps) rowsFor.push([`${a.name || a.type}${a.qty > 1 ? ` (x${a.qty})` : ""}`, roleName[g.title] ?? "Application", a.type, caps(a).join(", ")]);
  }
  const sysParts = chunk(rowsFor, () => 1, 7);
  sysParts.forEach((part, i) => {
    const title = sysParts.length > 1 ? `Systems in scope (${i + 1} of ${sysParts.length})` : "Systems in scope";
    slides.push(tableSlide(title, (s) => s.table(LEFT, 1600000, [2800000, 2100000, 2700000, 3830000], [["System", "Role", "Type", "What we configure"], ...part], { rowH: 520000, sz: 1400 })));
  });

  if (opts.hours) {
    const feats = est.features.filter((f) => f.hours > 0 || f.label === "Total");
    slides.push(
      tableSlide("Effort by area", (s) =>
        s.table(
          LEFT,
          1650000,
          [7430000, 2000000, 2000000],
          [["Area", "Hours", "Weeks"], ...feats.map((f) => [f.label.replace(" (foundation and advanced configuration)", ""), num(f.hours), String(f.weeks)])],
          { right: [1, 2], totalRow: true, rowH: Math.min(450000, 4300000 / (feats.length + 1)), sz: 1600 },
        ),
      ),
    );
  }

  if (tl.weeks > 0) {
    slides.push(ganttSlide(tl, start));
    const phases = tl.items.filter((i) => i.id !== "pm");
    const when = (a: number, b: number) => {
      const wk = a === b ? `week ${a}` : `weeks ${a}\u2013${b}`;
      return start ? `${wk} (${shortDate(weekDate(start, a))} \u2013 ${shortDate(weekDate(start, b, true))})` : wk;
    };
    const per = 5;
    for (let i = 0; i < phases.length; i += per * 2) {
      const left = phases.slice(i, i + per);
      const right = phases.slice(i + per, i + per * 2);
      const label = phases.length > per * 2 ? ` (${Math.floor(i / (per * 2)) + 1} of ${Math.ceil(phases.length / (per * 2))})` : "";
      slides.push({
        title: `Timeline detail${label}`,
        layout: L.twoContent,
        build: (n) => {
          const s = new SlideBuilder(L.twoContent);
          s.title(`Timeline detail${label}`);
          const mk = (list: typeof phases) => list.map((p) => lead(p.label, when(p.start, p.start + p.weeks - 1), 1600));
          s.ph("Left", 'idx="1"', mk(left));
          s.ph("Right", 'idx="13"', right.length ? mk(right) : [P(" ")]);
          return s.finish(n, year);
        },
      });
    }
    slides.push(...contentSlides("Key milestones", tl.milestones.map((m) => lead(m.label, `${when(m.week, m.week)}`)), 2400, 80, 9));
  }
  slides.push(...contentSlides("How we deliver", STANDARD_ASSUMPTIONS.map((a) => lead(a.title, trim(a.text.split(/(?<=\.)\s/)[0], 190))), 1800, 90, 11));

  section("Delivery Model");
  const team = est.roles.filter((r) => r.hours > 0);
  slides.push(
    tableSlide("Delivery team", (s) => {
      const rows = [
        ["Role", "Team", "What they do", opts.hours ? "Hours" : "Duration"],
        ...team.map((r) => [r.name.replace(" (large projects)", ""), String(r.count), ROLE_DUTIES[r.key] ?? "", opts.hours ? num(r.hours) : r.weeks > 0 ? `${r.weeks} weeks` : "-"]),
      ];
      const rowH = Math.min(760000, 4300000 / rows.length);
      s.table(LEFT, 1600000, [2500000, 1000000, 6430000, 1500000], rows, { rowH, sz: 1300, right: [3] });
    }),
  );
  slides.push({
    title: "Working together",
    layout: L.twoContent,
    build: (n) => {
      const s = new SlideBuilder(L.twoContent);
      s.title("Working together");
      s.ph("Left", 'idx="1"', [
        P("SailPoint provides", { sz: 1800, bold: true }),
        ...["The project plan and design workshops", "The technical solution document", "Configuration of everything in scope", "Support through your user acceptance testing", "Go-live support and as-built documentation"].map((t) => P(t, { sz: 1600 })),
      ]);
      s.ph("Right", 'idx="13"', [
        P("You provide", { sz: 1800, bold: true }),
        ...[
          project.clientPm === false ? "Decisions and sign-off within agreed timeframes" : "A project manager for your side of the project",
          "Source owners and technical specialists for interviews and data",
          "Test environments with production-like data",
          "Business testers, test cases and sign-off",
          "Rollout and communications inside your organisation",
        ].map((t) => P(t, { sz: 1600 })),
      ]);
      return s.finish(n, year);
    },
  });

  if (opts.pricing) {
    section("Investment");
    const roles = est.roles.filter((r) => r.hours > 0);
    const rows = [
      ["Role", "Duration", "Hours", "Hourly rate", `Cost (${cur})`],
      ...roles.map((r) => [r.name.replace(" (large projects)", ""), r.weeks > 0 ? `${r.weeks} weeks` : "-", num(r.hours), money(r.rate, cur), money(r.cost, cur)]),
      ...(est.weekendCost > 0 ? [["Weekend go-live", "-", "-", "-", money(est.weekendCost, cur)]] : []),
      ...(est.otherExpenses > 0 ? [["Expenses", "-", "-", "-", money(est.otherExpenses, cur)]] : []),
      ...est.skuLines.map((l) => [`${l.sku} ${l.name}${l.qty > 1 ? ` x${l.qty}` : ""}`, "Fixed fee", "-", "-", money(l.cost, cur)]),
      ["Total", `${est.weeks} weeks`, num(est.totalHours), "", money(est.totalCost, cur)],
    ];
    slides.push(
      tableSlide("Resourcing and fees", (s) => {
        const rowH = Math.min(480000, 3600000 / rows.length);
        s.table(LEFT, 1600000, [4330000, 1900000, 1400000, 1800000, 2000000], rows, { right: [2, 3, 4], totalRow: true, rowH, sz: 1600 });
        s.box(
          "Fee note",
          LEFT,
          1600000 + rowH * rows.length + 250000,
          WIDTH,
          700000,
          [
            P(`${est.skuCost > 0 ? `Estimated ${num(est.totalHours)} hours for ${money(est.totalCost - est.skuCost, cur)} over ${est.weeks} weeks on a time and materials basis, plus ${money(est.skuCost, cur)} of fixed-fee packages.` : `Estimated ${num(est.totalHours)} hours for ${money(est.totalCost, cur)} over ${est.weeks} weeks, charged on a time and materials basis.`} This is a budgetary figure and will be confirmed in a detailed Statement of Work.`, { sz: 1600, color: "415364" }),
          ],
          { anchor: "t" },
        );
      }),
    );
  }

  section("Key Risks & Assumptions");
  const risks = risksFor(project, est, est.weeks);
  slides.push(
    tableSlide("Project risks and mitigations", (s) => {
      const rowH = Math.min(820000, 4400000 / (risks.length + 1));
      s.table(LEFT, 1600000, [3400000, 8030000], [["Risk", "How we manage it"], ...risks.map(([r, m]) => [r, m])], { rowH, sz: 1400 });
    }),
  );
  const assumptions = [
    ...customerAssumptions(project, est).map((t) => P(t)),
    lead("Not included", "Travel and expenses, and any systems, connectors or features not listed in this proposal, unless agreed with you."),
  ];
  slides.push(...contentSlides("Assumptions and exclusions", assumptions, 1800, 90, 11));

  slides.push({
    title: "Next steps",
    layout: L.threeCols,
    build: (n) => {
      const s = new SlideBuilder(L.threeCols);
      s.title("Next steps");
      const cols: [string, string][] = [
        ["Confirm the scope", `Check the ${plural(sys, "system")}, the quantities and what is listed as out of scope.`],
        ["Review the notes", "Read the assumptions and exclusions. Tell us if anything does not match your expectations."],
        ["Agree the timeline", tl.weeks > 0 ? `The plan runs for ${est.weeks} weeks (${monthsText(est.weeks)}). We will confirm the order and dates with you.` : "We will confirm the order and dates with you."],
      ];
      const idx = [[1, 2], [14, 15], [16, 17]];
      cols.forEach(([h, t], i) => {
        s.ph(`Column ${i + 1} heading`, `type="body" idx="${idx[i][0]}"`, [P(h, { sz: 2400, bold: true })]);
        s.ph(`Column ${i + 1}`, `idx="${idx[i][1]}"`, [{ ...P(t), sz: 2000 }]);
      });
      return s.finish(n, year);
    },
  });

  slides.push({
    title: "Thank you",
    layout: L.thanks,
    build: (n) => {
      const s = new SlideBuilder(L.thanks);
      s.title("Thank You!", { color: "FFFFFF" });
      s.ph("Body", 'type="body" idx="1"', [P(project.preparedBy.trim() || "SailPoint Professional Services", { color: "FFFFFF" })]);
      return s.finish(n, year, false);
    },
  });

  return slides;
}

function logoToPng(src: string | null, max = 700): Promise<{ data: string; w: number; h: number } | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * k));
        const h = Math.max(1, Math.round(img.naturalHeight * k));
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const g = c.getContext("2d")!;
        g.imageSmoothingQuality = "high";
        g.drawImage(img, 0, 0, w, h);
        resolve({ data: c.toDataURL("image/png"), w, h });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

export async function buildDeck(project: Project, est: Estimate, opts: DeckOptions, template?: ArrayBuffer): Promise<Blob> {
  let data = template;
  if (!data) {
    const res = await fetch(templateUrl);
    if (!res.ok) throw new Error("Could not load the PowerPoint template");
    data = await res.arrayBuffer();
  }
  const zip = await JSZip.loadAsync(data);
  const logo = await logoToPng(project.logo);
  const slides = planDeck(project, est, opts);

  Object.keys(zip.files)
    .filter((f) => /^ppt\/(slides|notesSlides)\//.test(f))
    .forEach((f) => zip.remove(f));

  let ct = await zip.file("[Content_Types].xml")!.async("string");
  ct = ct.replace(/<Override PartName="\/ppt\/(slides|notesSlides)\/[^"]*"[^>]*\/>/g, "");
  let relsXml = await zip.file("ppt/_rels/presentation.xml.rels")!.async("string");
  relsXml = relsXml.replace(/<Relationship [^>]*\/(slide|notesSlide)"[^>]*\/>/g, "").replace(/<Relationship [^>]*relationships\/slide"[^>]*\/>/g, "");
  let pres = await zip.file("ppt/presentation.xml")!.async("string");

  const sldIds: string[] = [];
  const newRels: string[] = [];
  const overrides: string[] = [];
  const customerLogo = logo;

  slides.forEach((sl, i) => {
    const n = i + 1;
    let xml = sl.build(n);
    const rels = [`<Relationship Id="rId1" Type="${REL}/slideLayout" Target="../slideLayouts/slideLayout${sl.layout}.xml"/>`];
    if (n === 1 && customerLogo) {
      zip.file("ppt/media/customer-logo.png", customerLogo.data.split(",")[1], { base64: true });
      rels.push(`<Relationship Id="rId2" Type="${REL}/image" Target="../media/customer-logo.png"/>`);
      const boxW = 2700000;
      const boxH = 900000;
      const k = Math.min(boxW / customerLogo.w, boxH / customerLogo.h);
      const w = customerLogo.w * k;
      const h = customerLogo.h * k;
      const pic = `<p:pic><p:nvPicPr><p:cNvPr id="90" name="Customer logo" descr="Customer logo"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${Math.round(8255000 + (boxW - w) / 2)}" y="${Math.round(5300000 + (boxH - h) / 2)}"/><a:ext cx="${Math.round(w)}" cy="${Math.round(h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
      xml = xml.replace("</p:spTree>", `${pic}</p:spTree>`);
    }
    zip.file(`ppt/slides/slide${n}.xml`, xml);
    zip.file(`ppt/slides/_rels/slide${n}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>`);
    overrides.push(`<Override PartName="/ppt/slides/slide${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`);
    newRels.push(`<Relationship Id="rIdDeck${n}" Type="${REL}/slide" Target="slides/slide${n}.xml"/>`);
    sldIds.push(`<p:sldId id="${300 + n}" r:id="rIdDeck${n}"/>`);
  });

  ct = ct.replace("</Types>", `${overrides.join("")}</Types>`);
  relsXml = relsXml.replace("</Relationships>", `${newRels.join("")}</Relationships>`);
  const idList = `<p:sldIdLst>${sldIds.join("")}</p:sldIdLst>`;
  pres = /<p:sldIdLst>/.test(pres) ? pres.replace(/<p:sldIdLst>.*?<\/p:sldIdLst>/s, idList) : pres.replace("<p:sldSz", `${idList}<p:sldSz`);
  zip.file("[Content_Types].xml", ct);
  zip.file("ppt/_rels/presentation.xml.rels", relsXml);
  zip.file("ppt/presentation.xml", pres);

  const app = zip.file("docProps/app.xml");
  if (app) {
    let a = await app.async("string");
    a = a.replace(/<Slides>\d+<\/Slides>/, `<Slides>${slides.length}</Slides>`).replace(/<Notes>\d+<\/Notes>/, "<Notes>0</Notes>");
    zip.file("docProps/app.xml", a);
  }
  const core = zip.file("docProps/core.xml");
  if (core) {
    let c = await core.async("string");
    const t = esc(`${project.customerName || project.title} - Identity Security Cloud proposal`);
    c = /<dc:title>/.test(c) ? c.replace(/<dc:title>.*?<\/dc:title>/s, `<dc:title>${t}</dc:title>`) : c.replace("</cp:coreProperties>", `<dc:title>${t}</dc:title></cp:coreProperties>`);
    zip.file("docProps/core.xml", c);
  }

  return zip.generateAsync({ type: "blob", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
}
