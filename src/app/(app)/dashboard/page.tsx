import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Dashboard · Media Library" };

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export default async function DashboardPage() {
  await requireUser();
  const supabase = await createClient();

  // RLS limits both queries to the clients this user may see.
  const [{ count: clientCount }, { data: usage }] = await Promise.all([
    supabase.from("media_clients").select("id", { count: "exact", head: true }).is("deleted_at", null),
    supabase.from("media_client_storage_usage").select("image_count, video_count, total_bytes"),
  ]);

  const totals = (usage ?? []).reduce(
    (acc, row) => ({
      images: acc.images + Number(row.image_count ?? 0),
      videos: acc.videos + Number(row.video_count ?? 0),
      bytes: acc.bytes + Number(row.total_bytes ?? 0),
    }),
    { images: 0, videos: 0, bytes: 0 },
  );

  const stats = [
    { label: "Clients", value: String(clientCount ?? 0) },
    { label: "Images", value: String(totals.images) },
    { label: "Videos", value: String(totals.videos) },
    { label: "Storage used", value: formatBytes(totals.bytes) },
  ];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-slate-900">Dashboard</h1>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-sm text-slate-500">{s.label}</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">{s.value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
