import { beforeEach, describe, expect, it } from "vitest";
import { calculate } from "./engine";
import { newApp, newProject } from "./defaults";
import { addCustomSku, deleteCustomSku, setFee, SKU_MAP, _resetPricebookForTests } from "./pricebook";
import { includedItems } from "./narrative";

function scoped() {
  const p = newProject();
  p.migration = false;
  p.clientPm = true;
  p.params.pace = "medium";
  p.apps = [newApp({ name: "HR", type: "Workday", auth: true, qty: 1 })];
  return p;
}

beforeEach(() => _resetPricebookForTests());

describe("price book", () => {
  it("has the published QuickStart fees", () => {
    const fees = Object.fromEntries(["PS-ISC-FE", "PS-SAASMIS-QS", "PS-NERM-QS", "PS-STDSUITE-QS", "PS-BIZSUITE-QS", "PS-BIZPLUSSUITE-QS", "PS-SAB-BASE", "PS-SAB-PLUS", "PS-SAF-BASIC"].map((s) => [s, SKU_MAP.get(s)?.fee]));
    expect(fees).toEqual({ "PS-ISC-FE": 35000, "PS-SAASMIS-QS": 40000, "PS-NERM-QS": 65000, "PS-STDSUITE-QS": 95000, "PS-BIZSUITE-QS": 180000, "PS-BIZPLUSSUITE-QS": 245000, "PS-SAB-BASE": 50000, "PS-SAB-PLUS": 75000, "PS-SAF-BASIC": 50000 });
  });

  it("adds SKU fees to the total without changing hours or the daily rate, and without a fixed-price uplift", () => {
    const p = scoped();
    const base = calculate(p);
    p.skus = { "PS-ISC-FE": 1, "PS-SAB-BASE": 2 };
    const e = calculate(p);
    expect(e.skuCost).toBe(135000);
    expect(e.totalCost).toBeCloseTo(base.totalCost + 135000, 6);
    expect(e.totalHours).toBe(base.totalHours);
    expect(e.perDay).toBeCloseTo(base.perDay, 6);
    expect(e.ffp.cost).toBeCloseTo(base.totalCost * 1.3 + 135000, 6);
    expect(e.skuLines.map((l) => [l.sku, l.qty, l.cost])).toEqual([["PS-ISC-FE", 1, 35000], ["PS-SAB-BASE", 2, 100000]]);
    expect(includedItems(p, e).some(([t]) => t.includes("PS-ISC-FE"))).toBe(true);
  });

  it("converts fees to the scope currency", () => {
    const p = scoped();
    p.params.currency = "GBP";
    p.params.fxRate = 0.8;
    p.skus = { "PS-ISC-FE": 1 };
    expect(calculate(p).skuCost).toBe(28000);
  });

  it("converts USD fees into a native-currency rate card using its own exchange rate", () => {
    const p = scoped();
    p.params.rateLocation = "APAC - ANZ";
    p.params.currency = "AUD";
    p.skus = { "PS-ISC-FE": 2 };
    let e = calculate(p);
    expect(e.currency).toBe("AUD");
    expect(e.gaps.some((g) => g.id === "skufx" && g.step === "pricebook")).toBe(true);
    p.params.skuFx = { code: "EUR", rate: 0.9, date: null };
    expect(calculate(p).gaps.some((g) => g.id === "skufx")).toBe(true);
    p.params.skuFx = { code: "AUD", rate: 1.5, date: null };
    e = calculate(p);
    expect(e.gaps.some((g) => g.id === "skufx")).toBe(false);
    expect(e.skuLines[0].fee).toBe(52500);
    expect(e.skuCost).toBe(105000);
  });

  it("rounds converted fees to the nearest 100", () => {
    const p = scoped();
    p.params.currency = "EUR";
    p.params.fxRate = 0.9137;
    p.skus = { "PS-ISC-FE": 1, "PS-SAASMIS-QS": 1 };
    const e = calculate(p);
    expect(e.skuLines.map((l) => l.fee)).toEqual([32000, 36500]);
    expect(e.skuLines.every((l) => l.fee % 100 === 0)).toBe(true);
  });

  it("supports edited fees and custom SKUs, and warns when a SKU has no fee", () => {
    const p = scoped();
    p.skus = { "PS-HC-PP": 1 };
    expect(calculate(p).warnings.some((w) => w.id === "sku-PS-HC-PP")).toBe(true);
    setFee("PS-HC-PP", 12000);
    let e = calculate(p);
    expect(e.skuCost).toBe(12000);
    expect(e.warnings.some((w) => w.id === "sku-PS-HC-PP")).toBe(false);
    expect(SKU_MAP.get("PS-HC-PP")?.edited).toBe(true);

    expect(addCustomSku({ sku: "PS-X", name: "Custom", fee: 5000 })).toBeNull();
    expect(addCustomSku({ sku: "PS-X", name: "Again", fee: 1 })).toMatch(/exists/);
    p.skus = { "PS-X": 3 };
    e = calculate(p);
    expect(e.skuCost).toBe(15000);
    deleteCustomSku("PS-X");
    expect(calculate(p).skuCost).toBe(0);
  });
});
