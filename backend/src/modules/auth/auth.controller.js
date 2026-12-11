const config = require("../../config");
const AppError = require("../../utils/AppError");
const authService = require("../../services/auth.service");
const User = require("../../models/User");
const Device = require("../../models/Device");

const REFRESH_COOKIE = "refresh_token";
const COOKIE_PATH = "/api/auth";

// The refresh token lives in an httpOnly cookie, so JavaScript cannot read it.
// Production: frontend (Vercel) and API (Render) are different sites, so the cookie
// must be SameSite=None and Secure. Development keeps Strict (same origin via the Vite proxy).
const sameSite = () => (config.isProd ? "none" : "strict");

function setRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure: config.isProd,
    sameSite: sameSite(),
    path: COOKIE_PATH,
    maxAge: config.refreshTtlDays * 24 * 60 * 60 * 1000,
  });
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE, {
    httpOnly: true,
    secure: config.isProd,
    sameSite: sameSite(),
    path: COOKIE_PATH,
  });
}

const publicUser = (u) => ({ id: String(u._id), email: u.email });
const publicDevice = (d) => ({
  id: String(d._id),
  deviceId: d.deviceId,
  name: d.name,
  lastActiveAt: d.lastActiveAt,
});

exports.sendOtp = async (req, res) => {
  const { resendInSeconds } = await authService.requestOtp(req.valid.body.email, config);
  res.json({ sent: true, resendInSeconds });
};

exports.verifyOtp = async (req, res) => {
  const { user, device, accessToken, refreshToken } = await authService.loginWithOtp(
    req.valid.body,
    config
  );
  setRefreshCookie(res, refreshToken);
  res.json({ accessToken, refreshToken, user: publicUser(user), device: publicDevice(device) });
};

exports.refresh = async (req, res) => {
  // Browsers that block the cookie send the token in the body instead.
  const raw = req.cookies?.[REFRESH_COOKIE] || req.body?.refreshToken;
  if (!raw || typeof raw !== "string") throw new AppError(401, "REFRESH_MISSING", "Please sign in.");

  const { user, device, accessToken, refreshToken } = await authService.refreshSession(raw, config);
  setRefreshCookie(res, refreshToken);
  res.json({ accessToken, refreshToken, user: publicUser(user), device: publicDevice(device) });
};

exports.logout = async (req, res) => {
  await authService.logout(req.auth.deviceDocId);
  clearRefreshCookie(res);
  res.status(204).end();
};

exports.me = async (req, res) => {
  const [user, device] = await Promise.all([
    User.findById(req.auth.userId),
    Device.findById(req.auth.deviceDocId),
  ]);
  if (!user || !device) throw new AppError(401, "UNAUTHORIZED", "Authentication required.");
  res.json({ user: publicUser(user), device: publicDevice(device) });
};

exports.demo = async (_req, res) => {
  if (!config.demoEnabled) throw new AppError(404, "NOT_FOUND", "Not found.");
  const { user, device, accessToken, refreshToken } = await authService.loginDemo(config);
  setRefreshCookie(res, refreshToken);
  res.json({ accessToken, refreshToken, user: publicUser(user), device: publicDevice(device) });
};
