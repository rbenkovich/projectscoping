import type { Project } from "../lib/model";
import { COUNTRY_BY_CODE } from "./countries";

export function regionName(p: Project): string {
  const country = p.region ? COUNTRY_BY_CODE[p.region]?.name : undefined;
  if (country) return country;
  return p.params.currency === "USD" ? "Blended rate (USD)" : `Blended rate converted to ${p.params.currency}`;
}
