import { getConnectors } from "./connectorstore";
import { newApp } from "./defaults";
import type { AppLine, Project } from "./model";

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
  [/sap erp|\bsap\b/i, "SAP Direct", "SAP ERP"],
  [/success\s?factors/i, "SuccessFactors", "SuccessFactors"],
  [/\bworkday\b/i, "Workday", "Workday"],
  [/\bokta\b/i, "Okta", "Okta"],
  [/salesforce/i, "Salesforce", "Salesforce"],
  [/\bzoom\b/i, "Zoom", "Zoom"],
  [/\bslack\b/i, "Slack", "Slack"],
  [/meditech/i, "MEDITECH", "MEDITECH"],
  [/\bepic\b/i, "Epic EMP", "Epic"],
  [/service\s?now/i, "ServiceNow", "ServiceNow"],
];

const HR_SOURCES = new Set(["Workday", "SuccessFactors", "Oracle HCM Cloud", "SAP HR/HCM", "UKG Pro Core HCM", "Ceridian Dayforce HCM", "MEDITECH", "Oracle PeopleSoft HCM", "Oracle HRMS", "BambooHR"]);
const NUM_WORDS: Record<string, number> = { one: 1, a: 1, an: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };
const NUMTOK = "(\\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)";
const NOUNS = "(?:domains?|forests?|instances?|tenants?|orgs?|organi[sz]ations?|accounts?|environments?|servers?|directories|domain controllers?|installations?|deployments?)";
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

interface NamedSource { type: string; label: string; index: number }

function systemsIn(fragment: string, hrOnly: boolean): NamedSource[] {
  const found: NamedSource[] = [];
  const seen = new Set<string>();
  const take = (type: string, label: string, at: number) => {
    if (seen.has(type) || (hrOnly && !HR_SOURCES.has(type))) return;
    seen.add(type);
    found.push({ type, label, index: at });
  };
  for (const [re, type, label] of ALIASES) {
    const m = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g").exec(fragment);
    if (m) take(type, label, m.index);
  }
  for (const n of getConnectors().map((c) => c.name)) {
    if (n.length < 5 || seen.has(n)) continue;
    const at = fragment.toLowerCase().indexOf(n.toLowerCase());
    if (at >= 0) take(n, n, at);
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
      const named = nameBeside(text, idx, m[0].length);
      const known = systemsIn(windowText, false);
      const hr = known.find((s) => HR_SOURCES.has(s.type));
      const namedType = named ? systemsIn(named, false)[0] : undefined;
      if (named && !namedType && !/^[A-Z]{2,6}$/.test(named)) add({ type: "", label: named, index: idx });
      else if (namedType) add({ type: namedType.type, label: namedType.label, index: idx });
      else if (hr) add({ type: hr.type, label: hr.label, index: idx });
      else if (cue.strong && known[0]) add(known[0]);
    }
  }
  return out;
}

export type FindingKind = "app" | "feature" | "integration" | "disconnected" | "pace" | "migration" | "team";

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

export function detect(text: string, source: string): Finding[] {
  const out: Finding[] = [];
  const add = (f: Omit<Finding, "sources">) => out.push({ ...f, sources: [source] });
  const find = (re: RegExp) => {
    const m = re.exec(text);
    return m ? { m, snippet: snip(text, m.index, m[0].length) } : null;
  };

  let rest = text;
  const names = [...getConnectors().map((c) => c.name)].sort((a, b) => b.length - a.length);
  const seen = new Set<string>();
  const foundApp = (type: string, label: string, ms: RegExpMatchArray[]) => {
    if (seen.has(type) || ms.length === 0) return;
    seen.add(type);
    let qty = 1;
    let at = ms[0];
    for (const m of ms) {
      const n = quantityNear(text, m.index ?? 0, m[0].length);
      if (n !== null && n > qty) {
        qty = n;
        at = m;
      }
    }
    add({
      id: `app:${type}`,
      kind: "app",
      label: qty > 1 ? `${qty} x ${label}` : label,
      detail: `Connector: ${type}${HR_SOURCES.has(type) ? " (likely authoritative source)" : ""}${qty > 1 ? `. Quantity ${qty}, as stated in your text` : ""}`,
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
      existing.detail = `${note}${Number(existing.payload.qty) > 1 ? `. Quantity ${existing.payload.qty}, as stated in your text` : ""}`;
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

  const generic = new RegExp(`(?:^|[^\\w$.])${NUMTOK}\\s+(?:(?:other|additional|more|further|saas|cloud|target|business|custom|downstream|connected|enterprise|legacy|on[- ]?prem(?:ise)?|lob|line[- ]of[- ]business)\\s+){0,2}(?:applications?|apps|systems)\\b`, "gi");
  let genericQty = 0;
  let genericAt: RegExpExecArray | null = null;
  for (let gm = generic.exec(text); gm; gm = generic.exec(text)) {
    const n = toNum(gm[1]);
    if (n >= 1 && n <= 500) {
      genericQty += n;
      genericAt = genericAt ?? gm;
    }
  }
  if (genericQty > 0 && genericAt) {
    add({
      id: "app:other",
      kind: "app",
      label: genericQty > 1 ? `${genericQty} x Other applications` : "Other application",
      detail: "Connector type not named. Pick one after adding. Check it does not repeat systems already listed above",
      snippet: snip(text, genericAt.index, genericAt[0].length),
      payload: { type: "", label: "Other applications", auth: false, qty: genericQty, generic: true },
    });
  }

  const feature = (key: string, label: string, re: RegExp) => {
    const f = find(re);
    if (f) add({ id: `feature:${key}`, kind: "feature", label, snippet: f.snippet, payload: { key } });
  };
  feature("lcm", "Lifecycle management / provisioning", /provision|lifecycle|joiner|mover|leaver|\blcm\b/i);
  feature("pwd", "Password management", /password (management|reset|sync)|self[- ]service password|\bsspr\b/i);
  feature("ar", "Access request", /access request|request(ing)? access|request portal/i);
  feature("certs", "Access certifications", /certification|attestation|access review|recertif/i);
  feature("sod", "Separation of duties", /\bsod\b|separation of duties|segregation of duties/i);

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

  const eng = find(/(\d+|one|two|three|four|five|six)\s+(?:full[- ]time\s+)?(implementation engineers?|implementers?|implementation consultants?|engineers?|consultants?)/i);
  if (eng) {
    const n = toNum(eng.m[1]);
    if (n >= 1 && n <= 10) add({ id: "team:imp", kind: "team", label: `${n} implementation engineer(s)`, snippet: eng.snippet, payload: { field: "impCount", value: n } });
  }
  const arch = find(/(\d+|one|two|three|four)\s+(?:solution\s+)?architects?/i);
  if (arch) {
    const n = toNum(arch.m[1]);
    if (n >= 1 && n <= 6) add({ id: "team:sa", kind: "team", label: `${n} solution architect(s)`, snippet: arch.snippet, payload: { field: "saCount", value: n } });
  }
  const pm = find(/(\d+)\s*(?:hours?|hrs?)\s*(?:per|a|\/)\s*week[^.\n]{0,60}project manage|project manage[^.\n]{0,60}?(\d+)\s*(?:hours?|hrs?)\s*(?:per|a|\/)\s*week/i);
  if (pm) {
    const n = Number(pm.m[1] ?? pm.m[2]);
    if (n > 0 && n <= 40) add({ id: "team:pm", kind: "team", label: `Project manager ${n} hrs/week`, snippet: pm.snippet, payload: { field: "pmOverride", value: n } });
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
    if (f.payload.generic) {
      added.push(newApp({ qty, name: "Other applications", type: "", certs, lcm, pwd, ar, sod, write: lcm || pwd || ar ? "Auto" : "NA" }));
      notes.push(`"${qty} other applications" were added without a connector type. Choose a connector on the Applications tab.`);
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
        authSource: type === "Microsoft Active Directory" || type === "Okta",
        certs,
        lcm: !auth && lcm,
        pwd: !auth && pwd,
        ar: !auth && ar,
        sod: !auth && sod,
        write: !auth && (lcm || pwd || ar) ? "Auto" : "NA",
      }),
    );
  }
  if (!existing.has("ServiceNow") && has("integration", "snowgov")) {
    added.push(newApp({ name: "ServiceNow (governance connector)", type: "ServiceNow" }));
  }
  const disc = chosen.find((f) => f.kind === "disconnected");
  if (disc) {
    added.push(newApp({ qty: disc.payload.n as number, name: "Disconnected applications", type: "Delimited File/Flat File Generic", write: "Ticketing", lcm: true, certs }));
    notes.push('Disconnected apps were added as "Delimited File/Flat File Generic" with Ticketing write type. Change the connector type if you know it.');
  }
  const all = [...p.apps, ...added];
  p.apps = [...all.filter((a) => a.auth), ...all.filter((a) => !a.auth)];

  if (has("integration", "snowtkt")) p.inputs[35] = 1;
  if (has("integration", "snowcat")) p.inputs[69] = 1;
  if (has("integration", "slack")) p.inputs[71] = 1;
  if (has("integration", "teams")) p.inputs[70] = 1;
  const pace = chosen.find((f) => f.kind === "pace");
  if (pace) p.params.pace = pace.payload.pace as "fast" | "medium";
  if (has("migration")) p.migration = true;
  for (const f of chosen.filter((x) => x.kind === "team")) {
    const field = f.payload.field as "impCount" | "saCount" | "pmOverride";
    p.params[field] = f.payload.value as number;
  }
  if (added.some((a) => a.type === "SAP Direct")) notes.push('"SAP ERP" was mapped to the SAP Direct connector. Change it if a different SAP connector applies.');
  notes.push("Quantities that were not in your documents use worksheet defaults. They are listed under Assumptions and can be changed under Refine.");
  return { project: p, notes };
}

export function parseDescription(text: string, base: Project) {
  return applyFindings(base, detect(text, "description"));
}
