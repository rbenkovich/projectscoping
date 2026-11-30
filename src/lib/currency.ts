import type { Params } from "./model";

const roundTo5 = (n: number) => Math.round(n / 5) * 5;

export function fxFor(p: Params): number {
  if (p.rateLocation || p.currency === "USD") return 1;
  return p.fxRate && p.fxRate > 0 ? p.fxRate : 1;
}

export function isConverted(p: Params): boolean {
  return !p.rateLocation && p.currency !== "USD";
}

export function localBlended(p: Params, migration: boolean): number {
  const usd = migration ? p.migrationRate : p.blended;
  const fx = fxFor(p);
  return fx === 1 ? usd : roundTo5(usd * fx);
}

export function localFixed(p: Params, usd: number): number {
  return p.rateLocation ? usd : Math.round(usd * fxFor(p));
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
