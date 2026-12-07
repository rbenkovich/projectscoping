import { packName, wbsRows, type WbsRow } from "./handover";
import { buildRequests, type RequestDraft } from "./resourcerequest";
import { buildTimeline, weekDate } from "./timeline";
import type { CertiniaPlan, Estimate, Project } from "./model";

export interface PlanDraft {
  name: string;
  start: string;
  end: string;
  hours: number;
  phases: WbsRow[];
  tasks: WbsRow[];
  requests: RequestDraft[];
}

export interface PlanOptions {
  name: string;
  stage: string;
  hoursField: string;
  requestStatus: string;
  withTasks: boolean;
  withRequests: boolean;
  projectExtra: Record<string, unknown>;
  taskExtra: Record<string, unknown>;
  requestExtra: Record<string, unknown>;
}

export const DEFAULT_PLAN_OPTIONS: Omit<PlanOptions, "name"> = {
  stage: "Draft",
  hoursField: "pse__Planned_Hours__c",
  requestStatus: "Draft",
  withTasks: true,
  withRequests: true,
  projectExtra: {},
  taskExtra: {},
  requestExtra: {},
};

const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (d: Date | null) => (d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : "");

/** The whole plan as the scope sells it: project, a parent task per phase, the work under each, and a request per role. */
export function buildPlan(p: Project, e: Estimate): PlanDraft {
  const rows = wbsRows(p, buildTimeline(p, e));
  return {
    name: packName(p),
    start: p.startDate ?? "",
    end: isoDate(weekDate(p.startDate, Math.max(1, Math.round(e.weeks)), true)),
    hours: Math.round(e.totalHours),
    phases: rows.filter((r) => r.level === 1),
    tasks: rows.filter((r) => r.level === 2),
    requests: buildRequests(p, e),
  };
}

export function planProblems(d: PlanDraft, o: PlanOptions, accountId: string): string[] {
  const out: string[] = [];
  if (!o.name.trim()) out.push("The project needs a name.");
  if (!d.start) out.push("Set the planned start date. Certinia needs dates on the project, its tasks and the requests.");
  if (!accountId) out.push("The opportunity has no account, so the project cannot be linked to a customer.");
  if (o.withTasks && !d.phases.length) out.push("The plan has no phases to create.");
  return out;
}

export function projectFields(d: PlanDraft, o: PlanOptions, accountId: string, oppId: string): Record<string, unknown> {
  return {
    ...o.projectExtra,
    Name: o.name.trim(),
    pse__Account__c: accountId,
    pse__Opportunity__c: oppId,
    pse__Start_Date__c: d.start,
    pse__End_Date__c: d.end,
    ...(o.stage ? { pse__Stage__c: o.stage } : {}),
  };
}

const startTime = (date: string) => (date ? `${date}T00:00:00.000Z` : null);
const endTime = (date: string) => (date ? `${date}T23:59:00.000Z` : null);

/** Parent tasks take their hours from the tasks below them, so only the work items carry an hours figure. */
export function taskFields(r: WbsRow, projectId: string, parentId: string | null, o: PlanOptions): Record<string, unknown> {
  return {
    ...o.taskExtra,
    Name: r.name.slice(0, 80),
    pse__Project__c: projectId,
    ...(parentId ? { pse__Parent_Task__c: parentId } : {}),
    ...(r.note ? { pse__Description__c: r.note } : {}),
    ...(r.start ? { pse__Start_Date_Time__c: startTime(r.start), pse__End_Date_Time__c: endTime(r.end) } : {}),
    ...(parentId && o.hoursField.trim() ? { [o.hoursField.trim()]: r.hours } : {}),
  };
}

export function planRequestFields(d: RequestDraft, projectId: string, o: PlanOptions): Record<string, unknown> {
  return {
    ...o.requestExtra,
    pse__Project__c: projectId,
    pse__Resource_Role__c: d.role,
    pse__Start_Date__c: d.start,
    pse__End_Date__c: d.end,
    pse__SOW_Hours__c: d.hours,
    pse__Notes__c: d.notes,
    ...(o.requestStatus ? { pse__Status__c: o.requestStatus } : {}),
  };
}

export type StepKind = "project" | "phase" | "task" | "request";
export interface Step {
  key: string;
  kind: StepKind;
  label: string;
  status: "created" | "existing" | "failed" | "skipped";
  id?: string;
  error?: string;
}

export interface BuildInput {
  accountId: string;
  oppId: string;
  oppName: string;
}

type Create = (object: string, fields: Record<string, unknown>) => Promise<string>;

/**
 * Creates the project, then phases, then the work under each phase, then the role requests.
 * Anything already created for this opportunity is left alone, so running it again finishes the job instead of duplicating it.
 */
export async function buildInCertinia(
  create: Create,
  d: PlanDraft,
  o: PlanOptions,
  input: BuildInput,
  prior: CertiniaPlan | null | undefined,
  onProgress: (state: CertiniaPlan, steps: Step[]) => void,
): Promise<{ state: CertiniaPlan; steps: Step[]; aborted: boolean }> {
  const reuse = prior && prior.oppId === input.oppId && prior.projectId ? prior : null;
  const state: CertiniaPlan = {
    oppId: input.oppId,
    oppName: input.oppName,
    accountId: input.accountId,
    projectId: reuse?.projectId ?? "",
    projectName: reuse?.projectName ?? o.name.trim(),
    tasks: { ...(reuse?.tasks ?? {}) },
    requests: { ...(reuse?.requests ?? {}) },
    at: new Date().toISOString(),
  };
  const steps: Step[] = [];
  let aborted = false;
  const push = (s: Step) => {
    steps.push(s);
    onProgress({ ...state, tasks: { ...state.tasks }, requests: { ...state.requests } }, [...steps]);
  };
  const expired = (e: unknown) => (e as { code?: string }).code === "SESSION_EXPIRED";

  if (state.projectId) push({ key: "project", kind: "project", label: state.projectName, status: "existing", id: state.projectId });
  else {
    try {
      state.projectId = await create("pse__Proj__c", projectFields(d, o, input.accountId, input.oppId));
      state.projectName = o.name.trim();
      push({ key: "project", kind: "project", label: state.projectName, status: "created", id: state.projectId });
    } catch (e) {
      push({ key: "project", kind: "project", label: o.name.trim(), status: "failed", error: (e as Error).message });
      return { state, steps, aborted: true };
    }
  }

  const make = async (key: string, kind: StepKind, label: string, bucket: Record<string, string>, object: string, fields: () => Record<string, unknown>): Promise<string | null> => {
    if (bucket[key]) {
      push({ key, kind, label, status: "existing", id: bucket[key] });
      return bucket[key];
    }
    try {
      bucket[key] = await create(object, fields());
      push({ key, kind, label, status: "created", id: bucket[key] });
      return bucket[key];
    } catch (e) {
      if (expired(e)) aborted = true;
      push({ key, kind, label, status: "failed", error: (e as Error).message });
      return null;
    }
  };

  if (o.withTasks) {
    for (const ph of d.phases) {
      if (aborted) break;
      const pid = await make(`wbs:${ph.id}`, "phase", ph.name, state.tasks, "pse__Project_Task__c", () => taskFields(ph, state.projectId, null, o));
      for (const t of d.tasks.filter((x) => x.parent === ph.id)) {
        if (aborted) break;
        if (!pid) {
          push({ key: `wbs:${t.id}`, kind: "task", label: t.name, status: "skipped", error: "Its phase was not created." });
          continue;
        }
        await make(`wbs:${t.id}`, "task", t.name, state.tasks, "pse__Project_Task__c", () => taskFields(t, state.projectId, pid, o));
      }
    }
  }

  if (o.withRequests && !aborted) {
    for (const r of d.requests) {
      if (aborted) break;
      await make(`role:${r.key}`, "request", r.role, state.requests, "pse__Resource_Request__c", () => planRequestFields(r, state.projectId, o));
    }
  }

  state.at = new Date().toISOString();
  onProgress({ ...state, tasks: { ...state.tasks }, requests: { ...state.requests } }, [...steps]);
  return { state, steps, aborted };
}

export function summarise(steps: Step[]) {
  const n = (k: StepKind, s: Step["status"]) => steps.filter((x) => x.kind === k && x.status === s).length;
  return {
    created: steps.filter((s) => s.status === "created").length,
    existing: steps.filter((s) => s.status === "existing").length,
    failed: steps.filter((s) => s.status === "failed").length,
    skipped: steps.filter((s) => s.status === "skipped").length,
    tasks: n("phase", "created") + n("task", "created"),
    requests: n("request", "created"),
  };
}
