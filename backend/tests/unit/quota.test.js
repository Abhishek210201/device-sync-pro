const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fitsQuota, formatMb } = require("../../src/modules/files/quota");

const MB = 1024 * 1024;

test("allows an upload that lands exactly on the limit", () => {
  assert.equal(fitsQuota(900 * MB, 124 * MB, 1024 * MB), true);
});

test("refuses an upload that would go over the limit", () => {
  assert.equal(fitsQuota(900 * MB, 125 * MB, 1024 * MB), false);
});

test("a user at the limit cannot upload anything more", () => {
  assert.equal(fitsQuota(1024 * MB, 1, 1024 * MB), false);
});

test("formats sizes for the error message", () => {
  assert.equal(formatMb(1024 * MB), "1024 MB");
  assert.equal(formatMb(1.5 * MB), "1.5 MB");
});
