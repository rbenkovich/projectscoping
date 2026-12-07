import JSZip from "jszip";
import { money } from "./format";
import { authSourceLine } from "./defaults";
import { partnerSummary } from "./partner";
import { customerOf, engagementAssumptions, outOfScope } from "./sow";
import { TRACK_LABEL, buildTimeline, weekDate, type Timeline } from "./timeline";
import type { Estimate, Project, TrackKey } from "./model";

const TRACK_ORDER: TrackKey[] = ["plan", "build", "test", "live", "support"];
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date | null) => (d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : "");
const cleanRole = (name: string) => name.replace(" (large projects)", "");
const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (rows: (string | number)[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";

export const packName = (p: Project) => `${customerOf(p)} - ISC Professional Services`;

/** The systems in scope: every application line plus the chosen authentication source. */
export function packSystems(p: Project) {
  const auth = authSourceLine(p);
  return [...p.apps.filter((a) => a.qty > 0), ...(auth ? [auth] : [])];
}

export interface WbsRow {
  id: string;
  parent: string;
  level: 1 | 2;
  name: string;
  note: string;
  track: TrackKey;
  startWeek: number;
  endWeek: number;
  start: string;
  end: string;
  hours: number;
}

function wbsRow(p: Project, id: string, parent: string, level: 1 | 2, name: string, note: string, track: TrackKey, startWeek: number, endWeek: number, hours: number): WbsRow {
  return {
    id,
    parent,
    level,
    name,
    note,
    track,
    startWeek,
    endWeek,
    start: iso(weekDate(p.startDate, startWeek)),
    end: iso(weekDate(p.startDate, endWeek, true)),
    hours: Math.round(hours),
  };
}

/** Work breakdown for the Certinia tasks: one parent per phase and the timeline bars under it. */
export function wbsRows(p: Project, tl: Timeline): WbsRow[] {
  const rows: WbsRow[] = [];
  TRACK_ORDER.forEach((track, ti) => {
    const items = tl.items.filter((i) => i.track === track);
    if (!items.length) return;
    const top = String(ti + 1);
    const startWeek = Math.min(...items.map((i) => i.start));
    const endWeek = Math.max(...items.map((i) => i.start + i.weeks - 1));
    rows.push(wbsRow(p, top, "", 1, TRACK_LABEL[track], "", track, startWeek, endWeek, items.reduce((n, i) => n + i.hours, 0)));
    items.forEach((it, k) => rows.push(wbsRow(p, `${top}.${k + 1}`, top, 2, it.label, it.note, track, it.start, it.start + it.weeks - 1, it.hours)));
  });
  return rows;
}

export interface ForecastRow {
  name: string;
  sku: string;
  rate: number;
  hours: number;
  weekly: number[];
}

/** Hours per role per week. Cumulative rounding keeps every row summing to its exact total. */
export function forecastRows(e: Estimate): ForecastRow[] {
  const W = Math.max(1, Math.round(e.weeks));
  return e.roles
    .filter((r) => r.hours > 0)
    .map((r) => ({
      name: cleanRole(r.name),
      sku: r.sku,
      rate: r.rate,
      hours: Math.round(r.hours),
      weekly: Array.from({ length: W }, (_, i) => Math.round((r.hours * (i + 1)) / W) - Math.round((r.hours * i) / W)),
    }));
}

export function risksFor(e: Estimate): string[] {
  const out: string[] = [];
  const W = e.weeks;
  if (W > 26) out.push("Duration exceeds ~6 months. Guidance is under 6 months per phase; add resources or split into phases.");
  if (W > 12 && e.roles.some((r) => r.key === "asa" && r.hours > 0)) out.push("Project is over 12 weeks, so additional Solution Architect governance hours are included.");
  if (W > 12) out.push(`The plan runs ${W} weeks. Watch for scope drift and plan a mid-point review.`);
  if (e.vaMaybe.length) out.push(`A Virtual Appliance may be needed for: ${e.vaMaybe.join(", ")}. Agree hosting early.`);
  return out;
}

export function keyAssumptionsText(p: Project, e: Estimate): string {
  return [
    "KEY ASSUMPTIONS",
    ...engagementAssumptions(p, e).map((a) => `- ${a}`),
    "",
    "OUT OF SCOPE",
    ...outOfScope(p, e).map((a) => `- ${a}`),
    "",
    "RISKS AND WATCH-POINTS",
    ...risksFor(e).map((a) => `- ${a}`),
    "",
  ].join("\n");
}

export function readmeText(p: Project, e: Estimate, opp: string): string {
  return [
    `Delivery Readiness Pack: ${customerOf(p)}`,
    `Opportunity: ${opp || "not recorded"}${p.handover?.closedOn ? ` (Closed Won ${p.handover.closedOn})` : ""}`,
    `Value: ${money(e.totalCost, e.currency)}  Effort: ${Math.round(e.totalHours).toLocaleString("en-US")} hours  Duration: ${e.weeks} weeks`,
    "",
    "Target tool: Certinia (FinancialForce) PSA",
    "",
    "Files",
    "- certinia-project.csv",
    "- certinia-project-tasks.csv",
    "- certinia-assignments.csv",
    "- resource-forecast.csv",
    "- key-assumptions.txt",
    "- delivery-readiness-pack.json",
    "- kickoff-brief.docx",
    "- README.txt",
    "",
    "How to use it",
    "- These files are built to be loaded with Data Loader or your usual CSV import into Certinia PSA. Nothing has been sent to Certinia for you.",
    "- Check the pse__ field names against your own org before loading, because every organisation configures Certinia differently.",
    "- Load the project first, then level 1 tasks (WBS 1, 2, 3), then the child tasks, because each task needs its parent task to exist first.",
    "- Week dates need a planned start date. If the date columns are empty, set the start date in the Scoping Studio and export again.",
    "",
  ].join("\n");
}

export function projectCsv(p: Project, e: Estimate): string {
  return csv([
    ["Name", "pse__Account__c", "pse__Start_Date__c", "pse__End_Date__c", "pse__Planned_Hours__c", "CurrencyIsoCode"],
    [packName(p), customerOf(p), p.startDate ?? "", iso(weekDate(p.startDate, e.weeks, true)), Math.round(e.totalHours), e.currency],
  ]);
}

export function tasksCsv(p: Project, e: Estimate, rows = wbsRows(p, buildTimeline(p, e))): string {
  return csv([
    ["WBS", "Parent WBS", "Name", "pse__Description__c", "pse__Start_Date_Time__c", "pse__End_Date_Time__c", "pse__Planned_Hours__c", "pse__Project__c"],
    ...rows.map((r) => [r.id, r.parent, r.name, r.note, r.start, r.end, r.hours, packName(p)]),
  ]);
}

export function assignmentsCsv(p: Project, e: Estimate): string {
  const rows: (string | number)[][] = [["pse__Project__c", "pse__Role__c", "Week Number", "pse__Start_Date__c", "pse__End_Date__c", "pse__Scheduled_Hours__c", "pse__Bill_Rate__c", "CurrencyIsoCode"]];
  for (const f of forecastRows(e))
    f.weekly.forEach((h, i) => {
      if (h > 0) rows.push([packName(p), f.name, i + 1, iso(weekDate(p.startDate, i + 1)), iso(weekDate(p.startDate, i + 1, true)), h, f.rate, e.currency]);
    });
  return csv(rows);
}

export function forecastCsv(e: Estimate): string {
  const W = Math.max(1, Math.round(e.weeks));
  return csv([
    ["Role", "SKU", "Rate", "Total hours", ...Array.from({ length: W }, (_, i) => `Week ${i + 1}`)],
    ...forecastRows(e).map((f) => [f.name, f.sku, f.rate, f.hours, ...f.weekly]),
  ]);
}

export function packJson(p: Project, e: Estimate, rows = wbsRows(p, buildTimeline(p, e))) {
  return {
    account: customerOf(p),
    projectName: packName(p),
    oppId: p.handover?.oppId ?? "",
    closedOn: p.handover?.closedOn ?? "",
    manager: p.handover?.manager ?? "",
    preparedBy: p.preparedBy,
    currency: e.currency,
    amount: Math.round(e.totalCost),
    weeks: e.weeks,
    totalHours: Math.round(e.totalHours),
    start: p.startDate ?? "",
    wbs: rows,
  };
}

export async function buildPackZip(p: Project, e: Estimate, brief: Blob): Promise<Blob> {
  const rows = wbsRows(p, buildTimeline(p, e));
  const opp = p.handover?.oppId ?? "";
  const zip = new JSZip();
  zip.file("certinia-project.csv", projectCsv(p, e));
  zip.file("certinia-project-tasks.csv", tasksCsv(p, e, rows));
  zip.file("certinia-assignments.csv", assignmentsCsv(p, e));
  zip.file("resource-forecast.csv", forecastCsv(e));
  zip.file("key-assumptions.txt", keyAssumptionsText(p, e));
  zip.file("delivery-readiness-pack.json", JSON.stringify(packJson(p, e, rows), null, 2));
  zip.file("kickoff-brief.docx", brief);
  zip.file("README.txt", readmeText(p, e, opp));
  return zip.generateAsync({ type: "blob", mimeType: "application/zip" });
}

