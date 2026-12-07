import { describe, expect, it } from "vitest";
import { newProject } from "./defaults";
import {
  autoApplicable,
  countryOfDomain,
  extractLogoCandidates,
  extractManifestUrl,
  manifestIcons,
  extractSiteIdentity,
  findLogoMatches,
  isBlockedPage,
  logoKey,
  logoStatus,
  nameRelation,
  strictNorm,
  toCheck,
  verifyDomain,
  type Deps,
  type SearchHit,
  type EvidenceInput,
} from "./logoverify";

const base: EvidenceInput = { customer: "Apex Group", region: "AU", domain: "apexgroup.com.au", site: null, search: null, directory: null, known: null };
const hit = (over: Partial<SearchHit> = {}): SearchHit => ({ host: "apexgroup.com.au", title: "Apex Group", snippet: "Financial services.", rank: 1, votes: 3, exact: true, ...over });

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
  it("is verified with an exact site match and an independent source", () => {
    const v = verifyDomain({ ...base, site: { names: ["Apex Group"], country: "AU" }, search: hit() });
    expect(v.confidence).toBe("verified");
    expect(v.evidence.filter((e) => e.ok).map((e) => e.key)).toEqual(["site", "search", "country"]);
    expect(v.description).toContain("Financial");
  });

  it("ignores a place or domain added to the site's name", () => {
    expect(verifyDomain({ ...base, site: { names: ["Apex Group AU"], country: "AU" }, search: hit() }).confidence).toBe("verified");
    expect(verifyDomain({ ...base, site: { names: ["Apex Group.com"], country: "AU" }, search: hit() }).confidence).toBe("verified");
  });

  it("is only likely when the site matches and nothing independent agrees", () => {
    expect(verifyDomain({ ...base, site: { names: ["Apex Group"], country: "AU" } }).confidence).toBe("likely");
  });

  it("does not let a longer, different business name through as verified", () => {
    const v = verifyDomain({ ...base, customer: "Qantas", domain: "qfom.com.au", site: { names: ["Qantas Founders Museum"], country: "AU" }, search: hit({ host: "qfom.com.au", exact: false }) });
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

  it("rejects a website from another country", () => {
    const v = verifyDomain({ ...base, region: "US", site: { names: ["Apex Group"], country: "AU" }, search: hit() });
    expect(v.confidence).toBe("unverified");
    expect(v.evidence.find((e) => e.key === "country")!.text).toMatch(/Australia.*United States/);
  });

  it("can be likely when a search ranks the site and the site cannot be read", () => {
    const v = verifyDomain({ ...base, site: null, search: hit() });
    expect(v.confidence).toBe("likely");
  });

  it("does not count a directory entry for a different name as evidence", () => {
    const v = verifyDomain({ ...base, site: { names: ["Apex Group"], country: "AU" }, directory: { name: "Apex Group Holdings", domain: "apexgroup.com.au" } });
    expect(v.evidence.some((e) => e.key === "directory")).toBe(false);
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
    search: async () => [hit()],
    site: async (d) => (d === "apexgroup.com.au" ? { names: ["Apex Group"], country: "AU" } : { names: ["Apex Plumbing Supplies"], country: "US" }),
    logo: async (d) => `data:image/png;base64,${d}`,
    ...over,
  });

  it("ranks the verified website first and drops look-alikes the site contradicts", async () => {
    const m = await findLogoMatches("Apex Group", "AU", null, deps());
    expect(m[0].domain).toBe("apexgroup.com.au");
    expect(m[0].confidence).toBe("verified");
    expect(autoApplicable(m[0])).toBe(true);
    expect(m.some((x) => x.domain === "apexplumbing.com")).toBe(false);
  });

  it("does not auto-apply when nothing can be confirmed", async () => {
    const m = await findLogoMatches("Apex Group", "AU", null, deps({ search: async () => [], directory: async () => [], site: async () => null }));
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

describe("country rules", () => {
  const input = (over: Partial<EvidenceInput>): EvidenceInput => ({ customer: "Westpac", region: "NZ", domain: "westpac.co.nz", site: { names: ["Westpac"], country: "NZ" }, search: hit({ host: "westpac.co.nz", title: "Westpac" }), directory: null, known: null, ...over });

  it("verifies the website in the selected country", () => {
    expect(verifyDomain(input({})).confidence).toBe("verified");
  });

  it("rejects the same business name in another country", () => {
    const v = verifyDomain(input({ domain: "westpac.com.au", site: { names: ["Westpac"], country: "AU" }, search: hit({ host: "westpac.com.au" }) }));
    expect(v.confidence).toBe("unverified");
    expect(v.inCountry).toBe(false);
    expect(v.evidence.find((e) => e.key === "country")!.text).toMatch(/Not in New Zealand/);
  });

  it("keeps a global website that publishes a version for the selected country", () => {
    const v = verifyDomain(input({ domain: "westpac.com", site: { names: ["Westpac"], country: "US", regions: ["NZ", "AU"] }, search: hit({ host: "westpac.com" }) }));
    expect(v.inCountry).toBe(true);
    expect(v.confidence).toBe("verified");
  });

  it("does not make a country-less website verified just because a search lists it first", () => {
    const v = verifyDomain(input({ domain: "westpac.com", site: { names: ["Westpac"], country: "US" }, search: hit({ host: "westpac.com", rank: 1 }) }));
    expect(v.confidence).toBe("likely");
    expect(v.evidence.find((e) => e.key === "country")!.text).toMatch(/first web search result/);
  });

  it("does not auto-apply a website with nothing tying it to the country", () => {
    const v = verifyDomain(input({ domain: "westpac.com", site: { names: ["Westpac"], country: "US" }, search: null, directory: { name: "Westpac", domain: "westpac.com" } }));
    expect(v.confidence).toBe("unverified");
  });

  it("reads the country from the site's structured address", () => {
    const html = `<script type="application/ld+json">{"@type":"Organization","name":"Westpac","address":{"@type":"PostalAddress","addressCountry":"NZ"}}</script>`;
    expect(extractSiteIdentity(html, "westpac.com").addressCountries).toEqual(["NZ"]);
    expect(extractSiteIdentity(`<link rel="alternate" hreflang="en-NZ" href="/nz/">`, "x.com").regions).toEqual(["NZ"]);
  });

  it("accepts a bot-protected site when its own country domain carries the business name and a directory lists it", () => {
    const v = verifyDomain(input({ site: null, search: null, listed: true }));
    expect(v.confidence).toBe("likely");
    expect(v.evidence.some((e) => e.key === "domain")).toBe(true);
  });

  it("searches with the country and puts the website in that country first", async () => {
    const seen: string[] = [];
    const m = await findLogoMatches("Westpac", "NZ", null, {
      directory: async () => [{ name: "Westpac", domain: "westpac.com.au" }],
      search: async (_n, region) => {
        seen.push(String(region));
        return [hit({ host: "westpac.com.au", rank: 1 }), hit({ host: "westpac.co.nz", rank: 2 })];
      },
      site: async (d) => ({ names: ["Westpac"], country: d.endsWith(".au") ? "AU" : "NZ" }),
      logo: async (d) => `data:${d}`,
    });
    expect(seen).toEqual(["NZ"]);
    expect(m[0].domain).toBe("westpac.co.nz");
    expect(m[0].confidence).toBe("verified");
    expect(m.find((x) => x.domain === "westpac.com.au")?.confidence).toBe("unverified");
  });

  it("passes the site's own logo images to the logo loader", async () => {
    let hints: string[] = [];
    await findLogoMatches("Westpac", "NZ", null, {
      directory: async () => [],
      search: async () => [hit({ host: "westpac.co.nz" })],
      site: async () => ({ names: ["Westpac"], country: "NZ", logos: ["https://westpac.co.nz/logo.svg"] }),
      logo: async (d, h) => {
        if (d === "westpac.co.nz") hints = h ?? [];
        return "data:x";
      },
    });
    expect(hints).toEqual(["https://westpac.co.nz/logo.svg"]);
  });
});

describe("logo images on a website", () => {
  const html = `<html><head>
    <script type="application/ld+json">{"@type":"Organization","name":"Acme","logo":"/img/acme-logo.svg"}</script>
    <link rel="icon" sizes="32x32" href="/f32.png"><link rel="apple-touch-icon" sizes="180x180" href="/touch.png">
    <meta property="og:image" content="/hero.jpg"></head><body>
    <img class="partner-logo" src="/partners/other.png" alt="Partner logo">
    <img class="site-logo" src="/img/header-logo.png" alt="Acme">
    <img src="/img/footer-logo-white.png" alt="Acme logo"></body></html>`;

  it("orders structured data first, then page logos, then icons, and skips partners and reversed logos", () => {
    const c = extractLogoCandidates(html, "acme.com");
    expect(c[0]).toBe("https://acme.com/img/acme-logo.svg");
    expect(c).toContain("https://acme.com/img/header-logo.png");
    expect(c.indexOf("https://acme.com/touch.png")).toBeGreaterThan(c.indexOf("https://acme.com/img/header-logo.png"));
    expect(c.some((u) => u.includes("partner") || u.includes("white") || u.includes("hero"))).toBe(false);
  });

  it("recognises bot checks and error pages", () => {
    expect(isBlockedPage("<html><title>Just a moment...</title></html>")).toBe(true);
    expect(isBlockedPage("<html><title>Bunnings Warehouse</title></html>")).toBe(false);
  });
});

describe("web app manifest icons", () => {
  it("finds the manifest and keeps only its large icons, biggest first", () => {
    expect(extractManifestUrl(`<link rel="manifest" href="/site.webmanifest?v=2">`, "acme.com")).toBe("https://acme.com/site.webmanifest?v=2");
    const text = `Title: x\n\nMarkdown Content:\n{"icons":[{"src":"/a-192.png","sizes":"192x192"},{"src":"/a-512.png","sizes":"512x512"},{"src":"/a-48.png","sizes":"48x48"}]}`;
    expect(manifestIcons(text, "https://acme.com/site.webmanifest")).toEqual(["https://acme.com/a-512.png", "https://acme.com/a-192.png"]);
  });
});
