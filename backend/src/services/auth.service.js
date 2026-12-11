const User = require("../models/User");
const Device = require("../models/Device");
const AppError = require("../utils/AppError");
const otp = require("./otp.service");
const tokens = require("./token.service");

async function requestOtp(email, cfg) {
  if (email === cfg.demoEmail) {
    throw new AppError(400, "DEMO_ACCOUNT", "Use the Try demo button to sign in to the demo account.");
  }
  return otp.issueOtp(email, cfg);
}

/** Signs in the shared demo account without a code. Only reachable when DEMO_ENABLED=true. */
async function loginDemo(cfg) {
  const user = await User.findOneAndUpdate(
    { email: cfg.demoEmail },
    { $set: { lastLoginAt: new Date() } },
    { upsert: true, returnDocument: "after" }
  );
  const device = await Device.findOneAndUpdate(
    { userId: user._id, deviceId: "demo-device" },
    { $set: { name: "Demo device", lastActiveAt: new Date(), revokedAt: null } },
    { upsert: true, returnDocument: "after" }
  );
  return buildSession(user, device, cfg);
}

async function loginWithOtp({ email, otp: code, deviceId, deviceName }, cfg) {
  await otp.consumeOtp(email, code, {
    hmacSecret: cfg.otpHmacSecret,
    maxAttempts: cfg.otpMaxAttempts,
  });

  const user = await User.findOneAndUpdate(
    { email },
    { $set: { lastLoginAt: new Date() } },
    { upsert: true, returnDocument: "after" }
  );

  const device = await Device.findOneAndUpdate(
    { userId: user._id, deviceId },
    {
      $set: {
        name: deviceName || "Unknown device",
        lastActiveAt: new Date(),
        revokedAt: null,
      },
    },
    { upsert: true, returnDocument: "after" }
  );

  return buildSession(user, device, cfg);
}

async function buildSession(user, device, cfg) {
  const accessToken = tokens.signAccessToken(
    { userId: user._id, deviceId: device.deviceId },
    { secret: cfg.jwtAccessSecret, ttl: cfg.jwtAccessTtl }
  );
  const refreshToken = await tokens.issueRefreshToken({
    userId: user._id,
    deviceDocId: device._id,
    ttlDays: cfg.refreshTtlDays,
  });
  return { user, device, accessToken, refreshToken };
}

async function refreshSession(rawRefreshToken, cfg) {
  const rotated = await tokens.rotateRefreshToken(rawRefreshToken, {
    ttlDays: cfg.refreshTtlDays,
    graceMs: cfg.refreshReuseGraceMs,
  });

  const [user, device] = await Promise.all([
    User.findById(rotated.userId),
    Device.findOne({ _id: rotated.deviceDocId, revokedAt: null }),
  ]);

  if (!user || !device) {
    await tokens.revokeDeviceTokens(rotated.deviceDocId);
    throw new AppError(401, "SESSION_REVOKED", "This device was signed out.");
  }

  const accessToken = tokens.signAccessToken(
    { userId: user._id, deviceId: device.deviceId },
    { secret: cfg.jwtAccessSecret, ttl: cfg.jwtAccessTtl }
  );

  return { user, device, accessToken, refreshToken: rotated.refreshToken };
}

/** Logout ends the session on this device: refresh tokens are revoked and the device is marked signed out. */
async function logout(deviceDocId) {
  await tokens.revokeDeviceTokens(deviceDocId);
  await Device.updateOne({ _id: deviceDocId }, { $set: { revokedAt: new Date() } });
}

module.exports = { requestOtp, loginWithOtp, loginDemo, refreshSession, logout };
