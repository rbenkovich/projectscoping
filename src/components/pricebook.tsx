import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { Estimate, Project } from "../lib/model";
import type { Sku } from "../data/pricebook";
import { PRICEBOOK_PROVISION } from "../data/pricebook";
import { addCustomSku, deleteCustomSku, hasFeeEdits, resetFees, setFee, usePricebook } from "../lib/pricebook";
import { fetchFx, isConverted, localSku, skuRate } from "../lib/currency";
import { money } from "../lib/format";
import { Card, NumInput } from "./controls";

function FeeAmount({ shown, currency, label, onCommit }: { shown: number; currency: string; label: string; onCommit: (local: number) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const skip = useRef(false);

  const start = () => {
    setDraft(String(shown));
    setEditing(true);
  };
  const commit = () => {
    setEditing(false);
    if (skip.current) {
      skip.current = false;
      return;
    }
    const n = Number(draft.replace(/[^0-9.]/g, ""));
    if (!Number.isFinite(n) || n < 0 || Math.round(n) === shown) return;
    onCommit(n);
  };

  if (editing) {
    return (
      <input
        className="pb-fee-edit"
        autoFocus
        inputMode="decimal"
        aria-label={label}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            skip.current = true;
            setEditing(false);
            e.currentTarget.blur();
          }
        }}
      />
    );
  }
  return (
    <span className="pb-fee-num" tabIndex={0} title="Double-click to change" onDoubleClick={start} onKeyDown={(e) => e.key === "Enter" && start()}>
      {money(shown, currency)}
    </span>
  );
}

interface Props {
  project: Project;
  est: Estimate;
  set: (fn: (p: Project) => Project) => void;
}

export function PriceBookStep({ project, est, set }: Props) {
  const items = usePricebook();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string>("");
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<{ sku: string; name: string; fee: number | null }>({ sku: "", name: "", fee: null });
  const [error, setError] = useState("");
  const cur = est.currency;
  const P = project.params;
  const rate = skuRate(P, cur);
  const own = cur !== "USD" && !isConverted(P);
  const [fxBusy, setFxBusy] = useState(false);
  const [fxFailed, setFxFailed] = useState(false);

  const loadFx = async () => {
    setFxBusy(true);
    setFxFailed(false);
    const r = await fetchFx(cur);
    setFxBusy(false);
    if (!r) return setFxFailed(true);
    const rounded = Math.round(r.rate * 10000) / 10000;
    set((p) => ({ ...p, params: own ? { ...p.params, skuFx: { code: cur, rate: rounded, date: r.date } } : { ...p.params, fxRate: rounded, fxDate: r.date } }));
  };

  const enterRate = (v: number | null) =>
    set((p) => ({
      ...p,
      params: own
        ? { ...p.params, skuFx: v && v > 0 ? { code: cur, rate: v, date: "entered by you" } : null }
        : { ...p.params, fxRate: v, fxDate: v === null ? null : "entered by you" },
    }));

  useEffect(() => {
    if (own && rate === null && !fxBusy && !fxFailed) void loadFx();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [own, rate, cur]);

  const qty = (sku: string) => project.skus?.[sku] ?? 0;
  const setQty = (sku: string, n: number) =>
    set((p) => {
      const next = { ...(p.skus ?? {}) };
      if (n > 0) next[sku] = Math.min(99, Math.round(n));
      else delete next[sku];
      return { ...p, skus: next };
    });

  const groups = useMemo(() => {
    const f = q.trim().toLowerCase();
    const match = (s: Sku) => !f || s.sku.toLowerCase().includes(f) || s.name.toLowerCase().includes(f);
    return (["QuickStarts", "Other services"] as const).map((g) => ({ name: g, list: items.filter((s) => s.group === g && match(s)) }));
  }, [items, q]);

  const submit = () => {
    const err = addCustomSku(draft);
    if (err) return setError(err);
    setError("");
    setAdding(false);
    setQty(draft.sku.trim(), 1);
    setDraft({ sku: "", name: "", fee: null });
  };

  const row = (s: Sku) => {
    const n = qty(s.sku);
    const line = est.skuLines.find((l) => l.sku === s.sku);
    return (
      <Fragment key={s.sku}>
        <tr className={n > 0 ? "pb-on" : ""}>
          <td className="pb-sku">{s.sku}</td>
          <td>
            <div className="pb-name">
              <strong>{s.name}</strong>
              {s.custom && <span className="chip-on">Custom</span>}
              {s.edited && <span className="chip-on edited">Fee edited</span>}
            </div>
            {s.summary && <div className="pb-sum">{s.summary}</div>}
            {s.note && <div className="pb-note">{s.note}</div>}
            {(s.includes.length > 0) && (
              <button className="link-btn" onClick={() => setOpen(open === s.sku ? "" : s.sku)} aria-expanded={open === s.sku}>
                {open === s.sku ? "Hide what is included" : "What is included"}
              </button>
            )}
            {open === s.sku && <ul className="pb-inc">{s.includes.map((t) => <li key={t}>{t}</li>)}</ul>}
          </td>
          <td className="pb-fee">
            {s.fee === null ? (
              <NumInput value={null} placeholder="Enter fee (USD)" width={130} onChange={(v) => setFee(s.sku, v)} />
            ) : (
              <FeeAmount
                shown={localSku(P, s.fee, cur)}
                currency={cur}
                label={`Fee for ${s.sku}`}
                onCommit={(local) => {
                  const usd = rate && rate !== 1 ? local / rate : local;
                  setFee(s.sku, Math.max(0, Math.round(usd)));
                }}
              />
            )}
          </td>
          <td className="pb-qty">
            {n === 0 ? (
              <button className="btn small primary" onClick={() => setQty(s.sku, 1)}>Add</button>
            ) : (
              <div className="qty-step" role="group" aria-label={`Quantity of ${s.sku}`}>
                <button className="btn small" aria-label={`Fewer ${s.sku}`} onClick={() => setQty(s.sku, n - 1)}>-</button>
                <span className="qty-n">{n}</span>
                <button className="btn small" aria-label={`More ${s.sku}`} onClick={() => setQty(s.sku, n + 1)}>+</button>
              </div>
            )}
          </td>
          <td className="r pb-total">{line && n > 0 ? (s.fee === null ? "No fee" : money(line.cost, cur)) : "-"}</td>
          <td className="pb-actions">
            {s.custom && <button className="link-btn danger" onClick={() => window.confirm(`Delete the custom SKU "${s.sku}" from the price book?`) && (deleteCustomSku(s.sku), setQty(s.sku, 0))}>Delete</button>}
          </td>
        </tr>
      </Fragment>
    );
  };

  return (
    <>
      <Card
        title="Price book"
        subtitle="Add any SKU to the scope and its fixed fee is added to the project total. Fees are USD list prices, converted to the scope currency."
        aside={<div className="pb-sumbox"><span>Added from the price book</span><strong>{money(est.skuCost, cur)}</strong></div>}
      >
        <div className="pb-totals">
          <div><span>Time and materials</span><strong>{money(est.totalCost - est.skuCost, cur)}</strong></div>
          <div><span>Price book SKUs ({est.skuLines.reduce((n, l) => n + l.qty, 0)})</span><strong>{money(est.skuCost, cur)}</strong></div>
          <div className="pb-grand"><span>Project total</span><strong>{money(est.totalCost, cur)}</strong></div>
        </div>
        <p className="pb-prov"><strong>Provisions:</strong> {PRICEBOOK_PROVISION}</p>
        {cur !== "USD" && (
          <div className="pb-fx">
            {rate !== null ? (
              <span>Fees are listed in USD and shown in {cur} at 1 USD = {rate} {cur}{own ? (P.skuFx?.date ? ` (indicative rate, ${P.skuFx.date})` : "") : P.fxDate ? ` (indicative rate, ${P.fxDate})` : ""}.</span>
            ) : fxBusy ? (
              <span>Looking up the USD to {cur} exchange rate...</span>
            ) : (
              <span>Enter the exchange rate from USD to {cur} so the fees can be converted.</span>
            )}
            <NumInput value={rate} step={0.0001} placeholder={`1 USD = ? ${cur}`} width={150} onChange={enterRate} />
            <button className="btn small" disabled={fxBusy} onClick={() => void loadFx()}>{fxBusy ? "Looking up..." : "Refresh rate"}</button>
            {!own && <span className="hint">This is the scope's exchange rate, so it also converts the hourly rates.</span>}
            {fxFailed && <span className="needs">Could not look up the rate. Enter it by hand.</span>}
          </div>
        )}
        {est.warnings.filter((w) => w.id.startsWith("sku-")).map((w) => <p key={w.id} className="needs">{w.text}</p>)}

        <div className="lib-toolbar">
          <input className="search" placeholder="Search SKUs" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn" onClick={() => setAdding((a) => !a)}>{adding ? "Cancel" : "+ Add custom SKU"}</button>
          <button className="btn" disabled={!hasFeeEdits()} onClick={() => window.confirm("Put every built-in SKU fee back to the published value?") && resetFees()}>Reset fee edits</button>
        </div>

        {adding && (
          <div className="lib-add">
            <h3>New SKU</h3>
            <div className="pb-add-grid">
              <label><span className="field-label">SKU</span><input autoFocus value={draft.sku} placeholder="e.g. PS-CUSTOM-01" onChange={(e) => setDraft({ ...draft, sku: e.target.value })} /></label>
              <label><span className="field-label">Description</span><input value={draft.name} placeholder="What the customer is buying" onChange={(e) => setDraft({ ...draft, name: e.target.value })} onKeyDown={(e) => e.key === "Enter" && submit()} /></label>
              <label><span className="field-label">Fee (USD)</span><NumInput value={draft.fee} width={130} onChange={(v) => setDraft({ ...draft, fee: v })} /></label>
            </div>
            {error && <p className="needs">{error}</p>}
            <div className="row"><button className="btn primary" onClick={submit}>Add to price book and scope</button></div>
          </div>
        )}

        {groups.map((g) => g.list.length > 0 && (
          <div key={g.name} className="pb-group">
            <h3>{g.name}</h3>
            <div className="tscroll">
              <table className="tbl pb">
                <thead><tr><th>SKU</th><th>Description</th><th>Fee</th><th>Quantity</th><th className="r">Added to total</th><th /></tr></thead>
                <tbody>{g.list.map(row)}</tbody>
              </table>
            </div>
          </div>
        ))}
        {groups.every((g) => g.list.length === 0) && <p className="empty small">No SKUs match.</p>}
      </Card>
    </>
  );
}
