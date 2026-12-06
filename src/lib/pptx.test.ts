// @ts-nocheck
import { readFileSync, writeFileSync } from "node:fs";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { calculate } from "./engine";
import { newApp, newProject } from "./defaults";
import { buildDeck, planDeck } from "./pptx";

function scoped() {
  const p = newProject();
  p.migration = false;
  p.clientPm = true;
  p.customerName = "Acme Corporation";
  p.startDate = "2027-02-01";
  p.params.pace = "medium";
  p.apps = [
    newApp({ name: "Workday HR", type: "Workday", auth: true, qty: 1 }),
    newApp({ name: "Active Directory", type: "Microsoft Active Directory", lcm: true, ar: true, qty: 6 }),
    newApp({ name: "ServiceNow", type: "ServiceNow", ar: true, qty: 1 }),
  ];
  return p;
}

const template = () => {
  const b = readFileSync(new URL("../assets/proposal-template.pptx", import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

describe("powerpoint deck", () => {
  it("plans no pricing slides when pricing is off", () => {
    const p = scoped();
    const e = calculate(p);
    const withPrice = planDeck(p, e, { pricing: true, hours: true }).map((s) => s.title);
    const without = planDeck(p, e, { pricing: false, hours: false }).map((s) => s.title);
    expect(withPrice).toContain("Resourcing and fees");
    expect(without).not.toContain("Resourcing and fees");
    expect(without).not.toContain("Effort by area");
  });

  it("follows the proposal storyline on the SailPoint template", () => {
    const p = scoped();
    const e = calculate(p);
    const titles = planDeck(p, e, { pricing: true, hours: false }).map((s) => s.title);
    expect(titles[0]).toBe("Title");
    expect(titles[1]).toBe("Table of Contents");
    for (const s of ["Executive Summary", "Implementation Approach", "Delivery Model", "Investment", "Key Risks & Assumptions"]) expect(titles).toContain(s);
    expect(titles[titles.length - 1]).toBe("Thank you");
    const noPrice = planDeck(p, e, { pricing: false, hours: false }).map((s) => s.title);
    expect(noPrice).not.toContain("Investment");
  });

  it("builds a valid package from the template", async () => {
    const p = scoped();
    const e = calculate(p);
    const blob = await buildDeck(p, e, { pricing: true, hours: true }, template());
    const buf = Buffer.from(await blob.arrayBuffer());
    if (process.env.DECK_OUT) writeFileSync(process.env.DECK_OUT, buf);
    const zip = await JSZip.loadAsync(buf);
    const n = planDeck(p, e, { pricing: true, hours: true }).length;
    const slides = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f));
    expect(slides.length).toBe(n);
    const pres = await zip.file("ppt/presentation.xml")!.async("string");
    expect((pres.match(/<p:sldId /g) ?? []).length).toBe(n);
    const s1 = await zip.file("ppt/slides/slide1.xml")!.async("string");
    expect(s1).toContain("Acme Corporation");
    expect(await zip.file("ppt/slides/slide2.xml")!.async("string")).not.toContain("undefined");
  });
});
