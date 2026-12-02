import { useMemo, useRef, useState } from "react";
import { download, timelineCsv, timelinePdf, timelinePng } from "../lib/timelineexport";
import { fileSlug } from "../lib/pdf";
import { num } from "../lib/format";
import type { Estimate, Project } from "../lib/model";
import { uid } from "../lib/defaults";
import {
  TRACK_LABEL,
  addTimelineBar,
  buildTimeline,
  editTimelineItem,
  hasTimelineEdits,
  removedBars,
  resetTimeline,
  resetTimelineItem,
  shortDate,
  weekDate,
  type Timeline,
  type TimelineItem,
  type Track,
} from "../lib/timeline";
import { Card } from "./controls";

type SetFn = (fn: (p: Project) => Project) => void;

const LABEL_W = 210;
const CELL_MIN = 18;

export function TimelineStep({ project, est, set }: { project: Project; est: Estimate; set: SetFn }) {
  const tl = useMemo(() => buildTimeline(project, est), [project, est]);
  const start = project.startDate;
  const [busy, setBusy] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; start: number; weeks: number } | null>(null);
  const ganttRef = useRef<HTMLDivElement>(null);
  const edited = hasTimelineEdits(project);
  const removed = useMemo(() => removedBars(project, est), [project, est]);
  const patch = (id: string, p: Parameters<typeof editTimelineItem>[2]) => set((pr) => editTimelineItem(pr, id, p));
  const view: Timeline = useMemo(() => (drag ? { ...tl, items: tl.items.map((i) => (i.id === drag.id ? { ...i, start: drag.start, weeks: drag.weeks } : i)) } : tl), [tl, drag]);
  const sel = tl.items.find((i) => i.id === selected) ?? null;
  const isCustom = !!project.timelineEdits?.custom.some((c) => c.id === selected);

  const addBar = () => {
    const id = `custom-${uid()}`;
    set((pr) => addTimelineBar(pr, { id, label: "New bar", track: "build", start: 1, weeks: Math.min(2, Math.max(1, tl.weeks)) }));
    setSelected(id);
  };
  const resetAll = () => {
    if (!window.confirm("Reset the timeline to the default plan? Your changes to bars will be lost.")) return;
    set(resetTimeline);
    setSelected(null);
  };
  const base = fileSlug(project.customerName || project.title) + "-timeline";
  const run = (kind: string, job: () => Promise<void>) => async () => {
    setBusy(kind);
    try {
      await job();
    } finally {
      setBusy("");
    }
  };
  const exportPdf = run("pdf", async () => {
    (await timelinePdf(project, est)).save(`${base}.pdf`);
  });
  const exportPng = run("png", async () => download(await timelinePng(project, tl), `${base}.png`));
  const exportCsv = run("csv", async () => download(new Blob([timelineCsv(project, tl)], { type: "text/csv;charset=utf-8" }), `${base}.csv`));

  const months = useMemo(() => {
    if (!start) return [];
    const out: { label: string; from: number; span: number }[] = [];
    for (let w = 1; w <= tl.weeks; w++) {
      const d = weekDate(start, w)!;
      const label = d.toLocaleDateString("en-GB", { month: "short", year: "2-digit" });
      const last = out[out.length - 1];
      if (last && last.label === label) last.span += 1;
      else out.push({ label, from: w, span: 1 });
    }
    return out;
  }, [start, tl.weeks]);

  return (
    <>
      <Card
        title="Project timeline"
        subtitle="An indicative plan, worked out from the hours, team size and pace. Bars show when each part of the work is expected to happen. It will be firmed up in the detailed plan."
        aside={
          <div className="tl-aside">
            <div className="tl-export" role="group" aria-label="Export timeline">
              <span className="field-label">Export</span>
              <div className="row">
                <button className="btn small" disabled={tl.weeks === 0 || !!busy} onClick={() => void exportPdf()}>{busy === "pdf" ? "Building..." : "PDF"}</button>
                <button className="btn small" disabled={tl.weeks === 0 || !!busy} onClick={() => void exportPng()}>{busy === "png" ? "Building..." : "Image (PNG)"}</button>
                <button className="btn small" disabled={tl.weeks === 0 || !!busy} onClick={() => void exportCsv()} title="Opens in Excel or Project">Spreadsheet (CSV)</button>
              </div>
            </div>
          <label className="tl-start">
            <span className="field-label">Planned start date (optional)</span>
            <input type="date" value={start ?? ""} onChange={(e) => set((p) => ({ ...p, startDate: e.target.value || undefined }))} />
          </label>
          </div>
        }
      >
        {tl.weeks === 0 ? (
          <div className="empty">The timeline appears once the scope is ready. Answer the open questions on the Start tab and add at least one application.</div>
        ) : (
          <>
            <div className="tl-toolbar">
              <span className="hint">Drag a bar to move it, drag its edges to change its length, or click it to edit. Arrow keys also work on a selected bar (hold Shift to change its length). Edits change the plan only, not the price.</span>
              <div className="row">
                <button className="btn small" onClick={addBar}>+ Add bar</button>
                <button className="btn small" disabled={!edited} onClick={resetAll} title="Put every bar back to the calculated plan">Reset to default</button>
              </div>
            </div>
            <div className="gantt-scroll">
              <div
                ref={ganttRef}
                className="gantt"
                role="table"
                aria-label="Project timeline"
                style={{ gridTemplateColumns: `${LABEL_W}px repeat(${tl.weeks}, minmax(${CELL_MIN}px, 1fr))`, minWidth: LABEL_W + tl.weeks * CELL_MIN }}
              >
                {months.length > 0 && (
                  <>
                    <div className="g-label g-head" style={{ gridRow: 1, gridColumn: 1 }} />
                    {months.map((m) => (
                      <div key={m.from} className="g-month" style={{ gridRow: 1, gridColumn: `${m.from + 1} / span ${m.span}` }}>{m.label}</div>
                    ))}
                  </>
                )}
                <div className="g-label g-head" style={{ gridRow: start ? 2 : 1, gridColumn: 1 }}>Week</div>
                {Array.from({ length: tl.weeks }, (_, i) => (
                  <div key={i} className="g-week" style={{ gridRow: start ? 2 : 1, gridColumn: i + 2 }}>{i + 1}</div>
                ))}

                {view.items.map((it, idx) => (
                  <Row
                    key={it.id}
                    index={idx}
                    item={it}
                    weeks={tl.weeks}
                    start={start}
                    selected={selected === it.id}
                    onSelect={() => setSelected(it.id)}
                    gantt={ganttRef}
                    onDrag={(v) => setDrag(v ? { id: it.id, ...v } : null)}
                    onCommit={(v) => patch(it.id, v)}
                  />
                ))}
              </div>
            </div>

            <div className="g-legend">
              {(Object.keys(TRACK_LABEL) as Track[]).map((t) => (
                <span key={t}><i className={`g-dot ${t}`} />{TRACK_LABEL[t]}</span>
              ))}
            </div>
          </>
        )}
      </Card>

      {tl.weeks > 0 && sel && (
        <Card
          title={`Edit bar: ${sel.label}`}
          subtitle={`${start ? `${shortDate(weekDate(start, sel.start))} to ${shortDate(weekDate(start, sel.start + sel.weeks - 1, true))}. ` : ""}Changes apply straight away to the chart, the tables, the exports and the documents.`}
          aside={<button className="btn small" onClick={() => setSelected(null)}>Close</button>}
        >
          <div className="bar-edit">
            <label>
              <span className="field-label">Name</span>
              <input value={sel.label} onChange={(e) => patch(sel.id, { label: e.target.value })} />
            </label>
            <label>
              <span className="field-label">Type (colour)</span>
              <select value={sel.track} onChange={(e) => patch(sel.id, { track: e.target.value as Track })}>
                {(Object.keys(TRACK_LABEL) as Track[]).map((t) => <option key={t} value={t}>{TRACK_LABEL[t]}</option>)}
              </select>
            </label>
            <label>
              <span className="field-label">Starts in week</span>
              <input type="number" min={1} value={sel.start} onChange={(e) => patch(sel.id, { start: Math.max(1, Math.round(Number(e.target.value) || 1)) })} />
            </label>
            <label>
              <span className="field-label">Lasts (weeks)</span>
              <input type="number" min={1} value={sel.weeks} onChange={(e) => patch(sel.id, { weeks: Math.max(1, Math.round(Number(e.target.value) || 1)) })} />
            </label>
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            {!isCustom && <button className="btn small" onClick={() => set((pr) => resetTimelineItem(pr, sel.id))}>Reset this bar</button>}
            <button className="btn small danger" onClick={() => { patch(sel.id, { hidden: true }); setSelected(null); }}>Remove bar</button>
          </div>
        </Card>
      )}

      {tl.weeks > 0 && removed.length > 0 && (
        <div className="notice">
          Removed bars: {removed.map((r) => r.label).join(", ")}.{" "}
          <button className="link-btn" style={{ marginLeft: 0 }} onClick={() => removed.forEach((r) => set((pr) => resetTimelineItem(pr, r.id)))}>Restore them</button>
        </div>
      )}

      {tl.weeks > 0 && (
        <>
          <Card title="Key milestones" subtitle="The dates that matter most. Dates appear once a planned start date is set.">
            <table className="tbl">
              <thead>
                <tr><th>Milestone</th><th className="r">Week</th><th className="r">Date</th></tr>
              </thead>
              <tbody>
                {tl.milestones.map((m) => (
                  <tr key={m.label}>
                    <td>{m.label}</td>
                    <td className="r">{m.week}</td>
                    <td className="r">{start ? shortDate(weekDate(start, m.week)) : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          <Card title="Phase details" subtitle="What happens in each phase, how long it runs and the hours behind it.">
            <table className="tbl">
              <thead>
                <tr><th>Phase</th><th className="r">Starts</th><th className="r">Ends</th><th className="r">Weeks</th><th className="r">Hours</th></tr>
              </thead>
              <tbody>
                {tl.items.map((it) => (
                  <tr key={it.id}>
                    <td>
                      {it.label}
                      {it.note && <span className="hint block">{it.note}</span>}
                    </td>
                    <td className="r">{start ? shortDate(weekDate(start, it.start)) : `Week ${it.start}`}</td>
                    <td className="r">{start ? shortDate(weekDate(start, it.start + it.weeks - 1, true)) : `Week ${it.start + it.weeks - 1}`}</td>
                    <td className="r">{it.weeks}</td>
                    <td className="r">{it.hours > 0 ? num(it.hours) : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </>
  );
}

interface RowProps {
  item: TimelineItem;
  index: number;
  weeks: number;
  start?: string;
  selected: boolean;
  onSelect: () => void;
  gantt: React.RefObject<HTMLDivElement | null>;
  onDrag: (v: { start: number; weeks: number } | null) => void;
  onCommit: (v: { start: number; weeks: number }) => void;
}

function Row({ item, index, weeks, start, selected, onSelect, gantt, onDrag, onCommit }: RowProps) {
  const end = item.start + item.weeks - 1;
  const when = start ? `${shortDate(weekDate(start, item.start))} to ${shortDate(weekDate(start, end, true))}` : `Week ${item.start}${end > item.start ? ` to ${end}` : ""}`;
  const tip = `${item.label}: ${when} (${item.weeks} week${item.weeks === 1 ? "" : "s"}${item.hours > 0 ? `, ${num(item.hours)} hours` : ""})`;
  const row = index + (start ? 3 : 2);
  const op = useRef<{ mode: "move" | "l" | "r"; x: number; start: number; weeks: number; moved: boolean; last: { start: number; weeks: number } } | null>(null);

  const compute = (mode: "move" | "l" | "r", s0: number, w0: number, dw: number) => {
    if (mode === "move") return { start: Math.min(Math.max(1, s0 + dw), Math.max(1, weeks - w0 + 1)), weeks: w0 };
    if (mode === "r") return { start: s0, weeks: Math.min(Math.max(1, w0 + dw), weeks - s0 + 1) };
    const e = s0 + w0 - 1;
    const ns = Math.min(Math.max(1, s0 + dw), e);
    return { start: ns, weeks: e - ns + 1 };
  };

  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    const mode = t.dataset.handle === "l" ? "l" : t.dataset.handle === "r" ? "r" : "move";
    op.current = { mode, x: e.clientX, start: item.start, weeks: item.weeks, moved: false, last: { start: item.start, weeks: item.weeks } };
    e.currentTarget.setPointerCapture(e.pointerId);
    onSelect();
  };
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const o = op.current;
    const g = gantt.current;
    if (!o || !g) return;
    const cell = (g.getBoundingClientRect().width - LABEL_W) / weeks;
    const dw = Math.round((e.clientX - o.x) / cell);
    if (Math.abs(e.clientX - o.x) > 3) o.moved = true;
    const v = compute(o.mode, o.start, o.weeks, dw);
    o.last = v;
    onDrag(v);
  };
  const up = () => {
    const o = op.current;
    op.current = null;
    onDrag(null);
    if (o?.moved && (o.last.start !== o.start || o.last.weeks !== o.weeks)) onCommit(o.last);
  };
  const key = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onSelect();
      }
      return;
    }
    e.preventDefault();
    onCommit(compute(e.shiftKey ? "r" : "move", item.start, item.weeks, d));
  };

  return (
    <>
      <div className={`g-label ${selected ? "sel" : ""}`} style={{ gridRow: row }} title={item.note} onClick={onSelect}>{item.label}</div>
      {Array.from({ length: weeks }, (_, i) => (
        <div key={i} className="g-cell" style={{ gridRow: row, gridColumn: i + 2 }} />
      ))}
      <div
        className={`g-bar editable ${item.track} ${selected ? "sel" : ""}`}
        style={{ gridRow: row, gridColumn: `${item.start + 1} / span ${item.weeks}` }}
        title={tip}
        role="button"
        tabIndex={0}
        aria-label={`${tip}. Drag to move.`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={key}
      >
        <i className="g-handle l" data-handle="l" />
        {item.weeks >= 3 && <span>{item.weeks} wks</span>}
        <i className="g-handle r" data-handle="r" />
      </div>
    </>
  );
}
