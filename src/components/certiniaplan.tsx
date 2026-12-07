import { useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_PLAN_OPTIONS, buildInCertinia, buildPlan, planProblems, summarise, type PlanOptions, type Step } from "../lib/certiniaplan";
import { num } from "../lib/format";
import { parseExtra } from "../lib/resourcerequest";
import { existingProjects, recordUrl, sfCreate, useSfSession, type SfExistingProject } from "../lib/sfconnect";
import { shortDate } from "../lib/timeline";
import type { Estimate, Project } from "../lib/model";
import { OpportunityPicker, SalesforceConnection, type PickedOpp } from "./sfparts";

interface Props {
  project: Project;
  est: Estimate;
  set: (fn: (p: Project) => Project) => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

const KIND: Record<Step["kind"], string> = { project: "Project", phase: "Phase", task: "Task", request: "Request" };

export function CertiniaPlanDialog({ project, est, set, onOpenSettings, onClose }: Props) {
  const session = useSfSession();
  const saved = project.certiniaPlan ?? null;
  const plan = useMemo(() => buildPlan(project, est), [project, est]);
  const raisedBefore = (project.resourceRequests?.raised.length ?? 0) > 0;

  const [opp, setOpp] = useState<PickedOpp | null>(saved ? { id: saved.oppId, name: saved.oppName, accountId: saved.accountId } : null);
  const [name, setName] = useState(saved?.projectName ?? plan.name);
  const [stage, setStage] = useState(DEFAULT_PLAN_OPTIONS.stage);
  const [hoursField, setHoursField] = useState(DEFAULT_PLAN_OPTIONS.hoursField);
  const [requestStatus, setRequestStatus] = useState(DEFAULT_PLAN_OPTIONS.requestStatus);
  const [withTasks, setWithTasks] = useState(true);
  const [withRequests, setWithRequests] = useState(!raisedBefore);
  const [projectText, setProjectText] = useState("");
  const [taskText, setTaskText] = useState("");
  const [requestText, setRequestText] = useState("");
  const [existing, setExisting] = useState<SfExistingProject[]>([]);
  const [steps, setSteps] = useState<Step[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const resultRef = useRef<HTMLElement>(null);

  const pe = parseExtra(projectText);
  const te = parseExtra(taskText);
  const re = parseExtra(requestText);
  const extraError = pe.error || te.error || re.error;
  const options: PlanOptions = { name, stage, hoursField, requestStatus, withTasks, withRequests, projectExtra: pe.value, taskExtra: te.value, requestExtra: re.value };
  const resuming = !!saved && !!opp && saved.oppId === opp.id && !!saved.projectId;
  const issues = planProblems(plan, options, opp?.accountId ?? "");
  const nothing = !withTasks && !withRequests && resuming;
  const ready = !!session && !!opp && issues.length === 0 && !extraError && !busy && !nothing;
  const sum = summarise(steps);
  const done = steps.length > 0 && !busy;

  useEffect(() => {
    if (!session || !opp) return setExisting([]);
    let live = true;
    existingProjects(session, opp.id).then((r) => live && setExisting(r)).catch(() => live && setExisting([]));
    return () => { live = false; };
  }, [session, opp]);

  useEffect(() => {
    if (steps.length === 1) resultRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [steps.length]);

  const otherProjects = existing.filter((x) => x.Id !== saved?.projectId);

  const build = async () => {
    if (!session || !opp) return;
    setBusy(true);
    setError("");
    setSteps([]);
    try {
      const r = await buildInCertinia(
        (object, fields) => sfCreate(session, object, fields),
        plan,
        options,
        { accountId: opp.accountId, oppId: opp.id, oppName: opp.name },
        saved,
        (state, s) => {
          setSteps(s);
          set((p) => ({ ...p, certiniaPlan: state }));
        },
      );
      const failed = r.steps.filter((s) => s.status === "failed").length;
      if (r.aborted && failed) setError("Stopped. Check the message on the red row, then build again. Nothing already created is made twice.");
      else if (failed) setError(`${failed} item${failed === 1 ? "" : "s"} could not be created. Fix the cause (often a required field in your org, set under Fields and organisation settings) and build again. Everything that worked is kept and not repeated.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const linkFor = (s: Step) => (s.id && session ? recordUrl(session, s.id) : "");
  const projectStep = steps.find((s) => s.kind === "project");
  const projectLink = projectStep?.id && session ? recordUrl(session, projectStep.id) : saved?.projectId && session ? recordUrl(session, saved.projectId) : "";

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal rr cp" role="dialog" aria-modal="true" aria-labelledby="cp-title" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <h2 id="cp-title">Build project plan in Certinia</h2>
        <p className="hint">Creates the whole delivery plan in Certinia PSA from this scope: the project, a task for each phase with the work under it, and a resource request for each role.</p>

        <section className="rr-sec">
          <h3><span className="ho-num">1</span> Salesforce</h3>
          <SalesforceConnection onOpenSettings={onOpenSettings} onError={setError} onDisconnect={() => { setOpp(null); setExisting([]); }} />
        </section>

        <section className="rr-sec">
          <h3><span className="ho-num">2</span> Opportunity</h3>
          <OpportunityPicker opp={opp} initialTerm={saved?.oppName || project.handover?.oppId || project.resourceRequests?.oppName || ""} onPick={setOpp} onClear={() => { setOpp(null); setExisting([]); }} onError={setError} />
          {opp && !opp.accountId && <p className="hint warn">This opportunity has no account, so the project cannot be linked to the customer. Pick another, or add the account in Salesforce first.</p>}
          {otherProjects.length > 0 && <p className="hint warn">This opportunity already has {otherProjects.length} Certinia project{otherProjects.length === 1 ? "" : "s"} ({otherProjects.map((x) => x.Name).join(", ")}). Building again creates another one.</p>}
        </section>

        <section className="rr-sec">
          <h3><span className="ho-num">3</span> Plan</h3>
          {resuming && saved && <p className="hint ok-note">Already built on {saved.at.slice(0, 10)}. Building again adds only what is missing and leaves the rest alone.</p>}
          <div className="ho-grid">
            <label className="field"><span className="field-label">Project name</span><input value={name} disabled={resuming} onChange={(e) => setName(e.target.value)} /></label>
            <label className="field"><span className="field-label">Planned start date</span><input type="date" value={project.startDate ?? ""} disabled={resuming} onChange={(e) => set((p) => ({ ...p, startDate: e.target.value || undefined }))} /></label>
          </div>
          <div className="cp-stats">
            <div><strong>{plan.start ? shortDate(new Date(`${plan.start}T00:00:00`)) : "-"}</strong><span>Start</span></div>
            <div><strong>{plan.end ? shortDate(new Date(`${plan.end}T00:00:00`)) : "-"}</strong><span>End</span></div>
            <div><strong>{Math.round(est.weeks)}</strong><span>Weeks</span></div>
            <div><strong>{num(plan.hours)}</strong><span>Hours</span></div>
          </div>
          <label className="cp-opt"><input type="checkbox" checked={withTasks} onChange={(e) => setWithTasks(e.target.checked)} /><span><strong>Phases and tasks</strong> {plan.phases.length} phases, {plan.tasks.length} tasks, each with its dates and hours</span></label>
          <label className="cp-opt"><input type="checkbox" checked={withRequests} onChange={(e) => setWithRequests(e.target.checked)} /><span><strong>Resource requests</strong> {plan.requests.length} roles, with hours and dates from the plan</span></label>
          {raisedBefore && <p className="hint warn">Resource requests were already raised on an opportunity from this scope, so they are off here to avoid doubling them up. Turn them on if you want requests on the project as well.</p>}

          <details className="adv">
            <summary>Preview the plan</summary>
            <table className="tbl mini ho-wbs">
              <thead><tr><th>WBS</th><th>Work package</th><th className="r">Weeks</th><th className="r">Hours</th></tr></thead>
              <tbody>
                {[...plan.phases, ...plan.tasks].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })).map((r) => (
                  <tr key={r.id} className={r.level === 1 ? "tot" : ""}>
                    <td>{r.id}</td>
                    <td>{r.level === 2 ? `\u00a0\u00a0\u00a0${r.name}` : r.name}</td>
                    <td className="r">{r.startWeek}-{r.endWeek}</td>
                    <td className="r">{num(r.hours)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>

          <details className="adv">
            <summary>Fields and organisation settings</summary>
            <div className="ho-grid rr-adv">
              <label className="field"><span className="field-label">Project stage</span><input value={stage} onChange={(e) => setStage(e.target.value)} /><span className="hint">pse__Stage__c. Leave empty for your default.</span></label>
              <label className="field"><span className="field-label">Task hours field</span><input value={hoursField} onChange={(e) => setHoursField(e.target.value)} /><span className="hint">Where each task's hours go. Leave empty to send none.</span></label>
              <label className="field"><span className="field-label">Request status</span><input value={requestStatus} onChange={(e) => setRequestStatus(e.target.value)} /></label>
            </div>
            <div className="cp-json">
              <label className="field rr-extra"><span className="field-label">Other project fields (JSON)</span><textarea rows={2} value={projectText} placeholder={'{"pse__Region__c": "a0B...", "pse__Practice__c": "a0C...", "pse__Group__c": "a0D..."}'} onChange={(e) => setProjectText(e.target.value)} />
                <span className={`hint ${pe.error ? "warn" : ""}`}>{pe.error || "Most orgs need a region, practice or group on every project."}</span></label>
              <label className="field rr-extra"><span className="field-label">Other task fields (JSON)</span><textarea rows={2} value={taskText} onChange={(e) => setTaskText(e.target.value)} /><span className={`hint ${te.error ? "warn" : ""}`}>{te.error || ""}</span></label>
              <label className="field rr-extra"><span className="field-label">Other request fields (JSON)</span><textarea rows={2} value={requestText} onChange={(e) => setRequestText(e.target.value)} /><span className={`hint ${re.error ? "warn" : ""}`}>{re.error || "Role names must match your Certinia role values."}</span></label>
            </div>
          </details>
          {issues.map((m) => <p key={m} className="hint warn">{m}</p>)}
        </section>

        {steps.length > 0 && (
          <section className="rr-sec" ref={resultRef}>
            <h3><span className="ho-num">4</span> {busy ? "Building..." : "Result"}</h3>
            <p className="hint">
              {sum.created} created{sum.existing ? `, ${sum.existing} already there` : ""}{sum.failed ? `, ${sum.failed} failed` : ""}{sum.skipped ? `, ${sum.skipped} skipped` : ""}.
              {done && projectLink && <> <a href={projectLink} target="_blank" rel="noreferrer" className="ok">Open the project in Certinia</a></>}
            </p>
            <div className="cp-steps" role="log" aria-live="polite">
              {steps.map((s) => (
                <div key={`${s.kind}:${s.key}`} className={`cp-step ${s.status}`}>
                  <span className="cp-kind">{KIND[s.kind]}</span>
                  <span className="cp-name">{s.label}</span>
                  <span className="cp-state">
                    {s.status === "failed" || s.status === "skipped" ? <span className="bad" title={s.error}>{s.error}</span>
                      : linkFor(s) ? <a href={linkFor(s)} target="_blank" rel="noreferrer">{s.status === "existing" ? "Already there" : "Created"}</a>
                      : s.status === "existing" ? "Already there" : "Created"}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {error && <p className="hint warn" role="alert">{error}</p>}

        <div className="modal-foot">
          <span className="hint">{withTasks ? plan.phases.length + plan.tasks.length : 0} tasks · {withRequests ? plan.requests.length : 0} requests · {num(plan.hours)} hours</span>
          <span className="ho-actions">
            <button className="btn ghost" onClick={onClose}>{done ? "Done" : "Close"}</button>
            <button className="btn primary" disabled={!ready} title={ready ? "" : nothing ? "Everything selected is already built" : "Connect, pick the opportunity and fix anything flagged"} onClick={() => void build()}>
              {busy ? "Building..." : resuming ? "Add what is missing" : "Build plan in Certinia"}
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}
