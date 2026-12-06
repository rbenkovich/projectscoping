import type { Estimate, PartnerRole, Project, RoleKey } from "./model";

export const PARTNER_ROLES: { key: PartnerRole; label: string; short: string; roles: RoleKey[] }[] = [
  { key: "pm", label: "Project management", short: "Project management", roles: ["pl"] },
  { key: "arch", label: "Architecture", short: "Architecture", roles: ["sa", "asa"] },
  { key: "imp", label: "Implementer work", short: "Implementer work", roles: ["imp", "impo", "ten"] },
  { key: "other", label: "Other (leadership oversight)", short: "Leadership oversight", roles: ["lead"] },
];

export const DEFAULT_PARTNER_MARGIN = 30;

export interface PartnerSummary {
  rows: { key: PartnerRole; label: string; hours: number; value: number }[];
  hours: number;
  atCustomerRates: number;
  partnerCost: number;
  margin: number;
  marginPct: number;
  shareOfTotal: number;
}

/** Internal view of work a partner delivers: the customer price is unchanged and SailPoint keeps a margin on it. */
export function partnerSummary(p: Project, e: Estimate): PartnerSummary | null {
  const partner = p.partner;
  if (!partner?.on || partner.roles.length === 0) return null;
  const pct = Math.min(100, Math.max(0, partner.margin));
  const rows = PARTNER_ROLES.filter((r) => partner.roles.includes(r.key)).map((r) => {
    const mine = e.roles.filter((x) => r.roles.includes(x.key));
    return { key: r.key, label: r.short, hours: mine.reduce((s, x) => s + x.hours, 0), value: mine.reduce((s, x) => s + x.cost, 0) };
  });
  const atCustomerRates = rows.reduce((s, r) => s + r.value, 0);
  const margin = Math.round(atCustomerRates * (pct / 100));
  return {
    rows,
    hours: rows.reduce((s, r) => s + r.hours, 0),
    atCustomerRates,
    partnerCost: atCustomerRates - margin,
    margin,
    marginPct: pct,
    shareOfTotal: e.totalCost > 0 ? (margin / e.totalCost) * 100 : 0,
  };
}
