const path = require("path");
const multer = require("multer");
const config = require("../../config");
const AppError = require("../../utils/AppError");

// Extension allowlist with the canonical MIME type stored for each.
// HTML, JS and SVG are deliberately absent: they can run scripts when opened.
const ALLOWED_TYPES = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".pdf": "application/pdf",
  ".txt": "text/plain",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".zip": "application/zip",
  ".mp4": "video/mp4",
};

const extOf = (name) => path.extname(name).toLowerCase();
const canonicalMime = (name) => ALLOWED_TYPES[extOf(name)];

const cleanName = (name) =>
  path.basename(name).replace(/[\u0000-\u001f<>:"/\\|?*]/g, "_").slice(0, 255) || "file";

// Files are held in memory so their content can be checked before anything is stored.
const uploader = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadBytes, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!Object.prototype.hasOwnProperty.call(ALLOWED_TYPES, extOf(file.originalname))) {
      return cb(new AppError(415, "FILE_TYPE_NOT_ALLOWED", "This file type is not allowed."));
    }
    cb(null, true);
  },
}).single("file");

module.exports = { uploader, canonicalMime, cleanName, extOf };
