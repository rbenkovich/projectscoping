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
