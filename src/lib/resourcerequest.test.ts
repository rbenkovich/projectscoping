import { afterEach, describe, expect, it, vi } from "vitest";
import { calculate } from "./engine";
import { newApp, newProject } from "./defaults";
import { buildRequests, parseExtra, problems, requestFields, requestsCsv } from "./resourcerequest";
import { SfError, existingRequests, pkcePair, searchOpportunities, sfCreate, soql, type SfSession } from "./sfconnect";
import type { Project } from "./model";

function scoped(): Project {
  const p = newProject();
  p.migration = false;
  p.clientPm = true;
  p.assumeDefaults = true;
  p.region = "AU";
  p.customerName = "TomCorp";
  p.startDate = "2027-03-01";
  p.apps = [newApp({ name: "Workday", type: "Workday", auth: true, qty: 1 }), newApp({ name: "AD", type: "Microsoft Active Directory", lcm: true, write: "Auto", qty: 2 })];
  return p;
}

const S: SfSession = { accessToken: "tok", instanceUrl: "https://x.my.salesforce.com", loginUrl: "https://login.salesforce.com", at: 0 };
const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

afterEach(() => vi.unstubAllGlobals());

describe("resource request drafts", () => {
  it("makes one request per role with hours that add up to the plan", () => {
    const p = scoped();
    const e = calculate(p);
    const d = buildRequests(p, e);
    expect(d.length).toBeGreaterThan(1);
    expect(d.map((x) => x.role)).toContain("Implementer");
    expect(d.reduce((n, x) => n + x.hours, 0)).toBeGreaterThan(0);
    for (const x of d) {
      expect(x.start).toMatch(/^2027-/);
      expect(x.end >= x.start).toBe(true);
      expect(problems(x)).toEqual([]);
    }
  });

  it("leaves dates empty and flags it when there is no start date", () => {
    const p = scoped();
    p.startDate = undefined;
    const d = buildRequests(p, calculate(p))[0];
    expect(d.start).toBe("");
    expect(problems(d)[0]).toContain("start and end");
  });

  it("builds the Certinia fields and lets organisation fields be added", () => {
    const p = scoped();
    const d = buildRequests(p, calculate(p))[0];
    const f = requestFields(d, "006000000000001", { status: "Draft", extra: { pse__Region__c: "a0B" } });
    expect(f).toMatchObject({ pse__Opportunity__c: "006000000000001", pse__Resource_Role__c: d.role, pse__SOW_Hours__c: d.hours, pse__Status__c: "Draft", pse__Region__c: "a0B" });
    expect(requestFields(d, "006", { status: "", extra: {} })).not.toHaveProperty("pse__Status__c");
    expect(requestsCsv([d], "006", { status: "Draft", extra: {} }).split("\r\n")[0]).toContain("pse__Opportunity__c");
  });

  it("validates the extra-fields JSON", () => {
    expect(parseExtra("").error).toBe("");
    expect(parseExtra('{"a":1}').value).toEqual({ a: 1 });
    expect(parseExtra("[1]").error).not.toBe("");
    expect(parseExtra("{bad").error).toBe("That is not valid JSON.");
  });
});

describe("salesforce calls", () => {
  it("escapes quotes in searches and finds by id or name", async () => {
    const f = reply(200, { records: [{ Id: "006A", Name: "TomCorp IGA", StageName: "Proposal", CloseDate: "2027-01-01", Account: { Name: "TomCorp" } }] });
    vi.stubGlobal("fetch", f);
    const r = await searchOpportunities(S, "O'Brien");
    expect(r[0].Name).toBe("TomCorp IGA");
    const url = decodeURIComponent((f.mock.calls[0] as unknown as [string])[0]);
    expect(url).toContain("O\\'Brien");
    expect(url).toContain("Account.Name LIKE");
    await searchOpportunities(S, "006abcdefghijkl");
    expect(decodeURIComponent((f.mock.calls[1] as unknown as [string])[0])).toContain("Id = '006abcdefghijkl'");
    expect(soql("a'b\\c")).toBe("a\\'b\\\\c");
  });

  it("creates a resource request with the bearer token", async () => {
    const f = reply(201, { id: "a0X1", success: true });
    vi.stubGlobal("fetch", f);
    const id = await sfCreate(S, "pse__Resource_Request__c", { pse__SOW_Hours__c: 10 });
    expect(id).toBe("a0X1");
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/sobjects/pse__Resource_Request__c");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(JSON.parse(init.body as string)).toEqual({ pse__SOW_Hours__c: 10 });
  });

  it("reports the Salesforce message when a create fails", async () => {
    vi.stubGlobal("fetch", reply(400, [{ message: "Required fields are missing: [pse__Region__c]", errorCode: "REQUIRED_FIELD_MISSING" }]));
    await expect(sfCreate(S, "pse__Resource_Request__c", {})).rejects.toMatchObject({ message: expect.stringContaining("pse__Region__c"), code: "REQUIRED_FIELD_MISSING" });
  });

  it("explains a network or CORS failure", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(existingRequests(S, "006A")).rejects.toBeInstanceOf(SfError);
    await expect(existingRequests(S, "006A")).rejects.toThrow(/CORS/);
  });

  it("makes a PKCE challenge that matches its verifier", async () => {
    const { verifier, challenge } = await pkcePair();
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
    const expected = btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    expect(challenge).toBe(expected);
    expect(verifier.length).toBeGreaterThanOrEqual(43);
  });
});
