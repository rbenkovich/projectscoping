const STOP_WORDS = /\b(scoping|scope|project|phase|inc|ltd|llc|pty|plc|corp|corporation|limited|group|the|co|company)\b/g;

export function guessDomain(name: string): string {
  const base = name.toLowerCase().replace(STOP_WORDS, "").replace(/[^a-z0-9]+/g, "");
  return base ? `${base}.com` : "";
}

export function cleanDomain(input: string): string {
  return input.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/^www\./, "").split(/[/?#\s]/)[0];
}

export function customerFromTitle(title: string): string {
  return title.replace(/\s+(scoping|scope|project)\s*$/i, "").trim();
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

function decodes(src: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth >= 16);
    img.onerror = () => resolve(false);
    img.src = src;
  });
}

export const LOGO_MAX = 600;
const MIN_GOOD = 200;

const isVector = (url: string) => /\.svg(\?|#|$)/i.test(url) || /Special:FilePath\/[^?]*\.svg/i.test(url);

const proxyUrl = (target: string, vector: boolean) =>
  `https://images.weserv.nl/?url=${encodeURIComponent(target)}&output=png&w=${LOGO_MAX}&h=${LOGO_MAX}&fit=inside${vector ? "" : "&we"}`;

/**
 * Loads an image through CORS-friendly proxies that also rasterise SVG, so any website's logo can be read in the browser.
 * Sites that refuse the first proxy are tried again through DuckDuckGo's image cache, which they usually allow.
 */
async function loadRemote(url: string, ms = 9000): Promise<{ url: string; w: number; h: number } | null> {
  const vector = isVector(url);
  const direct = await loadBlob(proxyUrl(url.replace(/^https?:\/\//, ""), vector), ms);
  if (direct || vector) return direct;
  return loadBlob(proxyUrl(`https://external-content.duckduckgo.com/iu/?u=${encodeURIComponent(url)}&f=1`, false), ms);
}

async function loadBlob(src: string, ms: number, fallbackHeader = false): Promise<{ url: string; w: number; h: number } | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(src, { signal: ctl.signal });
    if (!res.ok || (fallbackHeader && res.headers.get("x-icon-fallback") === "true")) return null;
    const blob = await res.blob();
    if (blob.size < 200 || !blob.type.startsWith("image/")) return null;
    const url = await blobToDataUrl(blob);
    const dims = await imageSize(url);
    return dims && dims.w >= 16 ? { url, ...dims } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function imageSize(src: string): Promise<{ w: number; h: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

const usable = (i: { w: number; h: number }) => Math.max(i.w, i.h) >= MIN_GOOD && Math.max(i.w, i.h) / Math.max(1, Math.min(i.w, i.h)) <= 6;

/** A transparent logo drawn in white or pale colours is made for dark backgrounds and disappears on paper. */
function isPaleOnTransparent(src: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const size = 48;
        const c = document.createElement("canvas");
        c.width = c.height = size;
        const g = c.getContext("2d", { willReadFrequently: true })!;
        g.drawImage(img, 0, 0, size, size);
        const d = g.getImageData(0, 0, size, size).data;
        let clear = 0;
        let solid = 0;
        let light = 0;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] < 40) clear++;
          else if (d[i + 3] > 128) {
            solid++;
            if ((0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255 > 0.88) light++;
          }
        }
        resolve(clear / (size * size) > 0.15 && solid >= 10 && light / solid > 0.9);
      } catch {
        resolve(false);
      }
    };
    img.onerror = () => resolve(false);
    img.src = src;
  });
}

interface Loaded {
  url: string;
  w: number;
  h: number;
}

/** The sharpest logo for a website. Images read from the site itself come first, then icon services as a last resort. */
export async function fetchLogo(domainInput: string, hints: string[] = []): Promise<string | null> {
  const domain = cleanDomain(domainInput);
  if (!domain || !domain.includes(".")) return null;
  const urls = [...new Set(hints)].slice(0, 6);
  const [fromSite, google, icon] = await Promise.all([
    Promise.all(urls.map((u) => loadRemote(u))),
    loadRemote(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=256`),
    loadBlob(`https://icon.horse/icon/${encodeURIComponent(domain)}`, 8000, true),
  ]);
  const ranked = [...fromSite, google && Math.max(google.w, google.h) >= 64 ? google : null, icon].filter((x): x is Loaded => !!x);
  const sharp = ranked.filter(usable);
  for (const cand of sharp) if (!(await isPaleOnTransparent(cand.url))) return cand.url;
  if (sharp[0]) return sharp[0].url;
  const biggest = [...ranked].sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h))[0];
  return biggest?.url ?? null;
}

const norm = (v: string) => v.toLowerCase().replace(STOP_WORDS, "").replace(/[^a-z0-9]+/g, "");

async function suggestDomains(name: string): Promise<string[]> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 6000);
  try {
    const res = await fetch(`https://autocomplete.clearbit.com/v1/companies/suggest?query=${encodeURIComponent(name)}`, { signal: ctl.signal });
    if (!res.ok) return [];
    const list = (await res.json()) as { name?: string; domain?: string }[];
    const want = norm(name);
    const ranked = list
      .filter((x) => x.domain)
      .map((x, i) => ({ d: x.domain as string, rank: norm(x.name ?? "") === want ? -1 : i }))
      .sort((a, b) => a.rank - b.rank);
    return ranked.map((x) => x.d);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function findLogoByName(name: string): Promise<{ domain: string; logo: string } | null> {
  const guess = guessDomain(name);
  const candidates = [...new Set([...(await suggestDomains(name)).slice(0, 3), ...(guess ? [guess] : [])])];
  for (const domain of candidates) {
    const logo = await fetchLogo(domain);
    if (logo) return { domain, logo };
  }
  return null;
}

export async function logoFromFile(file: Blob): Promise<string | null> {
  if (file.size > 3_000_000) return null;
  const url = await blobToDataUrl(file);
  return (await decodes(url)) ? url : null;
}

type RGB = [number, number, number];

function rgbToHsl([r, g, b]: RGB): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): RGB {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

const toHex = (c: RGB) => "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
function fromHex(hex: string): RGB {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((i) => Math.round(a[i] * (1 - t) + b[i] * t)) as RGB;

function luminance([r, g, b]: RGB) {
  const f = (v: number) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function extractBrandColor(dataUrl: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const size = 48;
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;
        const buckets = new Map<string, { n: number; rgb: RGB; score: number }>();
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 200) continue;
          const rgb: RGB = [data[i], data[i + 1], data[i + 2]];
          const [, s, l] = rgbToHsl(rgb);
          if (l > 0.93 || l < 0.08) continue;
          const key = rgb.map((v) => Math.round(v / 24)).join(",");
          const b = buckets.get(key) ?? { n: 0, rgb, score: 0 };
          b.n++;
          b.score += 0.15 + s;
          buckets.set(key, b);
        }
        const best = [...buckets.values()].sort((a, b) => b.score - a.score)[0];
        if (!best) return resolve(null);
        const [h, s, l] = rgbToHsl(best.rgb);
        if (s < 0.12) return resolve(null);
        resolve(toHex(hslToRgb(h, Math.min(0.85, Math.max(0.35, s)), Math.min(0.5, Math.max(0.22, l)))));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

export function isHex(v: string | null | undefined): v is string {
  return !!v && /^#[0-9a-f]{6}$/i.test(v);
}

export function themeVars(brand: string | null): Record<string, string> {
  if (!isHex(brand)) return {};
  let [h, s, l] = rgbToHsl(fromHex(brand));
  let rgb = hslToRgb(h, s, l);
  while (luminance(rgb) > 0.2 && l > 0.15) {
    l -= 0.02;
    rgb = hslToRgb(h, s, l);
  }
  const white: RGB = [255, 255, 255];
  const base: RGB = [244, 246, 251];
  return {
    "--blue": toHex(rgb),
    "--blue-hover": toHex(mix(rgb, [0, 0, 0], 0.18)),
    "--blue-soft": toHex(mix(rgb, white, 0.9)),
    "--bg": toHex(mix(base, rgb, 0.035)),
    "--tint": toHex(mix(white, rgb, 0.05)),
  };
}

export const THEME_KEYS = ["--blue", "--blue-hover", "--blue-soft", "--bg", "--tint"];
