import type { Connector } from "../data/connectors";
import { CONNECTOR_MAP } from "./connectorstore";
import { SKU_MAP } from "./pricebook";
import { LINES } from "../data/lines";
import { LOCATION_RATES } from "../data/ratecard";
import { isConverted, fxFor, localBlended, localFixed, localSku, skuRate, roundTo5 } from "./currency";
import { COUNTRY_BY_CODE } from "../data/countries";
import { ASSUMED_LINES, DEFAULT_CONTINGENCY, DEFAULT_PARAMS } from "./defaults";
import {
  ROLE_KEYS,
  ROLE_NAMES,
  ROLE_SKU,
  type AppLine,
  type Assumption,
  type Estimate,
  type Gap,
  type LineResult,
  type AdjustItem,
  type Project,
  type RoleKey,
  type RoleResult,
  type Warning,
} from "./model";

/** Configuring the system people sign in with is a fixed block of hours, kept off the worksheet rows. */
export const AUTH_CONFIG_ROW = 97;
/** Fixed implementer hours, added after contingency, testing, overhead and the architect split so the total is exactly this. */
export const AUTH_CONFIG_HOURS = 8;
export const THIRD_TENANT_HOURS = 80;
/** Fast pace adds implementers rather than asking each person to work longer hours (1.5x implementers, medium hours each). */
export const FAST_HEADCOUNT_FACTOR = 1.5;
/** Engine-only line for each identity profile beyond the first on an authoritative source. */
export const PROFILE_ROW = 99;
export const PROFILE_HOURS = 8;
/** Simple joiner and leaver, per the worksheet guidance for line 53. */
export const PROFILE_LIFECYCLE_EVENTS = 2;
/** Worksheet guidance for line 54: personas or multiple authoritative sources add 1 each. */
export const PROFILE_MAPPING_SETS = 1;

export { CONNECTOR_MAP };
export const FFP_UPLIFT = 30;
export const MAX_APP_LINES = 52;

/** Excel ROUNDUP(x, 0) for non-negative values, tolerant of binary floating point noise. */
export const roundUp = (x: number) => Math.ceil(x - 1e-9) || 0;

interface Row {
  app: AppLine;
  qty: number;
  c: Connector | undefined;
  s: number | "";
  p: number | "";
  cc: number | "";
  w: number | "";
  l: number | "";
  a: number | "";
}

function toRows(apps: AppLine[]): Row[] {
  return apps
    .filter((a) => a.qty > 0)
    .map((app) => {
      const c = CONNECTOR_MAP.get(app.type);
      const ok = !!c && !app.blankLookup;
      return {
        app,
        qty: app.qty,
        c,
        s: ok ? c!.s : "",
        p: ok ? c!.p : "",
        cc: ok ? c!.c : "",
        w: ok ? c!.w : "",
        l: ok ? c!.l : "",
        a: ok ? c!.a : "",
      };
    });
}

const AUTO_ROWS = new Set(LINES.filter((l) => l.auto).map((l) => l.row));

export function calculate(project: Project): Estimate {
  const rows = toRows(project.apps);
  const sumQty = (pred: (r: Row) => boolean) => rows.filter(pred).reduce((s, r) => s + r.qty, 0);
  const count = (pred: (r: Row) => boolean) => rows.filter(pred).length;
  const migration = project.migration === true;
  const P = project.params;

  const auto: Record<number, number> = {};
  const A = (r: Row) => r.app;

  auto[10] = rows.some((r) => r.app.type === "Delimited File/Flat File Generic" || r.app.type === "Read Only WS/Flat File") ? 1 : 0;
  auto[11] = sumQty((r) => A(r).auth && (r.s === 1 || r.s === 2) && !A(r).preImpl);
  auto[12] = sumQty((r) => A(r).auth && r.s === 3 && A(r).prevWS && !A(r).preImpl);
  auto[13] = sumQty((r) => A(r).auth && r.s === 3 && !A(r).prevWS && !A(r).preImpl);
  auto[14] = sumQty((r) => A(r).type === "NELM" && !A(r).preImpl);
  auto[15] = sumQty((r) => !A(r).auth && r.s === 1 && !A(r).preImpl);
  auto[16] = sumQty((r) => !A(r).auth && r.s === 2 && !A(r).preImpl);
  auto[17] = sumQty((r) => !A(r).auth && r.s === 3 && !A(r).prevWS && !A(r).preImpl);
  auto[18] = sumQty((r) => !A(r).auth && r.s === 3 && A(r).prevWS && !A(r).preImpl);
  auto[19] = count((r) => r.s === 4 && !A(r).preImpl);
  auto[20] = auto[19] > 0 ? roundUp(sumQty((r) => r.s === 4 && !A(r).preImpl) / 250) - 1 : 0;
  auto[22] = sumQty((r) => A(r).type === "Custom" && !A(r).preImpl);

  const genericProv = (prevWS: boolean) => {
    const L = (r: Row) => A(r).prevWS === prevWS;
    return {
      pwd: sumQty((r) => A(r).write === "Auto" && r.p === 2 && L(r) && A(r).pwd),
      cert: sumQty((r) => A(r).write === "Auto" && r.p === 2 && A(r).certs && !A(r).lcm && !A(r).ar && L(r)),
      full:
        sumQty((r) => A(r).write === "Auto" && r.p === 2 && A(r).lcm && L(r)) +
        sumQty((r) => A(r).write === "Auto" && r.p === 2 && !A(r).lcm && A(r).ar && L(r)),
    };
  };
  const g0 = genericProv(false);
  const g1 = genericProv(true);
  auto[24] = g0.pwd;
  auto[25] = g0.cert;
  auto[26] = g0.full;
  auto[27] = g1.pwd;
  auto[28] = g1.cert;
  auto[29] = g1.full;
  auto[30] = sumQty((r) => A(r).write === "Auto" && A(r).type === "Custom" && A(r).pwd);
  auto[31] = sumQty((r) => A(r).write === "Auto" && A(r).type === "Custom" && A(r).certs && !A(r).lcm && !A(r).ar);
  auto[32] =
    sumQty((r) => A(r).write === "Auto" && A(r).type === "Custom" && A(r).lcm) +
    sumQty((r) => A(r).write === "Auto" && A(r).type === "Custom" && !A(r).lcm && A(r).ar);
  auto[33] = sumQty((r) => A(r).write === "Ticketing" && A(r).certs && !A(r).lcm && !A(r).ar);
  auto[34] =
    sumQty((r) => A(r).write === "Ticketing" && A(r).lcm) +
    sumQty((r) => A(r).write === "Ticketing" && !A(r).lcm && A(r).ar);

  auto[39] = rows.some((r) => A(r).pwd) ? 1 : 0;
  auto[40] = sumQty((r) => A(r).pwd && r.w === 1);
  auto[41] = sumQty((r) => A(r).pwd && r.w === 2);
  auto[42] = sumQty((r) => A(r).pwd && r.w === 3);
  auto[43] = count((r) => A(r).pwd && r.w === 4);
  auto[48] = rows.some((r) => A(r).certs) ? 1 : 0;
  auto[52] = rows.some((r) => A(r).lcm) ? 1 : 0;
  const extraProfiles = rows.reduce((s, r) => s + (A(r).auth ? r.qty * Math.max(0, Math.floor(A(r).profiles ?? 1) - 1) : 0), 0);
  const lcmOn = (project.overrides[52] ?? auto[52]) > 0;
  const profileEvents = lcmOn ? extraProfiles * PROFILE_LIFECYCLE_EVENTS : 0;
  const profileMaps = lcmOn ? extraProfiles * PROFILE_MAPPING_SETS : 0;
  const lcmTier = (n: number) => sumQty((r) => A(r).lcm && r.l === n) + sumQty((r) => !A(r).lcm && A(r).ar && r.l === n);
  auto[55] = lcmTier(1);
  auto[56] = lcmTier(2);
  auto[57] = lcmTier(3);
  auto[58] = count((r) => A(r).lcm && r.l === 4) + count((r) => !A(r).lcm && A(r).ar && r.l === 4);
  auto[61] = rows.some((r) => A(r).ar) ? 1 : 0;
  auto[65] = rows.some((r) => A(r).sod) ? 1 : 0;

  const assumedQty = (row: number): number => {
    const a = ASSUMED_LINES[row];
    if (!project.assumeDefaults || !a || !project.apps.some((x) => x.qty > 0)) return 0;
    if (a.trigger !== null && (project.overrides[a.trigger] ?? auto[a.trigger] ?? 0) <= 0) return 0;
    return a.qty;
  };

  const lines: Record<number, LineResult> = {};
  let impl = 0;
  for (const def of LINES) {
    if (def.header) continue;
    if (def.row === 98) continue;
    let e: number;
    let overridden = false;
    if (def.row === 8) e = migration ? 1 : 0;
    else if (def.row === 94) e = project.clientPm === false ? 1 : 0;
    else if (AUTO_ROWS.has(def.row)) {
      e = auto[def.row] ?? 0;
      if (project.overrides[def.row] !== undefined) {
        e = project.overrides[def.row];
        overridden = true;
      }
    } else e = (project.inputs[def.row] ?? assumedQty(def.row)) + (def.row === 53 ? profileEvents : 0) + (def.row === 54 ? profileMaps : 0);
    const baseH = migration ? def.g : def.f;
    const edited = project.hourOverrides?.[def.row];
    const h = edited !== undefined ? edited : baseH;
    const i = Math.round(e * h * 100) / 100;
    lines[def.row] = { row: def.row, e, h, i, auto: AUTO_ROWS.has(def.row), overridden, baseH, hEdited: edited !== undefined && edited !== baseH };
    impl += i;
  }
  if (extraProfiles > 0) {
    const edited = project.hourOverrides?.[PROFILE_ROW];
    const h = edited !== undefined ? edited : PROFILE_HOURS;
    const i = Math.round(extraProfiles * h * 100) / 100;
    lines[PROFILE_ROW] = { row: PROFILE_ROW, e: extraProfiles, h, i, auto: true, overridden: false, baseH: PROFILE_HOURS, hEdited: h !== PROFILE_HOURS };
    impl += i;
  }
  if (project.authSourceName) {
    lines[AUTH_CONFIG_ROW] = { row: AUTH_CONFIG_ROW, e: 1, h: AUTH_CONFIG_HOURS, i: AUTH_CONFIG_HOURS, auto: false, overridden: false };
  }
  const authHours = project.authSourceName ? AUTH_CONFIG_HOURS : 0;
  const contingencyPct = project.contingency ?? DEFAULT_CONTINGENCY;
  const contingencyHours = roundUp(impl * contingencyPct);
  lines[98] = { row: 98, e: contingencyPct, h: 0, i: contingencyHours, auto: false, overridden: false };
  const implHours = impl + contingencyHours;

  const sumI = (a: number, b: number) => {
    let s = 0;
    for (let r = a; r <= b; r++) s += lines[r]?.i ?? 0;
    return s;
  };

  const testingHours = roundUp((implHours * P.testingPct) / 100);
  const overheadHours = roundUp((implHours * P.overheadPct) / 100);
  const techHours = implHours + testingHours + overheadHours;

  const fast = P.pace === "fast";
  const saPerWeek = P.paceSaMed;
  const impPerWeek = P.paceImpMed;
  const impN = fast ? Math.ceil(P.impCount * FAST_HEADCOUNT_FACTOR) : P.impCount;
  const hoursPerWeek = saPerWeek * P.saCount + impPerWeek * impN;
  const baseWeeks = hoursPerWeek > 0 ? roundUp(techHours / hoursPerWeek) : 0;
  const designWeeks = Math.max(0, P.designWeeks || 0);
  const weeks = baseWeeks + P.extraPmWeeks + designWeeks;

  const clientPm = project.clientPm !== false;
  const pmPerWeek = P.pmOverride ?? (clientPm ? P.pmWithClient : P.pmNoClient);

  const locRate = P.rateLocation ? LOCATION_RATES.find((l) => l.location === P.rateLocation) : undefined;
  const defaultRate = (k: RoleKey): number => {
    if (locRate) {
      const usd = { lead: locRate.leadership, pl: locRate.projectLead, sa: locRate.architect, asa: locRate.architect, imp: locRate.implementer, impo: locRate.implementer, ten: locRate.implementer }[k];
      return isConverted(P) ? roundTo5(usd * fxFor(P)) : usd;
    }
    return localBlended(P, migration);
  };
  const rateFor = (k: RoleKey) => P.roleRates[k] ?? P.hourlyRate ?? defaultRate(k);
  const currency = locRate && !isConverted(P) ? locRate.currency : P.currency;

  const denom = P.saCount + 2 * impN;
  const saImpl = denom > 0 ? roundUp(techHours * (P.saCount / denom)) : 0;
  const impImpl = denom > 0 ? roundUp(techHours * ((2 * impN) / denom)) : 0;
  const designSaHours = designWeeks * P.designSaHoursPerWeek;
  const addArchHours = weeks > 12 ? weeks * P.daHoursPerWeek : 0;

  const offshore = Math.max(0, Math.min(impN, Math.floor(P.offshoreImp ?? 0)));
  const impOffHours = impN > 0 ? roundUp((impImpl * offshore) / impN) : 0;
  const impOnHours = impImpl - impOffHours;

  const mk = (key: RoleKey, count: number, perWeek: number, wk: number, hours: number, impHrs?: number, name?: string): RoleResult => {
    const rate = rateFor(key);
    return { key, name: name ?? ROLE_NAMES[key], sku: ROLE_SKU[key], count, perWeek, weeks: wk, hours, rate, cost: hours * rate, implementerHours: impHrs };
  };
  const roles: RoleResult[] = [
    mk("lead", P.leadHours > 0 ? 1 : 0, P.leadHours, weeks, roundUp(P.leadHours * weeks)),
    mk("pl", 1, pmPerWeek, weeks, roundUp(pmPerWeek * weeks)),
    mk("sa", P.saCount, saPerWeek, weeks, saImpl + designSaHours, saImpl + designSaHours),
    mk("asa", addArchHours === 0 ? 0 : 1, 0, 0, addArchHours, addArchHours),
    mk("imp", impN - offshore, impPerWeek, weeks, impOnHours + authHours, impOnHours + authHours, offshore > 0 ? "Implementer (onshore)" : undefined),
    ...(offshore > 0 ? [mk("impo", offshore, impPerWeek, weeks, impOffHours, impOffHours)] : []),
    ...(project.thirdTenant ? [mk("ten", 1, 0, 0, THIRD_TENANT_HOURS, THIRD_TENANT_HOURS)] : []),
  ];
  const weekendCost = P.weekend ? localFixed(P, 7500) : 0;
  const skuLines = Object.entries(project.skus ?? {})
    .filter(([sku, qty]) => qty > 0 && SKU_MAP.has(sku))
    .map(([sku, qty]) => {
      const item = SKU_MAP.get(sku)!;
      const fee = item.fee === null ? 0 : localSku(P, item.fee, currency);
      return { sku, name: item.name, qty, fee, cost: fee * qty, summary: item.summary };
    });
  const skuCost = skuLines.reduce((s, l) => s + l.cost, 0);
  const totalHours = roles.reduce((s, r) => s + r.hours, 0);
  const otherExpenses = Math.max(0, P.expensesAmount ?? 0);
  const totalCost = roles.reduce((s, r) => s + r.cost, 0) + weekendCost + skuCost + otherExpenses;
  const perDay = totalCost > 0 && totalHours > 0 ? ((totalCost - weekendCost - skuCost - otherExpenses) / totalHours) * 8 : 0;
  const projectWeeks = Math.max(...roles.map((r) => r.weeks));

  const perWk = hoursPerWeek || 1;
  const wks = (h: number) => roundUp(h / perWk);
  const compRows: { label: string; hours: number; weeks: number | null }[] = [
    { label: "Connect - Foundation", hours: sumI(8, 22) + (lines[PROFILE_ROW]?.i ?? 0), weeks: null },
    { label: "Configure - Functional", hours: sumI(24, 85), weeks: null },
    { label: "UAT Testing", hours: testingHours, weeks: null },
    { label: "Deployments", hours: sumI(87, 89), weeks: null },
    { label: "Other", hours: sumI(91, 97), weeks: null },
    { label: "Contingency", hours: lines[98].i, weeks: null },
    ...(designSaHours > 0 ? [{ label: `Design weeks (${designWeeks} wk architect time)`, hours: designSaHours, weeks: -1 }] : []),
    { label: "Additional Governance Oversight", hours: addArchHours, weeks: -1 },
    { label: "Technical Administrative Overhead", hours: overheadHours, weeks: -1 },
    { label: "Project Lead / Leadership Oversight", hours: roles[0].hours + roles[1].hours, weeks: -1 },
  ];
  const components = compRows.map((c) => ({ ...c, weeks: c.weeks === -1 ? null : wks(c.hours) }));

  const perWkFeat = saPerWeek + impPerWeek || 1;
  const featRanges: [string, number, number][] = [
    ["Product Installation", 8, 9],
    ["Source Onboarding (foundation and advanced configuration)", 10, 37],
    ["Password Management", 39, 46],
    ["Access Certifications", 48, 50],
    ["Provisioning", 52, 59],
    ["Access Request", 61, 63],
    ["SOD", 65, 67],
    ["Advanced Integrations", 69, 76],
    ["Extensibility", 78, 85],
  ];
  const features = featRanges.map(([label, a, b]) => {
    const hours = sumI(a, b) + (a === 10 ? lines[PROFILE_ROW]?.i ?? 0 : 0);
    return { label, hours, requirements: 0.15 * hours, solution: 0.15 * hours, config: 0.5 * hours, unitTest: 0.2 * hours, weeks: roundUp(hours / perWkFeat) };
  });
  const ft = features.reduce((s, f) => s + f.hours, 0);
  features.push({ label: "Total", hours: ft, requirements: 0.15 * ft, solution: 0.15 * ft, config: 0.5 * ft, unitTest: 0.2 * ft, weeks: roundUp(ft / perWkFeat) });

  const srcLine = (label: string, rowsIn: number[]) => {
    const n = rowsIn.reduce((s, r) => s + lines[r].e, 0);
    const h = rowsIn.reduce((s, r) => s + lines[r].i, 0);
    return { label, count: n, avgHours: n ? h / n : 0 };
  };
  const sourcesSummary = [
    srcLine("Authoritative Sources", [11, 12, 13, 14]),
    srcLine("Low Complexity Sources", [15]),
    srcLine("Medium Complexity Sources", [16]),
    srcLine("High Complexity Sources", [17]),
    srcLine("Pre-built High Complexity Sources", [18]),
    { label: "Multi-Host Sources", count: lines[19].e + lines[20].e, avgHours: lines[19].e + lines[20].e ? 1 : 0 },
    srcLine("Custom Sources", [22]),
  ];
  const sc = sourcesSummary.reduce((s, r) => s + r.count, 0);
  const sh = sumI(11, 20) + lines[22].i;
  sourcesSummary.push({ label: "Total", count: sc, avgHours: sc ? sh / sc : 0 });

  const kickoffPeople = 1 + P.saCount + (addArchHours > 0 ? 1 : 0);
  const expenses = P.onsiteKickoff ? localFixed(P, 1800) * kickoffPeople : 0;

  const ffpHours = totalHours;
  const tmCost = totalCost - skuCost - otherExpenses;
  const ffpBase = totalHours > 0 ? tmCost / totalHours : 0;
  const ffpRate = ffpBase * (1 + FFP_UPLIFT / 100);
  const ffp = {
    uplift: FFP_UPLIFT,
    weeks: projectWeeks,
    pmHours: roles[1].hours,
    hours: ffpHours,
    baseRate: ffpBase,
    upliftRate: ffpRate,
    dailyRate: ffpRate * 8,
    cost: tmCost * (1 + FFP_UPLIFT / 100) + skuCost + otherExpenses,
  };

  let score = 0;
  for (const r of rows) {
    if (r.app.blankLookup) continue;
    const m = r.c?.mig ?? null;
    if (m === 1 || m === 2) score += m;
    else if (m === 3) score += roundUp(r.qty / 250);
    else if (m === 4) score += roundUp(r.qty / 100);
    else if (m === 5) score += roundUp(r.qty / 25);
    else if (m === 6) score += roundUp(r.qty / 10);
    else if (m === 7) score += 50;
  }
  const phase0 = {
    score,
    hours: (score < 10 ? 120 : score < 200 ? 240 : score < 1000 ? 400 : "NA") as number | "NA",
    advisory: score < 200 ? "Advisory Small" : score < 1000 ? "Advisory Medium" : "Advisory Large",
  };

  const licensed = Array.from(new Set(rows.filter((r) => r.c?.lic).map((r) => r.app.type)));
  const vaMaybe = Array.from(new Set(rows.filter((r) => r.c?.va).map((r) => r.app.type)));

  const { gaps, warnings, assumptions, adjustable } = review(project, rows, lines, { weeks: projectWeeks, pmPerWeek, clientPm, rate: rateFor("imp"), currency });

  return {
    ready: gaps.length === 0,
    gaps,
    assumptions,
    adjustable,
    warnings,
    lines,
    implHours,
    techHours,
    testingHours,
    overheadHours,
    hoursPerWeek,
    weeks: projectWeeks,
    roles,
    weekendCost,
    skuLines,
    skuCost,
    totalHours,
    totalCost,
    perDay,
    currency,
    uatHours: (P.testingPct / 100) * implHours,
    deployHours: roundUp(sumI(87, 89)),
    components,
    features,
    sourcesSummary,
    expenses,
    otherExpenses,
    ffp,
    phase0,
    licensed,
    vaMaybe,
  };
}

function review(
  p: Project,
  rows: Row[],
  lines: Record<number, LineResult>,
  ctx: { weeks: number; pmPerWeek: number; clientPm: boolean; rate: number; currency: string },
): { gaps: Gap[]; warnings: Warning[]; assumptions: Assumption[]; adjustable: AdjustItem[] } {
  const gaps: Gap[] = [];
  const assumptions: Assumption[] = [];
  const adjustable: AdjustItem[] = [];
  const warnings: Warning[] = [];
  const gap = (id: string, step: Gap["step"], text: string) => gaps.push({ id, step, text });
  const warn = (id: string, level: Warning["level"], text: string) => warnings.push({ id, level, text });

  if (p.migration === null) gap("migration", "refine", "Is this an IIQ to IDN SaaS upgrade / migration project?");
  if (p.assumeDefaults && !p.region && !p.params.rateLocation) gap("region", "start", "Which country or region is this for? It sets the currency for the quote.");
  if (isConverted(p.params) && !(p.params.fxRate && p.params.fxRate > 0)) gap("fx", "start", `Enter the exchange rate from USD to ${p.params.currency}.`);
  if (p.apps.filter((a) => a.qty > 0).length === 0) gap("apps", "apps", "Add at least one application or system with a quantity above 0.");
  else if (!p.apps.some((a) => a.qty > 0 && a.auth)) gap("apps-auth", "apps", "Add at least one authoritative source (such as an HR system or directory) with a quantity above 0. Mark it with the Authoritative option.");
  if (p.apps.length > MAX_APP_LINES) gap("apps-max", "apps", `Scoping Studio supports up to ${MAX_APP_LINES} application lines. Combine patterned apps into quantities.`);
  p.apps.forEach((a, i) => {
    if (a.qty <= 0) return;
    const label = a.name.trim() || `Line ${i + 1}`;
    if (!a.type || !CONNECTOR_MAP.has(a.type)) gap(`app-${a.id}-type`, "apps", `${label}: choose a connector type.`);
    else if ((a.pwd || a.lcm || a.ar) && a.write === "NA")
      warn(`app-${a.id}-write`, "warn", `${label}: Password Mgmt / LCM / Access Request is selected but Write Type is NA, so no provisioning hours are counted. Choose Auto, Manual or Ticketing if it provisions.`);
  });

  const E = (r: number) => lines[r]?.e ?? 0;
  const need = (row: number, text: string) => {
    const a = ASSUMED_LINES[row];
    const explicit = p.inputs[row] !== undefined && p.inputs[row] !== null;
    if (p.assumeDefaults && a) {
      if (!p.apps.some((x) => x.qty > 0)) return;
      const extraProfiles = lines[PROFILE_ROW]?.e ?? 0;
      const offset = row === 53 ? extraProfiles * PROFILE_LIFECYCLE_EVENTS : row === 54 ? extraProfiles * PROFILE_MAPPING_SETS : 0;
      const own = explicit ? (p.inputs[row] as number) : a.qty;
      const value = own + offset;
      const recommended = a.qty + offset;
      const changed = explicit && own !== a.qty;
      const why = offset > 0 ? `${a.basis}, plus ${offset} for ${extraProfiles} extra identity profile${extraProfiles === 1 ? "" : "s"}` : a.basis;
      if (value > 0) assumptions.push({ id: `row-${row}`, text: changed ? `${a.label}: ${value}${offset > 0 ? ` (includes ${offset} for ${extraProfiles} extra identity profile${extraProfiles === 1 ? "" : "s"})` : ""}.` : `${a.label}: ${value} (${why}).` });
      adjustable.push({
        id: `row-${row}`,
        text: value > 0 ? `${a.label}: ${value} (${changed ? (a.qty > 0 ? `adjusted from ${recommended}, the recommended value${offset > 0 ? ` including ${offset} for extra identity profiles` : ""}` : "entered in the Questionnaire") : why}).` : `${a.label}: none (${changed ? "removed" : a.basis}).`,
        value,
        offset,
        min: offset,
        step: 1,
      });
      return;
    }
    if (explicit) return;
    if (p.fromWorksheet) {
      const label = LINES.find((l) => l.row === row)?.label ?? `Line ${row}`;
      assumptions.push({ id: `row-${row}`, text: `${label.slice(0, 70)}: blank in Scoping Studio, counted as 0.` });
    } else gap(`row-${row}`, "refine", text);
  };
  if (E(52) > 0) {
    need(53, "Lifecycle Management: how many lifecycle events (business processes) are in scope?");
    need(54, "Lifecycle Management: how many identity attribute mapping sets (usually 1 is assumed)?");
    need(59, 'Lifecycle Management: how many birthright roles (4 recommended - "teach to fish")?');
  }
  if (E(61) > 0) {
    need(62, "Access Request: how many requestable items (apps and roles; 5 recommended)?");
    need(63, "Access Request: how many access request workshops (1 recommended)?");
  }
  if (E(48) > 0) {
    need(49, "Certifications: how many manager / source owner / search certification configurations (0 if none)?");
    need(50, "Certifications: is a data visibility / uncorrelated accounts session needed (0 or 1)?");
  }
  if (E(39) > 0) {
    need(44, "Password Mgmt: how many sources are involved in password synchronization (0 if none)?");
    need(45, "Password Mgmt: include Password Interceptor configuration (0 or 1)?");
    need(46, "Password Mgmt: include DPR configuration (0 or 1)?");
  }
  if (E(65) > 0) {
    need(66, "SOD: how many detective policy types are in scope (0 if none)?");
    need(67, "SOD: how many preventive access request policy types are in scope (0 if none)?");
  }
  need(87, "Deployments: is soft go-live support included (0 or 1)?");
  need(88, "Deployments: how many planned go-live releases (1 recommended)?");
  need(89, "Deployments: is post go-live / hypercare support included (0 or 1)?");

  if ((p.contingency ?? DEFAULT_CONTINGENCY) < 0.2)
    warn("contingency", "warn", "Contingency below 20% requires Director level approval.");
  if (!ctx.clientPm && ctx.pmPerWeek < 20)
    warn("pm", "warn", "With no customer PM, Project Lead time below 20 hrs/week requires Director approval (minimum 50% for oversight).");
  if (p.migration === true && (p.params.hourlyRate ?? p.params.migrationRate) !== 225 && !p.params.rateLocation)
    warn("migrationrate", "warn", "The migration blended rate should always be 225 unless otherwise approved.");
  if (ctx.weeks > 26)
    warn("duration", "warn", "Duration exceeds ~6 months. Guidance is under 6 months per phase; add resources or split into phases.");
  if (ctx.weeks > 12) warn("da", "info", "Project is over 12 weeks, so additional Solution Architect governance hours are included.");
  const certs = rows.some((r) => r.app.certs);
  void certs;
  const P = p.params;
  const cPct = Math.round((p.contingency ?? DEFAULT_CONTINGENCY) * 100);
  const offshoreN = Math.max(0, Math.min(P.impCount, Math.floor(P.offshoreImp ?? 0)));
  adjustable.push(
    { id: "sa", text: `${P.saCount} Solution Architect${P.saCount === 1 ? "" : "s"}.`, value: P.saCount, min: 1, max: 10, step: 1 },
    { id: "imp", text: `${P.impCount} implementer${P.impCount === 1 ? "" : "s"}.`, value: P.impCount, min: Math.max(1, offshoreN), max: 20, step: 1 },
    { id: "pm", text: `Project Lead ${ctx.pmPerWeek} hrs/week${ctx.clientPm ? " (customer provides a PM)" : ""}.`, value: ctx.pmPerWeek, min: 0, max: 60, step: 1, unit: "hrs" },
    { id: "contingency", text: `${cPct}% contingency.`, value: cPct, min: 0, max: 100, step: 5, unit: "%" },
    { id: "testing", text: `${P.testingPct}% internal testing.`, value: P.testingPct, min: 0, max: 100, step: 5, unit: "%" },
    { id: "overhead", text: `${P.overheadPct}% overhead.`, value: P.overheadPct, min: 0, max: 100, step: 1, unit: "%" },
    P.rateLocation
      ? { id: "rate", text: `${(p.region && COUNTRY_BY_CODE[p.region]?.name) || P.rateLocation} rate card.`, value: null }
      : { id: "rate", text: `${ctx.currency} ${ctx.rate}/hr blended rate.`, value: ctx.rate, min: 0, step: 5, unit: ctx.currency },
    {
      id: "third-tenant",
      text: p.thirdTenant ? `A third tenant is included, estimated as ${THIRD_TENANT_HOURS} hours.` : "No third tenant is included.",
      value: p.thirdTenant ? 1 : 0,
      min: 0,
      max: 1,
      step: 1,
    },
  );
  const baseline: Record<string, number> = {
    sa: DEFAULT_PARAMS.saCount,
    imp: DEFAULT_PARAMS.impCount,
    pm: ctx.clientPm ? P.pmWithClient : P.pmNoClient,
    contingency: Math.round(DEFAULT_CONTINGENCY * 100),
    testing: DEFAULT_PARAMS.testingPct,
    overhead: DEFAULT_PARAMS.overheadPct,
    rate: localBlended(P, !!p.migration),
    "third-tenant": 0,
  };
  for (const a of adjustable) {
    if (a.id.startsWith("row-")) {
      const rec = ASSUMED_LINES[Number(a.id.slice(4))]?.qty;
      if (rec !== undefined) a.base = rec + (a.offset ?? 0);
    } else if (a.id in baseline) a.base = baseline[a.id];
    a.changed = a.value !== null && a.base !== undefined && a.base !== null && a.value !== a.base;
  }
  assumptions.push({
    id: "team",
    text: `Team and rates: ${P.saCount} Solution Architect, ${P.impCount} implementer, Project Lead ${ctx.pmPerWeek} hrs/week${ctx.clientPm ? " (customer provides a PM)" : ""}, ${Math.round((p.contingency ?? DEFAULT_CONTINGENCY) * 100)}% contingency, ${P.testingPct}% internal testing, ${P.overheadPct}% overhead, ${P.rateLocation ? `${(p.region && COUNTRY_BY_CODE[p.region]?.name) || P.rateLocation} rate card` : `${ctx.currency} ${ctx.rate}/hr blended rate`}.`,
  });
  if (Object.values(p.skus ?? {}).some((q) => q > 0) && skuRate(p.params, ctx.currency) === null)
    gap("skufx", "pricebook", `Enter the exchange rate from USD to ${ctx.currency} so the price book fees can be converted.`);
  Object.entries(p.skus ?? {}).forEach(([sku, qty]) => {
    const item = SKU_MAP.get(sku);
    if (qty > 0 && item && item.fee === null) warn(`sku-${sku}`, "warn", `${sku} (${item.name}) has no fee in the price book. Enter one on the Price Book tab.`);
  });
  const adjusted = Object.entries(lines).filter(([, l]) => l.hEdited);
  if (adjusted.length)
    warn("hours-edited", "info", `Hours per unit were adjusted on ${adjusted.length} line${adjusted.length === 1 ? "" : "s"}: ${adjusted.map(([r, l]) => `${LINES.find((d) => d.row === Number(r))?.label.slice(0, 48) ?? `Line ${r}`} (${l.baseH} to ${l.h} hrs)`).join("; ")}.`);
  const prof = lines[PROFILE_ROW];
  if (prof && prof.e > 0) {
    const lcmOn = (lines[52]?.e ?? 0) > 0;
    assumptions.push({
      id: "profiles",
      text: `${prof.e} additional identity profile${prof.e === 1 ? "" : "s"} on the authoritative sources (for example staff and contractors), ${prof.h} hrs each (${prof.i} hrs)${lcmOn ? `, plus ${PROFILE_LIFECYCLE_EVENTS} lifecycle events and ${PROFILE_MAPPING_SETS} identity attribute mapping set each (lines 53 and 54)` : ""}. These are not separate lines in Scoping Studio.`,
    });
  }
  if (p.thirdTenant)
    assumptions.push({
      id: "third-tenant",
      text: `A third tenant (for example development, test and production) is included. Building and checking the configuration in it is estimated as ${THIRD_TENANT_HOURS} hours, spread across the team and shown as its own line.`,
    });
  if (isConverted(P) && P.fxRate)
    assumptions.push({
      id: "fx",
      text: `Currency: SailPoint rates are set in USD and converted to ${P.currency} at 1 USD = ${P.fxRate} ${P.currency}${P.fxDate ? ` (indicative rate, ${P.fxDate})` : ""}, rounded to the nearest 5. Rates are subject to change before the quote is issued.`,
    });
  return { gaps, warnings, assumptions, adjustable };
}

export function appComplexity(a: AppLine) {
  const c = CONNECTOR_MAP.get(a.type);
  return c ? { source: c.s, prov: c.p, cert: c.c, pwd: c.w, lcm: c.l, ar: c.a, lic: c.lic, va: c.va } : null;
}
