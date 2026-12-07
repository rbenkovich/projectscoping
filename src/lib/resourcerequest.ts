import { forecastRows, packName } from "./handover";
import { customerOf } from "./sow";
import { weekDate } from "./timeline";
import type { Estimate, Project } from "./model";

export interface RequestDraft {
  key: string;
  role: string;
  hours: number;
  start: string;
  end: string;
  notes: string;
}

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date | null) => (d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : "");

/** One resource request per role: its sold hours, and the first to last week it is needed. */
export function buildRequests(p: Project, e: Estimate): RequestDraft[] {
  const customer = customerOf(p);
  return forecastRows(e)
    .filter((f) => f.hours > 0)
    .map((f) => {
      const first = f.weekly.findIndex((h) => h > 0) + 1;
      const last = f.weekly.length - [...f.weekly].reverse().findIndex((h) => h > 0);
      return {
        key: f.name,
        role: f.name,
        hours: f.hours,
        start: iso(weekDate(p.startDate, first)),
        end: iso(weekDate(p.startDate, last, true)),
        notes: `${customer}: ${f.name}, ${f.hours} hours from week ${first} to week ${last}. Sold under ${packName(p)}. Raised from the Scoping Studio.`,
      };
    });
}

export interface RequestOptions {
  status: string;
  extra: Record<string, unknown>;
}

export function requestFields(d: RequestDraft, oppId: string, o: RequestOptions): Record<string, unknown> {
  return {
    ...o.extra,
    pse__Opportunity__c: oppId,
    pse__Resource_Role__c: d.role,
    pse__Start_Date__c: d.start,
    pse__End_Date__c: d.end,
    pse__SOW_Hours__c: d.hours,
    pse__Notes__c: d.notes,
    ...(o.status ? { pse__Status__c: o.status } : {}),
  };
}

export function problems(d: RequestDraft): string[] {
  const out: string[] = [];
  if (!d.role.trim()) out.push("Role is empty.");
  if (!(d.hours > 0)) out.push("Hours must be above 0.");
  if (!d.start || !d.end) out.push("Needs a start and end date.");
  else if (d.end < d.start) out.push("The end date is before the start date.");
  return out;
}

export function parseExtra(text: string): { value: Record<string, unknown>; error: string } {
  if (!text.trim()) return { value: {}, error: "" };
  try {
    const v = JSON.parse(text);
    if (!v || typeof v !== "object" || Array.isArray(v)) return { value: {}, error: "Enter a JSON object, for example {\"pse__Region__c\": \"a0B...\"}." };
    return { value: v as Record<string, unknown>, error: "" };
  } catch {
    return { value: {}, error: "That is not valid JSON." };
  }
}

const cell = (v: unknown) => {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Data Loader file for the same requests, for anyone without a live connection. */
export function requestsCsv(drafts: RequestDraft[], oppId: string, o: RequestOptions): string {
  const rows = drafts.map((d) => requestFields(d, oppId, o));
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return [cols, ...rows.map((r) => cols.map((c) => r[c]))].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
