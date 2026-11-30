export const DISCLAIMER =
  "The above recommendations can be revised and re-sized based on further discovery. Budgetary numbers are subject to change based on new or changing requirements. For both options, critical factors impacting budget include type of connectivity to applications and complexity of provisioning (or other use-case) requirements. An SOW with detailed scope will be provided after further discussion.";

export const STANDARD_ASSUMPTIONS: { id: string; title: string; text: string }[] = [
  {
    id: "4.1",
    title: "SOW Structure",
    text: "SailPoint Services will implement the specified scope while in parallel enabling the Customer's team to extend solution as desired. Based on USD. Based on Time and Materials.",
  },
  {
    id: "4.2",
    title: "Project Methodology",
    text: "SailPoint Services has knowledge in multiple project methodologies but recommends using a hybrid waterfall/agile methodology. Waterfall would be used to understand the high-level requirements in order to prevent rework down the road that could impact the foundation. Once the foundation is established iterative sprints can be managed to roll in functionality which can allow for quicker deployments to production and provide a faster return on your investment.",
  },
  {
    id: "4.3",
    title: "Foundation",
    text: "Only pre-existing SailPoint Connectors are to be used. No specialty connectors or specialty file parsers will be configured for this implementation. If no Direct connector is available, a generic flat file connector will be used. The format of any file extracts will not change during the implementation and all application file extracts will be in the correct format prior to beginning of the data loading phase.",
  },
  {
    id: "4.4",
    title: "Client Resource Commitments",
    text: "The project scope and timelines assume timely access to required business/IT information and stakeholder availability for workshops. The Customer will designate a primary project manager, dedicate effort to data discovery, manage and conduct UAT testing, and handle organizational rollout.",
  },
];

export function money(n: number, currency = "USD", digits = 0) {
  try {
    const out = new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n);
    if (/[^\u0000-\u00ff]/.test(out)) return `${currency} ${new Intl.NumberFormat("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n)}`;
    return out;
  } catch {
    return `${currency} ${n.toFixed(digits)}`;
  }
}

export const num = (n: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(Math.round(n * 10) / 10);
