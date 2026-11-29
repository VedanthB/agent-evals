/**
 * A small typed client for the Agent Evals API. Errors carry the server's message and,
 * for validation failures, its field-level problems, so forms can show them in place.
 */
export interface FieldError {
  path?: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly errors: FieldError[] = [],
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the Agent Evals API. Is it running?');
  }
  const text = await response.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    if (response.ok) {
      throw new ApiError(response.status, 'The API returned an invalid response.');
    }
  }
  if (!response.ok) {
    const payload = (data ?? {}) as { message?: unknown; errors?: FieldError[] };
    const message = Array.isArray(payload.message)
      ? payload.message.join(', ')
      : typeof payload.message === 'string'
        ? payload.message
        : `Request failed (${response.status})`;
    throw new ApiError(
      response.status,
      message,
      Array.isArray(payload.errors) ? payload.errors : [],
    );
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
};
