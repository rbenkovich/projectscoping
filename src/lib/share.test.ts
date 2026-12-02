import { describe, expect, it } from "vitest";
import { newApp, newProject } from "./defaults";
import { decodeScope, encodeScope } from "./share";

describe("sharing a scope", () => {
  it("round-trips a scope through a compact link payload, without the logo", async () => {
    const p = newProject();
    p.title = "Acme";
    p.logo = "data:image/png;base64," + "A".repeat(20000);
    p.migration = false;
    p.apps = [newApp({ name: "AD", type: "Microsoft Active Directory", auth: true, qty: 3 })];
    p.contacts = [{ id: "c1", name: "Alex Rivers", title: "CIO", role: "Executive sponsor", email: "alex@acme.com", phone: "", notes: "" }];
    const payload = await encodeScope(p);
    expect(payload.length).toBeLessThan(3000);
    const back = await decodeScope(payload);
    expect(back.title).toBe("Acme");
    expect(back.logo).toBeNull();
    expect(back.apps[0].qty).toBe(3);
    expect(back.contacts[0].email).toBe("alex@acme.com");
  });

  it("rejects text that is not a scope", async () => {
    await expect(decodeScope("not-a-scope")).rejects.toThrow();
  });
});
