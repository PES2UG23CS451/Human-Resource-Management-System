import type { ApiErrorShape } from '@/types';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code?: string;
  public readonly details?: ApiErrorShape['details'];

  constructor(
    message: string,
    status: number,
    code?: string,
    details?: ApiErrorShape['details'],
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const response = await fetch(`/api${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });
  if (response.status === 204) return undefined as T;
  const contentType = response.headers.get('content-type') || '';
  if (!response.ok) {
    const body = contentType.includes('application/json')
      ? await response.json() as { error?: ApiErrorShape }
      : { error: { message: await response.text() } };
    throw new ApiError(
      body.error?.message || `Request failed (${response.status}).`,
      response.status,
      body.error?.code,
      body.error?.details,
    );
  }
  if (!contentType.includes('application/json')) {
    throw new ApiError('The API returned an unexpected response.', 502);
  }
  return response.json() as Promise<T>;
}

export async function download(path: string, filename: string): Promise<void> {
  const response = await fetch(`/api${path}`, { credentials: 'include' });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: ApiErrorShape } | null;
    throw new ApiError(body?.error?.message || 'Could not download report.', response.status, body?.error?.code);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
