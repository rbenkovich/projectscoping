import { getConnectors } from "./connectorstore";
import { newApp } from "./defaults";
import type { AppLine, Project } from "./model";
import { listedApps, prepare, readStructure, sectionedLists } from "./docread";

export const SAMPLE_PROMPTS = [
  "Provide an estimate for a massive rollout. Authoritative source is Workday. Provisioning to AWS, Azure, Google Workspace, SAP ERP, Salesforce, Zoom, and Slack. Include ServiceNow integration.",
  "Workday as our HR source and set up provisioning to Active Directory, plus Password Management and Access Requests.",
  "Please estimate a medium paced project with SuccessFactors, provisioning to Azure AD and Google Workspace. Include full Lifecycle Management and Access Certifications.",
  "Onboard Okta with provisioning for Active Directory, Salesforce, and 2 disconnected applications integrated via ServiceNow ticketing.",
  "Implement Workday as our HR source, with provisioning to Active Directory, and one disconnected app with ServiceNow ticketing at a medium pace.",
];

const ALIASES: [RegExp, string, string][] = [
  [/oracle(?:\s+fusion)?(?:\s+cloud)?\s+hcm\b/i, "Oracle HCM Cloud", "Oracle HCM"],
  [/people\s?soft(?:\s+hcm)?/i, "Oracle PeopleSoft HCM", "PeopleSoft HCM"],
  [/sap\s+(?:hr\/hcm|hr|hcm)\b/i, "SAP HR/HCM", "SAP HR"],
  [/bamboo\s?hr/i, "BambooHR", "BambooHR"],
  [/\bukg\b(?:\s+pro)?|\bultipro\b/i, "UKG Pro Core HCM", "UKG"],
  [/\b(?:ceridian\s+)?dayforce\b|\bceridian\b/i, "Ceridian Dayforce HCM", "Dayforce"],
  [/amazon web services|\baws\b/i, "Amazon Web Services", "AWS"],
  [/azure ad|azure active directory|entra( id)?|\bazure\b/i, "Microsoft Entra ID", "Entra ID"],
  [/[Aa]ctive [Dd]irector(?:y|ies)|ACTIVE DIRECTOR(?:Y|IES)|\bADs?\b/, "Microsoft Active Directory", "Active Directory"],
  [/g[- ]?suite|google workspace/i, "Google Workspace", "Google Workspace"],
  [/sap\s+s\/?4\s?hana\s+cloud/i, "SAP S/4HANA Cloud", "SAP S/4HANA Cloud"],
  [/sap\s+s\/?4\s?hana(?:\s+finance)?/i, "SAP Direct", "SAP S/4HANA"],
  [/sap erp|\bsap\b(?!\s+(?:success\s?factors|ariba|concur|field\s?glass|commerce|analytics|btp|grc|iag|identity|portal|cloud\s+identity|hana|ase))/i, "SAP Direct", "SAP ERP"],
  [/success\s?factors/i, "SuccessFactors", "SuccessFactors"],
  [/\bworkday\s+(?:cloud\s+)?(?:financial(?:s|\s+management)?|adaptive(?:\s+planning)?|expenses?|procurement|prism(?:\s+analytics)?|strategic\s+sourcing)\b/i, "Workday Accounts", "Workday Financials"],
  [/\bworkday\b/i, "Workday", "Workday"],
  [/atlassian\s+data\s?center/i, "Atlassian Data Center", "Atlassian Data Center"],
  [/atlassian\s+server/i, "Atlassian Suite - Server", "Atlassian Server"],
  [/\batlassian\b|\bjira\b|\bconfluence\b/i, "Atlassian Suite - Cloud", "Atlassian Cloud"],
  [/\bokta\b/i, "Okta", "Okta"],
  [/salesforce/i, "Salesforce", "Salesforce"],
  [/\bzoom\b/i, "Zoom", "Zoom"],
  [/\bslack\b/i, "Slack", "Slack"],
  [/meditech/i, "MEDITECH", "MEDITECH"],
  [/\bcerner\b/i, "Cerner Healthcare", "Cerner"],
  [/\bsybase\b|\bsap\s+ase\b/i, "Sybase (SAP ASE)", "Sybase"],
  [/\bepic\b/i, "Epic EMP", "Epic"],
  [/service\s?now/i, "ServiceNow", "ServiceNow"],
];

const DEFAULT_FALLBACK_CONNECTOR = "Web Services/REST/SaaS Connectivity";

function guessConnector(name: string, desc = ""): { type: string; assumed: boolean } {
  const combined = `${name} ${desc}`.trim();
  const direct = systemsIn(name, false)[0] ?? systemsIn(combined, false)[0];
  if (direct) return { type: direct.type, assumed: false };
  if (/\b(?:exchange\s*365|exchange\s+online|o365|m365|office\s*365|microsoft\s*365)\b/i.test(combined)) return { type: "Microsoft Entra ID", assumed: true };
  if (/\b(?:ms\s?sql|sql\s+server)\b/i.test(combined)) return { type: "Microsoft SQL Server", assumed: true };
  if (/\b(?:oracle\s+db|oracle\s+database|postgres(?:ql)?|mysql|mariadb|jdbc|database|\bdb\b)\b/i.test(combined)) return { type: "JDBC", assumed: true };
  if (/\bldap\b/i.test(combined)) return { type: "LDAP", assumed: true };
  if (/\b(?:flat[- ]?file|delimited|csv|sftp)\b/i.test(combined)) return { type: "Delimited File/Flat File Generic", assumed: true };
  return { type: DEFAULT_FALLBACK_CONNECTOR, assumed: true };
}

const HR_SOURCES = new Set(["Workday", "SuccessFactors", "Oracle HCM Cloud", "SAP HR/HCM", "UKG Pro Core HCM", "Ceridian Dayforce HCM", "MEDITECH", "Oracle PeopleSoft HCM", "Oracle HRMS", "BambooHR", "NELM"]);
const NUM_WORDS: Record<string, number> = { one: 1, a: 1, an: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };
const NUMTOK = "(\\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)";
const NOUNS = "(?:domains?|forests?|instances?|tenants?|orgs?|organi[sz]ations?|accounts?|environments?|servers?|directories|installations?|deployments?|sources?|connectors?|connections?)";
const NAME_BLOCK = new Set(["custom"]);
const ADJ = "(?:separate|different|distinct|individual|additional|more|new|existing|legacy|on[- ]?prem(?:ise|ises)?|cloud|production|prod|dev(?:elopment)?|test|sandbox|regional|local|standalone|primary|secondary)";

/** How many of an application the text asks for, from words right next to its name ("5 active directories", "Workday x2", "Okta (3 tenants)"). */
export function quantityNear(text: string, idx: number, len: number): number | null {
  const before = text.slice(Math.max(0, idx - 56), idx);
  const after = text.slice(idx + len, idx + len + 70);
  const pick = (m: RegExpExecArray | null) => {
    if (!m) return null;
    const n = toNum(m[1]);
    return Number.isFinite(n) && n >= 1 && n <= 500 ? n : null;
  };
  return (
    pick(new RegExp(`(?:^|[^\\w$.])${NUMTOK}\\s*(?:[x\u00d7]\\s*)?(?:${ADJ}[\\s,-]+){0,2}$`, "i").exec(before)) ??
    pick(new RegExp(`(?:^|[^\\w$.])${NUMTOK}\\s+(?:${ADJ}\\s+)?${NOUNS}\\s+(?:of|for|in|on|across)\\s+(?:the\\s+)?$`, "i").exec(before)) ??
    pick(/^\s*[x\u00d7]\s*(\d{1,3})\b/i.exec(after)) ??
    pick(new RegExp(`^\\s*\\(\\s*(?:x\\s*)?${NUMTOK}\\s*(?:x|${NOUNS})?\\s*\\)`, "i").exec(after)) ??
    pick(new RegExp(`^\\s*[:\\-\u2013,]\\s*${NUMTOK}\\s*(?:x\\b|${NOUNS}\\b)`, "i").exec(after)) ??
    pick(new RegExp(`^\\s*(?:with|across|in|has|having|spanning|over|for|covering)\\s+${NUMTOK}\\s+${NOUNS}\\b`, "i").exec(after))
  );
}
const toNum = (s: string) => (Number.isNaN(Number(s)) ? NUM_WORDS[s.toLowerCase()] ?? NaN : Number(s));

const AUTH_CUES: { re: RegExp; strong: boolean }[] = [
  { re: /(?<!non-)authoritative\s+hr\s+systems?/gi, strong: true },
  { re: /(?<!non-)authoritative\s+(?:hr\s+)?sources?/gi, strong: true },
  { re: /(?:hr|staff|employee|workforce|people|human\s+resources?)\s+sources?\s+of\s+truth/gi, strong: true },
  { re: /sources?\s+of\s+truth\s+for\s+(?:the\s+)?(?:hr\b|staff|employees?|workforce|people|workers?|human\s+resources?)/gi, strong: true },
  { re: /\bhris\b/gi, strong: true },
  { re: /human\s+resources?\s+systems?/gi, strong: true },
  { re: /\bhr\s+systems?/gi, strong: true },
  { re: /\bhr\s+sources?\b/gi, strong: true },
  { re: /(?:staff|employee|people|workforce)\s+repositor(?:y|ies)/gi, strong: true },
  { re: /master\s+(?:list|record)s?\s+of\s+(?:people|employees|staff|workers)/gi, strong: true },
  { re: /systems?\s+of\s+record/gi, strong: false },
  { re: /sources?\s+of\s+truth/gi, strong: false },
];
const PEOPLE_WORD = /\bhr\b|hcm|hris|staff|employees?|workforce|human\s+resources?|people|workers?/i;
const NAME_WORDS = "[A-Z][A-Za-z0-9]*(?:\\s+[A-Z][A-Za-z0-9]*){0,3}";
const NAME_STOP = new Set("the this our their source system systems identity single master current future new any all integration connect using with from for and both its that these those each core enable ensure while authoritative human resource resources staff employee people workforce management platform application applications service services user users data information record records truth repository appendix detailed implementation automated existing internal external multiple primary secondary integrates creates provides establishes includes supports drives manages handles covers requires enables allows uses connects triggers embeds forms ensures such following across into".split(" "));

function tidyName(raw: string): string | null {
  const name = raw.replace(/['’]s$/i, "").replace(/\s+/g, " ").trim();
  const parts = name.split(" ");
  if (!name || parts.length > 4 || name.length < 3) return null;
  if (parts.every((w) => NAME_STOP.has(w.toLowerCase()))) return null;
  if (/^[A-Z]{2,6}$/.test(name)) return null;
  return /[A-Z]/.test(name) ? name : name.replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

interface NamedSource { type: string; label: string; index: number; len?: number }

function systemsIn(fragment: string, hrOnly: boolean): NamedSource[] {
  const found: NamedSource[] = [];
  const seen = new Set<string>();
  const take = (type: string, label: string, at: number, len: number) => {
    if (seen.has(type) || (hrOnly && !HR_SOURCES.has(type))) return;
    seen.add(type);
    found.push({ type, label, index: at, len });
  };
  for (const [re, type, label] of ALIASES) {
    const m = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g").exec(fragment);
    if (m) take(type, label, m.index, m[0].length);
  }
  for (const n of getConnectors().map((c) => c.name)) {
    if (n.length < 5 || seen.has(n) || NAME_BLOCK.has(n.toLowerCase())) continue;
    const at = fragment.toLowerCase().indexOf(n.toLowerCase());
    if (at >= 0) take(n, n, at, n.length);
  }
  return found;
}

function nameBeside(text: string, idx: number, len: number): string | null {
  const before = text.slice(Math.max(0, idx - 90), idx);
  const after = text.slice(idx + len, idx + len + 80);
  const lead = new RegExp(`(${NAME_WORDS})\\s*(?:\\([^)]{0,40}\\))?\\s*(?:as|is|being|remains|serves\\s+as|will\\s+be|acts\\s+as)?\\s*(?:the|an|our|their|a)?\\s*$`).exec(before)
    ?? new RegExp(`(${NAME_WORDS})\\s*\\(\\s*$`).exec(before);
  const fromBefore = lead ? tidyName(lead[1]) : null;
  if (fromBefore) return fromBefore;
  const trail = /^\s*(?:[A-Za-z]+\s+){0,4}\(\s*([A-Za-z][A-Za-z0-9]+)/.exec(after)
    ?? /^\s*(?:is|are|was|were|:|[-–—]|,\s*|such\s+as\s+|including\s+|namely\s+|called\s+|named\s+)\s*(?:the\s+|an\s+|our\s+)?([A-Za-z][A-Za-z0-9]*(?:\s+[A-Z][A-Za-z0-9]*){0,3})/.exec(after);
  return trail ? tidyName(trail[1]) : null;
}

const LIST_JOIN = /^\s*(?:\([^)]{0,50}\))?\s*(?:,|;|\band\b|&|\/|\+|\bor\b)\s*(?:and\s+)?$/i;

/** The HR systems named together in one list ("Workday and SuccessFactors"), so each counts as a source. */
function hrChain(all: NamedSource[], first: NamedSource, windowText: string, idx: number): NamedSource[] {
  const sorted = [...all].sort((a, b) => a.index - b.index);
  const chains: NamedSource[][] = [];
  for (const s of sorted) {
    const chain = chains[chains.length - 1];
    const prev = chain?.[chain.length - 1];
    if (prev && LIST_JOIN.test(windowText.slice(prev.index + (prev.len ?? 0), s.index))) chain.push(s);
    else chains.push([s]);
  }
  const mine = chains.find((c) => c.includes(first)) ?? [first];
  return mine.map((s) => ({ type: s.type, label: s.label, index: idx }));
}

/** A system the text names as the authoritative source: "Aurion (HR System) as the HR Source of Truth", "Oracle HCM is the authoritative source". */
export function authoritativeSources(text: string): NamedSource[] {
  const out: NamedSource[] = [];
  const seen = new Set<string>();
  const add = (s: NamedSource) => {
    const key = (s.type || s.label).toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(s);
  };
  for (const cue of AUTH_CUES) {
    for (const m of text.matchAll(new RegExp(cue.re.source, cue.re.flags))) {
      const idx = m.index ?? 0;
      const windowText = text.slice(Math.max(0, idx - 110), Math.min(text.length, idx + m[0].length + 110));
      if (!cue.strong && !PEOPLE_WORD.test(windowText)) continue;
      const tail = /^\s*[:\u2013\u2014-]\s*/.exec(text.slice(idx + m[0].length, idx + m[0].length + 6));
      if (tail) {
        const right = systemsIn(text.slice(idx + m[0].length + tail[0].length, idx + m[0].length + tail[0].length + 48), false).find((k) => k.index <= 8);
        if (right) {
          add({ type: right.type, label: right.label, index: idx });
          continue;
        }
      }
      const named = nameBeside(text, idx, m[0].length);
      const known = systemsIn(windowText, false);
      const hr = known.find((s) => HR_SOURCES.has(s.type));
      const namedType = named ? systemsIn(named, false)[0] : undefined;
      if (named && !namedType && !/^[A-Z]{2,6}$/.test(named)) add({ type: "", label: named, index: idx });
      else if (namedType) add({ type: namedType.type, label: namedType.label, index: idx });
      else if (hr) for (const s of hrChain(known.filter((k) => HR_SOURCES.has(k.type)), hr, windowText, idx)) add(s);
      else if (cue.strong && known[0]) add(known[0]);
    }
  }
  return out;
}

export type FindingKind = "app" | "feature" | "integration" | "disconnected" | "pace" | "migration" | "profiles" | "rates";

export interface Finding {
  id: string;
  kind: FindingKind;
  label: string;
  detail?: string;
  snippet: string;
  sources: string[];
  payload: Record<string, unknown>;
}

const snip = (text: string, idx: number, len: number) => {
  const a = Math.max(0, idx - 70);
  const b = Math.min(text.length, idx + len + 90);
  return (a > 0 ? "..." : "") + text.slice(a, b).replace(/\s+/g, " ").trim() + (b < text.length ? "..." : "");
};

export function detect(raw: string, source: string): Finding[] {
  const text = prepare(raw);
  const { masked, rows, offsets } = readStructure(text);
  const rowLines = new Set(rows.map((r) => r.line));
  const lineOf = (idx: number) => {
    let lo = 0;
    let hi = offsets.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (offsets[mid] <= idx) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  const out: Finding[] = [];
  const add = (f: Omit<Finding, "sources">) => out.push({ ...f, sources: [source] });
  const find = (re: RegExp) => {
    const m = re.exec(text);
    return m ? { m, snippet: snip(text, m.index, m[0].length) } : null;
  };

  let rest = text;
  const names = [...getConnectors().map((c) => c.name)].sort((a, b) => b.length - a.length);
  const seen = new Set<string>();
  const usedIds = new Set<string>();
  const handledLines = new Set<number>();

  // Parse explicit HR Sources and Downstream Apps sections first so each line becomes its own item
  // and indented sub-bullets under an HR source set its identity profile count.
  const sections = sectionedLists(raw);
  const blankLine = (lineIdx: number) => {
    handledLines.add(lineIdx);
    const start = offsets[lineIdx];
    if (start === undefined) return;
    const end = lineIdx + 1 < offsets.length ? offsets[lineIdx + 1] - 1 : rest.length;
    if (end > start) rest = rest.slice(0, start) + " ".repeat(end - start) + rest.slice(end);
  };
  let perSourceProfiles = false;

  const FORMS_RE = /\b(?:forms?\s+in\s+isc|isc\s+forms?|sailpoint\s+forms?)\b/i;
  let formsDetected = false;

  for (const s of sections.sources) {
    blankLine(s.line);
    if (FORMS_RE.test(s.name)) {
      formsDetected = true;
      const subNote = s.subItems.length > 0 ? ` for ${s.subItems.join(" and ")}` : "";
      add({
        id: "integration:forms",
        kind: "integration",
        label: `Forms in ISC${subNote}`,
        detail: "Adds Medium Complexity Advanced Use Cases / Workflows & Forms (line 79) to the scope, not as an onboarded application",
        snippet: snip(text, offsets[s.line] ?? 0, s.name.length),
        payload: { key: "forms", count: 1 },
      });
      continue;
    }
    const { type, assumed } = guessConnector(s.name);
    const id = usedIds.has(`app:${type}`) ? `app:src:${s.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` : `app:${type}`;
    usedIds.add(id);
    seen.add(type);
    const profiles = s.subItems.length >= 2 ? s.subItems.length : undefined;
    if (profiles) perSourceProfiles = true;
    const subNote = s.subItems.length > 0 ? ` (${s.subItems.length} identity profile${s.subItems.length === 1 ? "" : "s"}: ${s.subItems.join(", ")})` : "";
    const detail = `${assumed ? "Assumed connector" : "Connector"}: ${type} (authoritative source${subNote ? `, ${subNote.slice(2, -1)}` : ""})`;
    add({
      id,
      kind: "app",
      label: s.name,
      detail,
      snippet: snip(text, offsets[s.line] ?? 0, s.name.length),
      payload: { type, label: s.name, auth: true, qty: 1, distinct: true, ...(profiles ? { profiles } : {}) },
    });
  }

  const sectionApps = [...sections.apps];
  if (sectionApps.length === 0) {
    for (const run of sections.numberedRuns) {
      const shortNames = run.filter((x) => x.name.split(/\s+/).length <= 6).length;
      const knownHits = run.filter((x) => systemsIn(x.name, false).length > 0 || /\b(?:exchange\s*365|o365|m365|office\s*365)\b/i.test(x.name)).length;
      if (shortNames >= Math.ceil(run.length * 0.7) && knownHits >= 2) {
        sectionApps.push(...run);
      }
    }
  }

  for (const a of sectionApps) {
    blankLine(a.line);
    const { type, assumed } = guessConnector(a.name, a.desc);
    const slug = a.rawLine.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const id = !assumed && !usedIds.has(`app:${type}`) ? `app:${type}` : `app:item:${slug}`;
    usedIds.add(id);
    seen.add(type);
    const label = a.desc ? `${a.name} - ${a.desc}` : a.name;
    const detail = assumed
      ? `Assumed connector: ${type} (no exact match in the connector library; change on the Applications tab if needed)`
      : `Connector: ${type}`;
    add({
      id,
      kind: "app",
      label,
      detail,
      snippet: snip(text, offsets[a.line] ?? 0, a.rawLine.length),
      payload: { type, label, auth: false, qty: 1, distinct: true },
    });
  }

  const foundApp = (type: string, label: string, ms: RegExpMatchArray[]) => {
    if (seen.has(type) || ms.length === 0) return;
    seen.add(type);
    let qty = 1;
    let at = ms[0];
    for (const m of ms) {
      const n = quantityNear(masked, m.index ?? 0, m[0].length);
      if (n !== null && n > qty) {
        qty = n;
        at = m;
      }
    }
    const numberedAt = ms.find((m) => rowLines.has(lineOf(m.index ?? 0)));
    const numbered = !!numberedAt;
    if (qty === 1 && numberedAt) at = numberedAt;
    add({
      id: `app:${type}`,
      kind: "app",
      label: qty > 1 ? `${qty} x ${label}` : label,
      detail: `Connector: ${type}${HR_SOURCES.has(type) ? " (likely authoritative source)" : ""}${qty > 1 ? `. Quantity ${qty}, as stated in your text` : numbered ? ". Listed in a numbered table or list, so its row number was not read as a quantity" : ""}`,
      snippet: snip(text, at.index ?? 0, at[0].length),
      payload: { type, label, auth: HR_SOURCES.has(type), qty },
    });
  };
  const all = (re: RegExp, src: string) => [...src.matchAll(new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g"))];
  const blank = (ms: RegExpMatchArray[]) => {
    for (const m of ms) rest = rest.slice(0, m.index ?? 0) + " ".repeat(m[0].length) + rest.slice((m.index ?? 0) + m[0].length);
  };
  const aliasTypes = new Set(ALIASES.map(([, t]) => t));
  for (const n of names) {
    if (n.length < 5 || aliasTypes.has(n)) continue;
    if (NAME_BLOCK.has(n.toLowerCase())) continue;
    const ms = all(new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"), rest);
    if (ms.length) {
      foundApp(n, n, ms);
      blank(ms);
    }
  }
  for (const [re, type, label] of ALIASES) {
    if (type === "ServiceNow") continue;
    const ms = all(re, rest);
    if (ms.length) {
      foundApp(type, label, ms);
      blank(ms);
    }
  }

  for (const src of authoritativeSources(text)) {
    const id = src.type ? `app:${src.type}` : `app:named:${src.label.toLowerCase()}`;
    const existing = out.find((f) => f.id === id);
    const note = src.type
      ? "Named in your document as the authoritative source"
      : "Named in your document as the authoritative source. No connector matches this name, so choose one on the Applications tab";
    if (existing) {
      existing.payload.auth = true;
      if (!existing.payload.distinct) existing.detail = `${note}${Number(existing.payload.qty) > 1 ? `. Quantity ${existing.payload.qty}, as stated in your text` : ""}`;
      continue;
    }
    const at = text.slice(src.index, src.index + 1);
    add({
      id,
      kind: "app",
      label: src.label,
      detail: note,
      snippet: snip(text, src.index, at.length),
      payload: { type: src.type, label: src.label, auth: true, qty: 1, ...(src.type ? {} : { named: true }) },
    });
  }

  const authIds = new Set(authoritativeSources(text).map((a) => (a.type ? `app:${a.type}` : `app:named:${a.label.toLowerCase()}`)));
  if (authIds.size) {
    for (const f of out) {
      if (f.kind === "app" && f.payload.auth && !f.payload.distinct && HR_SOURCES.has(String(f.payload.type)) && !authIds.has(f.id)) {
        f.payload.auth = false;
        f.detail = "Named in your document, but another system is stated as the authoritative source, so this is added as an application to provision";
      }
    }
  }

  if (out.some((f) => f.id === "app:Workday Accounts")) {
    const i = out.findIndex((f) => f.id === "app:Workday" && !f.payload.auth);
    if (i >= 0) out.splice(i, 1);
  }

  const snowRow = rows.find((r) => /service\s?now/i.test(r.text));
  if (snowRow && !out.some((f) => f.id === "app:ServiceNow")) {
    const at = text.indexOf(snowRow.text, offsets[snowRow.line]);
    add({
      id: "app:ServiceNow",
      kind: "app",
      label: "ServiceNow",
      detail: "Connector: ServiceNow. Listed in a numbered table or list of target applications, so it is added to provision to as well as used for requests",
      snippet: snip(text, Math.max(0, at), snowRow.text.length),
      payload: { type: "ServiceNow", label: "ServiceNow", auth: false, qty: 1 },
    });
  }

  const known = new Set(out.filter((f) => f.kind === "app").map((f) => String(f.payload.label).toLowerCase()));
  for (const { name, text: desc } of listedApps(raw)) {
    if (systemsIn(name, false).length || known.has(name.toLowerCase())) continue;
    const label = name.replace(/\s*\([^)]*\)\s*$/, "").trim() || name;
    const id = `app:listed:${label.toLowerCase()}`;
    if (!label || out.some((f) => f.id === id) || out.some((f) => f.id === `app:named:${label.toLowerCase()}`)) continue;
    const base = /\b(?:built|based|running|hosted)\s+on\s+([^.;\n]{3,60})/i.exec(desc);
    const host = base ? systemsIn(base[1], false)[0] : undefined;
    if (host) {
      const dup = out.findIndex((f) => f.id === `app:${host.type}` && Number(f.payload.qty ?? 1) === 1 && !f.payload.auth);
      if (dup >= 0) out.splice(dup, 1);
      add({
        id,
        kind: "app",
        label,
        detail: `Connector: ${host.type}. The document says ${label} is built on ${host.label}, so they are counted as one application`,
        snippet: snip(text, Math.max(0, text.indexOf(label)), label.length),
        payload: { type: host.type, label, auth: false, qty: 1 },
      });
      continue;
    }
    add({
      id,
      kind: "app",
      label,
      detail: "Listed in an applications table. No connector in the library matches this name, so choose one on the Applications tab",
      snippet: snip(text, Math.max(0, text.indexOf(label)), label.length),
      payload: { type: "", label, auth: false, qty: 1, listed: true },
    });
  }

  const ADD_WORDS = /^(?:other|additional|more|further|extra|remaining)\b/i;
  const generic = new RegExp(`(?:^|[^\\w$.])${NUMTOK}\\s+((?:(?:other|additional|more|further|extra|remaining|priority|target|in[- ]scope|mvp|key|critical|core|saas|cloud|business|custom|downstream|connected|integrated|managed|onboarded|production|enterprise|legacy|on[- ]?prem(?:ise)?|lob|line[- ]of[- ]business|identity|iga|iam)\\s+){0,3})(?:applications?|apps|systems)\\b`, "gi");
  let additive = 0;
  let scope = sections.declaredAppTotal;
  let genericAt: RegExpExecArray | null = null;
  for (let gm = generic.exec(masked); gm; gm = generic.exec(masked)) {
    const n = toNum(gm[1]);
    if (!(n >= 1 && n <= 500)) continue;
    if (ADD_WORDS.test(gm[2]) || /\b(?:other|additional|more|further|extra|remaining)\b/i.test(gm[2])) additive += n;
    else scope = Math.max(scope, n);
    genericAt = genericAt ?? gm;
  }
  const namedTargets = out.filter((f) => f.kind === "app" && !f.payload.auth).reduce((t, f) => t + Number(f.payload.qty ?? 1), 0);
  const scopeRest = Math.max(0, scope - namedTargets);
  const genericQty = additive + scopeRest;
  if (genericQty > 0 && (genericAt || sections.declaredAppTotal > 0)) {
    add({
      id: "app:other",
      kind: "app",
      label: genericQty > 1 ? `${genericQty} x Other applications` : "Other application",
      detail: scope > 0 && additive === 0
        ? `The document states ${scope} applications in scope and ${namedTargets} of them are named above, so the remaining ${scopeRest} are added with Web Services as the assumed connector. Change if needed`
        : "Connector type not named. Pick one after adding. Check it does not repeat systems already listed above",
      snippet: genericAt ? snip(text, genericAt.index, genericAt[0].length) : snip(text, 0, Math.min(80, text.length)),
      payload: { type: scope > 0 && additive === 0 && sections.declaredAppTotal > 0 ? DEFAULT_FALLBACK_CONNECTOR : "", label: "Other applications", auth: false, qty: genericQty, generic: true },
    });
  }

  const sourceCount = new RegExp(`(?:^|[^\\w$.])${NUMTOK}\\s+(?:(?:separate|different|distinct|individual|authoritative|hr|workforce|identity|staff)\\s+){0,3}(?:sources?|hr\\s+systems?|hris(?:es)?)\\b`, "i").exec(masked);
  if (sourceCount) {
    const declared = toNum(sourceCount[1]);
    const found = out.filter((f) => f.kind === "app" && f.payload.auth).reduce((t, f) => t + Number(f.payload.qty ?? 1), 0);
    if (declared > found && declared <= 20) {
      add({
        id: "app:other-auth",
        kind: "app",
        label: declared - found > 1 ? `${declared - found} x Other authoritative sources` : "Other authoritative source",
        detail: `The document states ${declared} authoritative sources but only ${found} could be named. Choose a connector type after adding`,
        snippet: snip(text, sourceCount.index, sourceCount[0].length),
        payload: { type: "", label: "Other authoritative sources", auth: true, qty: declared - found, generic: true },
      });
    }
  }

  const staff = /\b(?:permanent\s+employees?|employees?|staff|fte)\b/i;
  const contingent = /\b(?:contingent(?:\s+workers?)?|contractors?|non[- ]employees?|external\s+workers?|agency\s+temps?|students?|volunteers?)\b/i;
  if (!perSourceProfiles && out.some((f) => f.kind === "app" && f.payload.auth)) {
    const populations = /(\w+|\d+)\s+(?:distinct\s+|separate\s+|different\s+)?(?:employment\s+|worker\s+|workforce\s+|identity\s+)?(?:pipelines|populations|profiles|worker\s+types|workforce\s+types)/i.exec(masked);
    const declaredPops = populations ? toNum(populations[1]) : NaN;
    let addedProfiles = false;
    for (const m of text.matchAll(/\b(?:permanent\s+employees?|employees?|staff|fte|contingent(?:\s+workers?)?|contractors?|students?|volunteers?)\b/gi)) {
      const win = text.slice(Math.max(0, (m.index ?? 0) - 160), (m.index ?? 0) + 260);
      if (staff.test(win) && contingent.test(win) && /worker|employment|identity|population|workforce|pipeline|profile|ingest|onboard|hr\s+source|authoritative/i.test(win)) {
        const n = declaredPops >= 2 && declaredPops <= 9 ? declaredPops : 2;
        add({
          id: "profiles:multi",
          kind: "profiles",
          label: `${n} identity profiles on the authoritative source`,
          detail: "Multiple identity populations were detected, so each authoritative source gets an identity profile for each. This also adds their lifecycle states when lifecycle management is selected",
          snippet: snip(text, m.index ?? 0, m[0].length),
          payload: { n },
        });
        addedProfiles = true;
        break;
      }
    }
    if (!addedProfiles && populations && declaredPops >= 2 && declaredPops <= 9) {
      add({
        id: "profiles:multi",
        kind: "profiles",
        label: `${declaredPops} identity profiles on the authoritative source`,
        detail: "Sets the Profiles count on each authoritative source. This also adds their lifecycle states when lifecycle management is selected",
        snippet: snip(text, populations.index, populations[0].length),
        payload: { n: declaredPops },
      });
    }
  }

  const feature = (key: string, label: string, re: RegExp) => {
    const f = find(re);
    if (f) add({ id: `feature:${key}`, kind: "feature", label, snippet: f.snippet, payload: { key } });
  };
  feature("lcm", "Lifecycle management / provisioning", /provision|lifecycle|joiner|mover|leaver|\blcm\b|\blcs\b|attribute\s+sync/i);
  feature("pwd", "Password management", /password (management|reset|sync)|self[- ]service password|\bsspr\b/i);
  feature("ar", "Access request", /access request|request(ing)? access|request portal/i);
  feature("certs", "Access certifications", /certification|attestation|access\s+review|access\s+certs?|\bcerts\b|\buar\b|user\s+access\s+review|recertif/i);
  feature("sod", "Separation of duties", /\bsod\b|separation of duties|segregation of duties/i);

  const lcsMatches = [...text.matchAll(/\b(\d{1,2})\s*(?:lcs|lifecycle\s+(?:states?|events?))\b/gi)];
  if (lcsMatches.length > 0) {
    const totalLcs = lcsMatches.reduce((sum, m) => sum + Number(m[1]), 0);
    if (totalLcs > 0 && totalLcs <= 50) {
      add({
        id: "feature:lcs",
        kind: "feature",
        label: `${totalLcs} lifecycle states (LCS)`,
        detail: `Sets Lifecycle Events to ${totalLcs} based on the states listed in your notes`,
        snippet: snip(text, lcsMatches[0].index ?? 0, lcsMatches[0][0].length),
        payload: { key: "lcs", count: totalLcs },
      });
    }
  }

  const snow = find(/service[\s-]?now/i) ?? find(/\bSNOW\b/);
  if (snow) {
    add({
      id: "integration:snowgov",
      kind: "integration",
      label: "ServiceNow governance connector",
      detail: "Adds the ServiceNow connector as a read only source. Included whenever ServiceNow or SNOW is mentioned",
      snippet: snow.snippet,
      payload: { key: "snowgov" },
    });
    add({
      id: "integration:snowtkt",
      kind: "integration",
      label: "ServiceNow ticketing integration",
      detail: "Adds the OOTB service desk integration so requests can be fulfilled by tickets. Included whenever ServiceNow or SNOW is mentioned",
      snippet: snow.snippet,
      payload: { key: "snowtkt" },
    });
    const catalogWord = find(/(?:service[\s-]?now|\bSNOW\b)[^.\n]{0,40}catalog|catalog[^.\n]{0,40}(?:service[\s-]?now|\bSNOW\b)/i);
    const accessRequest = find(/access[- ]requests?|request(ing)? access|request portal/i);
    const cat = catalogWord ?? accessRequest;
    if (cat) {
      add({
        id: "integration:snowcat",
        kind: "integration",
        label: "ServiceNow Catalog integration",
        detail: catalogWord ? undefined : "Access requests and ServiceNow are both mentioned, so the catalog integration is included",
        snippet: cat.snippet,
        payload: { key: "snowcat" },
      });
    }
  }
  const slack = find(/slack (integration|approvals?|notifications?)/i);
  if (slack) add({ id: "integration:slack", kind: "integration", label: "Slack integration (access request approvals)", snippet: slack.snippet, payload: { key: "slack" } });
  const teams = find(/(ms|microsoft)? ?teams (integration|approvals?)/i);
  if (teams) add({ id: "integration:teams", kind: "integration", label: "Microsoft Teams integration", snippet: teams.snippet, payload: { key: "teams" } });
  if (!formsDetected) {
    const forms = find(FORMS_RE);
    if (forms) {
      add({
        id: "integration:forms",
        kind: "integration",
        label: "Forms in ISC",
        detail: "Adds Medium Complexity Advanced Use Cases / Workflows & Forms (line 79) to the scope, not as an onboarded application",
        snippet: forms.snippet,
        payload: { key: "forms", count: 1 },
      });
    }
  }

  const disc = find(/(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:\w+\s+)?(?:disconnected|manual|non[- ]connected)\s+(?:app|application|system)/i);
  if (disc) {
    const n = toNum(disc.m[1]);
    if (n > 0) add({ id: "disconnected", kind: "disconnected", label: `${n} disconnected application(s)`, detail: "Flat-file connector with Ticketing write type", snippet: disc.snippet, payload: { n } });
  }

  const fast = find(/\bfast[- ]paced?\b|\baggressive timeline|\bfast pace\b/i);
  const med = find(/\bmedium[- ]paced?\b|\bmedium pace\b|\bstandard pace\b/i);
  if (fast || med) add({ id: "pace", kind: "pace", label: `${fast ? "Fast" : "Medium"} pace`, snippet: (fast ?? med)!.snippet, payload: { pace: fast ? "fast" : "medium" } });

  const mig = find(/identityiq|\biiq\b|migrat(e|ion) (from|to)|saas upgrade/i);
  if (mig) add({ id: "migration", kind: "migration", label: "IIQ to ISC migration", detail: "Uses the migration multipliers and the migration blended rate", snippet: mig.snippet, payload: {} });

  // Hourly & offshore rates in free text (e.g. "175 rate for offshore implementer, 250 rate for onshore PM + SA")
  const validRate = (n: number) => Number.isFinite(n) && n >= 25 && n <= 2000;
  const offBefore = /(?:^|[^\w$])\$?(\d{2,4})(?:\s*(?:\/hr|per\s+hour|hourly))?\s+(?:rate\s+)?(?:for\s+)?(?:an?\s+|(\d{1,2})\s+)?offshore\s+(?:implementer|implementor|imp|engineer|consultant|dev(?:eloper)?|resource)s?\b/i.exec(text);
  const offAfter = /\b(?:(\d{1,2})\s+)?offshore\s+(?:implementer|implementor|imp|engineer|consultant|dev(?:eloper)?|resource)s?\s*(?:at|@|:|-|rate(?:\s+of)?)\s*\$?(\d{2,4})\b/i.exec(text);
  const offMatch = offBefore ?? offAfter;
  if (offMatch) {
    const rate = Number(offBefore ? offBefore[1] : offAfter![2]);
    const countRaw = Number(offBefore ? offBefore[2] : offAfter![1]);
    const offshoreImp = Number.isFinite(countRaw) && countRaw >= 1 && countRaw <= 10 ? countRaw : 1;
    if (validRate(rate)) {
      add({
        id: "rates:offshore",
        kind: "rates",
        label: `${offshoreImp} offshore implementer${offshoreImp === 1 ? "" : "s"} at ${rate}/hr`,
        detail: `Sets offshore implementers to ${offshoreImp} with an offshore rate of ${rate}`,
        snippet: snip(text, offMatch.index, offMatch[0].length),
        payload: { offshoreImp, offshoreRate: rate },
      });
    }
  }

  const onBefore = /(?:^|[^\w$])\$?(\d{2,4})(?:\s*(?:\/hr|per\s+hour|hourly))?\s+(?:rate\s+)?(?:for\s+)?(?:onshore\b[^,.\n]{0,40}|(?:pm|project\s+lead|sa|solution\s+architect|blended|standard|default)\b)/i.exec(text);
  const onAfter = /\b(?:onshore(?:\s+(?:pm|sa|team|rate|resources?|roles?))?|blended\s+rate|hourly\s+rate|default\s+rate|standard\s+rate)\s*(?:of|is|at|@|:|-)?\s*\$?(\d{2,4})\b/i.exec(text);
  const onMatch = onBefore ?? onAfter;
  if (onMatch) {
    const rate = Number(onMatch[1]);
    if (validRate(rate)) {
      add({
        id: "rates:hourly",
        kind: "rates",
        label: `Hourly rate: ${rate}/hr`,
        detail: `Sets the default hourly rate to ${rate} across roles`,
        snippet: snip(text, onMatch.index, onMatch[0].length),
        payload: { hourlyRate: rate },
      });
    }
  }

  return out;
}

export function mergeFindings(lists: Finding[][]): Finding[] {
  const map = new Map<string, Finding>();
  for (const f of lists.flat()) {
    const ex = map.get(f.id);
    if (!ex) map.set(f.id, { ...f, sources: [...f.sources] });
    else {
      if (!ex.sources.includes(f.sources[0])) ex.sources.push(f.sources[0]);
      if (f.kind === "app") {
        const auth = !!(ex.payload.auth || f.payload.auth);
        if (Number(f.payload.qty ?? 1) > Number(ex.payload.qty ?? 1)) {
          const keep = ex.sources;
          Object.assign(ex, { ...f, sources: keep });
        }
        ex.payload.auth = auth;
      }
    }
  }
  return [...map.values()];
}

export function applyFindings(base: Project, chosen: Finding[]): { project: Project; notes: string[] } {
  const p = structuredClone(base);
  const notes: string[] = [];
  const has = (kind: FindingKind, key?: string) => chosen.some((f) => f.kind === kind && (!key || f.payload.key === key));
  const lcm = has("feature", "lcm");
  const pwd = has("feature", "pwd");
  const ar = has("feature", "ar");
  const certs = has("feature", "certs");
  const sod = has("feature", "sod");

  const existing = new Set(p.apps.map((a) => a.type));
  const added: AppLine[] = [];
  for (const f of chosen.filter((x) => x.kind === "app")) {
    const type = f.payload.type as string;
    const qty = Math.max(1, Number(f.payload.qty ?? 1));
    if (f.payload.generic && f.payload.auth) {
      added.push(newApp({ qty, name: "Other authoritative sources", type: "", auth: true }));
      notes.push(`${qty} other authoritative source${qty > 1 ? "s were" : " was"} added without a connector type. Choose a connector on the Applications tab.`);
      continue;
    }
    if (f.payload.generic) {
      added.push(newApp({ qty, name: "Other applications", type: type || "", certs, lcm, pwd, ar, sod, write: lcm || pwd || ar ? "Auto" : "NA" }));
      notes.push(type ? `"${qty} other applications" were added with ${type} as the assumed connector.` : `"${qty} other applications" were added without a connector type. Choose a connector on the Applications tab.`);
      continue;
    }
    if (f.payload.listed) {
      const name = String(f.payload.label);
      if (p.apps.some((a) => a.name.toLowerCase() === name.toLowerCase())) continue;
      added.push(newApp({ qty, name, type: "", certs, lcm, pwd, ar, sod, write: lcm || pwd || ar ? "Auto" : "NA" }));
      notes.push(`${name} is listed in your document but matches no connector in the library, so choose one on the Applications tab.`);
      continue;
    }
    if (f.payload.named || (!type && f.payload.auth)) {
      const name = String(f.payload.label);
      const cur = p.apps.find((a) => a.name.toLowerCase() === name.toLowerCase());
      if (cur) {
        cur.auth = true;
        if (qty > cur.qty) cur.qty = qty;
        notes.push(`${name} was marked as an authoritative source.`);
        continue;
      }
      added.push(newApp({ qty, name, type: "", auth: true }));
      notes.push(`${name} is named as the authoritative source. No connector in the library matches that name, so choose one on the Applications tab.`);
      continue;
    }
    if (f.payload.distinct) {
      const name = String(f.payload.label);
      const auth = !!f.payload.auth;
      const prof = typeof f.payload.profiles === "number" && f.payload.profiles > 1 ? f.payload.profiles : undefined;
      const existingApp = p.apps.find((a) => a.name.toLowerCase() === name.toLowerCase() && a.type === type);
      if (existingApp) {
        if (auth && prof && (existingApp.profiles ?? 1) < prof) existingApp.profiles = prof;
        continue;
      }
      added.push(
        newApp({
          qty,
          name,
          type,
          auth,
          ...(prof ? { profiles: prof } : {}),
          certs,
          lcm: !auth && lcm,
          pwd: !auth && pwd,
          ar: !auth && ar,
          sod: !auth && sod,
          write: !auth && (lcm || pwd || ar) ? "Auto" : "NA",
        }),
      );
      continue;
    }
    if (existing.has(type)) {
      const cur = p.apps.find((a) => a.type === type);
      if (cur && f.payload.auth && !cur.auth) {
        cur.auth = true;
        notes.push(`${cur.name || type} was marked as an authoritative source.`);
      }
      if (cur && qty > cur.qty) {
        notes.push(`${cur.name || type}: quantity raised from ${cur.qty} to ${qty}.`);
        cur.qty = qty;
      }
      continue;
    }
    const auth = !!f.payload.auth;
    added.push(
      newApp({
        qty,
        name: f.payload.label as string,
        type,
        auth,
        certs,
        lcm: !auth && lcm,
        pwd: !auth && pwd,
        ar: !auth && ar,
        sod: !auth && sod,
        write: !auth && (lcm || pwd || ar) ? "Auto" : "NA",
      }),
    );
  }
  if (!existing.has("ServiceNow") && !added.some((a) => a.type === "ServiceNow") && has("integration", "snowgov")) {
    added.push(newApp({ name: "ServiceNow (governance connector)", type: "ServiceNow" }));
  }
  const disc = chosen.find((f) => f.kind === "disconnected");
  if (disc) {
    added.push(newApp({ qty: disc.payload.n as number, name: "Disconnected applications", type: "Delimited File/Flat File Generic", write: "Ticketing", lcm: true, certs }));
    notes.push('Disconnected apps were added as "Delimited File/Flat File Generic" with Ticketing write type. Change the connector type if you know it.');
  }
  const all = [...p.apps, ...added];
  p.apps = [...all.filter((a) => a.auth), ...all.filter((a) => !a.auth)];
  const profiles = chosen.find((f) => f.kind === "profiles");
  if (profiles) {
    const n = Number(profiles.payload.n ?? 2);
    for (const a of p.apps.filter((x) => x.auth)) if ((a.profiles ?? 1) < n) a.profiles = n;
    notes.push(`Authoritative sources were set to ${n} identity profiles (staff and contractors).`);
  }
  const lcs = chosen.find((f) => f.kind === "feature" && f.payload.key === "lcs");
  if (lcs && Number(lcs.payload.count) > 0) {
    const total = Number(lcs.payload.count);
    const extraProfiles = p.apps.filter((a) => a.auth && a.qty > 0).reduce((s, a) => s + Math.max(0, (a.profiles ?? 1) - 1) * a.qty, 0);
    p.inputs[53] = Math.max(0, total - extraProfiles * 2);
    notes.push(`Lifecycle events (line 53) set to ${total} LCS based on your notes.`);
  }

  if (has("integration", "snowtkt")) p.inputs[35] = 1;
  if (has("integration", "snowcat")) p.inputs[69] = 1;
  if (has("integration", "slack")) p.inputs[71] = 1;
  if (has("integration", "teams")) p.inputs[70] = 1;
  if (has("integration", "forms")) {
    p.inputs[79] = Math.max(p.inputs[79] ?? 0, 1);
    notes.push("Forms in ISC was added under Advanced Use Cases / Workflows & Forms (line 79), not as an onboarded application.");
  }
  const pace = chosen.find((f) => f.kind === "pace");
  if (pace) p.params.pace = pace.payload.pace as "fast" | "medium";
  if (has("migration")) p.migration = true;
  const hourly = chosen.find((f) => f.id === "rates:hourly");
  if (hourly && Number(hourly.payload.hourlyRate) > 0) {
    const rate = Number(hourly.payload.hourlyRate);
    p.params.hourlyRate = rate;
    notes.push(`Hourly rate set to ${rate} across roles based on your notes.`);
  }
  const offshore = chosen.find((f) => f.id === "rates:offshore");
  if (offshore && Number(offshore.payload.offshoreRate) > 0) {
    const n = Math.max(1, Number(offshore.payload.offshoreImp ?? 1));
    const rate = Number(offshore.payload.offshoreRate);
    p.params.impCount = Math.max(p.params.impCount, n);
    p.params.offshoreImp = n;
    p.params.roleRates = { ...p.params.roleRates, impo: rate };
    notes.push(`${n} offshore implementer${n === 1 ? "" : "s"} set at ${rate}/hr based on your notes.`);
  }
  const sap = added.find((a) => a.type === "SAP Direct");
  if (sap) notes.push(`"${sap.name}" was mapped to the SAP Direct connector. Change it if a different SAP connector applies.`);
  notes.push("Quantities that were not in your documents use Scoping Studio assumptions. They are listed under Assumptions and can be changed under Refine.");
  return { project: p, notes };
}

export function parseDescription(text: string, base: Project) {
  return applyFindings(base, detect(text, "description"));
}
