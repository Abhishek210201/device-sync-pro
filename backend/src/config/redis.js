const config = require("./index");

// One shared client for the process. Null when REDIS_URL is not set (single-instance dev mode).
let redis = null;
if (config.redisUrl) {
  const Redis = require("ioredis");
  redis = new Redis(config.redisUrl, { maxRetriesPerRequest: 3, enableReadyCheck: true });
  redis.on("error", (err) => console.error("Redis error:", err.message));
}

module.exports = { redis };
