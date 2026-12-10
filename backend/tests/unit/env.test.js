const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadEnv, toConfig } = require("../../src/config/env");

const base = {
  MONGO_URI: "mongodb://localhost:27017/test",
  JWT_ACCESS_SECRET: "a".repeat(32),
  OTP_HMAC_SECRET: "b".repeat(32),
};
// Everything production needs besides OTP delivery: shared Redis and S3 storage.
const prod = { REDIS_URL: "redis://cache:6379", STORAGE_DRIVER: "s3", S3_BUCKET: "uploads", S3_REGION: "ap-south-1" };
const brevo = { OTP_DELIVERY: "brevo", BREVO_API_KEY: "xkeysib-test", MAIL_FROM_EMAIL: "no-reply@example.com" };

test("applies safe defaults (console OTP delivery in development)", () => {
  const env = loadEnv({ ...base });
  assert.equal(env.PORT, 5000);
  assert.equal(env.OTP_DELIVERY, "console");
  assert.equal(env.OTP_MAX_ATTEMPTS, 5);
  assert.equal(env.MAX_SESSION_MEMBERS, 8);
});

test("rejects weak secrets", () => {
  assert.throws(() => loadEnv({ ...base, JWT_ACCESS_SECRET: "short" }), /JWT_ACCESS_SECRET/);
});

test("rejects missing MONGO_URI", () => {
  const { MONGO_URI, ...rest } = base;
  assert.throws(() => loadEnv(rest), /MONGO_URI/);
});

test("production refuses console OTP delivery, so codes always reach users", () => {
  assert.throws(() => loadEnv({ ...base, NODE_ENV: "production" }), /must be 'brevo' in production/);
  assert.doesNotThrow(() => loadEnv({ ...base, ...brevo, ...prod, NODE_ENV: "production" }));
});

test("brevo delivery requires an API key and a sender address", () => {
  assert.throws(() => loadEnv({ ...base, OTP_DELIVERY: "brevo" }), /BREVO_API_KEY/);
});

test("parses CORS origins into a list", () => {
  const cfg = toConfig(loadEnv({ ...base, CORS_ORIGIN: "https://a.com, https://b.com," }));
  assert.deepEqual(cfg.corsOrigins, ["https://a.com", "https://b.com"]);
});

test("production requires Redis so groups are shared and survive restarts", () => {
  const { REDIS_URL, ...rest } = prod;
  assert.throws(() => loadEnv({ ...base, ...brevo, ...rest, NODE_ENV: "production" }), /REDIS_URL/);
});

test("production requires S3 storage because local disk is not persistent", () => {
  assert.throws(
    () => loadEnv({ ...base, ...brevo, ...prod, STORAGE_DRIVER: "local", NODE_ENV: "production" }),
    /STORAGE_DRIVER/
  );
});

test("S3 storage needs a bucket and region", () => {
  assert.throws(() => loadEnv({ ...base, STORAGE_DRIVER: "s3" }), /S3_BUCKET/);
});

test("development defaults to local storage and no Redis", () => {
  const cfg = toConfig(loadEnv({ ...base }));
  assert.equal(cfg.storageDriver, "local");
  assert.equal(cfg.redisUrl, "");
});
