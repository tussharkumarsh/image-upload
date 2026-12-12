import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Supabase Free plan storage, shared by every app in the project. */
export const FREE_PLAN_STORAGE_BYTES = 1024 * 1024 * 1024;

export type ClientReportRow = {
  id: string;
  name: string;
  status: string;
  images: number;
  videos: number;
  bytes: number;
  quotaBytes: number | null;
  published: number;
  lastUpload: string | null;
};

/** Per-client totals for the clients the caller can see (RLS). */
export async function loadClientReport(): Promise<ClientReportRow[]> {
  const supabase = await createClient();
  const [{ data: clients }, { data: usage }, { data: published }] = await Promise.all([
    supabase.from("media_clients").select("id, name, status, storage_quota_bytes").is("deleted_at", null).order("name"),
    supabase.from("media_client_storage_usage").select("client_id, image_count, video_count, total_bytes, last_upload_at"),
    supabase.from("media_files").select("client_id").eq("publication_status", "published").is("deleted_at", null).limit(50000),
  ]);
  const usageBy = new Map((usage ?? []).map((u) => [u.client_id as string, u]));
  const publishedBy = new Map<string, number>();
  for (const p of published ?? []) publishedBy.set(p.client_id as string, (publishedBy.get(p.client_id as string) ?? 0) + 1);

  return (clients ?? []).map((c) => {
    const u = usageBy.get(c.id as string);
    return {
      id: c.id as string,
      name: c.name as string,
      status: c.status as string,
      images: Number(u?.image_count ?? 0),
      videos: Number(u?.video_count ?? 0),
      bytes: Number(u?.total_bytes ?? 0),
      quotaBytes: c.storage_quota_bytes === null ? null : Number(c.storage_quota_bytes),
      published: publishedBy.get(c.id as string) ?? 0,
      lastUpload: (u?.last_upload_at as string | null) ?? null,
    };
  });
}
