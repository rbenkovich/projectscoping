import type { Project } from "./model";

const KEY = "scoping-studio:versions:v1";
export const MAX_VERSIONS = 25;

export interface Version {
  id: string;
  n: number;
  savedAt: number;
  note: string;
  auto?: boolean;
  author?: string;
  published?: { at: number; by: string };
  comments?: VersionComment[];
  project: Project;
}

export interface VersionComment {
  id: string;
  by: string;
  at: number;
  text: string;
}

const AUTHOR_KEY = "scoping-studio:author";

export function getAuthor(): string {
  try {
    return (typeof localStorage === "undefined" ? "" : localStorage.getItem(AUTHOR_KEY)) || "";
  } catch {
    return "";
  }
}

export function setAuthor(name: string) {
  try {
    localStorage.setItem(AUTHOR_KEY, name.trim());
  } catch {
    /* storage unavailable */
  }
}

export const authorOrDefault = () => getAuthor() || "You";

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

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
  const { logo: _logo, logoAuto: _auto, logoCheck: _check, ...rest } = p;
  const { lookedUpFor: _looked, ...customer } = p.customer;
  return structuredClone({ ...rest, logo: null, logoCheck: null, customer: { ...customer, status: p.customer.status === "fetching" ? "idle" : p.customer.status } }) as Project;
}

export const sameSnapshot = (a: Project, b: Project) => JSON.stringify(snapshotOf(a)) === JSON.stringify(snapshotOf(b));

export function listVersions(scopeId: string): Version[] {
  return (read()[scopeId] ?? []).slice().sort((a, b) => b.n - a.n);
}

export function saveVersion(scopeId: string, project: Project, opts: { note?: string; auto?: boolean; author?: string } = {}): { version: Version; created: boolean; stored: boolean } {
  const store = read();
  const list = (store[scopeId] ?? []).slice().sort((a, b) => b.n - a.n);
  if (list[0] && sameSnapshot(list[0].project, project)) return { version: list[0], created: false, stored: true };
  const version: Version = {
    id: Math.random().toString(36).slice(2, 10),
    n: (list[0]?.n ?? 0) + 1,
    savedAt: Date.now(),
    note: opts.note?.trim() ?? "",
    ...(opts.auto ? { auto: true } : {}),
    author: opts.author ?? authorOrDefault(),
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

function patchVersion(scopeId: string, id: string, fn: (v: Version) => Version) {
  const store = read();
  if (!store[scopeId]) return;
  store[scopeId] = store[scopeId].map((v) => (v.id === id ? fn(v) : v));
  write(store);
}

export function addVersionComment(scopeId: string, id: string, text: string, by = authorOrDefault()) {
  const t = text.trim();
  if (!t) return;
  patchVersion(scopeId, id, (v) => ({ ...v, comments: [...(v.comments ?? []), { id: Math.random().toString(36).slice(2, 10), by, at: Date.now(), text: t }] }));
}

/** Marks one version as the final one sent to the customer. Only one version is published at a time. */
export function publishVersion(scopeId: string, id: string, by = authorOrDefault()) {
  const store = read();
  if (!store[scopeId]) return;
  store[scopeId] = store[scopeId].map((v) => {
    if (v.id === id) return { ...v, published: { at: Date.now(), by } };
    const { published: _p, ...rest } = v;
    return rest;
  });
  write(store);
}

export const publishedOf = (versions: Version[]) => versions.find((v) => v.published);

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
  const restored = structuredClone(version.project);
  return {
    ...restored,
    logo: current.logo,
    logoAuto: current.logoAuto,
    logoCheck: current.logoCheck,
    customer: { ...restored.customer, lookedUpFor: current.customer.lookedUpFor },
    brandColor: current.brandColor ?? version.project.brandColor,
  };
}
