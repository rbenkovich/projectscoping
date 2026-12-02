export type Grid = (string | number | boolean | Date | null)[][];

export const cell = (g: Grid, a1: string) => {
  const m = /^([A-Z]+)(\d+)$/.exec(a1)!;
  const col = m[1].split("").reduce((s, ch) => s * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  return g[Number(m[2]) - 1]?.[col] ?? null;
};

export const numOrNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
export const yes = (v: unknown) => typeof v === "string" && v.trim().toLowerCase() === "yes";
