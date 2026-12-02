import { useSyncExternalStore } from "react";
import { CONNECTORS as BUILTIN, type Connector } from "../data/connectors";

const KEY = "scoping-studio:connectors:v1";

type Fields = Omit<Connector, "name" | "custom" | "edited">;
interface Store {
  edits: Record<string, Partial<Fields>>;
  added: Connector[];
}

const FIELDS: (keyof Fields)[] = ["s", "p", "c", "w", "l", "a", "lic", "va", "mig"];

function load(): Store {
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
    if (!raw) return { edits: {}, added: [] };
    const v = JSON.parse(raw) as Store;
    return { edits: v.edits ?? {}, added: Array.isArray(v.added) ? v.added : [] };
  } catch {
    return { edits: {}, added: [] };
  }
}

let store = load();
let list: Connector[] = [];
let version = 0;
const subs = new Set<() => void>();

export const CONNECTOR_MAP = new Map<string, Connector>();

function rebuild() {
  list = [
    ...BUILTIN.map((b) => {
      const e = store.edits[b.name];
      return e ? { ...b, ...e, edited: true } : b;
    }),
    ...store.added.map((c) => ({ ...c, custom: true })),
  ];
  CONNECTOR_MAP.clear();
  list.forEach((c) => CONNECTOR_MAP.set(c.name, c));
  version += 1;
}

function commit() {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    /* storage unavailable: edits last for this session */
  }
  rebuild();
  subs.forEach((f) => f());
}

rebuild();

export const getConnectors = () => list;
export const connectorVersion = () => version;
export const subscribeConnectors = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};

export const useConnectors = () => useSyncExternalStore(subscribeConnectors, getConnectors);
export const useConnectorVersion = () => useSyncExternalStore(subscribeConnectors, connectorVersion);

export function updateConnector(name: string, patch: Partial<Fields>) {
  const custom = store.added.findIndex((c) => c.name === name);
  if (custom >= 0) {
    store = { ...store, added: store.added.map((c, i) => (i === custom ? { ...c, ...patch } : c)) };
    return commit();
  }
  const base = BUILTIN.find((b) => b.name === name);
  if (!base) return;
  const next = { ...store.edits[name], ...patch };
  FIELDS.forEach((k) => {
    if (next[k] === base[k]) delete next[k];
  });
  const edits = { ...store.edits };
  if (Object.keys(next).length) edits[name] = next;
  else delete edits[name];
  store = { ...store, edits };
  commit();
}

export function nameTaken(name: string) {
  const n = name.trim().toLowerCase();
  return list.some((c) => c.name.toLowerCase() === n);
}

export function addConnector(c: Connector): string | null {
  const name = c.name.trim();
  if (!name) return "Give the connector a name.";
  if (nameTaken(name)) return "A connector with that name already exists.";
  const { custom: _c, edited: _e, ...rest } = c;
  store = { ...store, added: [...store.added, { ...rest, name }] };
  commit();
  return null;
}

export function deleteConnector(name: string) {
  store = { ...store, added: store.added.filter((c) => c.name !== name) };
  commit();
}

export function resetConnector(name: string) {
  const edits = { ...store.edits };
  delete edits[name];
  store = { ...store, edits };
  commit();
}

export function resetAllEdits() {
  store = { ...store, edits: {} };
  commit();
}

export const hasEdits = () => Object.keys(store.edits).length > 0;

export function customConnectors(): Connector[] {
  return store.added.map((c) => ({ ...c, custom: true }));
}

export function mergeSharedConnectors(shared: Connector[] | undefined): number {
  if (!Array.isArray(shared)) return 0;
  const fresh = shared.filter((c) => c && typeof c.name === "string" && c.name.trim() && !nameTaken(c.name));
  if (!fresh.length) return 0;
  store = { ...store, added: [...store.added, ...fresh.map(({ custom: _c, edited: _e, ...rest }) => rest)] };
  commit();
  return fresh.length;
}

export function _resetStoreForTests() {
  store = { edits: {}, added: [] };
  rebuild();
}
