import { describe, expect, it } from "vitest";
import { countryCodeFromName, countryOfDomain, domainSuffixes } from "./geo";

describe("geo helpers", () => {
  it("reads countries from domain endings", () => {
    expect(countryOfDomain("www.westpac.co.nz")).toBe("NZ");
    expect(countryOfDomain("telstra.com.au")).toBe("AU");
    expect(countryOfDomain("bbc.co.uk")).toBe("GB");
    expect(countryOfDomain("vodafone.es")).toBe("ES");
    expect(countryOfDomain("example.com")).toBeNull();
    expect(countryOfDomain("example.io")).toBeNull();
    expect(countryOfDomain("example.co")).toBeNull();
  });

  it("maps names to codes", () => {
    expect(countryCodeFromName("Australia")).toBe("AU");
    expect(countryCodeFromName("USA")).toBe("US");
    expect(countryCodeFromName("")).toBeNull();
  });

  it("lists the endings a business in a country would use", () => {
    expect(domainSuffixes("AU")[0]).toBe("com.au");
    expect(domainSuffixes("NZ", "University of Otago")[0]).toBe("ac.nz");
    expect(domainSuffixes(null)).toEqual(["com"]);
  });
});
