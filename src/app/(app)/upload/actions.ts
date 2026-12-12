"use server";

import { z } from "zod";
import { logAudit } from "@/lib/audit";
import { getCurrentUser } from "@/lib/auth";
import { MEDIA_BUCKET } from "@/lib/config";
import { getClientAccess } from "@/lib/media/access";
import { contentMatches, fileExtension, isAllowedMime, mediaTypeOf, sniffMime, validateFileMeta } from "@/lib/media/validation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type UploadSlot =
  | { ok: true; fileId: string; path: string; token: string; thumbPath: string; thumbToken: string }
  | { ok: false; error: string; duplicate?: boolean };

const slotSchema = z.object({
  clientId: z.uuid(),
  folderId: z.uuid().nullable(),
  filename: z.string().min(1).max(255),
  mimeType: z.string(),
  size: z.number().int().positive(),
  description: z.string().max(2000).optional(),
  allowDuplicate: z.boolean().optional(),
});

/** Step 1: check permissions and limits, create a pending row and hand out one-time upload tokens. */
export async function createUploadSlot(input: z.input<typeof slotSchema>): Promise<UploadSlot> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Please sign in again." };

  const parsed = slotSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid upload request." };
  const d = parsed.data;

  const metaError = validateFileMeta(d.filename, d.mimeType, d.size);
  if (metaError || !isAllowedMime(d.mimeType)) return { ok: false, error: metaError ?? "File type not allowed." };

  const access = await getClientAccess(user, d.clientId);
  if (!access.canUpload || !access.client) return { ok: false, error: "You can't upload to this client." };

  const supabase = await createClient();

  if (d.folderId) {
    const { data: folder } = await supabase
      .from("media_folders")
      .select("id")
      .eq("id", d.folderId)
      .eq("client_id", d.clientId)
      .is("deleted_at", null)
      .maybeSingle();
    if (!folder) return { ok: false, error: "That folder doesn't exist for this client." };
  }

  if (!d.allowDuplicate) {
    let dupQuery = supabase
      .from("media_files")
      .select("id", { count: "exact", head: true })
      .eq("client_id", d.clientId)
      .eq("original_filename", d.filename)
      .neq("upload_status", "failed");
    dupQuery = d.folderId ? dupQuery.eq("folder_id", d.folderId) : dupQuery.is("folder_id", null);
    const { count } = await dupQuery;
    if ((count ?? 0) > 0) return { ok: false, duplicate: true, error: "A file with this name is already in this folder." };
  }

  if (access.client.storage_quota_bytes) {
    const { data: usage } = await supabase
      .from("media_client_storage_usage")
      .select("total_bytes")
      .eq("client_id", d.clientId)
      .maybeSingle();
    if (Number(usage?.total_bytes ?? 0) + d.size > access.client.storage_quota_bytes) {
      return { ok: false, error: "This client's storage quota is full." };
    }
  }

  const fileId = crypto.randomUUID();
  const type = mediaTypeOf(d.mimeType);
  const now = new Date();
  const yyyy = String(now.getUTCFullYear());
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const ext = fileExtension(d.filename);
  const storedFilename = `${fileId}.${ext}`;
  const path = `${d.clientId}/${type}s/${yyyy}/${mm}/${storedFilename}`;
  const thumbPath = `${d.clientId}/thumbs/${fileId}.jpg`;

  const admin = createAdminClient();
  const { error: insertError } = await admin.from("media_files").insert({
    id: fileId,
    client_id: d.clientId,
    folder_id: d.folderId,
    original_filename: d.filename,
    stored_filename: storedFilename,
    file_type: type,
    mime_type: d.mimeType,
    size_bytes: d.size,
    storage_path: path,
    description: d.description?.trim() || null,
    uploaded_by: user.id,
    upload_status: "pending",
  });
  if (insertError) return { ok: false, error: "Could not prepare the upload." };

  const bucket = admin.storage.from(MEDIA_BUCKET);
  const [main, thumb] = await Promise.all([bucket.createSignedUploadUrl(path), bucket.createSignedUploadUrl(thumbPath)]);
  if (!main.data || !thumb.data) {
    await admin.from("media_files").update({ upload_status: "failed" }).eq("id", fileId);
    return { ok: false, error: "Could not prepare the upload." };
  }

  return { ok: true, fileId, path, token: main.data.token, thumbPath, thumbToken: thumb.data.token };
}

const completeSchema = z.object({
  fileId: z.uuid(),
  width: z.number().int().positive().max(100_000).nullable(),
  height: z.number().int().positive().max(100_000).nullable(),
  durationSeconds: z.number().nonnegative().max(86_400).nullable(),
  hasThumbnail: z.boolean(),
});

/** Loads a pending upload that belongs to the caller (or any, for a Super Admin). */
async function loadOwnPending(fileId: string) {
  const user = await getCurrentUser();
  if (!user) return null;
  const admin = createAdminClient();
  const { data: row } = await admin
    .from("media_files")
    .select("id, client_id, storage_path, mime_type, size_bytes, uploaded_by, upload_status")
    .eq("id", fileId)
    .maybeSingle();
  if (!row || row.upload_status !== "pending") return null;
  if (row.uploaded_by !== user.id && user.role !== "super_admin") return null;
  return { user, row, admin };
}

/** Step 2: verify what actually landed in storage, then mark the file ready. */
export async function completeUpload(input: z.input<typeof completeSchema>): Promise<{ ok: boolean; error?: string }> {
  const parsed = completeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const ctx = await loadOwnPending(parsed.data.fileId);
  if (!ctx) return { ok: false, error: "Upload not found." };
  const { user, row, admin } = ctx;
  const bucket = admin.storage.from(MEDIA_BUCKET);

  const fail = async (message: string) => {
    await bucket.remove([row.storage_path]);
    await admin.from("media_files").update({ upload_status: "failed" }).eq("id", row.id);
    return { ok: false, error: message };
  };

  const { data: info } = await bucket.info(row.storage_path);
  if (!info) return fail("The file didn't reach storage. Please retry.");
  if (Number(info.size) !== Number(row.size_bytes)) return fail("The uploaded file size doesn't match.");

  // Check the real file type from the first bytes, not just the name or browser-reported type.
  const { data: signed } = await bucket.createSignedUrl(row.storage_path, 60);
  if (!signed) return fail("Could not verify the file.");
  const head = await fetch(signed.signedUrl, { headers: { Range: "bytes=0-31" } });
  const bytes = new Uint8Array(await head.arrayBuffer()).slice(0, 32);
  if (!isAllowedMime(row.mime_type) || !contentMatches(row.mime_type, sniffMime(bytes))) {
    return fail("The file content doesn't match its type.");
  }

  let thumbnailPath: string | null = null;
  if (parsed.data.hasThumbnail) {
    const thumbPath = `${row.client_id}/thumbs/${row.id}.jpg`;
    const { data: exists } = await bucket.exists(thumbPath);
    if (exists) thumbnailPath = thumbPath;
  }

  const { error } = await admin
    .from("media_files")
    .update({
      upload_status: "ready",
      width: parsed.data.width,
      height: parsed.data.height,
      duration_seconds: parsed.data.durationSeconds,
      thumbnail_path: thumbnailPath,
    })
    .eq("id", row.id);
  if (error) return { ok: false, error: "Could not save the file." };

  await logAudit({ actorId: user.id, action: "file.upload", entityType: "file", entityId: row.id, clientId: row.client_id });
  return { ok: true };
}

/** Marks an upload the browser gave up on, and removes anything partial. */
export async function abandonUpload(fileId: string): Promise<void> {
  const id = z.uuid().safeParse(fileId);
  if (!id.success) return;
  const ctx = await loadOwnPending(id.data);
  if (!ctx) return;
  const { row, admin } = ctx;
  await admin.storage.from(MEDIA_BUCKET).remove([row.storage_path, `${row.client_id}/thumbs/${row.id}.jpg`]);
  await admin.from("media_files").update({ upload_status: "failed" }).eq("id", row.id);
}
