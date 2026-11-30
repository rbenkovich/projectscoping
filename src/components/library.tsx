import { useMemo, useState } from "react";
import { CONNECTORS } from "../data/connectors";
import { Card } from "./controls";

const T = ["", "Low", "Med", "High", "Multi"];

export function LibraryView({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const list = useMemo(() => CONNECTORS.filter((c) => c.name.toLowerCase().includes(q.toLowerCase())), [q]);
  return (
    <Card
      title="Connector library"
      subtitle="Complexity per connector type, as defined in the 4.2 worksheet. These values decide the hours for every application you add."
      aside={<button className="btn primary" onClick={onClose}>Back to scoping</button>}
    >
      <input className="search" placeholder="Search connectors" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="tscroll">
        <table className="tbl">
          <thead><tr><th>Connector</th><th>Source</th><th>Provisioning</th><th>Certs</th><th>Password</th><th>LCM</th><th>Access Req</th><th>License</th><th>VA?</th></tr></thead>
          <tbody>
            {list.map((c) => (
              <tr key={c.name}>
                <td>{c.name}</td>
                <td>{T[c.s] || "-"}</td><td>{T[c.p] || "-"}</td><td>{T[c.c] || "-"}</td><td>{T[c.w] || "-"}</td><td>{T[c.l] || "-"}</td><td>{T[c.a] || "-"}</td>
                <td>{c.lic ? "Yes" : ""}</td><td>{c.va ? "Maybe" : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
