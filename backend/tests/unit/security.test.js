const { test } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { z } = require("zod");
const { generateOtp, hmac, safeEqualHex } = require("../../src/utils/secureHash");
const { hashPassword, verifyPassword } = require("../../src/utils/password");
const { signAccessToken, verifyAccessToken } = require("../../src/services/token.service");
const { sendOtpSchema } = require("../../src/modules/auth/auth.schemas");

const SECRET = "x".repeat(40);

test("OTP is always 6 digits", () => {
  for (let i = 0; i < 200; i++) assert.match(generateOtp(), /^\d{6}$/);
});

test("OTP hash is keyed: same code, different secret gives different hash", () => {
  assert.equal(hmac("123456", SECRET), hmac("123456", SECRET));
  assert.notEqual(hmac("123456", SECRET), hmac("123456", "y".repeat(40)));
});

test("constant-time compare handles match, mismatch and length differences", () => {
  const h = hmac("111111", SECRET);
  assert.equal(safeEqualHex(h, hmac("111111", SECRET)), true);
  assert.equal(safeEqualHex(h, hmac("222222", SECRET)), false);
  assert.equal(safeEqualHex(h, "abcd"), false);
});

test("email is normalised and validated for OTP requests", () => {
  assert.equal(sendOtpSchema.parse({ email: "  Alice@Example.COM " }).email, "alice@example.com");
  assert.throws(() => sendOtpSchema.parse({ email: "not-an-email" }));
  assert.throws(() => sendOtpSchema.parse({ email: "a@b" }));
});

test("group passwords are salted scrypt hashes", () => {
  const stored = hashPassword("letmein-123");
  assert.notEqual(stored, hashPassword("letmein-123"), "salt must differ per hash");
  assert.equal(verifyPassword("letmein-123", stored), true);
  assert.equal(verifyPassword("wrong-pass", stored), false);
  assert.equal(verifyPassword("", stored), false);
});

test("access token round trip keeps subject and device", () => {
  const token = signAccessToken({ userId: "u1", deviceId: "dev-abcdef12" }, { secret: SECRET, ttl: "5m" });
  const payload = verifyAccessToken(token, SECRET);
  assert.equal(payload.sub, "u1");
  assert.equal(payload.did, "dev-abcdef12");
});

test("tampered token is rejected", () => {
  const token = signAccessToken({ userId: "u1", deviceId: "dev-abcdef12" }, { secret: SECRET, ttl: "5m" });
  const [h, , s] = token.split(".");
  const forged = Buffer.from(JSON.stringify({ sub: "someone-else", did: "x" })).toString("base64url");
  assert.throws(() => verifyAccessToken(`${h}.${forged}.${s}`, SECRET));
});

test("alg=none token is rejected", () => {
  const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ sub: "u1", did: "d", iss: "device-sync-pro", aud: "device-sync-api" })).toString("base64url");
  assert.throws(() => verifyAccessToken(`${header}.${payload}.`, SECRET));
});

test("token for another audience is rejected", () => {
  const token = jwt.sign({ sub: "u1", did: "d" }, SECRET, { algorithm: "HS256", issuer: "device-sync-pro", audience: "other", expiresIn: "5m" });
  assert.throws(() => verifyAccessToken(token, SECRET));
});
