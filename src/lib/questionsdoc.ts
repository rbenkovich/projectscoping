import { AlignmentType, Document, Footer, Packer, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } from "docx";
import { customerOf } from "./sow";
import { groupQuestions, type ExportOptions, type Question } from "./questions";
import type { Project } from "./model";

const INK = "1F2A44";
const BLUE = "1F4FD8";
const MUTED = "6B7689";
const HEAD_FILL = "EEF3FF";

const run = (text: string, o: { bold?: boolean; size?: number; color?: string; italics?: boolean } = {}) => new TextRun({ text, ...o });
const cell = (children: Paragraph[], width: number, fill?: string) =>
  new TableCell({
    width: { size: width, type: WidthType.PERCENTAGE },
    shading: fill ? { type: ShadingType.CLEAR, color: "auto", fill } : undefined,
    margins: { top: 70, bottom: 70, left: 100, right: 100 },
    children,
  });
const small = (text: string, o: { bold?: boolean; color?: string; italics?: boolean; align?: (typeof AlignmentType)[keyof typeof AlignmentType] } = {}) =>
  new Paragraph({ alignment: o.align, spacing: { after: 40 }, children: [run(text, { size: 19, bold: o.bold, color: o.color ?? INK, italics: o.italics })] });

export function questionsDoc(p: Project, items: Question[], o: ExportOptions): Promise<Blob> {
  const who = customerOf(p);
  const children: (Paragraph | Table)[] = [
    new Paragraph({ spacing: { after: 60 }, children: [run("Questions to finalise the scope", { bold: true, size: 38, color: INK })] }),
    new Paragraph({ spacing: { after: 160 }, children: [run(`${who}${p.projectName.trim() ? `   |   ${p.projectName.trim()}` : ""}`, { bold: true, size: 24, color: BLUE })] }),
    ...o.intro
      .split("\n")
      .filter((l) => l.trim())
      .map((l) => new Paragraph({ spacing: { after: 120 }, children: [run(l, { size: 21 })] })),
  ];
  let n = 1;
  for (const g of groupQuestions(items)) {
    children.push(new Paragraph({ keepNext: true, spacing: { before: 280, after: 100 }, children: [run(g.title, { bold: true, size: 25, color: BLUE })] }));
    const head = new TableRow({
      tableHeader: true,
      children: [
        cell([small("#", { bold: true })], 6, HEAD_FILL),
        cell([small("Question", { bold: true })], 52, HEAD_FILL),
        cell([small("Your answer", { bold: true })], 42, HEAD_FILL),
      ],
    });
    const rows = g.items.map((q) => {
      const text = [small(q.text)];
      if (o.includeWhy) text.push(small(`Why we ask: ${q.why}`, { color: MUTED, italics: true }));
      return new TableRow({ cantSplit: true, children: [cell([small(String(n++))], 6), cell(text, 52), cell([small(" ")], 42)] });
    });
    children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [head, ...rows] }));
  }
  children.push(new Paragraph({ spacing: { before: 280 }, children: [run("Thank you,", { size: 21 })] }));
  children.push(new Paragraph({ children: [run(p.preparedBy.trim() || "SailPoint Professional Services", { size: 21, bold: true })] }));

  const doc = new Document({
    creator: p.preparedBy || "SailPoint Professional Services",
    title: `${who} scoping questions`,
    styles: { default: { document: { run: { font: "Arial", size: 20, color: INK } } } },
    sections: [{ properties: {}, footers: { default: new Footer({ children: [new Paragraph({ children: [run(`Scoping questions for ${who}`, { size: 16, color: MUTED })] })] }) }, children }],
  });
  return Packer.toBlob(doc);
}
