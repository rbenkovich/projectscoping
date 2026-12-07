import readExcelFile from "read-excel-file/browser";

export const MAX_BYTES = 25 * 1024 * 1024;
const MAX_CHARS = 400_000;

const ext = (name: string) => (name.split(".").pop() ?? "").toLowerCase();

function htmlToText(html: string) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script,style").forEach((n) => n.remove());
  doc.querySelectorAll("br,p,div,li,tr,h1,h2,h3,h4").forEach((n) => n.append("\n"));
  return (doc.body.textContent ?? "").replace(/\n{3,}/g, "\n\n");
}

function decodeQuotedPrintable(s: string) {
  return s
    .replace(/=\r?\n/g, "")
    .replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function parseEml(raw: string): string {
  const split = raw.search(/\r?\n\r?\n/);
  const headerBlock = split >= 0 ? raw.slice(0, split) : raw;
  const headers = headerBlock.replace(/\r?\n[ \t]+/g, " ");
  const h = (n: string) => new RegExp(`^${n}:\\s*(.*)$`, "im").exec(headers)?.[1]?.trim();
  const meta = [`Subject: ${h("Subject") ?? ""}`, `From: ${h("From") ?? ""}`, `To: ${h("To") ?? ""}`, `Date: ${h("Date") ?? ""}`].join("\n");

  const bodyOf = (part: string): string => {
    const i = part.search(/\r?\n\r?\n/);
    const ph = (i >= 0 ? part.slice(0, i) : part).replace(/\r?\n[ \t]+/g, " ");
    let body = i >= 0 ? part.slice(i).trim() : "";
    const type = /content-type:\s*([^;\s]+)/i.exec(ph)?.[1]?.toLowerCase() ?? "text/plain";
    const boundary = /boundary="?([^";\r\n]+)"?/i.exec(ph)?.[1];
    if (boundary && type.startsWith("multipart")) {
      const parts = body.split("--" + boundary).slice(1).filter((p) => !p.startsWith("--"));
      const texts = parts.map((p) => ({ p, t: /content-type:\s*([^;\s]+)/i.exec(p)?.[1]?.toLowerCase() ?? "text/plain" }));
      const plain = texts.find((x) => x.t === "text/plain") ?? texts.find((x) => x.t === "text/html") ?? texts.find((x) => x.t.startsWith("multipart"));
      return plain ? bodyOf(plain.p) : "";
    }
    if (/content-transfer-encoding:\s*quoted-printable/i.test(ph)) body = decodeQuotedPrintable(body);
    else if (/content-transfer-encoding:\s*base64/i.test(ph)) {
      try {
        body = new TextDecoder().decode(Uint8Array.from(atob(body.replace(/\s/g, "")), (c) => c.charCodeAt(0)));
      } catch {
        body = "";
      }
    }
    return type === "text/html" ? htmlToText(body) : body;
  };
  return `${meta}\n\n${bodyOf(raw)}`;
}

function printableRuns(bytes: Uint8Array): string {
  const u16 = new TextDecoder("utf-16le").decode(bytes);
  const u8 = new TextDecoder("latin1").decode(bytes);
  const runs = (s: string) => (s.match(/[\x20-\x7E\u00A0-\u024F\r\n\t]{6,}/g) ?? []).join("\n");
  const a = runs(u16);
  const b = runs(u8);
  return a.length > b.length ? a : b;
}

async function docxText(buf: ArrayBuffer): Promise<string> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(buf);
  const xml = await zip.file("word/document.xml")?.async("string");
  if (!xml) return "";
  return xml
    .replace(/<w:tab\/>/g, "\t")
    .replace(/<\/w:p>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

async function pdfText(buf: ArrayBuffer): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  const out: string[] = [];
  const pages = Math.min(doc.numPages, 300);
  for (let i = 1; i <= pages; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    out.push(tc.items.map((it: any) => ("str" in it ? it.str + (it.hasEOL ? "\n" : " ") : "")).join(""));
  }
  return out.join("\n\n");
}

async function pptxText(buf: ArrayBuffer): Promise<string> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(buf);
  const names = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort();
  const parts: string[] = [];
  for (const n of names) {
    const xml = await zip.file(n)!.async("string");
    parts.push(xml.replace(/<\/a:p>/g, "\n").replace(/<[^>]+>/g, ""));
  }
  return parts.join("\n\n");
}

/** Teams and Zoom transcripts: keep the speech and speakers, drop the cue numbers and timings. */
export function captionsText(raw: string): string {
  return raw
    .replace(/^\uFEFF?WEBVTT[^\n]*\n/, "")
    .split(/\r?\n/)
    .filter((l) => !/^\s*\d+\s*$/.test(l) && !/^\s*(\d{1,2}:)?\d{2}:\d{2}[.,]\d{3}\s*-->/.test(l) && !/^(NOTE|STYLE)\b/.test(l))
    .join("\n")
    .replace(/<v\s+([^>]+)>/g, "$1: ")
    .replace(/<\/?[^>]+>/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface Extracted {
  text: string;
  note?: string;
}

export async function extractText(file: File): Promise<Extracted> {
  if (file.size > MAX_BYTES) throw new Error("File is larger than 25 MB.");
  const e = ext(file.name);
  let text = "";
  let note: string | undefined;
  if (["txt", "md", "csv", "json", "log", "rtf", "xml", "yaml", "yml", "tsv"].includes(e) || file.type.startsWith("text/plain")) {
    text = await file.text();
  } else if (["vtt", "srt"].includes(e)) {
    text = captionsText(await file.text());
  } else if (e === "eml") {
    text = parseEml(await file.text());
  } else if (["html", "htm"].includes(e)) {
    text = htmlToText(await file.text());
  } else if (e === "docx") {
    text = await docxText(await file.arrayBuffer());
  } else if (e === "pptx") {
    text = await pptxText(await file.arrayBuffer());
  } else if (e === "pdf") {
    text = await pdfText(await file.arrayBuffer());
    if (text.trim().length < 20) note = "No selectable text found. Scanned PDFs are not OCR'd.";
  } else if (["xlsx", "xlsm"].includes(e)) {
    const sheets = await readExcelFile(file);
    text = sheets
      .map((sh) => `# ${sh.sheet}\n` + sh.data.map((r) => r.filter((c) => c !== null && c !== undefined).join(" | ")).join("\n"))
      .join("\n\n");
  } else if (e === "msg") {
    text = printableRuns(new Uint8Array(await file.arrayBuffer()));
    note = "Outlook .msg files are read on a best-effort basis. Save as .eml for the most reliable result.";
  } else if (["doc", "ppt", "xls"].includes(e)) {
    text = printableRuns(new Uint8Array(await file.arrayBuffer()));
    note = "Legacy Office format read on a best-effort basis. Save as .docx / .pptx / .xlsx for better results.";
  } else {
    throw new Error(`Unsupported file type ".${e}". Try PDF, DOCX, PPTX, XLSX, EML, MSG, VTT, TXT, MD or CSV.`);
  }
  text = text.replace(/\u0000/g, "").replace(/[ \t]+\n/g, "\n");
  if (text.length > MAX_CHARS) {
    text = text.slice(0, MAX_CHARS);
    note = (note ? note + " " : "") + "Very long document: only the first 400,000 characters were analysed.";
  }
  return { text, note };
}
