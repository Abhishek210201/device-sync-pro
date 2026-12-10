import { useEffect, useMemo, useRef, useState } from "react";
import { Clipboard, Flame, Paperclip, Send, Upload, WifiOff, X, Users } from "lucide-react";
import { api, downloadFile } from "../../lib/api.js";
import { formatBytes } from "../../lib/format.js";
import MessageBubble from "./MessageBubble.jsx";
import { Alert, Button, Card, cx } from "../ui.jsx";

const URL_RE = /^https?:\/\/\S+$/i;
const MAX_FILE_MB_HINT = 100;

export default function ChatPanel({ group, items, typing, connection, outboxCount, myId, onSendText, onSendFile, onTyping, onError }) {
  const [text, setText] = useState("");
  const [to, setTo] = useState("");
  const [oneTime, setOneTime] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [uploads, setUploads] = useState([]);
  const endRef = useRef(null);
  const fileRef = useRef(null);
  const typingTimer = useRef(null);
  const online = connection === "connected";

  const recipients = useMemo(() => group.members.filter((m) => m.deviceId !== myId), [group.members, myId]);
  const recipientName = recipients.find((r) => r.deviceId === to)?.name;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [items.length]);

  // If the chosen recipient leaves, fall back to everyone.
  useEffect(() => {
    if (to && !recipients.some((r) => r.deviceId === to)) setTo("");
  }, [recipients, to]);

  function submit(e) {
    e?.preventDefault();
    const value = text.trim();
    if (!value) return;
    onSendText({ type: URL_RE.test(value) ? "link" : "text", content: value, to: to || null });
    setText("");
    onTyping(false);
  }

  function handleTyping(value) {
    setText(value);
    onTyping(true);
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => onTyping(false), 1500);
  }

  async function pasteClipboard() {
    try {
      const value = (await navigator.clipboard.readText()).trim();
      if (!value) return onError("Your clipboard is empty.");
      onSendText({ type: URL_RE.test(value) ? "link" : "clipboard", content: value, to: to || null });
    } catch {
      onError("Clipboard access was blocked. Paste into the message box instead.");
    }
  }

  // Uploads files one after another, then sends each as its own message.
  async function sendFiles(fileList) {
    const files = [...fileList];
    if (!files.length) return;
    if (!online) return onError("Files need a connection. Reconnect and try again.");
    for (const file of files) {
      if (file.size > MAX_FILE_MB_HINT * 1024 * 1024) {
        onError(`${file.name} is larger than ${MAX_FILE_MB_HINT} MB and was skipped.`);
        continue;
      }
      const id = `${file.name}-${Date.now()}`;
      setUploads((u) => [...u, { id, name: file.name, pct: 0 }]);
      const form = new FormData();
      form.append("file", file);
      try {
        const { data } = await api.post(`/files?session=${group.code}${oneTime ? "&oneTime=1" : ""}`, form, {
          onUploadProgress: (e) => e.total && setUploads((u) => u.map((x) => (x.id === id ? { ...x, pct: Math.round((e.loaded / e.total) * 100) } : x))),
        });
        onSendFile({ id: data.file.id, originalName: data.file.originalName, size: data.file.size, mimeType: data.file.mimeType, oneTime: data.file.oneTime }, { to: to || null });
      } catch (err) {
        onError(`${file.name}: ${err.message}`);
      } finally {
        setUploads((u) => u.filter((x) => x.id !== id));
      }
    }
    if (fileRef.current) fileRef.current.value = "";
  }

  function onDrop(e) {
    e.preventDefault();
    setDragging(false);
    sendFiles(e.dataTransfer.files);
  }

  return (
    <Card
      className={cx("relative flex min-h-[520px] flex-col overflow-hidden", dragging && "ring-2 ring-brand-500")}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); }}
      onDrop={onDrop}
    >
      <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-ink-900">Messages</h2>
          {outboxCount > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">{outboxCount} queued</span>}
        </div>
        {typing.length > 0 && <span className="text-xs text-ink-500">{typing.join(", ")} typing…</span>}
      </div>

      {!online && (
        <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-xs text-amber-800" role="status">
          <WifiOff className="h-3.5 w-3.5" aria-hidden />
          You are offline. Messages are queued and will send when you reconnect. Files need a connection.
        </div>
      )}

      <div className="flex-1 space-y-3 overflow-y-auto bg-canvas/60 p-5" aria-live="polite">
        {items.length === 0 ? (
          <div className="flex h-full min-h-[300px] flex-col items-center justify-center text-center">
            <p className="text-sm font-medium text-ink-900">Say hello to the group</p>
            <p className="mt-1 max-w-xs text-sm text-ink-500">Text, links, photos, videos and files all show up here for every member.</p>
          </div>
        ) : (
          items.map((m) => (
            <MessageBubble key={m.id} message={m} mine={m.from === myId} onDownload={(f) => downloadFile(f).catch((e) => onError(e.message))} />
          ))
        )}
        <div ref={endRef} />
      </div>

      {uploads.length > 0 && (
        <div className="space-y-2 border-t border-line px-5 py-3">
          {uploads.map((u) => (
            <div key={u.id}>
              <div className="flex justify-between text-xs text-ink-600"><span className="truncate">{u.name}</span><span>{u.pct}%</span></div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-brand-600 transition-all" style={{ width: `${u.pct}%` }} /></div>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-3 border-t border-line p-4">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-ink-600">
            <Users className="h-3.5 w-3.5" aria-hidden />
            <span className="sr-only">Send to</span>
            <select value={to} onChange={(e) => setTo(e.target.value)} className="rounded-md border border-line bg-white px-2 py-1 text-xs text-ink-800" aria-label="Send to">
              <option value="">Everyone</option>
              {recipients.map((r) => <option key={r.deviceId} value={r.deviceId}>{r.name}</option>)}
            </select>
          </label>
          {to && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] text-amber-800">
              Private to {recipientName}
              <button onClick={() => setTo("")} aria-label="Send to everyone instead"><X className="h-3 w-3" /></button>
            </span>
          )}
          <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-xs text-ink-600">
            <input type="checkbox" checked={oneTime} onChange={(e) => setOneTime(e.target.checked)} className="h-3.5 w-3.5 rounded border-line text-brand-600" />
            <Flame className="h-3.5 w-3.5 text-orange-600" aria-hidden />
            One-time files
          </label>
        </div>

        <form onSubmit={submit} className="flex items-center gap-2">
          <input ref={fileRef} id="chat-files" type="file" multiple className="sr-only" disabled={!online} onChange={(e) => sendFiles(e.target.files)} />
          <label htmlFor="chat-files" title="Attach files" className={cx("rounded-lg p-2.5 text-ink-500 hover:bg-slate-100 hover:text-ink-900", online ? "cursor-pointer" : "pointer-events-none opacity-40")}>
            <Paperclip className="h-4 w-4" />
            <span className="sr-only">Attach files</span>
          </label>
          <button type="button" onClick={pasteClipboard} title="Send clipboard" className="rounded-lg p-2.5 text-ink-500 hover:bg-slate-100 hover:text-ink-900">
            <Clipboard className="h-4 w-4" />
            <span className="sr-only">Send clipboard</span>
          </button>
          <input
            className="field flex-1"
            placeholder={to ? `Message ${recipientName} privately` : "Type a message or paste a link"}
            value={text}
            onChange={(e) => handleTyping(e.target.value)}
            maxLength={10000}
            aria-label="Message"
          />
          <Button type="submit" icon={Send} disabled={!text.trim()}>
            <span className="sr-only sm:not-sr-only">Send</span>
          </Button>
        </form>

        <p className="flex items-center gap-1.5 text-[11px] text-ink-400">
          <Upload className="h-3 w-3" aria-hidden /> Drop files anywhere in this panel. Up to {MAX_FILE_MB_HINT} MB each.
        </p>
      </div>

      {dragging && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-brand-50/90">
          <p className="rounded-xl bg-white px-6 py-4 text-sm font-medium text-brand-700 shadow-card">Drop files to send to {to ? recipientName : "everyone"}</p>
        </div>
      )}
    </Card>
  );
}
