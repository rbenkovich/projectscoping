import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { calculate } from "./engine";
import { newApp, newProject } from "./defaults";
import { assignmentsCsv, buildPackZip, forecastRows, packJson, tasksCsv, wbsRows, readmeText } from "./handover";
import { buildKickoffBrief } from "./kickoffbrief";
import { buildTimeline } from "./timeline";

function scoped() {
  const p = newProject();
  p.title = "UoO Phase 1";
  p.customerName = "UoO Phase 1";
  p.migration = false;
  p.clientPm = true;
  p.params.pace = "medium";
  p.startDate = "2027-01-11";
  p.apps = [
    newApp({ name: "HR", type: "Workday", auth: true, qty: 1 }),
    newApp({ name: "AD", type: "Microsoft Active Directory", lcm: true, ar: true, qty: 2 }),
  ];
  p.handover = { oppId: "0061U00001AbCdE", manager: "Sam Lee", closedOn: "2026-12-03", closedWon: true };
  return p;
}

describe("handover pack", () => {
  it("builds a WBS whose parents roll up their children", () => {
    const p = scoped();
    const e = calculate(p);
    const rows = wbsRows(p, buildTimeline(p, e));
    const tops = rows.filter((r) => r.level === 1);
    expect(tops[0].id).toBe("1");
    for (const top of tops) {
      const kids = rows.filter((r) => r.parent === top.id);
      expect(kids.length).toBeGreaterThan(0);
      expect(top.hours).toBe(kids.reduce((n, k) => n + k.hours, 0));
    }
    expect(rows[0].start).toBe("2027-01-11");
  });

  it("forecasts every role's hours across the project weeks without losing any", () => {
    const p = scoped();
    const e = calculate(p);
    const f = forecastRows(e);
    expect(f.every((r) => r.weekly.length === Math.round(e.weeks))).toBe(true);
    for (const r of f) expect(r.weekly.reduce((n, h) => n + h, 0)).toBe(r.hours);
    expect(f.reduce((n, r) => n + r.hours, 0)).toBe(Math.round(e.totalHours));
  });

  it("writes Certinia headers in the expected order", () => {
    const p = scoped();
    const e = calculate(p);
    expect(tasksCsv(p, e).split("\r\n")[0]).toBe("WBS,Parent WBS,Name,pse__Description__c,pse__Start_Date_Time__c,pse__End_Date_Time__c,pse__Planned_Hours__c,pse__Project__c");
    expect(assignmentsCsv(p, e).split("\r\n")[0]).toContain("pse__Scheduled_Hours__c");
    const json = packJson(p, e);
    expect(json.oppId).toBe("0061U00001AbCdE");
    expect(json.wbs.length).toBeGreaterThan(0);
  });

  it("names the Closed Won date and opportunity in the README", () => {
    const p = scoped();
    const e = calculate(p);
    const text = readmeText(p, e, p.handover!.oppId);
    expect(text).toContain("Opportunity: 0061U00001AbCdE (Closed Won 2026-12-03)");
    expect(text).toContain("Certinia (FinancialForce) PSA");
  });

  it("builds the kickoff brief and a zip with all eight files", async () => {
    const p = scoped();
    const e = calculate(p);
    const brief = await buildKickoffBrief(p, e);
    expect(brief.size).toBeGreaterThan(1000);
    const zip = await JSZip.loadAsync(await buildPackZip(p, e, brief).then((b) => b.arrayBuffer()));
    expect(Object.keys(zip.files).sort()).toEqual([
      "README.txt",
      "certinia-assignments.csv",
      "certinia-project-tasks.csv",
      "certinia-project.csv",
      "delivery-readiness-pack.json",
      "key-assumptions.txt",
      "kickoff-brief.docx",
      "resource-forecast.csv",
    ]);
  });
});
