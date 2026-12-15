export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
export const USE_MOCKS = import.meta.env.VITE_USE_MOCKS === 'true';

const TOKEN_STORAGE_KEY = 'me2_web_auth_token';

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
  const envToken = import.meta.env.VITE_WEB_AUTH_TOKEN;
  if (typeof envToken === 'string' && envToken.trim()) {
    return envToken.trim();
  }
  if (typeof window !== 'undefined') {
    const stored = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (stored && stored.trim()) {
      return stored.trim();
    }
  }
  return undefined;
}

export function setAuthToken(token: string): void {
  if (typeof window === 'undefined') return;
  const trimmed = token.trim();
  if (trimmed) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, trimmed);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export function buildApiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalized}`;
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

async function parseErrorResponse(response: Response): Promise<ApiError> {
  const fallbackMessage = response.statusText || `HTTP ${response.status}`;
  let raw = '';
  try {
    raw = (await response.text()).trim();
  } catch {
    return new ApiError(response.status, 'http_error', fallbackMessage);
  }
  if (!raw) {
    return new ApiError(response.status, 'http_error', fallbackMessage);
  }
  try {
    const parsed = JSON.parse(raw) as { error?: string; code?: string; message?: string };
    return new ApiError(
      response.status,
      parsed.code || 'http_error',
      parsed.error || parsed.message || raw
    );
  } catch {
    return new ApiError(response.status, 'http_error', raw);
  }
}
