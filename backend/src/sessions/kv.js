/**
 * Minimal key-value interface used by the group store. Two implementations share it:
 *  - RedisKv: production. Every instance talks to the same Redis, so groups work across instances.
 *  - MemoryKv: development and unit tests. Single instance only, lost on restart.
 *
 * All methods are async so both implementations can be used the same way.
 */

// Atomic compare-and-set: writes `next` only if the current value still equals `expected`.
const CAS_SCRIPT = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  redis.call('SET', KEYS[1], ARGV[2], 'PX', ARGV[3])
  return 1
end
return 0`;

class RedisKv {
  constructor(client) {
    this.client = client;
  }

  async get(key) {
    return this.client.get(key);
  }

  async setIfAbsent(key, value, ttlMs) {
    return (await this.client.set(key, value, "PX", ttlMs, "NX")) === "OK";
  }

  async compareAndSet(key, expected, next, ttlMs) {
    return (await this.client.eval(CAS_SCRIPT, 1, key, expected, next, String(ttlMs))) === 1;
  }

  async del(key) {
    return this.client.del(key);
  }

  async exists(key) {
    return (await this.client.exists(key)) === 1;
  }

  /** Increments a counter. The TTL starts when the counter is first created. */
  async incr(key, ttlMs) {
    const n = await this.client.incr(key);
    if (n === 1) await this.client.pexpire(key, ttlMs);
    return n;
  }

  async sadd(key, member, ttlMs) {
    await this.client.multi().sadd(key, member).pexpire(key, ttlMs).exec();
  }

  async smembers(key) {
    return this.client.smembers(key);
  }

  async close() {
    await this.client.quit();
  }
}

class MemoryKv {
  constructor() {
    this.entries = new Map(); // key -> { value, expiresAt }
  }

  _live(key) {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.entries.delete(key);
      return null;
    }
    return entry;
  }

  _put(key, value, ttlMs) {
    this.entries.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  async get(key) {
    const entry = this._live(key);
    return entry ? entry.value : null;
  }

  async setIfAbsent(key, value, ttlMs) {
    if (this._live(key)) return false;
    this._put(key, value, ttlMs);
    return true;
  }

  async compareAndSet(key, expected, next, ttlMs) {
    const entry = this._live(key);
    if (!entry || entry.value !== expected) return false;
    this._put(key, next, ttlMs);
    return true;
  }

  async del(key) {
    const existed = Boolean(this._live(key));
    this.entries.delete(key);
    return existed ? 1 : 0;
  }

  async exists(key) {
    return Boolean(this._live(key));
  }

  async incr(key, ttlMs) {
    const entry = this._live(key);
    if (!entry) {
      this._put(key, "1", ttlMs);
      return 1;
    }
    const n = Number(entry.value) + 1;
    entry.value = String(n);
    return n;
  }

  async sadd(key, member, ttlMs) {
    const entry = this._live(key);
    const set = entry ? entry.value : new Set();
    set.add(member);
    this._put(key, set, ttlMs);
  }

  async smembers(key) {
    const entry = this._live(key);
    return entry ? [...entry.value] : [];
  }

  async close() {}
}

module.exports = { RedisKv, MemoryKv };
