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
const share = (total: number, n: number, i: number) => Math.floor(total / n) + (i < total % n ? 1 : 0);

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
  const soft = (L[87]?.e ?? 0) > 0 ? 1 : 0;
  const hyper = (L[89]?.e ?? 0) > 0 ? 1 : 0;
  const cycles = Math.max(1, goLives);
  const uatPer = uatWeeks > 0 ? Math.max(1, Math.round(uatWeeks / cycles)) : 0;
  // Releases are staggered through the build: each one is tested and goes live while the next is built.
  const tail = goLives > 0 ? uatPer + 1 + soft + hyper : uatWeeks;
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
  const foundLen = foundHours > 0
    ? (others.length === 0 ? buildLen : clamp(Math.round((buildLen * foundHours) / totalFeat) + 1, 1, buildLen))
    : 0;
  if (foundLen > 0) {
    items.push({ id: "foundation", label: "Foundation and connected systems", note: "Install the product and connect each system so identity data flows in.", track: "build", start: s0, weeks: foundLen, hours: foundHours });
  }

  const buildEnd = s0 + buildLen - 1;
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
    const span = Math.max(1, endRaw - base + 1);
    const room = Math.max(1, s0 + buildLen - base);
    const k = room / span;
    let coveredEnd = foundLen > 0 ? s0 + foundLen - 1 : s0 - 1;
    placed.forEach(({ f, start, len }) => {
      let st = base + Math.round((start - base) * k);
      if (coveredEnd >= s0 && st > coveredEnd + 1) st = coveredEnd + 1;
      const ln = Math.max(1, Math.round(len * k));
      const endW = Math.min(buildEnd, st + ln - 1);
      const finalStart = Math.min(st, endW);
      const finalWeeks = Math.max(1, endW - finalStart + 1);
      coveredEnd = Math.max(coveredEnd, finalStart + finalWeeks - 1);
      items.push({
        id: f.label,
        label: f.label.replace(" (foundation and advanced configuration)", ""),
        note: "",
        track: "build",
        start: finalStart,
        weeks: finalWeeks,
        hours: f.hours,
      });
    });
    const buildItems = items.filter((it) => it.track === "build");
    if (buildItems.length) {
      const latest = buildItems.reduce((a, b) => (a.start + a.weeks >= b.start + b.weeks ? a : b));
      const latestEnd = latest.start + latest.weeks - 1;
      if (latestEnd < buildEnd) latest.weeks += buildEnd - latestEnd;
    }
  }

  let w = s0 + buildLen;
  const goLiveWeeks: number[] = [];
  let lastEnd = w - 1;
  if (goLives === 0) {
    if (uatWeeks) items.push({ id: "uat", label: "User acceptance testing", note: "Your team tests the solution and we fix what is found.", track: "test", start: w, weeks: uatWeeks, hours: est.testingHours });
    lastEnd = w + uatWeeks - 1;
  }
  let prevGoLive = 0;
  for (let i = 0; i < goLives; i++) {
    const n = i + 1;
    w = Math.max(s0 + Math.max(1, Math.round((buildLen * n) / goLives)), prevGoLive + 1);
    const multi = goLives > 1;
    const id = (base: string) => (n === 1 ? base : `${base}-${n}`);
    const name = (single: string, phase: string) => (multi ? `Release ${n}: ${phase}` : single);
    if (uatPer) {
      items.push({ id: id("uat"), label: name("User acceptance testing", "user acceptance testing"), note: "Your team tests the solution and we fix what is found.", track: "test", start: w, weeks: uatPer, hours: share(est.testingHours, goLives, i) });
      w += uatPer;
    }
    items.push({ id: id("golive"), label: name("Go-live", "go-live"), note: multi ? `Move release ${n} of ${goLives} into production.` : "Move the solution into production.", track: "live", start: w, weeks: 1, hours: share(L[88]?.i ?? 0, goLives, i) });
    goLiveWeeks.push(w);
    let sw = w + 1;
    if (soft) {
      items.push({ id: id("soft"), label: name("Soft go-live support", "soft go-live support"), note: "Close support while your users start using the system.", track: "support", start: sw, weeks: 1, hours: share(L[87]?.i ?? 0, goLives, i) });
      sw += 1;
    }
    if (hyper) {
      items.push({ id: id("hyper"), label: name("Post go-live support (hypercare)", "hypercare"), note: "Extra support after go-live until things settle.", track: "support", start: sw, weeks: 1, hours: share(L[89]?.i ?? 0, goLives, i) });
      sw += 1;
    }
    lastEnd = Math.max(lastEnd, sw - 1);
    prevGoLive = w;
  }
  w = lastEnd + 1;

  const total = Math.max(W, w - 1);
  const pm = est.roles.filter((r) => r.key === "lead" || r.key === "pl").reduce((s, r) => s + r.hours, 0);
  items.unshift({ id: "pm", label: "Project management and oversight", note: "Project lead and leadership oversight for the whole project.", track: "plan", start: 1, weeks: total, hours: pm });

  const milestones: { label: string; week: number }[] = [{ label: "Project kickoff", week: s0 }];
  milestones.push({ label: "Build complete", week: s0 + buildLen - 1 });
  if (uatWeeks && goLives <= 1) milestones.push({ label: "Testing complete", week: s0 + buildLen + uatWeeks - 1 });
  goLiveWeeks.forEach((week, i) => milestones.push({ label: i === 0 ? "Go-live" : `Go-live ${i + 1}`, week }));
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
    } else if (/^Go-live \d+$/.test(m.label)) {
      const g = get(`golive-${m.label.slice(8)}`);
      if (g) milestones.push({ label: m.label, week: g.start });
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

/** Plain-language lines for testing, go-live and support, one set per release. */
export function releaseSummary(tl: Timeline): string[] {
  const by = (id: string) => tl.items.find((i) => i.id === id);
  const fin = (i: TimelineItem) => i.start + i.weeks - 1;
  const n = tl.goLives;
  if (n <= 1) {
    const uat = by("uat");
    const gl = by("golive");
    const support = tl.items.filter((i) => i.track === "support");
    return [
      uat ? `Weeks ${uat.start} to ${fin(uat)}: your team tests it` : "",
      gl ? `Week ${gl.start}: go-live` : "",
      support.length ? `Weeks ${Math.min(...support.map((i) => i.start))} to ${Math.max(...support.map(fin))}: support after go-live` : "",
    ].filter(Boolean);
  }
  const out: string[] = [];
  for (let r = 1; r <= n; r++) {
    const sfx = r === 1 ? "" : `-${r}`;
    const uat = by(`uat${sfx}`);
    const gl = by(`golive${sfx}`);
    const sup = [by(`soft${sfx}`), by(`hyper${sfx}`)].filter((x): x is TimelineItem => !!x);
    const parts = [
      uat ? `testing in week${uat.weeks > 1 ? `s ${uat.start} to ${fin(uat)}` : ` ${uat.start}`}` : "",
      gl ? `go-live in week ${gl.start}` : "",
      sup.length ? `support in week${sup.length > 1 || sup[0].weeks > 1 ? `s ${Math.min(...sup.map((i) => i.start))} to ${Math.max(...sup.map(fin))}` : ` ${sup[0].start}`}` : "",
    ].filter(Boolean);
    if (parts.length) out.push(`Release ${r} of ${n}: ${parts.join(", then ")}`);
  }
  return out;
}
