/**
 * Reading structure in documents before counting anything.
 * "6 Workday sources" asks for six; "06 Workday" or "6. Workday" is row six of a list. The
 * helpers here tell them apart so a row number is never read as a quantity.
 */

const NUMBER_WORDS = "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty";

/** Tidies text pulled from PDFs, slides and spreadsheets so every later step sees the same shape. */
export function prepare(raw: string): string {
  return raw
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => {
      if (/^[\s|+\-=_*~.:<>/\\^]{3,}$/.test(line)) return "";
      return line
        .replace(/\u00a0/g, " ")
        .replace(/^[\s|]+|[\s|]+$/g, "")
        .replace(/[ \t]{2,}/g, " ")
        .replace(new RegExp(`\\b(?:${NUMBER_WORDS})\\s*\\(\\s*(\\d{1,3})\\s*\\)`, "gi"), "$1")
        .replace(new RegExp(`\\b(\\d{1,3})\\s*\\(\\s*(?:${NUMBER_WORDS})\\s*\\)`, "gi"), "$1");
    })
    .join("\n");
}

const LEAD = /^(\s*(?:[\u2022\u00b7\u25aa*\-\u2013\u2014]\s+)?)(\d{1,3})([.):]?)(?=\s|$)/;
const DOTTED = /^(\s*)(\d{1,3}(?:\.\d{1,3})+)\.?(?=\s)/;
const LABELS = "app|application|item|no|nr|number|row|step|tier|phase|stage|week|wave|release|milestone|folder|section|req|ref|id|priority|level|rank|option|scenario|appendix";
const LABELLED = new RegExp(`\\b(?:${LABELS})\\.?\\s*#?\\s*\\d{1,3}\\b|#\\s*\\d{1,3}\\b`, "gi");
const COUNT_NOUN = /^\s*(?:[\w/&.+()'-]+\s+){0,4}?(?:sources?|tenants?|instances?|forests?|domains?|orgs?|organi[sz]ations?|environments?|accounts?|directories|installations?|deployments?|connectors?|systems?|applications?|apps)\b/i;

interface Lead { value: number; padded: boolean; punct: boolean; start: number; end: number; rest: string }

export interface ReadStructure {
  /** Same length as the input, with row, list and section numbers blanked so they cannot be read as quantities. */
  masked: string;
  /** The numbered rows and list items, without their number. */
  rows: { line: number; text: string }[];
  /** Start offset of each line in the text. */
  offsets: number[];
}

export function readStructure(text: string): ReadStructure {
  const lines = text.split("\n");
  const offsets: number[] = [];
  let at = 0;
  for (const l of lines) {
    offsets.push(at);
    at += l.length + 1;
  }
  const leads: (Lead | null)[] = lines.map((l) => {
    const m = LEAD.exec(l);
    if (!m) return null;
    const start = m[1].length;
    return { value: Number(m[2]), padded: m[2].length > 1 && m[2].startsWith("0"), punct: m[3] !== "", start, end: start + m[2].length + m[3].length, rest: l.slice(start + m[2].length + m[3].length) };
  });
  const isIndex = (i: number) => {
    const L = leads[i];
    if (!L) return false;
    if (L.padded || L.punct) return true;
    if (COUNT_NOUN.test(L.rest)) return false;
    for (let j = Math.max(0, i - 80); j <= Math.min(lines.length - 1, i + 80); j++) {
      const N = leads[j];
      if (j !== i && N && Math.abs(N.value - L.value) === 1) return true;
    }
    return false;
  };
  const rows: ReadStructure["rows"] = [];
  const masked = lines
    .map((l, i) => {
      let line = l;
      const dotted = DOTTED.exec(l);
      if (dotted) {
        const a = dotted[1].length;
        line = line.slice(0, a) + " ".repeat(dotted[2].length) + line.slice(a + dotted[2].length);
      } else if (leads[i] && isIndex(i)) {
        const L = leads[i]!;
        line = line.slice(0, L.start) + " ".repeat(L.end - L.start) + line.slice(L.end);
        rows.push({ line: i, text: L.rest.trim() });
      }
      return line.replace(LABELLED, (m) => " ".repeat(m.length));
    })
    .join("\n");
  return { masked, rows, offsets };
}

const HEADER = /^(?:application|app|system|connector|service)[\s/#\w]*\s(?:details?|purpose|description)$/i;

/** Names (with their description) in "Application | Details" style tables ("Aurion   Aurion is a payroll platform...") so applications that match no connector are still counted once. */
export function listedApps(raw: string): { name: string; text: string }[] {
  const rows: { name: string; text: string }[] = [];
  let inTable = false;
  for (const line of raw.replace(/\r/g, "").split("\n")) {
    const flat = line.replace(/[ \t]+/g, " ").trim();
    if (HEADER.test(flat)) {
      inTable = true;
      continue;
    }
    if (!inTable) continue;
    if (/^\d{1,2}\.\s+[A-Z]/.test(flat) || /^={5,}/.test(flat)) {
      inTable = false;
      continue;
    }
    const m = /^\s*([A-Z0-9][^\s].{0,60}?)\s{3,}(\S.*)$/.exec(line.replace(/\u00a0/g, " "));
    const name = m ? m[1].replace(/\s+/g, " ").trim() : "";
    const words = name.split(" ");
    const isRow =
      !!m &&
      words.length <= 5 &&
      name.length >= 2 &&
      !/[,;:.]$/.test(name) &&
      !/^[({]/.test(name) &&
      m[2].trim().split(/\s+/).length >= 3 &&
      !HEADER.test(`${name} ${m[2].trim()}`.replace(/\s+/g, " "));
    if (isRow) rows.push({ name, text: m![2].replace(/\s+/g, " ").trim() });
    else if (rows.length && flat && !/^(REQ\d|OFFICIAL)/.test(flat)) rows[rows.length - 1].text += ` ${flat}`;
  }
  return rows;
}

export interface SectionSourceItem {
  name: string;
  subItems: string[];
  line: number;
}

export interface SectionAppItem {
  name: string;
  desc: string;
  rawLine: string;
  line: number;
}

const HR_HEADING = /^(?:hr\s+sources?(?:\s*(?:&|and)\s*identit(?:y|ies))?|authoritative\s+(?:hr\s+)?sources?|identity\s+sources?|hr\s+systems?|sources?\s+of\s+truth)\b/i;
const APP_HEADING = /^(?:\d{1,3}\s+)?(?:(?:downstream|target|in[- ]?scope|connected|onboarded|priority|core|business|key|mvp|list\s+of)\s+)?(?:applications?|apps?|systems?)(?:\s+(?:in\s+scope|to\s+(?:be\s+)?(?:onboard(?:ed)?|integrate(?:d)?|connect(?:ed)?)|for\s+phase\s+\d+|\/\s*systems?))?(?:\s*(?:[:(\-\u2013\u2014].*|\d{1,3}(?:\s+total)?))?$/i;
const APP_HEADING_EXCLUDE = /\b(?:connector|subscription|pricing|schedule|subtotal|milestone|cost|fee|licen[cs]e|module|details?|description|purpose|integration|architecture|matrix|overview|summary|requirement|support|environment)\b|app\s*#/i;
const OTHER_HEADING = /^(?:functionality|capabilities|features?|requirements?|assumptions?|timeline|notes?|deliverables?|integrations?|out\s+of\s+scope|phase\s+\d|governance|provisioning|certifications?|access\s+cert|rates?|resourcing|commercial|pricing)/i;
const BULLET_LINE = /^(\s*)(?:[\u2022\u00b7\u25aa*\-\u2013\u2014]|\d{1,3}[.)]|\d{1,3}\s*[-–—])\s+(.+)$/;
const NUM_ONLY_LINE = /^(\s*)\d{1,3}\s+([A-Za-z].+)$/;

function pushAppText(apps: SectionAppItem[], text: string, line: number) {
  const clean = text.trim();
  if (!clean) return;
  // Support comma-separated app lists on one line (e.g. "AD, Cerner, HMS, MAQS, Karisma")
  if ((clean.match(/,/g) || []).length >= 2 && !/[.;!?]$/.test(clean)) {
    const parts = clean.split(/,\s*(?:and\s+)?|\s+and\s+/i).map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 3 && parts.every((p) => p.split(/\s+/).length <= 5)) {
      for (const p of parts) {
        const split = /^(.+?)\s+(?:[-\u2013\u2014]|:)\s+(.+)$/.exec(p);
        const name = (split ? split[1] : p).trim();
        const desc = (split ? split[2] : "").trim();
        if (name && name.length <= 80) apps.push({ name, desc, rawLine: p, line });
      }
      return;
    }
  }
  const split = /^(.+?)\s+(?:[-\u2013\u2014]|:)\s+(.+)$/.exec(clean);
  const name = (split ? split[1] : clean).trim();
  const desc = (split ? split[2] : "").trim();
  if (name && name.length <= 80) apps.push({ name, desc, rawLine: clean, line });
}

/**
 * Parses structured free-text sections such as:
 *   HR Sources & Identities
 *   - SAP SuccessFactors
 *     - Staff
 *     - Students
 *   Downstream Apps - 11 total
 *   1. AD
 *   2. Exchange365 - Main App
 */
export function sectionedLists(raw: string): { sources: SectionSourceItem[]; apps: SectionAppItem[]; declaredAppTotal: number; numberedRuns: SectionAppItem[][] } {
  const sources: SectionSourceItem[] = [];
  const apps: SectionAppItem[] = [];
  const numberedRuns: SectionAppItem[][] = [];
  let declaredAppTotal = 0;
  const lines = raw.replace(/\r/g, "").split("\n");
  let mode: "none" | "hr" | "apps" = "none";
  let hrIndent = -1;
  let appIndent = -1;
  let sawBlankInApps = false;
  let currentRun: SectionAppItem[] = [];
  let lastNumVal = 0;

  const flushRun = () => {
    if (currentRun.length >= 3) numberedRuns.push(currentRun);
    currentRun = [];
    lastNumVal = 0;
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i].replace(/\u00a0/g, " ");
    const trimmed = rawLine.trim();
    if (!trimmed) {
      if (mode === "apps" && apps.length > 0) sawBlankInApps = true;
      flushRun();
      continue;
    }
    if (/^[\s|+\-=_*~.:<>/\\^]{3,}$/.test(trimmed)) {
      mode = "none";
      flushRun();
      continue;
    }

    const bullet = BULLET_LINE.exec(rawLine);
    const numOnly = !bullet && mode === "apps" ? NUM_ONLY_LINE.exec(rawLine) : null;
    const isItem = !!bullet || !!numOnly;

    // Track standalone numbered lists (even when there is no explicit Apps heading)
    const numItem = /^\s*(\d{1,3})[.)]\s+(.+)$/.exec(rawLine);
    if (mode !== "apps" && numItem) {
      const val = Number(numItem[1]);
      const text = numItem[2].trim();
      const split = /^(.+?)\s+(?:[-\u2013\u2014]|:)\s+(.+)$/.exec(text);
      const name = (split ? split[1] : text).trim();
      const desc = (split ? split[2] : "").trim();
      if (val === lastNumVal + 1 || (currentRun.length === 0 && val === 1)) {
        if (name && name.length <= 80) currentRun.push({ name, desc, rawLine: text, line: i });
        lastNumVal = val;
      } else {
        flushRun();
      }
    } else if (mode !== "apps") {
      flushRun();
    }

    if (!isItem) {
      if (HR_HEADING.test(trimmed) && trimmed.length <= 90) {
        mode = "hr";
        hrIndent = -1;
        continue;
      }
      if (
        APP_HEADING.test(trimmed) &&
        !APP_HEADING_EXCLUDE.test(trimmed) &&
        !HR_HEADING.test(trimmed) &&
        trimmed.length <= 90 &&
        !/[.;!?]$/.test(trimmed) &&
        trimmed.split(/\s+/).length <= 10
      ) {
        mode = "apps";
        appIndent = -1;
        sawBlankInApps = false;
        const cnt = /\b(\d{1,3})\b/.exec(trimmed);
        if (cnt) {
          const n = Number(cnt[1]);
          if (n >= 1 && n <= 500) declaredAppTotal = Math.max(declaredAppTotal, n);
        }
        continue;
      }
      if (OTHER_HEADING.test(trimmed) || (sawBlankInApps && trimmed.length <= 60 && /^[A-Z][A-Za-z0-9\s&/()-]+:?$/.test(trimmed))) {
        mode = "none";
        continue;
      }
    }

    if (mode === "hr" && bullet) {
      const indent = bullet[1].length;
      const text = bullet[2].trim();
      if (hrIndent < 0 || indent <= hrIndent) {
        hrIndent = hrIndent < 0 ? indent : Math.min(hrIndent, indent);
        sources.push({ name: text, subItems: [], line: i });
      } else if (sources.length > 0) {
        sources[sources.length - 1].subItems.push(text);
      }
      continue;
    }

    if (mode === "apps") {
      if (isItem) {
        const m = (bullet ?? numOnly)!;
        const indent = m[1].length;
        const text = m[2].trim();
        if (appIndent < 0) appIndent = indent;
        if (indent > appIndent) continue;
        pushAppText(apps, text, i);
      } else if (!sawBlankInApps && trimmed.length <= 160 && !/[.;!?]$/.test(trimmed)) {
        if ((trimmed.match(/,/g) || []).length >= 2 || trimmed.split(/\s+/).length <= 8) {
          pushAppText(apps, trimmed, i);
        }
      }
    }
  }
  flushRun();
  return { sources, apps, declaredAppTotal, numberedRuns };
}
