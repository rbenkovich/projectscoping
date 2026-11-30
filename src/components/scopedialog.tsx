import { useState } from "react";
import { cleanDomain, customerFromTitle, extractBrandColor, fetchLogo, guessDomain, logoFromFile } from "../lib/branding";
import { Field } from "./controls";

export interface ScopeMeta {
  title: string;
  website: string;
  logo: string | null;
  brandColor: string | null;
}

interface Props {
  mode: "new" | "edit";
  initial: ScopeMeta;
  onSave: (m: ScopeMeta) => void;
  onClose: () => void;
}

export function ScopeDialog({ mode, initial, onSave, onClose }: Props) {
  const [title, setTitle] = useState(initial.title);
  const [website, setWebsite] = useState(initial.website);
  const [logo, setLogo] = useState(initial.logo);
  const [brand, setBrand] = useState(initial.brandColor);
  const [domainTouched, setDomainTouched] = useState(initial.website !== "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const onTitle = (v: string) => {
    setTitle(v);
    if (!domainTouched) setWebsite(guessDomain(customerFromTitle(v)));
  };

  const adopt = async (url: string | null) => {
    if (!url) {
      setMsg("No logo found for that domain. Upload one instead, or check the domain.");
      return;
    }
    setLogo(url);
    setBrand(await extractBrandColor(url));
  };

  const fetchNow = async () => {
    setBusy(true);
    setMsg("");
    await adopt(await fetchLogo(website));
    setBusy(false);
  };

  const upload = async (f: File) => {
    setBusy(true);
    setMsg("");
    const url = await logoFromFile(f);
    if (url) await adopt(url);
    else setMsg("That file is not a readable image.");
    setBusy(false);
  };

  const save = () => onSave({ title: title.trim(), website: cleanDomain(website), logo, brandColor: brand });

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="scope-dialog-title" onMouseDown={(e) => e.stopPropagation()}>
        <h2 id="scope-dialog-title">{mode === "new" ? "New scoping project" : "Project branding"}</h2>
        <p className="sub">
          {mode === "new"
            ? "Give the prospect a scoping name. The page picks up their logo and a subtle colour from it."
            : "Change the name, logo or colour for this scope. Your estimate figures are not affected."}
        </p>

        <div className="modal-fields">
          <Field label="Scoping project name" hint='For example "CustomerX Scoping". The customer name is taken from it.'>
            <input autoFocus value={title} onChange={(e) => onTitle(e.target.value)} placeholder="CustomerX Scoping" />
          </Field>
          <Field label="Customer website or domain" hint="Used only to look up the logo. The domain is sent to the logo service, not your scope.">
            <input
              value={website}
              onChange={(e) => {
                setWebsite(e.target.value);
                setDomainTouched(true);
              }}
              placeholder="customerx.com"
            />
          </Field>
        </div>

        <div className="brand-preview">
          <div className="logo-box">{logo ? <img src={logo} alt="" /> : <span>No logo</span>}</div>
          <div className="brand-actions">
            <div className="row">
              <button className="btn small" disabled={!website.trim() || busy} onClick={fetchNow}>
                {busy ? "Working..." : "Fetch logo"}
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
                <span className="hint">No accent colour. The default blue is used.</span>
              )}
            </div>
            {msg && <p className="hint warn">{msg}</p>}
          </div>
        </div>

        <div className="modal-foot">
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!title.trim() || busy} onClick={save}>
            {mode === "new" ? "Create scoping project" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
