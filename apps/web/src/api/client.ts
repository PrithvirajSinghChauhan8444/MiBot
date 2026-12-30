import { defaultCodeForStatus, userMessageForCode } from './errors';

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
export const USE_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true';

const TOKEN_STORAGE_KEY = 'me2_web_auth_token';
const WORKSPACE_CACHE_STORAGE_KEY = 'me2_workspace_sync_v1';
let sessionToken: string | undefined;
if (typeof window !== 'undefined') {
  window.localStorage.removeItem(TOKEN_STORAGE_KEY);
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function getAuthToken(): string | undefined {
  if (sessionToken) return sessionToken;
  const envToken = import.meta.env.VITE_WEB_AUTH_TOKEN;
  if (typeof envToken === 'string' && envToken.trim()) {
    return envToken.trim();
  }
  return undefined;
}

export function setAuthToken(token: string): void {
  if (typeof window === 'undefined') return;
  const trimmed = token.trim();
  const previousToken = sessionToken ?? getAuthToken();
  sessionToken = trimmed || undefined;
  window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  try {
    window.sessionStorage.removeItem(WORKSPACE_CACHE_STORAGE_KEY);
  } catch {
    // Auth changes still proceed when browser storage is unavailable.
  }
  void fetch(buildApiUrl('/api/auth/session'), {
    method: trimmed ? 'POST' : 'DELETE',
    credentials: 'include',
    headers: trimmed || previousToken
      ? { Authorization: `Bearer ${trimmed || previousToken}` }
      : undefined,
  }).then((response) => {
    if (response.ok && sessionToken === (trimmed || undefined)) {
      sessionToken = undefined;
    }
  }).catch(() => {
    // Keep the token only in memory if the cookie exchange is unavailable.
  });
}

export function buildApiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalized}`;
}

export function buildApiWebSocketUrl(
  path: string,
  params?: Record<string, string | undefined>
): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const httpBase =
    API_BASE_URL && API_BASE_URL.trim()
      ? new URL(API_BASE_URL, window.location.href)
      : new URL(window.location.href);
  const protocol = httpBase.protocol === 'https:' ? 'wss:' : 'ws:';
  const basePath = httpBase.pathname.replace(/\/+$/, '');
  const url = new URL(`${protocol}//${httpBase.host}${basePath}${normalized}`);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value) url.searchParams.set(key, value);
    }
  }
  return url.toString();
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  token?: string;
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const { body, headers: extraHeaders, token, ...rest } = options;
  const headers = new Headers(extraHeaders);
  const authToken = token ?? getAuthToken();

  if (authToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }

  let serializedBody: BodyInit | undefined;
  if (body !== undefined) {
    if (typeof body === 'string' || body instanceof FormData || body instanceof Blob) {
      serializedBody = body;
    } else {
      if (!headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      serializedBody = JSON.stringify(body);
    }
  }

  const response = await fetch(buildApiUrl(path), {
    ...rest,
    headers,
    credentials: 'include',
    body: serializedBody,
  });

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  if (!text) {
    return undefined as T;
  }
  return JSON.parse(text) as T;
}

export async function apiErrorFromResponse(response: Response): Promise<ApiError> {
  return parseErrorResponse(response);
}

async function parseErrorResponse(response: Response): Promise<ApiError> {
  const fallbackCode = defaultCodeForStatus(response.status);
  let raw = '';
  try {
    raw = (await response.text()).trim();
  } catch {
    return new ApiError(
      response.status,
      fallbackCode,
      userMessageForCode(fallbackCode, response.status)
    );
  }
  if (!raw) {
    return new ApiError(
      response.status,
      fallbackCode,
      userMessageForCode(fallbackCode, response.status)
    );
  }
  try {
    const parsed = JSON.parse(raw) as { error?: string; code?: string; message?: string };
    const code = parsed.code?.trim() || fallbackCode;
    return new ApiError(
      response.status,
      code,
      userMessageForCode(code, response.status)
    );
  } catch {
    return new ApiError(
      response.status,
      fallbackCode,
      userMessageForCode(fallbackCode, response.status)
    );
  }
}
