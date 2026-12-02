import { describe, expect, it } from "vitest";
import { calculate } from "./engine";
import { newApp, newProject } from "./defaults";
import { buildTimeline, weekDate } from "./timeline";

function scoped(designWeeks = 0, qty = 6) {
  const p = newProject();
  p.migration = false;
  p.clientPm = true;
  p.params.pace = "medium";
  p.apps = [
    newApp({ name: "HR", type: "Workday", auth: true, qty: 1 }),
    newApp({ name: "AD", type: "Microsoft Active Directory", lcm: true, ar: true, qty }),
  ];
  p.params.designWeeks = designWeeks;
  return p;
}

describe("timeline", () => {
  it("is empty until the scope is ready", () => {
    const p = newProject();
    expect(buildTimeline(p, calculate(p)).items).toEqual([]);
  });

  it("fits every bar inside the project duration and ends at the estimate", () => {
    for (const d of [0, 2]) {
      const p = scoped(d);
      const e = calculate(p);
      const t = buildTimeline(p, e);
      expect(t.weeks).toBeGreaterThanOrEqual(e.weeks);
      t.items.forEach((i) => {
        expect(i.start).toBeGreaterThanOrEqual(1);
        expect(i.weeks).toBeGreaterThanOrEqual(1);
        expect(i.start + i.weeks - 1).toBeLessThanOrEqual(t.weeks);
      });
      const uat = t.items.find((i) => i.id === "uat")!;
      const golive = t.items.find((i) => i.id === "golive")!;
      expect(golive.start).toBe(uat.start + uat.weeks);
    }
  });

  it("starts with design weeks when set", () => {
    const p = scoped(3);
    const t = buildTimeline(p, calculate(p));
    const design = t.items.find((i) => i.id === "design")!;
    expect(design.start).toBe(1);
    expect(design.weeks).toBe(3);
    expect(t.items.find((i) => i.id === "kickoff")!.start).toBe(4);
  });

  it("maps weeks to calendar dates", () => {
    expect(weekDate("2027-01-04", 1)?.getDate()).toBe(4);
    expect(weekDate("2027-01-04", 3)?.getDate()).toBe(18);
    expect(weekDate(undefined, 1)).toBeNull();
  });
});

describe("fixed price", () => {
  it("is always 30% above the time and materials total, even for saved scopes with an old uplift", () => {
    const p = scoped();
    p.params.ffpUplift = 35;
    const e = calculate(p);
    expect(e.ffp.cost).toBeCloseTo(e.totalCost * 1.3, 6);
    expect(e.ffp.uplift).toBe(30);
  });
});
