import { describe, expect, it } from "vitest";
import { newProject } from "./defaults";
import {
  autoApplicable,
  countryOfDomain,
  extractSiteIdentity,
  findLogoMatches,
  logoKey,
  logoStatus,
  nameRelation,
  strictNorm,
  toCheck,
  verifyDomain,
  type Deps,
  type EvidenceInput,
} from "./logoverify";

const base: EvidenceInput = { customer: "Apex Group", region: "AU", domain: "apexgroup.com.au", site: null, wikidata: null, directory: null, known: null };

describe("name matching", () => {
  it("keeps group and holdings so look-alike businesses do not match", () => {
    expect(strictNorm("Apex Group")).toBe("apexgroup");
    expect(nameRelation("Apex Plumbing Supplies", "Apex Group")).toBe("none");
    expect(nameRelation("Apex Group Pty Ltd", "Apex Group")).toBe("exact");
  });

  it("treats a longer official name as a close match, not a clash", () => {
    expect(nameRelation("Woolworths Group", "Woolworths")).toBe("close");
    expect(nameRelation("Wo", "Woolworths")).toBe("none");
  });

  it("reads the country from a country-code domain", () => {
    expect(countryOfDomain("apexgroup.com.au")).toBe("AU");
    expect(countryOfDomain("example.co.uk")).toBe("GB");
    expect(countryOfDomain("example.com")).toBeNull();
  });
});

describe("verifyDomain", () => {
  it("is verified with a site match and an independent source", () => {
    const v = verifyDomain({
      ...base,
      site: { names: ["Apex Group"], country: "AU" },
      wikidata: { label: "Apex Group", description: "Australian financial services company", website: "https://www.apexgroup.com.au/" },
    });
    expect(v.confidence).toBe("verified");
    expect(v.evidence.filter((e) => e.ok).map((e) => e.key)).toEqual(["site", "wikidata"]);
    expect(v.description).toContain("Australian");
  });

  it("is only likely when the site matches and nothing independent agrees", () => {
    const v = verifyDomain({ ...base, site: { names: ["Apex Group"], country: "AU" } });
    expect(v.confidence).toBe("likely");
  });

  it("is unverified when the website names a different business", () => {
    const v = verifyDomain({ ...base, customer: "Apex Plumbing Supplies", site: { names: ["Apex Group", "Home"], country: "AU" }, directory: { name: "Apex Group", domain: "apexgroup.com.au" } });
    expect(v.confidence).toBe("unverified");
    expect(v.evidence.find((e) => e.key === "site")!.ok).toBe(false);
  });

  it("is unverified for a name-only guess", () => {
    expect(verifyDomain(base).confidence).toBe("unverified");
  });

  it("caps a country clash at likely", () => {
    const v = verifyDomain({
      ...base,
      region: "US",
      site: { names: ["Apex Group"], country: "AU" },
      wikidata: { label: "Apex Group", description: "", website: "apexgroup.com.au" },
    });
    expect(v.confidence).toBe("likely");
    expect(v.evidence.find((e) => e.key === "country")!.text).toMatch(/Australia.*United States/);
  });

  it("treats a different Wikidata website as a conflict", () => {
    const v = verifyDomain({
      ...base,
      site: { names: ["Apex Group"], country: "AU" },
      wikidata: { label: "Apex Group", description: "", website: "https://apex.example.org" },
    });
    expect(v.confidence).not.toBe("verified");
  });

  it("can be likely from two independent sources when the site cannot be read", () => {
    const v = verifyDomain({
      ...base,
      wikidata: { label: "Apex Group", description: "", website: "apexgroup.com.au" },
      directory: { name: "Apex Group", domain: "apexgroup.com.au" },
    });
    expect(v.confidence).toBe("likely");
  });

  it("uses the head office lookup as evidence", () => {
    const v = verifyDomain({ ...base, site: { names: ["Apex Group"], country: "AU" }, known: { officialName: "Apex Group Pty Ltd", domain: "apexgroup.com.au" } });
    expect(v.confidence).toBe("verified");
    expect(v.evidence.some((e) => e.key === "lookup")).toBe(true);
  });
});

describe("extractSiteIdentity", () => {
  it("collects names from og:site_name, JSON-LD and the title", () => {
    const html = `<html lang="en-AU"><head><title>Home | Apex Group</title><meta property="og:site_name" content="Apex Group">
      <script type="application/ld+json">{"@type":"Organization","name":"Apex Group Pty Ltd"}</script></head></html>`;
    const id = extractSiteIdentity(html, "apexgroup.com.au");
    expect(id.names).toEqual(expect.arrayContaining(["Apex Group", "Apex Group Pty Ltd", "Home"]));
    expect(id.country).toBe("AU");
  });
});

describe("findLogoMatches", () => {
  const deps = (over: Partial<Deps> = {}): Deps => ({
    directory: async () => [
      { name: "Apex Group", domain: "apexgroup.com.au" },
      { name: "Apex Plumbing Supplies", domain: "apexplumbing.com" },
    ],
    wikidata: async () => [{ label: "Apex Group", description: "financial services", website: "https://apexgroup.com.au" }],
    site: async (d) => (d === "apexgroup.com.au" ? { names: ["Apex Group"], country: "AU" } : { names: ["Apex Plumbing Supplies"], country: "US" }),
    logo: async (d) => `data:image/png;base64,${d}`,
    ...over,
  });

  it("ranks the verified website first and still lists the look-alike", async () => {
    const m = await findLogoMatches("Apex Group", "AU", null, deps());
    expect(m[0].domain).toBe("apexgroup.com.au");
    expect(m[0].confidence).toBe("verified");
    expect(autoApplicable(m[0])).toBe(true);
    const lookalike = m.find((x) => x.domain === "apexplumbing.com");
    expect(lookalike?.confidence).toBe("unverified");
  });

  it("does not auto-apply when nothing can be confirmed", async () => {
    const m = await findLogoMatches("Apex Group", "AU", null, deps({ wikidata: async () => [], directory: async () => [], site: async () => null }));
    expect(m.length).toBeGreaterThan(0);
    expect(autoApplicable(m[0])).toBe(false);
  });

  it("skips websites without a usable logo", async () => {
    const m = await findLogoMatches("Apex Group", "AU", null, deps({ logo: async (d) => (d === "apexgroup.com.au" ? null : "data:x") }));
    expect(m.some((x) => x.domain === "apexgroup.com.au")).toBe(false);
  });
});

describe("logoStatus", () => {
  const match = { domain: "apexgroup.com.au", name: "Apex Group", logo: "data:x", confidence: "verified" as const, evidence: [], description: "" };

  it("is none without a logo and confirmed for an uploaded one", () => {
    const p = newProject();
    expect(logoStatus(p, "Apex Group")).toBe("none");
    expect(logoStatus({ ...p, logo: "data:x" }, "Apex Group")).toBe("confirmed");
  });

  it("separates verified, unconfirmed, confirmed and stale", () => {
    const p = { ...newProject(), logo: "data:x", region: "AU" };
    const auto = toCheck(match, "Apex Group", "AU", "auto");
    expect(logoStatus({ ...p, logoCheck: auto }, "Apex Group")).toBe("verified");
    expect(logoStatus({ ...p, logoCheck: { ...auto, confidence: "likely" } }, "Apex Group")).toBe("unconfirmed");
    expect(logoStatus({ ...p, logoCheck: { ...auto, status: "confirmed" } }, "Apex Group")).toBe("confirmed");
    expect(logoStatus({ ...p, logoCheck: auto }, "Apex Plumbing Supplies")).toBe("stale");
    expect(logoStatus({ ...p, region: "US", logoCheck: auto }, "Apex Group")).toBe("stale");
    expect(logoKey("Apex Group ", "AU")).toBe(logoKey("apex group", "AU"));
  });
});
