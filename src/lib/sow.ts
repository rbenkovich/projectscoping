import JSZip from "jszip";
import templateUrl from "../assets/sow-template.docx?url";
import { CONNECTORS } from "../data/connectors";
import { LINES } from "../data/lines";
import { addUpdateFields, esc, paraLike, paraText, rowsOf, setExpected, setRow, simpleTable, splitBody, textOf, withRows } from "./docxkit";
import type { AppLine, Estimate, Project } from "./model";
import { authSourceLine, isAuthSourceLine } from "./defaults";
import { deferredNames } from "./whatif";
import { names, plural } from "./narrative";
import { buildTimeline, shortDate, weekDate } from "./timeline";

const live = (p: Project) => p.apps.filter((a) => a.qty > 0);
const Q = (e: Estimate, r: number) => e.lines[r]?.e ?? 0;
const Hrs = (e: Estimate, r: number) => e.lines[r]?.h ?? 0;
const hrs = (n: number) => n.toFixed(2);
const WORDS = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const join = (list: string[]) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);
const yn = (b: boolean) => (b ? "Yes" : "No");

const ADVANCED_ROWS = [69, 70, 71, 72, 73, 74, 75, 76, 78, 79, 80, 81, 82, 83, 84, 85];
const SERVICE_DESK_ROWS = [35, 36, 37];
const rowLabel = (r: number) => LINES.find((l) => l.row === r)?.label ?? `Row ${r}`;

export const customerOf = (p: Project) => p.customer.officialName || p.customerName.trim() || p.title.trim() || "Customer";

function sourceGroups(p: Project) {
  const apps = [...live(p), ...(authSourceLine(p) ? [authSourceLine(p)!] : [])];
  const authoritative = apps.filter((a) => a.auth || a.type === "NELM");
  const authentication = apps.filter((a) => !authoritative.includes(a) && isAuthSourceLine(a));
  const data = apps.filter((a) => !authoritative.includes(a) && !authentication.includes(a));
  return { authoritative, authentication, data };
}

function connectType(p: Project, a: AppLine) {
  if (a.type === "NELM") return "Non-Employee Lifecycle Management";
  const c = [...CONNECTORS, ...(p.customConnectors ?? [])].find((x) => x.name === a.type);
  return c && c.s === 3 ? "Web Services Connector" : "Out-of-the-box Connector";
}

export function engagementAssumptions(p: Project, e: Estimate): string[] {
  const out: string[] = [];
  const parts = (list: [number, string][]) => join(list.filter(([n]) => n > 0).map(([n, label]) => plural(n, label)));
  if (Q(e, 52) > 0)
    out.push(`Lifecycle management covers ${parts([[Q(e, 53), "lifecycle event"], [Q(e, 54), "identity attribute mapping set"], [Q(e, 59), "birthright role"]]) || "the configuration described in the Services section"}. Anything beyond that is handled through change control.`);
  if (Q(e, 61) > 0)
    out.push(`Access request covers ${plural(Q(e, 62), "requestable item")}${Q(e, 63) > 0 ? ` and ${plural(Q(e, 63), "design workshop")}` : ""}. Additional items or workshops are handled through change control.`);
  for (const r of [78, 79, 80])
    if (Q(e, r) > 0) out.push(`${rowLabel(r)}: ${Q(e, r)} in scope, delivered to SailPoint's standard guidance. Custom development beyond that is out of scope.`);
  if (Hrs(e, 92) > 0) out.push(`Administrator training is limited to ${Hrs(e, 92)} hours.`);
  if (e.vaMaybe.length) out.push(`A Virtual Appliance may be needed for ${e.vaMaybe.join(", ")}. The customer provides the hosting and network access for it.`);
  if (Q(e, 88) > 0) out.push(`${plural(Q(e, 88), "go-live release")} ${Q(e, 88) === 1 ? "is" : "are"} planned. Further releases are handled through change control.`);
  if (Hrs(e, 87) > 0) out.push(`Soft go-live support is limited to ${Hrs(e, 87)} hours.`);
  if (Hrs(e, 89) > 0) out.push(`Post go-live support (hypercare) is limited to ${Hrs(e, 89)} hours. Ongoing support after that is out of scope.`);
  if (p.migration) out.push(`The move from ${p.legacySystem.trim() || "SailPoint IdentityIQ"} to Identity Security Cloud is part of this scope. Customisations with no direct out-of-the-box equivalent are handled through change control.`);
  if (p.clientPm === false) out.push("SailPoint project management is included in the fees because the Customer is not providing a dedicated project manager.");
  if (p.startDate) out.push(`The plan assumes a project start on ${shortDate(new Date(p.startDate))}. Dates move if the start moves.`);
  out.push(...p.extraAssumptions.split("\n").map((l) => l.trim()).filter(Boolean));
  return out;
}

export function outOfScope(p: Project, e: Estimate): string[] {
  const out: string[] = [];
  const later = deferredNames(p);
  if (later.length) out.push(`Deferred to a later phase and not included in this estimate: ${later.join(", ")}.`);
  if (Q(e, 48) <= 0) out.push("Access certifications, including campaign set-up and reviewer guidance, are not included.");
  if (Q(e, 39) <= 0) out.push("Password management and password reset are not included.");
  if (Q(e, 65) <= 0) out.push("Separation of duties policies and checks are not included.");
  if (Q(e, 61) <= 0) out.push("Access request and approval workflows are not included.");
  if (Q(e, 52) <= 0) out.push("Lifecycle management and provisioning automation are not included.");
  if (!p.thirdTenant) out.push("A third tenant is not included. Additional environments are out of scope.");
  if (e.weekendCost <= 0) out.push("Weekend or out-of-hours go-live support is not included.");
  if (e.expenses <= 0) out.push("Onsite work and travel are not included. Delivery is remote.");
  out.push("Systems and connectors that are not listed in the Sources section.");
  out.push("Business process redesign and organisational change management beyond the activities described in the Services section.");
  return out;
}

export function sowStats(p: Project, e: Estimate) {
  return { assumptions: engagementAssumptions(p, e).length, outOfScope: outOfScope(p, e).length };
}

function currency(n: number, cur: string, digits = 2) {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: cur, currencyDisplay: "narrowSymbol", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
  } catch {
    return `${cur} ${n.toFixed(digits)}`;
  }
}

function expect(blocks: string[], i: number, start: string) {
  const b = blocks[i];
  const isTable = !!b && b.startsWith("<w:tbl>");
  const text = !b ? "" : isTable ? textOf(b) : paraText(b).trim();
  if (!b || !(isTable ? text.includes(start) : text.startsWith(start))) throw new Error(`SOW template changed: block ${i} should contain "${start}"`);
  return b;
}

export async function buildSowBytes(p: Project, e: Estimate, template: ArrayBuffer | Uint8Array): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(template);
  const cust = customerOf(p);
  const cur = e.currency;
  const raw = await zip.file("word/document.xml")!.async("string");
  const xml = raw.split("Telstra Limited").join(esc(cust)).split("Q-162717").join("to be confirmed");
  const { head, blocks, tail } = splitBody(xml);
  const R = new Map<number, string[]>();
  const after = new Map<number, string[]>();
  const del = (a: number, b = a) => {
    for (let i = a; i <= b; i++) R.set(i, []);
  };
  const retext = (i: number, fn: (t: string) => string) => R.set(i, [paraLike(blocks[i], fn(paraText(blocks[i])))]);
  const add = (i: number, ...x: string[]) => after.set(i, [...(after.get(i) ?? []), ...x]);

  expect(blocks, 8, cust);
  const h2 = expect(blocks, 192, "Resources");
  const h3 = expect(blocks, 39, "Authoritative Source");
  const body = expect(blocks, 184, "This SOW will be completed");
  const bullet = expect(blocks, 121, "Joiner");
  const listItem = expect(blocks, 240, "Any items outside of scope");
  const list0 = expect(blocks, 104, "SuccessFactors");
  const list1 = expect(blocks, 105, "Employees");
  const spacer = blocks[183];
  const feeTable = expect(blocks, 190, "Product Code");
  const expectedTable = expect(blocks, 152, "Expected Results");
  const { authoritative, authentication, data } = sourceGroups(p);

  const srcRows = (tbl: string, rows: string[][], none: string[]) => {
    const all = rowsOf(tbl);
    const proto = all[2];
    return withRows(tbl, 2, (rows.length ? rows : [none]).map((r) => setRow(proto, r)));
  };
  R.set(40, [srcRows(expect(blocks, 40, "Phase 1"), authoritative.map((a) => [String(a.qty), a.name || a.type, connectType(p, a)]), ["-", "To be confirmed during requirements", "-"])]);
  R.set(42, [srcRows(expect(blocks, 42, "Phase 1"), authentication.map((a) => [String(a.qty), a.name || a.type, a.type]), ["-", "To be confirmed during requirements", "-"])]);
  R.set(45, [
    srcRows(
      expect(blocks, 45, "Phase 1"),
      data.map((a) => [String(a.qty), a.name || a.type, a.type, yn(a.certs), yn(a.pwd), yn(a.lcm), yn(a.ar), yn(a.sod)]),
      ["-", "No further data sources", "-", "-", "-", "-", "-", "-"],
    ),
  ]);

  del(101);
  del(158);

  const profiles: string[] = [];
  const identityNote = "Identity profile for the identities mastered in this source. The identity types it covers are confirmed in the Requirements and Technical Solution Workshop.";
  for (const a of authoritative) {
    profiles.push(paraLike(list0, a.name || a.type));
    const count = Math.max(1, Math.floor(a.profiles ?? 1));
    profiles.push(paraLike(list1, a.type === "NELM" ? "Non-employees such as vendors and contractors, created and managed through Non-Employee Lifecycle Management." : count > 1 ? `${count} identity profiles for the identity types mastered in this source (for example staff and contractors). The identity types it covers are confirmed in the Requirements and Technical Solution Workshop.` : identityNote));
  }
  if (!profiles.length) profiles.push(paraLike(list0, "Identity profiles for the authoritative sources are confirmed in the Requirements and Technical Solution Workshop."));
  R.set(104, profiles);
  del(105, 110);
  R.set(111, [setExpected(expect(blocks, 111, "Expect"), ["Identity Profiles configured for the authoritative sources listed in Section 1.1.1"])]);

  if (Q(e, 52) > 0) {
    const provApps = live(p).filter((a) => a.lcm);
    const bullets = [
      paraLike(bullet, "Joiner (Assign Role)"),
      paraLike(bullet, "Leaver (Disable)"),
      ...(Q(e, 53) > 0 ? [paraLike(bullet, `${plural(Q(e, 53), "lifecycle event")} configured for the in-scope identity profiles`)] : []),
      ...(Q(e, 54) > 0 ? [paraLike(bullet, `${plural(Q(e, 54), "identity attribute mapping set")} for provisioning logic (for example lifecycle state and manager)`)] : []),
      ...(Q(e, 59) > 0 ? [paraLike(bullet, `${plural(Q(e, 59), "birthright role")}, with assignment criteria, associated access profiles and testing`)] : []),
      ...(provApps.length ? [paraLike(bullet, `Provisioning to ${plural(provApps.length, "source")}: ${names(provApps.map((a) => a.name || a.type), 8)}`)] : []),
    ];
    R.set(121, bullets);
    del(122, 131);
    const workflows = Q(e, 78) + Q(e, 79) + Q(e, 80) > 0;
    if (workflows)
      retext(132, () => "Additionally, SailPoint will configure email notifications to support each lifecycle state, as required. Workflows for lifecycle states are included only to the extent described in the Workflows section of the Assumptions. In the event further workflows are required, the Change Management process may be invoked.");
    R.set(133, [setExpected(expect(blocks, 133, "Expected Results"), ["Email Templates Configured", "Identity Lifecycle functionality is configured and ready for enablement across the applications specified in Section 1.1.3"])]);
  } else del(119, 134);

  if (Q(e, 61) > 0) {
    const items: string[] = [];
    if (Q(e, 62) > 0) items.push(`Configuration of up to ${Q(e, 62)} requestable items (access profiles, roles or applications) in the Request Center`);
    items.push("Automated fulfillment of approved entitlement requests for directly connected sources");
    if (Q(e, 63) > 0) items.push(`${plural(Q(e, 63), "access request workshop")} to design the request and approval process`);
    R.set(139, items.map((t) => paraLike(blocks[139], t)));
    R.set(141, [setExpected(expect(blocks, 141, "Expected Results"), ["Global Entitlement Requests enabled and functional for the in-scope connected applications", "1 standard approval level configured for entitlement requests", "Automated provisioning of approved entitlements to connected targets"])]);
  } else del(135, 142);

  if (Q(e, 48) <= 0) del(143, 152);

  const section = (title: string, intro: string, bullets: string[], results: string[]) => [
    paraLike(h2, title),
    paraLike(body, intro),
    ...bullets.map((t) => paraLike(bullet, t)),
    setExpected(expectedTable, results),
  ];
  const extras: string[] = [];
  if (Q(e, 39) > 0) {
    const pw = live(p).filter((a) => a.pwd).map((a) => a.name || a.type);
    extras.push(
      ...section(
        "Password Management",
        `SailPoint will configure password management for the in-scope password sources${pw.length ? ` (${names(pw, 8)})` : ""}, including password policy and reset methods, so that users can change and reset passwords in a controlled way.`,
        [],
        ["Password policy configured", "Password reset enabled for the in-scope sources"],
      ),
    );
  }
  if (Q(e, 65) > 0) {
    const pol = [Q(e, 66) > 0 ? plural(Q(e, 66), "detective policy", "detective policies") : "", Q(e, 67) > 0 ? plural(Q(e, 67), "preventive policy", "preventive policies") : ""].filter(Boolean);
    extras.push(
      ...section(
        "Separation of Duties",
        `SailPoint will configure separation of duties checks${pol.length ? `, covering ${join(pol)},` : ""} so that conflicting access combinations are detected and flagged during access requests.`,
        [],
        ["Separation of duties policies configured", "Policy violations visible to reviewers"],
      ),
    );
  }
  const adv = ADVANCED_ROWS.filter((r) => Q(e, r) > 0).map((r) => `${rowLabel(r).replace(/\s*\(Productized\)/, "")}${Q(e, r) > 1 ? ` (x${Q(e, r)})` : ""}`);
  if (SERVICE_DESK_ROWS.some((r) => Q(e, r) > 0)) adv.push("Service desk (ticketing) integration for disconnected applications");
  if (adv.length)
    extras.push(...section("Advanced Modules and Extensibility", "SailPoint will configure the following additional capabilities, as itemised in the scope for this engagement:", adv, ["Additional capabilities configured as listed and ready for UAT"]));
  add(152, ...extras);

  if (Q(e, 93) > 0) add(156, paraLike(blocks[155], `Additional documentation as itemised in the scope (${Hrs(e, 93)} hours)`));

  retext(163, (t) => t.replace(/[\d.]+ hours/, `${hrs(e.uatHours)} hours`));
  if (Hrs(e, 87) > 0) add(168, paraLike(body, `This Statement of Work includes ${hrs(Hrs(e, 87))} hours of soft go-live support.`));
  if (Hrs(e, 88) > 0)
    retext(171, (t) =>
      t
        .replace(/[\d.]+ hours dedicated to Go Live Support\./, `${hrs(Hrs(e, 88))} hours dedicated to Go Live Support, covering ${plural(Q(e, 88), "planned go-live release")}.`),
    );
  else del(171);
  if (Hrs(e, 89) > 0)
    add(171, paraLike(blocks[167], "Post Go-Live Support"), paraLike(body, `After the final go-live, SailPoint will provide ${hrs(Hrs(e, 89))} hours of hypercare support to help Customer stabilise the solution, resolve issues found in production and answer administrator questions.`));
  if (Hrs(e, 92) > 0) add(179, paraLike(body, `This Statement of Work includes ${hrs(Hrs(e, 92))} hours of administrator training.`));

  const feeRows: string[][] = [["Product Code", "Product", "Hours", "Price per hour", "Total Cost Due"]];
  for (const r of e.roles.filter((x) => x.hours > 0)) feeRows.push([r.sku, r.name, String(Math.round(r.hours)), currency(r.rate, cur, r.rate % 1 ? 2 : 0), currency(r.cost, cur)]);
  if (e.weekendCost > 0) feeRows.push(["PS-TM HR", "Weekend go-live support", "-", "-", currency(e.weekendCost, cur)]);
  if (e.otherExpenses > 0) feeRows.push(["Expenses", "Travel and other expenses", "-", "-", currency(e.otherExpenses, cur)]);
  for (const l of e.skuLines) feeRows.push([l.sku, `${l.name}${l.qty > 1 ? ` x${l.qty}` : ""}`, "Fixed fee", "-", currency(l.cost, cur)]);
  feeRows.push([`TOTAL (${cur})`, "", "", "", currency(e.totalCost, cur)]);
  R.set(190, [simpleTable(feeTable, [1700, 2700, 900, 2300, 1641], feeRows, { totalRow: true })]);

  const tl = buildTimeline(p, e);
  if (tl.weeks > 0) {
    const rows = [["Activity", "Starts", "Ends", "Weeks", "Hours"], ...tl.items.map((i) => [i.label, `Week ${i.start}`, `Week ${i.start + i.weeks - 1}`, String(i.weeks), i.hours > 0 ? String(Math.round(i.hours)) : "-"])];
    const ms = [["Milestone", "Week", "Date"], ...tl.milestones.map((m) => [m.label, String(m.week), (p.startDate && shortDate(weekDate(p.startDate, m.week))) || "To be set"])];
    R.set(191, [
      paraLike(h2, "Indicative Timeline"),
      paraLike(body, `The plan runs for ${tl.weeks} weeks. Dates are indicative until the Project Plan is agreed.`),
      simpleTable(feeTable, [3700, 1400, 1400, 1100, 1400], rows),
      paraLike(spacer || body, ""),
      simpleTable(feeTable, [4300, 1300, 2600], ms),
      paraLike(spacer || body, ""),
    ]);
  } else del(191);

  retext(210, () => `Based on ${cur}`);
  if (cur !== "AUD") retext(211, () => "Pricing excludes applicable taxes");
  const wf = [[Q(e, 78), "low"], [Q(e, 79), "medium"], [Q(e, 80), "high"]].filter(([n]) => (n as number) > 0) as [number, string][];
  const wfN = wf.reduce((n, [c]) => n + c, 0);
  retext(235, () =>
    wfN === 0
      ? "This Statement of Work includes Zero (0) workflows to be configured in this project."
      : `This Statement of Work includes ${WORDS[wfN] ?? wfN} (${wfN}) workflow${wfN === 1 ? "" : "s"} to be configured in this project (${wf.map(([c, l]) => `${c} ${l}`).join(", ")} complexity).`,
  );
  const rules = Q(e, 56) + Q(e, 57);
  retext(238, (t) => t.replace(/This Statement of Work includes up to .*$/, rules > 0 ? `This Statement of Work includes up to ${rules} Rules, within the medium and high complexity provisioning sources sized in the scope.` : "No Rules are included as part of this Statement of Work."));

  const ea = engagementAssumptions(p, e);
  const oos = outOfScope(p, e);
  add(
    245,
    ...(ea.length ? [paraLike(h2, "Engagement-Specific Assumptions"), ...ea.map((t) => paraLike(listItem, t))] : []),
    paraLike(h2, "Out of Scope"),
    paraLike(body, "The following are not part of this Statement of Work. They can be added through the Change Management process described below."),
    ...oos.map((t) => paraLike(listItem, t)),
  );

  const out: string[] = [];
  blocks.forEach((b, i) => out.push(...(R.get(i) ?? [b]), ...(after.get(i) ?? [])));
  const tocAt = out.findIndex((b) => b.startsWith("<w:sdt>") && b.includes("Table of Contents"));
  out[tocAt] = rebuildToc(out[tocAt], out);

  zip.file("word/document.xml", head + out.join("") + tail);
  const settings = zip.file("word/settings.xml");
  if (settings) zip.file("word/settings.xml", addUpdateFields(await settings.async("string")));
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}

function rebuildToc(sdt: string, blocks: string[]): string {
  const startTag = "<w:sdtContent>";
  const prefix = sdt.slice(0, sdt.indexOf(startTag) + startTag.length);
  const heading = sdt.slice(sdt.indexOf(startTag)).match(/<w:p\b[\s\S]*?<\/w:p>/)?.[0] ?? "";
  const counters = [0, 0, 0];
  const entries: { level: number; num: string; title: string }[] = [];
  for (const b of blocks) {
    const m = b.match(/^<w:p\b[\s\S]*?<w:pStyle w:val="Heading([123])"/);
    const title = m ? paraText(b).trim() : "";
    if (!m || !title) continue;
    const level = Number(m[1]);
    counters[level - 1]++;
    for (let i = level; i < 3; i++) counters[i] = 0;
    entries.push({ level, num: counters.slice(0, level).join("."), title });
  }
  const rPr = '<w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:noProof/></w:rPr>';
  const fld = (t: string, extra = "") => `<w:r>${rPr}<w:fldChar w:fldCharType="${t}"${extra}/></w:r>`;
  const begin = `${fld("begin", ' w:dirty="true"')}<w:r>${rPr}<w:instrText xml:space="preserve"> TOC \\o "1-3" \\h \\z \\u </w:instrText></w:r>${fld("separate")}`;
  const lines = entries.map((en, i) => {
    const pos = [440, 880, 1320][en.level - 1];
    const ppr = `<w:pPr><w:pStyle w:val="TOC${en.level}"/><w:tabs><w:tab w:val="left" w:pos="${pos}"/><w:tab w:val="right" w:leader="dot" w:pos="10070"/></w:tabs></w:pPr>`;
    const text = `<w:r>${rPr}<w:t>${esc(en.num)}</w:t></w:r><w:r>${rPr}<w:tab/></w:r><w:r>${rPr}<w:t>${esc(en.title)}</w:t></w:r>`;
    return `<w:p>${ppr}${i === 0 ? begin : ""}${text}${i === entries.length - 1 ? fld("end") : ""}</w:p>`;
  });
  return `${prefix}${heading}${lines.join("")}</w:sdtContent></w:sdt>`;
}

export async function buildSowDocx(p: Project, e: Estimate): Promise<Blob> {
  const buf = await (await fetch(templateUrl)).arrayBuffer();
  const bytes = await buildSowBytes(p, e, buf);
  return new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}
