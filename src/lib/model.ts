export type WriteType = "NA" | "Auto" | "Manual" | "Ticketing";
export type Pace = "fast" | "medium";

export const WRITE_TYPES: { value: WriteType; label: string; help: string }[] = [
  { value: "NA", label: "NA", help: "Not used in any provisioning" },
  { value: "Auto", label: "Auto", help: "OOTB or configured connector that writes back automatically" },
  { value: "Manual", label: "Manual", help: "Creates tasks for admins to complete provisioning manually" },
  { value: "Ticketing", label: "Ticketing", help: "Calls out to an integration (e.g. ServiceNow) to handle provisioning" },
];

export interface AppLine {
  id: string;
  qty: number;
  name: string;
  type: string;
  write: WriteType;
  auth: boolean;
  certs: boolean;
  pwd: boolean;
  lcm: boolean;
  ar: boolean;
  sod: boolean;
  preImpl: boolean;
  prevWS: boolean;
  authSource: boolean;
  /** Authoritative sources only: identity profiles it masters (1 when unset), e.g. staff and contractors. */
  profiles?: number;
  blankLookup?: boolean;
  phase2?: boolean;
  parkedQty?: number;
}

export type RoleKey = "lead" | "pl" | "sa" | "asa" | "imp" | "impo" | "ten";
export const ROLE_KEYS: RoleKey[] = ["lead", "pl", "sa", "asa", "imp"];
export const ROLE_NAMES: Record<RoleKey, string> = {
  lead: "Leadership Oversight",
  pl: "Project Lead",
  sa: "Solution Architect",
  asa: "Additional Architect Hours (large projects)",
  imp: "Implementer",
  impo: "Implementer (offshore)",
  ten: "Third tenant",
};
export const ROLE_SKU: Record<RoleKey, string> = {
  lead: "PS-PROJ LD HR",
  pl: "PS-PROJ LD HR",
  sa: "PS-SOL ARCH HR",
  asa: "PS-SOL ARCH HR",
  imp: "PS-IMP ENG HR",
  impo: "PS-IMP ENG HR",
  ten: "PS-IMP ENG HR",
};

export interface Params {
  pace: Pace | null;
  pmWithClient: number;
  pmNoClient: number;
  pmOverride: number | null;
  leadHours: number;
  testingPct: number;
  overheadPct: number;
  saCount: number;
  impCount: number;
  offshoreImp?: number;
  extraPmWeeks: number;
  daHoursPerWeek: number;
  weekend: boolean;
  onsiteKickoff: boolean;
  paceSaFast: number;
  paceSaMed: number;
  paceImpFast: number;
  paceImpMed: number;
  blended: number;
  migrationRate: number;
  roleRates: Partial<Record<RoleKey, number>>;
  rateLocation: string | null;
  currency: string;
  fxRate: number | null;
  fxDate: string | null;
  skuFx?: { code: string; rate: number; date: string | null } | null;
  ffpUplift: number;
  designWeeks: number;
  designSaHoursPerWeek: number;
  hourlyRate: number | null;
  expensesAmount?: number | null;
}

export interface Contact {
  id: string;
  name: string;
  title: string;
  role: string;
  email: string;
  phone: string;
  notes: string;
}

export interface Customer {
  domain: string;
  lookedUpFor?: string;
  officialName: string;
  description: string;
  address: string;
  phone: string;
  email: string;
  founded: string;
  employees: string;
  linkedin: string;
  country: string;
  addressGuessed: boolean;
  foundEmails: string[];
  sources: string[];
  fetchedAt: string | null;
  status: "idle" | "fetching" | "found" | "partial" | "none" | "error";
}

export type TrackKey = "plan" | "build" | "test" | "live" | "support";
export interface TimelineEdit {
  start?: number;
  weeks?: number;
  label?: string;
  track?: TrackKey;
  hidden?: boolean;
}
export interface CustomBar {
  id: string;
  label: string;
  track: TrackKey;
  start: number;
  weeks: number;
}
export interface TimelineEdits {
  items: Record<string, TimelineEdit>;
  custom: CustomBar[];
}

export interface WhatIfBaseline {
  price: number;
  apps: { id: string; qty: number; phase2: boolean; parkedQty: number | null }[];
  skus: Record<string, number>;
  parkedSkus: Record<string, number>;
  phase2Skus: string[];
  offshoreImp: number | null;
  roleRates: Partial<Record<RoleKey, number>>;
}

export interface Handover {
  oppId: string;
  manager: string;
  closedOn: string;
  closedWon: boolean;
}

export interface RaisedRequest {
  key: string;
  id: string;
  at: string;
}

/** What has already been created in Certinia for this scope, so a second run carries on instead of duplicating. */
export interface CertiniaPlan {
  oppId: string;
  oppName: string;
  accountId: string;
  projectId: string;
  projectName: string;
  tasks: Record<string, string>;
  requests: Record<string, string>;
  at: string;
}

export interface ResourceRequests {
  oppId: string;
  oppName: string;
  raised: RaisedRequest[];
}

export type PartnerRole = "pm" | "arch" | "imp" | "other";

export interface Partner {
  on: boolean;
  roles: PartnerRole[];
  margin: number;
}

export interface Project {
  phase2Skus?: string[];
  parkedSkus?: Record<string, number>;
  whatIfBaseline?: WhatIfBaseline | null;
  skus?: Record<string, number>;
  customSkus?: import("../data/pricebook").Sku[];
  customConnectors?: import("../data/connectors").Connector[];
  timelineEdits?: TimelineEdits;
  appDefaults?: Partial<AppLine>;
  title: string;
  logo: string | null;
  logoAuto?: string;
  logoCheck?: import("./logoverify").LogoCheck | null;
  brandColor: string | null;
  customerName: string;
  projectName: string;
  preparedBy: string;
  legacySystem: string;
  startDate?: string;
  extraAssumptions: string;
  migration: boolean | null;
  clientPm: boolean | null;
  thirdTenant?: boolean | null;
  authSourceName?: string | null;
  partner?: Partner | null;
  handover?: Handover | null;
  resourceRequests?: ResourceRequests | null;
  certiniaPlan?: CertiniaPlan | null;
  assumptionReasons?: Record<string, string>;
  ackFlags?: string[];
  apps: AppLine[];
  inputs: Record<number, number | null>;
  overrides: Record<number, number>;
  hourOverrides?: Record<number, number>;
  includeFixedPrice?: boolean;
  contingency: number | null;
  paramNotes: string;
  customer: Customer;
  contacts: Contact[];
  region?: string | null;
  assumeDefaults?: boolean;
  fromWorksheet?: boolean;
  params: Params;
}

export interface Gap {
  id: string;
  step: "start" | "apps" | "refine" | "pricebook";
  text: string;
}

export interface Assumption {
  id: string;
  text: string;
}

export interface AdjustItem {
  id: string;
  text: string;
  /** Current value of the control, or null when the line cannot be changed here. */
  value: number | null;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  /** The recommended value, so a change from it can be flagged and explained. */
  base?: number | null;
  /** Part of the value that comes from elsewhere (for example extra identity profiles) and is not editable here. */
  offset?: number;
  changed?: boolean;
}

export interface Warning {
  id: string;
  level: "warn" | "info";
  text: string;
}

export interface LineResult {
  row: number;
  e: number;
  h: number;
  i: number;
  auto: boolean;
  overridden: boolean;
  baseH?: number;
  hEdited?: boolean;
}

export interface RoleResult {
  key: RoleKey;
  name: string;
  sku: string;
  count: number | string;
  perWeek: number;
  weeks: number;
  hours: number;
  rate: number;
  cost: number;
  implementerHours?: number;
}

export interface Estimate {
  ready: boolean;
  gaps: Gap[];
  assumptions: Assumption[];
  adjustable: AdjustItem[];
  warnings: Warning[];
  lines: Record<number, LineResult>;
  implHours: number;
  techHours: number;
  testingHours: number;
  overheadHours: number;
  hoursPerWeek: number;
  weeks: number;
  roles: RoleResult[];
  weekendCost: number;
  skuLines: { sku: string; name: string; qty: number; fee: number; cost: number; summary: string }[];
  skuCost: number;
  totalHours: number;
  totalCost: number;
  perDay: number;
  currency: string;
  uatHours: number;
  deployHours: number;
  components: { label: string; hours: number; weeks: number | null }[];
  features: { label: string; requirements: number; solution: number; config: number; unitTest: number; hours: number; weeks: number }[];
  sourcesSummary: { label: string; count: number; avgHours: number }[];
  expenses: number;
  otherExpenses: number;
  ffp: { uplift: number; weeks: number; pmHours: number; hours: number; baseRate: number; upliftRate: number; dailyRate: number; cost: number };
  phase0: { score: number; hours: number | "NA"; advisory: string };
  licensed: string[];
  vaMaybe: string[];
}
