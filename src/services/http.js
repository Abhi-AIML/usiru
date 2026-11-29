/** Fetch wrapper: timeout, JSON parsing and a typed error. */

export class UpstreamError extends Error {
  /**
   * @param {string} message
   * @param {{ status?: number, service?: string }} [meta]
   */
  constructor(message, { status, service } = {}) {
    super(message);
    this.name = 'UpstreamError';
    this.status = status;
    this.service = service;
  }
}

/**
 * @param {typeof fetch} fetchImpl
 * @param {string} url
 * @param {RequestInit & { timeoutMs?: number, service?: string }} [opts]
 * @returns {Promise<any>} parsed JSON body (callers validate the shape they rely on)
 */
export async function getJson(fetchImpl, url, { timeoutMs = 8000, service = 'upstream', ...init } = {}) {
  let res;
  try {
    res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    throw new UpstreamError(`${service} unreachable: ${err.message}`, { service });
  }
  if (!res.ok) throw new UpstreamError(`${service} responded ${res.status}`, { status: res.status, service });
  try {
    return await res.json();
  } catch {
    throw new UpstreamError(`${service} returned invalid JSON`, { service });
  }
}
