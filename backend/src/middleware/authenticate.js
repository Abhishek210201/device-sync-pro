const AppError = require("../utils/AppError");
const Device = require("../models/Device");
const config = require("../config");
const { verifyAccessToken } = require("../services/token.service");

/**
 * Verifies the Bearer access token, then checks the device is still active.
 * The device check means a revoked device loses access immediately, not after the token expires.
 */
async function authenticate(req, _res, next) {
  const [scheme, token] = (req.headers.authorization || "").split(" ");
  if (scheme !== "Bearer" || !token) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication required.");
  }

  let payload;
  try {
    payload = verifyAccessToken(token, config.jwtAccessSecret);
  } catch {
    throw new AppError(401, "TOKEN_INVALID", "Session expired. Please sign in again.");
  }

  const device = await Device.findOne({
    userId: payload.sub,
    deviceId: payload.did,
    revokedAt: null,
  }).lean();

  if (!device) {
    throw new AppError(401, "DEVICE_REVOKED", "This device was signed out.");
  }

  req.auth = {
    userId: payload.sub,
    deviceId: payload.did,
    deviceDocId: String(device._id),
  };
  next();
}

module.exports = authenticate;
