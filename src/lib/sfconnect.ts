import { useSyncExternalStore } from "react";

export const SF_API = "v61.0";
const SESSION_KEY = "scoping-studio:sf-session";
const PKCE_KEY = "scoping-studio:sf-pkce:";
const MESSAGE = "scoping-studio:sf-auth";

export interface SfSession {
  accessToken: string;
  instanceUrl: string;
  loginUrl: string;
  at: number;
}

export class SfError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 0, code = "") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const callbackUrl = () => `${location.origin}${location.pathname}`;
export const cleanLoginUrl = (u: string) => (u.trim() || "https://login.salesforce.com").replace(/\/+$/, "");

function readSession(): SfSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as SfSession) : null;
  } catch {
    return null;
  }
}

let session = readSession();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export const getSfSession = () => session;
export const useSfSession = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), getSfSession);

export function setSfSession(s: SfSession | null) {
  session = s;
  try {
    if (s) sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* storage unavailable: the connection lasts until the page closes */
  }
  emit();
}

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const random = (n: number) => b64url(crypto.getRandomValues(new Uint8Array(n)));

export async function pkcePair() {
  const verifier = random(48);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return { verifier, challenge: b64url(new Uint8Array(digest)) };
}

/** Opens Salesforce sign-in in a popup and resolves once the popup hands the session back. */
export async function connectSalesforce(loginUrl: string, clientId: string): Promise<SfSession> {
  const base = cleanLoginUrl(loginUrl);
  const { verifier, challenge } = await pkcePair();
  const state = random(16);
  const redirect = callbackUrl();
  localStorage.setItem(PKCE_KEY + state, JSON.stringify({ verifier, loginUrl: base, clientId, redirect, at: Date.now() }));
  const url = `${base}/services/oauth2/authorize?${new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirect,
    code_challenge: challenge,
    code_challenge_method: "S256",
    scope: "api refresh_token",
    state,
  })}`;
  const win = window.open(url, "scoping-studio-sf", "width=520,height=680");
  if (!win) {
    localStorage.removeItem(PKCE_KEY + state);
    throw new SfError("The sign-in window was blocked. Allow pop-ups for this page and try again.");
  }
  return new Promise<SfSession>((resolve, reject) => {
    const done = () => {
      window.removeEventListener("message", onMessage);
      clearInterval(watch);
      localStorage.removeItem(PKCE_KEY + state);
    };
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== location.origin || ev.data?.type !== MESSAGE) return;
      done();
      if (ev.data.error) reject(new SfError(String(ev.data.error)));
      else {
        setSfSession(ev.data.session as SfSession);
        resolve(ev.data.session as SfSession);
      }
    };
    const watch = setInterval(() => {
      if (win.closed) {
        done();
        reject(new SfError("The sign-in window was closed before it finished."));
      }
    }, 600);
    window.addEventListener("message", onMessage);
  });
}

/**
 * Runs inside the sign-in popup after Salesforce redirects back with a code.
 * Returns true when this page load was that redirect, so the app should not start.
 */
export async function completeSalesforceLogin(): Promise<boolean> {
  const q = new URLSearchParams(location.search);
  const state = q.get("state");
  const pending = state ? localStorage.getItem(PKCE_KEY + state) : null;
  if (!state || !pending || !(q.get("code") || q.get("error"))) return false;
  const reply = (payload: Record<string, unknown>) => {
    window.opener?.postMessage({ type: MESSAGE, ...payload }, location.origin);
    document.body.textContent = payload.error ? `Salesforce sign-in failed: ${payload.error}` : "Connected to Salesforce. You can close this window.";
    setTimeout(() => window.close(), 400);
  };
  try {
    if (q.get("error")) throw new SfError(q.get("error_description") || q.get("error") || "Sign-in was declined.");
    const { verifier, loginUrl, clientId, redirect } = JSON.parse(pending) as { verifier: string; loginUrl: string; clientId: string; redirect: string };
    const res = await fetch(`${loginUrl}/services/oauth2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code: q.get("code") ?? "", client_id: clientId, redirect_uri: redirect, code_verifier: verifier }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.access_token) throw new SfError(body.error_description || body.error || `Salesforce returned ${res.status}.`, res.status);
    reply({ session: { accessToken: body.access_token, instanceUrl: body.instance_url, loginUrl, at: Date.now() } satisfies SfSession });
  } catch (e) {
    const m = (e as Error).message;
    reply({ error: /failed to fetch|networkerror/i.test(m) ? "Salesforce blocked the request. Add this page's address to Setup, CORS and to the Connected App's callback URLs." : m });
  }
  return true;
}

async function call<T>(s: SfSession, path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${s.instanceUrl}/services/data/${SF_API}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${s.accessToken}`, "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });
  } catch {
    throw new SfError("Could not reach Salesforce. Add this page's address under Setup, CORS (Allowed Origins) and try again.");
  }
  const body = await res.json().catch(() => null);
  if (res.status === 401) {
    setSfSession(null);
    throw new SfError("The Salesforce session has expired. Connect again.", 401, "SESSION_EXPIRED");
  }
  if (!res.ok) {
    const first = Array.isArray(body) ? body[0] : body;
    throw new SfError(first?.message || `Salesforce returned ${res.status}.`, res.status, first?.errorCode || "");
  }
  return body as T;
}

export const soql = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

export async function sfQuery<T>(s: SfSession, query: string): Promise<T[]> {
  const r = await call<{ records: T[] }>(s, `/query?q=${encodeURIComponent(query)}`);
  return r.records;
}

export async function sfCreate(s: SfSession, object: string, fields: Record<string, unknown>): Promise<string> {
  const r = await call<{ id: string; success: boolean }>(s, `/sobjects/${object}`, { method: "POST", body: JSON.stringify(fields) });
  return r.id;
}

export interface SfOpportunity {
  Id: string;
  Name: string;
  StageName: string;
  CloseDate: string;
  AccountId: string | null;
  Account: { Name: string } | null;
}

const OPP_FIELDS = "SELECT Id, Name, StageName, CloseDate, AccountId, Account.Name FROM Opportunity";
const OPP_ID = /^006[A-Za-z0-9]{12}([A-Za-z0-9]{3})?$/;

export async function searchOpportunities(s: SfSession, term: string): Promise<SfOpportunity[]> {
  const t = term.trim();
  if (!t) return [];
  const where = OPP_ID.test(t) ? `Id = '${soql(t)}'` : `Name LIKE '%${soql(t)}%' OR Account.Name LIKE '%${soql(t)}%'`;
  return sfQuery<SfOpportunity>(s, `${OPP_FIELDS} WHERE ${where} ORDER BY LastModifiedDate DESC LIMIT 15`);
}

export interface SfExistingRequest {
  Id: string;
  Name: string;
  pse__Resource_Role__c: string | null;
}

export async function existingRequests(s: SfSession, oppId: string): Promise<SfExistingRequest[]> {
  return sfQuery<SfExistingRequest>(s, `SELECT Id, Name, pse__Resource_Role__c FROM pse__Resource_Request__c WHERE pse__Opportunity__c = '${soql(oppId)}' LIMIT 50`);
}

export const recordUrl = (s: SfSession, id: string) => `${s.instanceUrl.replace(/\.my\.salesforce\.com$/, ".lightning.force.com")}/${id}`;

export interface SfExistingProject {
  Id: string;
  Name: string;
}

export async function existingProjects(s: SfSession, oppId: string): Promise<SfExistingProject[]> {
  return sfQuery<SfExistingProject>(s, `SELECT Id, Name FROM pse__Proj__c WHERE pse__Opportunity__c = '${soql(oppId)}' LIMIT 20`);
}
