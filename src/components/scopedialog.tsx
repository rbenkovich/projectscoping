import { useState, type ReactNode } from "react";
import { customerFromTitle, extractBrandColor, logoFromFile } from "../lib/branding";
import { autoApplicable, findLogoMatches, toCheck, type Confidence, type KnownCompany, type LogoCheck, type LogoMatch } from "../lib/logoverify";
import { Field } from "./controls";

export interface ScopeMeta {
  title: string;
  logo: string | null;
  brandColor: string | null;
  logoCheck?: LogoCheck | null;
}

interface Props {
  mode: "new" | "edit";
  initial: ScopeMeta;
  onSave: (m: ScopeMeta) => void;
  onClose: () => void;
  live?: (m: ScopeMeta) => void;
  extra?: ReactNode;
  region?: string | null;
  known?: KnownCompany | null;
}

const CHIP: Record<Confidence, { cls: string; text: string }> = {
  verified: { cls: "ok", text: "Verified match" },
  likely: { cls: "warn", text: "Likely match, please confirm" },
  unverified: { cls: "bad", text: "Unverified, please check" },
};

export function VerifyPanel({ check, onConfirm, onOthers, othersOpen }: { check: LogoCheck; onConfirm?: () => void; onOthers?: () => void; othersOpen?: boolean }) {
  const chip = check.status === "confirmed" ? { cls: "ok", text: "Confirmed by you" } : CHIP[check.confidence];
  return (
    <div className={`verify ${check.status === "confirmed" ? "ok" : check.confidence}`}>
      <div className="verify-head">
        <span className={`verify-chip ${chip.cls}`}>{chip.text}</span>
        <span>
          Matched to <strong>{check.name}</strong> (<a href={`https://${check.domain}`} target="_blank" rel="noreferrer">{check.domain}</a>)
        </span>
      </div>
      {check.description && <p className="hint">{check.description}</p>}
      <ul className="verify-list">
        {check.evidence.map((e, i) => (
          <li key={`${e.key}-${i}`} className={e.ok ? "ok" : "bad"}>
            <span aria-hidden>{e.ok ? "\u2713" : "\u2715"}</span> {e.text}
          </li>
        ))}
        {check.evidence.length === 0 && <li className="bad"><span aria-hidden>{"\u2715"}</span> Nothing independent confirms this website. It is only a guess from the name.</li>}
      </ul>
      {(onConfirm || onOthers) && (
        <div className="row">
          {onConfirm && check.status !== "confirmed" && <button className="btn small primary" onClick={onConfirm}>Yes, this is the right company</button>}
          {onOthers && <button className="btn small" onClick={onOthers}>{othersOpen ? "Hide other matches" : "Not right? Show other matches"}</button>}
        </div>
      )}
    </div>
  );
}

export function ScopeDialog({ mode, initial, onSave, onClose, live, extra, region = null, known = null }: Props) {
  const [title, setTitle] = useState(initial.title);
  const [logo, setLogo] = useState(initial.logo);
  const [brand, setBrand] = useState(initial.brandColor);
  const [check, setCheck] = useState<LogoCheck | null>(initial.logoCheck ?? null);
  const [matches, setMatches] = useState<LogoMatch[]>([]);
  const [others, setOthers] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const push = (m: Partial<ScopeMeta>) => live?.({ title, logo, brandColor: brand, logoCheck: check, ...m });

  const onTitle = (v: string) => {
    setTitle(v);
    push({ title: v });
  };

  const customer = () => customerFromTitle(title).trim();

  const use = async (m: LogoMatch) => {
    const color = await extractBrandColor(m.logo);
    const next = toCheck(m, customer(), region, "auto");
    setLogo(m.logo);
    setBrand(color);
    setCheck(next);
    push({ logo: m.logo, brandColor: color, logoCheck: next });
  };

  const fetchNow = async () => {
    setBusy(true);
    setMsg("");
    setOthers(false);
    const found = await findLogoMatches(customer(), region, known);
    setMatches(found);
    if (autoApplicable(found[0])) await use(found[0]);
    else if (found.length > 0) {
      setOthers(true);
      setMsg("No website could be confirmed for that name. Check the matches below, or upload a logo.");
    } else setMsg("No logo found for that name. Upload one instead.");
    setBusy(false);
  };

  const upload = async (f: File) => {
    setBusy(true);
    setMsg("");
    const url = await logoFromFile(f);
    if (url) {
      const color = await extractBrandColor(url);
      setLogo(url);
      setBrand(color);
      setCheck(null);
      push({ logo: url, brandColor: color, logoCheck: null });
    } else setMsg("That file is not a readable image.");
    setBusy(false);
  };

  const confirm = () => {
    if (!check) return;
    const next = { ...check, status: "confirmed" as const };
    setCheck(next);
    push({ logoCheck: next });
  };

  const save = () => onSave({ title: title.trim(), logo, brandColor: brand, logoCheck: check });

  const alternatives = matches.filter((m) => m.domain !== check?.domain);

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className={`modal${extra ? " modal-wide" : ""}`} role="dialog" aria-modal="true" aria-labelledby="scope-dialog-title" onMouseDown={(e) => e.stopPropagation()}>
        <h2 id="scope-dialog-title">{mode === "new" ? "New scoping project" : extra ? "Customer" : "Project branding"}</h2>

        <div className="modal-fields">
          <Field label="Scoping project name">
            <input autoFocus value={title} onChange={(e) => onTitle(e.target.value)} placeholder="CustomerX Scoping" />
          </Field>
        </div>

        <div className="brand-preview">
          <div className="logo-box">{logo ? <img src={logo} alt="" /> : <span>No logo</span>}</div>
          <div className="brand-actions">
            <div className="row">
              <button className="btn small" disabled={!customer() || busy} onClick={fetchNow}>
                {busy ? "Working..." : "Find logo"}
              </button>
              <label className={`btn small ${busy ? "disabled" : ""}`}>
                Upload logo
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  disabled={busy}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void upload(f);
                    e.target.value = "";
                  }}
                />
              </label>
              {logo && (
                <button
                  className="btn small ghost"
                  onClick={() => {
                    setLogo(null);
                    setBrand(null);
                    setCheck(null);
                    setMatches([]);
                    push({ logo: null, brandColor: null, logoCheck: null });
                  }}
                >
                  Remove
                </button>
              )}
            </div>
            <div className="swatch-row">
              {brand ? (
                <>
                  <span className="swatch" style={{ background: brand }} />
                  <span className="hint">Accent colour {brand}</span>
                </>
              ) : (
                <span className="hint">No accent colour. The assumed blue is used.</span>
              )}
            </div>
            {msg && <p className="hint warn">{msg}</p>}
          </div>
        </div>

        {logo && check && <VerifyPanel check={check} onConfirm={confirm} onOthers={matches.length > 1 || alternatives.length > 0 ? () => setOthers((o) => !o) : () => void fetchNow()} othersOpen={others} />}
        {logo && !check && <p className="hint verify-note">This logo was added by you, so it is used as it is.</p>}

        {others && (
          <div className="alts">
            {alternatives.length === 0 && <p className="hint">No other matches found.</p>}
            {alternatives.map((m) => (
              <div className="alt" key={m.domain}>
                <div className="logo-box small"><img src={m.logo} alt="" /></div>
                <div className="alt-body">
                  <strong>{m.name}</strong> <a href={`https://${m.domain}`} target="_blank" rel="noreferrer">{m.domain}</a>
                  <span className={`verify-chip ${CHIP[m.confidence].cls}`}>{CHIP[m.confidence].text}</span>
                  {m.evidence.slice(0, 2).map((e, i) => <div key={i} className={`hint ${e.ok ? "" : "warn"}`}>{e.ok ? "\u2713" : "\u2715"} {e.text}</div>)}
                </div>
                <button className="btn small" disabled={busy} onClick={() => void use(m)}>Use this logo</button>
              </div>
            ))}
          </div>
        )}

        {extra}

        <div className="modal-foot">
          {live ? (
            <button className="btn primary" disabled={busy} onClick={onClose}>
              Done
            </button>
          ) : (
            <>
              <button className="btn ghost" onClick={onClose}>
                Cancel
              </button>
              <button className="btn primary" disabled={!title.trim() || busy} onClick={save}>
                {mode === "new" ? "Create scoping project" : "Save"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
