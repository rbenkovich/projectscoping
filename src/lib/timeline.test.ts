import { partnerSummary } from "./partner";
import { describe, expect, it } from "vitest";
import { calculate } from "./engine";
import { newApp, newProject } from "./defaults";
import { buildTimeline, editTimelineItem, releaseSummary, weekDate } from "./timeline";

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

  it("never leaves an empty week gap between build and UAT/go-live on long or sparse-feature timelines", () => {
    const checkNoGaps = (p: ReturnType<typeof newProject>) => {
      const e = calculate(p);
      const t = buildTimeline(p, e);
      const delivery = t.items.filter((i) => i.id !== "pm");
      for (let w = 1; w <= t.weeks; w++) {
        const covered = delivery.some((i) => w >= i.start && w <= i.start + i.weeks - 1);
        expect(covered, `week ${w} of ${t.weeks} has no delivery bar`).toBe(true);
      }
    };

    // Large 11-app project with provisioning + certifications only (~50+ weeks)
    const large = scoped(0, 11);
    large.assumeDefaults = true;
    large.apps[1].lcm = true;
    large.apps[1].ar = false;
    large.apps[1].certs = true;
    checkNoGaps(large);

    // With design weeks and multiple releases
    for (const d of [0, 3]) {
      for (const rel of [0, 1, 2, 3]) {
        const p = scoped(d, 10);
        p.assumeDefaults = true;
        p.inputs[88] = rel;
        checkNoGaps(p);
      }
    }

    // Foundation-only scope (no extra features beyond source onboarding)
    const foundOnly = newProject();
    foundOnly.migration = false;
    foundOnly.clientPm = true;
    foundOnly.params.pace = "medium";
    foundOnly.apps = [
      newApp({ name: "HR", type: "Workday", auth: true, qty: 1 }),
      newApp({ name: "App", type: "Web Services/REST/SaaS Connectivity", qty: 10 }),
    ];
    checkNoGaps(foundOnly);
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
    expect(item().value).toBe(2);
    expect(item().text).toContain("Lifecycle events: 2");
    const hoursBefore = e.lines[53].i;
    p.inputs[53] = 5;
    e = calculate(p);
    expect(item().value).toBe(5);
    expect(item().text).toContain("5 (adjusted from 2");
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

  it("gives each go-live its own UAT, go-live and support bars, in order", () => {
    const { tl } = withReleases(3);
    expect(tl.goLives).toBe(3);
    const get = (id: string) => tl.items.find((i) => i.id === id)!;
    const fin = (i: { start: number; weeks: number }) => i.start + i.weeks - 1;
    for (let r = 1; r <= 3; r++) {
      const sfx = r === 1 ? "" : `-${r}`;
      const uat = get(`uat${sfx}`);
      const gl = get(`golive${sfx}`);
      const soft = get(`soft${sfx}`);
      const hyper = get(`hyper${sfx}`);
      expect(uat.label).toBe(`Release ${r}: user acceptance testing`);
      expect(gl.label).toBe(`Release ${r}: go-live`);
      expect(gl.weeks).toBe(1);
      expect(gl.start).toBe(fin(uat) + 1);
      expect(soft.start).toBe(gl.start + 1);
      expect(hyper.start).toBe(fin(soft) + 1);
      if (r > 1) expect(uat.start).toBeGreaterThan(get(r === 2 ? "golive" : `golive-${r - 1}`).start);
    }
    expect(tl.milestones.filter((m) => m.label.startsWith("Go-live")).map((m) => m.label)).toEqual(["Go-live", "Go-live 2", "Go-live 3"]);
    expect(tl.milestones.find((m) => m.label === "Go-live 3")!.week).toBe(get("golive-3").start);
    expect(tl.weeks).toBeGreaterThanOrEqual(fin(get("hyper-3")));
  });

  it("staggers releases through the build so the plan keeps the estimated length", () => {
    const { est, tl: three } = withReleases(3);
    expect(three.weeks).toBe(est.weeks);
    const g = (id: string) => three.items.find((i) => i.id === id)!.start;
    expect(g("golive")).toBeLessThan(g("golive-2"));
    expect(g("golive-2")).toBeLessThan(g("golive-3"));
  });

  it("splits testing and go-live hours across the releases without losing any", () => {
    const { est, tl } = withReleases(3);
    const sum = (prefix: string) => tl.items.filter((i) => i.id === prefix || i.id.startsWith(`${prefix}-`)).reduce((s, i) => s + i.hours, 0);
    expect(sum("uat")).toBe(est.testingHours);
    expect(sum("golive")).toBe(est.lines[88].i);
    expect(sum("soft")).toBe(est.lines[87].i);
    expect(sum("hyper")).toBe(est.lines[89].i);
  });

  it("documents describe each release", () => {
    const { tl } = withReleases(2);
    const lines = releaseSummary(tl);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^Release 1 of 2: testing in week.*, then go-live in week \d+, then support in weeks \d+ to \d+$/);
    expect(lines[1]).toMatch(/^Release 2 of 2:/);
  });

  it("dragging a later go-live moves its milestone", () => {
    const p = scoped();
    p.assumeDefaults = true;
    p.inputs[88] = 2;
    const est = calculate(p);
    const base = buildTimeline(p, est);
    const g2 = base.items.find((i) => i.id === "golive-2")!;
    const moved = buildTimeline(editTimelineItem(p, "golive-2", { start: g2.start + 2 }), est);
    expect(moved.milestones.find((m) => m.label === "Go-live 2")!.week).toBe(g2.start + 2);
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
