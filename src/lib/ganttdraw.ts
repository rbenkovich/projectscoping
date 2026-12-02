import type { jsPDF } from "jspdf";
import { TRACK_LABEL, weekDate, type Timeline, type Track } from "./timeline";

const INK: [number, number, number] = [26, 32, 44];
const MUTED: [number, number, number] = [95, 105, 125];

export interface GanttOptions {
  font: string;
  brand: [number, number, number];
  x: number;
  y: number;
  width: number;
  tl: Timeline;
  startIso?: string;
  rowH?: number;
  labelW?: number;
}

export function ganttHeight(tl: Timeline, startIso?: string, rowH = 30) {
  return (startIso ? 44 : 24) + tl.items.length * rowH;
}

export function drawGantt(p: jsPDF, o: GanttOptions): number {
  const { tl, startIso, font, brand } = o;
  const MARGIN = o.x;
  const textW = o.width;
  const labelW = o.labelW ?? 190;
  const gridW = textW - labelW;
  const col = gridW / tl.weeks;
  const rowH = o.rowH ?? 30;
  const headH = startIso ? 44 : 24;
  const height = headH + tl.items.length * rowH;
  const x0 = MARGIN + labelW;
  const y0 = o.y;
  const colors: Record<Track, [number, number, number]> = {
    plan: [123, 139, 168],
    build: brand,
    test: [224, 147, 43],
    live: [31, 157, 99],
    support: [141, 111, 209],
  };

  p.setFillColor(246, 248, 252).rect(MARGIN, y0, textW, headH, "F");
  p.setFont(font, "normal").setFontSize(11).setTextColor(...MUTED);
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
      if (x - lastX < 46 || x + 2 + p.getTextWidth(label) > MARGIN + textW) continue;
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
    p.line(MARGIN, y, MARGIN + textW, y);
    p.setFont(font, "normal").setFontSize(11).setTextColor(...INK);
    const lines = (p.splitTextToSize(it.label, labelW - 12) as string[]).slice(0, 2);
    const lh = 12.5;
    const top = y + rowH / 2 - (lines.length * lh) / 2 + 9.5;
    lines.forEach((l, j) => p.text(l, MARGIN + 6, top + j * lh));
    const bx = x0 + (it.start - 1) * col + 0.5;
    const bw = it.weeks * col - 1;
    p.setFillColor(...colors[it.track]).roundedRect(bx, y + 6, bw, rowH - 12, 3, 3, "F");
    const t = `${it.weeks} wk${it.weeks === 1 ? "" : "s"}`;
    if (bw > p.getTextWidth(t) + 10) {
      p.setTextColor(255).setFont(font, "bold").text(t, bx + bw / 2, y + rowH / 2 + 4, { align: "center" });
    }
  });
  const yEnd = y0 + height;
  p.line(MARGIN, yEnd, MARGIN + textW, yEnd);
  let y = yEnd + 14;

  let lx = MARGIN;
  p.setFont(font, "normal").setFontSize(11).setTextColor(...MUTED);
  (Object.keys(TRACK_LABEL) as Track[]).forEach((t) => {
    const label = TRACK_LABEL[t];
    const w = p.getTextWidth(label) + 24;
    if (lx + w > MARGIN + textW) {
      lx = MARGIN;
      y += 18;
    }
    p.setFillColor(...colors[t]).roundedRect(lx, y - 8, 10, 10, 2, 2, "F");
    p.text(label, lx + 16, y);
    lx += w + 8;
  });
  p.setTextColor(...INK);
  y += 26;
  return y;
}
