import { describe, expect, it } from "vitest";
import { calculate } from "./engine";
import { fixFor, setAcknowledged, splitFlags } from "./flags";
import { newProject } from "./defaults";

describe("review flags", () => {
  it("moves a flag between open and acknowledged and back", () => {
    let p = newProject();
    p.contingency = 0.1;
    expect(splitFlags(p, calculate(p)).open.map((w) => w.id)).toContain("contingency");
    p = setAcknowledged(p, "contingency", true);
    const s = splitFlags(p, calculate(p));
    expect(s.open.map((w) => w.id)).not.toContain("contingency");
    expect(s.acknowledged.map((w) => w.id)).toContain("contingency");
    p = setAcknowledged(p, "contingency", false);
    expect(splitFlags(p, calculate(p)).open.map((w) => w.id)).toContain("contingency");
  });

  it("points a flag at the tab that fixes it", () => {
    expect(fixFor("contingency")).toEqual({ step: "refine", action: "Change contingency" });
    expect(fixFor("sku-X")?.step).toBe("pricebook");
    expect(fixFor("da")).toBeNull();
  });
});
