import { useState } from "react";
import { Check, LogOut, Pencil, X } from "lucide-react";
import { api } from "../lib/api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { Alert, Button, Card, Field, PageHeader } from "../components/ui.jsx";

export default function Settings() {
  const { user, device, signOut, renameDevice } = useAuth();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(device?.name || "");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function saveName(e) {
    e.preventDefault();
    const value = name.trim();
    if (!value) {
      setError("Device name cannot be empty.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await api.patch(`/devices/${device.id}`, { name: value });
      renameDevice(value);
      setEditing(false);
      setNotice("Device name updated.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader title="Settings" description="Your account and the device you are using right now." />

      {notice && <div className="mb-4"><Alert tone="success">{notice}</Alert></div>}
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}

      <div className="grid max-w-3xl gap-6">
        <Card className="p-6">
          <h2 className="text-sm font-semibold text-ink-900">Profile</h2>
          <p className="mt-1 text-sm text-ink-500">Your account is identified by your email address. Sign in is by emailed code only.</p>
          <dl className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-xs uppercase tracking-wide text-ink-500">Email address</dt>
              <dd className="mt-1 font-mono text-sm text-ink-900">{user?.email}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-ink-500">Account ID</dt>
              <dd className="mt-1 break-all font-mono text-xs text-ink-600">{user?.id}</dd>
            </div>
          </dl>
        </Card>

        <Card className="p-6">
          <h2 className="text-sm font-semibold text-ink-900">This device</h2>
          <p className="mt-1 text-sm text-ink-500">The name other devices see for this browser.</p>
          <div className="mt-5">
            {editing ? (
              <form onSubmit={saveName} className="flex max-w-md flex-col gap-3 sm:flex-row sm:items-start">
                <div className="flex-1">
                  <Field id="device-name">
                    <input id="device-name" className="field" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} autoFocus />
                  </Field>
                </div>
                <div className="flex gap-2">
                  <Button type="submit" icon={Check} loading={saving}>Save</Button>
                  <Button variant="ghost" icon={X} onClick={() => { setEditing(false); setName(device?.name || ""); }}>Cancel</Button>
                </div>
              </form>
            ) : (
              <div className="flex items-center justify-between gap-4">
                <p className="text-sm font-medium text-ink-900">{device?.name}</p>
                <Button variant="secondary" size="sm" icon={Pencil} onClick={() => setEditing(true)}>Rename</Button>
              </div>
            )}
          </div>
        </Card>

        <Card className="p-6">
          <h2 className="text-sm font-semibold text-ink-900">Session</h2>
          <p className="mt-1 text-sm text-ink-500">
            Signing out ends the session on this device only. To sign out other devices, use the Devices page.
          </p>
          <div className="mt-5">
            <Button variant="danger" icon={LogOut} onClick={signOut}>Sign out of this device</Button>
          </div>
        </Card>
      </div>
    </>
  );
}
