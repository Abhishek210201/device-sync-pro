const toFileDto = (f) => ({
  id: String(f._id),
  originalName: f.originalName,
  mimeType: f.mimeType,
  size: f.size,
  deviceId: f.deviceId,
  createdAt: f.createdAt,
});

module.exports = { toFileDto };
