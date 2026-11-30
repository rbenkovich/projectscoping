import { useState } from "react";
import { CURRENCIES, OTHER_REGION, REGION_LABELS } from "../data/regions";
import { LOCATION_RATES } from "../data/ratecard";
import { fetchFx } from "../lib/currency";
import type { Params, Project } from "../lib/model";
import { NumInput } from "./controls";

type SetFn = (fn: (p: Project) => Project) => void;

export function applyRegion(set: SetFn, region: string) {
  const loc = LOCATION_RATES.find((l) => l.location === region);
  if (!loc) return;
  set((p) => ({
    ...p,
    region,
    params: { ...p.params, roleRates: {}, hourlyRate: null, rateLocation: region, currency: loc.currency, fxRate: null, fxDate: null },
  }));
}

export function RegionPicker({ project, set }: { project: Project; set: SetFn }) {
  const P = project.params;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const value = project.region ?? P.rateLocation ?? "";
  const other = value === OTHER_REGION;
  const patch = (region: string | null, params: Partial<Params>) =>
    set((p) => ({ ...p, region, params: { ...p.params, roleRates: {}, hourlyRate: null, ...params } }));

  const loadFx = async (code: string) => {
    if (code === "USD") return patch(OTHER_REGION, { currency: "USD", fxRate: null, fxDate: null });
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

  const choose = (v: string) => {
    if (v === OTHER_REGION) {
      patch(OTHER_REGION, { rateLocation: null, currency: P.currency, fxRate: null, fxDate: null });
      if (P.currency !== "USD") void loadFx(P.currency);
      return;
    }
    applyRegion(set, v);
  };

  const pickCurrency = (code: string) => {
    patch(OTHER_REGION, { rateLocation: null, currency: code, fxRate: null, fxDate: null });
    void loadFx(code);
  };

  return (
    <div className="region">
      <select value={value} onChange={(e) => choose(e.target.value)} aria-label="Country or region">
        <option value="" disabled>Select country or region</option>
        {LOCATION_RATES.map((l) => (
          <option key={l.location} value={l.location}>
            {REGION_LABELS[l.location] ?? l.location} - {l.currency}
          </option>
        ))}
        <option value={OTHER_REGION}>Another country - choose a currency</option>
      </select>
      {other && (
        <div className="region-other">
          <select value={P.currency} onChange={(e) => pickCurrency(e.target.value)} aria-label="Currency">
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>{c.code} - {c.name}</option>
            ))}
          </select>
          {P.currency !== "USD" && (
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
              <button className="btn small ghost" disabled={busy} onClick={() => void loadFx(P.currency)}>{busy ? "Fetching" : "Refresh"}</button>
            </div>
          )}
          {P.currency !== "USD" && (
            <p className="hint">
              {failed
                ? "Could not fetch a live rate. Enter the exchange rate you want to use."
                : P.fxRate
                  ? `Indicative market rate${P.fxDate ? ` (${P.fxDate})` : ""}. Edit it if Finance gives you a rate. USD rates are converted and rounded to the nearest 5.`
                  : "Fetching an indicative market rate..."}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
