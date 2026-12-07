import { COUNTRIES } from "../data/countries";
import { cleanDomain, fetchLogo, guessDomain } from "./branding";
import { countryCodeFromName, countryName, countryOfDomain, domainSuffixes, registrableDomain } from "./geo";
import { AGGREGATORS, searchWeb } from "./websearch";
import type { Project } from "./model";

export type Confidence = "verified" | "likely" | "unverified";
export type EvidenceKey = "site" | "search" | "directory" | "lookup" | "country" | "domain";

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
  /** The head office website known when this was checked, so a later one triggers a recheck. */
  knownDomain?: string;
  /** Set once the sharpest available logo has been looked for. */
  hires?: boolean;
}

export type LogoStatus = "none" | "verified" | "confirmed" | "unconfirmed" | "stale";

export interface SiteIdentity {
  names: string[];
  country: string | null;
  /** Countries named in the site's structured address data. */
  addressCountries?: string[];
  /** Countries the site publishes a regional version for (hreflang). */
  regions?: string[];
  /** Image addresses on the site that look like its logo, best first. */
  logos?: string[];
}

export interface DirectoryEntry {
  name: string;
  domain: string;
}

export interface SearchHit {
  host: string;
  title: string;
  snippet: string;
  /** Best position (1 is first) across the searches that listed it. */
  rank: number;
  /** How many of the searches listed it near the top. */
  votes: number;
  /** The address or page title is exactly the business name. */
  exact: boolean;
}

export interface KnownCompany {
  officialName: string;
  domain: string;
  country?: string | null;
}

export interface LogoMatch {
  domain: string;
  name: string;
  logo: string;
  confidence: Confidence;
  evidence: Evidence[];
  description: string;
  inCountry?: boolean;
  strongCountry?: boolean;
  exact?: boolean;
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

const PLACE = new RegExp(`\\s+(?:${[...COUNTRIES.map((c) => c.code), "UK", "USA"].join("|")}|${COUNTRIES.map((c) => c.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})$`);
const DOMAINISH = /\.(?:com|net|org|co|gov|edu)(?:\.[a-z]{2})?$/i;

/** "Qantas AU", "Spark New Zealand" and "Telstra.com" are the plain business name with a place or domain added. */
export function withoutPlace(name: string): string {
  return name.trim().replace(DOMAINISH, "").replace(PLACE, "").trim();
}

function bestName(names: string[], customer: string): { name: string; relation: Relation } {
  let best = { name: names[0] ?? "", relation: "none" as Relation };
  for (const n of names) {
    for (const v of [n, withoutPlace(n)]) {
      const r = nameRelation(v, customer);
      if (rank[r] > rank[best.relation]) best = { name: n, relation: r };
    }
  }
  return best;
}

export { countryOfDomain };

const NOT_OWN_LOGO = /partner|client|customer|sponsor|award|badge|payment|visa|mastercard|paypal|afterpay|app-?store|google-?play|certif|accredit|member|social|facebook|twitter|linkedin|instagram|youtube/i;

/** Addresses of images on a page that look like the site's own logo, best first. */
export function extractLogoCandidates(html: string, domain: string): string[] {
  const base = `https://${cleanDomain(domain)}/`;
  const label = cleanDomain(domain).split(".")[0];
  const abs = (raw: string | undefined | null): string | null => {
    const v = (raw ?? "").trim().replace(/&amp;/g, "&");
    if (!v || v.startsWith("data:") || v.startsWith("blob:")) return null;
    try {
      return new URL(v, base).toString();
    } catch {
      return null;
    }
  };
  const out: string[] = [];
  const add = (raw: string | undefined | null) => {
    const u = abs(raw);
    if (u && !out.includes(u)) out.push(u);
  };
  const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, "i"))?.[1];

  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = (n: unknown): void => {
        if (Array.isArray(n)) return n.forEach(walk);
        if (n && typeof n === "object") {
          const o = n as Record<string, unknown>;
          const l = o.logo;
          if (typeof l === "string") add(l);
          else if (l && typeof l === "object") add(String((l as { url?: unknown; contentUrl?: unknown }).url ?? (l as { contentUrl?: unknown }).contentUrl ?? ""));
          Object.values(o).forEach(walk);
        }
      };
      walk(JSON.parse(m[1]));
    } catch {
      /* ignore malformed JSON-LD */
    }
  }
  const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]);
  for (const t of metas) if (/og:logo/i.test(t)) add(attr(t, "content"));

  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
  const logoImgs = imgs
    .map((t) => ({ src: attr(t, "src")?.startsWith("data:") ? attr(t, "data-src") : attr(t, "src") ?? attr(t, "data-src"), hay: `${attr(t, "class") ?? ""} ${attr(t, "id") ?? ""} ${attr(t, "alt") ?? ""} ${attr(t, "src") ?? ""} ${attr(t, "data-src") ?? ""}` }))
    .filter((x) => x.src && /logo/i.test(x.hay) && !NOT_OWN_LOGO.test(x.hay) && !/logo[-_]?(white|reversed|inverse|light|mono)|white[-_]?logo|reversed/i.test(x.src ?? ""));
  logoImgs.sort((a, b) => Number(b.hay.toLowerCase().includes(label)) - Number(a.hay.toLowerCase().includes(label)));
  logoImgs.slice(0, 3).forEach((x) => add(x.src));

  const links = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).filter((t) => /rel=["'][^"']*icon/i.test(t));
  const size = (t: string) => parseInt(attr(t, "sizes")?.split("x")[0] ?? "", 10) || (/\.svg/i.test(attr(t, "href") ?? "") ? 512 : 0);
  links.sort((a, b) => size(b) - size(a)).slice(0, 3).forEach((t) => add(attr(t, "href")));
  for (const t of metas) if (/og:image/i.test(t) && /logo/i.test(attr(t, "content") ?? "")) add(attr(t, "content"));
  return out.slice(0, 6);
}

/** Bot checks and error pages say nothing about who owns the site. */
export const isBlockedPage = (html: string) =>
  /<title[^>]*>\s*(just a moment|pardon our interruption|attention required|access denied|request unsuccessful|please (wait|verify)|one more step|robot check|incapsula|checking if the site connection|are you a (robot|human)|verify you are|security check|checking your browser|403 forbidden|404|error|service unavailable|domain (is )?for sale|this site can.t be reached)/i.test(html) ||
  /cf-browser-verification|challenge-platform|_Incapsula_Resource|px-captcha|distil_r_captcha|Enable JavaScript and cookies to continue/i.test(html);

export function extractManifestUrl(html: string, domain: string): string | null {
  const tag = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).find((t) => /rel=["']manifest["']/i.test(t));
  const href = tag?.match(/\shref\s*=\s*["']([^"']*)["']/i)?.[1];
  if (!href) return null;
  try {
    return new URL(href.replace(/&amp;/g, "&"), `https://${cleanDomain(domain)}/`).toString();
  } catch {
    return null;
  }
}

/** The large app icons a web app manifest lists, which are usually sharper than the page's own icon links. */
export function manifestIcons(text: string, manifestUrl: string): string[] {
  const start = text.indexOf("{");
  if (start < 0) return [];
  try {
    const json = JSON.parse(text.slice(start, text.lastIndexOf("}") + 1)) as { icons?: { src?: string; sizes?: string }[] };
    return (json.icons ?? [])
      .map((i) => ({ src: i.src ?? "", size: parseInt((i.sizes ?? "").split(" ").pop()?.split("x")[0] ?? "", 10) || (/\.svg/i.test(i.src ?? "") ? 512 : 0) }))
      .filter((i) => i.src && i.size >= 192)
      .sort((a, b) => b.size - a.size)
      .slice(0, 2)
      .map((i) => new URL(i.src, manifestUrl).toString());
  } catch {
    return [];
  }
}

export function extractSiteIdentity(html: string, domain = ""): SiteIdentity {
  const names: string[] = [];
  const addressCountries: string[] = [];
  const pushCountry = (v: unknown) => {
    const raw = typeof v === "string" ? v : v && typeof v === "object" ? String((v as { name?: unknown }).name ?? "") : "";
    const t = raw.trim();
    const code = /^[A-Za-z]{2}$/.test(t) ? t.toUpperCase().replace(/^UK$/, "GB") : countryCodeFromName(t);
    if (code && !addressCountries.includes(code)) addressCountries.push(code);
  };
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
          if ("addressCountry" in o) pushCountry(o.addressCountry);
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
  const regions = [...new Set([...html.matchAll(/hreflang=["']?[a-z]{2}-([A-Za-z]{2})\b/gi)].map((m) => m[1].toUpperCase().replace(/^UK$/, "GB")))];
  return { names, country: lang ?? (domain ? countryOfDomain(domain) : null), addressCountries, regions, logos: domain ? extractLogoCandidates(html, domain) : [] };
}

export interface EvidenceInput {
  customer: string;
  region: string | null;
  domain: string;
  site: SiteIdentity | null;
  search?: SearchHit | null;
  directory: DirectoryEntry | null;
  known: KnownCompany | null;
  /** The address came from a directory or a web search, not only from guessing the name. */
  listed?: boolean;
}

export interface Verification {
  name: string;
  confidence: Confidence;
  evidence: Evidence[];
  description: string;
  inCountry: boolean;
  strongCountry: boolean;
  exact: boolean;
}

const sameSite = (a: string | null | undefined, b: string) => !!a && cleanDomain(a) === cleanDomain(b);

export function verifyDomain(input: EvidenceInput): Verification {
  const { customer, domain } = input;
  const evidence: Evidence[] = [];
  let name = customer;
  let siteOk = false;
  let siteExact = false;
  let siteConflict = false;

  if (input.site && input.site.names.length > 0) {
    const best = bestName(input.site.names, customer);
    if (best.relation === "exact") {
      siteOk = true;
      siteExact = true;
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
  let exactIndependent = false;
  let description = "";
  const hit = input.search;
  if (hit && hit.rank <= 3) {
    independent++;
    if (hit.exact) exactIndependent = true;
    description = hit.snippet.slice(0, 220);
    const where = input.region ? ` ${countryName(input.region)}` : "";
    evidence.push({ key: "search", ok: true, text: `A web search for "${customer}${where}" ranks this website number ${hit.rank}${hit.votes > 1 ? `, and ${hit.votes} different searches list it near the top` : ""}.` });
  }

  const dir = input.directory;
  if (dir && sameSite(dir.domain, domain) && nameRelation(withoutPlace(dir.name), customer) === "exact") {
    independent++;
    if (!siteOk && !hit) name = dir.name;
    evidence.push({ key: "directory", ok: true, text: `A company directory lists this website for "${dir.name}".` });
  }

  const known = input.known;
  if (known && known.officialName && sameSite(known.domain, domain) && nameRelation(known.officialName, customer) !== "none") {
    independent++;
    if (nameRelation(known.officialName, customer) === "exact") exactIndependent = true;
    evidence.push({ key: "lookup", ok: true, text: `The head office lookup found "${known.officialName}" at this website.` });
  }

  const label = strictNorm(cleanDomain(domain).split(".")[0]);
  let domainOwn = false;
  if (!input.site && input.listed && input.region && countryOfDomain(domain) === input.region && label.length >= 3 && label === strictNorm(customer)) {
    domainOwn = true;
    independent++;
    exactIndependent = true;
    evidence.push({ key: "domain", ok: true, text: `The website could not be read, but "${cleanDomain(domain)}" is the business name on its own country's domain.` });
  }

  const region = input.region;
  let countryOk = false;
  let weakCountry = false;
  let clash = false;
  if (region) {
    const where = countryName(region);
    const matches: string[] = [];
    const clashes: string[] = [];
    const tld = countryOfDomain(domain);
    if (tld) {
      const labels = cleanDomain(domain).split(".");
      const ending = labels.slice(labels.length > 2 && /^(com|co|ac|org|net|gov|govt|edu|nsw|vic|qld)$/.test(labels[labels.length - 2]) ? -2 : -1).join(".");
      if (tld === region) matches.push(`the website address ends in .${ending}`);
      else clashes.push(`the website address ends in .${ending} (${countryName(tld)})`);
    }
    const sc = input.site?.addressCountries ?? [];
    if (sc.length > 0) {
      if (sc.includes(region)) matches.push("the website's address is there");
      else clashes.push(`the website's address is in ${sc.map(countryName).join(", ")}`);
    }
    if (input.site?.regions?.includes(region)) matches.push("the website has a version for it");
    else if (input.site?.country === region && !countryOfDomain(domain)) matches.push("the website language is for it");
    if (known && sameSite(known.domain, domain) && known.country) {
      if (known.country === region) matches.push("the head office lookup found it there");
      else clashes.push(`the head office lookup found it in ${countryName(known.country)}`);
    }
    if (matches.length === 0 && clashes.length === 0 && hit && hit.rank === 1 && hit.exact) {
      matches.push("it is the first web search result for the name and country");
      weakCountry = true;
    }
    countryOk = matches.length > 0;
    clash = !countryOk && clashes.length > 0;
    if (countryOk) evidence.push({ key: "country", ok: true, text: `In ${where}: ${matches.join(", ")}.` });
    else if (clash) evidence.push({ key: "country", ok: false, text: `Not in ${where}: ${clashes.join(", ")}, but the selected country is ${where}.` });
    else evidence.push({ key: "country", ok: false, text: `Nothing on this website shows it is in ${where}.` });
  }

  const conflict = siteConflict || evidence.some((e) => !e.ok && e.key !== "country");
  let confidence: Confidence;
  const searchOwn = !!hit && hit.exact && hit.rank <= 3 && (!region || countryOk);
  if (siteExact && independent >= 1 && !conflict) confidence = "verified";
  else if (siteOk && !conflict) confidence = "likely";
  else if (!siteConflict && (independent >= 2 || (domainOwn && !conflict) || searchOwn)) confidence = "likely";
  else confidence = "unverified";
  if (region && !countryOk) {
    if (clash || !exactIndependent) confidence = "unverified";
    else if (confidence === "verified") confidence = "likely";
  }
  if (weakCountry && confidence === "verified") confidence = "likely";

  return { name, confidence, evidence, description, inCountry: countryOk, strongCountry: countryOk && !weakCountry, exact: siteExact };
}

const order: Record<Confidence, number> = { verified: 2, likely: 1, unverified: 0 };

export interface Deps {
  directory: (name: string) => Promise<DirectoryEntry[]>;
  site: (domain: string) => Promise<SiteIdentity | null>;
  logo: (domain: string, hints?: string[]) => Promise<string | null>;
  search?: (customer: string, region: string | null) => Promise<SearchHit[]>;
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

const GENERIC = /^(university|college|school|council|group|services|international|technologies|systems|holdings|authority|department|ministry|bank|national|global|water|energy|health|city|state)$/;

/** Web searches for the business and its country. Several wordings are tried because search engines return different sites for each. */
export async function searchSites(customer: string, region: string | null): Promise<SearchHit[]> {
  const where = region ? countryName(region) : "";
  const short = region ? (region === "GB" ? "uk" : region.toLowerCase()) : "";
  const queries = [...new Set([`${customer} ${where}`.trim(), ...(short ? [`${customer} ${short}`] : []), `${customer} ${where} official website`.trim()])];
  const pages = await Promise.all(queries.map((q) => searchWeb(q, region)));
  const want = strictNorm(customer);
  const words = customer.split(/\s+/).map(strictNorm).filter((w) => w.length >= 4 && !GENERIC.test(w));
  const hits = new Map<string, SearchHit & { score: number }>();
  for (const page of pages) {
    page.forEach((r, i) => {
      const host = registrableDomain(r.host);
      if (AGGREGATORS.test(host) || i >= 8) return;
      const label = strictNorm(host.split(".")[0]);
      const inHost = (!!want && label.includes(want)) || words.some((w) => label.includes(w)) || (want.length >= 3 && want.includes(label) && label.length >= 4);
      const titleParts = r.title.split(/\s[|\u2013\u2014\-:\u00b7\u2022]\s/);
      const inTitle = !!want && strictNorm(r.title).includes(want);
      if (!inHost && !inTitle) return;
      const exact = (!!want && label === want) || titleParts.some((t) => nameRelation(t, customer) === "exact");
      const cur = hits.get(host) ?? { host, title: r.title, snippet: r.snippet, rank: i + 1, votes: 0, exact, score: 0 };
      cur.rank = Math.min(cur.rank, i + 1);
      cur.exact = cur.exact || exact;
      if (i < 5) cur.votes++;
      if (!cur.snippet && r.snippet) cur.snippet = r.snippet;
      cur.score += (inHost ? 2 : 0) + (inTitle ? 1 : 0) + 3 / (i + 1);
      hits.set(host, cur);
    });
  }
  const ranked = [...hits.values()].map((h) => ({ ...h, score: h.score + (region && countryOfDomain(h.host) === region ? 4 : 0) - (region && countryOfDomain(h.host) && countryOfDomain(h.host) !== region ? 3 : 0) }));
  return ranked.sort((a, b) => b.score - a.score).slice(0, 6).map(({ score: _s, ...h }) => h);
}

export async function siteIdentity(domain: string): Promise<SiteIdentity | null> {
  const html = await timed(`https://r.jina.ai/https://${domain}`, 15000, (r) => r.text(), { headers: { "X-Return-Format": "html" } });
  if (!html || html.length < 300 || isBlockedPage(html)) return null;
  const id = extractSiteIdentity(html, domain);
  const manifest = extractManifestUrl(html, domain);
  if (manifest) {
    const text = await timed(`https://r.jina.ai/${manifest}`, 8000, (r) => r.text());
    const icons = text ? manifestIcons(text, manifest) : [];
    id.logos = [...new Set([...(id.logos ?? []), ...icons])].slice(0, 7);
  }
  return id;
}

const DEFAULT_DEPS: Deps = { directory: directoryEntries, site: siteIdentity, logo: fetchLogo, search: searchSites };

/** Candidate websites for a customer, each with its evidence, best first. Unverified matches are included so people can see them. */
export async function findLogoMatches(
  customer: string,
  region: string | null,
  known: KnownCompany | null = null,
  deps: Deps = DEFAULT_DEPS,
): Promise<LogoMatch[]> {
  const [dir, searched] = await Promise.all([deps.directory(customer), deps.search ? deps.search(customer, region) : Promise.resolve([] as SearchHit[])]);
  const domains = new Map<string, number>();
  const listed = new Set<string>();
  const add = (d: string | null | undefined, weight: number, guess = false) => {
    const c = d ? cleanDomain(d) : "";
    if (!c.includes(".")) return;
    if (!guess) listed.add(c);
    const tld = countryOfDomain(c);
    const adjust = !region || !tld ? 0 : tld === region ? 0.5 : -1.5;
    domains.set(c, Math.max(domains.get(c) ?? -9, weight + adjust));
  };
  if (known?.domain) add(known.domain, known.country && region && known.country === region ? 4 : 3);
  searched.forEach((h, i) => add(h.host, 4.5 - Math.min(i, 5) * 0.3 + (h.exact ? 0.3 : 0)));
  dir.filter((d) => nameRelation(withoutPlace(d.name), customer) !== "none").slice(0, 3).forEach((d) => add(d.domain, 3));
  dir.slice(0, 2).forEach((d) => add(d.domain, 1));
  const base = guessDomain(customer).replace(/\.com$/, "");
  const guesses: string[] = [];
  if (base)
    domainSuffixes(region, customer)
      .slice(0, 3)
      .forEach((suffix, i) => {
        const d = `${base}.${suffix}`;
        guesses.push(d);
        add(d, 0.6 - i * 0.05, true);
      });
  if (base) add(`${base}.com`, 0, true);

  const ranked = [...domains.entries()].sort((a, b) => b[1] - a[1]).map(([d]) => d);
  const reserved = guesses.filter((g) => !ranked.slice(0, 7).includes(g)).slice(0, 2);
  const top = [...ranked.slice(0, 7), ...reserved].map((d) => [d] as const);
  const out = await Promise.all(
    top.map(async ([domain]): Promise<LogoMatch | null> => {
      const site = await deps.site(domain);
      const logo = await deps.logo(domain, site?.logos ?? []);
      if (!logo) return null;
      const v = verifyDomain({
        customer,
        region,
        domain,
        site,
        search: searched.find((h) => sameSite(h.host, domain)) ?? null,
        directory: dir.find((d) => sameSite(d.domain, domain)) ?? null,
        known,
        listed: listed.has(domain),
      });
      return { domain, name: v.name, logo, confidence: v.confidence, evidence: v.evidence, description: v.description, inCountry: v.inCountry, strongCountry: v.strongCountry, exact: v.exact };
    }),
  );
  const found = out
    .filter((m): m is LogoMatch => !!m)
    .sort((a, b) => order[b.confidence] - order[a.confidence] || Number(!!b.exact) - Number(!!a.exact) || Number(!!b.strongCountry) - Number(!!a.strongCountry) || Number(!!b.inCountry) - Number(!!a.inCountry));
  const relevant = found.filter((m) => m.confidence !== "unverified" || m.inCountry || !m.evidence.some((e) => e.key === "site" && !e.ok));
  return (relevant.length > 0 ? relevant : found).slice(0, 6);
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
  return { domain: m.domain, name: m.name, confidence: m.confidence, evidence: m.evidence, description: m.description, status, checkedFor: logoKey(customer, region), hires: true };
}

/** Only matches that passed verification are applied without asking. */
export const autoApplicable = (m: LogoMatch | undefined): m is LogoMatch => !!m && m.confidence !== "unverified";

/** The sharpest logo for a website already chosen, read from the site itself. */
export async function bestLogoFor(domain: string): Promise<string | null> {
  const site = await siteIdentity(domain);
  return fetchLogo(domain, site?.logos ?? []);
}
