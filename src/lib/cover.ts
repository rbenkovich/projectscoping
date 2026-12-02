import { GState, type jsPDF } from "jspdf";
import { sailpointLogo } from "./pdffonts";

type RGB = [number, number, number];

const NAVY: RGB = [0, 51, 161];
const MAGENTA: RGB = [204, 39, 176];
const CYAN: RGB = [0, 113, 206];
const PINK: RGB = [225, 127, 210];
const SLATE: RGB = [62, 78, 98];
const FADED: RGB = [128, 153, 208];
const GRAD_END: RGB = [0, 106, 201];

const fade = (c: RGB, k: number): RGB => c.map((v) => Math.round(v + (255 - v) * k)) as RGB;

const MARK = { x0: 38, y0: 45, w: 212, h: 213 };
const FACETS: { pts: [number, number][]; color: RGB }[] = [
  { pts: [[160, 45], [38, 200], [186, 200]], color: NAVY },
  { pts: [[160, 45], [186, 200], [250, 200]], color: MAGENTA },
  { pts: [[38, 200], [186, 200], [192, 258]], color: CYAN },
  { pts: [[186, 200], [250, 200], [192, 258]], color: PINK },
];

function triangle(p: jsPDF, pts: [number, number][], color: RGB) {
  p.setFillColor(...color).setDrawColor(...color).setLineWidth(0.3);
  p.triangle(pts[0][0], pts[0][1], pts[1][0], pts[1][1], pts[2][0], pts[2][1], "FD");
}

export function drawSailPointLogo(p: jsPDF, font: string, x: number, y: number, totalWidth: number, softness = 0) {
  const img = sailpointLogo();
  if (img) {
    if (softness > 0) p.setGState(new GState({ opacity: 1 - softness }));
    p.addImage(img.data, "PNG", x, y, totalWidth, (totalWidth * img.h) / img.w);
    if (softness > 0) p.setGState(new GState({ opacity: 1 }));
    return;
  }
  const markW = totalWidth * 0.205;
  const s = markW / MARK.w;
  FACETS.forEach((f) =>
    triangle(
      p,
      f.pts.map(([px, py]) => [x + (px - MARK.x0) * s, y + (py - MARK.y0) * s] as [number, number]),
      fade(f.color, softness),
    ),
  );
  const text = fade(NAVY, softness);
  p.setFont(font, "bold").setTextColor(...text);
  p.setFontSize(100);
  const target = totalWidth - markW - totalWidth * 0.05;
  const size = (100 * target) / p.getTextWidth("SailPoint");
  p.setFontSize(size);
  p.text("SailPoint", x + markW + totalWidth * 0.05, y + MARK.h * s * 0.78);
}

const ordinal = (n: number) => {
  const v = n % 100;
  return n + (["th", "st", "nd", "rd"][(v - 20) % 10] || ["th", "st", "nd", "rd"][v] || "th");
};

export function longDate(d = new Date()) {
  const wd = d.toLocaleDateString("en-US", { weekday: "long" });
  const mo = d.toLocaleDateString("en-US", { month: "long" });
  return `${wd} ${ordinal(d.getDate())} ${mo} ${d.getFullYear()}`;
}

export interface CoverInfo {
  title: string;
  headerRight: string;
  customer: string;
  preparedBy: string;
  customerLogo: { data: string; w: number; h: number } | null;
  date?: string;
  font: string;
}

export function drawCover(p: jsPDF, info: CoverInfo) {
  const W = p.internal.pageSize.getWidth();
  const H = p.internal.pageSize.getHeight();
  const left = 70;

  drawSailPointLogo(p, info.font, 73, 30, 143, 0.5);
  p.setFont(info.font, "normal").setFontSize(11).setTextColor(...FADED);
  p.text(info.headerRight, W - 70, 49, { align: "right" });

  drawSailPointLogo(p, info.font, 67, 138, 190);

  p.setFont(info.font, "bold").setFontSize(36).setTextColor(...NAVY);
  p.text(info.title, left, 338);
  p.setFont(info.font, "bold").setFontSize(11).setTextColor(...SLATE);
  p.text(info.date ?? longDate(), left, 362);

  p.setFillColor(...NAVY).rect(66, 411, 280, 17, "F");
  p.setFont(info.font, "bold").setFontSize(11).setTextColor(...SLATE);
  p.text("Presented to:", 73, 449);
  p.setFont(info.font, "normal").setFontSize(11);
  p.text(p.splitTextToSize(info.customer || "Customer", 280)[0], 73, 465);
  p.setFont(info.font, "bold").setFontSize(11);
  p.text("Prepared by:", 73, 490);
  p.setFont(info.font, "normal").setFontSize(11);
  p.text("SailPoint Technologies, Inc.", 73, 507);
  if (info.preparedBy.trim()) p.text(info.preparedBy.trim(), 73, 524);

  const logo = info.customerLogo;
  if (logo) {
    const box = { x: 380, y: 395, w: 162, h: 100 };
    const k = Math.min(box.w / logo.w, box.h / logo.h);
    const lw = logo.w * k;
    const lh = logo.h * k;
    p.addImage(logo.data, "PNG", box.x + box.w - lw, box.y + (box.h - lh) / 2, lw, lh);
  }

  const edgeLeft = H * 0.804;
  const edgeRight = H * 0.667;
  p.setFillColor(...NAVY).setDrawColor(...NAVY);
  p.triangle(0, edgeLeft, W, edgeRight, W, edgeLeft, "F");
  const steps = 60;
  const band = (H - edgeLeft) / steps;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const c = NAVY.map((v, j) => Math.round(v + (GRAD_END[j] - v) * t)) as RGB;
    p.setFillColor(...c).setDrawColor(...c);
    p.rect(0, edgeLeft + i * band - 0.2, W, band + 0.6, "FD");
  }
}
