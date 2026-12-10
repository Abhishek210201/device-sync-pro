import { afterEach, describe, expect, it, vi } from "vitest";
import { api, refreshSession, tokenStore } from "./api";

afterEach(() => {
  vi.restoreAllMocks();
  tokenStore.set(null);
});

describe("refreshSession", () => {
  it("treats a 204 response as an anonymous session", async () => {
    vi.spyOn(api, "post").mockResolvedValue({ status: 204, data: "" });

    await expect(refreshSession()).resolves.toBeNull();
    expect(tokenStore.get()).toBeNull();
  });
});
