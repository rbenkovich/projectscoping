import { describe, expect, it } from "vitest";
import { calculate } from "./engine";
import { newApp, newProject } from "./defaults";
import { DEFAULT_PLAN_OPTIONS, buildInCertinia, buildPlan, planProblems, planRequestFields, projectFields, summarise, taskFields, type PlanOptions } from "./certiniaplan";
import { SfError } from "./sfconnect";
import type { CertiniaPlan, Project } from "./model";

function scoped(): Project {
  const p = newProject();
  p.migration = false;
  p.clientPm = true;
  p.assumeDefaults = true;
  p.region = "AU";
  p.customerName = "TomCorp";
  p.startDate = "2027-03-01";
  p.apps = [newApp({ name: "Workday", type: "Workday", auth: true, qty: 1 }), newApp({ name: "AD", type: "Microsoft Active Directory", lcm: true, write: "Auto", qty: 2 })];
  return p;
}

const opts = (d: ReturnType<typeof buildPlan>, o: Partial<PlanOptions> = {}): PlanOptions => ({ ...DEFAULT_PLAN_OPTIONS, name: d.name, ...o });
const input = { accountId: "001AAA", oppId: "006BBB", oppName: "TomCorp ISC" };

function fakeOrg(failOn?: (object: string, fields: Record<string, unknown>) => Error | null) {
  const calls: { object: string; fields: Record<string, unknown>; id: string }[] = [];
  const create = async (object: string, fields: Record<string, unknown>) => {
    const err = failOn?.(object, fields);
    if (err) throw err;
    const id = `${object.slice(0, 6)}${calls.length + 1}`;
    calls.push({ object, fields, id });
    return id;
  };
  return { calls, create };
}

describe("Certinia project plan", () => {
  const p = scoped();
  const e = calculate(p);
  const d = buildPlan(p, e);

  it("lays out the project, phases, tasks and role requests from the scope", () => {
    expect(d.name).toContain("TomCorp");
    expect(d.start).toBe("2027-03-01");
    expect(d.end >= d.start).toBe(true);
    expect(d.phases.length).toBeGreaterThan(1);
    expect(d.tasks.length).toBeGreaterThan(d.phases.length);
    expect(d.tasks.every((t) => d.phases.some((ph) => ph.id === t.parent))).toBe(true);
    expect(d.requests.map((r) => r.role)).toContain("Implementer");
  });

  it("builds field maps with the project, parent links and hours on work items only", () => {
    const o = opts(d, { projectExtra: { pse__Region__c: "a0B" } });
    expect(projectFields(d, o, "001AAA", "006BBB")).toMatchObject({ Name: d.name, pse__Account__c: "001AAA", pse__Opportunity__c: "006BBB", pse__Start_Date__c: "2027-03-01", pse__Stage__c: "Draft", pse__Region__c: "a0B" });
    const phase = taskFields(d.phases[0], "a1P", null, o);
    expect(phase.pse__Parent_Task__c).toBeUndefined();
    expect(phase.pse__Planned_Hours__c).toBeUndefined();
    const task = taskFields(d.tasks[0], "a1P", "a2T", o);
    expect(task).toMatchObject({ pse__Project__c: "a1P", pse__Parent_Task__c: "a2T", pse__Planned_Hours__c: d.tasks[0].hours });
    expect(String(task.pse__Start_Date_Time__c)).toMatch(/^2027-\d\d-\d\dT/);
    expect(taskFields(d.tasks[0], "a1P", "a2T", opts(d, { hoursField: "" })).pse__Planned_Hours__c).toBeUndefined();
    expect(planRequestFields(d.requests[0], "a1P", o)).toMatchObject({ pse__Project__c: "a1P", pse__Resource_Role__c: d.requests[0].role, pse__Status__c: "Draft" });
  });

  it("flags what is missing before anything is sent", () => {
    expect(planProblems(d, opts(d), "001AAA")).toEqual([]);
    expect(planProblems(d, opts(d), "")[0]).toMatch(/no account/);
    expect(planProblems(d, opts(d, { name: " " }), "001AAA")[0]).toMatch(/name/);
    const q = scoped();
    q.startDate = undefined;
    const nd = buildPlan(q, calculate(q));
    expect(planProblems(nd, opts(nd), "001AAA")[0]).toMatch(/start date/);
  });

  it("creates the project first, then phases before their tasks, then the requests", async () => {
    const org = fakeOrg();
    const progress: CertiniaPlan[] = [];
    const r = await buildInCertinia(org.create, d, opts(d), input, null, (s) => progress.push(s));
    expect(r.aborted).toBe(false);
    expect(org.calls[0].object).toBe("pse__Proj__c");
    const projectId = org.calls[0].id;
    const tasks = org.calls.filter((c) => c.object === "pse__Project_Task__c");
    expect(tasks).toHaveLength(d.phases.length + d.tasks.length);
    for (const t of tasks.filter((c) => c.fields.pse__Parent_Task__c)) {
      const parent = org.calls.find((c) => c.id === t.fields.pse__Parent_Task__c)!;
      expect(org.calls.indexOf(parent)).toBeLessThan(org.calls.indexOf(t));
      expect(t.fields.pse__Project__c).toBe(projectId);
    }
    expect(org.calls.filter((c) => c.object === "pse__Resource_Request__c")).toHaveLength(d.requests.length);
    expect(r.state.projectId).toBe(projectId);
    expect(summarise(r.steps).failed).toBe(0);
    expect(progress.length).toBeGreaterThan(d.tasks.length);
  });

  it("leaves tasks or requests out when they are switched off", async () => {
    const org = fakeOrg();
    await buildInCertinia(org.create, d, opts(d, { withTasks: false, withRequests: false }), input, null, () => {});
    expect(org.calls.map((c) => c.object)).toEqual(["pse__Proj__c"]);
  });

  it("carries on after a failure without repeating what already exists", async () => {
    const firstTask = d.tasks[1];
    const org1 = fakeOrg((object, f) => (object === "pse__Project_Task__c" && f.Name === firstTask.name.slice(0, 80) ? new SfError("REQUIRED_FIELD_MISSING") : null));
    let saved: CertiniaPlan | null = null;
    const r1 = await buildInCertinia(org1.create, d, opts(d), input, null, (s) => { saved = s; });
    expect(summarise(r1.steps).failed).toBeGreaterThan(0);
    expect(saved!.tasks[`wbs:${firstTask.id}`]).toBeUndefined();

    const org2 = fakeOrg();
    const r2 = await buildInCertinia(org2.create, d, opts(d), input, saved, () => {});
    expect(org2.calls.some((c) => c.object === "pse__Proj__c")).toBe(false);
    expect(org2.calls.filter((c) => c.object === "pse__Project_Task__c").map((c) => c.fields.Name)).toEqual([firstTask.name.slice(0, 80)]);
    expect(org2.calls.filter((c) => c.object === "pse__Resource_Request__c")).toHaveLength(0);
    expect(summarise(r2.steps).failed).toBe(0);
  });

  it("skips a phase's tasks when the phase cannot be created, and stops when the session expires", async () => {
    const org = fakeOrg((object, f) => (object === "pse__Project_Task__c" && f.Name === d.phases[0].name ? new SfError("boom") : null));
    const r = await buildInCertinia(org.create, d, opts(d), input, null, () => {});
    const skipped = r.steps.filter((s) => s.status === "skipped");
    expect(skipped).toHaveLength(d.tasks.filter((t) => t.parent === d.phases[0].id).length);

    const dead = fakeOrg((object) => (object === "pse__Project_Task__c" ? new SfError("expired", 401, "SESSION_EXPIRED") : null));
    const r2 = await buildInCertinia(dead.create, d, opts(d), input, null, () => {});
    expect(r2.aborted).toBe(true);
    expect(dead.calls.filter((c) => c.object === "pse__Resource_Request__c")).toHaveLength(0);
  });

  it("stops when the project itself cannot be created", async () => {
    const org = fakeOrg((object) => (object === "pse__Proj__c" ? new SfError("Region is required") : null));
    const r = await buildInCertinia(org.create, d, opts(d), input, null, () => {});
    expect(r.aborted).toBe(true);
    expect(r.state.projectId).toBe("");
    expect(org.calls).toHaveLength(0);
  });

  it("does not reuse a saved build from a different opportunity", async () => {
    const org = fakeOrg();
    const other: CertiniaPlan = { oppId: "006ZZZ", oppName: "x", accountId: "001", projectId: "a1OLD", projectName: "old", tasks: {}, requests: {}, at: "" };
    await buildInCertinia(org.create, d, opts(d, { withTasks: false, withRequests: false }), input, other, () => {});
    expect(org.calls[0].object).toBe("pse__Proj__c");
  });
});
