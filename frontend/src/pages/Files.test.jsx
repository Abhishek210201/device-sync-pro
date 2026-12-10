import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import Files from "./Files.jsx";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), delete: vi.fn() }));

vi.mock("../lib/api.js", () => ({
  api: mocks,
  downloadFile: vi.fn(),
}));

describe("clear all files", () => {
  beforeEach(() => {
    mocks.get.mockReset().mockResolvedValue({
      data: {
        files: [{
          id: "file-1",
          originalName: "photo.jpg",
          mimeType: "image/jpeg",
          size: 1024,
          createdAt: "2026-01-01T00:00:00.000Z",
        }],
        total: 1,
      },
    });
    mocks.post.mockReset();
    mocks.delete.mockReset().mockResolvedValue({ data: { deleted: 1 } });
  });

  it("requires confirmation and clears the whole library", async () => {
    render(<Files />);
    expect(await screen.findByText("photo.jpg")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear all files" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent(/temporary group files are not affected/i);
    expect(mocks.delete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Delete all files" }));
    await waitFor(() => expect(mocks.delete).toHaveBeenCalledWith("/files"));
    expect(await screen.findByRole("status")).toHaveTextContent("1 file deleted.");
    expect(screen.queryByText("photo.jpg")).not.toBeInTheDocument();
  });

  it("shows the clear action disabled when the library is empty", async () => {
    mocks.get.mockResolvedValue({ data: { files: [], total: 0 } });

    render(<Files />);

    expect(await screen.findByText("No files yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear all files" })).toBeDisabled();
  });

  it("uploads every file selected at once", async () => {
    const first = new File(["one"], "first.txt", { type: "text/plain" });
    const second = new File(["two"], "second.txt", { type: "text/plain" });
    mocks.post.mockResolvedValue({ data: {} });

    render(<Files />);
    await screen.findByText("photo.jpg");
    fireEvent.change(screen.getByLabelText("Choose files"), {
      target: { files: [first, second] },
    });

    await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(2));
    expect(mocks.post.mock.calls.map(([, form]) => form.get("file").name)).toEqual(["first.txt", "second.txt"]);
    expect(await screen.findByRole("status")).toHaveTextContent("2 of 2 files uploaded.");
  });
});
