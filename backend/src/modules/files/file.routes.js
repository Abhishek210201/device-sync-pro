const { pipeline } = require("stream/promises");
const express = require("express");
const { z } = require("zod");
const config = require("../../config");
const authenticate = require("../../middleware/authenticate");
const validate = require("../../middleware/validate");
const { uploadLimiter } = require("../../middleware/rateLimiters");
const AppError = require("../../utils/AppError");
const { randomToken } = require("../../utils/secureHash");
const File = require("../../models/File");
const sessions = require("../../sessions");
const storage = require("../../services/storage");
const { toFileDto } = require("./file.dto");
const { escapeRegex } = require("../../utils/escapeRegex");
const { uploader, canonicalMime, cleanName, extOf } = require("./upload.config");
const { contentMatchesExtension } = require("./magic");
const { removeFiles } = require("../../services/fileLifecycle");
const { fitsQuota, usedBytesFor, formatMb } = require("./quota");

const router = express.Router();
const idParams = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, "Invalid id") });
const sessionQuery = z.object({
  session: z.string().regex(/^\d{6}$/, "Invalid session code").optional(),
  oneTime: z.enum(["0", "1"]).optional(),
});
const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const isOwner = (file, userId) => String(file.ownerId) === String(userId);

router.use(authenticate);

// Lists only the user's permanent files. Session files are temporary and shown in the session.
router.get("/", validate({ query: listQuery }), async (req, res) => {
  const { q, page, limit } = req.valid.query;
  const filter = { ownerId: req.auth.userId, deletedAt: null, sessionCode: null };
  if (q) filter.originalName = { $regex: escapeRegex(q), $options: "i" };

  const [items, total, usedBytes] = await Promise.all([
    File.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    File.countDocuments(filter),
    usedBytesFor(req.auth.userId),
  ]);

  res.json({
    files: items.map(toFileDto),
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    storage: { usedBytes, limitBytes: config.maxUserStorageBytes },
  });
});

router.delete("/", async (req, res) => {
  const files = await File.find({
    ownerId: req.auth.userId,
    deletedAt: null,
    sessionCode: null,
  }).lean();
  await removeFiles(files);
  res.json({ deleted: files.length });
});

// Upload. With ?session=CODE the file is temporary and visible to every member of that session.
router.post("/", validate({ query: sessionQuery }), uploadLimiter, uploader, async (req, res) => {
  if (!req.file) throw new AppError(400, "NO_FILE", "No file uploaded.");

  const ext = extOf(req.file.originalname);
  // The bytes must really be the type the extension claims. Checked before anything is stored.
  if (!contentMatchesExtension(req.file.buffer, ext)) {
    throw new AppError(415, "FILE_CONTENT_MISMATCH", "The file content does not match its type.");
  }

  const usedBytes = await usedBytesFor(req.auth.userId);
  if (!fitsQuota(usedBytes, req.file.size, config.maxUserStorageBytes)) {
    throw new AppError(
      413,
      "STORAGE_QUOTA_EXCEEDED",
      `Storage full: ${formatMb(usedBytes)} of ${formatMb(config.maxUserStorageBytes)} used. Delete some files to upload more.`
    );
  }

  const code = req.valid.query.session;
  const oneTime = req.valid.query.oneTime === "1";
  let temporary = { oneTime };

  if (code) {
    if (!(await sessions.hasUser(code, req.auth.userId))) {
      throw new AppError(403, "NOT_IN_SESSION", "Join this session before sending files.");
    }
    temporary = { ...temporary, sessionCode: code, expiresAt: new Date(Date.now() + config.sharedFileTtlMs) };
  }

  const storageKey = `${randomToken(24)}${ext}`;
  const mimeType = canonicalMime(req.file.originalname);
  await storage.put(storageKey, req.file.buffer, mimeType);

  try {
    const file = await File.create({
      ownerId: req.auth.userId,
      deviceId: req.auth.deviceId,
      originalName: cleanName(req.file.originalname),
      storageKey,
      mimeType,
      size: req.file.size,
      ...temporary,
    });
    res.status(201).json({ file: { ...toFileDto(file), oneTime: file.oneTime }, temporary: Boolean(code) });
  } catch (err) {
    await storage.remove(storageKey).catch(() => {});
    throw err;
  }
});

// Owner can always download. Group members can download session files, unless the file was sent to one device only.
// One-time files are claimed atomically by the first download and deleted after it completes.
router.get("/:id/download", validate({ params: idParams }), async (req, res, next) => {
  const file = await File.findOne({ _id: req.valid.params.id, deletedAt: null }).lean();
  if (!file) throw new AppError(404, "FILE_NOT_FOUND", "File not found.");

  const now = new Date();
  const owner = isOwner(file, req.auth.userId);
  const member = Boolean(file.sessionCode) && (await sessions.hasUser(file.sessionCode, req.auth.userId));
  const recipientOk = !file.sharedTo || file.sharedTo === req.auth.deviceId;
  const allowed =
    (owner || (member && recipientOk)) && !file.consumedAt && (!file.expiresAt || file.expiresAt > now);
  if (!allowed) throw new AppError(404, "FILE_NOT_FOUND", "File not found.");

  if (file.oneTime) {
    const claimed = await File.findOneAndUpdate(
      { _id: file._id, consumedAt: null },
      { $set: { consumedAt: now } }
    );
    if (!claimed) throw new AppError(404, "FILE_NOT_FOUND", "This one-time file was already downloaded.");
  }

  const body = await storage.open(file.storageKey);
  if (!body) throw new AppError(404, "FILE_MISSING", "File is no longer available.");

  res.attachment(file.originalName);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Type", file.mimeType);
  res.setHeader("Content-Length", file.size);

  try {
    await pipeline(body, res);
  } catch (err) {
    if (!res.headersSent) return next(err);
    return res.destroy();
  }
  if (file.oneTime) removeFiles([file]).catch(() => {});
});

// Only the owner can delete a file. The bytes are removed from storage right away, so
// deleted files stop counting toward the user's storage quota.
router.delete("/:id", validate({ params: idParams }), async (req, res) => {
  const file = await File.findOne({ _id: req.valid.params.id }).lean();
  if (!file || !isOwner(file, req.auth.userId)) throw new AppError(404, "FILE_NOT_FOUND", "File not found.");
  await removeFiles([file]);
  res.status(204).end();
});

module.exports = router;
