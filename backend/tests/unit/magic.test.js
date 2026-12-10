const { test } = require("node:test");
const assert = require("node:assert/strict");
const { contentMatchesExtension: ok } = require("../../src/modules/files/magic");

const pad = (...parts) => Buffer.concat(parts.map((p) => (Buffer.isBuffer(p) ? p : Buffer.from(p))));
const JPEG = pad([0xff, 0xd8, 0xff, 0xe0], "JFIF-body");
const PNG = pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "IHDR");
const PDF = pad("%PDF-1.7\n");
const ZIP = pad([0x50, 0x4b, 0x03, 0x04], "archive");
const DOCX = pad([0x50, 0x4b, 0x03, 0x04], "[Content_Types].xml", "word/document.xml");
const MP4 = pad([0, 0, 0, 0x18], "ftypmp42", "data");
const WEBP = pad("RIFF", [0, 0, 0, 0], "WEBP", "VP8 ");
const EXE = pad([0x4d, 0x5a, 0x90, 0x00], "This program cannot be run in DOS mode");
const HTML = Buffer.from("<html><script>alert(1)</script></html>");

test("accepts real files whose bytes match their extension", () => {
  assert.equal(ok(JPEG, ".jpg"), true);
  assert.equal(ok(JPEG, ".jpeg"), true);
  assert.equal(ok(PNG, ".png"), true);
  assert.equal(ok(PDF, ".pdf"), true);
  assert.equal(ok(ZIP, ".zip"), true);
  assert.equal(ok(DOCX, ".docx"), true);
  assert.equal(ok(MP4, ".mp4"), true);
  assert.equal(ok(WEBP, ".webp"), true);
  assert.equal(ok(Buffer.from("GIF89a....", "ascii"), ".gif"), true);
  assert.equal(ok(Buffer.from("plain notes, UTF-8 ✓", "utf8"), ".txt"), true);
});

test("rejects an executable renamed to an image", () => {
  assert.equal(ok(EXE, ".jpg"), false);
  assert.equal(ok(EXE, ".png"), false);
});

test("rejects HTML renamed to an allowed extension", () => {
  assert.equal(ok(HTML, ".jpg"), false);
  assert.equal(ok(HTML, ".pdf"), false);
  assert.equal(ok(HTML, ".zip"), false);
});

test("a PNG is not accepted as a JPEG, and a zip is not accepted as a docx", () => {
  assert.equal(ok(PNG, ".jpg"), false);
  assert.equal(ok(ZIP, ".docx"), false);
});

test("binary data is not accepted as text", () => {
  assert.equal(ok(Buffer.from([0x00, 0x01, 0x02, 0x41]), ".txt"), false);
  assert.equal(ok(Buffer.from([0xff, 0xfe, 0xfd]), ".txt"), false, "invalid UTF-8");
});

test("empty files and unknown extensions are rejected", () => {
  assert.equal(ok(Buffer.alloc(0), ".jpg"), false);
  assert.equal(ok(JPEG, ".exe"), false);
  assert.equal(ok(JPEG, ".constructor"), false);
  assert.equal(ok(JPEG, ".__proto__"), false);
});
