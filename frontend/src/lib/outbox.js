/**
 * Offline queue for text, links and clipboard content. Stored in localStorage so it
 * survives a page reload. Files are never queued: enqueue() refuses them.
 */
const KEY = "dsp.outbox";
// Only these message types may be queued. Files need a live connection and are never stored here.
const QUEUEABLE_TYPES = ["text", "link", "clipboard"];
const MAX_ITEMS = 200;
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

function read() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function write(list) {
  localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX_ITEMS)));
}

export function readOutbox() {
  return read();
}

/** Returns false (and stores nothing) for any type that cannot be queued, such as files. */
export function enqueue(item) {
  if (!QUEUEABLE_TYPES.includes(item?.payload?.type)) return false;
  write([...read(), { ...item, queuedAt: Date.now() }]);
  return true;
}

export function removeFromOutbox(id) {
  write(read().filter((i) => i.id !== id));
}

export function outboxFor(code) {
  return read().filter((i) => i.code === code);
}

/** Drops anything older than a day so stale messages are never sent by surprise. */
export function pruneOutbox(now = Date.now()) {
  write(read().filter((i) => now - i.queuedAt < MAX_AGE_MS));
}
