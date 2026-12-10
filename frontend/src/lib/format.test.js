import { describe, expect, it } from "vitest";
import { formatBytes, isEmail, maskEmail, fileKind, formatMinutes } from "./format.js";

describe("email helpers", () => {
  it("accepts normal addresses and rejects malformed ones", () => {
    expect(isEmail("alice@example.com")).toBe(true);
    expect(isEmail("alice@example")).toBe(false);
    expect(isEmail("no-at-sign.com")).toBe(false);
  });
  it("masks the local part for display", () => {
    expect(maskEmail("alice@example.com")).toMatch(/^al•+@example\.com$/);
  });
});

describe("formatting helpers", () => {
  it("formats bytes with sensible units", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
  });
  it("classifies file kinds", () => {
    expect(fileKind("image/png")).toBe("image");
    expect(fileKind("video/mp4")).toBe("video");
    expect(fileKind("application/pdf")).toBe("document");
  });
  it("formats durations in readable units", () => {
    expect(formatMinutes(30)).toBe("30 minutes");
    expect(formatMinutes(120)).toBe("2 hours");
  });
});
