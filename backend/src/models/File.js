const mongoose = require("mongoose");

const fileSchema = new mongoose.Schema(
  {
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    deviceId: { type: String, required: true },
    originalName: { type: String, required: true, maxlength: 255 },
    storageKey: { type: String, required: true, unique: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true, min: 0 },
    deletedAt: { type: Date, default: null },
    // Files shared in a session are temporary: they belong to that session and expire.
    sessionCode: { type: String, default: null, index: true },
    expiresAt: { type: Date, default: null },
    // One-time files are deleted after the first download.
    oneTime: { type: Boolean, default: false },
    consumedAt: { type: Date, default: null },
    // Targeted files can only be downloaded by this device (when set).
    sharedTo: { type: String, default: null },
  },
  { timestamps: true }
);

fileSchema.index({ ownerId: 1, deletedAt: 1, createdAt: -1 });

module.exports = mongoose.model("File", fileSchema);
