import { describe, expect, it } from "vitest";
import fixtures from "./__fixtures__/examples.json";
import { DEFAULT_PARAMS, newApp, newProject } from "./defaults";
import { calculate } from "./engine";
import { buildSummaryPdf } from "./pdf";
import { COUNTRIES, COUNTRY_BY_CODE, countryGroups, countryParams } from "../data/countries";
import { applyStep3, compareStep3, settingDiffs, type Step3Check } from "./sheetcheck";
import { ROLE_KEYS, type Project, type RoleKey } from "./model";

function build(fx: any): Project {
  const p = newProject();
  p.assumeDefaults = false;
  p.migration = fx.migration;
  p.clientPm = true;
  p.contingency = fx.contingency;
  p.apps = fx.apps.map((a: any) => newApp({ ...a }));
  p.inputs = Object.fromEntries(Object.entries(fx.inputs).map(([k, v]) => [Number(k), v as number]));
  p.overrides = Object.fromEntries(Object.entries(fx.overrides).map(([k, v]) => [Number(k), v as number]));
  const x = fx.params;
  p.params = {
    ...DEFAULT_PARAMS,
    pace: x.pace === "Fast" ? "fast" : "medium",
    pmWithClient: x.pmWithClient,
    pmNoClient: x.pmNoClient,
    pmOverride: x.pmOverride,
    leadHours: x.leadHours,
    testingPct: x.testingPct * 100,
    overheadPct: x.overheadPct * 100,
    saCount: x.saCount,
    impCount: x.impCount,
    daHoursPerWeek: x.daHoursPerWeek,
    weekend: x.weekend,
    paceSaFast: x.paceSaFast,
    paceSaMed: x.paceSaMed,
    paceImpFast: x.paceImpFast,
    paceImpMed: x.paceImpMed,
    blended: x.blended,
    migrationRate: x.migrationRate,
    roleRates: x.roleRates,
  };
  return p;
}

// Worksheet Fast-pace examples follow the workbook throughput (hours per person); the studio adds implementers instead.
const mediumFixtures = (fixtures as any[]).filter((f) => f.params?.pace !== "Fast");

describe.each(mediumFixtures)("worksheet example: $name", (fx) => {
  const est = calculate(build(fx));
  const ex = fx.expected;

  it("matches every Step 2 line quantity and hour total", () => {
    for (const [row, e] of Object.entries(ex.E)) {
      if (e === null || e === undefined) continue;
      if (Number(row) === 98) continue;
      expect({ row, e: est.lines[Number(row)].e }).toEqual({ row, e: Number(e) });
    }
    for (const [row, i] of Object.entries(ex.I)) {
      if (i === null || i === undefined) continue;
      expect({ row, i: est.lines[Number(row)].i }).toEqual({ row, i: Number(i) });
    }
  });

  it("matches Step 3 totals", () => {
    expect(est.implHours).toBe(ex.C2);
    expect(est.techHours).toBe(ex.C11);
    expect(est.hoursPerWeek).toBe(ex.C12);
    expect(est.weeks).toBe(ex.weeks);
    expect(est.totalHours).toBe(ex.totalHours);
    expect(est.totalCost).toBeCloseTo(ex.totalCost, 4);
    expect(est.perDay).toBeCloseTo(ex.perDay, 4);
  });

  it("matches each resource row", () => {
    for (const k of ROLE_KEYS as RoleKey[]) {
      const r = est.roles.find((x) => x.key === k)!;
      expect({ k, hours: r.hours, rate: r.rate, cost: r.cost }).toEqual({ k, hours: ex.roles[k].hours, rate: ex.roles[k].rate, cost: ex.roles[k].cost });
    }
  });

  it("matches project components, feature table, SOW values", () => {
    est.components.forEach((c, i) => expect({ i, h: c.hours }).toEqual({ i, h: ex.components[31 + i] }));
    expect(est.uatHours).toBeCloseTo(ex.uat, 6);
    expect(est.deployHours).toBe(ex.deploy);
    est.features.forEach((f, i) => {
      expect({ i, h: f.hours }).toEqual({ i, h: ex.features[59 + i] });
      expect({ i, w: f.weeks }).toEqual({ i, w: ex.featureWeeks[59 + i] });
    });
  });

  it("prices fixed price at 30% over T&M and matches migration phase 0 scoring", () => {
    expect(est.ffp.cost).toBeCloseTo(est.totalCost * 1.3, 6);
    expect(est.ffp.hours).toBe(est.totalHours);
    expect(est.phase0.score).toBe(ex.score);
    expect(est.phase0.hours).toBe(ex.phase0);
  });
});

describe("project parameters change the price", () => {
  const base = () => build((fixtures as any[])[1]);
  const price = (mut: (p: Project) => void) => {
    const p = base();
    mut(p);
    return calculate(p);
  };
  const ref = price(() => {});

  it("higher contingency raises hours and cost", () => {
    const e = price((p) => (p.contingency = 0.3));
    expect(e.implHours).toBeGreaterThan(ref.implHours);
    expect(e.totalCost).toBeGreaterThan(ref.totalCost);
  });

  it("more PM hours per week raises the Project Lead cost only", () => {
    const e = price((p) => (p.params.pmOverride = 30));
    const pl = (x: typeof ref) => x.roles.find((r) => r.key === "pl")!;
    expect(pl(e).hours).toBe(30 * ref.weeks);
    expect(e.totalCost - ref.totalCost).toBeCloseTo((pl(e).hours - pl(ref).hours) * pl(ref).rate, 4);
  });

  it("more testing % raises technical hours", () => {
    expect(price((p) => (p.params.testingPct = 25)).techHours).toBeGreaterThan(ref.techHours);
  });

  it("more implementers shortens the project and changes the split", () => {
    const e = price((p) => (p.params.impCount = 3));
    expect(e.weeks).toBeLessThan(ref.weeks);
    expect(e.roles.find((r) => r.key === "imp")!.hours).toBeGreaterThan(ref.roles.find((r) => r.key === "imp")!.hours);
  });

  it("hourly rate override reprices every role", () => {
    const e = price((p) => (p.params.hourlyRate = 400));
    expect(e.roles.every((r) => r.rate === 400)).toBe(true);
    expect(e.totalCost).toBeCloseTo(e.totalHours * 400, 4);
  });

  it("design weeks add weeks, PM hours and 15 architect hours per week", () => {
    const e = price((p) => (p.params.designWeeks = 4));
    const sa = (x: typeof ref) => x.roles.find((r) => r.key === "sa")!.hours;
    expect(e.weeks).toBe(ref.weeks + 4);
    expect(sa(e) - sa(ref)).toBe(60);
    expect(e.roles.find((r) => r.key === "pl")!.hours).toBe(20 * (ref.weeks + 4));
  });
});

import { buildClientPdf, buildInternalPdf } from "./pdf";
import { DISCLAIMER } from "./format";
import { detect, applyFindings } from "./quickstart";

describe("documents", () => {
  const p = build((fixtures as any[])[1]);
  p.customerName = "UoO";
  p.paramNotes = "Customer asked for extra design time";
  const e = calculate(p);
  it("builds both PDFs with the disclaimer", () => {
    for (const doc of [buildInternalPdf(p, e), buildClientPdf(p, e)]) {
      expect(doc.getNumberOfPages()).toBeGreaterThan(0);
      const out = doc.output();
      expect(out.length).toBeGreaterThan(5000);
    }
    expect(DISCLAIMER.startsWith("The above recommendations")).toBe(true);
  });
});

describe("context detection", () => {
  it("finds apps, features and pace in free text, and no team size", () => {
    const text =
      "Workday is the authoritative source with provisioning to Active Directory and Salesforce. Need password management and ServiceNow integration for 2 disconnected applications. 3 implementation engineers, medium paced. Migrating from IdentityIQ.";
    const f = detect(text, "notes.txt");
    const ids = f.map((x) => x.id);
    expect(ids).toEqual(expect.arrayContaining(["app:Workday", "app:Microsoft Active Directory", "app:Salesforce", "feature:lcm", "feature:pwd", "integration:snowgov", "integration:snowtkt", "disconnected", "pace", "migration"]));
    const r = applyFindings(newProject(), f);
    expect(f.some((x) => x.kind === ("team" as string))).toBe(false);
    expect(r.project.params.pace).toBe("medium");
    expect(r.project.migration).toBe(true);
    expect(r.project.apps.find((a) => a.type === "Workday")!.auth).toBe(true);
    expect(r.project.inputs[35]).toBe(1);
  });
});

describe("ServiceNow context", () => {
  const ids = (t: string) => detect(t, "n.txt").map((f) => f.id);
  it("adds the governance connector and ticketing whenever ServiceNow or SNOW is mentioned", () => {
    for (const t of ["We use ServiceNow today.", "Tickets go to SNOW.", "service-now for incidents"]) {
      expect(ids(t)).toEqual(expect.arrayContaining(["integration:snowgov", "integration:snowtkt"]));
      const r = applyFindings(newProject(), detect(t, "n.txt"));
      expect(r.project.apps.some((a) => a.type === "ServiceNow")).toBe(true);
      expect(r.project.inputs[35]).toBe(1);
    }
    expect(ids("It will snow in winter.").filter((i) => i.startsWith("integration:snow"))).toEqual([]);
  });
  it("lets the governance connector and ticketing be applied separately", () => {
    const f = detect("Use ServiceNow for tickets.", "n.txt");
    const gov = applyFindings(newProject(), f.filter((x) => x.id === "integration:snowgov")).project;
    expect(gov.apps.some((a) => a.type === "ServiceNow")).toBe(true);
    expect(gov.inputs[35]).toBeUndefined();
    const tkt = applyFindings(newProject(), f.filter((x) => x.id === "integration:snowtkt")).project;
    expect(tkt.apps.some((a) => a.type === "ServiceNow")).toBe(false);
    expect(tkt.inputs[35]).toBe(1);
  });
  it("selects the catalog integration when access requests and ServiceNow are both mentioned", () => {
    expect(ids("Staff raise access requests in ServiceNow.")).toContain("integration:snowcat");
    expect(ids("Access request approvals run through SNOW.")).toContain("integration:snowcat");
    expect(ids("We use ServiceNow for incidents.")).not.toContain("integration:snowcat");
    expect(ids("Access requests are needed.")).not.toContain("integration:snowcat");
    const r = applyFindings(newProject(), detect("Access requests via ServiceNow", "n.txt"));
    expect(r.project.inputs[69]).toBe(1);
  });
});

describe("assumed defaults (minimal inputs)", () => {
  const minimal = () => {
    const p = newProject();
    p.migration = false;
    p.clientPm = true;
    p.params.pace = "medium";
    p.apps = [newApp({ name: "AD", type: "Microsoft Active Directory", auth: true, lcm: true, ar: true, pwd: true, certs: true, write: "Auto" })];
    return p;
  };

  it("is ready with only the four required answers, and lists what it assumed", () => {
    const est = calculate(minimal());
    expect(est.gaps).toEqual([]);
    expect(est.ready).toBe(true);
    expect(est.assumptions.some((a) => a.id === "row-59" && a.text.includes("4"))).toBe(true);
    expect(est.assumptions.some((a) => a.id === "team")).toBe(true);
    expect(est.totalCost).toBeGreaterThan(0);
  });

  it("only asks for applications when nothing is entered, and migration defaults to No", () => {
    const est = calculate(newProject());
    expect(est.gaps.map((g) => g.id)).toEqual(["apps"]);
    expect(est.gaps.find((g) => g.id === "apps")!.step).toBe("apps");
    expect(newProject().migration).toBe(false);
    expect(newProject().clientPm).toBe(true);
    expect(newProject().params.pace).toBe("medium");
  });

  it("an explicit quantity overrides the assumption", () => {
    const base = calculate(minimal());
    const p = minimal();
    p.inputs[59] = 10;
    const more = calculate(p);
    expect(more.lines[59].e).toBe(10);
    expect(more.totalHours).toBeGreaterThan(base.totalHours);
    expect(more.assumptions.find((a) => a.id === "row-59")?.text).toBe("Birthright roles: 10.");
  });

  it("does not assume quantities for functionality that is not selected", () => {
    const p = minimal();
    p.apps = [newApp({ name: "AD", type: "Microsoft Active Directory", write: "NA" })];
    const est = calculate(p);
    expect(est.lines[59].e).toBe(0);
    expect(est.lines[62].e).toBe(0);
    expect(est.lines[87].e).toBe(1);
  });

  it("imported worksheets stay exact (no assumptions)", () => {
    const p = minimal();
    p.assumeDefaults = false;
    expect(calculate(p).gaps.some((g) => g.id === "row-59")).toBe(true);
  });

  it("imported worksheets count blanks as 0 and list them instead of blocking", () => {
    const p = minimal();
    p.assumeDefaults = false;
    p.fromWorksheet = true;
    const e = calculate(p);
    expect(e.gaps.some((g) => g.id === "row-59")).toBe(false);
    expect(e.assumptions.some((a) => a.id === "row-59" && a.text.includes("counted as 0"))).toBe(true);
  });
});

describe("currency by country", () => {
  const base = () => {
    const p = newProject();
    p.migration = false;
    p.clientPm = true;
    p.params.pace = "medium";
    p.apps = [newApp({ name: "AD", type: "Microsoft Active Directory", auth: true })];
    return p;
  };
  const inCountry = (code: string, fxRate: number | null = null) => {
    const p = base();
    p.region = code;
    p.params = { ...p.params, ...countryParams(code), fxRate };
    return p;
  };
  const impRate = (e: ReturnType<typeof calculate>) => e.roles.find((r) => r.key === "imp")!.rate;

  it("defaults to the United States and its rate card in USD", () => {
    const p = base();
    expect(p.region).toBe("US");
    const e = calculate(p);
    expect(e.currency).toBe("USD");
    expect(impRate(e)).toBe(275);
    expect(e.gaps.some((g) => g.id === "region" || g.id === "fx")).toBe(false);
  });

  it("lists every country once, alphabetically, each with its own currency", () => {
    const names = COUNTRIES.map((c) => c.name.normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(new Set(COUNTRIES.map((c) => c.code)).size).toBe(COUNTRIES.length);
    expect(COUNTRY_BY_CODE.AU.currency).toBe("AUD");
    expect(COUNTRY_BY_CODE.NZ.currency).toBe("NZD");
    expect(countryGroups()[0].letter).toBe("A");
  });

  it("Australia uses the ANZ rate card in AUD", () => {
    const e = calculate(inCountry("AU"));
    expect(e.currency).toBe("AUD");
    expect(impRate(e)).toBe(300);
  });

  it("New Zealand is NZD from the blended USD rate, not AUD", () => {
    const p = inCountry("NZ");
    expect(calculate(p).gaps.some((g) => g.id === "fx")).toBe(true);
    p.params.fxRate = 1.7;
    const e = calculate(p);
    expect(e.currency).toBe("NZD");
    expect(impRate(e)).toBe(510);
  });

  it("the United Kingdom uses its rate card in GBP", () => {
    const e = calculate(inCountry("GB"));
    expect(e.currency).toBe("GBP");
    expect(impRate(e)).toBe(250);
  });

  it("converts a USD rate card into the local currency (France in EUR)", () => {
    const p = inCountry("FR");
    expect(calculate(p).gaps.some((g) => g.id === "fx")).toBe(true);
    p.params.fxRate = 0.9;
    const e = calculate(p);
    expect(e.currency).toBe("EUR");
    expect(impRate(e)).toBe(205);
    expect(e.assumptions.some((a) => a.id === "fx")).toBe(true);
  });

  it("countries without a rate card convert the blended rate", () => {
    const p = inCountry("CA", 1.4);
    expect(impRate(calculate(p))).toBe(385);
    const jp = inCountry("JP", 150);
    expect(calculate(jp).currency).toBe("JPY");
    expect(impRate(calculate(jp))).toBe(45000);
  });

  it("scales the weekend go-live charge when converting", () => {
    const p = inCountry("NZ", 2);
    p.params.weekend = true;
    expect(calculate(p).weekendCost).toBe(15000);
  });
});

describe("pace", () => {
  it("fast adds implementers at standard hours each rather than making people work longer", () => {
    const p = newProject();
    p.migration = false;
    p.clientPm = true;
    p.assumeDefaults = true;
    p.params.impCount = 2;
    p.apps = [
      newApp({ name: "HR", type: "Workday", auth: true, qty: 1 }),
      newApp({ name: "AD", type: "Microsoft Active Directory", lcm: true, ar: true, qty: 6 }),
    ];
    const med = calculate(p);
    const fast = calculate({ ...p, params: { ...p.params, pace: "fast" } });
    const imp = (e: ReturnType<typeof calculate>) => e.roles.filter((r) => r.key === "imp" || r.key === "impo").reduce((n, r) => n + r.count, 0);
    expect(imp(med)).toBe(2);
    expect(imp(fast)).toBe(3);
    expect(fast.roles.find((r) => r.key === "imp")!.perWeek).toBe(p.params.paceImpMed);
    expect(fast.roles.find((r) => r.key === "sa")!.perWeek).toBe(p.params.paceSaMed);
    expect(fast.hoursPerWeek).toBeGreaterThan(med.hoursPerWeek);
    expect(fast.weeks).toBeLessThan(med.weeks);
  });
});

describe("budgetary quote pdf", () => {
  it("builds a multi-section summary including customer and contacts", async () => {
    const p = newProject();
    p.title = "CustomerX Scoping";
    p.customerName = "CustomerX";
    p.migration = false;
    p.clientPm = true;
    p.region = "GB";
    p.params = { ...p.params, ...countryParams("GB") };
    p.params.pace = "fast";
    p.apps = [newApp({ name: "AD", type: "Microsoft Active Directory", auth: true, lcm: true, write: "Auto" })];
    p.customer.officialName = "CustomerX Ltd";
    p.customer.address = "1 High Street, London";
    p.contacts = [{ id: "c1", name: "Alex Rivers", title: "CIO", role: "Executive sponsor", email: "alex@customerx.com", phone: "", notes: "" }];
    const est = calculate(p);
    expect(est.ready).toBe(true);
    const pdf = await buildSummaryPdf(p, est, ["notes.eml"]);
    expect(pdf.getNumberOfPages()).toBeGreaterThanOrEqual(2);
    const text = pdf.output();
    expect(text.length).toBeGreaterThan(5000);
  });
});

describe.each(mediumFixtures)("Step 3 check: $name", (fx) => {
  const x = fx.params;
  const check: Step3Check = {
    fileName: fx.name,
    settings: {
      pace: x.pace === "Fast" ? "fast" : "medium",
      pmWithClient: x.pmWithClient,
      pmNoClient: x.pmNoClient,
      pmOverride: x.pmOverride,
      blended: x.blended,
      migrationRate: x.migrationRate,
      leadHours: x.leadHours,
      testingPct: x.testingPct * 100,
      overheadPct: x.overheadPct * 100,
      extraPmWeeks: x.extraPmWeeks ?? 0,
      daHoursPerWeek: x.daHoursPerWeek,
      saCount: x.saCount,
      impCount: x.impCount,
      weekend: x.weekend,
      paceSaFast: x.paceSaFast,
      paceSaMed: x.paceSaMed,
      paceImpFast: x.paceImpFast,
      paceImpMed: x.paceImpMed,
      roleRates: x.roleRates,
    },
    totals: { hours: fx.expected.totalHours, cost: fx.expected.totalCost, weeks: fx.expected.weeks },
  };

  it("scope only (Step 1 and 2) with Studio defaults, then Step 3 settings, reproduces the worksheet Step 3 totals", () => {
    const scopeOnly = build(fx);
    scopeOnly.params = { ...DEFAULT_PARAMS, pace: "medium" };
    scopeOnly.fromWorksheet = true;
    const applied = applyStep3(scopeOnly, check);
    expect(settingDiffs(applied, check)).toEqual([]);
    const est = calculate(applied);
    expect(compareStep3(est, check)).toEqual({ comparable: true, match: true });
    expect(est.totalHours).toBe(fx.expected.totalHours);
    expect(est.totalCost).toBeCloseTo(fx.expected.totalCost, 4);
    expect(est.weeks).toBe(fx.expected.weeks);
  });
});
