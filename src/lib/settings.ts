import { useSyncExternalStore } from "react";
import { COUNTRY_BY_CODE, DEFAULT_COUNTRY, countryParams, rateCardFor } from "../data/countries";
import { DEFAULT_CONTINGENCY, newProject } from "./defaults";
import type { Pace, Project } from "./model";

const KEY = "scoping-studio:settings:v1";

export interface Settings {
  preparedBy: string;
  country: string;
  pace: Pace | null;
  contingencyPct: number;
  sfLoginUrl: string;
  sfClientId: string;
}

export const DEFAULT_SETTINGS: Settings = {
  preparedBy: "",
  country: DEFAULT_COUNTRY,
  pace: "medium",
  contingencyPct: Math.round(DEFAULT_CONTINGENCY * 100),
  sfLoginUrl: "https://login.salesforce.com",
  sfClientId: "",
};

function load(): Settings {
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const v = JSON.parse(raw) as Partial<Settings>;
    return {
      preparedBy: typeof v.preparedBy === "string" ? v.preparedBy : "",
      country: v.country && COUNTRY_BY_CODE[v.country] ? v.country : DEFAULT_COUNTRY,
      pace: v.pace === "fast" ? "fast" : "medium",
      contingencyPct: typeof v.contingencyPct === "number" && v.contingencyPct >= 0 ? v.contingencyPct : DEFAULT_SETTINGS.contingencyPct,
      sfLoginUrl: typeof v.sfLoginUrl === "string" && v.sfLoginUrl.trim() ? v.sfLoginUrl : DEFAULT_SETTINGS.sfLoginUrl,
      sfClientId: typeof v.sfClientId === "string" ? v.sfClientId : "",
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

let current = load();
const subs = new Set<() => void>();

export const getSettings = () => current;
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};
export const useSettings = () => useSyncExternalStore(subscribe, getSettings);

export function saveSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* storage unavailable: settings last for this session */
  }
  subs.forEach((f) => f());
}

export function resetSettings() {
  saveSettings({ ...DEFAULT_SETTINGS });
}

/** A blank scope that starts from the user's general settings. */
export function newScopeProject(s: Settings = current): Project {
  const p = newProject();
  const country = COUNTRY_BY_CODE[s.country] ? s.country : DEFAULT_COUNTRY;
  return {
    ...p,
    preparedBy: s.preparedBy,
    region: country,
    contingency: s.contingencyPct / 100,
    params: { ...p.params, ...countryParams(country), rateLocation: rateCardFor(country), pace: s.pace ?? "medium" },
  };
}
