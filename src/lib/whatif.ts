import { calculate } from "./engine";
import { SKU_MAP } from "./pricebook";
import type { AppLine, Estimate, Project, RoleKey, WhatIfBaseline } from "./model";

export const effectiveRate = (e: Estimate) => (e.perDay > 0 ? e.perDay / 8 : 0);

export interface PlanOptions {
  defer: boolean;
  offshore: boolean;
  offshoreRatePct: number;
  cut: boolean;
  floorPct: number;
}

export const DEFAULT_PLAN_OPTIONS: PlanOptions = { defer: true, offshore: true, offshoreRatePct: 60, cut: true, floorPct: 10 };

export interface Plan {
  project: Project;
  est: Estimate;
  deferred: string[];
  offshore: number;
  cutPct: number;
  reached: boolean;
  changed: boolean;
}

export interface Candidate {
  kind: "app" | "sku";
  id: string;
  label: string;
  type: string;
  tagged: boolean;
  deferred: boolean;
  saving: number;
}

export function floorRate(base: Estimate, floorPct: number) {
  return effectiveRate(base) * (1 - Math.max(0, floorPct) / 100);
}

const appLabel = (a: AppLine, i: number) => a.name.trim() || a.type || `Application ${i + 1}`;

function deferApp(p: Project, id: string): Project {
  return { ...p, apps: p.apps.map((a) => (a.id === id ? { ...a, parkedQty: a.qty, qty: 0 } : a)) };
}

function deferSku(p: Project, sku: string): Project {
  const qty = p.skus?.[sku] ?? 0;
  return { ...p, skus: { ...p.skus, [sku]: 0 }, parkedSkus: { ...p.parkedSkus, [sku]: qty } };
}

export function candidates(project: Project, est: Estimate): Candidate[] {
  const out: Candidate[] = [];
  const saved = (q: Project) => Math.max(0, est.totalCost - calculate(q).totalCost);
  project.apps.forEach((a, i) => {
    if (a.auth) return;
    const deferred = a.qty === 0 && (a.parkedQty ?? 0) > 0;
    if (a.qty <= 0 && !deferred) return;
    out.push({ kind: "app", id: a.id, label: appLabel(a, i), type: "Application", tagged: !!a.phase2, deferred, saving: deferred ? 0 : saved(deferApp(project, a.id)) });
  });
  const tags = new Set(project.phase2Skus ?? []);
  const names = new Map(est.skuLines.map((l) => [l.sku, l.name]));
  const keys = new Set([...Object.keys(project.skus ?? {}), ...Object.keys(project.parkedSkus ?? {})]);
  keys.forEach((sku) => {
    const qty = project.skus?.[sku] ?? 0;
    const parked = project.parkedSkus?.[sku] ?? 0;
    if (qty <= 0 && parked <= 0) return;
    out.push({ kind: "sku", id: sku, label: names.get(sku) ?? sku, type: "Package", tagged: tags.has(sku), deferred: qty === 0 && parked > 0, saving: qty > 0 ? saved(deferSku(project, sku)) : 0 });
  });
  return out;
}

export function buildPlan(project: Project, target: number, opts: PlanOptions): Plan {
  const start = calculate(project);
  const floor = floorRate(start, opts.floorPct);
  let p = project;
  let e = start;
  const deferred: string[] = [];
  const done = () => e.totalCost <= target + 0.5;

  if (opts.defer) {
    // Everything tagged as Phase 2 moves out of the plan, whatever the target; the other levers only close any remaining gap.
    for (const c of candidates(project, start).filter((x) => x.tagged && !x.deferred)) {
      p = c.kind === "app" ? deferApp(p, c.id) : deferSku(p, c.id);
      deferred.push(c.label);
    }
    if (deferred.length > 0) e = calculate(p);
  }

  let offshore = Math.max(0, Math.floor(p.params.offshoreImp ?? 0));
  if (opts.offshore && !done() && p.params.impCount >= 2) {
    const onRate = calculate(p).roles.find((r) => r.key === "imp")?.rate ?? 0;
    const rate = Math.round((onRate * opts.offshoreRatePct) / 100);
    for (let n = offshore + 1; n <= p.params.impCount - 1; n++) {
      const q: Project = { ...p, params: { ...p.params, offshoreImp: n, roleRates: { ...p.params.roleRates, impo: rate } } };
      const eq = calculate(q);
      if (effectiveRate(eq) < floor) break;
      p = q;
      e = eq;
      offshore = n;
      if (done()) break;
    }
  }

  let cutPct = 0;
  if (opts.cut && !done()) {
    const withCut = (c: number): Project => {
      const rr: Partial<Record<RoleKey, number>> = { ...p.params.roleRates };
      calculate(p).roles.forEach((r) => {
        if (r.rate > 0) rr[r.key] = Math.round(r.rate * (1 - c));
      });
      return { ...p, params: { ...p.params, roleRates: rr } };
    };
    const maxC = Math.max(0, opts.floorPct) / 100;
    let hi = 0;
    for (let lo = 0, top = maxC, i = 0; i < 24; i++) {
      const mid = (lo + top) / 2;
      if (effectiveRate(calculate(withCut(mid))) >= floor) { hi = mid; lo = mid; } else top = mid;
    }
    let lo = 0;
    let top = hi;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + top) / 2;
      if (calculate(withCut(mid)).totalCost <= target) top = mid; else lo = mid;
    }
    const c = calculate(withCut(top)).totalCost <= target ? top : hi;
    if (c > 0.0005) {
      p = withCut(c);
      e = calculate(p);
      cutPct = Math.round(c * 1000) / 10;
    }
  }

  const changed = deferred.length > 0 || offshore !== Math.max(0, Math.floor(project.params.offshoreImp ?? 0)) || cutPct > 0;
  return { project: p, est: e, deferred, offshore, cutPct, reached: done(), changed };
}

export function lowestPrice(project: Project, opts: PlanOptions): number {
  return Math.floor(buildPlan(project, 0, opts).est.totalCost);
}

type SimFields = Pick<WhatIfBaseline, "skus" | "parkedSkus" | "phase2Skus" | "offshoreImp" | "roleRates"> & { apps: WhatIfBaseline["apps"] };

function simFields(p: Project): SimFields {
  return {
    apps: p.apps.map((a) => ({ id: a.id, qty: a.qty, phase2: !!a.phase2, parkedQty: a.parkedQty ?? null })),
    skus: { ...(p.skus ?? {}) },
    parkedSkus: { ...(p.parkedSkus ?? {}) },
    phase2Skus: [...(p.phase2Skus ?? [])],
    offshoreImp: p.params.offshoreImp ?? null,
    roleRates: { ...p.params.roleRates },
  };
}

export function snapshotWhatIf(p: Project): WhatIfBaseline {
  return { price: calculate(p).totalCost, ...simFields(p) };
}

export function whatIfChanged(a: Project, b: Project | WhatIfBaseline): boolean {
  const left = simFields(a);
  const right = "params" in b ? simFields(b) : { apps: b.apps, skus: b.skus, parkedSkus: b.parkedSkus, phase2Skus: b.phase2Skus, offshoreImp: b.offshoreImp, roleRates: b.roleRates };
  const norm = (f: SimFields) => JSON.stringify({ ...f, skus: sorted(f.skus), parkedSkus: sorted(f.parkedSkus), phase2Skus: [...f.phase2Skus].sort(), roleRates: sorted(f.roleRates) });
  return norm(left) !== norm(right);
}

function sorted<T extends object>(o: T): [string, unknown][] {
  return Object.entries(o).sort(([x], [y]) => (x < y ? -1 : 1));
}

export function applySimFields(p: Project, f: SimFields): Project {
  const byId = new Map(f.apps.map((a) => [a.id, a]));
  return {
    ...p,
    apps: p.apps.map((a) => {
      const s = byId.get(a.id);
      if (!s) return a;
      const { parkedQty: _pq, phase2: _p2, ...rest } = a;
      return { ...rest, qty: s.qty, ...(s.phase2 ? { phase2: true } : {}), ...(s.parkedQty !== null ? { parkedQty: s.parkedQty } : {}) };
    }),
    skus: { ...f.skus },
    parkedSkus: { ...f.parkedSkus },
    phase2Skus: [...f.phase2Skus],
    params: { ...p.params, offshoreImp: f.offshoreImp ?? undefined, roleRates: { ...f.roleRates } },
  };
}

export function captureSim(p: Project): SimFields {
  return simFields(p);
}

/** Changes made by the simulator. Takes the original snapshot once, before the first change. */
export function changeWhatIf(p: Project, mutate: (p: Project) => Project): Project {
  const next = mutate(p);
  if (!whatIfChanged(next, p)) return next;
  return { ...next, whatIfBaseline: p.whatIfBaseline ?? snapshotWhatIf(p) };
}

export function resetWhatIf(p: Project): Project {
  const b = p.whatIfBaseline;
  if (!b) return p;
  return { ...applySimFields(p, b), whatIfBaseline: null };
}

export function hasWhatIfChanges(p: Project): boolean {
  return !!p.whatIfBaseline && whatIfChanged(p, p.whatIfBaseline);
}

/** Items the simulator moved out of the plan, by name. Works from the scope alone so every document can use it. */
export function deferredItems(p: Project): { apps: string[]; packages: string[] } {
  const apps = p.apps.flatMap((a, i) => (a.qty === 0 && (a.parkedQty ?? 0) > 0 ? [`${appLabel(a, i)}${(a.parkedQty ?? 1) > 1 ? ` (x${a.parkedQty})` : ""}`] : []));
  const packages = Object.entries(p.parkedSkus ?? {}).flatMap(([sku, qty]) => ((p.skus?.[sku] ?? 0) === 0 && qty > 0 ? [SKU_MAP.get(sku)?.name ?? sku] : []));
  return { apps, packages };
}

export const deferredNames = (p: Project) => {
  const d = deferredItems(p);
  return [...d.apps, ...d.packages];
};

export interface WhatIfReport {
  originalPrice: number;
  price: number;
  originalHours: number;
  hours: number;
  originalWeeks: number;
  weeks: number;
  deferred: string[];
  offshore: number;
  offshoreRate: number | null;
  onshoreRate: number | null;
  rateCutPct: number;
}

/** What the simulator changed compared with the scope as it was before the first change, or null when nothing changed. */
export function whatIfReport(p: Project, e: Estimate): WhatIfReport | null {
  if (!hasWhatIfChanges(p)) return null;
  const orig = calculate(resetWhatIf(p));
  const rateOf = (est: Estimate, key: RoleKey) => est.roles.find((r) => r.key === key)?.rate ?? 0;
  const keys = e.roles.map((r) => r.key).filter((k) => rateOf(orig, k) > 0);
  const cut = keys.length ? Math.max(...keys.map((k) => 1 - rateOf(e, k) / rateOf(orig, k))) : 0;
  const offshore = Math.max(0, Math.floor(p.params.offshoreImp ?? 0));
  const imp = e.roles.find((r) => r.key === "imp");
  const impo = e.roles.find((r) => r.key === "impo");
  return {
    originalPrice: orig.totalCost,
    price: e.totalCost,
    originalHours: orig.totalHours,
    hours: e.totalHours,
    originalWeeks: orig.weeks,
    weeks: e.weeks,
    deferred: deferredNames(p),
    offshore,
    offshoreRate: impo?.rate ?? null,
    onshoreRate: imp?.rate ?? null,
    rateCutPct: cut > 0.0005 ? Math.round(cut * 1000) / 10 : 0,
  };
}
