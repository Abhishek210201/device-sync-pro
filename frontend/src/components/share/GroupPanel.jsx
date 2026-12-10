import { useEffect, useState } from "react";
import { Check, Copy, Crown, LogOut, Lock, LockOpen, QrCode, Trash2, UserX, X, Link as LinkIcon } from "lucide-react";
import QRCode from "qrcode";
import { Badge, Button, Card, ConfirmDialog, cx } from "../ui.jsx";
import { formatMinutes } from "../../lib/format.js";

function QrModal({ url, onClose }) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(url, { width: 260, margin: 1, color: { dark: "#0F172A", light: "#FFFFFF" } })
      .then((data) => active && setSrc(data));
    return () => {
      active = false;
    };
  }, [url]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-label="Invite QR code">
      <Card className="w-full max-w-xs p-6 text-center">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink-900">Scan to join</h2>
          <button onClick={onClose} className="rounded p-1 text-ink-400 hover:text-ink-700" aria-label="Close"><X className="h-4 w-4" /></button>
        </div>
        {src ? <img src={src} alt="QR code for the invite link" className="mx-auto mt-4 h-60 w-60" /> : <div className="mx-auto mt-4 h-60 w-60 animate-pulse rounded-lg bg-slate-100" />}
        <p className="mt-3 text-xs text-ink-500">Scanning opens the join page with the code filled in. Members still need the password, if the group has one.</p>
      </Card>
    </div>
  );
}

export default function GroupPanel({ group, idleMinutes, isHost, pending, myId, onApprove, onDeny, onKick, onSetLocked, onLeave, onDelete }) {
  const [copied, setCopied] = useState("");
  const [showQr, setShowQr] = useState(false);
  const [kickTarget, setKickTarget] = useState(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [busy, setBusy] = useState(false);
  const inviteUrl = `${window.location.origin}/app/share?join=${group.code}`;

  async function copy(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setTimeout(() => setCopied(""), 1500);
    } catch {
      setCopied("failed");
    }
  }

  async function confirmKick() {
    setBusy(true);
    await onKick(kickTarget.deviceId);
    setBusy(false);
    setKickTarget(null);
  }

  async function confirmDelete() {
    setBusy(true);
    setDeleteError("");
    try {
      const result = await onDelete();
      if (!result?.ok) {
        setDeleteError("Could not delete the group. Please try again.");
        return;
      }
      setDeleteOpen(false);
    } catch {
      setDeleteError("Could not delete the group. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-5 p-5">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Group</p>
            <h2 className="truncate text-lg font-semibold text-ink-900">{group.name}</h2>
          </div>
          {isHost && <Badge tone="brand"><Crown className="h-3 w-3" aria-hidden />Host</Badge>}
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {group.hasPassword && <Badge>Password</Badge>}
          {group.requireApproval && <Badge>Approval on</Badge>}
          {group.locked && <Badge tone="warning">Locked</Badge>}
        </div>
      </div>

      <div className="rounded-xl bg-canvas p-4">
        <p className="text-xs text-ink-500">Join code</p>
        <div className="mt-1 flex items-center justify-between gap-2">
          <span className="font-mono text-2xl font-semibold tracking-[0.25em] text-ink-900">{group.code}</span>
          <div className="flex gap-1">
            <button onClick={() => copy(group.code, "code")} className="rounded-md p-2 text-ink-500 hover:bg-white hover:text-ink-900" aria-label="Copy code"><Copy className="h-4 w-4" /></button>
            <button onClick={() => setShowQr(true)} className="rounded-md p-2 text-ink-500 hover:bg-white hover:text-ink-900" aria-label="Show QR code"><QrCode className="h-4 w-4" /></button>
          </div>
        </div>
        <Button variant="secondary" size="sm" className="mt-3 w-full" icon={LinkIcon} onClick={() => copy(inviteUrl, "link")}>
          {copied === "link" ? "Invite link copied" : "Copy invite link"}
        </Button>
        {copied === "failed" && <p className="mt-2 text-xs text-red-600">Copy failed. Select the text and copy it manually.</p>}
      </div>

      {isHost && pending.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-medium text-ink-900">Join requests <span className="text-ink-500">({pending.length})</span></p>
          <ul className="space-y-2">
            {pending.map((p) => (
              <li key={p.socketId} className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
                <span className="truncate text-sm text-ink-800">{p.name}</span>
                <div className="flex gap-1">
                  <Button size="sm" icon={Check} onClick={() => onApprove(p.socketId)} aria-label={`Approve ${p.name}`}>Approve</Button>
                  <Button size="sm" variant="ghost" icon={X} onClick={() => onDeny(p.socketId)} aria-label={`Deny ${p.name}`}>Deny</Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-medium text-ink-900">Members</p>
          <span className="text-xs text-ink-500">{group.members.length}/{group.maxMembers}</span>
        </div>
        <ul className="divide-y divide-line rounded-lg border border-line">
          {group.members.map((m) => (
            <li key={m.deviceId} className="flex items-center justify-between gap-2 px-3 py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <span className={cx("h-2 w-2 shrink-0 rounded-full", "bg-emerald-500")} aria-hidden />
                <span className="truncate text-sm text-ink-800">
                  {m.name}{m.deviceId === myId && <span className="text-ink-400"> (you)</span>}
                </span>
                {m.isHost && <Badge tone="brand">Host</Badge>}
              </div>
              {isHost && m.deviceId !== myId && (
                <button onClick={() => setKickTarget(m)} className="rounded-md p-1.5 text-ink-400 hover:bg-red-50 hover:text-red-700" aria-label={`Remove ${m.name}`}>
                  <UserX className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>

      {isHost && (
        <Button variant="secondary" className="w-full" icon={group.locked ? LockOpen : Lock} onClick={() => onSetLocked(!group.locked)}>
          {group.locked ? "Unlock group" : "Lock group (no new members)"}
        </Button>
      )}

      {isHost && (
        <Button
          variant="danger"
          className="w-full"
          icon={Trash2}
          onClick={() => {
            setDeleteError("");
            setDeleteOpen(true);
          }}
        >
          Delete group
        </Button>
      )}
      {deleteError && <p role="alert" className="text-sm text-red-700">{deleteError}</p>}

      <p className="text-xs leading-relaxed text-ink-500">
        Closes after {formatMinutes(idleMinutes)} without activity. Shared files are deleted when it closes.
      </p>

      <Button variant="danger" className="w-full" icon={LogOut} onClick={onLeave}>Leave group</Button>

      {showQr && <QrModal url={inviteUrl} onClose={() => setShowQr(false)} />}
      <ConfirmDialog
        open={Boolean(kickTarget)}
        title={`Remove ${kickTarget?.name}?`}
        description="They leave the group now. They can rejoin with the code, subject to approval and password."
        confirmLabel="Remove"
        danger
        busy={busy}
        onConfirm={confirmKick}
        onCancel={() => setKickTarget(null)}
      />
      <ConfirmDialog
        open={deleteOpen}
        title={`Delete ${group.name}?`}
        description="Everyone will be removed, the invite code will stop working, and shared files will be deleted. This cannot be undone."
        confirmLabel="Delete group"
        danger
        busy={busy}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteOpen(false)}
      />
    </Card>
  );
}
