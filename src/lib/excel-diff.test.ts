import { describe, expect, it } from "vitest";
import random from "./__fixtures__/excel-diff.json";
import toggles from "./__fixtures__/excel-diff-toggles.json";
import { DEFAULT_PARAMS, newApp, newProject } from "./defaults";
import { calculate } from "./engine";
import { ROLE_KEYS, type Project, type RoleKey } from "./model";

function build(sc: any): Project {
  const p = newProject();
  p.assumeDefaults = false;
  p.migration = sc.migration;
  p.clientPm = sc.clientPm;
  p.contingency = sc.contingency;
  p.apps = sc.apps.map((a: any) => newApp({ ...a, type: a.type.replace(/\u00a0/g, " "), write: a.write || "NA", blankLookup: false }));
  p.inputs = Object.fromEntries(Object.entries(sc.inputs).map(([k, v]) => [Number(k), v as number]));
  p.overrides = Object.fromEntries(Object.entries(sc.overrides).map(([k, v]) => [Number(k), v as number]));
  const x = sc.params;
  p.params = {
    ...DEFAULT_PARAMS,
    pace: x.pace === "Fast" ? "fast" : "medium",
    pmWithClient: x.pmWithClient,
    pmNoClient: x.pmNoClient,
    pmOverride: null,
    leadHours: x.leadHours,
    testingPct: x.testingPct * 100,
    overheadPct: x.overheadPct * 100,
    saCount: x.saCount,
    impCount: x.impCount,
    extraPmWeeks: x.extraPmWeeks,
    daHoursPerWeek: x.daHoursPerWeek,
    weekend: x.weekend,
    paceSaFast: x.paceSaFast,
    paceSaMed: x.paceSaMed,
    paceImpFast: x.paceImpFast,
    paceImpMed: x.paceImpMed,
    blended: x.blended,
    migrationRate: x.migrationRate,
    roleRates: {},
  };
  return p;
}

const mismatches: string[] = [];

// Fixtures were produced by writing each scope into the Estimation Worksheet 4.2, recalculating every formula
// (LibreOffice) and reading Step 2 / Step 3 back. "random" mixes apps, flags, quantities, inputs and parameters;
// "toggles" adds or removes one flag, write type, quantity or questionnaire input at a time.
function eq(i: number, what: string, got: unknown, want: unknown) {
  const w = typeof want === "number" ? want : Number(want);
  if (typeof got === "number" && Math.abs(got - w) < 1e-6) return;
  mismatches.push(`#${i} ${what}: engine=${got} workbook=${want}`);
}

describe.each([
  ["random scopes", random],
  ["single toggles", toggles],
] as [string, any[]][])("workbook differential: $0", (_name, cases) => {
  cases.forEach(({ sc, ex }, i) => {
    // Fast pace deliberately differs from the workbook: it adds implementers at medium hours each
    // instead of raising each person's weekly hours. Medium scenarios still match cell for cell.
    it.skipIf(sc.params.pace === "Fast")(`scenario ${i}: ${sc.apps.length} apps, ${sc.migration ? "migration" : "standard"}`, () => {
      const before = mismatches.length;
      const est = calculate(build(sc));
      for (const [row, e] of Object.entries<any>(ex.E)) {
        if (Number(row) === 98 || e === "") continue;
        eq(i, `E${row}`, est.lines[Number(row)].e, e);
      }
      for (const [row, v] of Object.entries<any>(ex.I)) {
        if (v === "") continue;
        eq(i, `I${row}`, est.lines[Number(row)].i, v);
      }
      eq(i, "C2", est.implHours, ex.C2);
      eq(i, "C11", est.techHours, ex.C11);
      eq(i, "C12", est.hoursPerWeek, ex.C12);
      eq(i, "weeks", est.weeks, ex.weeks);
      eq(i, "totalHours", est.totalHours, ex.totalHours);
      eq(i, "totalCost", est.totalCost, ex.totalCost);
      eq(i, "perDay", est.perDay, ex.perDay);
      for (const k of ROLE_KEYS as RoleKey[]) {
        const r = est.roles.find((x) => x.key === k)!;
        eq(i, `role ${k} hours`, r.hours, ex.roles[k].hours);
        eq(i, `role ${k} rate`, r.rate, ex.roles[k].rate);
        eq(i, `role ${k} cost`, r.cost, ex.roles[k].cost);
      }
      est.components.forEach((c, n) => eq(i, `component ${31 + n}`, c.hours, ex.components[31 + n]));
      est.features.forEach((f, n) => {
        eq(i, `feature ${59 + n} hours`, f.hours, ex.features[59 + n]);
        eq(i, `feature ${59 + n} weeks`, f.weeks, ex.featureWeeks[59 + n]);
      });
      eq(i, "uat", est.uatHours, ex.uat);
      eq(i, "deploy", est.deployHours, ex.deploy);
      if (ex.score !== "#N/A") eq(i, "score", est.phase0.score, ex.score);
      expect(mismatches.slice(before)).toEqual([]);
    });
  });
});
