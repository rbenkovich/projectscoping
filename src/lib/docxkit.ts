export const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export interface Body {
  head: string;
  blocks: string[];
  tail: string;
}

/** Splits word/document.xml into its top-level body children (paragraphs, tables, content controls). */
export function splitBody(xml: string): Body {
  const b0 = xml.indexOf("<w:body>") + "<w:body>".length;
  const b1 = xml.lastIndexOf("</w:body>");
  const body = xml.slice(b0, b1);
  const blocks: string[] = [];
  let depth = 0;
  let start = 0;
  const tag = /<(\/?)([\w:]+)[^>]*?(\/?)>/g;
  for (let m = tag.exec(body); m; m = tag.exec(body)) {
    if (m[1]) depth--;
    else if (!m[3]) depth++;
    if (depth === 0) {
      blocks.push(body.slice(start, tag.lastIndex));
      start = tag.lastIndex;
    }
  }
  return { head: xml.slice(0, b0), blocks, tail: xml.slice(b1) };
}

const unesc = (t: string) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

export const paraText = (p: string) => unesc([...p.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join(""));

export const textOf = (xml: string) => (xml.match(/<w:p\b[\s\S]*?<\/w:p>/g) ?? []).map(paraText).join("\n");

const stripIds = (open: string) => open.replace(/ w14:(paraId|textId)="[^"]*"/g, "").replace(/ w:rsid\w*="[^"]*"/g, "");

/** A new paragraph that keeps the prototype's paragraph and first-run formatting. */
export function paraLike(proto: string, text: string, opts: { bold?: boolean } = {}): string {
  const open = stripIds(proto.match(/^<w:p\b[^>]*>/)?.[0] ?? "<w:p>");
  const pPr = proto.match(/<w:pPr>[\s\S]*?<\/w:pPr>/)?.[0] ?? "";
  const rest = proto.replace(pPr, "");
  let rPr = rest.match(/<w:r\b[^>]*>\s*(<w:rPr>[\s\S]*?<\/w:rPr>)/)?.[1] ?? "";
  if (opts.bold) rPr = rPr ? rPr.replace("<w:rPr>", "<w:rPr><w:b/><w:bCs/>") : "<w:rPr><w:b/><w:bCs/></w:rPr>";
  const run = text === "" ? "" : `<w:r>${rPr}<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
  return `${open}${pPr}${run}</w:p>`;
}

export const rowsOf = (tbl: string) => tbl.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) ?? [];
export const cellsOf = (row: string) => row.match(/<w:tc>[\s\S]*?<\/w:tc>/g) ?? [];

/** Replaces a table cell's content with one paragraph per line, formatted like its first paragraph. */
export function setCell(tc: string, lines: string[], opts: { bold?: boolean } = {}): string {
  const tcPr = tc.match(/<w:tcPr>[\s\S]*?<\/w:tcPr>/)?.[0] ?? "";
  const first = tc.match(/<w:p\b[\s\S]*?<\/w:p>/)?.[0] ?? "<w:p/>";
  const ls = lines.length ? lines : [""];
  return `<w:tc>${tcPr}${ls.map((l) => paraLike(first, l, opts)).join("")}</w:tc>`;
}

export function setRow(row: string, values: (string | string[])[], opts: { bold?: boolean } = {}): string {
  const cells = cellsOf(row);
  const open = stripIds(row.match(/^<w:tr\b[^>]*>/)?.[0] ?? "<w:tr>");
  const trPr = row.match(/<w:trPr>[\s\S]*?<\/w:trPr>/)?.[0] ?? "";
  return `${open}${trPr}${cells.map((c, i) => setCell(c, [values[i] ?? ""].flat(), opts)).join("")}</w:tr>`;
}

/** Keeps the first `keep` rows of a table and appends the given rows. */
export function withRows(tbl: string, keep: number, rows: string[]): string {
  const all = rowsOf(tbl);
  const lastRow = all[all.length - 1] ?? "";
  const first = tbl.indexOf(all[0] ?? "");
  const last = tbl.lastIndexOf(lastRow) + lastRow.length;
  return tbl.slice(0, first) + all.slice(0, keep).join("") + rows.join("") + tbl.slice(last);
}

/** Fills the second cell of an "Expected Results" style table. */
export function setExpected(tbl: string, lines: string[], label = "Expected Results"): string {
  const row = rowsOf(tbl)[0] ?? "";
  return withRows(tbl, 0, [setRow(row, [label, lines])]);
}

export function simpleTable(proto: string, widths: number[], rows: string[][], opts: { totalRow?: boolean } = {}): string {
  const all = rowsOf(proto);
  const cell0 = cellsOf(all[1] ?? "")[0] ?? "";
  const tblPr = proto.match(/<w:tblPr>[\s\S]*?<\/w:tblPr>/)?.[0] ?? "";
  const grid = `<w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>`;
  const build = (vals: string[], bold: boolean) => {
    const cells = vals
      .map((v, i) => {
        const tcPr = (cell0.match(/<w:tcPr>[\s\S]*?<\/w:tcPr>/)?.[0] ?? "").replace(/<w:tcW [^>]*\/>/, `<w:tcW w:w="${widths[i]}" w:type="dxa"/>`);
        const p = cell0.match(/<w:p\b[\s\S]*?<\/w:p>/)?.[0] ?? "<w:p/>";
        return `<w:tc>${tcPr}${paraLike(p, v, { bold })}</w:tc>`;
      })
      .join("");
    return `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cells}</w:tr>`;
  };
  const body = rows.map((r, i) => build(r, i === 0 || (!!opts.totalRow && i === rows.length - 1))).join("");
  return `<w:tbl>${tblPr}${grid}${body}</w:tbl>`;
}

export function addUpdateFields(settings: string): string {
  if (settings.includes("<w:updateFields")) return settings;
  const at = ["<w:hdrShapeDefaults", "<w:footnotePr", "<w:endnotePr", "<w:compat>"].map((t) => settings.indexOf(t)).filter((i) => i >= 0);
  if (!at.length) return settings;
  const i = Math.min(...at);
  return settings.slice(0, i) + '<w:updateFields w:val="true"/>' + settings.slice(i);
}
