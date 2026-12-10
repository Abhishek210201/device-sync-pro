const File = require("../models/File");
const storage = require("./storage");
const sessions = require("../sessions");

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

function startFileCleanup() {
  const timer = setInterval(() => {
    purgeExpiredFiles().catch((err) => console.error("Expired file cleanup failed:", err));
    purgeOrphanSessionFiles().catch((err) => console.error("Orphan file cleanup failed:", err));
  }, 5 * 60 * 1000);
  timer.unref();
  return timer;
}

module.exports = { removeFiles, purgeSessionFiles, purgeExpiredFiles, purgeOrphanSessionFiles, startFileCleanup };
