import { describe, expect, it } from "vitest";
import { calculate } from "./engine";
import { newApp, newProject } from "./defaults";
import { buildNarrative } from "./narrative";
import { outOfScope } from "./sow";
import { buildTimeline } from "./timeline";
import { buildPlan, changeWhatIf, DEFAULT_PLAN_OPTIONS, deferredItems, whatIfReport } from "./whatif";
import type { Project } from "./model";

function scoped(): Project {
  const p = newProject();
  p.migration = false;
  p.clientPm = true;
  p.params.pace = "medium";
  p.params.impCount = 3;
  p.assumeDefaults = true;
  p.region = "AU";
  p.apps = [
    newApp({ name: "Workday", type: "Workday", auth: true, qty: 1 }),
    newApp({ name: "AD", type: "Microsoft Active Directory", lcm: true, write: "Auto", qty: 4 }),
    newApp({ name: "SAP", type: "SAP Direct", lcm: true, write: "Auto", qty: 2, phase2: true }),
  ];
  return p;
}

const applied = (target: number) => {
  const p = scoped();
  const plan = buildPlan(p, target, DEFAULT_PLAN_OPTIONS);
  return changeWhatIf(p, () => plan.project);
};

describe("what-if changes reach the rest of the scope", () => {
  it("lists what was deferred, by name", () => {
    const p = applied(0);
    expect(deferredItems(p).apps).toEqual(["SAP (x2)"]);
  });

  it("reports the original and new price, deferrals, offshore and rate cut", () => {
    const orig = scoped();
    const p = applied(1);
    const r = whatIfReport(p, calculate(p))!;
    expect(r.originalPrice).toBe(calculate(orig).totalCost);
    expect(r.price).toBeLessThan(r.originalPrice);
    expect(r.deferred).toEqual(["SAP (x2)"]);
    expect(r.offshore).toBeGreaterThan(0);
    expect(r.rateCutPct).toBeGreaterThan(0);
  });

  it("reports nothing when there are no what-if changes", () => {
    const p = scoped();
    expect(whatIfReport(p, calculate(p))).toBeNull();
  });

  it("shows the deferred scope in the scope summary and the SOW exclusions", () => {
    const p = applied(0);
    const e = calculate(p);
    const doc = buildNarrative(p, e, buildTimeline(p, e));
    const later = doc.sections.find((s) => s.title === "Planned for a later phase")!;
    expect(later.bullets?.join(" ")).toContain("SAP (x2)");
    expect(doc.sections.find((s) => s.title === "Systems in scope")!.bullets?.join(" ")).not.toContain("SAP");
    expect(outOfScope(p, e)[0]).toContain("SAP (x2)");
  });

  it("does not add a later-phase section when nothing was deferred", () => {
    const p = scoped();
    p.apps.forEach((a) => (a.phase2 = false));
    const e = calculate(p);
    expect(buildNarrative(p, e, buildTimeline(p, e)).sections.some((s) => s.title === "Planned for a later phase")).toBe(false);
  });
});
