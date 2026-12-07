import { describe, expect, it } from "vitest";
import { calculate } from "./engine";
import { newApp, newProject } from "./defaults";
import type { Project } from "./model";
import { buildPlan, candidates, changeWhatIf, DEFAULT_PLAN_OPTIONS, effectiveRate, floorRate, hasWhatIfChanges, lowestPrice, resetWhatIf, whatIfChanged } from "./whatif";

function scoped(): Project {
  const p = newProject();
  p.migration = false;
  p.clientPm = true;
  p.params.pace = "medium";
  p.params.impCount = 3;
  p.apps = [
    newApp({ name: "Workday", type: "Workday", auth: true, lcm: true, qty: 1 }),
    newApp({ name: "AD", type: "Microsoft Active Directory", lcm: true, ar: true, qty: 4 }),
    newApp({ name: "SAP", type: "SAP Direct", lcm: true, certs: true, qty: 2, phase2: true }),
    newApp({ name: "Oracle", type: "Oracle Database", lcm: true, qty: 2, phase2: true }),
  ];
  return p;
}

describe("what-if plan", () => {
  it("does nothing when nothing is tagged and the target is the current price", () => {
    const p = scoped();
    p.apps.forEach((a) => (a.phase2 = false));
    const plan = buildPlan(p, calculate(p).totalCost, DEFAULT_PLAN_OPTIONS);
    expect(plan.changed).toBe(false);
    expect(plan.est.totalCost).toBe(calculate(p).totalCost);
  });

  it("puts every tagged Phase 2 item in the plan, even at the current price", () => {
    const p = scoped();
    const base = calculate(p).totalCost;
    const plan = buildPlan(p, base, DEFAULT_PLAN_OPTIONS);
    expect(plan.changed).toBe(true);
    expect(plan.deferred.sort()).toEqual(["Oracle", "SAP"]);
    expect(plan.project.apps.filter((a) => a.phase2).every((a) => a.qty === 0 && (a.parkedQty ?? 0) > 0)).toBe(true);
    expect(plan.est.totalCost).toBeLessThan(base);
    expect(plan.cutPct).toBe(0);
  });

  it("defers all tagged items together, not just enough to hit the target", () => {
    const p = scoped();
    const base = calculate(p).totalCost;
    const one = buildPlan({ ...p, apps: p.apps.map((a) => (a.name === "Oracle" ? { ...a, phase2: false } : a)) }, base - 1, DEFAULT_PLAN_OPTIONS);
    const both = buildPlan(p, base - 1, DEFAULT_PLAN_OPTIONS);
    expect(one.deferred).toEqual(["SAP"]);
    expect(both.deferred.length).toBe(2);
    expect(both.est.totalCost).toBeLessThan(one.est.totalCost);
  });

  it("uses the other levers on top of the deferrals when the target is lower still", () => {
    const p = scoped();
    const deferOnly = buildPlan(p, calculate(p).totalCost, DEFAULT_PLAN_OPTIONS);
    const target = Math.floor(deferOnly.est.totalCost * 0.95);
    const plan = buildPlan(p, target, DEFAULT_PLAN_OPTIONS);
    expect(plan.deferred.length).toBe(2);
    expect(plan.cutPct > 0 || plan.offshore > 0).toBe(true);
    expect(plan.est.totalCost).toBeLessThanOrEqual(target + 1);
  });

  it("leaves tagged items in when Defer Phase 2 items is off", () => {
    const p = scoped();
    const plan = buildPlan(p, calculate(p).totalCost, { ...DEFAULT_PLAN_OPTIONS, defer: false });
    expect(plan.deferred).toEqual([]);
    expect(plan.changed).toBe(false);
  });

  it("defers tagged items first and never defers authoritative sources", () => {
    const p = scoped();
    const base = calculate(p).totalCost;
    const plan = buildPlan(p, base - 1, { ...DEFAULT_PLAN_OPTIONS, offshore: false, cut: false });
    expect(plan.deferred.length).toBeGreaterThan(0);
    expect(plan.project.apps.find((a) => a.auth)!.qty).toBe(1);
    expect(plan.est.totalCost).toBeLessThan(base);
    expect(candidates(p, calculate(p)).some((c) => c.label === "Workday")).toBe(false);
  });

  it("keeps the effective hourly rate above the floor", () => {
    const p = scoped();
    p.apps = p.apps.map((a) => ({ ...a, phase2: false }));
    const base = calculate(p);
    const plan = buildPlan(p, 1, DEFAULT_PLAN_OPTIONS);
    expect(effectiveRate(plan.est)).toBeGreaterThanOrEqual(floorRate(base, 10) - 0.01);
    expect(plan.est.totalCost).toBeLessThan(base.totalCost);
    expect(plan.reached).toBe(false);
  });

  it("reports a lowest achievable price below the current one", () => {
    const p = scoped();
    expect(lowestPrice(p, DEFAULT_PLAN_OPTIONS)).toBeLessThan(calculate(p).totalCost);
  });
});

describe("what-if reset", () => {
  it("restores the original price after the plan is applied", () => {
    const p = scoped();
    const original = calculate(p).totalCost;
    const plan = buildPlan(p, original * 0.8, DEFAULT_PLAN_OPTIONS);
    const applied = changeWhatIf(p, () => plan.project);
    expect(calculate(applied).totalCost).toBeLessThan(original);
    expect(applied.whatIfBaseline?.price).toBeCloseTo(original, 5);
    const reset = resetWhatIf(applied);
    expect(calculate(reset).totalCost).toBeCloseTo(original, 5);
    expect(reset.whatIfBaseline).toBeNull();
    expect(hasWhatIfChanges(reset)).toBe(false);
  });

  it("keeps the first snapshot across several changes", () => {
    const p = scoped();
    const original = calculate(p).totalCost;
    const one = changeWhatIf(p, (q) => ({ ...q, apps: q.apps.map((a) => (a.name === "SAP" ? { ...a, parkedQty: a.qty, qty: 0 } : a)) }));
    const two = changeWhatIf(one, (q) => ({ ...q, params: { ...q.params, offshoreImp: 1, roleRates: { ...q.params.roleRates, impo: 100 } } }));
    expect(two.whatIfBaseline?.price).toBeCloseTo(original, 5);
    expect(calculate(resetWhatIf(two)).totalCost).toBeCloseTo(original, 5);
  });

  it("restores Phase 2 tags, SKUs and parked items", () => {
    const p = scoped();
    p.skus = { "SKU-1": 2 };
    const tagged = changeWhatIf(p, (q) => ({ ...q, phase2Skus: ["SKU-1"], apps: q.apps.map((a) => ({ ...a, phase2: false })) }));
    expect(whatIfChanged(tagged, p)).toBe(true);
    const reset = resetWhatIf(tagged);
    expect(reset.phase2Skus ?? []).toEqual([]);
    expect(reset.apps.filter((a) => a.phase2).map((a) => a.name)).toEqual(["SAP", "Oracle"]);
  });

  it("does not record a baseline when nothing changed", () => {
    const p = scoped();
    expect(changeWhatIf(p, (q) => q).whatIfBaseline).toBeUndefined();
  });
});
