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

describe("an option on one application only adds that application's scope", () => {
  const make = (n: number, flags: Record<string, boolean>[]) => {
    const p = newProject();
    p.assumeDefaults = true;
    p.region = "AU";
    p.migration = false;
    p.apps = Array.from({ length: n }, (_, i) =>
      newApp({ name: `App ${i}`, type: "Microsoft Entra ID", write: "Auto", auth: i === 0, ...(flags[i] ?? {}) }),
    );
    return p;
  };
  const projectWide = [49, 53, 54, 59, 62, 63, 66];

  it.each(["lcm", "certs", "pwd", "ar", "sod"])("%s adds no project-wide quantities and no hours to other lines", (flag) => {
    const off = calculate(make(4, []));
    const on = calculate(make(4, [{}, { [flag]: true }]));
    for (const row of projectWide) expect(on.lines[row].e).toBe(0);
    const changed = Object.keys(on.lines).map(Number).filter((r) => r !== 98 && on.lines[r].i !== off.lines[r].i);
    expect(changed.length).toBeGreaterThan(0);
    expect(on.lines[8].i).toBe(off.lines[8].i);
  });

  it("a worksheet quantity entered in the Questionnaire is what adds lifecycle events", () => {
    const p = make(4, [{}, { lcm: true }]);
    p.inputs[53] = 3;
    const e = calculate(p);
    expect(e.lines[53].e).toBe(3);
    expect(e.lines[53].i).toBe(3 * 6);
  });
});
