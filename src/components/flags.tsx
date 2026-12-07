import type { Estimate, Project } from "../lib/model";
import { fixFor, setAcknowledged, splitFlags } from "../lib/flags";
import { Card } from "./controls";

type SetFn = (fn: (p: Project) => Project) => void;

export function FlagButtons({ id, onResolve, onAck, short }: { id: string; onResolve?: (step: string) => void; onAck?: (id: string) => void; short?: boolean }) {
  const fix = fixFor(id);
  return (
    <span className="flag-actions">
      {fix && onResolve && (
        <button type="button" className="btn small primary" onClick={() => onResolve(fix.step)}>
          {short ? "Resolve" : `Resolve: ${fix.action}`}
        </button>
      )}
      {onAck && <button type="button" className="btn small" onClick={() => onAck(id)}>Acknowledge</button>}
    </span>
  );
}

export function FlagsCard({ project, est, set, goto }: { project: Project; est: Estimate; set: SetFn; goto: (s: string) => void }) {
  const { open, acknowledged } = splitFlags(project, est);
  const restoreAll = () => set((p) => acknowledged.reduce((acc, w) => setAcknowledged(acc, w.id, false), p));
  const ackAll = () => set((p) => open.reduce((acc, w) => setAcknowledged(acc, w.id, true), p));

  if (open.length === 0 && acknowledged.length > 0)
    return (
      <Card
        title={`Review flags (${acknowledged.length}) - acknowledged`}
        subtitle="Collapsed for now. Restore to see the flags again."
        aside={<button type="button" className="btn small" onClick={restoreAll}>Restore</button>}
      />
    );

  return (
    <Card
      title={open.length ? `Review flags (${open.length})` : "Review flags"}
      aside={open.length > 0 ? <button type="button" className="btn small" onClick={ackAll}>Acknowledge all</button> : undefined}
    >
      {open.length === 0 ? (
        <p className="empty small">No open flags.</p>
      ) : (
        <ul className="warns">
          {open.map((w) => (
            <li key={w.id} className={`flag-row ${w.level}`}>
              <span>{w.text}</span>
              <FlagButtons id={w.id} onResolve={goto} onAck={(id) => set((p) => setAcknowledged(p, id, true))} />
            </li>
          ))}
        </ul>
      )}
      {acknowledged.length > 0 && (
        <details className="flags-acked" open>
          <summary>Acknowledged ({acknowledged.length})</summary>
          <ul className="warns">
            {acknowledged.map((w) => (
              <li key={w.id} className={`flag-row acked ${w.level}`}>
                <span>{w.text}</span>
                <span className="flag-actions">
                  <button type="button" className="btn small" onClick={() => set((p) => setAcknowledged(p, w.id, false))}>Restore</button>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
}
