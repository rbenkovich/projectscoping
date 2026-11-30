import readExcelFile from "read-excel-file/browser";
import { LINES } from "../data/lines";
import { DEFAULT_PARAMS, newApp, newProject } from "./defaults";
import { CONNECTOR_MAP, calculate } from "./engine";
import type { AppLine, Project, RoleKey, WriteType } from "./model";

type Grid = (string | number | boolean | Date | null)[][];
const cell = (g: Grid, a1: string) => {
  const m = /^([A-Z]+)(\d+)$/.exec(a1)!;
  const col = m[1].split("").reduce((s, ch) => s * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  return g[Number(m[2]) - 1]?.[col] ?? null;
};
const numOrNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const yes = (v: unknown) => typeof v === "string" && v.trim().toLowerCase() === "yes";

export interface ImportResult {
  project: Project;
  notes: string[];
}

export async function importWorksheet(file: File): Promise<ImportResult> {
  const sheets = await readExcelFile(file);
  const pick = (name: string): Grid => {
    const s = sheets.find((x) => x.sheet === name);
    if (!s) throw new Error(`Sheet "${name}" not found. Is this an ISC Services Estimation Worksheet?`);
    return s.data as Grid;
  };
  const s1 = pick("Step 1 App Input");
  const s2 = pick("Step 2 Questionnaire");
  const s3 = pick("Step 3 Summary");
  const notes: string[] = [];
  const p = newProject();
  p.assumeDefaults = false;
  p.customerName = file.name.replace(/\.(xlsx|xltx|xlsm)$/i, "").replace(/ISC[ _]Services[ _-]*Estimation[ _]Worksheet[ _-]*[\d.]*[ _-]*/i, "").replace(/[_-]+/g, " ").replace(/\s+[0-9a-f]{4}$/i, "").replace(/\s*\(\d+\)\s*$/, "").trim();

  for (let r = 3; r <= 54; r++) {
    const row = s1[r - 1] ?? [];
    const qty = numOrNull(row[0]);
    const name = typeof row[1] === "string" ? row[1].trim() : "";
    const type = typeof row[2] === "string" ? row[2].replace(/\u00a0/g, " ").trim() : "";
    if (!qty && !name && !type) continue;
    const write = (["NA", "Auto", "Manual", "Ticketing"].includes(String(row[3])) ? row[3] : "NA") as WriteType;
    const app: AppLine = newApp({
      qty: qty ?? 0,
      name,
      type: CONNECTOR_MAP.has(type) ? type : "",
      write,
      auth: yes(row[4]),
      certs: yes(row[5]),
      pwd: yes(row[6]),
      lcm: yes(row[7]),
      ar: yes(row[8]),
      sod: yes(row[9]),
      preImpl: yes(row[10]),
      prevWS: yes(row[11]),
    });
    if (type && !CONNECTOR_MAP.has(type)) notes.push(`Row ${r}: connector type "${type}" is not in the 4.2 connector list. Pick one manually.`);
    p.apps.push(app);
  }

  const e8 = numOrNull(cell(s2, "E8"));
  p.migration = e8 === 1;
  p.clientPm = numOrNull(cell(s2, "E94")) !== 1;
  p.contingency = numOrNull(cell(s2, "E98"));
  for (const def of LINES) {
    if (def.header || def.auto || [8, 94, 98].includes(def.row)) continue;
    const v = numOrNull(cell(s2, `E${def.row}`));
    if (v !== null) p.inputs[def.row] = v;
  }

  const g3 = (a: string) => cell(s3, a);
  const pace = String(g3("C3") ?? "").toLowerCase();
  const prm = p.params;
  prm.pace = pace === "fast" ? "fast" : pace === "medium" ? "medium" : null;
  prm.pmWithClient = numOrNull(g3("C4")) ?? DEFAULT_PARAMS.pmWithClient;
  prm.pmNoClient = numOrNull(g3("C5")) ?? DEFAULT_PARAMS.pmNoClient;
  prm.blended = numOrNull(g3("C6")) ?? DEFAULT_PARAMS.blended;
  prm.migrationRate = numOrNull(g3("C7")) ?? DEFAULT_PARAMS.migrationRate;
  prm.leadHours = numOrNull(g3("F18")) ?? numOrNull(g3("C8")) ?? DEFAULT_PARAMS.leadHours;
  prm.testingPct = (numOrNull(g3("C9")) ?? 0.1) * 100;
  prm.overheadPct = (numOrNull(g3("C10")) ?? 0.05) * 100;
  prm.extraPmWeeks = numOrNull(g3("C14")) ?? 0;
  prm.daHoursPerWeek = numOrNull(g3("C15")) ?? DEFAULT_PARAMS.daHoursPerWeek;
  prm.saCount = numOrNull(g3("C20")) ?? 1;
  prm.impCount = numOrNull(g3("C22")) ?? 1;
  prm.weekend = String(g3("C23")).toLowerCase() === "yes";
  prm.paceSaFast = numOrNull(g3("C89")) ?? DEFAULT_PARAMS.paceSaFast;
  prm.paceSaMed = numOrNull(g3("D89")) ?? DEFAULT_PARAMS.paceSaMed;
  prm.paceImpFast = numOrNull(g3("C90")) ?? DEFAULT_PARAMS.paceImpFast;
  prm.paceImpMed = numOrNull(g3("D90")) ?? DEFAULT_PARAMS.paceImpMed;

  const defaultPm = p.clientPm ? prm.pmWithClient : prm.pmNoClient;
  const f19 = numOrNull(g3("F19"));
  if (f19 !== null && f19 !== defaultPm) prm.pmOverride = f19;
  const blendedRate = p.migration ? prm.migrationRate : prm.blended;
  (["lead", "pl", "sa", "asa", "imp"] as RoleKey[]).forEach((k, i) => {
    const v = numOrNull(g3(`I${18 + i}`));
    if (v !== null && v !== blendedRate) prm.roleRates[k] = v;
  });

  const est = calculate(p);
  for (const def of LINES) {
    if (def.header || !def.auto) continue;
    const imported = numOrNull(cell(s2, `E${def.row}`));
    const computed = est.lines[def.row]?.e ?? 0;
    if (imported !== null && Math.abs(imported - computed) > 1e-9) {
      p.overrides[def.row] = imported;
      notes.push(`Line ${def.row} "${def.label.slice(0, 48)}": worksheet shows ${imported} but the app table calculates ${computed}. Kept the worksheet value as an override.`);
    }
  }
  notes.unshift(`Imported ${p.apps.length} application line(s), ${Object.keys(p.inputs).length} scoping answers and the delivery settings from "${file.name}".`);
  return { project: p, notes };
}
