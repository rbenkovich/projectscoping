import { partnerSummary } from "./partner";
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

describe("timeline edits", () => {
  it("moves, renames, hides and adds bars, and resets to the default", async () => {
    const { addTimelineBar, defaultTimeline, editTimelineItem, hasTimelineEdits, resetTimeline } = await import("./timeline");
    const p = scoped();
    const e = calculate(p);
    const base = defaultTimeline(p, e);
    const uat = base.items.find((i) => i.id === "uat")!;

    let q = editTimelineItem(p, "uat", { start: uat.start + 2, label: "Customer testing" });
    q = editTimelineItem(q, "kickoff", { hidden: true });
    q = addTimelineBar(q, { id: "custom-1", label: "Training", track: "support", start: 3, weeks: 2 });
    const t = buildTimeline(q, e);
    const moved = t.items.find((i) => i.id === "uat")!;
    expect(moved.start).toBe(uat.start + 2);
    expect(moved.label).toBe("Customer testing");
    expect(t.items.find((i) => i.id === "kickoff")).toBeUndefined();
    expect(t.items.find((i) => i.id === "custom-1")?.weeks).toBe(2);
    expect(t.weeks).toBeGreaterThanOrEqual(base.weeks);
    expect(t.items.find((i) => i.id === "pm")!.weeks).toBe(t.weeks);
    expect(hasTimelineEdits(q)).toBe(true);

    const r = resetTimeline(q);
    expect(hasTimelineEdits(r)).toBe(false);
    expect(buildTimeline(r, e)).toEqual(base);
  });

  it("extends the project when a bar is moved past the end", async () => {
    const { editTimelineItem } = await import("./timeline");
    const p = scoped();
    const e = calculate(p);
    const base = buildTimeline(p, e);
    const q = editTimelineItem(p, "uat", { start: base.weeks + 3, weeks: 2 });
    expect(buildTimeline(q, e).weeks).toBe(base.weeks + 4);
  });
});

describe("third tenant", () => {
  it("adds 80 hours as its own line and an assumption when answered yes", () => {
    const p = scoped();
    p.inputs[88] = 1;
    const base = calculate(p);
    p.thirdTenant = true;
    const e = calculate(p);
    expect(e.lines[88].e).toBe(base.lines[88].e);
    const ten = e.roles.find((r) => r.key === "ten");
    expect(ten?.hours).toBe(80);
    expect(e.totalHours).toBe(base.totalHours + 80);
    expect(e.totalCost).toBeCloseTo(base.totalCost + 80 * (ten?.rate ?? 0));
    expect(e.assumptions.some((a) => a.id === "third-tenant")).toBe(true);
    p.thirdTenant = false;
    expect(calculate(p).totalHours).toBe(base.totalHours);
  });
});

describe("authentication source, expenses and partner", () => {
  it("adds exactly 8 implementer hours, with no contingency, testing or overhead on top", () => {
    const p = scoped();
    p.contingency = 0.3;
    const base = calculate(p);
    const rate = (e: ReturnType<typeof calculate>, k: string) => e.roles.find((r) => r.key === k)!;
    p.authSourceName = "Okta";
    const e = calculate(p);
    expect(e.lines[97].i).toBe(8);
    expect(e.totalHours - base.totalHours).toBe(8);
    expect(rate(e, "imp").hours - rate(base, "imp").hours).toBe(8);
    expect(rate(e, "sa").hours).toBe(rate(base, "sa").hours);
    expect(rate(e, "pl").hours).toBe(rate(base, "pl").hours);
    expect(e.weeks).toBe(base.weeks);
    expect(e.implHours).toBe(base.implHours);
    expect(e.totalCost - base.totalCost).toBeCloseTo(8 * rate(e, "imp").rate, 5);
    p.authSourceName = null;
    expect(calculate(p).totalHours).toBe(base.totalHours);
  });

  it("adds an expenses amount to the total without marking it up in the fixed price", () => {
    const p = scoped();
    const base = calculate(p);
    p.params.expensesAmount = 2000;
    const e = calculate(p);
    expect(e.otherExpenses).toBe(2000);
    expect(e.totalCost).toBe(base.totalCost + 2000);
    expect(e.ffp.cost).toBeCloseTo(base.ffp.cost + 2000);
  });

  it("splits partner work into cost and a SailPoint margin", () => {
    const p = scoped();
    p.partner = { on: true, roles: ["pm", "arch"], margin: 30 };
    const e = calculate(p);
    const s = partnerSummary(p, e)!;
    const pl = e.roles.find((r) => r.key === "pl")!.cost;
    const sa = e.roles.filter((r) => r.key === "sa" || r.key === "asa").reduce((n, r) => n + r.cost, 0);
    expect(s.atCustomerRates).toBe(pl + sa);
    expect(s.margin + s.partnerCost).toBe(s.atCustomerRates);
    expect(s.margin).toBe(Math.round((pl + sa) * 0.3));
    expect(partnerSummary({ ...p, partner: { on: false, roles: ["pm"], margin: 30 } }, e)).toBeNull();
  });
});

describe("authoritative source", () => {
  it("is required before the scope is ready", () => {
    const p = scoped();
    expect(calculate(p).gaps.some((g) => g.id === "apps-auth")).toBe(false);
    p.apps.forEach((a) => (a.auth = false));
    const e = calculate(p);
    expect(e.gaps.some((g) => g.id === "apps-auth" && g.step === "apps")).toBe(true);
    expect(e.ready).toBe(false);
    p.apps[0].auth = true;
    p.apps[0].qty = 0;
    expect(calculate(p).gaps.some((g) => g.id === "apps-auth")).toBe(true);
    p.apps[0].qty = 1;
    expect(calculate(p).gaps.some((g) => g.id === "apps-auth")).toBe(false);
  });
});

describe("editable hours per unit", () => {
  it("flows an edited per-unit value through every total and can be reset", () => {
    const p = scoped();
    p.inputs[53] = 2;
    const base = calculate(p);
    const row = 53;
    const baseH = base.lines[row].h;
    expect(base.lines[row].e).toBe(2);
    p.hourOverrides = { [row]: baseH + 10 };
    const e = calculate(p);
    expect(e.lines[row].hEdited).toBe(true);
    expect(e.lines[row].i - base.lines[row].i).toBe(20);
    expect(e.implHours).toBe(base.implHours + 20 + (e.lines[98].i - base.lines[98].i));
    expect(e.totalHours).toBeGreaterThan(base.totalHours);
    expect(e.totalCost).toBeGreaterThan(base.totalCost);
    expect(e.warnings.some((w) => w.id === "hours-edited")).toBe(true);
    p.hourOverrides = { [row]: baseH };
    const same = calculate(p);
    expect(same.lines[row].hEdited).toBe(false);
    expect(same.totalHours).toBe(base.totalHours);
    p.hourOverrides = { [row]: 0 };
    expect(calculate(p).lines[row].i).toBe(0);
  });
});

describe("adjustable assumptions", () => {
  it("lists every assumed line with its value and updates the text when it changes", () => {
    const p = scoped();
    p.assumeDefaults = true;
    p.apps[0].lcm = true;
    p.apps[0].write = "Auto";
    let e = calculate(p);
    const item = () => e.adjustable.find((a) => a.id === "row-53")!;
    expect(item().value).toBe(0);
    expect(item().text).toContain("none");
    const hoursBefore = e.lines[53].i;
    p.inputs[53] = 5;
    e = calculate(p);
    expect(item().value).toBe(5);
    expect(item().text).toContain("5 (entered in the Questionnaire");
    expect(e.assumptions.find((a) => a.id === "row-53")?.text).toBe("Lifecycle events: 5.");
    expect(e.lines[53].i).toBeGreaterThan(hoursBefore);
    p.inputs[53] = 0;
    e = calculate(p);
    expect(item().value).toBe(0);
    expect(item().text).toContain("none");
    expect(e.assumptions.some((a) => a.id === "row-53")).toBe(false);
    expect(e.adjustable.map((a) => a.id)).toEqual(expect.arrayContaining(["sa", "imp", "pm", "contingency", "testing", "overhead", "rate", "third-tenant"]));
    p.contingency = 0.3;
    expect(calculate(p).adjustable.find((a) => a.id === "contingency")?.text).toBe("30% contingency.");
  });
});

describe("changed assumptions", () => {
  it("flags only the assumptions that differ from the recommended value", () => {
    const p = scoped();
    p.assumeDefaults = true;
    const none = calculate(p).adjustable.filter((a) => a.changed);
    expect(none).toEqual([]);
    p.contingency = 0.3;
    p.params.testingPct = 15;
    p.thirdTenant = true;
    const e = calculate(p);
    const changed = e.adjustable.filter((a) => a.changed).map((a) => a.id).sort();
    expect(changed).toEqual(["contingency", "testing", "third-tenant"]);
    expect(e.adjustable.find((a) => a.id === "contingency")?.base).toBe(20);
    p.contingency = 0.2;
    expect(calculate(p).adjustable.find((a) => a.id === "contingency")?.changed).toBe(false);
  });

  it("flags an adjusted worksheet line against its recommended quantity", () => {
    const p = scoped();
    p.assumeDefaults = true;
    const row = calculate(p).adjustable.find((a) => a.id.startsWith("row-"));
    if (!row) return;
    p.inputs[Number(row.id.slice(4))] = (row.base ?? 0) + 2;
    expect(calculate(p).adjustable.find((a) => a.id === row.id)?.changed).toBe(true);
  });
});

describe("go-live releases", () => {
  const withReleases = (n: number) => {
    const p = scoped();
    p.assumeDefaults = true;
    p.inputs[88] = n;
    const est = calculate(p);
    return { est, tl: buildTimeline(p, est) };
  };

  it("shows one go-live by default", () => {
    const { tl } = withReleases(1);
    expect(tl.goLives).toBe(1);
    const g = tl.items.find((i) => i.id === "golive")!;
    expect(g.label).toBe("Go-live");
    expect(g.weeks).toBe(1);
    expect(tl.milestones.some((m) => m.label === "Final go-live")).toBe(false);
  });

  it("shows the number of selected go-lives on the bar, the milestones and the count", () => {
    const { tl } = withReleases(3);
    expect(tl.goLives).toBe(3);
    const g = tl.items.find((i) => i.id === "golive")!;
    expect(g.label).toBe("Go-live (3 releases)");
    expect(g.weeks).toBe(3);
    const first = tl.milestones.find((m) => m.label === "Go-live")!;
    const last = tl.milestones.find((m) => m.label === "Final go-live")!;
    expect(first.week).toBe(g.start);
    expect(last.week).toBe(g.start + 2);
  });

  it("support starts after the last go-live and the plan still fits the weeks", () => {
    const { tl } = withReleases(4);
    const g = tl.items.find((i) => i.id === "golive")!;
    const soft = tl.items.find((i) => i.id === "soft");
    if (soft) expect(soft.start).toBe(g.start + g.weeks);
    expect(tl.weeks).toBeGreaterThanOrEqual(g.start + g.weeks - 1);
  });

  it("reports no go-lives when none are selected and there is no support", () => {
    const p = scoped();
    p.assumeDefaults = false;
    p.inputs[87] = 0;
    p.inputs[88] = 0;
    p.inputs[89] = 0;
    const tl = buildTimeline(p, calculate(p));
    expect(tl.goLives).toBe(0);
  });
});
