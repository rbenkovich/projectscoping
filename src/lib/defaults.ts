import type { AppLine, Params, Project } from "./model";

export const DEFAULT_PARAMS: Params = {
  pace: null,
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
  ffpUplift: 35,
  designWeeks: 0,
  designSaHoursPerWeek: 15,
  hourlyRate: null,
};

export const DEFAULT_CONTINGENCY = 0.2;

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

export function newProject(): Project {
  return {
    title: "",
    website: "",
    logo: null,
    brandColor: null,
    customerName: "",
    projectName: "",
    preparedBy: "",
    legacySystem: "",
    extraAssumptions: "",
    migration: null,
    clientPm: null,
    apps: [],
    inputs: {},
    overrides: {},
    contingency: DEFAULT_CONTINGENCY,
    paramNotes: "",
    params: structuredClone(DEFAULT_PARAMS),
  };
}
