// Fees (USD) from the PS QuickStarts price list. Descriptions from "Professional Services Detailed SKU Descriptions, Nov 2026".
export interface Sku {
  sku: string;
  name: string;
  /** USD list fee. null means no fee is published, so one must be entered. */
  fee: number | null;
  group: "QuickStarts" | "Other services";
  summary: string;
  includes: string[];
  note?: string;
  custom?: boolean;
  edited?: boolean;
}

const SAS = "Needs a Success Acceleration Services package first (Silver, Gold or Platinum).";

export const PRICEBOOK_PROVISION =
  "Business Cloud QuickStart may only be sold following approval by a Professional Services Director who is also a regional lead (ps-geo-leads@sailpoint.com).";

export const SKUS: Sku[] = [
  {
    sku: "PS-ISC-FE",
    name: "Foundation Essentials Starter Kit",
    fee: 35000,
    group: "QuickStarts",
    summary: "A one-year starter package to set up the Foundations Suite when there is no Success Acceleration Services package.",
    includes: [
      "One authoritative (HR) source and one authentication source, SaaS connectivity only",
      "Joiner and leaver for one source, up to 2 common access roles, one certification type",
      "UAT support, environment promotion, go-live and hypercare assistance",
      "Project management, knowledge transfer, eLearning for one student and unlimited rule reviews for a year",
    ],
    note: "Assumes SaaS connectivity only, with no Virtual Appliance set-up.",
  },
  {
    sku: "PS-SAASMIS-QS",
    name: "Machine Identity Security QuickStart - Small",
    fee: 40000,
    group: "QuickStarts",
    summary: "Basic set-up of Machine Identity Security and knowledge enablement, for customers adding it to Business Suite or Business Suite Plus.",
    includes: [
      "Requirements workshop and knowledge transfer",
      "Machine account identification, classification and ownership configuration",
      "Up to 3 certifications (machine account owner, source owner, security team)",
      "Project close-out",
    ],
  },
  {
    sku: "PS-NERM-QS",
    name: "Non-Employee Risk Management QuickStart",
    fee: 65000,
    group: "QuickStarts",
    summary: "Gets one population of non-employees running with five ready-made workflows. About 12 weeks, valid for 12 months.",
    includes: [
      "One population and one onboarding flow",
      "Five workflows: onboarding, modify, termination, rehire and end-date management",
      "Configuration to use Non-Employee Risk Management as a source, one collaboration portal",
      "Enablement sessions for administrators",
    ],
  },
  {
    sku: "PS-STDSUITE-QS",
    name: "Standard Suite QuickStart",
    fee: 95000,
    group: "QuickStarts",
    summary: "Sets up the Business Suite Standard components after initial source configuration has been done.",
    includes: [
      "Up to 2 additional sources and joiner/leaver for 3 sources",
      "One workflow of up to 20 steps, access requests with 4 single-level approvals, manual roles",
      "Up to 3 certification types and 3 separation-of-duties policies, access history, AIC view-only",
      "UAT support, promotion, go-live and hypercare, project management, knowledge transfer",
    ],
    note: SAS,
  },
  {
    sku: "PS-BIZSUITE-QS",
    name: "Business Suite QuickStart",
    fee: 180000,
    group: "QuickStarts",
    summary: "Sets up the Business Suite components after initial source configuration has been done.",
    includes: [
      "Up to 3 additional sources and joiner/mover/leaver for 4 sources",
      "One workflow of up to 35 steps, 3 common roles, role discovery for up to 5 roles",
      "Up to 3 certification types with recommendation tuning, 3 separation-of-duties policies",
      "AIC with up to 2 custom charts and 1 dashboard, identity outliers, UAT support, go-live and hypercare",
    ],
    note: SAS,
  },
  {
    sku: "PS-BIZPLUSSUITE-QS",
    name: "Business Plus Suite QuickStart",
    fee: 245000,
    group: "QuickStarts",
    summary: "The fullest set-up of Business Suite Plus components after initial source configuration has been done.",
    includes: [
      "Up to 4 additional sources and joiner/mover/leaver for 5 sources",
      "Up to two workflows of 40 steps, 3 common roles, role discovery for up to 5 roles",
      "Certification and access request recommendation tuning, 3 separation-of-duties policies",
      "AIC with up to 5 custom charts and 2 dashboards, outliers, contextual insights, cloud infrastructure entitlement management integration",
    ],
    note: SAS,
  },
  {
    sku: "PS-SAB-BASE",
    name: "Agentic Business QuickStart",
    fee: 50000,
    group: "QuickStarts",
    summary: "A fixed-scope package to find, govern and secure non-human identities, AI agents, secrets and sensitive data access.",
    includes: [
      "Agentic Fabric and Data Access Security set-up for an initial source",
      "Up to 4 target integrations (AI cloud, secrets vault, pipelines, identity provider and SIEM, SaaS)",
      "Non-human identity inventory with up to 3 ownership rules, up to 6 edge-case sources and 6 ownership schemas",
      "Compliance dashboards and reports, knowledge transfer",
    ],
  },
  {
    sku: "PS-SAB-PLUS",
    name: "Agentic Business Plus QuickStart",
    fee: 75000,
    group: "QuickStarts",
    summary: "Adds AI plugin policy, prompt security and security-operations planning to the Agentic Business QuickStart.",
    includes: [
      "Everything in the Agentic Business QuickStart",
      "AI plugin policy and prompt security configuration",
      "Security-operations tools integration planning workshops",
      "Compliance dashboards, policy-violation alerts and knowledge transfer",
    ],
  },
  {
    sku: "PS-SAF-BASIC",
    name: "Agentic Fabric Basic QuickStart",
    fee: 50000,
    group: "QuickStarts",
    summary: "Takes non-human identity governance from proof of concept to a production-ready baseline.",
    includes: [
      "Architecture and Outpost configuration, up to 6 target integrations",
      "Non-human identity inventory and up to 3 ownership rules",
      "Machine identity certification campaigns, 2 custom policies, credential rotation and token revocation workflows",
      "Detection and response alerting with up to 4 tuned anomaly rules and 2 triage playbooks, admin walkthroughs",
    ],
  },
  {
    sku: "PS-IIQ-AI-SETUP",
    name: "Setup Services for all AI IdentityIQ Modules",
    fee: null,
    group: "Other services",
    summary: "All-in-one base set-up for the three IdentityAI modules. Required when implementing Access Recommendations or Access Modeling.",
    includes: [
      "Production and sandbox tenant set-up and SSO configuration",
      "Access Recommendations and Access Modeling analysis and configuration, up to 10 hour modeling workshop",
      "Health and data quality check, attribute mappings, up to 5 training sessions",
    ],
  },
  {
    sku: "PS-IDN-DAS-SETUP",
    name: "Data Access Security QuickStart",
    fee: null,
    group: "Other services",
    summary: "Configuration and enablement for Data Access Security. Up to 6 weeks, valid for 12 months.",
    includes: ["Basic configuration of Data Access Security and endpoints", "Best-practice use case deployment and interpretation", "Enablement sessions"],
  },
  {
    sku: "PS-SAP-ARM-SETUP",
    name: "Access Risk Management QuickStart",
    fee: null,
    group: "Other services",
    summary: "Initial set-up and enablement of Access Risk Management. Valid for 12 months.",
    includes: ["Set-up and agents, prerequisites and virtual machine guidance", "Up to 3 enablement sessions plus Access Analyzer and reporting overview", "Integration plugin and connectivity tests"],
  },
  {
    sku: "PS-HC-PP",
    name: "IdentityIQ CheckUp",
    fee: null,
    group: "Other services",
    summary: "A 3 to 4 week review of an existing IdentityIQ deployment against best practice. Pricing excludes travel and expenses.",
    includes: ["Pre-flight planning, investigation and analysis", "A CheckUp report of issues and suggested remediation"],
  },
  {
    sku: "PS-HC-IDN2-PP",
    name: "Identity Security Cloud CheckUp",
    fee: null,
    group: "Other services",
    summary: "A 1 to 2 week remote review of an existing Identity Security Cloud deployment. Pricing excludes travel and expenses.",
    includes: ["Project planning and analysis", "A CheckUp report of issues and suggested remediation"],
  },
];
