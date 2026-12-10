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

  it("reads an authoritative source named in a document and does not treat an identity platform as one", () => {
    const amsa = "Microsoft Entra ID as the Identity Management platform: Establishes a baseline platform as the single source of truth for identity. ServiceNow for access requests. Aurion (HR System) as the HR Source of Truth: Integrates staff lifecycle events. HR System Integration (Aurion). Aurion HR system integration with automated provisioning. Connect HR systems to automatically provision.";
    const a = detect(amsa, "amsa.pdf");
    const aurion = a.find((f) => f.id === "app:named:aurion")!;
    expect(aurion.payload.auth).toBe(true);
    expect(aurion.payload.label).toBe("Aurion");
    expect(a.find((f) => f.id === "app:Microsoft Entra ID")?.payload.auth).toBeFalsy();
    const { project, notes } = applyFindings(newProject(), a);
    const line = project.apps.find((x) => x.name === "Aurion")!;
    expect(line.auth).toBe(true);
    expect(line.type).toBe("");
    expect(notes.some((n) => /Aurion is named as the authoritative source/.test(n))).toBe(true);

    const apra = "Authoritative Source Integration with systems of record such as Oracle HCM / HR systems. Oracle HCM is the Authoritative source of employee information. The current landscape includes Oracle HCM as the authoritative source for workforce identities. Aurion is a payroll platform. Implement the platform leveraging Oracle HCM as the authoritative source for the User and Identity data.";
    const b = detect(apra, "apra.pdf");
    const hcm = b.find((f) => f.id === "app:Oracle HCM Cloud")!;
    expect(hcm.payload.auth).toBe(true);
    expect(b.some((f) => /aurion/i.test(f.id))).toBe(false);
    expect(applyFindings(newProject(), b).project.apps.find((x) => x.type === "Oracle HCM Cloud")?.auth).toBe(true);
  });

  it("names a staff repository and marks an existing application as authoritative", () => {
    const f = detect("The staff repository is Chris21, and it is the source of truth for employees.", "notes");
    expect(f.find((x) => x.id === "app:named:chris21")?.payload.auth).toBe(true);
    const p = applyFindings(newProject(), detect("Active Directory and Salesforce", "a")).project;
    const again = applyFindings(p, detect("Active Directory is the authoritative source for staff.", "b"));
    expect(again.project.apps.find((x) => x.type === "Microsoft Active Directory")?.auth).toBe(true);
    expect(again.project.apps).toHaveLength(2);
  });

  it("raises the quantity of an application that is already in the scope", () => {
    const p = newProject();
    const first = applyFindings(p, detect("Active Directory", "a")).project;
    expect(first.apps[0].qty).toBe(1);
    const r = applyFindings(first, detect("Actually 5 active directories", "b"));
    expect(r.project.apps.find((x) => x.type === "Microsoft Active Directory")?.qty).toBe(5);
    expect(r.notes.some((n) => /raised from 1 to 5/.test(n))).toBe(true);
  });

  it("parses structured free-text scope with HR profiles, Forms in ISC, 11 downstream apps, LCS counts, and certs/provisioning only", () => {
    const notes = `-----------------------
HR Sources & Identities
- SAP SuccessFactors
  - Staff (Clinical and Non-Clinical)
  - Students
- Forms in ISC
  - Volunteers
  - Contractors

Downstream Apps - 11 total
1. AD
2. Exchange365 - Main App
3. O365 - Disconnect Sessions App
4. Cerner
5. HMS
6. Sybase
7. MAQS
8. Karisma
9. Rhapsody
10. HealthTrack
11. Gallagher

Functionality 
- Provisioning
  - Contractors - 2 LCS
  - Staff - 5 LCS
  - Students, Volunteers - 3 LCS
  - Attribute Sync
- Access Certs - currently manual
  - Define a pilot UAR for phase 1
-------------------`;
    const findings = detect(notes, "notes");
    expect(findings.some((f) => f.id === "app:other")).toBe(false);

    const { project } = applyFindings(newProject(), findings);
    const auths = project.apps.filter((a) => a.auth);
    const targets = project.apps.filter((a) => !a.auth);

    // Authoritative source: SuccessFactors only (2 profiles); Forms in ISC goes to Workflows & Forms (line 79), NOT as an app
    expect(auths).toHaveLength(1);
    const sf = auths.find((a) => a.type === "SuccessFactors")!;
    expect(sf.profiles).toBe(2);
    expect(project.apps.some((a) => /forms|nelm/i.test(a.name) || a.type === "NELM")).toBe(false);
    expect(project.inputs[79]).toBe(1);

    // All 11 downstream apps onboarded with smart connector assumptions + Web Services fallback
    expect(targets).toHaveLength(11);
    expect(targets.find((a) => a.name === "AD")?.type).toBe("Microsoft Active Directory");
    expect(targets.find((a) => a.name.startsWith("Exchange365"))?.type).toBe("Microsoft Entra ID");
    expect(targets.find((a) => a.name.startsWith("O365"))?.type).toBe("Microsoft Entra ID");
    expect(targets.find((a) => a.name === "Cerner")?.type).toBe("Cerner Healthcare");
    expect(targets.find((a) => a.name === "Sybase")?.type).toBe("Sybase (SAP ASE)");
    for (const unknown of ["HMS", "MAQS", "Karisma", "Rhapsody", "HealthTrack", "Gallagher"]) {
      expect(targets.find((a) => a.name === unknown)?.type).toBe("Web Services/REST/SaaS Connectivity");
    }

    // Provisioning and Certifications only (no PWD, AR, or SOD)
    for (const t of targets) {
      expect(t.lcm).toBe(true);
      expect(t.certs).toBe(true);
      expect(t.write).toBe("Auto");
      expect(t.pwd).toBe(false);
      expect(t.ar).toBe(false);
      expect(t.sod).toBe(false);
    }

    // 2 + 5 + 3 = 10 LCS total (engine adds extraProfiles * 2 on top of inputs[53])
    const extraProfiles = auths.reduce((s, a) => s + Math.max(0, (a.profiles ?? 1) - 1), 0);
    expect((project.inputs[53] ?? 0) + extraProfiles * 2).toBe(10);
  });

  it("allocates offshore implementer and default hourly rates from free text", () => {
    const text = "Workday as HR source, AD provisioning. hours and will be 175 rate for offshore implementer, 250 rate for onshore PM + SA";
    const findings = detect(text, "notes");
    expect(findings.find((f) => f.id === "rates:offshore")?.payload).toEqual({ offshoreImp: 1, offshoreRate: 175 });
    expect(findings.find((f) => f.id === "rates:hourly")?.payload).toEqual({ hourlyRate: 250 });

    const { project } = applyFindings(newProject(), findings);
    expect(project.params.hourlyRate).toBe(250);
    expect(project.params.offshoreImp).toBe(1);
    expect(project.params.impCount).toBeGreaterThanOrEqual(1);
    expect(project.params.roleRates.impo).toBe(175);

    // Also handles dollar signs and role-first phrasing
    const f2 = detect("2 offshore implementers at $160, blended rate $280", "notes");
    expect(f2.find((f) => f.id === "rates:offshore")?.payload).toEqual({ offshoreImp: 2, offshoreRate: 160 });
    expect(f2.find((f) => f.id === "rates:hourly")?.payload).toEqual({ hourlyRate: 280 });
  });

  it("never groups named apps in standalone numbered lists or comma-separated lists and assigns Web Services when unknown", () => {
    const noHeading = `1. AD\n2. Exchange365 - Main App\n3. O365 - Disconnect Sessions App\n4. Cerner\n5. HMS\n6. Sybase\n7. MAQS\n8. Karisma\n9. Rhapsody\n10. HealthTrack\n11. Gallagher`;
    const { project } = applyFindings(newProject(), detect(noHeading, "notes"));
    expect(project.apps).toHaveLength(11);
    expect(project.apps.every((a) => a.qty === 1)).toBe(true);
    for (const u of ["HMS", "MAQS", "Karisma", "Rhapsody", "HealthTrack", "Gallagher"]) {
      expect(project.apps.find((a) => a.name === u)?.type).toBe("Web Services/REST/SaaS Connectivity");
    }

    const commaList = `Applications in scope\nAD, Cerner, HMS, MAQS, Karisma`;
    const p2 = applyFindings(newProject(), detect(commaList, "notes")).project;
    expect(p2.apps).toHaveLength(5);
    expect(p2.apps.every((a) => a.qty === 1)).toBe(true);
    expect(p2.apps.find((a) => a.name === "MAQS")?.type).toBe("Web Services/REST/SaaS Connectivity");
    expect(p2.apps.find((a) => a.name === "Karisma")?.type).toBe("Web Services/REST/SaaS Connectivity");
  });
});
