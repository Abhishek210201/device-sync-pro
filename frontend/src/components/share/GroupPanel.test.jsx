import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import GroupPanel from "./GroupPanel.jsx";

const group = {
  code: "123456",
  name: "Test group",
  locked: false,
  requireApproval: true,
  hasPassword: false,
  maxMembers: 8,
  members: [{ deviceId: "device-1", name: "Laptop", isHost: true }],
};

function renderPanel(overrides = {}) {
  return render(
    <GroupPanel
      group={group}
      idleMinutes={30}
      isHost
      pending={[]}
      myId="device-1"
      onApprove={vi.fn()}
      onDeny={vi.fn()}
      onKick={vi.fn()}
      onSetLocked={vi.fn()}
      onLeave={vi.fn()}
      onDelete={vi.fn().mockResolvedValue({ ok: true })}
      {...overrides}
    />
  );
}

describe("GroupPanel", () => {
  const originalClipboard = navigator.clipboard;

  afterEach(() => {
    if (originalClipboard === undefined) {
      delete navigator.clipboard;
    } else {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: originalClipboard });
    }
  });

  it("copies an invite link to the routed Share page", async () => {
    const writeText = vi.fn().mockResolvedValue();
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    renderPanel();

    fireEvent.click(screen.getByRole("button", { name: /copy invite link/i }));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/app/share?join=123456`);
    });
  });

  it("requires confirmation before the host deletes the group", async () => {
    const onDelete = vi.fn().mockResolvedValue({ ok: true });
    renderPanel({ onDelete });

    fireEvent.click(screen.getByRole("button", { name: "Delete group" }));
    const dialog = screen.getByRole("dialog", { name: "Delete Test group?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete group" }));

    await waitFor(() => expect(onDelete).toHaveBeenCalledOnce());
  });

  it("does not offer group deletion to non-host members", () => {
    renderPanel({ isHost: false });

    expect(screen.queryByRole("button", { name: "Delete group" })).not.toBeInTheDocument();
  });

  it("shows a clear error if group deletion fails", async () => {
    renderPanel({ onDelete: vi.fn().mockResolvedValue({ ok: false }) });

    fireEvent.click(screen.getByRole("button", { name: "Delete group" }));
    const dialog = screen.getByRole("dialog", { name: "Delete Test group?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete group" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/could not delete the group/i);
  });
});
