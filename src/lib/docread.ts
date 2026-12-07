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
