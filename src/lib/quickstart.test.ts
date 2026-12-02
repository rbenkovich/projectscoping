import { describe, expect, it } from "vitest";
import { applyFindings, detect, mergeFindings, quantityNear } from "./quickstart";
import { newProject } from "./defaults";

const qtyOf = (text: string, type: string) => {
  const f = detect(text, "t").find((x) => x.id === `app:${type}`);
  return f ? Number(f.payload.qty) : undefined;
};

describe("application quantities from context", () => {
  it("reads numbers and number words before the system", () => {
    expect(qtyOf("We have 5 active directories to onboard", "Microsoft Active Directory")).toBe(5);
    expect(qtyOf("Provision to five Active Directory domains", "Microsoft Active Directory")).toBe(5);
    expect(qtyOf("3 separate Workday tenants", "Workday")).toBe(3);
    expect(qtyOf("Two Salesforce orgs", "Salesforce")).toBe(2);
    expect(qtyOf("10x AWS accounts", "Amazon Web Services")).toBe(10);
    expect(qtyOf("They run 4 instances of Workday", "Workday")).toBe(4);
  });

  it("reads numbers after the system", () => {
    expect(qtyOf("Active Directory x5 for provisioning", "Microsoft Active Directory")).toBe(5);
    expect(qtyOf("Okta (3 tenants) is the IdP", "Okta")).toBe(3);
    expect(qtyOf("Active Directory (4) and Salesforce", "Microsoft Active Directory")).toBe(4);
    expect(qtyOf("Active Directory: 6 forests", "Microsoft Active Directory")).toBe(6);
    expect(qtyOf("Active Directory across 7 domains", "Microsoft Active Directory")).toBe(7);
  });

  it("takes the largest quantity when a system is mentioned several times", () => {
    expect(qtyOf("We use Active Directory. Later: 5 active directories in total.", "Microsoft Active Directory")).toBe(5);
  });

  it("does not invent quantities from nearby numbers", () => {
    expect(qtyOf("Workday and 2 disconnected applications", "Workday")).toBe(1);
    expect(qtyOf("Workday, 2 apps via ticketing", "Workday")).toBe(1);
    expect(qtyOf("In 2024 Workday went live", "Workday")).toBe(1);
    expect(qtyOf("Provision to Active Directory, Salesforce and Slack", "Salesforce")).toBe(1);
    expect(quantityNear("Meet in week 3, Workday", 17, 7)).toBeNull();
  });

  it("adds the stated number of applications and keeps the largest across documents", () => {
    const a = detect("Workday is the HR source. 5 active directories need provisioning.", "email");
    const b = detect("Active Directory (2 domains)", "notes");
    const merged = mergeFindings([a, b]);
    const ad = merged.find((f) => f.id === "app:Microsoft Active Directory")!;
    expect(ad.payload.qty).toBe(5);
    expect(ad.label).toBe("5 x Active Directory");
    expect(ad.sources).toEqual(["email", "notes"]);
    const { project } = applyFindings(newProject(), merged);
    expect(project.apps.find((x) => x.type === "Microsoft Active Directory")?.qty).toBe(5);
    expect(project.apps.find((x) => x.type === "Workday")?.qty).toBe(1);
  });

  it("captures a count of unnamed applications so none are lost", () => {
    const f = detect("Workday as the HR source plus 12 other SaaS applications and 2 disconnected apps.", "t");
    const other = f.find((x) => x.id === "app:other")!;
    expect(other.payload.qty).toBe(12);
    expect(f.find((x) => x.kind === "disconnected")?.payload.n).toBe(2);
    const { project, notes } = applyFindings(newProject(), f);
    const line = project.apps.find((a) => a.name === "Other applications")!;
    expect(line.qty).toBe(12);
    expect(line.type).toBe("");
    expect(notes.some((n) => /12 other applications/.test(n))).toBe(true);
    expect(detect("Workday and 2 disconnected applications", "t").some((x) => x.id === "app:other")).toBe(false);
  });

  it("raises the quantity of an application that is already in the scope", () => {
    const p = newProject();
    const first = applyFindings(p, detect("Active Directory", "a")).project;
    expect(first.apps[0].qty).toBe(1);
    const r = applyFindings(first, detect("Actually 5 active directories", "b"));
    expect(r.project.apps.find((x) => x.type === "Microsoft Active Directory")?.qty).toBe(5);
    expect(r.notes.some((n) => /raised from 1 to 5/.test(n))).toBe(true);
  });
});
