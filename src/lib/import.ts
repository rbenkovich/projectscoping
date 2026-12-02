import readExcelFile from "read-excel-file/browser";
import { LINES } from "../data/lines";
import { newApp, newProject } from "./defaults";
import { CONNECTOR_MAP, calculate } from "./engine";
import type { AppLine, Project, WriteType } from "./model";
import { readStep3, type Step3Check } from "./sheetcheck";
import { cell, numOrNull, yes, type Grid } from "./xl";

export interface ImportResult {
  project: Project;
  notes: string[];
  check: Step3Check | null;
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
  const s3 = sheets.find((x) => x.sheet === "Step 3 Summary")?.data as Grid | undefined;
  const notes: string[] = [];
  const p = newProject();
  p.assumeDefaults = false;
  p.fromWorksheet = true;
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

  p.region = "US";
  p.params.rateLocation = null;
  p.params.currency = "USD";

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
  notes.unshift(`Read Step 1 and Step 2 only: ${p.apps.length} application line(s) and ${Object.keys(p.inputs).length} questionnaire answers from "${file.name}".`);
  const check = s3 ? readStep3(s3, file.name, { clientPm: p.clientPm !== false, migration: p.migration === true }) : null;
  return { project: p, notes, check };
}
