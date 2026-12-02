import { money, num } from "../lib/format";
import type { SfdcOpportunity } from "../lib/salesforce";

export function SfdcDialog({ opp, onClose }: { opp: SfdcOpportunity; onClose: () => void }) {
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal sfdc" role="dialog" aria-modal="true" aria-labelledby="sfdc-title" onMouseDown={(e) => e.stopPropagation()}>
        <h2 id="sfdc-title">Create Salesforce Opportunity</h2>
        <p className="hint">Preview of what will be created. The Salesforce connection is coming soon.</p>
        <table className="tbl mini">
          <tbody>
            <tr><td>Opportunity</td><td className="r">{opp.name}</td></tr>
            <tr><td>Account</td><td className="r">{opp.account}</td></tr>
            <tr><td>Amount</td><td className="r">{money(opp.amount, opp.currency)}</td></tr>
            <tr><td>Effort</td><td className="r">{opp.closeNote}</td></tr>
          </tbody>
        </table>
        <div className="chips-label">Quote lines</div>
        <table className="tbl mini">
          <thead><tr><th>Product</th><th className="r">Hours</th><th className="r">Rate</th><th className="r">Total</th></tr></thead>
          <tbody>
            {opp.lines.map((l) => (
              <tr key={l.product}>
                <td>{l.product}{l.sku && <div className="hint">{l.sku}</div>}</td>
                <td className="r">{l.hours ? num(l.hours) : "-"}</td>
                <td className="r">{money(l.unitPrice, opp.currency)}</td>
                <td className="r">{money(l.total, opp.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="modal-foot">
          <button className="btn ghost" onClick={onClose}>Close</button>
          <button className="btn primary" disabled title="Available once Salesforce sign-in is connected">Create in Salesforce</button>
        </div>
      </div>
    </div>
  );
}
