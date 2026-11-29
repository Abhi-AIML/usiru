/**
 * Small TTL + LRU cache with in-flight de-duplication.
 * Ten users opening the app at once trigger one upstream request, not ten.
 */
export class TtlCache {
  /**
   * @param {{ max?: number, now?: () => number }} [opts]
   */
  constructor({ max = 500, now = Date.now } = {}) {
    this.max = max;
    this.now = now;
    this.map = new Map();
    this.inflight = new Map();
  }

  get(key) {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    if (hit.expires <= this.now()) {
      this.map.delete(key);
      return undefined;
    }
    // refresh LRU position
    this.map.delete(key);
    this.map.set(key, hit);
    return hit.value;
  }

  set(key, value, ttlMs) {
    this.map.delete(key);
    this.map.set(key, { value, expires: this.now() + ttlMs });
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
  }

  /**
   * Return a cached value or compute it once, sharing the promise between concurrent callers.
   * Failures are not cached.
   * @template T
   * @param {string} key
   * @param {number} ttlMs
   * @param {() => Promise<T>} fn
   * @returns {Promise<T>}
   */
  async wrap(key, ttlMs, fn) {
    const cached = this.get(key);
    if (cached !== undefined) return cached;
    if (this.inflight.has(key)) return this.inflight.get(key);
    const p = (async () => {
      try {
        const v = await fn();
        this.set(key, v, ttlMs);
        return v;
      } finally {
        this.inflight.delete(key);
      }
    })();
    this.inflight.set(key, p);
    return p;
  }

  get size() {
    return this.map.size;
  }
}
