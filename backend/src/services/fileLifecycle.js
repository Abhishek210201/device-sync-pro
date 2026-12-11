const File = require("../models/File");
const storage = require("./storage");
const sessions = require("../sessions");
const config = require("../config");
const User = require("../models/User");

async function removeFiles(files) {
  for (const f of files) {
    await storage.remove(f.storageKey).catch((err) => console.error("Storage delete failed:", err.message));
  }
  if (files.length) {
    await File.deleteMany({ _id: { $in: files.map((f) => f._id) } });
  }
}

/** Deletes every temporary file that was shared in a session. Called when the session closes. */
async function purgeSessionFiles(code) {
  const files = await File.find({ sessionCode: code }).lean();
  await removeFiles(files);
}

/** Deletes shared files whose time limit has passed. */
async function purgeExpiredFiles() {
  const files = await File.find({ expiresAt: { $lte: new Date() } }).lean();
  await removeFiles(files);
}

/**
 * Groups expire on their own after SESSION_IDLE_MINUTES in Redis, which does not run our
 * close hook. This sweep removes files whose group no longer exists.
 */
async function purgeOrphanSessionFiles() {
  const codes = await File.distinct("sessionCode", { sessionCode: { $ne: null } });
  for (const code of codes) {
    if (!(await sessions.exists(code))) await purgeSessionFiles(code);
  }
}

/** Clears demo-account files older than an hour, so the shared demo account stays empty. */
async function purgeDemoFiles() {
  const demo = await User.findOne({ email: config.demoEmail }).lean();
  if (!demo) return;
  const files = await File.find({
    ownerId: demo._id,
    createdAt: { $lt: new Date(Date.now() - 60 * 60 * 1000) },
  }).lean();
  await removeFiles(files);
}

function startFileCleanup() {
  const timer = setInterval(() => {
    purgeExpiredFiles().catch((err) => console.error("Expired file cleanup failed:", err));
    purgeOrphanSessionFiles().catch((err) => console.error("Orphan file cleanup failed:", err));
    purgeDemoFiles().catch((err) => console.error("Demo file reset failed:", err));
  }, 5 * 60 * 1000);
  timer.unref();
  return timer;
}

module.exports = { removeFiles, purgeSessionFiles, purgeExpiredFiles, purgeOrphanSessionFiles, purgeDemoFiles, startFileCleanup };
