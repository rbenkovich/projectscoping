import { describe, expect, it } from "vitest";
import { calculate } from "./engine";
import { newApp, newProject } from "./defaults";
import { costParagraph } from "./narrative";

describe("fixed-price option in the quote", () => {
  it("is left out unless requested", () => {
    const p = newProject();
    p.migration = false;
    p.clientPm = true;
    p.params.pace = "medium";
    p.apps = [newApp({ name: "HR", type: "Workday", auth: true, qty: 1 })];
    const e = calculate(p);
    expect(costParagraph(e)).not.toMatch(/fixed-price/i);
    expect(costParagraph(e, true)).toMatch(/fixed-price option/i);
    p.skus = { "PS-ISC-FE": 1 };
    const e2 = calculate(p);
    expect(costParagraph(e2)).not.toMatch(/fixed-price/i);
    expect(costParagraph(e2)).toMatch(/Fixed-fee packages add/);
    expect(costParagraph(e2, true)).toMatch(/fixed-price option/i);
  });
});
