const mongoose = require("mongoose");
const File = require("../../models/File");

/** True when adding `incomingBytes` keeps the user within `limitBytes`. */
function fitsQuota(usedBytes, incomingBytes, limitBytes) {
  return usedBytes + incomingBytes <= limitBytes;
}

/** Total bytes of every file the user currently holds (personal and session files). */
async function usedBytesFor(userId) {
  const [row] = await File.aggregate([
    { $match: { ownerId: new mongoose.Types.ObjectId(String(userId)) } },
    { $group: { _id: null, total: { $sum: "$size" } } },
  ]);
  return row ? row.total : 0;
}

const formatMb = (bytes) => `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;

module.exports = { fitsQuota, usedBytesFor, formatMb };
