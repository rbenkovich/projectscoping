import type { AdjustItem, Estimate, Project } from "../lib/model";

type SetFn = (fn: (p: Project) => Project) => void;

export function formatAdjust(item: AdjustItem, v: number): string {
  if (item.unit === "%") return `${v}%`;
  if (item.unit === "hrs") return `${v} hrs`;
  if (item.unit) return `${item.unit} ${v}`;
  return String(v);
}

export const changedAssumptions = (est: Estimate) => est.adjustable.filter((a) => a.changed);

export function ReasonField({ id, project, set }: { id: string; project: Project; set: SetFn }) {
  const value = project.assumptionReasons?.[id] ?? "";
  return (
    <label className="reason">
      <span className="reason-tag">Reason</span>
      <input
        type="text"
        value={value}
        placeholder="Why was this changed? (optional)"
        aria-label="Reason this assumption was changed"
        onChange={(e) => {
          const v = e.target.value;
          set((p) => {
            const next = { ...(p.assumptionReasons ?? {}) };
            if (v) next[id] = v;
            else delete next[id];
            return { ...p, assumptionReasons: next };
          });
        }}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
    </label>
  );
}
