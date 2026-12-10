import { useState } from "react";
import { Clock, Lock, Plug, Plus, ShieldCheck } from "lucide-react";
import { Button, Card, Field, cx } from "../ui.jsx";

const ERRORS = {
  SESSION_NOT_FOUND: "No group with that code. Check the code, or ask the host for a new one.",
  WRONG_PASSWORD: "That password is not right.",
  LOCKED: "This group is locked by the host.",
  ROOM_FULL: "This group is full.",
  TOO_MANY_ATTEMPTS: "Too many wrong attempts. Wait 10 minutes and try again.",
  INVALID_CODE: "Enter the 6-digit code.",
  INVALID_GROUP: "Give the group a name between 1 and 40 characters.",
  OFFLINE: "You are offline. Reconnect and try again.",
};
export const errorText = (code, fallback = "Something went wrong. Please try again.") => ERRORS[code] || fallback;

export function CreateGroupForm({ disabled, onCreate }) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [approval, setApproval] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await onCreate({ name: name.trim(), password: password || undefined, requireApproval: approval });
      if (!res.ok) setError(errorText(res.error));
    } catch (err) {
      setError(errorText(err.code));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-6">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><Plus className="h-4 w-4" aria-hidden /></div>
        <div>
          <h2 className="text-sm font-semibold text-ink-900">Create a group</h2>
          <p className="text-xs text-ink-500">You become the host. Share the code or invite link.</p>
        </div>
      </div>
      <form onSubmit={submit} className="mt-5 space-y-4">
        <Field id="group-name" label="Group name" error={error && !password ? error : undefined}>
          <input id="group-name" className="field" placeholder="Family trip, Project team…" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} required />
        </Field>
        <Field id="group-password" label="Password (optional)" hint="Members must enter it to join. Leave empty for an open group.">
          <input id="group-password" type="password" autoComplete="new-password" className="field" minLength={4} maxLength={64} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3">
          <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-line text-brand-600" checked={approval} onChange={(e) => setApproval(e.target.checked)} />
          <span>
            <span className="flex items-center gap-1.5 text-sm font-medium text-ink-900"><ShieldCheck className="h-3.5 w-3.5 text-brand-600" aria-hidden /> Approve new members</span>
            <span className="text-xs text-ink-500">You decide who joins. Recommended.</span>
          </span>
        </label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <Button type="submit" className="w-full" loading={busy} disabled={disabled || !name.trim()}>Create group</Button>
      </form>
    </Card>
  );
}

export function JoinGroupForm({ disabled, initialCode = "", onJoin }) {
  const [code, setCode] = useState(initialCode);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await onJoin(code.trim(), password);
      if (!res.ok && !res.pending) setError(errorText(res.error));
    } catch (err) {
      setError(errorText(err.code));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-6">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-ink-700"><Plug className="h-4 w-4" aria-hidden /></div>
        <div>
          <h2 className="text-sm font-semibold text-ink-900">Join with a code</h2>
          <p className="text-xs text-ink-500">Anyone with an account can join using the 6-digit code.</p>
        </div>
      </div>
      <form onSubmit={submit} className="mt-5 space-y-4">
        <input
          className="field text-center font-mono text-xl tracking-[0.4em]"
          inputMode="numeric"
          maxLength={6}
          placeholder="000000"
          aria-label="Group code"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
        />
        <Field id="join-password" label="Password" hint="Only if the group has one.">
          <input id="join-password" type="password" autoComplete="off" className="field" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <Button type="submit" variant="secondary" className="w-full" loading={busy} disabled={disabled || code.length !== 6}>Join group</Button>
      </form>
    </Card>
  );
}

export function WaitingForApproval({ code, onCancel }) {
  return (
    <Card className="flex flex-col items-center p-8 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-700"><Clock className="h-6 w-6" aria-hidden /></div>
      <h2 className="mt-4 text-base font-semibold text-ink-900">Waiting for the host</h2>
      <p className="mt-1 max-w-xs text-sm text-ink-500">Your request to join group <span className="font-mono">{code}</span> was sent. You will enter automatically once it is approved.</p>
      <Button variant="ghost" size="sm" className="mt-5" icon={Lock} onClick={onCancel}>Cancel request</Button>
    </Card>
  );
}
