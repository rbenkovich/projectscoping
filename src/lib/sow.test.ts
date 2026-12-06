// @ts-nocheck
import { readFileSync, writeFileSync } from "node:fs";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { newApp, newProject } from "./defaults";
import { calculate } from "./engine";
import { textOf } from "./docxkit";
import { buildSowBytes, engagementAssumptions, outOfScope } from "./sow";

function scoped() {
  const p = newProject();
  p.migration = false;
  p.clientPm = true;
  p.customerName = "Acme & Sons Corporation";
  p.startDate = "2027-02-01";
  p.params.pace = "medium";
  p.apps = [
    newApp({ name: "Workday HR", type: "Workday", auth: true, qty: 1 }),
    newApp({ name: "Active Directory", type: "Microsoft Active Directory", lcm: true, ar: true, qty: 2 }),
    newApp({ name: "ServiceNow", type: "ServiceNow", ar: true, qty: 1 }),
  ];
  return p;
}

const template = () => {
  const b = readFileSync(new URL("../assets/sow-template.docx", import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

async function sow(p = scoped()) {
  const e = calculate(p);
  const bytes = await buildSowBytes(p, e, template());
  const zip = await JSZip.loadAsync(bytes);
  const xml = await zip.file("word/document.xml")!.async("string");
  return { p, e, bytes, zip, xml, text: textOf(xml) };
}

describe("statement of work", () => {
  it("fills the SailPoint template for the customer", async () => {
    const { text, xml, bytes } = await sow();
    if (process.env.SOW_OUT) writeFileSync(process.env.SOW_OUT, bytes);
    expect(text).not.toContain("Telstra");
    expect(text).not.toContain("SuccessFactors");
    expect(text).toContain("Acme & Sons Corporation");
    expect(text).toContain("Workday HR");
    expect(text).toContain("Active Directory");
    expect(text).toContain("TOTAL (USD)");
    expect(xml).toContain("Out of Scope");
    expect(xml).toContain("Based on USD");
  });

  it("only keeps the sections that are in scope", async () => {
    const { text } = await sow();
    expect(text).toContain("Access Request MVP");
    expect(text).not.toContain("Certifications for Managers");
    expect(text).toContain("Access certifications, including campaign set-up");
    const paths = text.split("\n").filter((l) => l.trim());
    expect(paths.length).toBeGreaterThan(200);
  });

  it("builds a contents list from the headings", async () => {
    const { text, xml } = await sow();
    expect(xml).toContain("<w:t>Introduction and Summary</w:t></w:r></w:p><w:p><w:pPr><w:pStyle w:val=\"TOC2\"");
    expect(text).toContain("Authentication to Identity Security Cloud");
    expect(xml).toMatch(/TOC \\o "1-3"/);
  });

  it("asks Word to refresh fields on open", async () => {
    const { zip } = await sow();
    expect(await zip.file("word/settings.xml")!.async("string")).toContain("updateFields");
  });

  it("lists engagement assumptions and out-of-scope clauses from the calculator", () => {
    const p = scoped();
    const e = calculate(p);
    expect(outOfScope(p, e).some((l) => /certifications/i.test(l))).toBe(true);
    expect(engagementAssumptions(p, e).length).toBeGreaterThan(0);
  });

  it("is well-formed XML", async () => {
    const { xml } = await sow();
    const tags = [...xml.matchAll(/<(\/?)(w:(?:p|tbl|tr|tc|sdt|sdtContent))\b[^>]*?(\/?)>/g)];
    const stack: string[] = [];
    for (const [, close, name, self] of tags) {
      if (self) continue;
      if (!close) stack.push(name);
      else expect(stack.pop()).toBe(name);
    }
    expect(stack).toEqual([]);
  });
});
