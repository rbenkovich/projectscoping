import { useMemo, useState } from "react";
import { download, timelineCsv, timelinePdf, timelinePng } from "../lib/timelineexport";
import { fileSlug } from "../lib/pdf";
import { num } from "../lib/format";
import type { Estimate, Project } from "../lib/model";
import { TRACK_LABEL, buildTimeline, shortDate, weekDate, type Track } from "../lib/timeline";
import { Card } from "./controls";

type SetFn = (fn: (p: Project) => Project) => void;

const LABEL_W = 210;
const CELL_MIN = 18;

export function TimelineStep({ project, est, set }: { project: Project; est: Estimate; set: SetFn }) {
  const tl = useMemo(() => buildTimeline(project, est), [project, est]);
  const start = project.startDate;
  const [busy, setBusy] = useState("");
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
            <div className="gantt-scroll">
              <div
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

                {tl.items.map((it, idx) => (
                  <Row key={it.id} index={idx} item={it} weeks={tl.weeks} start={start} />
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

function Row({ item, index, weeks, start }: { item: ReturnType<typeof buildTimeline>["items"][number]; index: number; weeks: number; start?: string }) {
  const end = item.start + item.weeks - 1;
  const when = start ? `${shortDate(weekDate(start, item.start))} to ${shortDate(weekDate(start, end, true))}` : `Week ${item.start}${end > item.start ? ` to ${end}` : ""}`;
  const tip = `${item.label}: ${when} (${item.weeks} week${item.weeks === 1 ? "" : "s"}${item.hours > 0 ? `, ${num(item.hours)} hours` : ""})`;
  return (
    <>
      <div className="g-label" style={{ gridRow: index + (start ? 3 : 2) }} title={item.note}>{item.label}</div>
      {Array.from({ length: weeks }, (_, i) => (
        <div key={i} className="g-cell" style={{ gridRow: index + (start ? 3 : 2), gridColumn: i + 2 }} />
      ))}
      <div className={`g-bar ${item.track}`} style={{ gridRow: index + (start ? 3 : 2), gridColumn: `${item.start + 1} / span ${item.weeks}` }} title={tip}>
        {item.weeks >= 3 && <span>{item.weeks} wks</span>}
      </div>
    </>
  );
}
