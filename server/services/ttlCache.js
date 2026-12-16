'use strict';

/**
 * Bounded in-memory TTL cache for low-churn, strictly scoped read responses.
 * Always key entries by tenant + role (or "public") and store only sanitized payloads.
 */
function createTTLCache(maxEntries = 200) {
  const store = new Map();

  function get(key) {
    const entry = store.get(key);
    if (!entry) return null;
    if (Date.now() >= entry.expiresAt) {
      store.delete(key);
      return null;
    }
    return entry.value;
  }

  function set(key, value, ttlMs) {
    const ttl = Number(ttlMs);
    if (!Number.isFinite(ttl) || ttl <= 0) return;

    if (store.has(key)) {
      store.delete(key);
    } else if (store.size >= maxEntries) {
      const oldestKey = store.keys().next().value;
      if (oldestKey !== undefined) store.delete(oldestKey);
    }

    store.set(key, {
      value,
      expiresAt: Date.now() + ttl,
    });
  }

  function invalidatePrefix(prefix) {
    let removed = 0;
    for (const key of store.keys()) {
      if (key.startsWith(prefix)) {
        store.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  function clear() {
    store.clear();
  }

  function stats() {
    const now = Date.now();
    let active = 0;
    for (const [key, entry] of store.entries()) {
      if (now >= entry.expiresAt) {
        store.delete(key);
      } else {
        active += 1;
      }
    }
    return { size: active, maxEntries };
  }

  return { get, set, invalidatePrefix, clear, stats };
}

module.exports = { createTTLCache };
