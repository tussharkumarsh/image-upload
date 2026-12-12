"use server";

import { z } from "zod";
import { logAudit } from "@/lib/audit";
import { getCurrentUser } from "@/lib/auth";
import { BULK_MAX_BYTES, BULK_MAX_FILES, MEDIA_BUCKET } from "@/lib/config";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type BulkDownload =
  | { ok: true; files: { name: string; url: string; size: number }[] }
  | { ok: false; error: string };

/** Short-lived links for the selected files. Only files the caller can see (RLS) are included. */
export async function getBulkDownloadLinks(fileIds: string[]): Promise<BulkDownload> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Please sign in again." };
  const parsed = z.array(z.uuid()).min(1).max(BULK_MAX_FILES).safeParse(fileIds);
  if (!parsed.success) return { ok: false, error: `Select between 1 and ${BULK_MAX_FILES} files.` };

  const supabase = await createClient();
  const [{ data: files }, { data: clients }] = await Promise.all([
    supabase
      .from("media_files")
      .select("id, client_id, original_filename, storage_path, size_bytes")
      .in("id", parsed.data)
      .eq("upload_status", "ready")
      .is("deleted_at", null),
    supabase.from("media_clients").select("id, name"),
  ]);
  if (!files?.length) return { ok: false, error: "No files found." };

  const total = files.reduce((sum, f) => sum + Number(f.size_bytes), 0);
  if (total > BULK_MAX_BYTES) return { ok: false, error: "That's more than 300 MB. Select fewer files." };

  const { data: signed } = await createAdminClient()
    .storage.from(MEDIA_BUCKET)
    .createSignedUrls(files.map((f) => f.storage_path as string), 600);
  const urlByPath = new Map((signed ?? []).filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl]));

  const clientName = new Map((clients ?? []).map((c) => [c.id as string, c.name as string]));
  const multiClient = new Set(files.map((f) => f.client_id)).size > 1;
  const used = new Set<string>();
  const out: { name: string; url: string; size: number }[] = [];
  for (const f of files) {
    const url = urlByPath.get(f.storage_path as string);
    if (!url) continue;
    const safe = (s: string) => s.replace(/[\\/:*?"<>|]/g, "_");
    const base = safe(f.original_filename as string);
    const prefix = multiClient ? `${safe(clientName.get(f.client_id as string) ?? "client")}/` : "";
    let name = `${prefix}${base}`;
    for (let i = 2; used.has(name.toLowerCase()); i++) {
      const dot = base.lastIndexOf(".");
      name = `${prefix}${dot > 0 ? `${base.slice(0, dot)} (${i})${base.slice(dot)}` : `${base} (${i})`}`;
    }
    used.add(name.toLowerCase());
    out.push({ name, url, size: Number(f.size_bytes) });
  }

  await logAudit({ actorId: user.id, action: "file.bulk_download", entityType: "file", details: { count: out.length, bytes: total } });
  return { ok: true, files: out };
}
