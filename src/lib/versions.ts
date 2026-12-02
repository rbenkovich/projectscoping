import type { Project } from "./model";

const KEY = "scoping-studio:versions:v1";
export const MAX_VERSIONS = 25;

export interface Version {
  id: string;
  n: number;
  savedAt: number;
  note: string;
  auto?: boolean;
  project: Project;
}

type Store = Record<string, Version[]>;

function read(): Store {
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Store) : {};
  } catch {
    return {};
  }
}

function write(store: Store): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

/** The part of a scope a version keeps. The logo is large and tied to the customer, so it is left out and the current one is kept on restore. */
export function snapshotOf(p: Project): Project {
  const { logo: _logo, logoAuto: _auto, ...rest } = p;
  return structuredClone({ ...rest, logo: null, customer: { ...p.customer, status: p.customer.status === "fetching" ? "idle" : p.customer.status } }) as Project;
}

export const sameSnapshot = (a: Project, b: Project) => JSON.stringify(snapshotOf(a)) === JSON.stringify(snapshotOf(b));

export function listVersions(scopeId: string): Version[] {
  return (read()[scopeId] ?? []).slice().sort((a, b) => b.n - a.n);
}

export function saveVersion(scopeId: string, project: Project, opts: { note?: string; auto?: boolean } = {}): { version: Version; created: boolean; stored: boolean } {
  const store = read();
  const list = (store[scopeId] ?? []).slice().sort((a, b) => b.n - a.n);
  if (list[0] && sameSnapshot(list[0].project, project)) return { version: list[0], created: false, stored: true };
  const version: Version = {
    id: Math.random().toString(36).slice(2, 10),
    n: (list[0]?.n ?? 0) + 1,
    savedAt: Date.now(),
    note: opts.note?.trim() ?? "",
    ...(opts.auto ? { auto: true } : {}),
    project: snapshotOf(project),
  };
  let next = [version, ...list].slice(0, MAX_VERSIONS);
  let stored = write({ ...store, [scopeId]: next });
  while (!stored && next.length > 1) {
    next = next.slice(0, -1);
    stored = write({ ...store, [scopeId]: next });
  }
  return { version, created: true, stored };
}

export function renameVersion(scopeId: string, id: string, note: string) {
  const store = read();
  if (!store[scopeId]) return;
  store[scopeId] = store[scopeId].map((v) => (v.id === id ? { ...v, note: note.trim() } : v));
  write(store);
}

export function deleteVersion(scopeId: string, id: string) {
  const store = read();
  if (!store[scopeId]) return;
  store[scopeId] = store[scopeId].filter((v) => v.id !== id);
  write(store);
}

export function removeScopeVersions(scopeId: string) {
  const store = read();
  if (!(scopeId in store)) return;
  delete store[scopeId];
  write(store);
}

/** A saved version applied to the current scope, keeping the customer's logo and colour. */
export function restoreProject(version: Version, current: Project): Project {
  return { ...structuredClone(version.project), logo: current.logo, logoAuto: current.logoAuto, brandColor: current.brandColor ?? version.project.brandColor };
}
