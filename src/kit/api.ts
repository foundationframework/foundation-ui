// The Ottili kit — talking to a backend: one call, one error type that
// carries the code, the reference to quote to support and the field details.
// Plain TypeScript, no React.
import { kitConfig } from './config.js';

/**
 * A failure of a backend call: the status, the stable code, the reference to
 * quote to support (the request id the server logged it under) and the
 * field-level details of a refused form.
 */
export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string | null;
  public readonly requestId: string | null;
  public readonly details: Readonly<Record<string, string>>;
  public readonly body: unknown;

  public constructor(status: number, body: unknown, requestId: string | null) {
    const document = (body ?? {}) as { code?: unknown; error?: { code?: unknown }; request_id?: unknown; details?: unknown };
    const code = typeof document.code === 'string' ? document.code : typeof document.error?.code === 'string' ? document.error.code : null;
    super(code ?? `http_${status}`);
    this.status = status;
    this.code = code;
    this.body = body;
    this.requestId = requestId ?? (typeof document.request_id === 'string' ? document.request_id : null);
    const details: Record<string, string> = {};
    if (document.details !== null && typeof document.details === 'object') {
      for (const [key, value] of Object.entries(document.details as Record<string, unknown>)) {
        if (typeof value === 'string') details[key.replace(/^\//, '')] = value;
      }
    }
    this.details = details;
  }
}

export interface RequestOptions {
  readonly method?: string;
  readonly body?: unknown;
  readonly signal?: AbortSignal;
  readonly headers?: Readonly<Record<string, string>>;
}

/** One call of the backend. A 401 ends the session; any other refusal is an `ApiError`. */
export async function api<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, signal, headers = {} } = options;
  const init: RequestInit = {
    method,
    credentials: 'same-origin',
    headers: {
      accept: 'application/json',
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...kitConfig().headers(),
      ...headers,
    },
  };
  if (body !== undefined) init.body = JSON.stringify(body);
  if (signal !== undefined) init.signal = signal;
  const response = await fetch(path, init);
  const requestId = response.headers.get('x-request-id');
  const text = await response.text();
  let data: unknown = null;
  if (text !== '') {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (response.status === 401) {
    kitConfig().onUnauthenticated();
    throw new ApiError(401, data, requestId);
  }
  if (!response.ok) throw new ApiError(response.status, data, requestId);
  return data as T;
}

