import { useState } from "react";
import { cleanLoginUrl, connectSalesforce, searchOpportunities, setSfSession, useSfSession, type SfOpportunity } from "../lib/sfconnect";
import { useSettings } from "../lib/settings";

export interface PickedOpp {
  id: string;
  name: string;
  accountId: string;
}

interface ConnectProps {
  onOpenSettings: () => void;
  onError: (message: string) => void;
  onDisconnect: () => void;
}

export function SalesforceConnection({ onOpenSettings, onError, onDisconnect }: ConnectProps) {
  const settings = useSettings();
  const session = useSfSession();
  const [busy, setBusy] = useState(false);
  const configured = settings.sfClientId.trim().length > 0;

  const connect = async () => {
    setBusy(true);
    onError("");
    try {
      await connectSalesforce(settings.sfLoginUrl, settings.sfClientId.trim());
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (session)
    return (
      <div className="rr-conn ok">
        <span><strong>Connected</strong> to {session.instanceUrl.replace(/^https?:\/\//, "")}</span>
        <button className="btn ghost small" onClick={() => { setSfSession(null); onDisconnect(); }}>Disconnect</button>
      </div>
    );
  if (configured)
    return (
      <div className="rr-conn">
        <span>Sign in to {cleanLoginUrl(settings.sfLoginUrl).replace(/^https?:\/\//, "")} with your Salesforce account.</span>
        <button className="btn primary" disabled={busy} onClick={() => void connect()}>{busy ? "Waiting for sign-in..." : "Connect to Salesforce"}</button>
      </div>
    );
  return (
    <div className="rr-conn warn">
      <span>Salesforce is not set up yet. Add your Connected App's Consumer Key in General settings, then come back.</span>
      <button className="btn" onClick={onOpenSettings}>Open settings</button>
    </div>
  );
}

interface PickerProps {
  opp: PickedOpp | null;
  initialTerm: string;
  onPick: (o: PickedOpp) => void;
  onClear: () => void;
  onError: (message: string) => void;
}

export function OpportunityPicker({ opp, initialTerm, onPick, onClear, onError }: PickerProps) {
  const session = useSfSession();
  const [term, setTerm] = useState(initialTerm);
  const [found, setFound] = useState<SfOpportunity[]>([]);
  const [busy, setBusy] = useState(false);

  const search = async () => {
    if (!session) return onError("Connect to Salesforce first.");
    setBusy(true);
    onError("");
    try {
      const r = await searchOpportunities(session, term);
      setFound(r);
      if (!r.length) onError("No opportunity matched. Try the customer name or paste the opportunity ID.");
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (opp)
    return (
      <div className="rr-conn ok">
        <span><strong>{opp.name || opp.id}</strong><em> {opp.id}</em></span>
        <button className="btn ghost small" onClick={onClear}>Change</button>
      </div>
    );
  return (
    <>
      <div className="qs-add">
        <input value={term} placeholder="Customer name, opportunity name or opportunity ID" disabled={!session} onChange={(e) => setTerm(e.target.value)} onKeyDown={(e) => e.key === "Enter" && term.trim() && void search()} aria-label="Find opportunity" />
        <button className="btn" disabled={!session || !term.trim() || busy} onClick={() => void search()}>{busy ? "Searching..." : "Find"}</button>
      </div>
      {found.length > 0 && (
        <ul className="rr-opps">
          {found.map((o) => (
            <li key={o.Id}>
              <button className="btn ghost" onClick={() => { onPick({ id: o.Id, name: o.Name, accountId: o.AccountId ?? "" }); setFound([]); }}>
                <strong>{o.Name}</strong>
                <span>{o.Account?.Name ?? "No account"} · {o.StageName} · closes {o.CloseDate}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
