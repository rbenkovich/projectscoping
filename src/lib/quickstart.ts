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
  [/amazon web services|\baws\b/i, "Amazon Web Services", "AWS"],
  [/azure ad|azure active directory|entra( id)?|\bazure\b/i, "Microsoft Entra ID", "Entra ID"],
  [/[Aa]ctive [Dd]irectory|\bAD\b/, "Microsoft Active Directory", "Active Directory"],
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
const NUM_WORDS: Record<string, number> = { one: 1, a: 1, an: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const toNum = (s: string) => (Number.isNaN(Number(s)) ? NUM_WORDS[s.toLowerCase()] ?? NaN : Number(s));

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
  const foundApp = (type: string, label: string, idx: number, len: number) => {
    if (seen.has(type)) return;
    seen.add(type);
    add({
      id: `app:${type}`,
      kind: "app",
      label,
      detail: `Connector: ${type}${HR_SOURCES.has(type) ? " (likely authoritative source)" : ""}`,
      snippet: snip(text, idx, len),
      payload: { type, label, auth: HR_SOURCES.has(type) },
    });
  };
  const aliasTypes = new Set(ALIASES.map(([, t]) => t));
  for (const n of names) {
    if (n.length < 5 || aliasTypes.has(n)) continue;
    const re = new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    const m = re.exec(rest);
    if (m) {
      foundApp(n, n, m.index, m[0].length);
      rest = rest.replace(re, (x) => " ".repeat(x.length));
    }
  }
  for (const [re, type, label] of ALIASES) {
    if (type === "ServiceNow") continue;
    const flags = re.flags.includes("g") ? re.flags : re.flags + "g";
    const g = new RegExp(re.source, flags);
    const m = g.exec(rest);
    if (m) {
      foundApp(type, label, m.index, m[0].length);
      rest = rest.replace(new RegExp(re.source, flags), (x) => " ".repeat(x.length));
    }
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

  const snow = find(/service\s?now/i);
  if (snow) {
    add({ id: "integration:snow", kind: "integration", label: "ServiceNow service desk integration", detail: "Adds the ServiceNow connector (read only) and one OOTB service desk integration", snippet: snow.snippet, payload: { key: "snow" } });
    const cat = find(/service\s?now[^.\n]{0,40}catalog|catalog[^.\n]{0,40}service\s?now/i);
    if (cat) add({ id: "integration:snowcat", kind: "integration", label: "ServiceNow Catalog integration", snippet: cat.snippet, payload: { key: "snowcat" } });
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
    else if (!ex.sources.includes(f.sources[0])) ex.sources.push(f.sources[0]);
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
    if (existing.has(type)) continue;
    const auth = !!f.payload.auth;
    added.push(
      newApp({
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
  if (!existing.has("ServiceNow") && has("integration", "snow")) {
    added.push(newApp({ name: "ServiceNow (governance connector)", type: "ServiceNow" }));
  }
  const disc = chosen.find((f) => f.kind === "disconnected");
  if (disc) {
    added.push(newApp({ qty: disc.payload.n as number, name: "Disconnected applications", type: "Delimited File/Flat File Generic", write: "Ticketing", lcm: true, certs }));
    notes.push('Disconnected apps were added as "Delimited File/Flat File Generic" with Ticketing write type. Change the connector type if you know it.');
  }
  p.apps = [...p.apps, ...added];

  if (has("integration", "snow")) p.inputs[35] = 1;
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
