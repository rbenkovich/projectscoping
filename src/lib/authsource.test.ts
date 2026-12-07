import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calculate } from "./engine";
import { newApp, newProject } from "./defaults";
import { groups, buildSummaryPdf } from "./pdf";
import { buildKickoffBrief } from "./kickoffbrief";
import { packSystems } from "./handover";
import { applyFindings, detect } from "./quickstart";
import type { Project } from "./model";

function scoped(): Project {
  const p = newProject();
  p.migration = false;
  p.clientPm = true;
  p.assumeDefaults = true;
  p.region = "AU";
  p.customerName = "TomCorp";
  p.authSourceName = "Microsoft Entra ID";
  p.apps = [
    newApp({ name: "Workday", type: "Workday", auth: true, qty: 1 }),
    newApp({ name: "AD", type: "Microsoft Active Directory", lcm: true, write: "Auto", qty: 1, authSource: true }),
    newApp({ name: "Okta", type: "Okta", write: "Auto", qty: 1, authSource: true }),
  ];
  return p;
}

describe("only the selected authentication source is an authentication source", () => {
  it("documents list the one chosen source, even if app lines carry the old flag", () => {
    const p = scoped();
    const auth = groups(p).find((g) => g.title === "Authentication Sources")!;
    expect(auth.apps.map((a) => a.name)).toEqual(["Microsoft Entra ID"]);
    const data = groups(p).find((g) => g.title === "Original Data Sources")!;
    expect(data.apps.map((a) => a.name)).toEqual(["AD", "Okta"]);
  });

  it("lists no authentication source when none is selected", () => {
    const p = scoped();
    p.authSourceName = null;
    expect(groups(p).find((g) => g.title === "Authentication Sources")?.apps ?? []).toEqual([]);
  });

  it("the kickoff pack names only the selected source as authentication", async () => {
    const p = scoped();
    expect(packSystems(p).filter((a) => a.id === "auth-source")).toHaveLength(1);
    expect((await buildKickoffBrief(p, calculate(p))).size).toBeGreaterThan(3000);
  });

  it("document analysis no longer flags directory apps as authentication sources", () => {
    const p = newProject();
    const found = detect("We use Microsoft Active Directory (3000 accounts) and Okta for sign-in.", "notes");
    expect(found.some((f) => f.kind === "app")).toBe(true);
    const out = applyFindings(p, found);
    expect(out.project.apps.some((a) => a.authSource)).toBe(false);
  });

  it("builds the budgetary pdf with a long total", async () => {
    const p = scoped();
    p.params.currency = "KRW";
    p.params.fxRate = 1400;
    const pdf = await buildSummaryPdf(p, calculate(p));
    writeFileSync("/tmp/bq.pdf", Buffer.from(pdf.output("arraybuffer")));
    expect(pdf.getNumberOfPages()).toBeGreaterThan(0);
  });
});
