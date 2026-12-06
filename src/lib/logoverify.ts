import { COUNTRY_BY_CODE } from "../data/countries";
import { cleanDomain, fetchLogo, guessDomain } from "./branding";
import type { Project } from "./model";

export type Confidence = "verified" | "likely" | "unverified";
export type EvidenceKey = "site" | "wikidata" | "directory" | "lookup" | "country";

export interface Evidence {
  key: EvidenceKey;
  ok: boolean;
  text: string;
}

export interface LogoCheck {
  domain: string;
  name: string;
  confidence: Confidence;
  evidence: Evidence[];
  description: string;
  status: "auto" | "confirmed";
  checkedFor: string;
}

export type LogoStatus = "none" | "verified" | "confirmed" | "unconfirmed" | "stale";

export interface SiteIdentity {
  names: string[];
  country: string | null;
}

export interface DirectoryEntry {
  name: string;
  domain: string;
}

export interface WikidataEntry {
  label: string;
  description: string;
  website: string | null;
}

export interface KnownCompany {
  officialName: string;
  domain: string;
}

export interface LogoMatch {
  domain: string;
  name: string;
  logo: string;
  confidence: Confidence;
  evidence: Evidence[];
  description: string;
}

const WEAK = /\b(scoping|scope|project|phase|inc|ltd|llc|pty|plc|corp|corporation|limited|co|company|the|of|and)\b/g;

/** Keeps "group" and "holdings": "Apex Plumbing Supplies" must not match "Apex Group". */
export const strictNorm = (s: string) =>
  s.toLowerCase().replace(/&/g, " and ").replace(WEAK, "").replace(/[^a-z0-9]+/g, "");

export type Relation = "exact" | "close" | "none";

export function nameRelation(a: string, b: string): Relation {
  const x = strictNorm(a);
  const y = strictNorm(b);
  if (!x || !y) return "none";
  if (x === y) return "exact";
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  if (short.length >= 4 && long.startsWith(short)) return "close";
  return "none";
}

const rank: Record<Relation, number> = { exact: 2, close: 1, none: 0 };

function bestName(names: string[], customer: string): { name: string; relation: Relation } {
  let best = { name: names[0] ?? "", relation: "none" as Relation };
  for (const n of names) {
    const r = nameRelation(n, customer);
    if (rank[r] > rank[best.relation]) best = { name: n, relation: r };
  }
  return best;
}

const TLD_COUNTRY: Record<string, string> = {
  au: "AU", nz: "NZ", uk: "GB", ca: "CA", us: "US", fr: "FR", nl: "NL", ch: "CH", za: "ZA", sg: "SG", hk: "HK", se: "SE", no: "NO", dk: "DK",
  fi: "FI", ie: "IE", de: "DE", mx: "MX", br: "BR", ar: "AR", cl: "CL", co: "CO", in: "IN", jp: "JP", es: "ES", it: "IT",
};

export function countryOfDomain(domain: string): string | null {
  return TLD_COUNTRY[cleanDomain(domain).split(".").pop() ?? ""] ?? null;
}

const countryName = (code: string) => COUNTRY_BY_CODE[code]?.name ?? code;

export function extractSiteIdentity(html: string, domain = ""): SiteIdentity {
  const names: string[] = [];
  const push = (v: string | undefined | null) => {
    const t = (v ?? "").replace(/&amp;/g, "&").replace(/&#0?39;|&apos;/g, "'").replace(/\s+/g, " ").trim();
    if (t && t.length < 120 && !names.includes(t)) names.push(t);
  };
  push(html.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i)?.[1]);
  push(html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:site_name["']/i)?.[1]);
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = (n: unknown): void => {
        if (Array.isArray(n)) return n.forEach(walk);
        if (n && typeof n === "object") {
          const o = n as Record<string, unknown>;
          if (typeof o.name === "string" && /Organization|Corporation|Company|LocalBusiness|WebSite|University|Bank/i.test(JSON.stringify(o["@type"] ?? ""))) push(o.name);
          Object.values(o).forEach(walk);
        }
      };
      walk(JSON.parse(m[1]));
    } catch {
      /* ignore malformed JSON-LD */
    }
  }
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  if (title) title.split(/\s[|\u2013\u2014\-:\u00b7\u2022]\s/).forEach(push);
  const lang = html.match(/<html[^>]+lang=["'][a-z]{2}-([A-Z]{2})/)?.[1] ?? null;
  return { names, country: lang ?? (domain ? countryOfDomain(domain) : null) };
}

export interface EvidenceInput {
  customer: string;
  region: string | null;
  domain: string;
  site: SiteIdentity | null;
  wikidata: WikidataEntry | null;
  directory: DirectoryEntry | null;
  known: KnownCompany | null;
}

export interface Verification {
  name: string;
  confidence: Confidence;
  evidence: Evidence[];
  description: string;
}

const sameSite = (a: string | null | undefined, b: string) => !!a && cleanDomain(a) === cleanDomain(b);

export function verifyDomain(input: EvidenceInput): Verification {
  const { customer, domain } = input;
  const evidence: Evidence[] = [];
  let name = customer;
  let siteOk = false;
  let siteConflict = false;

  if (input.site && input.site.names.length > 0) {
    const best = bestName(input.site.names, customer);
    if (best.relation === "exact") {
      siteOk = true;
      name = best.name;
      evidence.push({ key: "site", ok: true, text: `The website names itself "${best.name}", an exact match.` });
    } else if (best.relation === "close") {
      siteOk = true;
      name = best.name;
      evidence.push({ key: "site", ok: true, text: `The website names itself "${best.name}", a close match.` });
    } else {
      siteConflict = true;
      evidence.push({ key: "site", ok: false, text: `The website calls itself "${best.name}", not "${customer}".` });
    }
  }

  let independent = 0;
  let description = "";
  const wd = input.wikidata;
  if (wd && nameRelation(wd.label, customer) !== "none" && sameSite(wd.website, domain)) {
    independent++;
    description = wd.description;
    if (!siteOk) name = wd.label;
    evidence.push({ key: "wikidata", ok: true, text: `Wikidata lists ${wd.label}${wd.description ? ` (${wd.description})` : ""} with this website.` });
  } else if (wd && nameRelation(wd.label, customer) !== "none" && wd.website) {
    description = description || wd.description;
    evidence.push({ key: "wikidata", ok: false, text: `Wikidata gives a different website for "${wd.label}": ${cleanDomain(wd.website)}.` });
  }

  const dir = input.directory;
  if (dir && sameSite(dir.domain, domain) && nameRelation(dir.name, customer) !== "none") {
    independent++;
    if (!siteOk && !wd) name = dir.name;
    evidence.push({ key: "directory", ok: true, text: `A company directory lists this website for "${dir.name}".` });
  }

  const known = input.known;
  if (known && known.officialName && sameSite(known.domain, domain) && nameRelation(known.officialName, customer) !== "none") {
    independent++;
    evidence.push({ key: "lookup", ok: true, text: `The head office lookup found "${known.officialName}" at this website.` });
  }

  const found = input.site?.country ?? countryOfDomain(domain);
  let clash = false;
  if (found && input.region && found !== input.region) {
    clash = true;
    evidence.push({ key: "country", ok: false, text: `Points to ${countryName(found)}, but the selected region is ${countryName(input.region)}.` });
  }

  const conflict = siteConflict || evidence.some((e) => !e.ok && e.key !== "country");
  let confidence: Confidence;
  if (siteOk && independent >= 1 && !conflict) confidence = "verified";
  else if (siteOk && !conflict) confidence = "likely";
  else if (!siteConflict && independent >= 2) confidence = "likely";
  else confidence = "unverified";
  if (clash && confidence === "verified") confidence = "likely";

  return { name, confidence, evidence, description };
}

const order: Record<Confidence, number> = { verified: 2, likely: 1, unverified: 0 };

export interface Deps {
  directory: (name: string) => Promise<DirectoryEntry[]>;
  wikidata: (name: string) => Promise<WikidataEntry[]>;
  site: (domain: string) => Promise<SiteIdentity | null>;
  logo: (domain: string) => Promise<string | null>;
}

async function timed<T>(url: string, ms: number, read: (r: Response) => Promise<T>, init?: RequestInit): Promise<T | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, { ...init, signal: ctl.signal });
    return res.ok ? await read(res) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function directoryEntries(name: string): Promise<DirectoryEntry[]> {
  const list = await timed(`https://autocomplete.clearbit.com/v1/companies/suggest?query=${encodeURIComponent(name)}`, 6000, (r) => r.json() as Promise<{ name?: string; domain?: string }[]>);
  return (list ?? []).filter((x) => x.domain && x.name).map((x) => ({ name: x.name as string, domain: cleanDomain(x.domain as string) }));
}

export async function wikidataEntries(name: string): Promise<WikidataEntry[]> {
  const base = "https://www.wikidata.org/w/api.php?format=json&origin=*";
  const found = await timed(`${base}&action=wbsearchentities&language=en&limit=5&search=${encodeURIComponent(name)}`, 6000, (r) => r.json() as Promise<{ search?: { id: string; label?: string; description?: string }[] }>);
  const hits = (found?.search ?? []).filter((x) => x.label && nameRelation(x.label, name) !== "none");
  if (hits.length === 0) return [];
  const ids = hits.map((h) => h.id).join("|");
  const ents = await timed(`${base}&action=wbgetentities&props=claims&ids=${ids}`, 6000, (r) => r.json() as Promise<{ entities?: Record<string, { claims?: { P856?: { mainsnak?: { datavalue?: { value?: string } } }[] } }> }>);
  return hits.map((h) => ({
    label: h.label as string,
    description: h.description ?? "",
    website: ents?.entities?.[h.id]?.claims?.P856?.[0]?.mainsnak?.datavalue?.value ?? null,
  }));
}

export async function siteIdentity(domain: string): Promise<SiteIdentity | null> {
  const html = await timed(`https://r.jina.ai/https://${domain}`, 15000, (r) => r.text(), { headers: { "X-Return-Format": "html" } });
  if (!html || html.length < 300) return null;
  return extractSiteIdentity(html, domain);
}

const DEFAULT_DEPS: Deps = { directory: directoryEntries, wikidata: wikidataEntries, site: siteIdentity, logo: fetchLogo };

/** Candidate websites for a customer, each with its evidence, best first. Unverified matches are included so people can see them. */
export async function findLogoMatches(
  customer: string,
  region: string | null,
  known: KnownCompany | null = null,
  deps: Deps = DEFAULT_DEPS,
): Promise<LogoMatch[]> {
  const [dir, wd] = await Promise.all([deps.directory(customer), deps.wikidata(customer)]);
  const domains = new Map<string, number>();
  const add = (d: string | null | undefined, weight: number) => {
    const c = d ? cleanDomain(d) : "";
    if (c.includes(".")) domains.set(c, Math.max(domains.get(c) ?? 0, weight));
  };
  wd.forEach((w) => add(w.website, 3));
  if (known?.domain) add(known.domain, 3);
  dir.filter((d) => nameRelation(d.name, customer) !== "none").slice(0, 3).forEach((d) => add(d.domain, 2));
  dir.slice(0, 2).forEach((d) => add(d.domain, 1));
  add(guessDomain(customer), 0);

  const top = [...domains.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const out = await Promise.all(
    top.map(async ([domain]): Promise<LogoMatch | null> => {
      const [site, logo] = await Promise.all([deps.site(domain), deps.logo(domain)]);
      if (!logo) return null;
      const v = verifyDomain({
        customer,
        region,
        domain,
        site,
        wikidata: wd.find((w) => sameSite(w.website, domain)) ?? wd.find((w) => nameRelation(w.label, customer) !== "none") ?? null,
        directory: dir.find((d) => sameSite(d.domain, domain)) ?? null,
        known,
      });
      return { domain, name: v.name, logo, confidence: v.confidence, evidence: v.evidence, description: v.description };
    }),
  );
  return out.filter((m): m is LogoMatch => !!m).sort((a, b) => order[b.confidence] - order[a.confidence]);
}

export const logoKey = (customer: string, region: string | null | undefined) => `${customer.trim().toLowerCase()}|${region ?? ""}`;

export function logoStatus(p: Project, customer: string): LogoStatus {
  if (!p.logo) return "none";
  const c = p.logoCheck;
  if (!c) return "confirmed";
  if (c.status === "confirmed") return "confirmed";
  if (c.checkedFor !== logoKey(customer, p.region)) return "stale";
  return c.confidence === "verified" ? "verified" : "unconfirmed";
}

export function toCheck(m: LogoMatch, customer: string, region: string | null | undefined, status: LogoCheck["status"]): LogoCheck {
  return { domain: m.domain, name: m.name, confidence: m.confidence, evidence: m.evidence, description: m.description, status, checkedFor: logoKey(customer, region) };
}

/** Only matches that passed verification are applied without asking. */
export const autoApplicable = (m: LogoMatch | undefined): m is LogoMatch => !!m && m.confidence !== "unverified";
