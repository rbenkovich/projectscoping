import { cleanDomain } from "./branding";
import type { Customer } from "./model";

const READER = "https://r.jina.ai/";
const ORG_TYPE = /Organization|Corporation|Company|LocalBusiness|University|School|College|Government|Hospital|NGO|Agency|Bank|Store|Place/i;
const LINK_HINT = /contact|about|company|offices?|locations?|head-?office|who-we-are|our-story/i;
const ADDRESS_LABEL = /^(head ?office|headquarters|registered office|corporate office|our office|visit us|find us|address)\b[:\s-]*/i;
const GENERIC_MAIL = /^(info|contact|enquir|hello|office|reception|general|mail|admin|support)/i;

interface Pick {
  value: string;
  score: number;
  source: string;
}

class Acc {
  fields = new Map<string, Pick>();
  emails = new Set<string>();
  sources: string[] = [];
  guessed = false;
  set(field: string, value: string | undefined, score: number, source: string) {
    const v = (value ?? "").replace(/\s+/g, " ").trim();
    if (!v) return;
    const cur = this.fields.get(field);
    if (!cur || score > cur.score) this.fields.set(field, { value: v, score, source });
  }
  get(field: string) {
    return this.fields.get(field)?.value ?? "";
  }
}

async function fetchHtml(url: string): Promise<string | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20000);
  try {
    const res = await fetch(READER + url, { headers: { "X-Return-Format": "html" }, signal: ctl.signal });
    if (!res.ok) return null;
    const text = await res.text();
    return text.length > 800 && /<html|<body|<head/i.test(text) ? text : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const str = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");

function addressFrom(v: unknown): { text: string; country: string } {
  if (!v) return { text: "", country: "" };
  if (typeof v === "string") return { text: v, country: "" };
  if (Array.isArray(v)) return addressFrom(v[0]);
  const o = v as Record<string, unknown>;
  if (o.address) return addressFrom(o.address);
  const country = typeof o.addressCountry === "object" && o.addressCountry ? str((o.addressCountry as Record<string, unknown>).name) : str(o.addressCountry);
  const parts = [str(o.streetAddress), str(o.addressLocality), str(o.addressRegion), str(o.postalCode), country].filter(Boolean);
  return { text: parts.join(", "), country };
}

function hostMatches(url: string, domain: string) {
  try {
    const h = new URL(url).hostname.replace(/^www\./, "");
    return h === domain || h.endsWith("." + domain) || domain.endsWith("." + h);
  } catch {
    return true;
  }
}

function fromJsonLd(node: unknown, acc: Acc, bonus: number, src: string, domain: string) {
  if (Array.isArray(node)) return node.forEach((n) => fromJsonLd(n, acc, bonus, src, domain));
  if (!node || typeof node !== "object") return;
  const o = node as Record<string, unknown>;
  if (o["@graph"]) fromJsonLd(o["@graph"], acc, bonus, src, domain);
  const type = Array.isArray(o["@type"]) ? o["@type"].join(" ") : str(o["@type"]);
  if (!ORG_TYPE.test(type) || /WebSite|WebPage|Product|Offer|Event/i.test(type)) return;
  const url = str(o.url);
  if (url && !hostMatches(url, domain)) return;
  const score = 3 + bonus;
  acc.set("name", str(o.legalName) || str(o.name), score, src);
  acc.set("description", str(o.description), score, src);
  acc.set("phone", str(o.telephone), score, src);
  acc.set("email", str(o.email).replace(/^mailto:/, ""), score, src);
  acc.set("founded", str(o.foundingDate).slice(0, 4), score, src);
  const emp = o.numberOfEmployees;
  acc.set("employees", typeof emp === "object" && emp ? str((emp as Record<string, unknown>).value) || str((emp as Record<string, unknown>).minValue) : str(emp), score, src);
  const addr = addressFrom(o.address ?? o.location);
  acc.set("address", addr.text, score + 1, src);
  acc.set("country", addr.country, score, src);
  const same = Array.isArray(o.sameAs) ? o.sameAs : [o.sameAs];
  same.map(str).filter((u) => /linkedin\.com\/(company|school)\//i.test(u)).forEach((u) => acc.set("linkedin", u, score, src));
  if (o.contactPoint) {
    const cps = Array.isArray(o.contactPoint) ? o.contactPoint : [o.contactPoint];
    cps.forEach((cp) => {
      const c = cp as Record<string, unknown>;
      acc.set("phone", str(c.telephone), score - 1, src);
      acc.set("email", str(c.email).replace(/^mailto:/, ""), score - 1, src);
    });
  }
}

function parsePage(html: string, src: string, domain: string, acc: Acc): boolean {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const title = (doc.querySelector("title")?.textContent ?? "").trim();
  if (/not found|404|access denied|forbidden|error/i.test(title)) return false;
  const bonus = /contact|head|location|office/i.test(src) ? 1 : 0;

  doc.querySelectorAll('script[type="application/ld+json"]').forEach((s) => {
    try {
      fromJsonLd(JSON.parse(s.textContent ?? ""), acc, bonus, src, domain);
    } catch {
      /* ignore malformed JSON-LD */
    }
  });

  const meta = (sel: string) => doc.querySelector(sel)?.getAttribute("content") ?? "";
  acc.set("name", meta('meta[property="og:site_name"]'), 2, src);
  const label = domain.split(".")[0].replace(/-/g, "");
  const seg = title.split(/\s[|\u2013\u2014-]\s|,\s/).map((x) => x.trim()).find((x) => x && x.toLowerCase().replace(/[^a-z0-9]/g, "").includes(label));
  acc.set("name", seg, 1, src);
  acc.set("description", meta('meta[name="description"]') || meta('meta[property="og:description"]'), 1, src);

  const emails: string[] = [];
  doc.querySelectorAll('a[href^="mailto:"]').forEach((a) => {
    const e = decodeURIComponent((a.getAttribute("href") ?? "").slice(7).split("?")[0]).trim().toLowerCase();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) emails.push(e);
  });
  emails.forEach((e) => acc.emails.add(e));
  const own = emails.filter((e) => e.endsWith("@" + domain) || e.endsWith("." + domain));
  const generic = own.find((e) => GENERIC_MAIL.test(e));
  acc.set("email", generic, 2 + bonus, src);

  const tel = doc.querySelector('a[href^="tel:"]');
  if (tel) acc.set("phone", decodeURIComponent((tel.getAttribute("href") ?? "").slice(4)).trim(), 2 + bonus, src);

  doc.querySelectorAll("address").forEach((el) => {
    const t = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    if (t.length >= 15 && t.length <= 240 && /\d/.test(t)) acc.set("address", t, 3 + bonus, src);
  });

  if (!acc.get("address")) {
    doc.querySelectorAll("h1,h2,h3,h4,h5,strong,b,dt,span,p,div,li").forEach((el) => {
      const own = (el.textContent ?? "").replace(/\s+/g, " ").trim();
      if (own.length > 260) return;
      if (ADDRESS_LABEL.test(own) && own.length > 22 && /\d/.test(own)) {
        acc.set("address", own.replace(ADDRESS_LABEL, ""), 1 + bonus, src);
        acc.guessed = true;
      } else if (own.length <= 40 && ADDRESS_LABEL.test(own)) {
        const next = (el.nextElementSibling?.textContent ?? "").replace(/\s+/g, " ").trim();
        if (next.length >= 15 && next.length <= 240 && /\d/.test(next)) {
          acc.set("address", next, 1 + bonus, src);
          acc.guessed = true;
        }
      }
    });
  }

  if (!acc.get("address") || (acc.fields.get("address")?.score ?? 0) < 2) {
    const LABEL = /(physical|street|head ?office|headquarters|registered office|corporate office|visit us|our address|^address)/i;
    const STOP = /postal|po box|phone|email|fax|opening hours/i;
    doc.querySelectorAll("h1,h2,h3,h4,h5,h6,strong,b,dt,p,span,div").forEach((el) => {
      const own = (el.textContent ?? "").replace(/\s+/g, " ").trim();
      if (own.length > 40 || !LABEL.test(own) || STOP.test(own)) return;
      const parts: string[] = [];
      let n = el.nextElementSibling;
      while (n && parts.length < 3) {
        const t = (n.textContent ?? "").replace(/\s+/g, " ").trim();
        if (!t || t.length > 120 || STOP.test(t)) break;
        parts.push(t);
        n = n.nextElementSibling;
      }
      const joined = parts.join(", ");
      if (joined.length >= 12 && /\d/.test(joined)) {
        acc.set("address", joined, 2 + bonus, src);
        acc.guessed = true;
      }
    });
  }

  if (!acc.get("address")) {
    const STREET = /^(level |suite |floor |unit |po box )?\d+[a-z]?[\s,/-]+.*\b(street|st|road|rd|avenue|ave|drive|dr|lane|ln|way|place|pl|boulevard|blvd|court|ct|terrace|square|parade|highway|hwy|crescent|cres)\b/i;
    for (const el of Array.from(doc.querySelectorAll("p,li,address,div"))) {
      if (el.children.length > 6 || (el.textContent ?? "").length > 220) continue;
      const lines = el.innerHTML
        .split(/<br\s*\/?>/i)
        .map((l) => l.replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/\s+/g, " ").trim())
        .filter(Boolean);
      const at = lines.findIndex((l) => STREET.test(l) && l.length < 90);
      if (at >= 0 && lines.length >= 2 && !/^tel|^phone|^email/i.test(lines[at])) {
        acc.set("address", lines.slice(at, at + 3).join(", "), 1 + bonus, src);
        acc.guessed = true;
        break;
      }
    }
  }

  doc.querySelectorAll('a[href*="linkedin.com/company/"],a[href*="linkedin.com/school/"]').forEach((a) => {
    acc.set("linkedin", (a.getAttribute("href") ?? "").split("?")[0], 1, src);
  });
  return true;
}

function candidateLinks(html: string, base: string, domain: string): string[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const found: { url: string; rank: number }[] = [];
  doc.querySelectorAll("a[href]").forEach((a) => {
    try {
      const u = new URL(a.getAttribute("href") ?? "", base);
      if (!/^https?:$/.test(u.protocol) || !hostMatches(u.href, domain)) return;
      const label = `${u.pathname} ${a.textContent ?? ""}`;
      if (!LINK_HINT.test(label) || u.pathname.split("/").length > 4) return;
      const exact = /^\/(contact|contacts|contact-us|about\/contact|about-us\/contact)\/?$/i.test(u.pathname);
      const rank = exact ? 0 : /contact/i.test(label) ? 1 : /head|office|location/i.test(label) ? 2 : 3;
      found.push({ url: u.origin + u.pathname.replace(/\/$/, ""), rank });
    } catch {
      /* ignore bad links */
    }
  });
  const seen = new Set<string>();
  return found
    .sort((x, y) => x.rank - y.rank || x.url.length - y.url.length)
    .map((f) => f.url)
    .filter((u) => (seen.has(u) ? false : (seen.add(u), true)))
    .slice(0, 3);
}

const TLD_COUNTRY: Record<string, string> = {
  nz: "New Zealand", au: "Australia", uk: "United Kingdom", ca: "Canada", us: "United States", fr: "France", nl: "Netherlands",
  ch: "Switzerland", za: "South Africa", sg: "Singapore", hk: "Hong Kong", se: "Sweden", no: "Norway", dk: "Denmark", fi: "Finland",
  is: "Iceland", ie: "Ireland", de: "Germany", mx: "Mexico", br: "Brazil", ar: "Argentina", cl: "Chile", co: "Colombia",
};

function countryFromDomain(domain: string): string {
  return TLD_COUNTRY[domain.split(".").pop() ?? ""] ?? "";
}

export async function lookupCompany(website: string): Promise<Partial<Customer> & { status: Customer["status"] }> {
  const domain = cleanDomain(website);
  if (!domain.includes(".")) return { status: "none" };
  const acc = new Acc();

  let homeUrl = `https://${domain}`;
  let home = await fetchHtml(homeUrl);
  if (!home) {
    homeUrl = `https://www.${domain}`;
    home = await fetchHtml(homeUrl);
  }
  if (!home) return { status: "error", domain };

  acc.sources.push(homeUrl);
  parsePage(home, homeUrl, domain, acc);

  let links = candidateLinks(home, homeUrl, domain);
  if (!links.length) links = ["/contact-us", "/contact", "/about-us", "/about"].map((p) => new URL(p, homeUrl).href).slice(0, 3);
  const pages = await Promise.all(links.map(async (u) => ({ u, html: await fetchHtml(u) })));
  pages.forEach(({ u, html }) => {
    if (!html) return;
    if (parsePage(html, u, domain, acc)) acc.sources.push(u);
  });

  const out: Partial<Customer> = {
    domain,
    officialName: acc.get("name"),
    description: acc.get("description").slice(0, 400),
    address: acc.get("address"),
    phone: acc.get("phone"),
    email: acc.get("email"),
    founded: acc.get("founded"),
    employees: acc.get("employees"),
    linkedin: acc.get("linkedin"),
    country: acc.get("country") || countryFromDomain(domain),
    addressGuessed: !!acc.get("address") && (acc.fields.get("address")?.score ?? 0) <= 2,
    foundEmails: [...acc.emails].slice(0, 8),
    sources: acc.sources,
    fetchedAt: new Date().toISOString().slice(0, 10),
  };
  const key = ["officialName", "address", "phone", "email"] as const;
  const got = key.filter((k) => out[k]).length;
  return { ...out, status: got === 0 ? "none" : got >= 3 ? "found" : "partial" };
}

const REGION_BY_COUNTRY: [RegExp, string][] = [
  [/united states|^usa?$|canada/i, "AMS - US/CA"],
  [/mexico|brazil|argentina|chile|colombia|peru|uruguay|costa rica|panama/i, "AMS - LATAM"],
  [/australia|new zealand/i, "APAC - ANZ"],
  [/singapore|hong kong/i, "APAC - Singapore/Hong Kong"],
  [/france/i, "EMEA - France"],
  [/netherlands/i, "EMEA - Netherlands"],
  [/denmark|finland|norway|sweden|iceland/i, "EMEA - Nordics"],
  [/south africa/i, "EMEA - South Africa"],
  [/switzerland/i, "EMEA - Switzerland"],
  [/united kingdom|^uk$|^gb$|england|scotland|wales|northern ireland/i, "EMEA - UK"],
];

export function suggestRegion(c: Customer): string | null {
  const text = `${c.country} ${c.address.split(",").slice(-2).join(" ")}`;
  for (const [re, region] of REGION_BY_COUNTRY) if (re.test(text)) return region;
  return null;
}
