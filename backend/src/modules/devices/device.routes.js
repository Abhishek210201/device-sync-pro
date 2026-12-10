const express = require("express");
const { z } = require("zod");
const authenticate = require("../../middleware/authenticate");
const validate = require("../../middleware/validate");
const AppError = require("../../utils/AppError");
const Device = require("../../models/Device");
const tokens = require("../../services/token.service");

const router = express.Router();
const idParams = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, "Invalid id") });
const renameBody = z.object({ name: z.string().trim().min(1).max(60) });

const toDto = (d, currentDeviceId) => ({
  id: String(d._id),
  deviceId: d.deviceId,
  name: d.name,
  lastActiveAt: d.lastActiveAt,
  current: d.deviceId === currentDeviceId,
});

// Every route is scoped to req.auth.userId, so one user can never touch another user's devices.
router.use(authenticate);

router.get("/", async (req, res) => {
  const devices = await Device.find({ userId: req.auth.userId, revokedAt: null })
    .sort({ lastActiveAt: -1 })
    .lean();
  res.json({ devices: devices.map((d) => toDto(d, req.auth.deviceId)) });
});

router.patch("/:id", validate({ params: idParams, body: renameBody }), async (req, res) => {
  const device = await Device.findOneAndUpdate(
    { _id: req.valid.params.id, userId: req.auth.userId, revokedAt: null },
    { $set: { name: req.valid.body.name } },
    { returnDocument: "after" }
  ).lean();
  if (!device) throw new AppError(404, "DEVICE_NOT_FOUND", "Device not found.");
  res.json({ device: toDto(device, req.auth.deviceId) });
});

router.delete("/:id", validate({ params: idParams }), async (req, res) => {
  const device = await Device.findOneAndUpdate(
    { _id: req.valid.params.id, userId: req.auth.userId, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
  if (!device) throw new AppError(404, "DEVICE_NOT_FOUND", "Device not found.");
  await tokens.revokeDeviceTokens(device._id);
  res.status(204).end();
});

module.exports = router;
