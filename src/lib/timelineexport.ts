import { jsPDF } from "jspdf";
import { themeVars } from "./branding";
import { drawGantt } from "./ganttdraw";
import type { Estimate, Project } from "./model";
import { loadPdfFonts, registerFonts, sailpointLogo } from "./pdffonts";
import { TRACK_LABEL, buildTimeline, shortDate, weekDate, type Timeline, type Track } from "./timeline";

const name = (p: Project) => p.customer.officialName || p.customerName.trim() || p.title.trim() || "Project";

function brand(p: Project): [number, number, number] {
  const h = (themeVars(p.brandColor)["--blue"] ?? "").replace("#", "");
  return h.length === 6 ? [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)] : [31, 79, 216];
}

const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function timelineCsv(p: Project, tl: Timeline): string {
  const iso = (d: Date | null) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "");
  const rows: (string | number)[][] = [["Phase", "Type", "Start week", "End week", "Weeks", "Hours", "Start date", "End date"]];
  tl.items.forEach((i) => {
    const end = i.start + i.weeks - 1;
    rows.push([i.label, TRACK_LABEL[i.track], i.start, end, i.weeks, Math.round(i.hours), iso(weekDate(p.startDate, i.start)), iso(weekDate(p.startDate, end, true))]);
  });
  rows.push([]);
  rows.push(["Milestone", "", "Week", "", "", "", "Date"]);
  tl.milestones.forEach((m) => rows.push([m.label, "", m.week, "", "", "", iso(weekDate(p.startDate, m.week))]));
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
}

export async function timelinePdf(p: Project, e: Estimate): Promise<jsPDF> {
  const tl = buildTimeline(p, e);
  await loadPdfFonts();
  const pdf = new jsPDF({ unit: "pt", format: "letter", orientation: "landscape" });
  const font = registerFonts(pdf);
  const W = pdf.internal.pageSize.getWidth();
  const H = pdf.internal.pageSize.getHeight();
  const M = 48;
  const color = brand(p);
  const logo = sailpointLogo();

  pdf.setFont(font, "bold").setFontSize(20).setTextColor(...color);
  pdf.text("Project timeline", M, 58);
  pdf.setFont(font, "normal").setFontSize(11).setTextColor(95, 105, 125);
  const sub = [name(p), `${tl.weeks} weeks`, p.startDate ? `Starts ${shortDate(weekDate(p.startDate, 1))}` : "Weeks counted from project start"].join("   |   ");
  pdf.text(sub, M, 78);
  if (logo) pdf.addImage(logo.data, "PNG", W - M - 110, 36, 110, (110 * logo.h) / logo.w);

  const top = 100;
  const avail = H - top - 70;
  const rowH = Math.max(18, Math.min(30, (avail - (p.startDate ? 44 : 24)) / Math.max(1, tl.items.length)));
  pdf.setFontSize(11);
  drawGantt(pdf, { font, brand: color, x: M, y: top, width: W - M * 2, tl, startIso: p.startDate, rowH, labelW: 250 });
  pdf.setFont(font, "italic").setFontSize(11).setTextColor(95, 105, 125);
  pdf.text("Indicative plan based on estimated hours, team size and pace.", M, H - 28);
  return pdf;
}

export function timelinePng(p: Project, tl: Timeline): Promise<Blob> {
  const scale = 2;
  const labelW = 300;
  const colW = Math.max(18, Math.min(34, Math.floor(1100 / tl.weeks)));
  const rowH = 44;
  const headH = p.startDate ? 70 : 44;
  const titleH = 80;
  const legendH = 54;
  const w = labelW + colW * tl.weeks + 40;
  const h = titleH + headH + rowH * tl.items.length + legendH + 20;
  const c = document.createElement("canvas");
  c.width = w * scale;
  c.height = h * scale;
  const x = c.getContext("2d")!;
  x.scale(scale, scale);
  x.fillStyle = "#fff";
  x.fillRect(0, 0, w, h);
  const brandCss = `rgb(${brand(p).join(",")})`;
  const colors: Record<Track, string> = { plan: "#7b8ba8", build: brandCss, test: "#e0932b", live: "#1f9d63", support: "#8d6fd1" };
  const sans = "Poppins, 'Segoe UI', Helvetica, Arial, sans-serif";

  x.fillStyle = brandCss;
  x.font = `600 22px ${sans}`;
  x.fillText("Project timeline", 20, 36);
  x.fillStyle = "#5f697d";
  x.font = `14px ${sans}`;
  x.fillText([name(p), `${tl.weeks} weeks`, p.startDate ? `Starts ${shortDate(weekDate(p.startDate, 1))}` : ""].filter(Boolean).join("   |   "), 20, 60);

  const gx = 20 + labelW;
  const gy = titleH;
  x.fillStyle = "#f6f8fc";
  x.fillRect(20, gy, labelW + colW * tl.weeks, headH);
  x.fillStyle = "#5f697d";
  x.font = `12px ${sans}`;
  x.textAlign = "center";
  const step = Math.max(1, Math.ceil(26 / colW));
  for (let wk = 1; wk <= tl.weeks; wk += step) x.fillText(String(wk), gx + (wk - 0.5) * colW, gy + headH - 10);
  x.textAlign = "left";
  x.fillText("Week", 28, gy + headH - 10);
  if (p.startDate) {
    let last = -999;
    for (let wk = 1; wk <= tl.weeks; wk++) {
      const d = weekDate(p.startDate, wk)!;
      const prev = wk > 1 ? weekDate(p.startDate, wk - 1)! : null;
      if (prev && prev.getMonth() === d.getMonth()) continue;
      const px = gx + (wk - 1) * colW;
      if (px - last < 50) continue;
      last = px;
      x.fillText(d.toLocaleDateString("en-GB", { month: "short", year: "2-digit" }), px + 3, gy + 20);
    }
  }
  x.strokeStyle = "#eef1f7";
  for (let wk = 0; wk <= tl.weeks; wk += step) {
    x.beginPath();
    x.moveTo(gx + wk * colW, gy + headH);
    x.lineTo(gx + wk * colW, gy + headH + rowH * tl.items.length);
    x.stroke();
  }
  tl.items.forEach((it, i) => {
    const y = gy + headH + i * rowH;
    x.strokeStyle = "#e2e7f1";
    x.beginPath();
    x.moveTo(20, y);
    x.lineTo(gx + colW * tl.weeks, y);
    x.stroke();
    x.fillStyle = "#1a202c";
    x.font = `13px ${sans}`;
    x.fillText(it.label.length > 38 ? `${it.label.slice(0, 36)}...` : it.label, 28, y + rowH / 2 + 5);
    const bx = gx + (it.start - 1) * colW + 1;
    const bw = it.weeks * colW - 2;
    x.fillStyle = colors[it.track];
    x.beginPath();
    x.roundRect(bx, y + 9, bw, rowH - 18, 5);
    x.fill();
    const t = `${it.weeks} wk${it.weeks === 1 ? "" : "s"}`;
    x.font = `600 12px ${sans}`;
    if (bw > x.measureText(t).width + 12) {
      x.fillStyle = "#fff";
      x.textAlign = "center";
      x.fillText(t, bx + bw / 2, y + rowH / 2 + 4);
      x.textAlign = "left";
    }
  });
  const yEnd = gy + headH + rowH * tl.items.length;
  x.strokeStyle = "#e2e7f1";
  x.beginPath();
  x.moveTo(20, yEnd);
  x.lineTo(gx + colW * tl.weeks, yEnd);
  x.stroke();

  let lx = 20;
  x.font = `12px ${sans}`;
  (Object.keys(TRACK_LABEL) as Track[]).forEach((t) => {
    x.fillStyle = colors[t];
    x.fillRect(lx, yEnd + 24, 12, 12);
    x.fillStyle = "#5f697d";
    x.fillText(TRACK_LABEL[t], lx + 18, yEnd + 34);
    lx += x.measureText(TRACK_LABEL[t]).width + 46;
  });

  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("png"))), "image/png"));
}

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
