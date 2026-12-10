import { describe, expect, it } from "vitest";
import { errorText } from "../components/share/GroupForms.jsx";

describe("user-facing error messages", () => {
  it("maps server codes to plain language", () => {
    expect(errorText("WRONG_PASSWORD")).toMatch(/password/i);
    expect(errorText("LOCKED")).toMatch(/locked/i);
    expect(errorText("ROOM_FULL")).toMatch(/full/i);
  });
  it("falls back to a generic message for unknown codes", () => {
    expect(errorText("SOMETHING_NEW")).toMatch(/try again/i);
  });
});
