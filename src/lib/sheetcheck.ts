import { DEFAULT_PARAMS } from "./defaults";
import { cell, numOrNull, type Grid } from "./xl";
import type { Estimate, Params, Project, RoleKey } from "./model";

const ROLES: RoleKey[] = ["lead", "pl", "sa", "asa", "imp"];

export interface Step3Settings {
  pace: Params["pace"];
  pmWithClient: number;
  pmNoClient: number;
  pmOverride: number | null;
  blended: number;
  migrationRate: number;
  leadHours: number;
  testingPct: number;
  overheadPct: number;
  extraPmWeeks: number;
  daHoursPerWeek: number;
  saCount: number;
  impCount: number;
  weekend: boolean;
  paceSaFast: number;
  paceSaMed: number;
  paceImpFast: number;
  paceImpMed: number;
  roleRates: Partial<Record<RoleKey, number>>;
}

export interface Step3Check {
  fileName: string;
  settings: Step3Settings;
  totals: { hours: number; cost: number; weeks: number } | null;
}

export function readStep3(s3: Grid, fileName: string, ctx: { clientPm: boolean; migration: boolean }): Step3Check {
  const g = (a: string) => cell(s3, a);
  const pace = String(g("C3") ?? "").toLowerCase();
  const pmWithClient = numOrNull(g("C4")) ?? DEFAULT_PARAMS.pmWithClient;
  const pmNoClient = numOrNull(g("C5")) ?? DEFAULT_PARAMS.pmNoClient;
  const blended = numOrNull(g("C6")) ?? DEFAULT_PARAMS.blended;
  const migrationRate = numOrNull(g("C7")) ?? DEFAULT_PARAMS.migrationRate;

  const f19 = numOrNull(g("F19"));
  const defaultPm = ctx.clientPm ? pmWithClient : pmNoClient;
  const blendedRate = ctx.migration ? migrationRate : blended;
  const roleRates: Step3Settings["roleRates"] = {};
  ROLES.forEach((k, i) => {
    const v = numOrNull(g(`I${18 + i}`));
    if (v !== null && v !== blendedRate) roleRates[k] = v;
  });

  const hours = numOrNull(g("H24"));
  const cost = numOrNull(g("J24"));
  const weeks = numOrNull(g("G24"));

  return {
    fileName,
    settings: {
      pace: pace === "fast" ? "fast" : pace === "medium" ? "medium" : null,
      pmWithClient,
      pmNoClient,
      pmOverride: f19 !== null && f19 !== defaultPm ? f19 : null,
      blended,
      migrationRate,
      leadHours: numOrNull(g("F18")) ?? numOrNull(g("C8")) ?? DEFAULT_PARAMS.leadHours,
      testingPct: (numOrNull(g("C9")) ?? 0.1) * 100,
      overheadPct: (numOrNull(g("C10")) ?? 0.05) * 100,
      extraPmWeeks: numOrNull(g("C14")) ?? 0,
      daHoursPerWeek: numOrNull(g("C15")) ?? DEFAULT_PARAMS.daHoursPerWeek,
      saCount: numOrNull(g("C20")) ?? 1,
      impCount: numOrNull(g("C22")) ?? 1,
      weekend: String(g("C23")).toLowerCase() === "yes",
      paceSaFast: numOrNull(g("C89")) ?? DEFAULT_PARAMS.paceSaFast,
      paceSaMed: numOrNull(g("D89")) ?? DEFAULT_PARAMS.paceSaMed,
      paceImpFast: numOrNull(g("C90")) ?? DEFAULT_PARAMS.paceImpFast,
      paceImpMed: numOrNull(g("D90")) ?? DEFAULT_PARAMS.paceImpMed,
      roleRates,
    },
    totals: hours !== null && cost !== null && weeks !== null ? { hours, cost, weeks } : null,
  };
}

export function applyStep3(p: Project, c: Step3Check): Project {
  const s = c.settings;
  return {
    ...p,
    region: "OTHER",
    params: {
      ...p.params,
      rateLocation: null,
      currency: "USD",
      fxRate: null,
      fxDate: null,
      hourlyRate: null,
      pace: s.pace ?? p.params.pace,
      pmWithClient: s.pmWithClient,
      pmNoClient: s.pmNoClient,
      pmOverride: s.pmOverride,
      blended: s.blended,
      migrationRate: s.migrationRate,
      leadHours: s.leadHours,
      testingPct: s.testingPct,
      overheadPct: s.overheadPct,
      extraPmWeeks: s.extraPmWeeks,
      daHoursPerWeek: s.daHoursPerWeek,
      saCount: s.saCount,
      impCount: s.impCount,
      weekend: s.weekend,
      paceSaFast: s.paceSaFast,
      paceSaMed: s.paceSaMed,
      paceImpFast: s.paceImpFast,
      paceImpMed: s.paceImpMed,
      roleRates: s.roleRates,
    },
  };
}

const paceName = (v: Params["pace"]) => (v === "fast" ? "Fast" : v === "medium" ? "Medium" : "not set");

export function settingDiffs(p: Project, c: Step3Check): string[] {
  const s = c.settings;
  const P = p.params;
  const out: string[] = [];
  const add = (label: string, sheet: string | number, studio: string | number, same: boolean) => {
    if (!same) out.push(`${label}: ${sheet} (Studio ${studio})`);
  };
  add("Pace", paceName(s.pace), paceName(P.pace), s.pace === P.pace || s.pace === null);
  add("Solution architects", s.saCount, P.saCount, s.saCount === P.saCount);
  add("Implementers", s.impCount, P.impCount, s.impCount === P.impCount);
  const pm = (x: { pmOverride: number | null; pmWithClient: number; pmNoClient: number }) => x.pmOverride ?? (p.clientPm === false ? x.pmNoClient : x.pmWithClient);
  add("PM hours per week", pm(s), pm(P), pm(s) === pm(P));
  add("Internal testing", `${s.testingPct}%`, `${P.testingPct}%`, s.testingPct === P.testingPct);
  add("Admin overhead", `${s.overheadPct}%`, `${P.overheadPct}%`, s.overheadPct === P.overheadPct);
  add("Extra PM weeks", s.extraPmWeeks, P.extraPmWeeks, s.extraPmWeeks === P.extraPmWeeks);
  add("Weekend go-live", s.weekend ? "Yes" : "No", P.weekend ? "Yes" : "No", s.weekend === P.weekend);
  const rate = (x: { blended: number; migrationRate: number }) => (p.migration ? x.migrationRate : x.blended);
  add("Hourly rate", rate(s), P.hourlyRate ?? rate(P), P.hourlyRate === null && rate(s) === rate(P));
  if (Object.keys(s.roleRates).length) add("Per-role rates", "set", Object.keys(P.roleRates).length ? "set" : "none", JSON.stringify(s.roleRates) === JSON.stringify(P.roleRates));
  return out;
}

export function compareStep3(est: Estimate, c: Step3Check): { comparable: boolean; match: boolean } {
  const t = c.totals;
  if (!t) return { comparable: false, match: false };
  const comparable = est.currency === "USD";
  const match = comparable && est.totalHours === t.hours && est.weeks === t.weeks && Math.abs(est.totalCost - t.cost) < 1;
  return { comparable, match };
}
