import { useCallback, useEffect, useState } from "react";
import { Check, Monitor, Pencil, Smartphone, Trash2, X } from "lucide-react";
import { api } from "../lib/api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { timeAgo, formatDateTime } from "../lib/format.js";
import { Alert, Badge, Button, Card, ConfirmDialog, EmptyState, PageHeader, Skeleton } from "../components/ui.jsx";

function looksMobile(name = "") {
  return /android|ios|iphone|ipad/i.test(name);
}

export default function Devices() {
  const { signOut } = useAuth();
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [pendingRevoke, setPendingRevoke] = useState(null);
  const [revoking, setRevoking] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/devices");
      setDevices(data.devices);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function saveName() {
    const name = editing.name.trim();
    if (!name) return;
    setSaving(true);
    try {
      await api.patch(`/devices/${editing.id}`, { name });
      setEditing(null);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function revoke() {
    setRevoking(true);
    try {
      const wasCurrent = pendingRevoke.current;
      await api.delete(`/devices/${pendingRevoke.id}`);
      setPendingRevoke(null);
      if (wasCurrent) {
        await signOut();
        return;
      }
      load();
    } catch (err) {
      setError(err.message);
      setPendingRevoke(null);
    } finally {
      setRevoking(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Devices"
        description="Every device signed in to your account. Revoking a device signs it out immediately."
        actions={<Button variant="secondary" size="sm" onClick={load}>Refresh</Button>}
      />

      {error && <div className="mb-4"><Alert>{error}</Alert></div>}

      <Card>
        {loading ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}
          </div>
        ) : devices.length === 0 ? (
          <EmptyState icon={Smartphone} title="No active devices" description="Sign in on a device to see it here." />
        ) : (
          <ul className="divide-y divide-line">
            {devices.map((d) => {
              const Icon = looksMobile(d.name) ? Smartphone : Monitor;
              const isEditing = editing?.id === d.id;
              return (
                <li key={d.id} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-4">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-ink-600">
                      <Icon className="h-5 w-5" aria-hidden />
                    </div>
                    <div className="min-w-0">
                      {isEditing ? (
                        <div className="flex items-center gap-2">
                          <input
                            className="field h-9 py-1.5"
                            value={editing.name}
                            maxLength={60}
                            aria-label="Device name"
                            onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") saveName();
                              if (e.key === "Escape") setEditing(null);
                            }}
                            autoFocus
                          />
                          <Button size="sm" icon={Check} onClick={saveName} loading={saving} aria-label="Save name" />
                          <Button size="sm" variant="ghost" icon={X} onClick={() => setEditing(null)} aria-label="Cancel" />
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-medium text-ink-900">{d.name}</p>
                          {d.current && <Badge tone="success">This device</Badge>}
                        </div>
                      )}
                      <p className="mt-0.5 text-xs text-ink-500" title={formatDateTime(d.lastActiveAt)}>
                        Last active {timeAgo(d.lastActiveAt)}
                      </p>
                    </div>
                  </div>

                  {!isEditing && (
                    <div className="flex items-center gap-1 self-end sm:self-auto">
                      <Button variant="ghost" size="sm" icon={Pencil} onClick={() => setEditing({ id: d.id, name: d.name })}>
                        Rename
                      </Button>
                      <Button variant="ghost" size="sm" icon={Trash2} onClick={() => setPendingRevoke(d)}>
                        {d.current ? "Sign out" : "Revoke"}
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(pendingRevoke)}
        title={pendingRevoke?.current ? "Sign out of this device?" : "Revoke this device?"}
        description={
          pendingRevoke?.current
            ? "You will be signed out here. You can sign in again with your phone number."
            : `"${pendingRevoke?.name}" will be signed out right away and will need to sign in again.`
        }
        confirmLabel={pendingRevoke?.current ? "Sign out" : "Revoke"}
        danger
        busy={revoking}
        onConfirm={revoke}
        onCancel={() => setPendingRevoke(null)}
      />
    </>
  );
}
