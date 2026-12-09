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
    if (!window.confirm("Reset the timeline to the assumed plan? Your changes to bars will be lost.")) return;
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
        subtitle="An indicative plan worked out from the hours, team size and pace. It will be firmed up in the detailed plan."
      >

        {tl.weeks === 0 ? (
          <div className="empty">The timeline appears once the scope is ready. Answer the open questions and add at least one application.</div>
        ) : (
          <>
            <div className="tl-meta">
              <span className="tl-chip"><strong>{tl.weeks}</strong> weeks</span>
              <span className="tl-chip" title="Planned go-live releases (Questionnaire, Deployments)"><strong>{tl.goLives}</strong> {tl.goLives === 1 ? "go-live" : "go-lives"}</span>
              {start && <span className="tl-chip">{shortDate(weekDate(start, 1))} – {shortDate(weekDate(start, tl.weeks, true))}</span>}
              <label className="tl-start">
                <span className="field-label">Start date</span>
                <input type="date" value={start ?? ""} onChange={(e) => set((p) => ({ ...p, startDate: e.target.value || undefined }))} />
              </label>
              <div className="tl-actions">
                <div className="row" role="group" aria-label="Edit timeline">
                  <button className="btn small" onClick={addBar}>+ Add bar</button>
                  <button className="btn small" disabled={!edited} onClick={resetAll} title="Put every bar back to the calculated plan">Reset to assumed plan</button>
                </div>
                <span className="tl-sep" aria-hidden />
                <div className="tl-export" role="group" aria-label="Export timeline">
                  <button className="btn small" disabled={!!busy} onClick={() => void exportPdf()}>{busy === "pdf" ? "Building..." : "PDF"}</button>
                  <button className="btn small" disabled={!!busy} onClick={() => void exportPng()}>{busy === "png" ? "Building..." : "Image"}</button>
                  <button className="btn small" disabled={!!busy} onClick={() => void exportCsv()} title="Opens in Excel or Project">Spreadsheet</button>
                </div>
              </div>
            </div>
            <Inspector
              item={sel}
              start={start}
              custom={isCustom}
              onPatch={(p) => sel && patch(sel.id, p)}
              onReset={() => sel && set((pr) => resetTimelineItem(pr, sel.id))}
              onRemove={() => { if (sel) { patch(sel.id, { hidden: true }); setSelected(null); } }}
            />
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
                  <div key={i} className={`g-week${(i + 1) % 4 === 0 ? " mark" : ""}`} style={{ gridRow: start ? 2 : 1, gridColumn: i + 2 }}>{i + 1}</div>
                ))}
                <div className="g-label g-head" style={{ gridRow: start ? 3 : 2, gridColumn: 1 }}>Milestones</div>
                {Array.from({ length: tl.weeks }, (_, i) => {
                  const here = tl.milestones.filter((m) => m.week === i + 1);
                  return (
                    <div key={i} className="g-mile" style={{ gridRow: start ? 3 : 2, gridColumn: i + 2 }} title={here.map((m) => `${m.label}${start ? `, ${shortDate(weekDate(start, m.week))}` : ""}`).join("\n")}>
                      {here.length > 0 && <i />}
                    </div>
                  );
                })}

                {view.items.map((it, idx) => (
                  <Row
                    key={it.id}
                    row={(start ? 4 : 3) + idx}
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
                  <tr key={it.id} className={selected === it.id ? "picked" : ""} onClick={() => setSelected(it.id)}>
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

function Stepper({ label, value, min, hint, onChange }: { label: string; value: number; min: number; hint: string; onChange: (n: number) => void }) {
  const setN = (n: number) => onChange(Math.max(min, Math.round(Number.isFinite(n) ? n : min)));
  return (
    <label className="tl-step">
      <span className="field-label">{label}</span>
      <span className="tl-step-ctl">
        <button type="button" aria-label={`Decrease ${label}`} disabled={value <= min} onClick={() => setN(value - 1)}>-</button>
        <input type="number" min={min} value={value} onChange={(e) => setN(Number(e.target.value))} />
        <button type="button" aria-label={`Increase ${label}`} onClick={() => setN(value + 1)}>+</button>
      </span>
      <span className="hint">{hint}</span>
    </label>
  );
}

function Inspector({ item, start, custom, onPatch, onReset, onRemove }: { item: TimelineItem | null; start?: string; custom: boolean; onPatch: (p: { label?: string; track?: Track; start?: number; weeks?: number }) => void; onReset: () => void; onRemove: () => void }) {
  if (!item) {
    return <p className="tl-hint">Select a bar to rename it or change when it runs. Drag a bar to move it, or drag its ends to change the length. Arrow keys nudge it and Shift with an arrow changes its length. Changes update the plan only, not the price.</p>;
  }
  const end = item.start + item.weeks - 1;
  const from = start ? shortDate(weekDate(start, item.start)) : `Week ${item.start}`;
  const to = start ? shortDate(weekDate(start, end, true)) : `Week ${end}`;
  return (
    <div className="tl-inspector">
      <div className="tl-insp-row">
      <label className="tl-name">
        <span className="field-label">Bar</span>
        <input value={item.label} aria-label="Bar name" onChange={(e) => onPatch({ label: e.target.value })} />
      </label>
      <div className="tl-type">
        <span className="field-label">Type</span>
        <div className="tl-tracks" role="group" aria-label="Bar type">
          {(Object.keys(TRACK_LABEL) as Track[]).map((t) => (
            <button key={t} type="button" className={`tl-track ${t}${item.track === t ? " on" : ""}`} onClick={() => onPatch({ track: t })}>{TRACK_LABEL[t]}</button>
          ))}
        </div>
      </div>
      </div>
      <div className="tl-insp-row">
      <Stepper label="Starts" value={item.start} min={1} hint={from} onChange={(n) => onPatch({ start: n })} />
      <Stepper label="Length" value={item.weeks} min={1} hint={`${item.weeks} wk${item.weeks === 1 ? "" : "s"} · ends ${to}`} onChange={(n) => onPatch({ weeks: n })} />
      <div className="tl-inspector-actions">
        {!custom && <button className="btn small" onClick={onReset}>Reset</button>}
        <button className="btn small danger" onClick={onRemove}>Remove</button>
      </div>
      </div>
    </div>
  );
}

interface RowProps {
  item: TimelineItem;
  row: number;
  weeks: number;
  start?: string;
  selected: boolean;
  onSelect: () => void;
  gantt: React.RefObject<HTMLDivElement | null>;
  onDrag: (v: { start: number; weeks: number } | null) => void;
  onCommit: (v: { start: number; weeks: number }) => void;
}

function Row({ item, row, weeks, start, selected, onSelect, gantt, onDrag, onCommit }: RowProps) {
  const end = item.start + item.weeks - 1;
  const when = start ? `${shortDate(weekDate(start, item.start))} to ${shortDate(weekDate(start, end, true))}` : `Week ${item.start}${end > item.start ? ` to ${end}` : ""}`;
  const tip = `${item.label}: ${when} (${item.weeks} week${item.weeks === 1 ? "" : "s"}${item.hours > 0 ? `, ${num(item.hours)} hours` : ""})`;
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
        {item.weeks >= 2 && <span className="g-bar-name">{item.label}</span>}
        {item.weeks >= 4 && <span className="g-bar-len">{item.weeks}w</span>}
        <i className="g-handle r" data-handle="r" />
      </div>
    </>
  );
}
