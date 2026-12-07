import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calculate } from "./engine";
import { newApp, newProject } from "./defaults";
import { buildQuestions, defaultIntro, questionsText } from "./questions";
import { questionsDoc } from "./questionsdoc";
import type { Project } from "./model";

function scoped(): Project {
  const p = newProject();
  p.migration = false;
  p.clientPm = null;
  p.assumeDefaults = true;
  p.region = "AU";
  p.apps = [
    newApp({ name: "Workday", type: "Workday", auth: true, qty: 1 }),
    newApp({ name: "AD", type: "Microsoft Active Directory", lcm: true, write: "Auto", qty: 3 }),
    newApp({ name: "SAP", type: "SAP Direct", ar: true, write: "NA", qty: 1 }),
  ];
  return p;
}
const ids = (p: Project, text = "") => buildQuestions(p, calculate(p), text).questions.map((q) => q.id);

describe("questions for the customer", () => {
  it("asks about what is not known", () => {
    const got = ids(scoped());
    for (const id of ["systems-detail", "systems-instances", "provisioning-method", "identity-types", "start-date", "success", "pm", "compliance"]) expect(got).toContain(id);
  });

  it("flags unconfirmed assumed values as assumed and counts as confirm", () => {
    const p = scoped();
    const qs = buildQuestions(p, calculate(p)).questions;
    expect(qs.find((q) => q.id === "lcm-events")?.basis).toBe("assumed");
    expect(qs.find((q) => q.id === "systems-instances")?.basis).toBe("confirm");
    expect(qs.find((q) => q.id === "systems-instances")?.text).toContain("3 separate AD systems");
  });

  it("skips topics the documents already answer", () => {
    const p = scoped();
    const text = "Go-live is planned for 1 July 2027 with a start date of 1 March. Contractors and temporary staff are in scope. The security review must follow APRA CPS 234. Success criteria: automated joiner and leaver. Budget of $400k. Workday runs in the cloud, version 2024R1. Project manager provided.";
    const r = buildQuestions(p, calculate(p), text);
    const got = r.questions.map((q) => q.id);
    for (const id of ["start-date", "identity-types", "compliance", "success", "budget", "pm"]) expect(got).not.toContain(id);
    expect(r.covered.length).toBeGreaterThan(5);
    expect(r.hadSources).toBe(true);
  });

  it("shows where a covered topic was found and keeps the question to ask anyway", () => {
    const p = scoped();
    const r = buildQuestions(p, calculate(p), "The programme must meet APRA CPS 234 before go-live.");
    const c = r.covered.find((x) => x.id === "compliance")!;
    expect(c.evidence).toContain("APRA CPS 234");
    expect(c.question.text).toContain("regulations or standards");
  });

  it("treats a recorded start date as answered", () => {
    const p = scoped();
    p.startDate = "2027-03-01";
    expect(ids(p)).not.toContain("start-date");
  });

  it("only asks the pm question when it is unknown", () => {
    const p = scoped();
    p.clientPm = true;
    expect(ids(p)).not.toContain("pm");
  });

  it("asks about deferred items and the authoritative source when missing", () => {
    const p = scoped();
    p.apps[2].phase2 = true;
    p.apps[2].qty = 0;
    expect(ids(p)).toContain("phase2-confirm");
    p.apps[0].auth = false;
    expect(ids(p)).toContain("auth-source");
  });

  it("asks about migration only when relevant", () => {
    const p = scoped();
    expect(ids(p)).not.toContain("migration");
    p.migration = null;
    expect(ids(p)).toContain("migration");
    p.migration = true;
    expect(ids(p)).toContain("migration-detail");
  });

  it("includes access request and certification questions only when in scope", () => {
    const p = scoped();
    expect(ids(p)).toContain("ar-approvals");
    p.apps.forEach((a) => (a.ar = false));
    expect(ids(p)).not.toContain("ar-approvals");
  });

  it("works on the TomCorp RFQ and keeps the list short", () => {
    const text = readFileSync(new URL("./__fixtures__/tomcorp-rfq.txt", import.meta.url), "utf8");
    const p = scoped();
    const withDoc = buildQuestions(p, calculate(p), text);
    const without = buildQuestions(p, calculate(p));
    expect(withDoc.questions.length).toBeLessThan(without.questions.length);
  });

  it("builds a plain-text email and a Word file", async () => {
    const p = scoped();
    p.customerName = "TomCorp";
    const qs = buildQuestions(p, calculate(p)).questions;
    const txt = questionsText(p, qs, { includeWhy: true, intro: defaultIntro(p) });
    expect(txt).toContain("Subject: Questions to finalise the scope for TomCorp");
    expect(txt).toContain("1. ");
    expect(txt).toContain("Why we ask:");
    const blob = await questionsDoc(p, qs, { includeWhy: false, intro: defaultIntro(p) });
    expect(blob.size).toBeGreaterThan(3000);
  });
});
