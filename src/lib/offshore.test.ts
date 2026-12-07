import { describe, expect, it } from "vitest";
import { calculate } from "./engine";
import { newApp, newProject } from "./defaults";

function scoped() {
  const p = newProject();
  p.migration = false;
  p.clientPm = true;
  p.params.pace = "medium";
  p.params.impCount = 2;
  p.apps = [newApp({ name: "AD", type: "Microsoft Active Directory", auth: true, lcm: true, ar: true, qty: 8 })];
  return p;
}

describe("onshore and offshore implementers", () => {
  it("keeps a single implementer row when nobody is offshore", () => {
    const e = calculate(scoped());
    expect(e.roles.map((r) => r.key)).toEqual(["lead", "pl", "sa", "asa", "imp"]);
    expect(e.roles.find((r) => r.key === "imp")!.name).toBe("Implementer");
  });

  it("splits implementer hours by headcount and prices each team separately", () => {
    const base = calculate(scoped());
    const p = scoped();
    p.params.offshoreImp = 1;
    p.params.roleRates = { impo: 150 };
    const e = calculate(p);
    const on = e.roles.find((r) => r.key === "imp")!;
    const off = e.roles.find((r) => r.key === "impo")!;
    expect(on.name).toBe("Implementer (onshore)");
    expect(on.count).toBe(1);
    expect(off.count).toBe(1);
    expect(on.hours + off.hours).toBe(base.roles.find((r) => r.key === "imp")!.hours);
    expect(off.rate).toBe(150);
    expect(on.rate).toBe(base.roles.find((r) => r.key === "imp")!.rate);
    expect(e.totalHours).toBe(base.totalHours);
    expect(e.totalCost).toBeLessThan(base.totalCost);
    expect(e.totalCost).toBeCloseTo(e.roles.reduce((s, r) => s + r.cost, 0), 5);
  });

  it("defaults the offshore rate to the onshore rate until edited", () => {
    const base = calculate(scoped());
    const p = scoped();
    p.params.offshoreImp = 1;
    const e = calculate(p);
    expect(e.totalCost).toBeCloseTo(base.totalCost, 5);
  });

  it("can have every implementer offshore", () => {
    const p = scoped();
    p.params.offshoreImp = 2;
    const e = calculate(p);
    expect(e.roles.find((r) => r.key === "imp")!.hours).toBe(0);
    expect(e.roles.find((r) => r.key === "impo")!.count).toBe(2);
  });
});

describe("role headcount", () => {
  it("shows a numeric 1 for any role that has hours, including leadership oversight and the third tenant", () => {
    const p = scoped();
    p.thirdTenant = true;
    const e = calculate(p);
    for (const r of e.roles) {
      expect(typeof r.count).toBe("number");
      if (r.hours > 0) expect(r.count).toBeGreaterThan(0);
    }
    expect(e.roles.find((r) => r.key === "lead")!.count).toBe(1);
    expect(e.roles.find((r) => r.key === "ten")!.count).toBe(1);
    const none = scoped();
    none.params.leadHours = 0;
    expect(calculate(none).roles.find((r) => r.key === "lead")!.count).toBe(0);
  });
});
