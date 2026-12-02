import { useSyncExternalStore } from "react";
import { SKUS, type Sku } from "../data/pricebook";

const KEY = "scoping-studio:pricebook:v1";

interface Store {
  fees: Record<string, number | null>;
  custom: Sku[];
}

function load(): Store {
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
    if (!raw) return { fees: {}, custom: [] };
    const v = JSON.parse(raw) as Store;
    return { fees: v.fees ?? {}, custom: Array.isArray(v.custom) ? v.custom : [] };
  } catch {
    return { fees: {}, custom: [] };
  }
}

let store = load();
let list: Sku[] = [];
let version = 0;
const subs = new Set<() => void>();
export const SKU_MAP = new Map<string, Sku>();

function rebuild() {
  list = [
    ...SKUS.map((s) => (s.sku in store.fees ? { ...s, fee: store.fees[s.sku], edited: store.fees[s.sku] !== s.fee } : s)),
    ...store.custom.map((c) => ({ ...c, custom: true, group: "Other services" as const })),
  ];
  SKU_MAP.clear();
  list.forEach((s) => SKU_MAP.set(s.sku, s));
  version += 1;
}

function commit() {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    /* storage unavailable: changes last for this session */
  }
  rebuild();
  subs.forEach((f) => f());
}

rebuild();

export const getPricebook = () => list;
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};
export const usePricebook = () => useSyncExternalStore(subscribe, getPricebook);
export const usePricebookVersion = () => useSyncExternalStore(subscribe, () => version);

export function setFee(sku: string, fee: number | null) {
  const custom = store.custom.findIndex((c) => c.sku === sku);
  if (custom >= 0) {
    store = { ...store, custom: store.custom.map((c, i) => (i === custom ? { ...c, fee } : c)) };
    return commit();
  }
  const base = SKUS.find((s) => s.sku === sku);
  if (!base) return;
  const fees = { ...store.fees };
  if (fee === base.fee) delete fees[sku];
  else fees[sku] = fee;
  store = { ...store, fees };
  commit();
}

export function addCustomSku(s: { sku: string; name: string; fee: number | null }): string | null {
  const sku = s.sku.trim();
  if (!sku) return "Enter a SKU code.";
  if (!s.name.trim()) return "Enter a description.";
  if (SKU_MAP.has(sku)) return "That SKU already exists.";
  store = { ...store, custom: [...store.custom, { sku, name: s.name.trim(), fee: s.fee, group: "Other services", summary: "", includes: [], custom: true }] };
  commit();
  return null;
}

export function deleteCustomSku(sku: string) {
  store = { ...store, custom: store.custom.filter((c) => c.sku !== sku) };
  commit();
}

export function resetFees() {
  store = { ...store, fees: {} };
  commit();
}

export const hasFeeEdits = () => Object.keys(store.fees).length > 0;

export function customSkus(): Sku[] {
  return store.custom.map((c) => ({ ...c, custom: true }));
}

export function mergeSharedSkus(shared: Sku[] | undefined): number {
  if (!Array.isArray(shared)) return 0;
  const fresh = shared.filter((c) => c && typeof c.sku === "string" && c.sku.trim() && !SKU_MAP.has(c.sku));
  if (!fresh.length) return 0;
  store = { ...store, custom: [...store.custom, ...fresh.map(({ custom: _c, edited: _e, ...rest }) => rest as Sku)] };
  commit();
  return fresh.length;
}

export function _resetPricebookForTests() {
  store = { fees: {}, custom: [] };
  rebuild();
}
