import type { CustomBar, Estimate, Project, TimelineEdit, TimelineEdits, TrackKey } from "./model";

export type Track = TrackKey;

export interface TimelineItem {
  id: string;
  label: string;
  note: string;
  track: Track;
  start: number;
  weeks: number;
  hours: number;
}

export interface Timeline {
  weeks: number;
  items: TimelineItem[];
  milestones: { label: string; week: number }[];
  /** Planned go-live releases (Step 2 line 88). */
  goLives: number;
}

export const TRACK_LABEL: Record<Track, string> = {
  plan: "Plan and mobilise",
  build: "Build and configure",
  test: "Test",
  live: "Go live",
  support: "Support",
};

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const MAX_RELEASE_WEEKS = 6;

export function defaultTimeline(project: Project, est: Estimate): Timeline {
  const W = est.weeks;
  if (!est.ready || W <= 0) return { weeks: 0, items: [], milestones: [], goLives: 0 };

  const L = est.lines;
  const D = Math.max(0, project.params.designWeeks || 0);
  const features = est.features.filter((f) => f.label !== "Total" && f.hours > 0);
  const found = features.filter((f) => f.label === "Product Installation" || f.label.startsWith("Source Onboarding"));
  const others = features.filter((f) => !found.includes(f));

  const uatWeeks = est.testingHours > 0 ? clamp(Math.round((W - D) * 0.12), 1, 6) : 0;
  const releases = Math.max(0, Math.round(L[88]?.e ?? 0));
  const goLives = releases > 0 ? releases : est.deployHours > 0 ? 1 : 0;
  const goLive = goLives > 0 ? clamp(goLives, 1, MAX_RELEASE_WEEKS) : 0;
  const soft = (L[87]?.e ?? 0) > 0 ? 1 : 0;
  const hyper = (L[89]?.e ?? 0) > 0 ? 1 : 0;
  const tail = uatWeeks + goLive + soft + hyper;
  const buildLen = Math.max(1, W - D - tail);
  const s0 = D + 1;
  const items: TimelineItem[] = [];

  if (D > 0) {
    items.push({ id: "design", label: "Design and discovery", note: "Workshops to confirm requirements and agree the design before building.", track: "plan", start: 1, weeks: D, hours: est.roles.find((r) => r.key === "sa")?.hours ?? 0 });
  }
  const kick = Math.min(buildLen, Math.max(1, Math.round(buildLen * 0.1)));
  items.push({ id: "kickoff", label: "Kickoff and requirements", note: "Project kickoff, access to systems and gathering requirements.", track: "plan", start: s0, weeks: kick, hours: 0 });

  const totalFeat = features.reduce((s, f) => s + f.hours, 0) || 1;
  const foundHours = found.reduce((s, f) => s + f.hours, 0);
  const foundLen = foundHours > 0 ? clamp(Math.round((buildLen * foundHours) / totalFeat) + 1, 1, buildLen) : 0;
  if (foundLen > 0) {
    items.push({ id: "foundation", label: "Foundation and connected systems", note: "Install the product and connect each system so identity data flows in.", track: "build", start: s0, weeks: foundLen, hours: foundHours });
  }

  if (others.length) {
    const base = s0 + Math.max(0, Math.round(foundLen * 0.4));
    const raw = others.map((f) => Math.max(1, Math.round((f.hours / totalFeat) * buildLen * 1.4)));
    let cursor = base;
    const placed = others.map((f, i) => {
      const start = cursor;
      cursor += Math.max(1, Math.round(raw[i] * 0.6));
      return { f, start, len: raw[i] };
    });
    const endRaw = Math.max(...placed.map((x) => x.start + x.len - 1));
    const span = endRaw - base + 1;
    const room = s0 + buildLen - base;
    const k = span > room ? room / span : 1;
    placed.forEach(({ f, start, len }) => {
      const st = base + Math.round((start - base) * k);
      const ln = Math.max(1, Math.round(len * k));
      const end = Math.min(s0 + buildLen - 1, st + ln - 1);
      items.push({
        id: f.label,
        label: f.label.replace(" (foundation and advanced configuration)", ""),
        note: "",
        track: "build",
        start: Math.min(st, end),
        weeks: Math.max(1, end - Math.min(st, end) + 1),
        hours: f.hours,
      });
    });
  }

  let w = s0 + buildLen;
  if (uatWeeks) {
    items.push({ id: "uat", label: "User acceptance testing", note: "Your team tests the solution and we fix what is found.", track: "test", start: w, weeks: uatWeeks, hours: est.testingHours });
    w += uatWeeks;
  }
  if (goLive) {
    items.push({
      id: "golive",
      label: goLives > 1 ? `Go-live (${goLives} releases)` : "Go-live",
      note: goLives > 1 ? `${goLives} planned releases into production, shown at one week each${goLives > goLive ? ` (the bar is capped at ${goLive} weeks)` : ""}.` : "Move the solution into production.",
      track: "live",
      start: w,
      weeks: goLive,
      hours: est.deployHours,
    });
    w += goLive;
  }
  if (soft) {
    items.push({ id: "soft", label: "Soft go-live support", note: "Close support while your users start using the system.", track: "support", start: w, weeks: 1, hours: L[87]?.i ?? 0 });
    w += 1;
  }
  if (hyper) {
    items.push({ id: "hyper", label: "Post go-live support (hypercare)", note: "Extra support after go-live until things settle.", track: "support", start: w, weeks: 1, hours: L[89]?.i ?? 0 });
    w += 1;
  }

  const total = Math.max(W, w - 1);
  const pm = est.roles.filter((r) => r.key === "lead" || r.key === "pl").reduce((s, r) => s + r.hours, 0);
  items.unshift({ id: "pm", label: "Project management and oversight", note: "Project lead and leadership oversight for the whole project.", track: "plan", start: 1, weeks: total, hours: pm });

  const milestones: { label: string; week: number }[] = [{ label: "Project kickoff", week: s0 }];
  milestones.push({ label: "Build complete", week: s0 + buildLen - 1 });
  if (uatWeeks) milestones.push({ label: "Testing complete", week: s0 + buildLen + uatWeeks - 1 });
  if (goLive) milestones.push({ label: "Go-live", week: s0 + buildLen + uatWeeks });
  if (goLive > 1) milestones.push({ label: "Final go-live", week: s0 + buildLen + uatWeeks + goLive - 1 });
  milestones.push({ label: "Project complete", week: total });
  return { weeks: total, items, milestones, goLives };
}

export function weekDate(startIso: string | undefined, week: number, end = false): Date | null {
  if (!startIso) return null;
  const d = new Date(`${startIso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  d.setDate(d.getDate() + (week - 1) * 7 + (end ? 4 : 0));
  return d;
}

export const shortDate = (d: Date | null) => (d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

const end = (i: { start: number; weeks: number }) => i.start + i.weeks - 1;
const whole = (n: number, lo: number) => Math.max(lo, Math.round(Number.isFinite(n) ? n : lo));

export function hasTimelineEdits(p: Project): boolean {
  const e = p.timelineEdits;
  return !!e && (Object.keys(e.items).length > 0 || e.custom.length > 0);
}

export function applyTimelineEdits(base: Timeline, ed: TimelineEdits): Timeline {
  const edited = (id: string) => ed.items[id];
  const items: TimelineItem[] = base.items
    .filter((it) => !edited(it.id)?.hidden)
    .map((it) => {
      const e = edited(it.id);
      if (!e) return it;
      return { ...it, label: e.label?.trim() || it.label, track: e.track ?? it.track, start: whole(e.start ?? it.start, 1), weeks: whole(e.weeks ?? it.weeks, 1) };
    });
  ed.custom.forEach((c) => items.push({ id: c.id, label: c.label.trim() || "New bar", note: "Added by you.", track: c.track, start: whole(c.start, 1), weeks: whole(c.weeks, 1), hours: 0 }));

  const pmFree = (() => {
    const e = edited("pm");
    return !e || (e.start === undefined && e.weeks === undefined);
  })();
  const others = items.filter((i) => !(i.id === "pm" && pmFree));
  const total = Math.max(base.weeks, ...others.map(end));
  const pm = items.find((i) => i.id === "pm");
  if (pm && pmFree) {
    pm.start = 1;
    pm.weeks = total;
  }

  const get = (id: string) => items.find((i) => i.id === id);
  const builds = items.filter((i) => i.track === "build");
  const milestones: { label: string; week: number }[] = [];
  base.milestones.forEach((m) => {
    if (m.label === "Project kickoff") {
      const k = get("kickoff");
      if (k) milestones.push({ label: m.label, week: k.start });
    } else if (m.label === "Build complete") {
      if (builds.length) milestones.push({ label: m.label, week: Math.max(...builds.map(end)) });
    } else if (m.label === "Testing complete") {
      const u = get("uat");
      if (u) milestones.push({ label: m.label, week: end(u) });
    } else if (m.label === "Go-live") {
      const g = get("golive");
      if (g) milestones.push({ label: m.label, week: g.start });
    } else if (m.label === "Final go-live") {
      const g = get("golive");
      if (g) milestones.push({ label: m.label, week: end(g) });
    } else if (m.label === "Project complete") {
      milestones.push({ label: m.label, week: total });
    } else {
      milestones.push(m);
    }
  });
  milestones.sort((a, b) => a.week - b.week);
  return { weeks: total, items, milestones, goLives: base.goLives };
}

export function buildTimeline(project: Project, est: Estimate): Timeline {
  const base = defaultTimeline(project, est);
  if (base.weeks === 0 || !hasTimelineEdits(project)) return base;
  return applyTimelineEdits(base, project.timelineEdits!);
}

const empty = (): TimelineEdits => ({ items: {}, custom: [] });

export function editTimelineItem(project: Project, id: string, patch: TimelineEdit): Project {
  const cur = project.timelineEdits ?? empty();
  const custom = cur.custom.find((c) => c.id === id);
  if (custom) {
    const { hidden, ...rest } = patch;
    if (hidden) return { ...project, timelineEdits: { ...cur, custom: cur.custom.filter((c) => c.id !== id) } };
    return { ...project, timelineEdits: { ...cur, custom: cur.custom.map((c) => (c.id === id ? ({ ...c, ...stripUndefined(rest) } as CustomBar) : c)) } };
  }
  return { ...project, timelineEdits: { ...cur, items: { ...cur.items, [id]: { ...cur.items[id], ...stripUndefined(patch) } } } };
}

function stripUndefined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

export function resetTimelineItem(project: Project, id: string): Project {
  const cur = project.timelineEdits;
  if (!cur) return project;
  const { [id]: _drop, ...items } = cur.items;
  return { ...project, timelineEdits: { ...cur, items } };
}

export function addTimelineBar(project: Project, bar: CustomBar): Project {
  const cur = project.timelineEdits ?? empty();
  return { ...project, timelineEdits: { ...cur, custom: [...cur.custom, bar] } };
}

export function resetTimeline(project: Project): Project {
  const { timelineEdits: _t, ...rest } = project;
  return rest as Project;
}

export function removedBars(project: Project, est: Estimate): { id: string; label: string }[] {
  const e = project.timelineEdits;
  if (!e) return [];
  return defaultTimeline(project, est)
    .items.filter((i) => e.items[i.id]?.hidden)
    .map((i) => ({ id: i.id, label: i.label }));
}
