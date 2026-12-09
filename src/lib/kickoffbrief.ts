import {
  AlignmentType,
  Document,
  Footer,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { isAuthSourceLine } from "./defaults";
import { regionName } from "../data/regions";
import { money, num } from "./format";
import { partnerSummary } from "./partner";
import { customerOf, engagementAssumptions, outOfScope } from "./sow";
import { buildTimeline, shortDate, weekDate, type Timeline } from "./timeline";
import { forecastRows, packSystems, risksFor, wbsRows } from "./handover";
import type { Estimate, Project } from "./model";

const INK = "1F2A44";
const BLUE = "1F4FD8";
const MUTED = "6B7689";
const HEAD_FILL = "EEF3FF";

const txt = (text: string, o: { bold?: boolean; size?: number; color?: string } = {}) => new TextRun({ text, ...o });
const para = (text: string, o: { bold?: boolean; size?: number; color?: string } = {}) => new Paragraph({ spacing: { after: 120 }, children: [txt(text, o)] });
const heading = (text: string) => new Paragraph({ keepNext: true, spacing: { before: 300, after: 120 }, children: [txt(text, { bold: true, size: 26, color: BLUE })] });
const bullet = (text: string) => new Paragraph({ bullet: { level: 0 }, spacing: { after: 60 }, children: [txt(text, { size: 20 })] });
const lead = (title: string, text: string) =>
  new Paragraph({ spacing: { after: 120 }, children: [txt(`${title}: `, { bold: true }), txt(text)] });

function cell(text: string, head: boolean, right: boolean) {
  return new TableCell({
    shading: head ? { type: ShadingType.CLEAR, color: "auto", fill: HEAD_FILL } : undefined,
    margins: { top: 50, bottom: 50, left: 90, right: 90 },
    children: [new Paragraph({ alignment: right ? AlignmentType.RIGHT : AlignmentType.LEFT, children: [txt(text, { bold: head, size: 18, color: INK })] })],
  });
}

function grid(head: string[], rows: string[][], right: number[] = []) {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({ tableHeader: true, children: head.map((h, i) => cell(h, true, right.includes(i))) }),
      ...rows.map((r) => new TableRow({ children: r.map((c, i) => cell(c, false, right.includes(i))) })),
    ],
  });
}

const longDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

export async function buildKickoffBrief(p: Project, e: Estimate): Promise<Blob> {
  const tl: Timeline = buildTimeline(p, e);
  const cur = e.currency;
  const cust = customerOf(p);
  const rows = wbsRows(p, tl);
  const forecast = forecastRows(e);
  const systems = packSystems(p);
  const authNames = systems.filter((a) => a.auth).map((a) => a.name || a.type);
  const imp = e.roles.find((r) => r.key === "imp");
  const partner = partnerSummary(p, e);
  const goLive = tl.milestones.find((m) => m.label === "Go-live");
  const finalGoLive = tl.goLives > 1 ? tl.milestones.find((m) => m.label === `Go-live ${tl.goLives}`) : undefined;
  const goLiveText = goLive
    ? `Week ${goLive.week}${weekDate(p.startDate, goLive.week) ? ` (${shortDate(weekDate(p.startDate, goLive.week))})` : ""}${finalGoLive ? `, ${tl.goLives} releases with the last in week ${finalGoLive.week}` : ""}`
    : "Not planned";
  const q = (r: number) => e.lines[r]?.e ?? 0;

  const sold: [string, string][] = [
    [
      "Connecting your systems",
      `We set up Identity Security Cloud and connect ${systems.reduce((n, a) => n + (a.qty || 1), 0)} systems, including ${authNames.length} authoritative source${authNames.length === 1 ? "" : "s"}${authNames.length ? ` (${authNames.join(" and ")})` : ""}, which tell it who works for you. This is the foundation everything else builds on.`,
    ],
  ];
  if (q(52) > 0)
    sold.push([
      "Automatic joiner, mover and leaver handling",
      `Accounts and access are created, changed and removed automatically as people join, move or leave (${q(53)} lifecycle events configured), with ${q(59)} standard access roles assumed to be granted.`,
    ]);
  if (q(61) > 0)
    sold.push([
      "Self-service access requests",
      `Staff can ask for access themselves and have it approved, covering ${q(62)} requestable items, with a workshop to design the request process.`,
    ]);
  if ([69, 70, 71, 72, 73, 74, 75, 76, 78, 79, 80, 81, 82, 83, 84, 85].some((r) => q(r) > 0))
    sold.push(["Integrations and extra features", "The advanced integrations and custom workflows itemised in the scope."]);
  sold.push(["Testing and go-live", "We support your team through user acceptance testing, fix what is found, then move the solution into production."]);
  sold.push(["Support after go-live", "Close support while your users start using the system, followed by extra support (hypercare) until things settle."]);

  const weeks = Math.max(1, Math.round(e.weeks));
  const blocks: { label: string; from: number; to: number }[] = [];
  for (let w = 1; w <= weeks; w += 4) blocks.push({ label: `Wk ${w}-${Math.min(w + 3, weeks)}`, from: w, to: Math.min(w + 3, weeks) });
  const blockSum = (weekly: number[], from: number, to: number) => weekly.slice(from - 1, to).reduce((s, n) => s + n, 0);

  const children: (Paragraph | Table)[] = [
    new Paragraph({ spacing: { after: 60 }, children: [txt("Engagement Kickoff Brief", { bold: true, size: 40, color: INK })] }),
    new Paragraph({ spacing: { after: 40 }, children: [txt(cust, { bold: true, size: 28, color: BLUE })] }),
    para("Identity Security Cloud implementation", { color: INK, size: 22 }),
    para(`${regionName(p)}   |   ${longDate(new Date())}`, { color: MUTED, size: 20 }),
    para("Internal only. Prepared for the Engagement Manager. Do not share with the customer.", { color: MUTED, size: 18 }),
    grid(
      ["Contract value", "Effort", "Duration", "Opportunity"],
      [[money(e.totalCost, cur), `${num(e.totalHours)} hrs`, `${e.weeks} wks`, p.handover?.oppId || "Not recorded"]],
      [],
    ),
    heading("1. Engagement snapshot"),
    grid(
      ["Item", "Detail"],
      [
        ["Customer", cust],
        ["Opportunity", p.handover?.oppId ? `${p.handover.oppId}${p.handover.closedOn ? `, Closed Won ${p.handover.closedOn}` : ""}` : "Not recorded"],
        ["Engagement Manager", p.handover?.manager || "Not recorded"],
        ["Planned start", p.startDate ? shortDate(new Date(`${p.startDate}T00:00:00`)) : "Not set"],
        ["Planned go-live", goLiveText],
        ["Duration", `${e.weeks} weeks`],
        ["Commercial basis", `Time and materials, ${money(e.totalCost, cur)} for services`],
        ["Effective rate", imp ? `${money(imp.rate, cur)} per hour` : "Not set"],
        ["Partner", partner ? partner.rows.map((r) => r.label).join(", ") : "None"],
      ],
    ),
    heading("2. What was sold"),
    para("Described in the same words the customer has seen.", { color: MUTED, size: 18 }),
    ...sold.map(([t, x]) => lead(t, x)),
    grid(
      ["System", "Connector", "Qty", "Role"],
      systems.map((a) => [a.name || a.type, a.type, String(a.qty), [isAuthSourceLine(a) && !a.auth ? "Authentication source" : "", a.auth ? "Authoritative source" : "", a.write !== "NA" ? a.write : ""].filter(Boolean).join(". ") || "Auto"]),
      [2],
    ),
    heading("3. Team and resourcing"),
    grid(
      ["Role", "Heads", "Hrs/wk", "Weeks", "Hours", "Rate"],
      e.roles
        .filter((r) => r.hours > 0)
        .map((r) => [r.name.replace(" (large projects)", ""), String(r.count), r.perWeek ? String(r.perWeek) : "-", r.weeks ? String(r.weeks) : "-", num(r.hours), money(r.rate, cur)]),
      [1, 2, 3, 4, 5],
    ),
    para("Raise resource requests in Certinia PSA for each role above. The weekly forecast follows.", { size: 20 }),
    heading("4. Weekly resource forecast (hours)"),
    grid(
      ["Role", ...blocks.map((b) => b.label), "Total"],
      [
        ...forecast.map((f) => [f.name, ...blocks.map((b) => num(blockSum(f.weekly, b.from, b.to))), num(f.hours)]),
        ["Total", ...blocks.map((b) => num(forecast.reduce((s, f) => s + blockSum(f.weekly, b.from, b.to), 0))), num(e.totalHours)],
      ],
      blocks.map((_, i) => i + 1).concat([blocks.length + 1]),
    ),
    para("Week by week figures are in resource-forecast.csv in the Delivery Readiness Pack.", { size: 20 }),
    heading("5. Work breakdown and timeline"),
    grid(
      ["WBS", "Work package", "Weeks", "Dates", "Hours"],
      rows.map((r) => [
        r.id,
        `${r.level === 2 ? "   " : ""}${r.name}`,
        `${r.startWeek}-${r.endWeek}`,
        r.start && r.end ? `${shortDate(new Date(`${r.start}T00:00:00`))} to ${shortDate(new Date(`${r.end}T00:00:00`))}` : "Not set",
        num(r.hours),
      ]),
      [4],
    ),
    heading("6. Key assumptions"),
    ...engagementAssumptions(p, e).map(bullet),
    heading("7. Out of scope"),
    ...outOfScope(p, e).map(bullet),
    heading("8. Risks and watch-points"),
    ...(risksFor(e).length ? risksFor(e).map(bullet) : [para("None identified.", { size: 20 })]),
    heading("9. Customer contacts"),
    ...(p.contacts.length
      ? [
          grid(
            ["Name", "Title", "Role", "Email", "Phone"],
            p.contacts.map((c) => [c.name, c.title, c.role, c.email, c.phone]),
          ),
        ]
      : [para("No contacts were recorded during scoping. Get the sponsor, project manager and technical lead at kickoff.", { size: 20 })]),
    heading("10. First 30 days"),
    bullet("Confirm the signed SOW is on file and open a change-control register."),
    bullet("Create the project in Certinia PSA using the files in the Delivery Readiness Pack, then raise the resource requests."),
    bullet("Book the customer kickoff and agree the start date, steering group and weekly status rhythm."),
    bullet(`Agree who owns the data in the authoritative sources${authNames.length ? ` (${authNames.join(", ")})` : ""} and when access will be given.`),
    bullet("Request tenant provisioning and confirm sign-in and network access for the team."),
    ...(e.vaMaybe.length ? [bullet(`Agree where the Virtual Appliance will run for ${e.vaMaybe.join(", ")}.`)] : []),
    bullet("Walk the customer through the assumptions and out-of-scope list so nothing surprises them later."),
  ];

  const doc = new Document({
    creator: p.preparedBy || "SailPoint Professional Services",
    title: `${cust} kickoff brief`,
    styles: { default: { document: { run: { font: "Arial", size: 20, color: INK } } } },
    sections: [
      {
        properties: {},
        footers: {
          default: new Footer({ children: [new Paragraph({ children: [txt("Internal only. Do not share with the customer.", { size: 16, color: MUTED })] })] }),
        },
        children,
      },
    ],
  });
  return Packer.toBlob(doc);
}

