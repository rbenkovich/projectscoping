import { LOCATION_RATES } from "../data/ratecard";
import type { Params } from "./model";

export const roundTo5 = (n: number) => Math.round(n / 5) * 5;

export function isConverted(p: Params): boolean {
  if (p.currency === "USD") return false;
  const card = p.rateLocation ? LOCATION_RATES.find((l) => l.location === p.rateLocation) : undefined;
  return !card || card.currency === "USD";
}

export function fxFor(p: Params): number {
  if (!isConverted(p)) return 1;
  return p.fxRate && p.fxRate > 0 ? p.fxRate : 1;
}

/** USD to quote currency rate for price book fees, or null when one is still needed. */
export function skuRate(p: Params, currency: string): number | null {
  if (currency === "USD") return 1;
  if (isConverted(p)) return p.fxRate && p.fxRate > 0 ? p.fxRate : null;
  return p.skuFx && p.skuFx.code === currency && p.skuFx.rate > 0 ? p.skuFx.rate : null;
}

export function localSku(p: Params, usd: number, currency: string): number {
  const r = skuRate(p, currency);
  return r === null || r === 1 ? usd : Math.round((usd * r) / 100) * 100;
}

export function localBlended(p: Params, migration: boolean): number {
  const usd = migration ? p.migrationRate : p.blended;
  const fx = fxFor(p);
  return fx === 1 ? usd : roundTo5(usd * fx);
}

export function localFixed(p: Params, usd: number): number {
  return isConverted(p) ? Math.round(usd * fxFor(p)) : usd;
}

export async function fetchFx(code: string): Promise<{ rate: number; date: string } | null> {
  if (code === "USD") return { rate: 1, date: new Date().toISOString().slice(0, 10) };
  const get = async (url: string) => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 7000);
    try {
      const r = await fetch(url, { signal: ctl.signal });
      return r.ok ? await r.json() : null;
    } catch {
      return null;
    } finally {
      clearTimeout(t);
    }
  };
  const a = await get(`https://api.frankfurter.dev/v1/latest?base=USD&symbols=${code}`);
  if (a?.rates?.[code]) return { rate: a.rates[code], date: a.date };
  const b = await get("https://open.er-api.com/v6/latest/USD");
  if (b?.rates?.[code]) return { rate: b.rates[code], date: String(b.time_last_update_utc ?? "").slice(5, 16) || new Date().toISOString().slice(0, 10) };
  return null;
}
