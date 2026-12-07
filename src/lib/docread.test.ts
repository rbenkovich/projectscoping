import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyFindings, detect, mergeFindings, type Finding } from "./quickstart";
import { listedApps, prepare, readStructure } from "./docread";
import { newProject } from "./defaults";

const fixture = (name: string) => readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), "utf8");
const app = (f: Finding[], id: string) => f.find((x) => x.id === id);
const qty = (f: Finding[], id: string) => Number(app(f, id)?.payload.qty);

describe("row numbers are not quantities", () => {
  it("reads '6 Workday sources' as six and '06 Workday' as one", () => {
    expect(qty(detect("We have 6 Workday sources to connect.", "t"), "app:Workday")).toBe(6);
    expect(qty(detect("06 Workday", "t"), "app:Workday")).toBe(1);
    expect(qty(detect("App # 06 Workday HR", "t"), "app:Workday")).toBe(1);
    expect(qty(detect("Item 6: Workday", "t"), "app:Workday")).toBe(1);
  });

  it("ignores list markers and ordinals in numbered lists", () => {
    const list = "Applications:\n1. Active Directory\n2. Salesforce\n3. Okta\n4) Snowflake\n5. AWS";
    const f = detect(list, "t");
    for (const id of ["app:Microsoft Active Directory", "app:Salesforce", "app:Okta", "app:Snowflake", "app:Amazon Web Services"]) expect(qty(f, id)).toBe(1);
  });

  it("ignores unpunctuated row numbers that run in sequence", () => {
    const f = detect("1 Active Directory\n2 Salesforce\n3 Okta\n4 Snowflake", "t");
    for (const id of ["app:Microsoft Active Directory", "app:Salesforce", "app:Okta", "app:Snowflake"]) expect(qty(f, id)).toBe(1);
  });

  it("still reads a real count that happens to start a line", () => {
    expect(qty(detect("3 Active Directory forests\nSalesforce", "t"), "app:Microsoft Active Directory")).toBe(3);
    expect(qty(detect("- 2 Salesforce orgs\n- 3 Okta tenants", "t"), "app:Salesforce")).toBe(2);
    expect(qty(detect("- 2 Salesforce orgs\n- 3 Okta tenants", "t"), "app:Okta")).toBe(3);
  });

  it("ignores section numbers and labels such as tier, week and phase", () => {
    expect(qty(detect("4.1 Active Directory\nTier 2 Salesforce\nWeek 6 Okta", "t"), "app:Microsoft Active Directory")).toBe(1);
    expect(qty(detect("Tier 2 Salesforce", "t"), "app:Salesforce")).toBe(1);
    expect(qty(detect("Week 6 Okta", "t"), "app:Okta")).toBe(1);
  });

  it("reads 'ten (10) Workday sources' once, not twice", () => {
    expect(qty(detect("ten (10) Workday sources", "t"), "app:Workday")).toBe(10);
  });

  it("handles table cells that were flattened onto separate lines", () => {
    const f = detect("App #\nApplication\n01\nActive Directory\nHybrid\n02\nSalesforce\nSaaS\n03\nOkta\n| 04 | Snowflake | Cloud |", "t");
    for (const id of ["app:Microsoft Active Directory", "app:Salesforce", "app:Okta", "app:Snowflake"]) expect(qty(f, id)).toBe(1);
  });

  it("blanks numbers without moving any text", () => {
    const text = prepare("01 Active Directory\n02 Salesforce");
    const { masked } = readStructure(text);
    expect(masked).toHaveLength(text.length);
    expect(masked.replace(/\s+/g, " ").trim()).toBe("Active Directory Salesforce");
  });
});

describe("totals are checked against what is named", () => {
  it("does not add other applications when the stated total is already named", () => {
    const text = "ten (10) priority target applications:\n01 Active Directory\n02 Entra ID\n03 ServiceNow\n04 Salesforce\n05 SAP S/4HANA\n06 AWS IAM Identity Center\n07 Snowflake\n08 Workday Financials\n09 GitHub\n10 Atlassian Cloud";
    const f = detect(text, "t");
    expect(app(f, "app:other")).toBeUndefined();
    expect(f.filter((x) => x.kind === "app")).toHaveLength(10);
  });

  it("adds only the applications that are not named", () => {
    const f = detect("Workday is the HR source. There are 12 target applications including Active Directory and Salesforce.", "t");
    expect(qty(f, "app:other")).toBe(10);
  });

  it("takes the largest repeated total, not the sum", () => {
    const f = detect("Scope: 8 applications. Phase 1 covers the 8 applications in scope. All 8 target systems need onboarding.", "t");
    expect(qty(f, "app:other")).toBe(8);
  });

  it("still adds 'other' applications on top of the named ones", () => {
    const f = detect("Active Directory plus 4 other SaaS applications and 4 additional applications", "t");
    expect(qty(f, "app:other")).toBe(8);
  });
});

describe("sources", () => {
  it("adds every HR system named together as a source", () => {
    const f = detect("Workday and SuccessFactors are our authoritative sources.", "t");
    expect(app(f, "app:Workday")?.payload.auth).toBe(true);
    expect(app(f, "app:SuccessFactors")?.payload.auth).toBe(true);
  });

  it("does not make a second HR system a source when another is named as the source", () => {
    const f = detect("Oracle HCM is the authoritative source. Provision accounts into Workday and Active Directory.", "t");
    expect(app(f, "app:Oracle HCM Cloud")?.payload.auth).toBe(true);
    expect(app(f, "app:Workday")?.payload.auth).toBe(false);
  });

  it("keeps the count when the document states more sources than it names", () => {
    const f = detect("Workday is an authoritative source. We have three authoritative sources in total.", "t");
    expect(qty(f, "app:other-auth")).toBe(2);
    expect(app(f, "app:other-auth")?.payload.auth).toBe(true);
    const { project } = applyFindings(newProject(), f);
    expect(project.apps.filter((a) => a.auth).reduce((t, a) => t + a.qty, 0)).toBe(3);
  });

  it("does not read SAP SuccessFactors as SAP ERP", () => {
    const f = detect("SAP SuccessFactors is the authoritative HR source.", "t");
    expect(app(f, "app:SuccessFactors")?.payload.auth).toBe(true);
    expect(app(f, "app:SAP Direct")).toBeUndefined();
  });

  it("treats Workday Financials as a target, not an HR source", () => {
    const f = detect("SuccessFactors is the authoritative source. Provision to Workday Financials.", "t");
    expect(app(f, "app:Workday Accounts")?.payload.auth).toBe(false);
    expect(app(f, "app:Workday")).toBeUndefined();
  });

  it("sets two identity profiles when staff and contractors are separate populations", () => {
    const f = detect("SuccessFactors is the authoritative source for two distinct worker populations: permanent employees and contingent workers (contractors).", "t");
    const profiles = f.find((x) => x.kind === "profiles");
    expect(profiles?.payload.n).toBe(2);
    const { project } = applyFindings(newProject(), f);
    expect(project.apps.find((a) => a.auth)?.profiles).toBe(2);
  });

  it("does not add identity profiles without an authoritative source", () => {
    expect(detect("Contractors and employees need access reviews.", "t").some((x) => x.kind === "profiles")).toBe(false);
  });
});

describe("tables of applications", () => {
  it("lists applications that match no connector once each", () => {
    const text = "5. Applications to be Onboarded\nApplication/Service   Details\nAurion   Aurion is a payroll platform used by the business.\nFloorsense   Desk booking system for the whole office.\nContacts   CRM built on Oracle Database for entities.";
    const rows = listedApps(text);
    expect(rows.map((r) => r.name)).toEqual(["Aurion", "Floorsense", "Contacts"]);
    const f = detect(text, "t");
    expect(f.filter((x) => x.payload.listed)).toHaveLength(2);
    expect(app(f, "app:listed:contacts")?.payload.type).toBe("Oracle Database");
    expect(app(f, "app:Oracle Database")).toBeUndefined();
  });
});

describe("TomCorp RFQ (PDF text as the browser reads it)", () => {
  const f = detect(fixture("tomcorp-rfq.txt"), "TomCorp.pdf");
  const apps = f.filter((x) => x.kind === "app");

  it("finds SuccessFactors as the one authoritative source", () => {
    const auth = apps.filter((x) => x.payload.auth);
    expect(auth.map((x) => x.id)).toEqual(["app:SuccessFactors"]);
    expect(Number(auth[0].payload.qty)).toBe(1);
  });

  it("finds the ten target applications once each, with no row numbers read as quantities", () => {
    const targets = apps.filter((x) => !x.payload.auth);
    expect(targets.map((x) => x.id).sort()).toEqual(
      [
        "app:Amazon Web Services",
        "app:Atlassian Suite - Cloud",
        "app:GitHub",
        "app:Microsoft Active Directory",
        "app:Microsoft Entra ID",
        "app:Salesforce",
        "app:SAP Direct",
        "app:ServiceNow",
        "app:Snowflake",
        "app:Workday Accounts",
      ].sort(),
    );
    for (const t of targets) expect(Number(t.payload.qty)).toBe(1);
  });

  it("does not add other applications, a custom connector or a second source", () => {
    expect(app(f, "app:other")).toBeUndefined();
    expect(app(f, "app:Custom")).toBeUndefined();
    expect(apps.some((x) => x.payload.named)).toBe(false);
  });

  it("reads the two worker pipelines as two identity profiles", () => {
    expect(f.find((x) => x.kind === "profiles")?.payload.n).toBe(2);
  });

  it("builds a scope of one source and ten applications", () => {
    const { project } = applyFindings(newProject(), f);
    expect(project.apps).toHaveLength(11);
    expect(project.apps.reduce((t, a) => t + a.qty, 0)).toBe(11);
    const source = project.apps.find((a) => a.auth)!;
    expect(source.type).toBe("SuccessFactors");
    expect(source.profiles).toBe(2);
    expect(project.apps.find((a) => a.type === "ServiceNow")?.auth).toBeFalsy();
  });
});

describe("APRA RFQ", () => {
  const f = detect(fixture("apra-rfq.txt"), "APRA.pdf");
  const apps = f.filter((x) => x.kind === "app");

  it("has Oracle HCM as the single authoritative source", () => {
    expect(apps.filter((x) => x.payload.auth).map((x) => x.id)).toEqual(["app:Oracle HCM Cloud"]);
  });

  it("counts each listed application once and does not double count Contacts and Oracle Database", () => {
    const names = apps.map((x) => String(x.payload.label));
    for (const n of ["Active Directory", "Entra ID", "Aurion", "CyberArk", "Citrix Storefront", "APRANet", "Floorsense", "YSoft Printing", "Gallagher Command Centre", "Microsoft 365"]) expect(names).toContain(n);
    expect(apps.filter((x) => x.payload.type === "Oracle Database")).toHaveLength(1);
    for (const a of apps) expect(Number(a.payload.qty)).toBe(1);
  });

  it("merges with another document without inflating counts", () => {
    const merged = mergeFindings([f, detect(fixture("tomcorp-rfq.txt"), "TomCorp.pdf")]);
    expect(Number(merged.find((x) => x.id === "app:Microsoft Active Directory")!.payload.qty)).toBe(1);
  });
});

import { captionsText } from "./extract";
describe("captions", () => {
  it("keeps speech and speakers and drops timings", () => {
    const out = captionsText("WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.000\n<v Sam Lee>We have 6 Workday sources.</v>\n\n2\n00:00:05.000 --> 00:00:06.000\n<v Ana>OK</v>\n");
    expect(out).toBe("Sam Lee: We have 6 Workday sources.\n\nAna: OK");
  });
});
