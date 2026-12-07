import { describe, expect, it } from "vitest";
import { calculate, CONNECTOR_MAP } from "./engine";
import { newApp, newProject } from "./defaults";
import type { AppLine, Project } from "./model";

const KEYS = ["certs", "pwd", "lcm", "ar", "sod"] as const;
type Key = (typeof KEYS)[number];

function build(type: string, flags: Partial<Record<Key, boolean>>, write: AppLine["write"] = "NA", assume = true): Project {
  const p = newProject();
  p.migration = false;
  p.clientPm = true;
  p.params.pace = "medium";
  p.assumeDefaults = assume;
  p.apps = [newApp({ qty: 1, name: "HR", type: "Workday", auth: true }), newApp({ qty: 1, name: "Target", type, write, ...flags })];
  return p;
}

/** What the Applications tab does when a radio is clicked: provisioning options also switch an NA write type to Auto. */
const clicked = (p: Project, key: Key): Project => {
  const next = structuredClone(p);
  const a = next.apps[1];
  a[key] = !a[key];
  if (a[key] && (key === "pwd" || key === "lcm" || key === "ar") && a.write === "NA") a.write = "Auto";
  return next;
};

const TYPES = ["Microsoft Active Directory", "Microsoft Entra ID", "JDBC", "Salesforce", "ServiceNow", "Delimited File/Flat File Generic", "Okta"];

describe.each(TYPES)("radio buttons on %s", (type) => {
  it("is a known connector", () => expect(CONNECTOR_MAP.has(type)).toBe(true));

  it.each(KEYS)("turning %s on adds effort and cost, and turning it off restores the baseline", (key) => {
    const base = build(type, {});
    const b = calculate(base);
    const on = clicked(base, key);
    const e = calculate(on);
    expect(e.totalHours).toBeGreaterThan(b.totalHours);
    expect(e.totalCost).toBeGreaterThan(b.totalCost);
    const off = calculate(clicked(on, key));
    expect(off.totalHours).toBe(b.totalHours);
    expect(off.totalCost).toBeCloseTo(b.totalCost, 6);
  });

  it("cost moves with hours at the blended rate", () => {
    const base = build(type, {});
    const b = calculate(base);
    let p = base;
    for (const k of KEYS) p = clicked(p, k);
    const e = calculate(p);
    const rate = b.roles.find((r) => r.key === "imp")!.rate;
    expect(e.totalCost - b.totalCost).toBeCloseTo((e.totalHours - b.totalHours) * rate, 4);
  });

  it("all five together cost more than any single one", () => {
    const base = build(type, {});
    let all = base;
    for (const k of KEYS) all = clicked(all, k);
    const total = calculate(all).totalHours;
    for (const k of KEYS) expect(total).toBeGreaterThanOrEqual(calculate(clicked(base, k)).totalHours);
  });
});

describe("radio buttons without assumed defaults", () => {
  it.each(KEYS)("%s still adds the worksheet's base module hours", (key) => {
    const base = calculate(build("Microsoft Active Directory", {}, "NA", false));
    const e = calculate(clicked(build("Microsoft Active Directory", {}, "NA", false), key));
    expect(e.totalHours).toBeGreaterThan(base.totalHours);
  });
});

describe("assumed project-wide quantities appear when a feature is first used", () => {
  const make = (flags: Record<string, boolean>[]) => {
    const p = newProject();
    p.assumeDefaults = true;
    p.region = "AU";
    p.migration = false;
    p.apps = flags.map((f, i) => newApp({ name: `App ${i}`, type: "Microsoft Entra ID", write: "Auto", auth: i === 0, ...f }));
    return p;
  };

  it("LCM fills in lifecycle events, attribute mapping sets and birthright roles once, not per app", () => {
    const off = calculate(make([{}, {}, {}]));
    const one = calculate(make([{}, { lcm: true }, {}]));
    const two = calculate(make([{}, { lcm: true }, { lcm: true }]));
    expect(off.lines[53].e).toBe(0);
    expect([one.lines[53].e, one.lines[54].e, one.lines[59].e]).toEqual([2, 1, 4]);
    expect([two.lines[53].e, two.lines[54].e, two.lines[59].e]).toEqual([2, 1, 4]);
  });

  it.each([
    ["ar", [62, 63], [5, 1]],
    ["certs", [49], [1]],
    ["sod", [66], [1]],
  ] as [string, number[], number[]][])("%s fills in its assumed quantities", (flag, rows, qty) => {
    const e = calculate(make([{}, { [flag]: true }]));
    expect(rows.map((r) => e.lines[r].e)).toEqual(qty);
  });

  it("an entered Questionnaire value replaces the assumption", () => {
    const p = make([{}, { lcm: true }]);
    p.inputs[54] = 0;
    expect(calculate(p).lines[54].e).toBe(0);
  });
});

describe("authoritative source with more than one identity profile", () => {
  const make = (profiles: number | undefined, lcm: boolean, qty = 1) => {
    const p = newProject();
    p.assumeDefaults = true;
    p.region = "AU";
    p.migration = false;
    p.apps = [
      newApp({ name: "HR", type: "Workday", auth: true, qty, profiles }),
      newApp({ name: "Directory", type: "Microsoft Entra ID", write: "Auto", lcm }),
    ];
    return calculate(p);
  };

  it("adds nothing for one profile, or when the option is off", () => {
    const base = make(undefined, true);
    expect(base.lines[99]).toBeUndefined();
    expect(make(1, true).totalCost).toBe(base.totalCost);
  });

  it("each extra profile adds profile hours and lifecycle events when lifecycle management is in scope", () => {
    const base = make(undefined, true);
    const two = make(2, true);
    const three = make(3, true);
    expect([two.lines[99].e, two.lines[99].h, two.lines[99].i]).toEqual([1, 8, 8]);
    expect(two.lines[53].e).toBe(base.lines[53].e + 2);
    expect(three.lines[99].e).toBe(2);
    expect(three.lines[53].e).toBe(base.lines[53].e + 4);
    expect(three.totalCost).toBeGreaterThan(two.totalCost);
    expect(two.totalCost).toBeGreaterThan(base.totalCost);
  });

  it("each extra profile adds an identity attribute mapping set", () => {
    const base = make(undefined, true);
    expect(make(2, true).lines[54].e).toBe(base.lines[54].e + 1);
    expect(make(3, true).lines[54].e).toBe(base.lines[54].e + 2);
    expect(make(3, false).lines[54].e).toBe(base.lines[54].e === 0 ? 0 : make(undefined, false).lines[54].e);
  });

  it("the assumptions show the lifecycle events and mapping sets including the extra profiles", () => {
    const e = make(2, true);
    const row = (id: string) => e.assumptions.find((a) => a.id === id)!.text;
    expect(row("row-53")).toMatch(/Lifecycle events: 4 .*plus 2 for 1 extra identity profile/);
    expect(row("row-54")).toMatch(/Identity attribute mapping sets: 2 .*plus 1 for 1 extra identity profile/);
    const adj = (id: string) => e.adjustable.find((a) => a.id === id)!;
    expect([adj("row-53").value, adj("row-53").offset, adj("row-53").min, adj("row-53").base]).toEqual([4, 2, 2, 4]);
    expect([adj("row-54").value, adj("row-54").offset, adj("row-54").base]).toEqual([2, 1, 2]);
    expect(adj("row-53").changed).toBe(false);
  });

  it("an edited value in the assumptions still keeps the profile additions on top", () => {
    const p = newProject();
    p.assumeDefaults = true;
    p.region = "AU";
    p.migration = false;
    p.apps = [newApp({ name: "HR", type: "Workday", auth: true, profiles: 2 }), newApp({ name: "Directory", type: "Microsoft Entra ID", write: "Auto", lcm: true })];
    p.inputs[53] = 5;
    const e = calculate(p);
    expect(e.lines[53].e).toBe(7);
    const adj = e.adjustable.find((a) => a.id === "row-53")!;
    expect([adj.value, adj.changed]).toEqual([7, true]);
  });

  it("adds only the profile hours when lifecycle management is not selected", () => {
    const base = make(undefined, false);
    const two = make(2, false);
    expect(two.lines[99].i).toBe(8);
    expect(two.lines[53].e).toBe(base.lines[53].e);
  });

  it("counts profiles per source, so two sources of two profiles each add two", () => {
    expect(make(2, false, 2).lines[99].e).toBe(2);
  });

  it("foundation component and Source Onboarding include the profile hours, so components still sum to the total", () => {
    const e = make(3, true);
    const base = make(undefined, true);
    expect(e.components[0].hours - base.components[0].hours).toBe(16);
    expect(e.features.find((f) => f.label.startsWith("Source Onboarding"))!.hours - base.features.find((f) => f.label.startsWith("Source Onboarding"))!.hours).toBe(16);
    expect(e.assumptions.some((a) => a.id === "profiles")).toBe(true);
  });
});
