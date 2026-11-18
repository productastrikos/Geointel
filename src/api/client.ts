import type { AuthTokens, AuthUser } from '@shared';

/** Production builds default to the same host the page was served from, on the API port (4361), so a
 *  build made without VITE_API_URL still talks to the right backend. Dev keeps localhost:4000. */
const PROD_API_PORT = 4361;
const API_URL: string = (import.meta.env.VITE_API_URL as string | undefined)
  ?? (import.meta.env.PROD ? `${window.location.protocol}//${window.location.hostname}:${PROD_API_PORT}` : 'http://localhost:4000');

interface Session {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

const SESSION_KEY = 'geointel-session';

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

export function saveSession(session: Session | null) {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

let refreshPromise: Promise<boolean> | null = null;

async function tryRefresh(): Promise<boolean> {
  const session = loadSession();
  if (!session) return false;
  if (!refreshPromise) {
    refreshPromise = fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    })
      .then(async (res) => {
        if (!res.ok) return false;
        const tokens = (await res.json()) as AuthTokens;
        saveSession({ ...session, accessToken: tokens.accessToken, refreshToken: tokens.refreshToken });
        return true;
      })
      .catch(() => false)
      .finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch(path: string, init: RequestInit = {}, retry = true): Promise<Response> {
  const session = loadSession();
  const headers = new Headers(init.headers);
  if (session) headers.set('Authorization', `Bearer ${session.accessToken}`);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  const res = await fetch(`${API_URL}${path}`, { ...init, headers });

  if (res.status === 401 && retry && session) {
    const ok = await tryRefresh();
    if (ok) return apiFetch(path, init, false);
    saveSession(null);
    window.location.href = '/login';
  }
  return res;
}

export async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(path, init);
  if (!res.ok) {
    const body = await res.json().catch(() => ({ message: res.statusText }));
    throw new ApiError(res.status, body.message ?? 'Request failed.');
  }
  return res.json() as Promise<T>;
}

export async function login(email: string, password: string): Promise<Session> {
  const res = await fetch(`${API_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ message: 'Login failed.' }));
    throw new ApiError(res.status, body.message ?? 'Login failed.');
  }
  const data = (await res.json()) as AuthTokens & { user: AuthUser };
  const session: Session = { accessToken: data.accessToken, refreshToken: data.refreshToken, user: data.user };
  saveSession(session);
  return session;
}

export async function logout() {
  const session = loadSession();
  if (session) {
    await fetch(`${API_URL}/auth/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.accessToken}` },
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    }).catch(() => {});
  }
  saveSession(null);
}

/** No `token` query param (brief §10: a JWT in a URL ends up in server access logs, proxy logs and
 * the browser's own history/devtools — none of which redact query strings the way this app's own
 * request logger redacts the `Authorization` header). The caller sends the access token as this
 * socket's first message instead — see `useLiveUpdates.ts`'s `onopen`. */
export function wsUrl(hazard: string): string {
  const prodWs = `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.hostname}:${PROD_API_PORT}/ws`;
  const base = (import.meta.env.VITE_WS_URL as string | undefined) ?? (import.meta.env.PROD ? prodWs : 'ws://localhost:4000/ws');
  return `${base}?hazard=${hazard}`;
}

export { API_URL };
export type { Session };
