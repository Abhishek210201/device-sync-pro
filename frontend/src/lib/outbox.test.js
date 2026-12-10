import { describe, expect, it, beforeEach } from "vitest";
import { enqueue, outboxFor, removeFromOutbox, pruneOutbox, readOutbox } from "./outbox.js";

beforeEach(() => localStorage.clear());

describe("offline outbox", () => {
  it("keeps queued messages per group in order", () => {
    enqueue({ id: "a", code: "111111", payload: { type: "text", content: "one" } });
    enqueue({ id: "b", code: "222222", payload: { type: "text", content: "other" } });
    enqueue({ id: "c", code: "111111", payload: { type: "link", content: "https://x.dev" } });
    expect(outboxFor("111111").map((i) => i.id)).toEqual(["a", "c"]);
  });

  it("removes an item once it has been delivered", () => {
    enqueue({ id: "a", code: "111111", payload: { type: "text", content: "one" } });
    removeFromOutbox("a");
    expect(readOutbox()).toHaveLength(0);
  });

  it("drops items older than a day", () => {
    const now = Date.now();
    enqueue({ id: "old", code: "111111", payload: { type: "text", content: "x" } });
    const list = readOutbox();
    list[0].queuedAt = now - 25 * 60 * 60 * 1000;
    localStorage.setItem("dsp.outbox", JSON.stringify(list));
    enqueue({ id: "new", code: "111111", payload: { type: "text", content: "x" } });
    pruneOutbox(now);
    expect(readOutbox().map((i) => i.id)).toEqual(["new"]);
  });

  it("survives corrupted storage without throwing", () => {
    localStorage.setItem("dsp.outbox", "{not json");
    expect(readOutbox()).toEqual([]);
  });

  it("queues text, links and clipboard content", () => {
    expect(enqueue({ id: "t", code: "111111", payload: { type: "text", content: "hi" } })).toBe(true);
    expect(enqueue({ id: "l", code: "111111", payload: { type: "link", content: "https://x.dev" } })).toBe(true);
    expect(enqueue({ id: "c", code: "111111", payload: { type: "clipboard", content: "copied" } })).toBe(true);
    expect(readOutbox()).toHaveLength(3);
  });

  it("refuses file messages, so they are never stored offline", () => {
    expect(enqueue({ id: "f", code: "111111", payload: { type: "file", fileId: "abc" } })).toBe(false);
    expect(readOutbox()).toHaveLength(0);
  });
});
