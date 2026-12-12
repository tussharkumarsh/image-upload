"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { firstIssue, type ActionState } from "@/lib/action-state";
import { logAudit } from "@/lib/audit";
import { getCurrentUser } from "@/lib/auth";
import { getClientAccess } from "@/lib/media/access";
import { copyToPublic, removeFromPublic } from "@/lib/media/publish";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const uuid = z.uuid("Invalid id");

/** Loads through RLS (so only visible files), then checks the action's permission. */
async function loadForAction(fileId: string) {
  const user = await getCurrentUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data: file } = await supabase
    .from("media_files")
    .select("id, client_id, storage_path, stored_filename, publication_status, public_path, upload_status, deleted_at")
    .eq("id", fileId)
    .maybeSingle();
  if (!file || file.deleted_at || file.upload_status !== "ready") return null;
  const access = await getClientAccess(user, file.client_id);
  return { user, file, access };
}

async function closePendingRequests(fileId: string, decision: "approved" | "rejected", userId: string, note?: string) {
  await createAdminClient()
    .from("media_publication_requests")
    .update({ decision, decided_by: userId, decided_at: new Date().toISOString(), note: note ?? null })
    .eq("file_id", fileId)
    .eq("decision", "pending");
}

export async function publishFileAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = uuid.safeParse(formData.get("fileId"));
  if (!id.success) return { error: "Invalid file." };
  const ctx = await loadForAction(id.data);
  if (!ctx) return { error: "File not found." };
  if (!ctx.access.canPublish) return { error: "You don't have publish permission for this client." };

  const copied = await copyToPublic(ctx.file);
  if (!copied) return { error: "Could not publish the file. Please try again." };

  const { error } = await createAdminClient()
    .from("media_files")
    .update({
      publication_status: "published",
      published_at: new Date().toISOString(),
      published_by: ctx.user.id,
      public_path: copied.path,
      public_url: copied.url,
    })
    .eq("id", ctx.file.id);
  if (error) {
    await removeFromPublic(copied.path);
    return { error: "Could not publish the file." };
  }
  await closePendingRequests(ctx.file.id, "approved", ctx.user.id);
  await logAudit({ actorId: ctx.user.id, action: "file.publish", entityType: "file", entityId: ctx.file.id, clientId: ctx.file.client_id });
  refresh();
  return { success: "Published. The public link is ready to share." };
}

export async function unpublishFileAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = uuid.safeParse(formData.get("fileId"));
  if (!id.success) return { error: "Invalid file." };
  const ctx = await loadForAction(id.data);
  if (!ctx) return { error: "File not found." };
  if (!ctx.access.canPublish) return { error: "You don't have publish permission for this client." };

  if (!(await removeFromPublic(ctx.file.public_path))) return { error: "Could not remove the public copy." };
  const { error } = await createAdminClient()
    .from("media_files")
    .update({ publication_status: "unpublished", public_path: null, public_url: null })
    .eq("id", ctx.file.id);
  if (error) return { error: "Could not unpublish the file." };
  await logAudit({ actorId: ctx.user.id, action: "file.unpublish", entityType: "file", entityId: ctx.file.id, clientId: ctx.file.client_id });
  refresh();
  return { success: "Unpublished. The old public link no longer works." };
}

const requestSchema = z.object({ fileId: uuid, note: z.string().trim().max(500, "Note is too long") });

/** Team members with edit (but not publish) permission ask for review. */
export async function requestPublishAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = requestSchema.safeParse({ fileId: formData.get("fileId"), note: formData.get("note") ?? "" });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const ctx = await loadForAction(parsed.data.fileId);
  if (!ctx) return { error: "File not found." };
  if (!ctx.access.canEdit) return { error: "You can't request publishing for this client." };
  if (ctx.file.publication_status === "published" || ctx.file.publication_status === "pending_review") {
    return { error: "This file is already published or waiting for review." };
  }

  // RLS allows the insert only with edit permission, as the requester, with a pending decision.
  const supabase = await createClient();
  const { error } = await supabase.from("media_publication_requests").insert({
    file_id: ctx.file.id,
    client_id: ctx.file.client_id,
    requested_by: ctx.user.id,
    note: parsed.data.note || null,
  });
  if (error) return { error: "Could not send the request." };
  await createAdminClient().from("media_files").update({ publication_status: "pending_review" }).eq("id", ctx.file.id);
  await logAudit({ actorId: ctx.user.id, action: "file.publish_request", entityType: "file", entityId: ctx.file.id, clientId: ctx.file.client_id });
  refresh();
  return { success: "Sent for review." };
}

const rejectSchema = z.object({ fileId: uuid, note: z.string().trim().max(500, "Note is too long") });

export async function rejectPublishAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = rejectSchema.safeParse({ fileId: formData.get("fileId"), note: formData.get("note") ?? "" });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const ctx = await loadForAction(parsed.data.fileId);
  if (!ctx) return { error: "File not found." };
  if (!ctx.access.canPublish) return { error: "You don't have publish permission for this client." };
  if (ctx.file.publication_status !== "pending_review") return { error: "This file isn't waiting for review." };

  await closePendingRequests(ctx.file.id, "rejected", ctx.user.id, parsed.data.note || undefined);
  await createAdminClient().from("media_files").update({ publication_status: "rejected" }).eq("id", ctx.file.id);
  await logAudit({ actorId: ctx.user.id, action: "file.publish_reject", entityType: "file", entityId: ctx.file.id, clientId: ctx.file.client_id });
  refresh();
  return { success: "Request rejected." };
}
