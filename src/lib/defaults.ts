import { COUNTRY_BY_CODE, DEFAULT_COUNTRY, rateCardFor } from "../data/countries";
import type { AppLine, Params, Project } from "./model";

export const DEFAULT_PARAMS: Params = {
  pace: "medium",
  pmWithClient: 10,
  pmNoClient: 20,
  pmOverride: null,
  leadHours: 3,
  testingPct: 10,
  overheadPct: 5,
  saCount: 1,
  impCount: 1,
  extraPmWeeks: 0,
  daHoursPerWeek: 2,
  weekend: false,
  onsiteKickoff: false,
  paceSaFast: 15,
  paceSaMed: 10,
  paceImpFast: 30,
  paceImpMed: 20,
  blended: 300,
  migrationRate: 225,
  roleRates: {},
  rateLocation: null,
  currency: "USD",
  fxRate: null,
  fxDate: null,
  ffpUplift: 30,
  designWeeks: 0,
  designSaHoursPerWeek: 15,
  hourlyRate: null,
};

const AUTH_SOURCE_ID = "auth-source";

export const DEFAULT_CONTINGENCY = 0.2;

export interface AssumedLine {
  qty: number;
  trigger: number | null;
  label: string;
  basis: string;
}

export const ASSUMED_LINES: Record<number, AssumedLine> = {
  53: { qty: 2, trigger: 52, label: "Lifecycle events", basis: "simple joiner and leaver for one identity type" },
  54: { qty: 1, trigger: 52, label: "Identity attribute mapping sets", basis: "worksheet default" },
  59: { qty: 4, trigger: 52, label: "Birthright roles", basis: "recommended 4, to teach the customer to fish" },
  62: { qty: 5, trigger: 61, label: "Requestable items (apps and roles)", basis: "recommended 5, to teach the customer to fish" },
  63: { qty: 1, trigger: 61, label: "Access request workshops", basis: "worksheet assumption of 1 two-hour workshop" },
  49: { qty: 1, trigger: 48, label: "Certification configurations", basis: "one configuration covers two campaigns" },
  50: { qty: 0, trigger: 48, label: "Data visibility and uncorrelated accounts session", basis: "not included" },
  44: { qty: 0, trigger: 39, label: "Password synchronization sources", basis: "not included" },
  45: { qty: 0, trigger: 39, label: "Password Interceptor configuration", basis: "not included" },
  46: { qty: 0, trigger: 39, label: "Desktop Password Reset (DPR) configuration", basis: "not included" },
  66: { qty: 1, trigger: 65, label: "Detective SOD policy types", basis: "one policy type" },
  67: { qty: 0, trigger: 65, label: "Preventive SOD policy types", basis: "not included" },
  87: { qty: 1, trigger: null, label: "Soft go-live support", basis: "worksheet default of 3 days" },
  88: { qty: 1, trigger: null, label: "Go-live releases", basis: "worksheet default" },
  89: { qty: 1, trigger: null, label: "Post go-live support / hypercare", basis: "5 days" },
};

export const uid = () => Math.random().toString(36).slice(2, 10);

export function newApp(p: Partial<AppLine> = {}): AppLine {
  return {
    id: uid(),
    qty: 1,
    name: "",
    type: "",
    write: "NA",
    auth: false,
    certs: false,
    pwd: false,
    lcm: false,
    ar: false,
    sod: false,
    preImpl: false,
    prevWS: false,
    authSource: false,
    ...p,
  };
}

export function newCustomer() {
  return {
    domain: "",
    officialName: "",
    description: "",
    address: "",
    phone: "",
    email: "",
    founded: "",
    employees: "",
    linkedin: "",
    country: "",
    addressGuessed: false,
    foundEmails: [] as string[],
    sources: [] as string[],
    fetchedAt: null as string | null,
    status: "idle" as const,
  };
}

export function newProject(): Project {
  return {
    title: "",
    logo: null,
    brandColor: null,
    customerName: "",
    projectName: "",
    preparedBy: "",
    legacySystem: "",
    extraAssumptions: "",
    migration: false,
    clientPm: true,
    apps: [],
    inputs: {},
    overrides: {},
    contingency: DEFAULT_CONTINGENCY,
    paramNotes: "",
    region: DEFAULT_COUNTRY,
    customer: newCustomer(),
    contacts: [],
    assumeDefaults: true,
    params: { ...structuredClone(DEFAULT_PARAMS), rateLocation: rateCardFor(DEFAULT_COUNTRY), currency: COUNTRY_BY_CODE[DEFAULT_COUNTRY].currency },
  };
}

/** The chosen authentication source as a document line, or null. It adds fixed hours, not connector hours. */
/** The one authentication source chosen for the project. Application lines never count as one. */
export const isAuthSourceLine = (a: AppLine) => a.id === AUTH_SOURCE_ID;

export function authSourceLine(p: Project): AppLine | null {
  const name = p.authSourceName?.trim();
  return name ? newApp({ id: AUTH_SOURCE_ID, qty: 1, name, type: name, authSource: true, write: "NA" }) : null;
}
