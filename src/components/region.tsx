import { useState } from "react";
import { COUNTRY_BY_CODE, POPULAR_COUNTRIES, countryGroups, countryParams } from "../data/countries";
import { fetchFx, isConverted } from "../lib/currency";
import type { Params, Project } from "../lib/model";
import { NumInput } from "./controls";

type SetFn = (fn: (p: Project) => Project) => void;

const GROUPS = countryGroups();

export function applyRegion(set: SetFn, code: string) {
  if (!COUNTRY_BY_CODE[code]) return;
  set((p) => ({ ...p, region: code, params: { ...p.params, ...countryParams(code) } }));
}

export function RegionPicker({ project, set }: { project: Project; set: SetFn }) {
  const P = project.params;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const value = project.region ?? "";
  const country = COUNTRY_BY_CODE[value];

  const loadFx = async (code: string) => {
    setBusy(true);
    setFailed(false);
    const r = await fetchFx(code);
    setBusy(false);
    if (!r) {
      setFailed(true);
      return;
    }
    set((p) => (p.params.currency === code ? { ...p, params: { ...p.params, fxRate: Math.round(r.rate * 10000) / 10000, fxDate: r.date } } : p));
  };

  const choose = (code: string) => {
    applyRegion(set, code);
    setFailed(false);
    const next = COUNTRY_BY_CODE[code];
    if (next && isConverted({ ...P, ...countryParams(code) } as Params)) void loadFx(next.currency);
  };

  return (
    <div className="region">
      <select value={value} onChange={(e) => choose(e.target.value)} aria-label="Country">
        <option value="" disabled>Select country</option>
        <optgroup label="Popular">
          {POPULAR_COUNTRIES.map((code) => (
            <option key={code} value={code}>{COUNTRY_BY_CODE[code].name} - {COUNTRY_BY_CODE[code].currency}</option>
          ))}
        </optgroup>
        {GROUPS.map((g) => (
          <optgroup key={g.letter} label={g.letter}>
            {g.countries.map((c) => (
              <option key={c.code} value={c.code}>{c.name} - {c.currency}</option>
            ))}
          </optgroup>
        ))}
      </select>
      {country && isConverted(P) && !busy && !(P.fxRate && P.fxRate > 0) && (
        <div className="fx">
          <span>1 USD =</span>
          <NumInput
            value={P.fxRate}
            step={0.0001}
            width={120}
            placeholder={busy ? "Fetching..." : "Rate"}
            onChange={(v) => set((p) => ({ ...p, params: { ...p.params, fxRate: v, fxDate: v === null ? null : "entered by you" } }))}
          />
          <span>{P.currency}</span>
          <button className="btn small ghost" onClick={() => void loadFx(P.currency)}>Retry</button>
        </div>
      )}
      {failed && <p className="hint warn">No live rate. Enter one.</p>}
    </div>
  );
}
