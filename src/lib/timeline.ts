import type { Estimate, Project } from "./model";

export type Track = "plan" | "build" | "test" | "live" | "support";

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
}

export const TRACK_LABEL: Record<Track, string> = {
  plan: "Plan and mobilise",
  build: "Build and configure",
  test: "Test",
  live: "Go live",
  support: "Support",
};

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function buildTimeline(project: Project, est: Estimate): Timeline {
  const W = est.weeks;
  if (!est.ready || W <= 0) return { weeks: 0, items: [], milestones: [] };

  const L = est.lines;
  const D = Math.max(0, project.params.designWeeks || 0);
  const features = est.features.filter((f) => f.label !== "Total" && f.hours > 0);
  const found = features.filter((f) => f.label === "Product Installation" || f.label.startsWith("Source Onboarding"));
  const others = features.filter((f) => !found.includes(f));

  const uatWeeks = est.testingHours > 0 ? clamp(Math.round((W - D) * 0.12), 1, 6) : 0;
  const goLive = est.deployHours > 0 || (L[88]?.e ?? 0) > 0 ? 1 : 0;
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
    items.push({ id: "golive", label: "Go-live", note: "Move the solution into production.", track: "live", start: w, weeks: 1, hours: est.deployHours });
    w += 1;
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
  milestones.push({ label: "Project complete", week: total });
  return { weeks: total, items, milestones };
}

export function weekDate(startIso: string | undefined, week: number, end = false): Date | null {
  if (!startIso) return null;
  const d = new Date(`${startIso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  d.setDate(d.getDate() + (week - 1) * 7 + (end ? 4 : 0));
  return d;
}

export const shortDate = (d: Date | null) => (d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");
