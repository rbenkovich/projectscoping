import { afterEach, describe, expect, it } from "vitest";
import { addConnector, CONNECTOR_MAP, deleteConnector, resetAllEdits, resetConnector, updateConnector, _resetStoreForTests } from "./connectorstore";
import { calculate } from "./engine";
import { newApp, newProject } from "./defaults";

function proj(type: string) {
  const p = newProject();
  p.migration = false;
  p.clientPm = true;
  p.params.pace = "medium";
  p.apps = [newApp({ name: "HR", type: "Workday", auth: true, qty: 1 }), newApp({ name: "X", type, qty: 3, lcm: true })];
  return p;
}

afterEach(() => _resetStoreForTests());

describe("connector library edits", () => {
  it("lets you add a connector and use it in an estimate", () => {
    expect(addConnector({ name: "Acme HR (REST)", s: 3, p: 2, c: 2, w: 0, l: 2, a: 2, lic: true, va: false, mig: null })).toBeNull();
    expect(CONNECTOR_MAP.get("Acme HR (REST)")?.custom).toBe(true);
    const e = calculate(proj("Acme HR (REST)"));
    expect(e.gaps.some((g) => g.id.endsWith("-type"))).toBe(false);
    expect(e.licensed).toContain("Acme HR (REST)");
    expect(addConnector({ name: "acme hr (rest)", s: 1, p: 1, c: 1, w: 1, l: 1, a: 1, lic: false, va: false, mig: null })).toMatch(/already exists/);
    expect(addConnector({ name: "  ", s: 1, p: 1, c: 1, w: 1, l: 1, a: 1, lic: false, va: false, mig: null })).toMatch(/name/);
    deleteConnector("Acme HR (REST)");
    expect(CONNECTOR_MAP.has("Acme HR (REST)")).toBe(false);
  });

  it("edits a built-in connector, reprices, and resets", () => {
    const before = calculate(proj("LDAP")).totalHours;
    updateConnector("LDAP", { s: 3, l: 3 });
    expect(CONNECTOR_MAP.get("LDAP")?.edited).toBe(true);
    expect(calculate(proj("LDAP")).totalHours).toBeGreaterThan(before);
    updateConnector("LDAP", { s: 1, l: 1 });
    expect(CONNECTOR_MAP.get("LDAP")?.edited).toBeUndefined();
    expect(calculate(proj("LDAP")).totalHours).toBe(before);

    updateConnector("LDAP", { s: 4 });
    resetConnector("LDAP");
    expect(CONNECTOR_MAP.get("LDAP")?.s).toBe(1);
    updateConnector("JDBC", { p: 4 });
    resetAllEdits();
    expect(CONNECTOR_MAP.get("JDBC")?.p).toBe(2);
  });
});
