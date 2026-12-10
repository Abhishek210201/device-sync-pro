const jwt = require("jsonwebtoken");
const RefreshToken = require("../models/RefreshToken");
const AppError = require("../utils/AppError");
const { randomToken, sha256 } = require("../utils/secureHash");

const JWT_BASE = {
  algorithm: "HS256",
  issuer: "device-sync-pro",
  audience: "device-sync-api",
};

function signAccessToken({ userId, deviceId }, { secret, ttl }) {
  return jwt.sign({ sub: String(userId), did: deviceId }, secret, {
    ...JWT_BASE,
    expiresIn: ttl,
  });
}

function verifyAccessToken(token, secret) {
  return jwt.verify(token, secret, { ...JWT_BASE, algorithms: ["HS256"] });
}

/** Stores only the SHA-256 hash of the refresh token. The raw value goes to the client cookie. */
async function issueRefreshToken({ userId, deviceDocId, ttlDays }) {
  const raw = randomToken(48);
  await RefreshToken.create({
    userId,
    deviceId: deviceDocId,
    tokenHash: sha256(raw),
    expiresAt: new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000),
  });
  return raw;
}

/**
 * Rotates a refresh token: the old one is revoked and a new one is issued.
 * If an already-revoked token is presented again, it is treated as theft and
 * every refresh token for that device is revoked.
 */
async function rotateRefreshToken(raw, { ttlDays, graceMs }) {
  const record = await RefreshToken.findOne({ tokenHash: sha256(raw) });

  if (!record || record.expiresAt <= new Date()) {
    throw new AppError(401, "REFRESH_INVALID", "Session expired. Please sign in again.");
  }

  if (record.revokedAt) {
    // Just rotated: another tab of the same browser won the race. The cookie is already updated, so the client retries.
    if (Date.now() - record.revokedAt.getTime() <= graceMs) {
      throw new AppError(409, "REFRESH_RACE", "Session is refreshing. Please retry.");
    }
    await RefreshToken.updateMany(
      { deviceId: record.deviceId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    throw new AppError(401, "REFRESH_REUSED", "Session revoked for security. Please sign in again.");
  }

  record.revokedAt = new Date();
  await record.save();

  const refreshToken = await issueRefreshToken({
    userId: record.userId,
    deviceDocId: record.deviceId,
    ttlDays,
  });

  return { userId: record.userId, deviceDocId: record.deviceId, refreshToken };
}

async function revokeDeviceTokens(deviceDocId) {
  await RefreshToken.updateMany(
    { deviceId: deviceDocId, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
}

module.exports = {
  signAccessToken,
  verifyAccessToken,
  issueRefreshToken,
  rotateRefreshToken,
  revokeDeviceTokens,
};
