// عميل الـAPI: الكوكيز بتتبعت تلقائيًا (credentials) وهيدر الـCSRF
// بييجي من كوكي iron_csrf اللي الفرونت يقدر يقراها.
export class ApiClientError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

function csrfToken(): string | null {
  const match = document.cookie.match(/(?:^|;\s*)iron_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = init.method || 'GET';
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (method !== 'GET') {
    const token = csrfToken();
    if (token) headers['x-csrf-token'] = token;
  }
  const res = await fetch(path, { ...init, method, headers, credentials: 'include' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiClientError(
      res.status,
      data?.error?.code || 'UNKNOWN',
      data?.error?.message || 'Request failed',
    );
  }
  return data as T;
}

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'TRAINER' | 'MEMBER';
};
