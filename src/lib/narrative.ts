import { money, num } from "./format";
import type { AppLine, Estimate, Project } from "./model";
import { releaseSummary, type Timeline } from "./timeline";
import { deferredItems } from "./whatif";

const live = (p: Project) => p.apps.filter((a) => a.qty > 0);

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function names(list: string[], max = 4) {
  const u = Array.from(new Set(list.filter(Boolean)));
  if (u.length === 0) return "";
  if (u.length === 1) return u[0];
  if (u.length <= max) return `${u.slice(0, -1).join(", ")} and ${u[u.length - 1]}`;
  return `${u.slice(0, max).join(", ")} and ${u.length - max} more`;
}

export function monthsText(weeks: number) {
  const m = Math.round(weeks / 4.345);
  return m <= 1 ? "about a month" : `about ${m} months`;
}

export function costParagraph(e: Estimate, withFixed = false): string {
  const cur = e.currency;
  if (e.skuCost <= 0)
    return `The estimate is ${num(e.totalHours)} hours for ${money(e.totalCost, cur)} over ${e.weeks} weeks, about ${money(e.perDay, cur)} per working day. It is based on time and materials, so you pay for the effort used.${withFixed ? ` A fixed-price option would be about ${money(e.ffp.cost, cur)}, which is 30% above the time and materials estimate.` : ""}`;
  const tm = e.totalCost - e.skuCost;
  return `The project work is ${num(e.totalHours)} hours for ${money(tm, cur)} over ${e.weeks} weeks, about ${money(e.perDay, cur)} per working day. It is based on time and materials, so you pay for the effort used. Fixed-fee packages add ${money(e.skuCost, cur)}, for a total of ${money(e.totalCost, cur)}.${withFixed ? ` A fixed-price option for the project work would be about ${money(tm * (1 + e.ffp.uplift / 100), cur)}, which is ${e.ffp.uplift}% above the time and materials estimate, or ${money(e.ffp.cost, cur)} in total with the packages.` : ""}`;
}

export const fixedPriceLabel = (e: Estimate) => (e.skuCost > 0 ? "Fixed-price option (30% above T&M work, plus packages)" : "Fixed-price option (30% above T&M)");

export function includedItems(p: Project, e: Estimate): [string, string][] {
  const L = e.lines;
  const apps = live(p);
  const sys = apps.reduce((n, a) => n + a.qty, 0);
  const auth = apps.filter((a) => a.auth || a.type === "NELM");
  const items: [string, string][] = [];
  items.push([
    "Connecting your systems",
    `We set up Identity Security Cloud and connect ${plural(sys, "system")}${auth.length ? `, including ${plural(auth.reduce((n, a) => n + a.qty, 0), "authoritative source")} (${names(auth.map((a) => a.name || a.type))}), which tell it who works for you` : ""}. This is the foundation everything else builds on.`,
  ]);
  if ((L[52]?.e ?? 0) > 0 || (L[24]?.i ?? 0) + (L[26]?.i ?? 0) > 0)
    items.push([
      "Automatic joiner, mover and leaver handling",
      `Accounts and access are created, changed and removed automatically as people join, move or leave${(L[53]?.e ?? 0) > 0 ? ` (${plural(L[53].e, "lifecycle event")} configured)` : ""}${(L[59]?.e ?? 0) > 0 ? `, with ${plural(L[59].e, "standard access role")} assumed to be granted` : ""}.`,
    ]);
  if ((L[61]?.e ?? 0) > 0)
    items.push(["Self-service access requests", `Staff can ask for access themselves and have it approved, covering ${plural(L[62]?.e ?? 0, "requestable item")}${(L[63]?.e ?? 0) > 0 ? ", with a workshop to design the request process" : ""}.`]);
  if ((L[48]?.e ?? 0) > 0) items.push(["Access reviews", "Managers can regularly review who has access to what and remove anything that is not needed, which supports audits."]);
  if ((L[39]?.e ?? 0) > 0) items.push(["Password management", "Staff can reset and sync passwords across the connected systems in a controlled way."]);
  if ((L[65]?.e ?? 0) > 0) items.push(["Separation of duties", "Rules that stop one person holding access combinations that create risk, such as raising and approving the same payment."]);
  const adv = [69, 70, 71, 72, 73, 74, 75, 76, 78, 79, 80, 81, 82, 83, 84, 85].filter((r) => (L[r]?.e ?? 0) > 0);
  if (adv.length) items.push(["Integrations and extra features", "The advanced integrations and custom workflows itemised in the scope."]);
  if ((L[35]?.e ?? 0) + (L[36]?.e ?? 0) + (L[37]?.e ?? 0) > 0) items.push(["Ticketing integration", "Access for systems that cannot be updated directly is handled by raising tickets in your service desk."]);
  e.skuLines.forEach((l) => items.push([`${l.name} (${l.sku})${l.qty > 1 ? ` x${l.qty}` : ""}`, l.summary || "A fixed-fee package from the SailPoint Professional Services price book."]));
  items.push(["Testing and go-live", "We support your team through user acceptance testing, fix what is found, then move the solution into production."]);
  if ((L[87]?.e ?? 0) > 0 || (L[89]?.e ?? 0) > 0)
    items.push(["Support after go-live", `${(L[87]?.e ?? 0) > 0 ? "Close support while your users start using the system" : ""}${(L[87]?.e ?? 0) > 0 && (L[89]?.e ?? 0) > 0 ? ", followed by " : ""}${(L[89]?.e ?? 0) > 0 ? "extra support (hypercare) until things settle" : ""}.`]);
  return items;
}


export interface NarrativeSection {
  title: string;
  paragraphs?: string[];
  bullets?: string[];
}

export interface Narrative {
  title: string;
  subtitle: string;
  sections: NarrativeSection[];
}

const withQty = (a: AppLine) => `${a.name || a.type}${a.qty > 1 ? ` (x${a.qty})` : ""}`;

export function buildNarrative(p: Project, e: Estimate, tl: Timeline): Narrative {
  const cur = e.currency;
  const customer = p.customer.officialName || p.customerName.trim() || p.title.trim() || "The customer";
  const apps = live(p);
  const sys = apps.reduce((n, a) => n + a.qty, 0);
  const authoritative = apps.filter((a) => a.auth || a.type === "NELM");
  const authN = authoritative.reduce((n, a) => n + a.qty, 0);
  const others = apps.filter((a) => !authoritative.includes(a));
  const goal = p.migration ? `move from ${p.legacySystem.trim() || "SailPoint IdentityIQ"} to` : "put in place";

  const team = e.roles
    .filter((r) => r.hours > 0 && (r.key === "sa" || r.key === "imp" || r.key === "impo"))
    .map((r) => `${r.count} ${r.name}${Number(r.count) === 1 ? "" : "s"}`.replace("Implementer (onshore)s", "Implementers (onshore)").replace("Implementer (offshore)s", "Implementers (offshore)"));

  const sections: NarrativeSection[] = [];
  sections.push({
    title: "Overview",
    paragraphs: [
      `${customer} plans to ${goal} SailPoint Identity Security Cloud. It is a cloud service that makes sure the right people have the right access to the right systems at the right time, and that you can show an auditor why.`,
      `SailPoint Professional Services will connect ${plural(sys, "system")}${authN ? `, ${plural(authN, "of them an authoritative source", "of them authoritative sources")} that hold the master list of people` : ""}, and set up the access processes described below. We estimate ${e.weeks} weeks of work (${monthsText(e.weeks)}) for ${money(e.totalCost, cur)}.`,
    ],
  });
  sections.push({
    title: "At a glance",
    bullets: [
      `Estimated total: ${money(e.totalCost, cur)}`,
      `Duration: ${e.weeks} weeks (${monthsText(e.weeks)})`,
      `Total effort: ${num(e.totalHours)} hours`,
      `Systems connected: ${sys}`,
      `Delivery team: ${[...team, "a Project Lead with leadership oversight"].join(", ")}`,
      ...(p.includeFixedPrice ? [`${fixedPriceLabel(e)}: ${money(e.ffp.cost, cur)}`] : []),
    ],
  });
  sections.push({ title: "What is included", bullets: includedItems(p, e).map(([t, text]) => `${t}: ${text}`) });

  const systems: string[] = [];
  if (authoritative.length) systems.push(`Authoritative sources (where people data comes from): ${authoritative.map(withQty).join(", ")}`);
  if (others.length) systems.push(`Applications and systems: ${others.map(withQty).join(", ")}`);
  if (systems.length) sections.push({ title: "Systems in scope", bullets: systems });

  const later = deferredItems(p);
  if (later.apps.length + later.packages.length > 0) {
    sections.push({
      title: "Planned for a later phase",
      paragraphs: ["These items are not part of the estimate above. They can be added in a later phase."],
      bullets: [
        ...(later.apps.length ? [`Applications and systems: ${later.apps.join(", ")}`] : []),
        ...(later.packages.length ? [`Packages: ${later.packages.join(", ")}`] : []),
      ],
    });
  }

  if (tl.weeks > 0) {
    const by = (id: string) => tl.items.find((i) => i.id === id);
    const build = tl.items.filter((i) => i.track === "build");
    const bEnd = build.length ? Math.max(...build.map((i) => i.start + i.weeks - 1)) : 0;
    const design = by("design");
    const bullets = [
      design ? `Weeks 1 to ${design.weeks}: design and discovery` : "",
      `Weeks ${tl.milestones[0].week} to ${bEnd}: kickoff, then building and configuring the solution in stages`,
      ...releaseSummary(tl),
    ].filter(Boolean);
    sections.push({ title: "Timeline", paragraphs: [`The plan runs for ${tl.weeks} weeks.`], bullets });
  }

  sections.push({
    title: "Cost",
    paragraphs: [
      costParagraph(e),
      "This is a budgetary quote: a reliable planning figure, not a final price. It will be firmed up in a detailed Statement of Work after further discovery.",
    ],
  });

  const assumptions = e.assumptions.map((a) => a.text);
  if (assumptions.length) sections.push({ title: "Key assumptions", bullets: assumptions.slice(0, 6) });
  if (e.gaps.length) sections.push({ title: "Still to confirm", bullets: e.gaps.map((g) => g.text) });

  return { title: "Scope Summary", subtitle: customer, sections };
}

export function narrativeText(n: Narrative): string {
  const out: string[] = [n.title.toUpperCase(), n.subtitle, ""];
  n.sections.forEach((s) => {
    out.push(s.title.toUpperCase());
    s.paragraphs?.forEach((t) => out.push(t, ""));
    s.bullets?.forEach((b) => out.push(`- ${b}`));
    if (s.bullets?.length) out.push("");
  });
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function narrativeHtml(n: Narrative): string {
  const parts = [`<h1>${esc(n.title)}</h1>`, `<p><strong>${esc(n.subtitle)}</strong></p>`];
  n.sections.forEach((s) => {
    parts.push(`<h2>${esc(s.title)}</h2>`);
    s.paragraphs?.forEach((t) => parts.push(`<p>${esc(t)}</p>`));
    if (s.bullets?.length) parts.push(`<ul>${s.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>`);
  });
  return parts.join("");
}
