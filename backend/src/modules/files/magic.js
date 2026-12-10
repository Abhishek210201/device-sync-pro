/**
 * Checks that a file's bytes match its extension. The extension alone is trivial to fake:
 * an executable renamed to "photo.jpg" still has an extension on the allowlist.
 * Each check reads the leading bytes (the "magic bytes") that real files of that type start with.
 */

const ascii = (s) => Buffer.from(s, "ascii");
const startsWith = (buf, bytes, offset = 0) =>
  buf.length >= offset + bytes.length && bytes.every((b, i) => buf[offset + i] === b);

const JPEG = [0xff, 0xd8, 0xff];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const ZIP_LOCAL = [0x50, 0x4b, 0x03, 0x04];
const ZIP_EMPTY = [0x50, 0x4b, 0x05, 0x06];

function looksLikeText(buf) {
  // Binary files almost always contain NUL bytes. Text must also be valid UTF-8.
  if (buf.includes(0x00)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(buf);
    return true;
  } catch {
    return false;
  }
}

const checks = {
  ".jpg": (b) => startsWith(b, JPEG),
  ".jpeg": (b) => startsWith(b, JPEG),
  ".png": (b) => startsWith(b, PNG),
  ".gif": (b) => startsWith(b, ascii("GIF87a")) || startsWith(b, ascii("GIF89a")),
  ".webp": (b) => startsWith(b, ascii("RIFF")) && startsWith(b, ascii("WEBP"), 8),
  ".pdf": (b) => startsWith(b, ascii("%PDF-")),
  ".zip": (b) => startsWith(b, ZIP_LOCAL) || startsWith(b, ZIP_EMPTY),
  // A .docx is a zip whose contents include the Word main document part.
  ".docx": (b) =>
    startsWith(b, ZIP_LOCAL) && b.includes(ascii("[Content_Types].xml")) && b.includes(ascii("word/")),
  // MP4 files carry an "ftyp" box at byte 4.
  ".mp4": (b) => b.length > 12 && b.toString("ascii", 4, 8) === "ftyp",
  ".txt": (b) => looksLikeText(b),
};

/** True when the content matches the extension's expected format. Unknown extensions never match. */
function contentMatchesExtension(buffer, ext) {
  const check = Object.prototype.hasOwnProperty.call(checks, ext) ? checks[ext] : null;
  return Boolean(check && buffer && check(buffer));
}

module.exports = { contentMatchesExtension };
