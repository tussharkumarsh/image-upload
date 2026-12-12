import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageHeader } from "@/components/page-header";
import { requireRole } from "@/lib/auth";
import { formatBytes, formatDate } from "@/lib/format";
import { FREE_PLAN_STORAGE_BYTES, loadClientReport } from "@/lib/media/report";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Reports · Media Library" };

function percent(part: number, whole: number) {
  return whole > 0 ? Math.min(100, Math.round((part / whole) * 100)) : 0;
}

export default async function ReportsPage() {
  const user = await requireRole("super_admin", "team_member");
  const isAdmin = user.role === "super_admin";
  const supabase = await createClient();

  const since = new Date();
  since.setUTCMonth(since.getUTCMonth() - 5, 1);
  since.setUTCHours(0, 0, 0, 0);

  const [rows, { data: recentFiles }, { data: activity }, { data: profiles }] = await Promise.all([
    loadClientReport(),
    supabase
      .from("media_files")
      .select("created_at, size_bytes, file_type, uploaded_by")
      .eq("upload_status", "ready")
      .is("deleted_at", null)
      .gte("created_at", since.toISOString())
      .limit(50000),
    isAdmin
      ? supabase.from("media_audit_log").select("id, actor_id, action, created_at").order("created_at", { ascending: false }).limit(20)
      : Promise.resolve({ data: [] as { id: number; actor_id: string | null; action: string; created_at: string }[] }),
    isAdmin ? supabase.from("media_user_profiles").select("id, email, full_name") : Promise.resolve({ data: [] }),
  ]);

  const totalBytes = rows.reduce((s, r) => s + r.bytes, 0);
  const totalImages = rows.reduce((s, r) => s + r.images, 0);
  const totalVideos = rows.reduce((s, r) => s + r.videos, 0);
  const totalPublished = rows.reduce((s, r) => s + r.published, 0);
  const planPct = percent(totalBytes, FREE_PLAN_STORAGE_BYTES);

  // Uploads per month (last 6 months, UTC months).
  const months: { key: string; label: string; count: number; bytes: number }[] = [];
  for (let i = 0; i < 6; i++) {
    const d = new Date(since);
    d.setUTCMonth(since.getUTCMonth() + i);
    months.push({
      key: d.toISOString().slice(0, 7),
      label: new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }).format(d),
      count: 0,
      bytes: 0,
    });
  }
  const byMonth = new Map(months.map((m) => [m.key, m]));
  const byUploader = new Map<string, { count: number; bytes: number }>();
  for (const f of recentFiles ?? []) {
    const m = byMonth.get((f.created_at as string).slice(0, 7));
    if (m) {
      m.count++;
      m.bytes += Number(f.size_bytes);
    }
    if (f.uploaded_by) {
      const u = byUploader.get(f.uploaded_by as string) ?? { count: 0, bytes: 0 };
      u.count++;
      u.bytes += Number(f.size_bytes);
      byUploader.set(f.uploaded_by as string, u);
    }
  }
  const people = new Map(((profiles ?? []) as { id: string; email: string; full_name: string | null }[]).map((p) => [p.id, p.full_name || p.email]));
  const topUploaders = [...byUploader.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, 10);

  return (
    <div className="space-y-6">
      <PageHeader title="Reports" description={isAdmin ? "Usage across all clients." : "Usage for the clients you're assigned to."}>
        <a href="/reports/export" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100">
          Download CSV
        </a>
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Images", value: totalImages.toLocaleString("en-IN") },
          { label: "Videos", value: totalVideos.toLocaleString("en-IN") },
          { label: "Published", value: totalPublished.toLocaleString("en-IN") },
          { label: "Storage used", value: formatBytes(totalBytes) },
        ].map((s) => (
          <Card key={s.label}>
            <p className="text-sm text-slate-500">{s.label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{s.value}</p>
          </Card>
        ))}
      </div>

      {isAdmin ? (
        <Card title="Supabase Free plan storage">
          <p className="text-sm text-slate-600">
            Media files use {formatBytes(totalBytes)} of the 1 GB Free plan storage ({planPct}%). This limit is shared with the ration app in the same project.
          </p>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${planPct}% of 1 GB used`}>
            <div className={`h-full ${planPct >= 80 ? "bg-red-600" : "bg-slate-900"}`} style={{ width: `${planPct}%` }} />
          </div>
          {planPct >= 80 ? (
            <p role="alert" className="mt-2 text-sm text-red-700">Storage is above 80%. Delete old files or upgrade the Supabase plan.</p>
          ) : null}
          <p className="mt-2 text-xs text-slate-500">Downloads and public views also count toward the 5 GB monthly bandwidth limit.</p>
        </Card>
      ) : null}

      <Card title="By client">
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-slate-500">
                <tr>
                  <th className="py-2 pr-4 font-medium">Client</th>
                  <th className="py-2 pr-4 text-right font-medium">Images</th>
                  <th className="py-2 pr-4 text-right font-medium">Videos</th>
                  <th className="py-2 pr-4 text-right font-medium">Published</th>
                  <th className="py-2 pr-4 text-right font-medium">Storage</th>
                  <th className="py-2 pr-4 text-right font-medium">Quota used</th>
                  <th className="py-2 text-right font-medium">Last upload</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 pr-4">
                      <Link href={`/library?client=${r.id}`} className="font-medium text-slate-900 hover:underline">{r.name}</Link>
                      {r.status !== "active" ? <span className="ml-2 text-xs text-slate-500">archived</span> : null}
                    </td>
                    <td className="py-2 pr-4 text-right tabular-nums">{r.images}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{r.videos}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{r.published}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{formatBytes(r.bytes)}</td>
                    <td className={`py-2 pr-4 text-right tabular-nums ${r.quotaBytes && percent(r.bytes, r.quotaBytes) >= 90 ? "text-red-700" : ""}`}>
                      {r.quotaBytes ? `${percent(r.bytes, r.quotaBytes)}% of ${formatBytes(r.quotaBytes)}` : "No quota"}
                    </td>
                    <td className="py-2 text-right">{formatDate(r.lastUpload)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-slate-500">No clients yet.</p>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Uploads per month">
          <table className="w-full text-left text-sm">
            <thead className="text-slate-500">
              <tr>
                <th className="py-2 pr-4 font-medium">Month</th>
                <th className="py-2 pr-4 text-right font-medium">Files</th>
                <th className="py-2 text-right font-medium">Size</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {months.map((m) => (
                <tr key={m.key}>
                  <td className="py-2 pr-4">{m.label}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{m.count}</td>
                  <td className="py-2 text-right tabular-nums">{formatBytes(m.bytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        {isAdmin ? (
          <Card title="Top uploaders (last 6 months)">
            {topUploaders.length ? (
              <ul className="divide-y divide-slate-100 text-sm">
                {topUploaders.map(([id, u]) => (
                  <li key={id} className="flex justify-between gap-3 py-2">
                    <span className="truncate">{people.get(id) ?? "Removed user"}</span>
                    <span className="tabular-nums text-slate-600">{u.count} files · {formatBytes(u.bytes)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">No uploads yet.</p>
            )}
          </Card>
        ) : null}
      </div>

      {isAdmin ? (
        <Card title="Recent activity">
          {activity?.length ? (
            <ul className="divide-y divide-slate-100 text-sm">
              {activity.map((a) => (
                <li key={a.id} className="flex flex-wrap justify-between gap-3 py-2">
                  <span>
                    <span className="font-medium text-slate-900">{a.actor_id ? (people.get(a.actor_id) ?? "Removed user") : "System"}</span>{" "}
                    <span className="text-slate-600">{a.action.replace(/[._]/g, " ")}</span>
                  </span>
                  <span className="text-slate-500">
                    {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(a.created_at))}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">No activity yet.</p>
          )}
        </Card>
      ) : null}
    </div>
  );
}
