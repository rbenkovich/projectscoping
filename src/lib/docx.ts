import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeightRule,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
  type IParagraphOptions,
} from "docx";
import { regionName } from "../data/regions";
import regularUrl from "../assets/fonts/Poppins-Regular.ttf?url";
import semiBoldUrl from "../assets/fonts/Poppins-SemiBold.ttf?url";
import { themeVars } from "./branding";
import { DISCLAIMER } from "./format";
import type { Estimate, Project } from "./model";
import { logoToPng, writeBudgetaryQuote, type QuoteWriter } from "./pdf";
import { loadPdfFonts, sailpointLogo } from "./pdffonts";
import { buildTimeline, type Timeline } from "./timeline";
import { timelinePng } from "./timelineexport";

const BODY = "Poppins";
const HEAD = "Poppins SemiBold";
const INK = "1A202C";
const MUTED = "5F697D";
const PAGE_W = 9638;
const SZ = 22;

function brandHex(p: Project): string {
  const h = (themeVars(p.brandColor)["--blue"] ?? "").replace("#", "");
  return h.length === 6 ? h.toUpperCase() : "1F4FD8";
}

const tint = (hex: string, k: number) => {
  const c = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return c.map((v) => Math.round(v + (255 - v) * k).toString(16).padStart(2, "0")).join("").toUpperCase();
};

const b64 = (data: string) => Uint8Array.from(atob(data.split(",")[1]), (c) => c.charCodeAt(0));

function pngSize(bytes: Uint8Array) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { w: v.getUint32(16), h: v.getUint32(20) };
}

const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const line = (color: string, size = 4) => ({ style: BorderStyle.SINGLE, size, color });

class DocxWriter implements QuoteWriter {
  children: (Paragraph | Table)[] = [];
  constructor(
    private brand: string,
    private ganttPng: Uint8Array | null,
  ) {}

  private run(text: string, o: { bold?: boolean; italics?: boolean; color?: string; size?: number } = {}) {
    return new TextRun({ text, font: o.bold ? HEAD : BODY, italics: o.italics, color: o.color ?? INK, size: o.size ?? SZ });
  }

  private push(text: string, o: IParagraphOptions = {}, r: { bold?: boolean; italics?: boolean; color?: string; size?: number } = {}) {
    this.children.push(new Paragraph({ spacing: { after: 140, line: 300 }, ...o, children: [this.run(text, r)] }));
  }

  h1(text: string) {
    this.children.push(
      new Paragraph({ pageBreakBefore: true, keepNext: true, spacing: { before: 0, after: 200 }, children: [this.run(text, { bold: true, size: 40, color: this.brand })] }),
    );
  }
  h2(text: string) {
    this.children.push(new Paragraph({ keepNext: true, spacing: { before: 280, after: 100 }, children: [this.run(text, { bold: true, size: 28, color: this.brand })] }));
  }
  para(text: string, opts: { muted?: boolean; italic?: boolean } = {}) {
    this.push(text, {}, { color: opts.muted ? MUTED : INK, italics: opts.italic });
  }
  intro(text: string) {
    this.push(text, { keepNext: true }, { color: MUTED });
  }
  bullets(items: string[]) {
    items.forEach((t) => this.children.push(new Paragraph({ bullet: { level: 0 }, spacing: { after: 80, line: 300 }, children: [this.run(t)] })));
    this.children.push(new Paragraph({ spacing: { after: 60 }, children: [] }));
  }
  callout(text: string) {
    this.children.push(
      new Table({
        width: { size: PAGE_W, type: WidthType.DXA },
        columnWidths: [PAGE_W],
        borders: { top: none, bottom: none, right: none, left: none, insideHorizontal: none, insideVertical: none },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: PAGE_W, type: WidthType.DXA },
                shading: { type: ShadingType.CLEAR, fill: tint(this.brand, 0.92), color: "auto" },
                borders: { left: { style: BorderStyle.SINGLE, size: 24, color: this.brand }, top: none, bottom: none, right: none },
                margins: { top: 140, bottom: 140, left: 220, right: 200 },
                children: [new Paragraph({ spacing: { line: 300 }, children: [this.run(text)] })],
              }),
            ],
          }),
        ],
      }),
      new Paragraph({ spacing: { after: 120 }, children: [] }),
    );
  }
  kpis(items: { label: string; value: string }[]) {
    const w = Math.floor(PAGE_W / items.length);
    const longest = Math.max(...items.map((it) => it.value.length));
    const room = (w - 280) / 20;
    const size = Math.max(18, Math.min(32, Math.floor((room / (0.62 * longest)) * 2)));
    this.children.push(
      new Table({
        width: { size: w * items.length, type: WidthType.DXA },
        columnWidths: items.map(() => w),
        borders: { top: none, bottom: none, right: none, left: none, insideHorizontal: none, insideVertical: { style: BorderStyle.SINGLE, size: 24, color: "FFFFFF" } },
        rows: [
          new TableRow({
            children: items.map(
              (it) =>
                new TableCell({
                  width: { size: w, type: WidthType.DXA },
                  shading: { type: ShadingType.CLEAR, fill: tint(this.brand, 0.92), color: "auto" },
                  margins: { top: 140, bottom: 140, left: 160, right: 120 },
                  children: [
                    new Paragraph({ spacing: { after: 40 }, children: [this.run(it.label, { color: MUTED, size: 18 })] }),
                    new Paragraph({ children: [this.run(it.value, { bold: true, size, color: this.brand })] }),
                  ],
                }),
            ),
          }),
        ],
      }),
      new Paragraph({ spacing: { after: 160 }, children: [] }),
    );
  }
  table(head: string[], body: (string | number)[][], opts: { foot?: (string | number)[][]; right?: number[]; widths?: number[] } = {}) {
    const n = head.length;
    const fr = opts.widths ?? head.map(() => 1 / n);
    const cols = fr.map((f) => Math.round(f * PAGE_W));
    const right = new Set(opts.right ?? []);
    const cell = (text: string | number, ci: number, kind: "head" | "body" | "foot", alt: boolean) =>
      new TableCell({
        width: { size: cols[ci], type: WidthType.DXA },
        verticalAlign: VerticalAlign.CENTER,
        shading: kind === "head" ? { type: ShadingType.CLEAR, fill: this.brand, color: "auto" } : kind === "foot" ? { type: ShadingType.CLEAR, fill: "DAE1E9", color: "auto" } : alt ? { type: ShadingType.CLEAR, fill: "F4F7FB", color: "auto" } : undefined,
        borders: { top: none, left: none, right: none, bottom: line("DAE1E9") },
        margins: { top: 70, bottom: 70, left: 110, right: 110 },
        children: [
          new Paragraph({
            alignment: right.has(ci) ? AlignmentType.RIGHT : AlignmentType.LEFT,
            children: [this.run(String(text), { bold: kind !== "body", color: kind === "head" ? "FFFFFF" : INK, size: kind === "head" ? 20 : 21 })],
          }),
        ],
      });
    const rows = [
      new TableRow({ tableHeader: true, cantSplit: true, height: { value: 400, rule: HeightRule.ATLEAST }, children: head.map((h, i) => cell(h, i, "head", false)) }),
      ...body.map((r, ri) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, i, "body", ri % 2 === 1)) })),
      ...(opts.foot ?? []).map((r) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, i, "foot", false)) })),
    ];
    this.children.push(
      new Table({ width: { size: PAGE_W, type: WidthType.DXA }, columnWidths: cols, rows }),
      new Paragraph({ spacing: { after: 160 }, children: [] }),
    );
  }
  gantt(tl: Timeline) {
    if (!this.ganttPng) return;
    const { w, h } = pngSize(this.ganttPng);
    const width = 600;
    this.children.push(
      new Paragraph({
        spacing: { after: 160 },
        children: [new ImageRun({ type: "png", data: this.ganttPng, transformation: { width, height: Math.round((width * h) / w) }, altText: { title: "Project timeline", description: `Gantt chart of the ${tl.weeks}-week project timeline`, name: "timeline" } })],
      }),
    );
  }
  disclaimer() {
    this.children.push(
      new Paragraph({
        spacing: { before: 240, line: 300 },
        indent: { left: 160, right: 160 },
        shading: { type: ShadingType.CLEAR, fill: "F3F5FA", color: "auto" },
        border: { top: line("C8D0E1"), bottom: line("C8D0E1"), left: line("C8D0E1"), right: line("C8D0E1") },
        children: [this.run(DISCLAIMER, { italics: true, color: MUTED, size: 20 })],
      }),
    );
  }
}

const longDate = () => new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

async function loadFonts() {
  const get = async (u: string) => new Uint8Array(await (await fetch(u)).arrayBuffer());
  try {
    const [reg, semi] = await Promise.all([get(regularUrl), get(semiBoldUrl)]);
    return [
      { name: BODY, data: reg as unknown as Buffer, characterSet: "00" as const },
      { name: HEAD, data: semi as unknown as Buffer, characterSet: "00" as const },
    ];
  } catch {
    return [];
  }
}

export async function buildQuoteDocx(p: Project, e: Estimate, sourceDocs: string[] = [], embedFonts = true): Promise<Blob> {
  await loadPdfFonts();
  const brand = brandHex(p);
  const tl = buildTimeline(p, e);
  let ganttPng: Uint8Array | null = null;
  if (tl.weeks > 0) {
    try {
      ganttPng = new Uint8Array(await (await timelinePng(p, tl)).arrayBuffer());
    } catch {
      ganttPng = null;
    }
  }
  const customerLogo = await logoToPng(p.logo);
  const sp = sailpointLogo();
  const name = p.title.trim() || p.customerName.trim() || "Scoping project";
  const customerName = p.customer.officialName || p.customerName.trim() || name;

  const w = new DocxWriter(brand, ganttPng);
  writeBudgetaryQuote(w, p, e, sourceDocs);

  const cover: Paragraph[] = [];
  const img = (data: string, width: number, alt: string) => {
    const bytes = b64(data);
    const { w: iw, h: ih } = pngSize(bytes);
    return new ImageRun({ type: "png", data: bytes, transformation: { width, height: Math.round((width * ih) / iw) }, altText: { title: alt, description: alt, name: alt } });
  };
  if (sp) cover.push(new Paragraph({ spacing: { after: 1800 }, children: [img(sp.data, 200, "SailPoint")] }));
  cover.push(
    new Paragraph({ spacing: { after: 200 }, children: [new TextRun({ text: "Budgetary Quote", font: HEAD, size: 72, color: brand })] }),
    new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: customerName, font: HEAD, size: 36, color: INK })] }),
    new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: p.projectName || "Identity Security Cloud implementation", font: BODY, size: 26, color: MUTED })] }),
    new Paragraph({
      spacing: { after: 1400 },
      children: [new TextRun({ text: [regionName(p), longDate(), ...(p.preparedBy ? [`Prepared by ${p.preparedBy}`] : [])].join("   |   "), font: BODY, size: SZ, color: MUTED })],
    }),
  );
  if (customerLogo) cover.push(new Paragraph({ children: [img(customerLogo.data, Math.min(200, Math.round((customerLogo.w / Math.max(customerLogo.w, customerLogo.h)) * 200)), customerName)] }));

  const doc = new Document({
    creator: p.preparedBy || "SailPoint Professional Services",
    title: `${customerName} budgetary quote`,
    styles: { default: { document: { run: { font: BODY, size: SZ, color: INK } } } },
    fonts: embedFonts ? await loadFonts() : undefined,
    sections: [
      { properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } }, children: cover },
      {
        properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [new TextRun({ children: [`${customerName} budgetary quote   |   Page `, PageNumber.CURRENT], font: BODY, size: 16, color: MUTED })],
              }),
            ],
          }),
        },
        children: w.children,
      },
    ],
  });
  return Packer.toBlob(doc);
}
