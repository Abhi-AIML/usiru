/** API client: JSON in/out, timeouts, friendly errors. */

export class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

/**
 * @param {string} path API path after /api
 * @param {{ method?: string, body?: unknown, timeoutMs?: number }} [opts]
 * @returns {Promise<any>} parsed JSON (the server validates every response shape via its catalog)
 */
async function request(path, { method = 'GET', body, timeoutMs = 20000 } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new ApiError('Network is unreachable. Check your connection.', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? `Request failed (${res.status})`, res.status, data);
  return data;
}

const qs = (o) =>
  new URLSearchParams(
    Object.entries(o)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, String(v)]),
  ).toString();

export const api = {
  meta: () => request('/meta'),
  air: (p) => request(`/air?${qs({ lat: p.lat, lon: p.lon })}`),
  plan: (profile, activities) => request('/plan', { method: 'POST', body: { profile, activities } }),
  geocode: (q) => request(`/geocode?${qs({ q })}`),
  routes: (body) => request('/routes', { method: 'POST', body }),
  zones: () => request('/zones'),
  run: (p) => request(`/run?${qs(p)}`),
  crew: (body) => request('/run/crew', { method: 'POST', body }),
  runReport: (body) => request('/run/report', { method: 'POST', body }),
  snap: (body) => request('/snap', { method: 'POST', body, timeoutMs: 30000 }),
  reports: () => request('/reports'),
  report: (body) => request('/reports', { method: 'POST', body }),
  chat: (body) => request('/chat', { method: 'POST', body, timeoutMs: 25000 }),
};
