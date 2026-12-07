import type { Estimate, Project, Warning } from "./model";

export interface FlagFix {
  step: string;
  action: string;
}

export function fixFor(id: string): FlagFix | null {
  if (id === "contingency") return { step: "refine", action: "Change contingency" };
  if (id === "pm") return { step: "refine", action: "Change Project Lead hours" };
  if (id === "migrationrate") return { step: "params", action: "Change the rate" };
  if (id === "duration") return { step: "timeline", action: "Review the timeline" };
  if (id === "hours-edited") return { step: "detail", action: "Review the edits" };
  if (id.startsWith("sku-")) return { step: "pricebook", action: "Open the price book" };
  if (id.startsWith("app-")) return { step: "apps", action: "Fix the application" };
  return null;
}

export function splitFlags(project: Project, est: Estimate): { open: Warning[]; acknowledged: Warning[] } {
  const acked = new Set(project.ackFlags ?? []);
  return {
    open: est.warnings.filter((w) => !acked.has(w.id)),
    acknowledged: est.warnings.filter((w) => acked.has(w.id)),
  };
}

export function setAcknowledged(project: Project, id: string, on: boolean): Project {
  const rest = (project.ackFlags ?? []).filter((x) => x !== id);
  return { ...project, ackFlags: on ? [...rest, id] : rest };
}
