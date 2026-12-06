import type { Estimate, Project } from "./model";

export interface SfdcQuoteLine {
  sku: string;
  product: string;
  hours: number;
  unitPrice: number;
  total: number;
}

export interface SfdcOpportunity {
  name: string;
  account: string;
  currency: string;
  amount: number;
  closeNote: string;
  lines: SfdcQuoteLine[];
}

export function buildOpportunity(project: Project, est: Estimate): SfdcOpportunity {
  const account = project.customer.officialName || project.customerName || project.title;
  const lines: SfdcQuoteLine[] = est.roles
    .filter((r) => r.hours > 0)
    .map((r) => ({ sku: r.sku, product: r.name.replace(" (large projects)", ""), hours: r.hours, unitPrice: r.rate, total: r.cost }));
  if (est.weekendCost > 0) lines.push({ sku: "", product: "Weekend go-live", hours: 0, unitPrice: est.weekendCost, total: est.weekendCost });
  if (est.otherExpenses > 0) lines.push({ sku: "", product: "Expenses", hours: 0, unitPrice: est.otherExpenses, total: est.otherExpenses });
  return {
    name: `${account} - ISC Professional Services`,
    account,
    currency: est.currency,
    amount: est.totalCost,
    closeNote: `${est.totalHours} hours over ${est.weeks} weeks`,
    lines,
  };
}
