const express = require("express");
const mongoose = require("mongoose");
const authenticate = require("../../middleware/authenticate");
const Device = require("../../models/Device");
const File = require("../../models/File");
const { toFileDto } = require("../files/file.dto");

const router = express.Router();
router.use(authenticate);

router.get("/summary", async (req, res) => {
  const userId = new mongoose.Types.ObjectId(req.auth.userId);

  const [usage, devices, recent] = await Promise.all([
    File.aggregate([
      { $match: { ownerId: userId, deletedAt: null, sessionCode: null } },
      { $group: { _id: null, count: { $sum: 1 }, bytes: { $sum: "$size" } } },
    ]),
    Device.find({ userId, revokedAt: null }).sort({ lastActiveAt: -1 }).lean(),
    File.find({ ownerId: userId, deletedAt: null, sessionCode: null }).sort({ createdAt: -1 }).limit(5).lean(),
  ]);

  res.json({
    stats: {
      files: usage[0]?.count ?? 0,
      storageBytes: usage[0]?.bytes ?? 0,
      devices: devices.length,
    },
    devices: devices.map((d) => ({
      id: String(d._id),
      name: d.name,
      lastActiveAt: d.lastActiveAt,
      current: d.deviceId === req.auth.deviceId,
    })),
    recentFiles: recent.map(toFileDto),
  });
});

module.exports = router;
