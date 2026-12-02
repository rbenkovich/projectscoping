import { customConnectors } from "./connectorstore";
import { customSkus } from "./pricebook";
import type { Project } from "./model";

const PREFIX = "#share=";

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([data as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

const toB64Url = (b: Uint8Array) => {
  let s = "";
  b.forEach((c) => (s += String.fromCharCode(c)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromB64Url = (s: string) => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

export function sharable(p: Project): Project {
  const used = new Set(p.apps.map((a) => a.type));
  const custom = customConnectors().filter((c) => used.has(c.name));
  const skus = customSkus().filter((c) => (p.skus?.[c.sku] ?? 0) > 0);
  return { ...p, ...(custom.length ? { customConnectors: custom } : {}), ...(skus.length ? { customSkus: skus } : {}), logo: null, logoAuto: undefined, customer: { ...p.customer, status: p.customer.status === "fetching" ? "idle" : p.customer.status } };
}

export async function encodeScope(p: Project): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(sharable(p)));
  return toB64Url(await pipe(json, new CompressionStream("deflate-raw")));
}

export async function decodeScope(payload: string): Promise<Project> {
  const raw = await pipe(fromB64Url(payload), new DecompressionStream("deflate-raw"));
  const obj = JSON.parse(new TextDecoder().decode(raw)) as Project;
  if (!obj || typeof obj !== "object" || !Array.isArray(obj.apps) || !obj.params) throw new Error("Not a scope");
  return obj;
}

export async function shareLink(p: Project): Promise<string> {
  return `${location.origin}${location.pathname}${PREFIX}${await encodeScope(p)}`;
}

export function payloadFromHash(hash: string): string | null {
  return hash.startsWith(PREFIX) ? hash.slice(PREFIX.length) : null;
}
