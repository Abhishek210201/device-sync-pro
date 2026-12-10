const config = require("../config");
const { redis } = require("../config/redis");
const { RedisKv, MemoryKv } = require("./kv");
const { SessionStore } = require("./sessionStore");
const { purgeSessionFiles } = require("../services/fileLifecycle");

if (!redis) {
  console.warn("REDIS_URL is not set: groups are kept in memory and only work on a single instance.");
}

// One shared store for sockets and HTTP routes (file access checks).
const sessions = new SessionStore({
  kv: redis ? new RedisKv(redis) : new MemoryKv(),
  maxMembers: config.maxSessionMembers,
  idleMs: config.sessionIdleMs,
  onClose: (code) => {
    purgeSessionFiles(code).catch((err) => console.error("Session file cleanup failed:", err));
  },
});

module.exports = sessions;
