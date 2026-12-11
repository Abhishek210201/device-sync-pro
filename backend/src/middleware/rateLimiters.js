const rateLimit = require("express-rate-limit");
const config = require("../config");

function makeLimiter({ windowMs, limit, message, keyGenerator }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    ...(keyGenerator ? { keyGenerator } : {}),
    message: { error: { code: "RATE_LIMITED", message, details: null } },
  });
}

const apiLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  message: "Too many requests. Please slow down.",
});

// OTP requests are limited both per network and per email address, to stop mail spam.
const otpByIpLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  limit: config.otpIpLimitPer15Min,
  message: "Too many OTP requests from this network. Try again in a few minutes.",
});

const otpByEmailLimiter = makeLimiter({
  windowMs: 10 * 60 * 1000,
  limit: 3,
  message: "Too many OTP requests for this address. Try again in a few minutes.",
  keyGenerator: (req) => `email:${String(req.body?.email ?? "unknown").toLowerCase()}`,
});

const verifyLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  message: "Too many verification attempts. Try again later.",
});

const uploadLimiter = makeLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 200,
  message: "Upload limit reached. Try again later.",
  keyGenerator: (req) => `user:${req.auth?.userId ?? req.ip}`,
});

module.exports = { apiLimiter, otpByIpLimiter, otpByEmailLimiter, verifyLimiter, uploadLimiter };
