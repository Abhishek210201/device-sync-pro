import { AlertTriangle, Clock, Download, FileText, Flame, Film, Image as ImageIcon, Link as LinkIcon, LoaderCircle } from "lucide-react";
import { downloadFile } from "../../lib/api.js";
import { formatBytes, formatTime, fileKind } from "../../lib/format.js";
import { useBlobUrl } from "../../hooks/useBlobUrl.js";
import { cx } from "../ui.jsx";

function Status({ status }) {
  if (status === "sending") return <LoaderCircle className="h-3 w-3 animate-spin" aria-label="Sending" />;
  if (status === "queued") return <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" aria-hidden />Queued</span>;
  if (status === "failed") return <span className="inline-flex items-center gap-1 text-red-600"><AlertTriangle className="h-3 w-3" aria-hidden />Not sent</span>;
  return null;
}

function Preview({ file, mine }) {
  const kind = fileKind(file.mimeType);
  // One-time files are never fetched for preview: a preview would use up the single download.
  const previewable = !file.oneTime && (kind === "image" || kind === "video");
  const { url, error } = useBlobUrl(file.id, previewable);

  if (previewable && url && kind === "image") {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-lg">
        <img src={url} alt={file.originalName} className="max-h-64 w-full object-cover" />
      </a>
    );
  }
  if (previewable && url && kind === "video") {
    return <video src={url} controls preload="metadata" className="max-h-64 w-full rounded-lg bg-black" aria-label={file.originalName} />;
  }
  if (previewable && !error) {
    return <div className="flex h-32 items-center justify-center rounded-lg bg-slate-100"><LoaderCircle className="h-5 w-5 animate-spin text-ink-400" aria-label="Loading preview" /></div>;
  }
  return null;
}

export default function MessageBubble({ message, mine, onDownload }) {
  if (message.kind === "notice") {
    return <p className="text-center text-xs text-ink-400">{message.text}</p>;
  }

  const time = formatTime(message.at);
  const sender = !mine && message.fromName ? <p className="mb-0.5 text-[11px] font-medium text-ink-500">{message.fromName}</p> : null;
  const privateTag = message.to ? <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">Private</span> : null;
  const footer = (
    <div className={cx("mt-1 flex items-center gap-2 text-[11px]", mine ? "justify-end text-brand-100" : "text-ink-400")}>
      {privateTag}
      <span>{time}</span>
      {mine && <Status status={message.status} />}
    </div>
  );

  if (message.file) {
    const f = message.file;
    const Icon = fileKind(f.mimeType) === "image" ? ImageIcon : fileKind(f.mimeType) === "video" ? Film : FileText;
    return (
      <div className={cx("flex flex-col", mine ? "items-end" : "items-start")}>
        {sender}
        <div className={cx("max-w-[85%] overflow-hidden rounded-xl border shadow-card", mine ? "border-brand-100 bg-brand-50" : "border-line bg-white")}>
          <Preview file={f} mine={mine} />
          <div className="flex items-center gap-3 px-4 py-3">
            <Icon className="h-5 w-5 shrink-0 text-ink-500" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-ink-900">{f.originalName}</p>
              <p className="flex items-center gap-1.5 text-xs text-ink-500">
                {formatBytes(f.size)}
                {f.oneTime && <span className="inline-flex items-center gap-1 text-orange-700"><Flame className="h-3 w-3" aria-hidden />One-time</span>}
              </p>
            </div>
            {!mine && (
              <button onClick={() => onDownload(f)} className="rounded-md p-2 text-brand-600 hover:bg-brand-50" aria-label={`Download ${f.originalName}`}>
                <Download className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="px-4 pb-2">{footer}</div>
        </div>
      </div>
    );
  }

  const isLink = message.type === "link";
  return (
    <div className={cx("flex flex-col", mine ? "items-end" : "items-start")}>
      {sender}
      <div className={cx("max-w-[85%] rounded-2xl px-4 py-2.5 text-sm shadow-card", mine ? "rounded-br-sm bg-brand-600 text-white" : "rounded-bl-sm border border-line bg-white text-ink-900")}>
        {isLink ? (
          <a href={message.content} target="_blank" rel="noopener noreferrer nofollow" className={cx("flex items-center gap-1.5 break-all underline underline-offset-2", mine ? "text-white" : "text-brand-600")}>
            <LinkIcon className="h-3.5 w-3.5 shrink-0" aria-hidden />
            {message.content}
          </a>
        ) : (
          <p className="whitespace-pre-wrap break-words">{message.content}</p>
        )}
        {footer}
      </div>
      {message.status === "failed" && message.error && <p className="mt-1 text-[11px] text-red-600">{message.error}</p>}
    </div>
  );
}
