import { COUNTRIES, COUNTRY_BY_CODE } from "../data/countries";

/** Country-code domains that are mostly used as ordinary words, so they say nothing about where a business is. */
const NOT_GEOGRAPHIC = new Set(["co", "me", "tv", "ai", "io", "cc", "ly", "fm", "ws", "to", "ac", "ag", "gg", "im", "sh", "vc", "la", "gl"]);

const TLD_COUNTRY: Record<string, string> = Object.fromEntries(
  COUNTRIES.map((c) => [c.code.toLowerCase(), c.code]).filter(([tld]) => !NOT_GEOGRAPHIC.has(tld)),
);
TLD_COUNTRY.uk = "GB";
delete TLD_COUNTRY.gb;

const cleanHost = (d: string) => d.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/^www\./, "").split(/[/?#\s]/)[0];

/** The country a domain belongs to when it ends in a country code, such as .com.au or .co.nz. */
export function countryOfDomain(domain: string): string | null {
  const host = cleanHost(domain);
  const last = host.split(".").pop() ?? "";
  if (last === "co" && /\.[a-z]{2}\.co$/.test(host)) return null;
  return TLD_COUNTRY[last] ?? null;
}

export const countryName = (code: string) => COUNTRY_BY_CODE[code]?.name ?? code;

export function countryCodeFromName(name: string | null | undefined): string | null {
  const n = (name ?? "").trim().toLowerCase();
  if (!n) return null;
  if (n === "usa" || n === "u.s.a." || n === "united states of america") return "US";
  if (n === "uk" || n === "great britain" || n === "england" || n === "scotland" || n === "wales") return "GB";
  return COUNTRIES.find((c) => c.name.toLowerCase() === n)?.code ?? null;
}

const SECOND_LEVEL: Record<string, string[]> = {
  AU: ["com.au", "au", "org.au", "net.au"],
  GB: ["co.uk", "uk", "org.uk"],
  NZ: ["co.nz", "nz", "org.nz"],
  ZA: ["co.za", "za", "org.za"],
  JP: ["co.jp", "jp"],
  IN: ["co.in", "in"],
  SG: ["com.sg", "sg"],
  HK: ["com.hk", "hk"],
  BR: ["com.br", "br"],
  MX: ["com.mx", "mx"],
  AR: ["com.ar", "ar"],
  US: ["com", "org"],
  CA: ["ca", "com"],
};

const INSTITUTION: Record<string, { edu: string[]; gov: string[] }> = {
  AU: { edu: ["edu.au"], gov: ["gov.au", "nsw.gov.au", "vic.gov.au", "qld.gov.au", "wa.gov.au", "sa.gov.au"] },
  NZ: { edu: ["ac.nz"], gov: ["govt.nz"] },
  GB: { edu: ["ac.uk"], gov: ["gov.uk"] },
  US: { edu: ["edu"], gov: ["gov"] },
  CA: { edu: ["ca"], gov: ["gc.ca"] },
  ZA: { edu: ["ac.za"], gov: ["gov.za"] },
};

/** Domain endings a business in this country would normally use, most likely first. */
export function domainSuffixes(code: string | null | undefined, customer = ""): string[] {
  if (!code) return ["com"];
  const lower = code === "GB" ? "uk" : code.toLowerCase();
  const base = SECOND_LEVEL[code] ?? [`com.${lower}`, `co.${lower}`, lower];
  const inst = INSTITUTION[code];
  const extra = [
    ...(inst && /universit|college|school|institute|polytechnic/i.test(customer) ? inst.edu : []),
    ...(inst && /council|department|government|authority|ministry|city of|state of|shire/i.test(customer) ? inst.gov : []),
  ];
  return [...new Set([...extra, ...base, "com"])];
}

export function countryTextMentions(text: string): string[] {
  const lower = text.toLowerCase();
  return COUNTRIES.filter((c) => new RegExp(`\\b${c.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(lower)).map((c) => c.code);
}

/** The registrable part of a host, such as bunnings.co.nz for trade.bunnings.co.nz. */
export function registrableDomain(host: string): string {
  const labels = cleanHost(host).split(".");
  if (labels.length <= 2) return labels.join(".");
  const second = labels[labels.length - 2];
  return labels.slice(/^(com|co|ac|org|net|gov|govt|edu|nsw|vic|qld)$/.test(second) ? -3 : -2).join(".");
}
