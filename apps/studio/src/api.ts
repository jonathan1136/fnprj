const API_URL = 'http://localhost:4000/api/v1';

export class ApiError extends Error {
  constructor(message: string, public code = 'REQUEST_FAILED', public status = 0) { super(message); }
}

export async function api<T>(path: string, options: RequestInit = {}, token?: string): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { error?: { code?: string; message?: string } } | null;
    throw new ApiError(payload?.error?.message ?? `Request failed (${response.status})`, payload?.error?.code, response.status);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export const json = (value: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(value) });
export const putJson = (value: unknown): RequestInit => ({ method: 'PUT', body: JSON.stringify(value) });
export const patchJson = (value: unknown): RequestInit => ({ method: 'PATCH', body: JSON.stringify(value) });

