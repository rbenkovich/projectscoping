import { useEffect, useMemo, useState } from "react";
import { fileSlug } from "../lib/pdf";
import { buildRequests, parseExtra, problems, requestFields, requestsCsv, type RequestDraft } from "../lib/resourcerequest";
import { cleanLoginUrl, connectSalesforce, existingRequests, recordUrl, searchOpportunities, setSfSession, sfCreate, useSfSession, type SfExistingRequest, type SfOpportunity } from "../lib/sfconnect";
import { useSettings } from "../lib/settings";
import { customerOf } from "../lib/sow";
import { download } from "../lib/timelineexport";
import type { Estimate, Project } from "../lib/model";

interface Props {
  project: Project;
  est: Estimate;
  set: (fn: (p: Project) => Project) => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

type Outcome = { id?: string; error?: string };

export function ResourceRequestDialog({ project, est, set, onOpenSettings, onClose }: Props) {
  const settings = useSettings();
  const session = useSfSession();
  const saved = project.resourceRequests ?? { oppId: "", oppName: "", raised: [] };
  const base = useMemo(() => buildRequests(project, est), [project, est]);
  const [edits, setEdits] = useState<Record<string, Partial<RequestDraft>>>({});
  const drafts = useMemo(() => base.map((d) => ({ ...d, ...edits[d.key] })), [base, edits]);
  const [off, setOff] = useState<Set<string>>(() => new Set(saved.raised.map((r) => r.key)));
  const [term, setTerm] = useState(saved.oppName || saved.oppId || project.handover?.oppId || "");
  const [found, setFound] = useState<SfOpportunity[]>([]);
  const [opp, setOpp] = useState<{ id: string; name: string } | null>(saved.oppId ? { id: saved.oppId, name: saved.oppName } : null);
  const [existing, setExisting] = useState<SfExistingRequest[]>([]);
  const [status, setStatus] = useState("Draft");
  const [extraText, setExtraText] = useState("");
  const [busy, setBusy] = useState<"" | "connect" | "search" | "raise">("");
  const [error, setError] = useState("");
  const [results, setResults] = useState<Record<string, Outcome>>({});

  const extra = parseExtra(extraText);
  const configured = settings.sfClientId.trim().length > 0;
  const chosen = drafts.filter((d) => !off.has(d.key));
  const invalid = chosen.filter((d) => problems(d).length);
  const opts = { status, extra: extra.value };
  const ready = !!session && !!opp && chosen.length > 0 && invalid.length === 0 && !extra.error && busy === "";
  const slug = `${fileSlug(customerOf(project))}-resource-requests`;

  useEffect(() => {
    if (!session || !opp) return setExisting([]);
    let live = true;
    existingRequests(session, opp.id).then((r) => live && setExisting(r)).catch(() => live && setExisting([]));
    return () => { live = false; };
  }, [session, opp]);

  const patch = (key: string, p: Partial<RequestDraft>) => setEdits((all) => ({ ...all, [key]: { ...all[key], ...p } }));
  const toggle = (key: string) => setOff((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });

  const guard = async (kind: "connect" | "search" | "raise", fn: () => Promise<void>) => {
    setBusy(kind);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  const connect = () => guard("connect", async () => { await connectSalesforce(settings.sfLoginUrl, settings.sfClientId.trim()); });
  const search = () => guard("search", async () => {
    if (!session) throw new Error("Connect to Salesforce first.");
    const r = await searchOpportunities(session, term);
    setFound(r);
    if (!r.length) setError("No opportunity matched. Try the customer name or paste the opportunity ID.");
  });
  const pick = (o: SfOpportunity) => {
    setOpp({ id: o.Id, name: o.Name });
    setFound([]);
    set((p) => ({ ...p, resourceRequests: { oppId: o.Id, oppName: o.Name, raised: p.resourceRequests?.oppId === o.Id ? p.resourceRequests.raised : [] } }));
    if (saved.oppId !== o.Id) setOff(new Set());
  };

  const raise = () => guard("raise", async () => {
    if (!session || !opp) return;
    const out: Record<string, Outcome> = {};
    const made: { key: string; id: string; at: string }[] = [];
    for (const d of chosen) {
      try {
        const id = await sfCreate(session, "pse__Resource_Request__c", requestFields(d, opp.id, opts));
        out[d.key] = { id };
        made.push({ key: d.key, id, at: new Date().toISOString() });
      } catch (e) {
        out[d.key] = { error: (e as Error).message };
        if ((e as { code?: string }).code === "SESSION_EXPIRED") break;
      }
    }
    setResults((r) => ({ ...r, ...out }));
    if (made.length) {
      set((p) => ({ ...p, resourceRequests: { oppId: opp.id, oppName: opp.name, raised: [...(p.resourceRequests?.oppId === opp.id ? p.resourceRequests.raised : []), ...made] } }));
      setOff((s) => new Set([...s, ...made.map((m) => m.key)]));
    }
    const failed = chosen.filter((d) => out[d.key]?.error).length;
    if (failed) setError(`${made.length} raised, ${failed} failed. Fix the rows marked in red and raise again; the ones that worked are not sent twice.`);
  });

  const alreadyRaised = (key: string) => saved.oppId === opp?.id ? saved.raised.find((r) => r.key === key) : undefined;
  const hours = chosen.reduce((n, d) => n + (Number(d.hours) || 0), 0);

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal rr" role="dialog" aria-modal="true" aria-labelledby="rr-title" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <h2 id="rr-title">Raise Resource Request</h2>
        <p className="hint">Creates a Certinia resource request on the opportunity for each role in this scope, with the hours and dates from the plan.</p>

        <section className="rr-sec">
          <h3><span className="ho-num">1</span> Salesforce</h3>
          {session ? (
            <div className="rr-conn ok">
              <span><strong>Connected</strong> to {session.instanceUrl.replace(/^https?:\/\//, "")}</span>
              <button className="btn ghost small" onClick={() => { setSfSession(null); setOpp(null); setFound([]); }}>Disconnect</button>
            </div>
          ) : configured ? (
            <div className="rr-conn">
              <span>Sign in to {cleanLoginUrl(settings.sfLoginUrl).replace(/^https?:\/\//, "")} with your Salesforce account.</span>
              <button className="btn primary" disabled={busy === "connect"} onClick={() => void connect()}>{busy === "connect" ? "Waiting for sign-in..." : "Connect to Salesforce"}</button>
            </div>
          ) : (
            <div className="rr-conn warn">
              <span>Salesforce is not set up yet. Add your Connected App's Consumer Key in General settings, then come back.</span>
              <button className="btn" onClick={onOpenSettings}>Open settings</button>
            </div>
          )}
        </section>

        <section className="rr-sec">
          <h3><span className="ho-num">2</span> Opportunity</h3>
          {opp ? (
            <div className="rr-conn ok">
              <span><strong>{opp.name || opp.id}</strong><em> {opp.id}</em></span>
              <button className="btn ghost small" onClick={() => { setOpp(null); setExisting([]); }}>Change</button>
            </div>
          ) : (
            <>
              <div className="qs-add">
                <input value={term} placeholder="Customer name, opportunity name or opportunity ID" disabled={!session} onChange={(e) => setTerm(e.target.value)} onKeyDown={(e) => e.key === "Enter" && term.trim() && void search()} aria-label="Find opportunity" />
                <button className="btn" disabled={!session || !term.trim() || busy === "search"} onClick={() => void search()}>{busy === "search" ? "Searching..." : "Find"}</button>
              </div>
              {found.length > 0 && (
                <ul className="rr-opps">
                  {found.map((o) => (
                    <li key={o.Id}>
                      <button className="btn ghost" onClick={() => pick(o)}>
                        <strong>{o.Name}</strong>
                        <span>{o.Account?.Name ?? "No account"} · {o.StageName} · closes {o.CloseDate}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          {existing.length > 0 && <p className="hint warn">This opportunity already has {existing.length} resource request{existing.length === 1 ? "" : "s"}{existing.some((r) => r.pse__Resource_Role__c) ? ` (${[...new Set(existing.map((r) => r.pse__Resource_Role__c).filter(Boolean))].join(", ")})` : ""}. Check you are not raising the same roles twice.</p>}
        </section>

        <section className="rr-sec">
          <h3><span className="ho-num">3</span> Requests</h3>
          <label className="field rr-start">
            <span className="field-label">Planned start date</span>
            <input type="date" value={project.startDate ?? ""} onChange={(e) => { set((p) => ({ ...p, startDate: e.target.value || undefined })); setEdits((all) => Object.fromEntries(Object.entries(all).map(([k, { start: _s, end: _e, ...rest }]) => [k, rest]))); }} />
            <span className={`hint ${project.startDate ? "" : "warn"}`}>{project.startDate ? "Each request starts and ends on the weeks the role is needed in the plan. Change a date in a row to override it." : "Certinia needs a start and end date on every request. Set the planned start and the dates fill in."}</span>
          </label>
          <table className="tbl mini rr-tbl">
            <thead><tr><th /><th>Role</th><th className="r">Hours</th><th>Start</th><th>End</th><th>Result</th></tr></thead>
            <tbody>
              {drafts.map((d) => {
                const res = results[d.key];
                const prev = alreadyRaised(d.key);
                const issues = off.has(d.key) ? [] : problems(d);
                return (
                  <tr key={d.key} className={off.has(d.key) ? "off" : ""}>
                    <td><input type="checkbox" aria-label={`Include ${d.key}`} checked={!off.has(d.key)} onChange={() => toggle(d.key)} /></td>
                    <td><input value={d.role} aria-label={`Role for ${d.key}`} onChange={(e) => patch(d.key, { role: e.target.value })} /></td>
                    <td className="r"><input type="number" min={1} value={d.hours} aria-label={`Hours for ${d.key}`} onChange={(e) => patch(d.key, { hours: Number(e.target.value) })} /></td>
                    <td><input type="date" value={d.start} aria-label={`Start for ${d.key}`} onChange={(e) => patch(d.key, { start: e.target.value })} /></td>
                    <td><input type="date" value={d.end} aria-label={`End for ${d.key}`} onChange={(e) => patch(d.key, { end: e.target.value })} /></td>
                    <td className="rr-res">
                      {res?.id && session ? <a href={recordUrl(session, res.id)} target="_blank" rel="noreferrer" className="ok">Raised</a>
                        : res?.error ? <span className="bad" title={res.error}>{res.error}</span>
                        : prev && session ? <a href={recordUrl(session, prev.id)} target="_blank" rel="noreferrer" className="ok" title={`Raised ${prev.at.slice(0, 10)}`}>Already raised</a>
                        : issues.length ? <span className="bad">{issues[0]}</span> : <span className="hint">Ready</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {drafts.length === 0 && <p className="hint">There are no roles with hours yet. Finish the scope first.</p>}

          <details className="adv">
            <summary>Fields and organisation settings</summary>
            <div className="ho-grid rr-adv">
              <label className="field"><span className="field-label">Status</span><input value={status} onChange={(e) => setStatus(e.target.value)} /><span className="hint">Sent as pse__Status__c. Leave empty to use your org's default.</span></label>
              <label className="field rr-extra"><span className="field-label">Other fields (JSON)</span><textarea rows={3} value={extraText} placeholder={'{"pse__Region__c": "a0B...", "pse__Practice__c": "a0C..."}'} onChange={(e) => setExtraText(e.target.value)} />
                <span className={`hint ${extra.error ? "warn" : ""}`}>{extra.error || "Anything your org requires on a resource request, such as region or practice. Role names must match your Certinia role values."}</span></label>
            </div>
          </details>
        </section>

        {error && <p className="hint warn" role="alert">{error}</p>}

        <div className="modal-foot">
          <span className="hint">{chosen.length} request{chosen.length === 1 ? "" : "s"} · {Math.round(hours).toLocaleString("en-US")} hours</span>
          <span className="ho-actions">
            <button className="btn ghost" onClick={onClose}>Close</button>
            <button className="btn" disabled={!chosen.length || invalid.length > 0} title="For Data Loader, if you are not connected" onClick={() => download(new Blob([requestsCsv(chosen, opp?.id ?? "", opts)], { type: "text/csv" }), `${slug}.csv`)}>Download CSV</button>
            <button className="btn primary" disabled={!ready} title={ready ? "" : "Connect, pick the opportunity and fix any red rows"} onClick={() => void raise()}>{busy === "raise" ? "Raising..." : `Raise ${chosen.length} in Salesforce`}</button>
          </span>
        </div>
      </div>
    </div>
  );
}
