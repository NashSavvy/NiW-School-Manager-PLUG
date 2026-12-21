function readCookie(name: string): string {
  const prefix = `${name}=`;
  const item = document.cookie.split(';').map((value) => value.trim()).find((value) => value.startsWith(prefix));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(prefix.length)); } catch { return item.slice(prefix.length); }
}

export async function centralApi<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = String(options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (method !== 'GET' && method !== 'HEAD') {
    const csrf = readCookie('niw_central_csrf');
    if (!csrf) throw new Error('Your security session has expired. Please sign in again.');
    headers.set('X-Niw-Csrf-Token', csrf);
  }

  const response = await fetch(path, {
    ...options,
    method,
    headers,
    credentials: 'same-origin',
    cache: 'no-store',
  });
  const payload = await response.json().catch(() => ({})) as {
    ok?: boolean;
    message?: string;
    data?: T;
  };
  if (response.status === 401) {
    window.dispatchEvent(new CustomEvent('niw:central-session-expired'));
  }
  if (!response.ok || payload.ok !== true) {
    throw new Error(payload.message || 'The request could not be completed.');
  }
  return payload.data as T;
}
