const crypto = require("crypto");

const generateOtp = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
const randomPairCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString("base64url");
const hmac = (value, secret) =>
  crypto.createHmac("sha256", secret).update(String(value)).digest("hex");
const sha256 = (value) => crypto.createHash("sha256").update(value).digest("hex");

// Constant-time comparison of two hex digests. Returns false on any length mismatch.
const safeEqualHex = (a, b) => {
  const ba = Buffer.from(String(a), "hex");
  const bb = Buffer.from(String(b), "hex");
  return ba.length > 0 && ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
};

module.exports = { generateOtp, randomPairCode, randomToken, hmac, sha256, safeEqualHex };
