import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FileText, HardDrive, Smartphone, Upload, Files as FilesIcon, Share2 } from "lucide-react";
import { api } from "../lib/api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { fileKind, formatBytes, timeAgo } from "../lib/format.js";
import { Alert, Badge, Button, Card, EmptyState, PageHeader, Skeleton } from "../components/ui.jsx";

function StatCard({ icon: Icon, label, value, hint }) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-ink-500">{label}</p>
        <Icon className="h-4 w-4 text-ink-400" aria-hidden />
      </div>
      <p className="mt-3 text-2xl font-semibold tracking-tight text-ink-900">{value}</p>
      {hint && <p className="mt-1 text-xs text-ink-500">{hint}</p>}
    </Card>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data: summary } = await api.get("/dashboard/summary");
      setData(summary);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={user ? `Signed in as ${user.email}` : "Overview of your files and devices"}
        actions={
          <Link to="/app/files"><Button icon={Upload}>Upload file</Button></Link>
        }
      />

      {error && (
        <div className="mb-6">
          <Alert>{error} <button className="ml-2 font-medium underline" onClick={load}>Try again</button></Alert>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        {loading || !data ? (
          [0, 1, 2].map((i) => <Skeleton key={i} className="h-28" />)
        ) : (
          <>
            <StatCard icon={FileText} label="Files stored" value={data.stats.files} hint="Excludes deleted files" />
            <StatCard icon={HardDrive} label="Storage used" value={formatBytes(data.stats.storageBytes)} hint="Total size of your files" />
            <StatCard icon={Smartphone} label="Active devices" value={data.stats.devices} hint="Signed in and not revoked" />
          </>
        )}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="text-sm font-semibold text-ink-900">Recent uploads</h2>
            <Link to="/app/files" className="text-sm font-medium text-brand-600 hover:underline">View all</Link>
          </div>
          {loading || !data ? (
            <div className="space-y-3 p-5">
              {[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}
            </div>
          ) : data.recentFiles.length === 0 ? (
            <EmptyState
              icon={FilesIcon}
              title="No files yet"
              description="Upload a file here, or send one to another device from the Share page."
              action={<Link to="/app/files"><Button variant="secondary">Go to files</Button></Link>}
            />
          ) : (
            <ul className="divide-y divide-line">
              {data.recentFiles.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-4 px-5 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink-900">{f.originalName}</p>
                    <p className="text-xs text-ink-500">{formatBytes(f.size)} · {timeAgo(f.createdAt)}</p>
                  </div>
                  <Badge tone={fileKind(f.mimeType) === "image" ? "brand" : "neutral"}>{fileKind(f.mimeType)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="text-sm font-semibold text-ink-900">Your devices</h2>
            <Link to="/app/devices" className="text-sm font-medium text-brand-600 hover:underline">Manage</Link>
          </div>
          {loading || !data ? (
            <div className="space-y-3 p-5">
              {[0, 1].map((i) => <Skeleton key={i} className="h-10" />)}
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {data.devices.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink-900">{d.name}</p>
                    <p className="text-xs text-ink-500">Active {timeAgo(d.lastActiveAt)}</p>
                  </div>
                  {d.current && <Badge tone="success">This device</Badge>}
                </li>
              ))}
            </ul>
          )}
          <div className="border-t border-line p-5">
            <Link to="/app/share">
              <Button variant="secondary" className="w-full" icon={Share2}>Pair a device</Button>
            </Link>
          </div>
        </Card>
      </div>
    </>
  );
}
