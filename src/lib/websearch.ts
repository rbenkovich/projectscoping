import { COUNTRIES, COUNTRY_BY_CODE } from "../data/countries";
import { countryOfDomain } from "./geo";

const READER = "https://r.jina.ai/";

export interface SearchFindings {
  officialName: string;
  address: string;
  phone: string;
  country: string;
  description: string;
  linkedin: string;
  domain: string;
  searched: boolean;
}

const EMPTY: SearchFindings = { officialName: "", address: "", phone: "", country: "", description: "", linkedin: "", domain: "", searched: false };

export const AGGREGATORS =
  /(linkedin|facebook|twitter|instagram|youtube|wikipedia|wikidata|chamberofcommerce|globaldata|craft\.co|mapquest|whitepages|yellowpages|yelp|contactout|prospeo|opengovco|bloomberg|zoominfo|dnb\.com|glassdoor|indeed|crunchbase|rocketreach|cylex|hotfrog|manta|bbb\.org|trustpilot|tripadvisor|google|bing|duckduckgo|apple\.com\/maps|waze|lbbnrd|australianplanet|abn\.business|asic\.gov|companieshouse|opencorporates|buzzfile|dandb|pitchbook|owler|cbinsights|yahoo|reddit|quora|pinterest|tiktok)/i;

const STOP = /\b(scoping|scope|project|phase|inc|ltd|llc|pty|plc|corp|corporation|limited|group|the|co|company|of)\b/gi;
const norm = (s: string) => s.toLowerCase().replace(STOP, "").replace(/[^a-z0-9]+/g, "");

const STREET =
  "(?:Street|St|Road|Rd|Avenue|Ave|Drive|Dr|Lane|Ln|Boulevard|Blvd|Way|Place|Pl|Parade|Highway|Hwy|Court|Ct|Square|Sq|Crescent|Cres|Terrace|Tce|Quay|Plaza|Circuit|Close|Points|Broadway|Row|Mall)";
const ADDR_RE = new RegExp(
  `\\b(?:(?:Level|Suite|Ste|Unit|Floor)\\s+\\d+[A-Za-z]?[,\\s]+)?\\d{1,5}[A-Za-z]?(?:[-/]\\d+)?\\s+(?:[A-Za-z][\\w'.&-]*\\s+){0,4}?${STREET}\\b\\.?[^|\\n]{0,90}`,
  "gi",
);
const POSTCODE = /\b(?:[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}|\d{4,5}(?:-\d{4})?)\b/;
const COUNTRY_TAIL = new RegExp(`^[,\\s]*(?:${COUNTRIES.map((c) => c.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")}|USA|UK|U\\.S\\.A\\.)\\b`, "i");

function trimAddress(raw: string): string {
  let s = raw.replace(/\s+/g, " ").trim();
  const pc = POSTCODE.exec(s.slice(4));
  if (pc) {
    const end = 4 + pc.index + pc[0].length;
    const tail = COUNTRY_TAIL.exec(s.slice(end));
    s = s.slice(0, end + (tail ? tail[0].length : 0));
  } else {
    s = s.split(/\s+(?:Phone|Tel|Telephone|Fax|Facsimile|ABN|ACN|Email|E-mail|Website|Contact|Call|Would|Open|Hours)\b/i)[0].split(/[.?!]\s/)[0];
  }
  return s.replace(/[\s,;:-]+$/, "").slice(0, 160);
}

const PHONE_RES = [
  /\+\d{1,3}[\s.-]?\(?\d{1,4}\)?(?:[\s.-]?\d{2,4}){2,4}/g,
  /\(\d{2,4}\)\s?\d{3,4}[\s.-]\d{3,4}/g,
  /\b1[-\s.]\d{3}[-\s.]\d{3}[-\s.]\d{4}\b/g,
  /\b0\d[\s-]?\d{3,4}[\s-]?\d{4}\b/g,
];

function pickPhone(text: string): string {
  const counts = new Map<string, { n: number; label: boolean; shown: string }>();
  for (const re of PHONE_RES) {
    for (const m of text.matchAll(re)) {
      const shown = m[0].trim();
      const digits = shown.replace(/\D/g, "");
      if (digits.length < 8 || digits.length > 15) continue;
      const before = text.slice(Math.max(0, (m.index ?? 0) - 18), m.index ?? 0);
      if (/fax|facsimile/i.test(before)) continue;
      const key = digits.replace(/^0+/, "").slice(-8);
      const cur = counts.get(key) ?? { n: 0, label: false, shown };
      cur.n++;
      if (/phone|tel|call|switchboard/i.test(before)) cur.label = true;
      counts.set(key, cur);
    }
  }
  const best = [...counts.values()].sort((a, b) => Number(b.label) - Number(a.label) || b.n - a.n)[0];
  return best?.shown ?? "";
}

function pickAddress(text: string, hostBoost: (s: string) => boolean, inCountry: (addr: string) => boolean = () => false): string {
  const groups = new Map<string, { n: number; best: string; score: number }>();
  for (const m of text.matchAll(ADDR_RE)) {
    const addr = trimAddress(m[0]);
    if (addr.length < 12) continue;
    const key = addr.toLowerCase().replace(/[^a-z0-9 ]/g, "").split(" ").slice(0, 2).join(" ");
    const around = text.slice(Math.max(0, (m.index ?? 0) - 120), m.index ?? 0);
    const score = (POSTCODE.test(addr.slice(4)) ? 2 : 0) + (/head ?office|headquarter|registered|corporate|located at|principal/i.test(around) ? 2 : 0) + (hostBoost(around) ? 1 : 0) + (inCountry(addr) ? 3 : 0);
    const cur = groups.get(key) ?? { n: 0, best: addr, score: 0 };
    cur.n++;
    cur.score += score;
    const rank = (a: string) => (COUNTRY_TAIL.test(a.replace(/^.*\b\d{4,5}\b/, "")) ? 1000 : 0) + (POSTCODE.test(a.slice(4)) ? 500 : 0) + a.length;
    if (rank(addr) > rank(cur.best)) cur.best = addr;
    groups.set(key, cur);
  }
  const best = [...groups.values()].sort((a, b) => b.score + b.n - (a.score + a.n))[0];
  return best?.best ?? "";
}

const LEGAL = "(?:Limited|Ltd\\.?|Pty\\.? Ltd\\.?|Inc\\.?|Incorporated|Corporation|Corp\\.?|LLC|PLC|plc|GmbH|N\\.V\\.|S\\.A\\.)\\b";

function pickOfficialName(text: string, name: string): string {
  const words = name.replace(/\s+/g, " ").trim().split(" ");
  const tries = [words.join(" "), words.slice(0, 2).join(" "), words[0]].filter((w, i, a) => w.length >= 3 && a.indexOf(w) === i);
  for (const t of tries) {
    const esc = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`\\b${esc}(?:\\s+[A-Za-z&'’-]+){0,4}?,?\\s+${LEGAL}`, "gi");
    const counts = new Map<string, number>();
    for (const m of text.matchAll(re)) {
      const v = m[0].replace(/\s+/g, " ").replace(/\s+,/g, ",").trim();
      if (/holdings|trust|foundation/i.test(v) && !/holdings|trust|foundation/i.test(name)) continue;
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    const best = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0];
    if (best) return best[0];
  }
  return "";
}

export interface SearchResult { title: string; host: string; url: string; snippet: string }

export function searchResults(text: string): SearchResult[] {
  const lines = text.split("\n");

  const results: SearchResult[] = [];
  const prevText = (i: number) => {
    for (let k = i - 1; k >= 0; k--) if (lines[k].trim()) return lines[k].trim();
    return "";
  };
  const nextText = (i: number) => {
    for (let k = i + 1; k < lines.length && k < i + 4; k++) if (lines[k].trim()) return lines[k].trim();
    return "";
  };
  lines.forEach((line, i) => {
    if (!/^\s/.test(line)) return;
    const m = /^\s*((?:[a-z0-9-]+\.)+[a-z]{2,})(\/\S*)?(?:\s{2,}(.+?))?\s*$/i.exec(line);
    if (!m) return;
    results.push({ title: prevText(i), host: m[1].toLowerCase(), url: m[1] + (m[2] ?? ""), snippet: m[3] ?? nextText(i) });
  });
  for (const m of text.matchAll(/https?:\/\/((?:[a-z0-9-]+\.)+[a-z]{2,})(\/[^\s›]*)?/gi))
    if (!results.some((r) => r.host === m[1].toLowerCase())) results.push({ title: "", host: m[1].toLowerCase(), url: m[1] + (m[2] ?? ""), snippet: "" });
  return results;
}

export function parseSearch(text: string, name: string, region: string | null = null): SearchFindings {
  const token = norm(name);
  const GENERIC = /^(university|college|school|council|group|services|international|technologies|systems|holdings|authority|department|ministry|bank|australia|national|global)$/;
  const keyWords = name.split(/\s+/).map((w) => norm(w)).filter((w) => w.length >= 4 && !GENERIC.test(w));
  const results = searchResults(text);
  const ownHost = (host: string) => !AGGREGATORS.test(host) && (host.replace(/[^a-z0-9]/g, "").includes(token) || keyWords.some((w) => host.replace(/[^a-z0-9]/g, "").includes(w)));
  const owns = results.filter((r) => ownHost(r.host));
  const regionOf = (host: string) => countryOfDomain(host);
  const own = region
    ? (owns.find((r) => regionOf(r.host) === region) ?? owns.find((r) => regionOf(r.host) === null) ?? owns[0])
    : owns[0];
  const domain = own ? own.host.replace(/^www\./, "") : "";
  const hostBoost = (s: string) => !!own && s.includes(own.host);

  const country = (addr: string) => {
    const lower = addr.toLowerCase();
    if (/\b(usa|u\.s\.a\.)\b|\b[A-Z]{2}\s\d{5}\b/.test(addr)) return "United States";
    if (/\buk\b/i.test(addr)) return "United Kingdom";
    return [...COUNTRIES].sort((a, b) => b.name.length - a.name.length).find((c) => lower.includes(c.name.toLowerCase()))?.name ?? "";
  };

  const regionName = region ? COUNTRY_BY_CODE[region]?.name.toLowerCase() : "";
  const address = pickAddress(text, hostBoost, (a) => !!regionName && (a.toLowerCase().includes(regionName) || (region === "US" && /\b(usa|u\.s\.a\.)\b|\b[A-Z]{2}\s\d{5}\b/.test(a)) || (region === "GB" && /\buk\b/i.test(a))));
  const li = /linkedin\.com\/company\/[\w%.-]+/i.exec(text);
  const descSource = results.find((r) => r.host === own?.host && r.snippet.length > 60 && !/phone|tel\b|fax|\d{3}[\s-]\d{3,4}/i.test(r.snippet));
  return {
    officialName: pickOfficialName(text, name),
    address,
    phone: pickPhone(text),
    country: country(address),
    description: descSource ? descSource.snippet.slice(0, 300) : "",
    linkedin: li ? `https://www.${li[0]}` : "",
    domain,
    searched: true,
  };
}

export async function readerText(url: string, format: "text" | "html" = "text"): Promise<string> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 25000);
  try {
    const res = await fetch(READER + url, { headers: { "X-Return-Format": format }, signal: ctl.signal });
    return res.ok ? await res.text() : "";
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

export const googleUrl = (name: string) => `https://www.google.com/search?q=${encodeURIComponent(`${name} head office address phone`)}`;

const stripTags = (h: string) =>
  h
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();

/** Bing wraps result links in a redirect that carries the real address as base64 in the u parameter. */
function bingTarget(href: string): string {
  const raw = href.replace(/&amp;/g, "&");
  const u = /[?&]u=a1([A-Za-z0-9_-]+)/.exec(raw)?.[1];
  if (u) {
    try {
      const b64 = u.replace(/-/g, "+").replace(/_/g, "/");
      return decodeURIComponent(escape(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4))));
    } catch {
      return "";
    }
  }
  return /^https?:\/\//.test(raw) && !/bing\.com\/ck\//.test(raw) ? raw : "";
}

export function bingResults(html: string): SearchResult[] {
  const out: SearchResult[] = [];
  for (const block of html.split(/<li class="b_algo"/i).slice(1)) {
    const h2 = /<h2[^>]*>([\s\S]*?)<\/h2>/i.exec(block)?.[1] ?? "";
    const href = /<a[^>]+href="([^"]+)"/i.exec(h2)?.[1] ?? /<a[^>]+href="([^"]+)"/i.exec(block)?.[1] ?? "";
    const url = bingTarget(href);
    const host = /^https?:\/\/([^/?#]+)/i.exec(url)?.[1]?.toLowerCase() ?? "";
    if (!host.includes(".")) continue;
    const snippet = stripTags(/<p[^>]*>([\s\S]*?)<\/p>/i.exec(block)?.[1] ?? /class="b_caption"[\s\S]*?<\/div>/i.exec(block)?.[0] ?? "");
    out.push({ title: stripTags(h2), host, url: url.replace(/^https?:\/\//, ""), snippet });
  }
  return out;
}

/** Web search results for a query, tied to a country, read through a public page reader. */
export async function searchWeb(query: string, _region: string | null = null): Promise<SearchResult[]> {
  const q = encodeURIComponent(query);
  const page = `https://www.bing.com/search?q=${q}`;
  let bing = bingResults(await readerText(page, "html"));
  if (bing.length === 0) bing = bingResults(await readerText(page, "html"));
  if (bing.length > 0) return bing;
  const text = await readerText(`https://html.duckduckgo.com/html/?q=${q}`);
  return /bots use DuckDuckGo too|complete the following challenge|anonymized error code/i.test(text) ? [] : searchResults(text);
}

/** The same results as the plain text a search page gives, so one parser reads them all. */
export async function searchPage(query: string, region: string | null = null): Promise<string> {
  const results = await searchWeb(query, region);
  return results.map((r) => `${r.title}\n   ${r.url}  ${r.snippet}\n`).join("\n");
}

export async function searchCompany(name: string, region: string | null = null): Promise<SearchFindings> {
  const where = region ? ` ${COUNTRY_BY_CODE[region]?.name ?? ""}` : "";
  const text = await searchPage(`${name}${where} head office address phone`, region);
  if (!text) return EMPTY;
  return parseSearch(text, name, region);
}
