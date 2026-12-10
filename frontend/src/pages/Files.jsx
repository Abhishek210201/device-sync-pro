import { useCallback, useEffect, useRef, useState } from "react";
import { Archive, Download, FileText, FileVideo, Image as ImageIcon, Search, Trash2, Upload, Files as FilesIcon } from "lucide-react";
import { api, downloadFile } from "../lib/api.js";
import { fileKind, formatBytes, formatDateTime } from "../lib/format.js";
import { Alert, Button, Card, ConfirmDialog, EmptyState, PageHeader, Skeleton, cx } from "../components/ui.jsx";

const KIND_ICON = { image: ImageIcon, video: FileVideo, archive: Archive, document: FileText };
const PAGE_SIZE = 20;

export default function Files() {
  const [files, setFiles] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [pendingClear, setPendingClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [notice, setNotice] = useState("");
  const inputRef = useRef(null);

  const load = useCallback(async ({ nextPage = 1, q = query, append = false } = {}) => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/files", { params: { q: q || undefined, page: nextPage, limit: PAGE_SIZE } });
      setFiles((prev) => (append ? [...prev, ...data.files] : data.files));
      setTotal(data.total);
      setPage(nextPage);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [query]);

  // Debounce search so we do not query on every keystroke.
  useEffect(() => {
    const t = setTimeout(() => load({ nextPage: 1, q: query }), 300);
    return () => clearTimeout(t);
  }, [query, load]);

  async function upload(selectedFiles) {
    const filesToUpload = Array.from(selectedFiles || []);
    if (!filesToUpload.length) return;

    setError("");
    setNotice("");
    let uploaded = 0;
    const failures = [];

    for (let index = 0; index < filesToUpload.length; index += 1) {
      const file = filesToUpload[index];
      const form = new FormData();
      form.append("file", file);
      setProgress({ current: index + 1, total: filesToUpload.length, name: file.name, percent: 0 });

      try {
        await api.post("/files", form, {
          onUploadProgress: (e) => {
            if (e.total) {
              setProgress({
                current: index + 1,
                total: filesToUpload.length,
                name: file.name,
                percent: Math.round((e.loaded / e.total) * 100),
              });
            }
          },
        });
        uploaded += 1;
      } catch (err) {
        failures.push(`${file.name}: ${err.message}`);
      }
    }

    setProgress(null);
    if (uploaded > 0) load({ nextPage: 1 });
    if (failures.length) {
      setError(`${uploaded} of ${filesToUpload.length} files uploaded. Failed: ${failures.join("; ")}`);
    } else {
      setNotice(filesToUpload.length === 1
        ? `${filesToUpload[0].name} uploaded.`
        : `${uploaded} of ${filesToUpload.length} files uploaded.`);
    }
    if (inputRef.current) inputRef.current.value = "";
  }

  async function confirmDelete() {
    setDeleting(true);
    try {
      await api.delete(`/files/${pendingDelete.id}`);
      setPendingDelete(null);
      setNotice(`${pendingDelete.originalName} deleted.`);
      load({ nextPage: 1 });
    } catch (err) {
      setError(err.message);
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  async function confirmClearAll() {
    setClearing(true);
    setError("");
    setNotice("");
    try {
      const { data } = await api.delete("/files");
      setFiles([]);
      setTotal(0);
      setPage(1);
      setNotice(`${data.deleted} ${data.deleted === 1 ? "file" : "files"} deleted.`);
      setPendingClear(false);
    } catch (err) {
      setError(err.message);
      setPendingClear(false);
    } finally {
      setClearing(false);
    }
  }

  async function handleDownload(file) {
    setError("");
    try {
      await downloadFile(file);
    } catch (err) {
      setError(err.message);
    }
  }

  const hasMore = files.length < total;

  return (
    <>
      <PageHeader
        title="Files"
        description="Files you have uploaded or received. Only you can download them."
        actions={
          <Button
            variant="danger"
            size="sm"
            icon={Trash2}
            onClick={() => setPendingClear(true)}
            disabled={loading || deleting || clearing || progress !== null || (total === 0 && !query.trim())}
          >
            Clear all files
          </Button>
        }
      />

      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {notice && !error && <div className="mb-4"><Alert tone="success">{notice}</Alert></div>}

      <Card
        className={cx("mb-6 border-dashed p-6 text-center transition-colors duration-150", dragging && "border-brand-500 bg-brand-50")}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); upload(e.dataTransfer.files); }}
      >
        <div className="flex flex-col items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-50 text-brand-600">
            <Upload className="h-5 w-5" aria-hidden />
          </div>
          <div>
            <p className="text-sm font-medium text-ink-900">Drop files here, or choose files</p>
            <p className="mt-1 text-xs text-ink-500">Images, PDF, Word, text, ZIP and MP4. Maximum size set by the server.</p>
          </div>
          {progress !== null ? (
            <div className="w-full max-w-xs" aria-live="polite">
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-200">
                <div className="h-full bg-brand-600 transition-all duration-200" style={{ width: `${progress}%` }} />
              </div>
              <p className="mt-2 text-xs text-ink-500" aria-live="polite">
                Uploading {progress.current} of {progress.total}: {progress.name} ({progress.percent}%)
              </p>
            </div>
          ) : (
            <>
              <input
                ref={inputRef}
                id="file-input"
                type="file"
                multiple
                className="sr-only"
                onChange={(e) => upload(e.target.files)}
              />
              <label htmlFor="file-input">
                <span className="inline-flex h-9 cursor-pointer items-center rounded-lg bg-white px-3.5 text-sm font-medium text-ink-900 shadow-card ring-1 ring-line transition-colors hover:bg-slate-50">
                  Choose files
                </span>
              </label>
            </>
          )}
        </div>
      </Card>

      <Card>
        <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" aria-hidden />
            <input
              type="search"
              aria-label="Search files"
              placeholder="Search by name"
              className="field pl-9"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <p className="text-xs text-ink-500" aria-live="polite">{total} {total === 1 ? "file" : "files"}</p>
        </div>

        {loading && files.length === 0 ? (
          <div className="space-y-3 p-4">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12" />)}
          </div>
        ) : files.length === 0 ? (
          <EmptyState
            icon={FilesIcon}
            title={query ? "No files match your search" : "No files yet"}
            description={query ? "Try a different name." : "Upload your first file above. It will appear here."}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="table-cell-head">Name</th>
                    <th className="table-cell-head">Size</th>
                    <th className="table-cell-head">Uploaded</th>
                    <th className="table-cell-head"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {files.map((f) => {
                    const Icon = KIND_ICON[fileKind(f.mimeType)] || FileText;
                    return (
                      <tr key={f.id} className="transition-colors hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <Icon className="h-4 w-4 shrink-0 text-ink-400" aria-hidden />
                            <span className="truncate font-medium text-ink-900" title={f.originalName}>{f.originalName}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-ink-600">{formatBytes(f.size)}</td>
                        <td className="px-4 py-3 text-ink-600">{formatDateTime(f.createdAt)}</td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-1">
                            <Button variant="ghost" size="sm" icon={Download} onClick={() => handleDownload(f)} aria-label={`Download ${f.originalName}`}>
                              <span className="hidden sm:inline">Download</span>
                            </Button>
                            <Button variant="ghost" size="sm" icon={Trash2} onClick={() => setPendingDelete(f)} aria-label={`Delete ${f.originalName}`}>
                              <span className="hidden sm:inline">Delete</span>
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {hasMore && (
              <div className="border-t border-line p-4 text-center">
                <Button variant="secondary" size="sm" loading={loading} onClick={() => load({ nextPage: page + 1, append: true })}>
                  Load more
                </Button>
              </div>
            )}
          </>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete this file?"
        description={pendingDelete ? `${pendingDelete.originalName} will be removed from your files. This cannot be undone from the app.` : ""}
        confirmLabel="Delete file"
        danger
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
      <ConfirmDialog
        open={pendingClear}
        title="Delete all files?"
        description="This permanently deletes every permanent file in your library, including files not currently shown or matching your search. Temporary group files are not affected. This cannot be undone."
        confirmLabel="Delete all files"
        danger
        busy={clearing}
        onConfirm={confirmClearAll}
        onCancel={() => setPendingClear(false)}
      />
    </>
  );
}
