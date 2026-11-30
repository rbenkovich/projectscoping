import type { Project } from "../lib/model";

export const REGION_LABELS: Record<string, string> = {
  "AMS - US/CA": "United States / Canada",
  "AMS - Blended US/CA": "United States / Canada (blended)",
  "AMS - LATAM": "Latin America",
  "APAC - ANZ": "Australia / New Zealand",
  "APAC - Singapore/Hong Kong": "Singapore / Hong Kong",
  "EMEA - France": "France",
  "EMEA - Netherlands": "Netherlands",
  "EMEA - Nordics": "Nordics (Denmark, Finland, Norway, Sweden)",
  "EMEA - South Africa": "South Africa",
  "EMEA - Switzerland": "Switzerland",
  "EMEA - UK": "United Kingdom",
};

export const OTHER_REGION = "OTHER";

export const CURRENCIES: { code: string; name: string }[] = [
  { code: "USD", name: "US dollar" },
  { code: "CAD", name: "Canadian dollar" },
  { code: "EUR", name: "Euro" },
  { code: "GBP", name: "British pound" },
  { code: "AUD", name: "Australian dollar" },
  { code: "NZD", name: "New Zealand dollar" },
  { code: "CHF", name: "Swiss franc" },
  { code: "SGD", name: "Singapore dollar" },
  { code: "HKD", name: "Hong Kong dollar" },
  { code: "JPY", name: "Japanese yen" },
  { code: "CNY", name: "Chinese yuan" },
  { code: "INR", name: "Indian rupee" },
  { code: "AED", name: "UAE dirham" },
  { code: "SAR", name: "Saudi riyal" },
  { code: "ZAR", name: "South African rand" },
  { code: "SEK", name: "Swedish krona" },
  { code: "NOK", name: "Norwegian krone" },
  { code: "DKK", name: "Danish krone" },
  { code: "PLN", name: "Polish zloty" },
  { code: "CZK", name: "Czech koruna" },
  { code: "BRL", name: "Brazilian real" },
  { code: "MXN", name: "Mexican peso" },
  { code: "ILS", name: "Israeli shekel" },
  { code: "TRY", name: "Turkish lira" },
];

export function regionName(p: Project): string {
  const loc = p.params.rateLocation;
  if (loc) return REGION_LABELS[loc] ?? loc;
  return p.params.currency === "USD" ? "Blended rate (USD)" : `Blended rate converted to ${p.params.currency}`;
}
